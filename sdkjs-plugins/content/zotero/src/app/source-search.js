/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * This program is a free software product. You can redistribute it and/or
 * modify it under the terms of the GNU Affero General Public License (AGPL)
 * version 3 as published by the Free Software Foundation. In accordance with
 * Section 7(a) of the GNU AGPL its Section 15 shall be amended to the effect
 * that Ascensio System SIA expressly excludes the warranty of non-infringement
 * of any third-party rights.
 *
 * This program is distributed WITHOUT ANY WARRANTY; without even the implied
 * warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR  PURPOSE. For
 * details, see the GNU AGPL at: http://www.gnu.org/licenses/agpl-3.0.html
 *
 * You can contact Ascensio System SIA at 20A-6 Ernesta Birznieka-Upish
 * street, Riga, Latvia, EU, LV-1050.
 *
 * The  interactive user interfaces in modified source and object code versions
 * of the Program must display Appropriate Legal Notices, as required under
 * Section 5 of the GNU AGPL version 3.
 *
 * Pursuant to Section 7(b) of the License you must retain the original Product
 * logo when distributing the program. Pursuant to Section 7(e) we decline to
 * grant you any rights under trademark law for use of our trademarks.
 *
 * All the Product's GUI elements, including illustrations and icon sets, as
 * well as technical writing content are licensed under the terms of the
 * Creative Commons Attribution-ShareAlike 4.0 International. See the License
 * terms at http://creativecommons.org/licenses/by-sa/4.0/legalcode
 *
 */

// @ts-check

/// <reference path="../shared/types-global.js" />

import { translate } from "@shared/services/translate-service";

/** @typedef {import("./zotero").ZoteroSdk} ZoteroSdk */
/** @typedef {import("./ui/library-categories").LibraryPlace} LibraryPlace */
/** @typedef {import("@shared/ui/select-citation").SelectCitationsComponent} SelectCitationsComponent */

/**
 * @typedef {Object} SourceSearchOptions
 * @property {() => Promise<Set<string>>} getUsedItemKeys - of the sources the
 *  document cites
 * @property {() => boolean} isTagSearchOn - whether a text is looked for among
 *  the tags too
 * @property {(isLoading: boolean) => void} onLoading
 * @property {(error: Error) => void} onError
 */

/**
 * @typedef {Object} Search
 * @property {string} key - tells it from the others
 * @property {AbortController|null} abort
 * @property {boolean} hasHeadings - whether the places are named in the list
 * @property {Array<PlacesReader>} readers - in the order they are read
 * @property {Array<PlacesReader>} tagged - those of them that read what has the
 *  text for a tag
 * @property {string} tagHeading - names what the latter read
 * @property {Promise<void>|null} taggedShown - once their first pages are
 * @property {Set<string>} shownIds
 * @property {boolean} isLoading
 * @property {boolean} hasFailed
 * @property {number} numOfShown
 */

/**
 * A page of what a place holds.
 * @typedef {Object} PlacePage
 * @property {LibraryPlace} place
 * @property {Array<SearchResultItem>} items
 * @property {Error} [error] - it failed to load
 */

/**
 * How long the sources found by a text wait for those it is a tag of, ms:
 * shown above them later, the latter push them down.
 */
const TAGGED_WAIT = 1000;

/**
 * Fills the list of sources with those of the chosen places, all or found by
 * a text, page after page. The answers to a search already replaced by
 * another are dropped.
 */
class SourceSearch {
    #sdk;
    #list;
    #options;
    /** @type {Search|null} */
    #current = null;

    /**
     * @param {ZoteroSdk} sdk
     * @param {SelectCitationsComponent} list
     * @param {SourceSearchOptions} options
     */
    constructor(sdk, list, options) {
        this.#sdk = sdk;
        this.#list = list;
        this.#options = options;
    }

