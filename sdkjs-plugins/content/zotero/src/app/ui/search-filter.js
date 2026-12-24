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

/// <reference path="../zotero/types.js" />

import { Button, InputField } from "@shared/components";
import { translate } from "@shared/services/translate-service";
import { LibraryCategories } from "./library-categories";

/** @typedef {import("./library-categories").LibraryPlace} LibraryPlace */

const TAG_SEARCH_KEY = "zoteroSearchTags";

/**
 * The search field with the button to search by tags too, and the choice of
 * where to search.
 */
class SearchFilterComponents {
    #searchField;
    #tagsButton;
    #categories;

    /**
     * @param {(groupId: string|null) => Promise<Array<ZoteroCollection>>} loadCollections
     *  - the collections of a group library, or of the user library for null
     */
    constructor(loadCollections) {
        const browser = document.getElementById("libraryBrowser");
        if (!browser) {
            throw new Error("libraryBrowser not found");
        }
        this.#searchField = new InputField("searchField", {
            type: "text",
            autofocus: true,
            showClear: true,
        });
        const tagsButton = /** @type {HTMLButtonElement} */ (document.getElementById("searchTagsBtn"));
        this.#tagsButton = new Button(tagsButton, { variant: "secondary-icon", size: "small" });
        // The focus stays in the field: leaving it would start a search.
        tagsButton.addEventListener("mousedown", (e) => e.preventDefault());
        this.#onTagsClick(() => {
            localStorage.setItem(TAG_SEARCH_KEY, String(!this.isTagSearchOn()));
            this.#showTagSearch();
        });
        this.#showTagSearch();
        this.#categories = new LibraryCategories(browser, loadCollections);
    }

    focus() {
        this.#searchField.focus();
    }

    clearGroups() {
        this.#categories.clear();
    }

    /** @param {Array<UserGroupInfo>} groups */
    addGroups(groups) {
        this.#categories.setGroups(groups);
    }

    /** Shows the names in the language of the editor, once it is there. */
    translate() {
        this.#categories.translate();
        this.#showTagSearch();
    }

    /** @returns {boolean} whether to look for the text among the tags too */
    isTagSearchOn() {
        return localStorage.getItem(TAG_SEARCH_KEY) === "true";
    }

    #showTagSearch() {
        const isOn = this.isTagSearchOn();
        this.#tagsButton.setPressed(isOn);
        this.#searchField.setPlaceholder(
            translate(isOn ? "Search by author, title, year or tag" : "Search by author, title or year"),
        );
    }

    /** @param {() => void} callback */
    #onTagsClick(callback) {
        this.#tagsButton.subscribe((/** @type {{type: string}} */ e) => {
            if (e.type === "button:click") callback();
        });
    }

    /** @returns {string} */
    getText() {
        return this.#searchField.getValue().trim();
    }

    /** @returns {Promise<Array<LibraryPlace>>} */
    getPlaces() {
        return this.#categories.getPlaces();
    }

    /**
     * Calls back on every change the user makes to what is searched for,
     * erasing included, or where, before the search.
     * @param {() => void} callback
     */
    onChange(callback) {
        this.#searchField.subscribe((/** @type {{type: string}} */ e) => {
            // The latter is sent when the field is cleared.
            if (e.type === "inputfield:input" || e.type === "inputfield:change") callback();
        });
        this.#onTagsClick(callback);
        this.#categories.subscribe(callback);
    }

    /**
     * Calls back when there is something else to search for, or somewhere
     * else.
     * @param {() => void} callback
     */
    subscribe(callback) {
        this.#searchField.subscribe((/** @type {{type: string}} */ e) => {
            // What is typed waits for Enter or for the field to be left; the
            // field cleared by its cross does not.
            if (
                e.type !== "inputfield:blur" &&
                e.type !== "inputfield:submit" &&
                e.type !== "inputfield:change"
            ) {
                return;
            }
            if (e.type === "inputfield:submit" && this.#categories.isEmpty()) {
                this.#categories.open();
            }
            callback();
        });
        this.#onTagsClick(callback);
        this.#categories.subscribe(callback);
    }
}

export { SearchFilterComponents };
