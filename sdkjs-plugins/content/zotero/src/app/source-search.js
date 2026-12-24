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

/** @typedef {import("./zotero").ZoteroSdk} ZoteroSdk */
/** @typedef {import("./ui/library-categories").LibraryPlace} LibraryPlace */
/** @typedef {import("@shared/ui/select-citation").SelectCitationsComponent} SelectCitationsComponent */

/**
 * @typedef {Object} SourceSearchOptions
 * @property {() => Promise<Set<string>>} getUsedItemKeys - of the sources the
 *  document cites
 * @property {(isLoading: boolean) => void} onLoading
 * @property {(error: Error) => void} onError
 */

/**
 * @typedef {Object} Search
 * @property {string} key - tells it from the others
 * @property {AbortController|null} abort
 * @property {boolean} hasHeadings - whether the places are named in the list
 * @property {Array<PlacesReader>} readers
 * @property {boolean} isLoading
 * @property {boolean} hasFailed
 * @property {number} numOfShown
 */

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
     * is found in the others.
     * @param {string} text - empty for all the places hold
     * @param {Array<LibraryPlace>} places
     * @returns {Promise<void>}
     */
    async run(text, places) {
        const key = JSON.stringify([text, places]);
        const last = this.#current;
        if (last && last.key === key && (last.numOfShown || !last.hasFailed)) {
            return;
        }
        this.clear();
        const abort = typeof AbortController === "function" ? new AbortController() : null;
        /** @param {LibraryPlace} place */
        const openPlace = (place) =>
            this.#sdk.browseItems(
                place.groupId,
                place.collectionKey,
                text,
                abort ? abort.signal : undefined,
            );
        const parts = (text ? groupByLibrary(places) : [places]).filter((part) => part.length);
        const search = {
            key: key,
            abort: abort,
            hasHeadings: places.length > 1,
            readers: parts.map((part) => new PlacesReader(part, openPlace)),
            isLoading: false,
            hasFailed: false,
            numOfShown: 0,
        };
        this.#current = search;
        await this.#load(search, search.readers);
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
     * Shows a page from each reader, in their order.
     * @param {Search} search
     * @param {Array<PlacesReader>} readers
     * @returns {Promise<void>}
     */
    async #load(search, readers) {
        search.isLoading = true;
        this.#options.onLoading(true);
        const pages = readers.map((reader) => reader.read());
        for (const request of pages) {
            const page = await request;
            const usedItemKeys = await this.#options.getUsedItemKeys();
            if (search !== this.#current) return;
            if (page.error) {
                search.hasFailed = true;
                this.#options.onError(page.error);
            }
            this.#list.setUsedItemKeys(usedItemKeys);
            search.numOfShown += this.#list.showItems(
                page.items,
                search.hasHeadings ? page.place : null,
            );
        }
        search.isLoading = false;
        const next = nextReader(search);
        if (next && (search.numOfShown === 0 || this.#list.hasRoom())) {
            await this.#load(search, [next]);
            return;
        }
        this.#options.onLoading(false);
        if (search.numOfShown === 0) this.#list.displayNothingFound();
    }
}

/**
 * Reads places one after another, each item once: it can be in several
 * collections.
 */
class PlacesReader {
    #places;
    #openPlace;
    /** Of the place that is read. */
    #index = 0;
    /** @type {SearchResult["next"]} */
    #nextPage;
    /** @type {Set<string>} */
    #readIds = new Set();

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
        return this.#index < this.#places.length;
    }

    /**
     * The next page. A place that fails to load is left for the one after it.
     * @returns {Promise<{place: LibraryPlace, items: Array<SearchResultItem>, error?: Error}>}
     */
    async read() {
        const place = this.#places[this.#index];
        try {
            const result = await (this.#nextPage ? this.#nextPage() : this.#openPlace(place));
            this.#nextPage = result.next;
            if (!result.next) this.#index++;
            const items = (result.items || []).filter((item) => !this.#readIds.has(item.id));
            items.forEach((item) => this.#readIds.add(item.id));
            return {
                place: place,
                items: items.map((item) => toLibraryItem(item, result.id, place.groupId !== null)),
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
