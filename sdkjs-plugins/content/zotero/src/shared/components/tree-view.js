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

/// <reference path="./types.js" />

/** @typedef {import("./check-tree.js").CheckTree} CheckTree */

/**
 * A node on the page: its row, and the box its children are in.
 * @typedef {Object} TreeViewNode
 * @property {CheckTreeNode} node
 * @property {HTMLElement} row
 * @property {HTMLElement} branch
 */

/**
 * A CheckTree on the page, always open to view. A click anywhere on a row
 * works as one on its checkbox; the button at the end of the row, seen while
 * the row is pointed at or the Tab key is on it, unchecks everything else.
 */
class TreeView {
    static #INDENT = 14;

    #container;
    #tree;
    #options;
    /** @type {Map<string, TreeViewNode>} */
    #shown = new Map();
    /** @type {Map<string, Promise<void>>} */
    #loading = new Map();
    /** @type {Array<(event: TreeViewEventType) => void>} */
    #subscribers = [];

    /**
     * @param {HTMLElement} container
     * @param {CheckTree} tree
     * @param {TreeViewOptionsType} options
     */
    constructor(container, tree, options) {
        this.#container = container;
        this.#tree = tree;
        this.#options = options;
        container.classList.add("tree-view");
        container.setAttribute("role", "tree");
        container.setAttribute("aria-multiselectable", "true");
        container.addEventListener("click", (e) => this.#onClick(e));
        container.addEventListener("keydown", (e) => this.#onKeyDown(e));
    }

    /** Shows the tree anew, its nodes replaced, all branches closed. */
    render() {
        this.#shown.clear();
        this.#loading.clear();
        this.#container.textContent = "";
        this.#append(this.#container, this.#tree.getRoots(), 0);
        this.updateNames();
        this.updateMarks();
    }

    /** Shows the marks of the tree as they are now. */
    updateMarks() {
        this.#shown.forEach(({ row }, id) => {
            const state = this.#tree.getState(id);
            row.classList.toggle("checkbox--checked", state === "checked");
            row.classList.toggle("checkbox--indeterminate", state === "indeterminate");
            row.setAttribute(
                "aria-checked",
                state === "indeterminate" ? "mixed" : String(state === "checked"),
            );
        });
    }

