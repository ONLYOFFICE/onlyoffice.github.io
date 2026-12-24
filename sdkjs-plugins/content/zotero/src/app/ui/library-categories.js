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

/// <reference path="../../shared/types-global.js" />
/// <reference path="../../shared/components/types.js" />
/// <reference path="../zotero/types.js" />

import { Button, CheckTree, TreeView } from "@shared/components";
import { translate } from "../services";
import {
    MY_LIBRARY,
    GROUP_LIBRARIES,
    buildLibraryNodes,
    translateLibraryNodes,
    buildCollectionNodes,
} from "./library-nodes";
import { PaneDivider } from "./pane-divider";

/**
 * A library or a collection to show the sources of.
 * @typedef {Object} LibraryPlace
 * @property {string|null} groupId - null for the user library
 * @property {string|null} collectionKey - null for the whole library
 * @property {string} name
 * @property {string} path - the name after those of what it is in
 */

/**
 * The checked nodes: "my_library", "group_libraries", group ids and
 * "<library>:<collection key>", where the library is "my_library" or a group
 * id. Each stands for all that is beneath it, unless ALONE is before it.
 */
const CHECKED_KEY = "selectedGroups";
const ALONE = "=";
const COLLAPSED_KEY = "zoteroCategoriesCollapsed";
const SIZE_KEY = "zoteroCategories-";

/** A folder, as Zotero shows collections. */
const COLLECTIONS_ICON =
    '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M1.5 11.5V2.5H5.5L7 4.5H12.5V11.5H1.5Z" stroke="currentcolor" stroke-opacity="0.8" stroke-linejoin="round" /></svg>';

/**
 * The libraries of the user and their collections, to choose what sources
 * are shown from: a row with the names of what is checked, and a tree beneath
 * it that the button of the row shows and hides; dragging the divider up to
 * the row hides it too. In a wide panel the styles leave the tree only.
 */
class LibraryCategories {
    #container;
    #loadCollections;
    #tree = new CheckTree();
    #view;
    #treeBox = document.createElement("div");
    #button = document.createElement("button");
    #treeButton;
    #chips = document.createElement("div");
    #hiddenCount = document.createElement("span");
    /**
     * Settles once the saved choice is restored, which may wait for the
     * collections of some libraries.
     * @type {Promise<void>}
     */
    #ready = Promise.resolve();
    /** Bumped by whatever makes the choice being restored outdated. */
    #generation = 0;
    /** @type {Array<() => void>} */
    #subscribers = [];