    /**
     * Without a text the places are read one after another. A text is looked
     * for in all libraries at once: what is found in one does not hide what
     * is found in the others. The sources the text is a tag of come first.
     * @param {string} text - empty for all the places hold
     * @param {Array<LibraryPlace>} places
     * @returns {Promise<void>}
     */
    async run(text, places) {
        const isByTag = !!text && places.length > 0 && this.#options.isTagSearchOn();
        const key = JSON.stringify([text, places, isByTag]);
        const last = this.#current;
        if (last && last.key === key && (last.numOfShown || !last.hasFailed)) {
            return;
        }
        this.clear();
        const abort = typeof AbortController === "function" ? new AbortController() : null;
        const signal = abort ? abort.signal : undefined;
        /** @param {LibraryPlace} place */
        const openPlace = (place) =>
            this.#sdk.browseItems(place.groupId, place.collectionKey, text, signal);
        const parts = (text ? groupByLibrary(places) : [places]).filter((part) => part.length);
        /** @param {Array<LibraryPlace>} part - of one library, read as one place */
        const createTaggedReader = (part) =>
            new PlacesReader([part[0]], () =>
                this.#sdk.browseTaggedItems(part[0].groupId, getCollectionKeys(part), text, signal),
            );
        /** @type {Search} */
        const search = {
            key: key,
            abort: abort,
            hasHeadings: places.length > 1,
            readers: parts.map((part) => new PlacesReader(part, openPlace)),
            tagged: isByTag ? parts.map(createTaggedReader) : [],
            tagHeading: translate('Tagged "{tag}"').replace("{tag}", () => text),
            taggedShown: null,
            shownIds: new Set(),
            isLoading: false,
            hasFailed: false,
            numOfShown: 0,
        };
        this.#current = search;
        if (isByTag) await this.#loadWithTagged(search);
        else await this.#load(search, search.readers);
    }

    /** Empties the list and gives up the search it is from. */
    clear() {
        if (this.#current && this.#current.abort) {
            this.#current.abort.abort();
        }
        this.#current = null;
        this.#options.onLoading(false);
        this.#list.clearLibrary();
    }

    /** @returns {boolean} */
    hasMore() {
        return !!this.#current && !this.#current.isLoading && !!nextReader(this.#current);
    }

    /** @returns {Promise<void>} */
    async loadMore() {
        const search = this.#current;
        const reader = search && nextReader(search);
        if (search && reader && !search.isLoading) {
            await this.#load(search, [reader]);
        }
    }

    /**
     * Loads more while the list has room for it: a list that is not full
     * cannot be scrolled, which is what asks for more.
     * @returns {Promise<void>}
     */
    async fill() {
        if (this.#list.hasRoom()) await this.loadMore();
    }

    /**
     * Shows the sources the text is a tag of, then those it is found in. The
     * latter do not wait for the former when these are late.
     * @param {Search} search
     * @returns {Promise<void>}
     */
    async #loadWithTagged(search) {
        const { tagged, readers: found } = search;
        this.#setLoading(search, true);
        // The tags are asked about one library at a time: only so many
        // requests are sent at once, and slow ones would hold up the rest.
        tagged[0].request();
        found.forEach((reader) => reader.request());
        const showTagged = async () => {
            for (const reader of tagged) await this.#showPages(search, [reader]);
        };
        let isLate = false;
        search.taggedShown = showTagged().then(() => {
            search.readers = isLate ? found.concat(tagged) : tagged.concat(found);
        });
        await Promise.race([
            search.taggedShown,
            found[0].request().then(() => delay(TAGGED_WAIT)),
        ]);
        if (search !== this.#current) return;
        isLate = search.readers === found;
        // Without headings the found ones would seem to have the tag too.
        search.hasHeadings = search.hasHeadings || isLate || search.numOfShown > 0;
        const isMoreTagged = !isLate && tagged.some((reader) => reader.hasMore());
        await this.#load(search, isMoreTagged ? [] : found);
    }

    /**
     * Shows a page from each reader, then goes on while the list has room.
     * @param {Search} search
     * @param {Array<PlacesReader>} readers
     * @returns {Promise<void>}
     */
    async #load(search, readers) {
        this.#setLoading(search, true);
        await this.#showPages(search, readers);
        if (!search.numOfShown && !nextReader(search)) await search.taggedShown;
        if (search !== this.#current) return;
        const next = nextReader(search);
        if (next && (search.numOfShown === 0 || this.#list.hasRoom())) {
            await this.#load(search, [next]);
            return;
        }
        this.#setLoading(search, false);
        if (search.numOfShown === 0) this.#list.displayNothingFound();
    }

    /**
     * Shows a page from each reader, in their order, each source once: it can
     * be in several collections.
     * @param {Search} search
     * @param {Array<PlacesReader>} readers
     * @returns {Promise<void>}
     */
    async #showPages(search, readers) {
        const pages = readers.map((reader) => reader.read());
        for (let i = 0; i < pages.length; i++) {
            const page = await pages[i];
            const usedItemKeys = await this.#options.getUsedItemKeys();
            if (search !== this.#current) return;
            const isTagged = search.tagged.includes(readers[i]);
            if (page.error) {
                search.hasFailed = true;
                // The sources found by the text are shown without it.
                if (isTagged) console.error(page.error);
                else this.#options.onError(page.error);
            }
            const items = page.items.filter((item) => !search.shownIds.has(item.id));
            items.forEach((item) => search.shownIds.add(item.id));
            this.#list.setUsedItemKeys(usedItemKeys);
            search.numOfShown += isTagged
                ? this.#list.showItemsOnTop(items, search.tagHeading)
                : this.#list.showItems(items, search.hasHeadings ? page.place : null);
        }
    }

    /**
     * @param {Search} search
     * @param {boolean} isLoading
     */
    #setLoading(search, isLoading) {
        search.isLoading = isLoading;
        this.#options.onLoading(isLoading);
    }
}

/**
 * Reads places one after another.
 */
class PlacesReader {
    #places;
    #openPlace;
    /** Of the place that is read. */
    #index = 0;
    /** @type {SearchResult["next"]} */
    #nextPage;
    /** @type {Promise<PlacePage>|null} */
    #requested = null;