    /** Shows the names of the nodes and the texts as they are now. */
    updateNames() {
        const texts = this.#options.getTexts();
        this.#shown.forEach(({ node, row }) => {
            const label = /** @type {HTMLElement} */ (row.querySelector(".tree-view-label"));
            label.textContent = node.text;
            label.title = node.text;
            const only = /** @type {HTMLElement} */ (row.querySelector(".tree-view-only"));
            only.textContent = texts.only;
        });
    }

    /**
     * Opens the branch of a node, loading its children if need be.
     * @param {string} id
     */
    expand(id) {
        const shown = this.#shown.get(id);
        if (shown) this.#setExpanded(shown, true);
    }

    /**
     * Makes sure the children of a lazy node are known, without opening it.
     * @param {string} id
     * @returns {Promise<void>} rejects if they could not be loaded
     */
    load(id) {
        const shown = this.#shown.get(id);
        if (!shown || shown.node.children || !this.#options.loadChildren) {
            return Promise.resolve();
        }
        let loading = this.#loading.get(id);
        if (!loading) {
            loading = this.#load(shown, this.#options.loadChildren(id));
            this.#loading.set(id, loading);
        }
        return loading;
    }

    /**
     * @param {(event: TreeViewEventType) => void} callback - told when the
     *  user changed the marks
     * @returns {{unsubscribe: () => void}}
     */
    subscribe(callback) {
        this.#subscribers.push(callback);
        return {
            unsubscribe: () => {
                this.#subscribers = this.#subscribers.filter((cb) => cb !== callback);
            },
        };
    }

    /**
     * @param {TreeViewNode} shown
     * @param {Promise<Array<CheckTreeNodeSpec>>} request
     * @returns {Promise<void>}
     */
    async #load(shown, request) {
        const { node, branch } = shown;
        const depth = Number(shown.row.getAttribute("aria-level"));
        const message = document.createElement("div");
        message.className = "tree-view-loading";
        message.style.paddingLeft = this.#indent(depth + 1);
        message.textContent = this.#options.getTexts().loading;
        branch.appendChild(message);
        try {
            const specs = await request;
            // The tree may have been replaced meanwhile.
            if (this.#shown.get(node.id) !== shown) return;
            this.#tree.setChildren(node.id, specs);
            this.#append(branch, node.children || [], depth);
            this.#showExpander(shown);
            this.updateNames();
            this.updateMarks();
        } catch (error) {
            // Opened again, it is asked for again.
            this.#setExpanded(shown, false);
            throw error;
        } finally {
            message.remove();
            if (this.#shown.get(node.id) === shown) this.#loading.delete(node.id);
        }
    }

    /**
     * @param {HTMLElement} box
     * @param {Array<CheckTreeNode>} nodes
     * @param {number} depth
     */
    #append(box, nodes, depth) {
        nodes.forEach((node) => {
            const row = this.#createRow(node, depth);
            const branch = document.createElement("div");
            branch.setAttribute("role", "group");
            branch.style.display = "none";
            const shown = { node, row, branch };
            this.#shown.set(node.id, shown);
            this.#showExpander(shown);
            box.appendChild(row);
            box.appendChild(branch);
            this.#append(branch, node.children || [], depth + 1);
        });
    }

    /**
     * @param {CheckTreeNode} node
     * @param {number} depth
     * @returns {HTMLElement}
     */
    #createRow(node, depth) {
        const row = document.createElement("div");
        row.className = "tree-view-row";
        row.dataset.id = node.id;
        row.style.paddingLeft = this.#indent(depth);
        row.setAttribute("role", "treeitem");
        row.setAttribute("aria-level", String(depth + 1));
        row.setAttribute("tabindex", "0");

        const expander = document.createElement("span");
        expander.className = "tree-view-expander";
        expander.appendChild(document.createElement("b"));
        row.appendChild(expander);

        row.appendChild(this.#createCheckbox());

        const label = document.createElement("span");
        label.className = "tree-view-label";
        row.appendChild(label);

        const only = document.createElement("span");
        only.className = "tree-view-only";
        only.setAttribute("role", "button");
        only.setAttribute("tabindex", "0");
        row.appendChild(only);
        return row;
    }

    /** @param {number} depth */
    #indent(depth) {
        return 2 + depth * TreeView.#INDENT + "px";
    }

    /** @returns {HTMLElement} the look of a Checkbox, without the input */
    #createCheckbox() {
        const checkbox = document.createElement("span");
        checkbox.className = "tree-view-checkbox";
        const visual = document.createElement("span");
        visual.className = "checkbox-visual";
        checkbox.appendChild(visual);

        const svgNS = "http://www.w3.org/2000/svg";
        const checkmark = document.createElementNS(svgNS, "svg");
        checkmark.setAttribute("viewBox", "0 0 10 8");
        checkmark.setAttribute("class", "checkbox-checkmark");
        const path = document.createElementNS(svgNS, "path");
        path.setAttribute("d", "M0.682129 3.40702L3.68213 6.20702L9.18218 0.707116");
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "currentColor");
        path.setAttribute("stroke-width", "2");
        checkmark.appendChild(path);
        visual.appendChild(checkmark);

        const line = document.createElement("span");
        line.className = "checkbox-indeterminate";
        visual.appendChild(line);
        return checkbox;
    }

    /** @param {TreeViewNode} shown */
    #canExpand({ node }) {
        // The children of a lazy node are unknown: it may have some.
        return !node.children || node.children.length > 0;
    }

    /** @param {TreeViewNode} shown */
    #isExpanded({ branch }) {
        return branch.style.display !== "none";
    }

    /** @param {TreeViewNode} shown */
    #showExpander(shown) {
        const bCanExpand = this.#canExpand(shown);
        const bExpanded = bCanExpand && this.#isExpanded(shown);
        shown.row.classList.toggle("tree-view-row-leaf", !bCanExpand);
        shown.row.classList.toggle("tree-view-row-open", bExpanded);
        if (bCanExpand) {
            shown.row.setAttribute("aria-expanded", String(bExpanded));
        } else {
            shown.row.removeAttribute("aria-expanded");
        }
    }

    /**
     * @param {TreeViewNode} shown
     * @param {boolean} bExpanded
     */
    #setExpanded(shown, bExpanded) {
        shown.branch.style.display = bExpanded && this.#canExpand(shown) ? "" : "none";
        this.#showExpander(shown);
        if (bExpanded) {
            this.load(shown.node.id).catch((error) => {
                console.error("Failed to load " + shown.node.id + ":", error);
            });
        }
    }

    /**
     * @param {EventTarget|null} target
     * @returns {TreeViewNode|null} the node whose row it is in
     */
    #nodeAt(target) {
        const row = target instanceof Element ? target.closest(".tree-view-row") : null;
        const id = row instanceof HTMLElement ? row.dataset.id : null;
        return (id && this.#shown.get(id)) || null;
    }

    /** @param {MouseEvent} e */
    #onClick(e) {
        const shown = this.#nodeAt(e.target);
        if (!shown) {
            return;
        }
        const target = /** @type {Element} */ (e.target);
        if (target.closest(".tree-view-expander")) {
            this.#setExpanded(shown, !this.#isExpanded(shown));
        } else if (target.closest(".tree-view-only")) {
            this.#checkOnly(shown.node.id);
        } else {
            this.#toggle(shown.node.id);
        }
    }

    /** @param {KeyboardEvent} e */
    #onKeyDown(e) {
        const shown = this.#nodeAt(e.target);
        if (!shown) {
            return;
        }
        switch (e.key) {
            case "Enter":
            case " ":
                if (e.target === shown.row) this.#toggle(shown.node.id);
                else this.#checkOnly(shown.node.id);
                break;
            case "ArrowRight":
                this.#setExpanded(shown, true);
                break;
            case "ArrowLeft":
                if (this.#isExpanded(shown)) {
                    this.#setExpanded(shown, false);
                } else if (shown.node.parent) {
                    this.#shown.get(shown.node.parent.id)?.row.focus();
                }
                break;
            case "ArrowDown":
            case "ArrowUp":
                this.#focusNext(shown, e.key === "ArrowDown" ? 1 : -1);
                break;
            default:
                return;
        }
        e.preventDefault();
    }

    /**
     * @param {TreeViewNode} shown
     * @param {1|-1} step
     */
    #focusNext(shown, step) {
        const rows = Array.from(this.#container.querySelectorAll(".tree-view-row")).filter((row) => {
            for (let el = row.parentElement; el && el !== this.#container; el = el.parentElement) {
                if (el.style.display === "none") return false;
            }
            return true;
        });
        const next = rows[rows.indexOf(shown.row) + step];
        if (next instanceof HTMLElement) {
            next.focus();
        }
    }

    /** @param {string} id */
    #toggle(id) {
        if (this.#tree.getState(id) === "checked") {
            this.#tree.uncheck(id);
        } else {
            this.#tree.check(id);
        }
        this.#onChange();
    }

    /** @param {string} id */
    #checkOnly(id) {
        this.#tree.uncheckAll();
        this.#tree.check(id);
        this.#onChange();
    }

    #onChange() {
        this.updateMarks();
        this.#subscribers.forEach((cb) => cb({ type: "treeview:change" }));
    }
}

export { TreeView };
