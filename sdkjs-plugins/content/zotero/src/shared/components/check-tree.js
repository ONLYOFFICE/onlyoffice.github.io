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

/**
 * The marks of a tree of checkboxes. A node has a mark of its own, next to
 * those of its children, unless its spec tells otherwise, see
 * CheckTreeNodeSpec. Children may be loaded later: they get the mark of a
 * node that holds all that is beneath it.
 */
class CheckTree {
    /** @type {Array<CheckTreeNode>} */
    #roots = [];
    /** @type {Map<string, CheckTreeNode>} */
    #byId = new Map();

    /**
     * Replaces the whole tree; every node starts unchecked.
     * @param {Array<CheckTreeNodeSpec>} specs
     */
    setRoots(specs) {
        this.#byId.clear();
        this.#roots = specs.map((spec) => this.#create(spec, null));
    }

    /** @returns {Array<CheckTreeNode>} */
    getRoots() {
        return this.#roots;
    }

    /**
     * @param {string} id
     * @returns {CheckTreeNode|null}
     */
    getNode(id) {
        return this.#byId.get(id) || null;
    }

    /**
     * Gives a lazy node its children.
     * @param {string} id
     * @param {Array<CheckTreeNodeSpec>} specs
     */
    setChildren(id, specs) {
        const node = this.#byId.get(id);
        if (node && !node.children) {
            node.children = specs.map((spec) => this.#create(spec, node));
            if (node.checked) this.#mark(node, true);
        }
    }

    /**
     * @param {string} id
     * @returns {CheckState}
     */
    getState(id) {
        const node = this.#byId.get(id);
        if (!node) {
            return "unchecked";
        }
        if (this.#isChecked(node)) {
            return "checked";
        }
        return this.#hasCheckedChild(node) ? "indeterminate" : "unchecked";
    }

    /**
     * What is checked, from the roots down. A node checked with all that is
     * beneath it stands for it.
     * @returns {Array<{node: CheckTreeNode, isWhole: boolean}>}
     */
    getChecked() {
        /** @type {Array<{node: CheckTreeNode, isWhole: boolean}>} */
        const checked = [];
        /** @param {Array<CheckTreeNode>} nodes */
        const collect = (nodes) => {
            nodes.forEach((node) => {
                const isWhole = this.#isWhole(node);
                if (isWhole || this.#isChecked(node)) checked.push({ node, isWhole });
                if (!isWhole) collect(node.children || []);
            });
        };
        collect(this.#roots);
        return checked;
    }

    /**
     * Checks a node with all that is beneath it.
     * @param {string} id
     */
    check(id) {
        const node = this.#byId.get(id);
        if (node) this.#mark(node, true);
    }

    /**
     * Checks a node without what is beneath it, where the two are told apart.
     * @param {string} id
     */
    checkAlone(id) {
        const node = this.#byId.get(id);
        if (node) {
            if (node.holds === "own") node.checked = true;
            else this.#mark(node, true);
        }
    }

    /**
     * Unchecks a node with all that is beneath it.
     * @param {string} id
     */
    uncheck(id) {
        const node = this.#byId.get(id);
        if (!node) {
            return;
        }
        this.#mark(node, false);
        for (let parent = node.parent; parent; parent = parent.parent) {
            // It has not all of its content checked any more.
            if (parent.holds === "all") parent.checked = false;
        }
    }

    /**
     * Unchecks a node and leaves what is beneath it as it is.
     * @param {string} id
     */
    uncheckAlone(id) {
        const node = this.#byId.get(id);
        if (node) node.checked = false;
    }

    uncheckAll() {
        this.#roots.forEach((root) => this.#mark(root, false));
    }

    /**
     * @param {CheckTreeNodeSpec} spec
     * @param {CheckTreeNode|null} parent
     * @returns {CheckTreeNode}
     */
    #create(spec, parent) {
        /** @type {CheckTreeNode} */
        const node = {
            id: spec.id,
            text: spec.text,
            data: spec.data,
            holds: spec.holds || "own",
            parent: parent,
            children: null,
            checked: false,
        };
        this.#byId.set(node.id, node);
        if (!spec.lazy) {
            node.children = (spec.children || []).map((child) => this.#create(child, node));
        }
        return node;
    }

    /**
     * @param {CheckTreeNode} node
     * @param {boolean} checked
     */
    #mark(node, checked) {
        node.checked = checked;
        (node.children || []).forEach((child) => this.#mark(child, checked));
    }

    /**
     * @param {CheckTreeNode} node
     * @returns {boolean}
     */
    #isChecked(node) {
        if (node.holds === "children") {
            const children = node.children || [];
            return children.length > 0 && children.every((child) => this.#isChecked(child));
        }
        return node.checked;
    }

    /**
     * @param {CheckTreeNode} node
     * @returns {boolean} whether it is checked with all that is beneath it
     */
    #isWhole(node) {
        return (
            this.#isChecked(node) &&
            (node.children || []).every((child) => this.#isWhole(child))
        );
    }

    /**
     * @param {CheckTreeNode} node
     * @returns {boolean}
     */
    #hasCheckedChild(node) {
        return (node.children || []).some(
            (child) => this.#isChecked(child) || this.#hasCheckedChild(child),
        );
    }
}

export { CheckTree };