    /**
     * @param {HTMLElement} container - with the element that shows the
     *  sources in it
     * @param {(groupId: string|null) => Promise<Array<ZoteroCollection>>} loadCollections
     *  - the collections of a group library, or of the user library for null
     */
    constructor(container, loadCollections) {
        this.#container = container;
        this.#loadCollections = loadCollections;

        const pane = document.createElement("div");
        pane.className = "categories";
        pane.appendChild(this.#createHeader());
        this.#treeButton = new Button(this.#button, { variant: "secondary-icon", size: "small" });
        this.#treeButton.subscribe((/** @type {{type: string}} */ event) => {
            if (event.type === "button:click") this.#setCollapsed(!this.#isCollapsed());
        });
        pane.appendChild(this.#treeBox);
        this.#view = new TreeView(this.#treeBox, this.#tree, {
            getTexts: () => ({ loading: translate("Loading..."), only: translate("Only") }),
            loadChildren: (id) => this.#loadLibrary(id),
        });
        this.#view.subscribe(() => this.#onChange());

        container.prepend(pane);
        new PaneDivider(pane, SIZE_KEY, "after").onCollapse(() => this.#setCollapsed(true));
        // Hidden until the user opens it.
        this.#setCollapsed(localStorage.getItem(COLLAPSED_KEY) !== "false");
        this.#showNames();
        if (typeof ResizeObserver === "function") {
            new ResizeObserver(() => this.#fitChips()).observe(this.#chips);
        }
    }

    /**
     * Shows the user library and the given groups, each with its collections
     * loaded when opened, and checks what was checked last time.
     * @param {Array<UserGroupInfo>} groups
     */
    setGroups(groups) {
        this.#tree.setRoots(buildLibraryNodes(groups));
        this.#view.render();
        this.#ready = this.#restore();
    }

    clear() {
        this.#generation++;
        this.#tree.setRoots([]);
        this.#view.render();
        this.#showChips();
    }

    /** Shows the names in the language of the editor, once it is there. */
    translate() {
        translateLibraryNodes(this.#tree);
        this.#view.updateNames();
        this.#showChips();
        this.#showNames();
    }

    /** Unfolds the tree. */
    open() {
        this.#setCollapsed(false);
    }

    /**
     * What is checked, in the order of the tree. A library is one place with
     * all its collections; a collection is a place without its subcollections.
     * @returns {Promise<Array<LibraryPlace>>}
     */
    async getPlaces() {
        await this.#ready;
        /** @type {Array<LibraryPlace>} */
        const places = [];
        /** @param {Array<CheckTreeNode>} nodes */
        const collect = (nodes) => {
            nodes.forEach((node) => {
                const isChecked = this.#tree.getState(node.id) === "checked";
                if (isChecked && node.data && node.data.numItems !== 0) {
                    places.push({
                        groupId: node.data.groupId,
                        collectionKey: node.data.collectionKey,
                        name: node.text,
                        path: getPath(node),
                    });
                }
                if (!isChecked || node.holds !== "all") collect(node.children || []);
            });
        };
        collect(this.#tree.getRoots());
        return places;
    }

    /** @returns {boolean} whether nothing is checked */
    isEmpty() {
        return this.#tree.getChecked().length === 0;
    }

    /** @param {() => void} callback - told when the user changed the choice */
    subscribe(callback) {
        this.#subscribers.push(callback);
    }

    #onChange() {
        // What was being restored gives way to it.
        this.#generation++;
        this.#ready = Promise.resolve();
        this.#save();
        this.#showChips();
        this.#subscribers.forEach((cb) => cb());
    }

    /**
     * @param {string} id - the node of a library
     * @returns {Promise<Array<CheckTreeNodeSpec>>}
     */
    async #loadLibrary(id) {
        const library = this.#tree.getNode(id);
        if (!library) return [];
        return buildCollectionNodes(library, await this.#loadCollections(library.data.groupId));
    }

    #save() {
        const ids = this.#tree
            .getChecked()
            .map(({ node, isWhole }) => (isWhole ? node.id : ALONE + node.id));
        if (ids.length === 0) {
            localStorage.removeItem(CHECKED_KEY);
        } else {
            localStorage.setItem(CHECKED_KEY, JSON.stringify(ids));
        }
    }

    /**
     * Checks what was saved. A collection can be checked only once the
     * collections of its library are known, so those libraries load first.
     * @returns {Promise<void>}
     */
    async #restore() {
        const generation = ++this.#generation;
        const ids = getSavedIds();
        this.#check(ids);
        this.#view.expand(MY_LIBRARY);
        this.#view.expand(GROUP_LIBRARIES);

        const libraries = ids
            .filter((id) => id.includes(":"))
            .map((id) => withoutMark(id).split(":")[0]);
        await Promise.all(
            Array.from(new Set(libraries)).map((library) =>
                this.#view.load(library).catch((error) => {
                    console.error("Failed to load the collections of " + library + ":", error);
                }),
            ),
        );
        // Shown anew or changed by the user meanwhile.
        if (generation !== this.#generation) {
            return;
        }
        this.#check(ids);
        if (this.isEmpty()) {
            // Nothing saved is there any more.
            this.#check([MY_LIBRARY, GROUP_LIBRARIES]);
        }
        this.#tree.getChecked().forEach(({ node }) => {
            for (let parent = node.parent; parent; parent = parent.parent) {
                this.#view.expand(parent.id);
            }
        });
    }

    /** @param {Array<string>} ids - as saved; unknown ones are skipped */
    #check(ids) {
        this.#tree.uncheckAll();
        ids.forEach((id) => {
            if (id.startsWith(ALONE)) this.#tree.checkAlone(withoutMark(id));
            else this.#tree.check(id);
        });
        this.#view.updateMarks();
        this.#showChips();
    }

    /** Tells what the tree and its button are. */
    #showNames() {
        const name = translate("Collections");
        this.#button.title = name;
        this.#treeBox.setAttribute("aria-label", name);
    }

    /** @returns {HTMLElement} the row with the names and the button */
    #createHeader() {
        const header = document.createElement("div");
        header.className = "categories-header";
        this.#chips.className = "categories-chips";
        header.appendChild(this.#chips);
        this.#button.innerHTML = COLLECTIONS_ICON;
        header.appendChild(this.#button);
        return header;
    }

    #isCollapsed() {
        return this.#container.classList.contains("categories-collapsed");
    }

    /** @param {boolean} isCollapsed */
    #setCollapsed(isCollapsed) {
        this.#container.classList.toggle("categories-collapsed", isCollapsed);
        this.#treeButton.setPressed(!isCollapsed);
        localStorage.setItem(COLLAPSED_KEY, String(isCollapsed));
    }

    /** Names what is checked. */
    #showChips() {
        this.#chips.textContent = "";
        // There is nothing to choose from until the libraries are known.
        if (this.#tree.getRoots().length === 0) return;
        const checked = this.#tree.getChecked();
        // The page asks to choose something in place of the sources.
        this.#container.classList.toggle("categories-empty", checked.length === 0);
        if (checked.length === 0) {
            this.#chips.textContent = translate("No items selected");
            return;
        }
        checked.forEach(({ node, isWhole }) => {
            const chip = document.createElement("span");
            chip.className = "categories-chip";
            chip.title = getPath(node);
            const name = document.createElement("span");
            name.textContent = node.text;
            chip.appendChild(name);
            const remove = document.createElement("span");
            remove.className = "categories-chip-remove";
            remove.textContent = "×";
            remove.title = translate("Remove");
            remove.setAttribute("role", "button");
            remove.addEventListener("click", () => this.#uncheck(node, isWhole));
            chip.appendChild(remove);
            this.#chips.appendChild(chip);
        });
        this.#chips.appendChild(this.#hiddenCount);
        this.#fitChips();
    }

    /**
     * @param {CheckTreeNode} node
     * @param {boolean} isWhole - whether with what is beneath it
     */
    #uncheck(node, isWhole) {
        if (isWhole) {
            this.#tree.uncheck(node.id);
        } else {
            this.#tree.uncheckAlone(node.id);
        }
        this.#view.updateMarks();
        this.#onChange();
    }

    /** Hides the chips the row has no room for and tells how many they are. */
    #fitChips() {
        const chips = /** @type {Array<HTMLElement>} */ (
            Array.from(this.#chips.querySelectorAll(".categories-chip"))
        );
        chips.forEach((chip) => (chip.style.display = ""));
        this.#hiddenCount.textContent = "";
        for (let shown = chips.length - 1; shown > 0; shown--) {
            if (this.#chips.scrollWidth <= this.#chips.clientWidth) break;
            chips[shown].style.display = "none";
            this.#hiddenCount.textContent = "+" + (chips.length - shown);
        }
        this.#hiddenCount.title = chips
            .filter((chip) => chip.style.display === "none")
            .map((chip) => chip.title)
            .join("\n");
    }
}

/**
 * @param {string} id - as saved
 * @returns {string} the id of the node
 */
function withoutMark(id) {
    return id.startsWith(ALONE) ? id.substring(ALONE.length) : id;
}

/** @returns {Array<string>} */
function getSavedIds() {
    /** @type {any} */
    let saved = null;
    try {
        saved = JSON.parse(localStorage.getItem(CHECKED_KEY) || "null");
    } catch (e) {
        saved = null;
    }
    if (!Array.isArray(saved) || saved.length === 0) {
        return [MY_LIBRARY, GROUP_LIBRARIES];
    }
    return saved.map(String);
}

/**
 * @param {CheckTreeNode} node
 * @returns {string}
 */
function getPath(node) {
    const names = [node.text];
    for (let parent = node.parent; parent; parent = parent.parent) {
        // The heading of the groups says nothing about a place.
        if (parent.data) names.unshift(parent.text);
    }
    return names.join(" / ");
}

export { LibraryCategories };