    /**
     * @param {Array<LibraryPlace>} places
     * @param {(place: LibraryPlace) => Promise<SearchResult>} openPlace - its
     *  first page
     */
    constructor(places, openPlace) {
        this.#places = places;
        this.#openPlace = openPlace;
    }

    /** @returns {boolean} */
    hasMore() {
        return !!this.#requested || this.#index < this.#places.length;
    }

    /**
     * Asks for the next page, for it to be there when it is read.
     * @returns {Promise<PlacePage>}
     */
    request() {
        if (!this.#requested) this.#requested = this.#openPage();
        return this.#requested;
    }

    /**
     * The next page.
     * @returns {Promise<PlacePage>}
     */
    read() {
        const page = this.request();
        this.#requested = null;
        return page;
    }

    /**
     * A place that fails to load is left for the one after it.
     * @returns {Promise<PlacePage>}
     */
    async #openPage() {
        const place = this.#places[this.#index];
        try {
            const result = await (this.#nextPage ? this.#nextPage() : this.#openPlace(place));
            this.#nextPage = result.next;
            if (!result.next) this.#index++;
            return {
                place: place,
                items: (result.items || []).map((item) =>
                    toLibraryItem(item, result.id, place.groupId !== null),
                ),
            };
        } catch (error) {
            this.#nextPage = undefined;
            this.#index++;
            return {
                place: place,
                items: [],
                error: error instanceof Error ? error : new Error(String(error)),
            };
        }
    }
}

/**
 * @param {Search} search
 * @returns {PlacesReader|undefined}
 */
function nextReader(search) {
    return search.readers.find((reader) => reader.hasMore());
}

/**
 * @param {Array<LibraryPlace>} places
 * @returns {Array<Array<LibraryPlace>>}
 */
function groupByLibrary(places) {
    /** @type {Map<string|null, Array<LibraryPlace>>} */
    const libraries = new Map();
    places.forEach((place) => {
        const library = libraries.get(place.groupId);
        if (library) library.push(place);
        else libraries.set(place.groupId, [place]);
    });
    return Array.from(libraries.values());
}

/**
 * @param {Array<LibraryPlace>} places - of one library
 * @returns {Array<string>} none for the whole library
 */
function getCollectionKeys(places) {
    /** @type {Array<string>} */
    const keys = [];
    places.forEach((place) => place.collectionKey && keys.push(place.collectionKey));
    return keys.length === places.length ? keys : [];
}

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * A found item as the plugin keeps it: with the library it is from, and its
 * key for the id, which in Zotero's CSL JSON is the item's URI.
 * @param {SearchResultItem} item - changed in place
 * @param {number|string|undefined} libraryId - of the user or the group
 * @param {boolean} isGroup
 * @returns {SearchResultItem}
 */
function toLibraryItem(item, libraryId, isGroup) {
    item[isGroup ? "groupID" : "userID"] = libraryId;
    if (!item.id) return item;
    const slashFirstIndex = item.id.indexOf("/") + 1;
    const slashLastIndex = item.id.lastIndexOf("/") + 1;
    const httpIndex = item.id.indexOf("http");
    if (slashFirstIndex !== slashLastIndex && httpIndex === 0) {
        if (!item.uris) {
            item.uris = [];
        }
        item.uris.push(item.id);
    }
    if (slashLastIndex) item.id = item.id.substring(slashLastIndex);
    return item;
}

export { SourceSearch };
