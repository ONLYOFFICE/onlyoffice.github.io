/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * ONLYOFFICE plugin UI, v2: the marks of a tree of checkboxes, without DOM.
 *
 *   import { CheckTree } from "./oo-check-tree.js";
 *   const marks = new CheckTree();
 *   marks.setRoots([
 *       { id: "a", text: "Articles", children: [{ id: "a1", text: "2024" }] },
 *       { id: "b", text: "Books", lazy: true }    // children come later
 *   ]);
 *   marks.toggle("a");          // checks "a" and "a1"
 *   marks.getState("a");        // "checked", "unchecked" or "indeterminate"
 *   marks.getCheckedIds();      // ["a"]: a checked node stands for its subtree
 *   marks.setChildren("b", [{ id: "b1", text: "Novels" }]);
 *
 * A node with children is checked when all of them are, unchecked when
 * none is, and indeterminate otherwise; marking it marks its whole
 * subtree. Children may be loaded later: until then the node keeps a mark
 * of its own, and the children it gets inherit it.
 *
 * Taken from the Zotero plugin (CheckTree). Works in a page and in Node.
 */
/**
 * @typedef {{id: string, text: string, children?: Array<CheckTreeNodeSpec>, lazy?: boolean, disabled?: boolean, data?: *}} CheckTreeNodeSpec
 * @typedef {{id: string, text: string, data: *, disabled: boolean, parent: CheckTreeNode|null, children: Array<CheckTreeNode>|null, checked: boolean}} CheckTreeNode
 *   children is null while they are not loaded.
 */

export class CheckTree {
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
        this.#roots = specs.map((spec) => this.#create(spec, null, false));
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
        return this.#byId.get(String(id)) || null;
    }

    /**
     * Gives a node its children. They take its mark; under an
     * indeterminate node (children given again) the marks inside are
     * kept where the ids are still there.
     * @param {string} id
     * @param {Array<CheckTreeNodeSpec>} specs
     */
    setChildren(id, specs) {
        const node = this.getNode(id);
        if (!node)
            return;
        const state = this.getState(node);
        const keep = state === "indeterminate" ? this.#checkedAmong(node.children || []) : [];
        this.#forget(node);
        const checked = state === "checked";
        node.checked = checked;
        node.children = specs.map((spec) => this.#create(spec, node, checked));
        for (const keptId of keep) {
            const kept = this.#byId.get(keptId);
            if (kept)
                this.#mark(kept, true);
        }
    }

    /**
     * @param {CheckTreeNode|string} nodeOrId
     * @returns {"checked"|"unchecked"|"indeterminate"}
     */
    getState(nodeOrId) {
        const node = typeof nodeOrId === "string" ? this.#byId.get(nodeOrId) : nodeOrId;
        if (!node)
            return "unchecked";
        if (!node.children || node.children.length === 0)
            return node.checked ? "checked" : "unchecked";
        let all = true;
        let none = true;
        for (const child of node.children) {
            const state = this.getState(child);
            if (state !== "checked")
                all = false;
            if (state !== "unchecked")
                none = false;
            if (!all && !none)
                return "indeterminate";
        }
        return all ? "checked" : "unchecked";
    }

    /**
     * Checks or unchecks a node with its whole subtree.
     * @param {string} id
     * @param {boolean} checked
     */
    setChecked(id, checked) {
        const node = this.getNode(id);
        if (node)
            this.#mark(node, checked);
    }

    /**
     * A checked node is unchecked; an unchecked or indeterminate one is
     * checked whole.
     * @param {string} id
     * @returns {boolean} whether the node is checked now
     */
    toggle(id) {
        const checked = this.getState(String(id)) !== "checked";
        this.setChecked(id, checked);
        return checked;
    }

    /**
     * Checks exactly the given nodes with their subtrees. Unknown ids
     * are skipped.
     * @param {Array<string>} ids
     */
    setCheckedIds(ids) {
        for (const node of this.#roots)
            this.#mark(node, false);
        for (const id of ids)
            this.setChecked(id, true);
    }

    /**
     * The checked nodes nearest the roots: a checked node stands for its
     * subtree, so its children are not listed. setCheckedIds() takes the
     * list back.
     * @returns {Array<string>}
     */
    getCheckedIds() {
        return this.#checkedAmong(this.#roots);
    }

    /**
     * @param {CheckTreeNodeSpec} spec
     * @param {CheckTreeNode|null} parent
     * @param {boolean} checked
     * @returns {CheckTreeNode}
     */
    #create(spec, parent, checked) {
        /** @type {CheckTreeNode} */
        const node = {
            id: String(spec.id),
            text: String(spec.text == null ? "" : spec.text),
            data: spec.data,
            disabled: !!spec.disabled,
            parent: parent,
            children: null,
            checked: checked
        };
        this.#byId.set(node.id, node);
        if (spec.children)
            node.children = spec.children.map((child) => this.#create(child, node, checked));
        else if (!spec.lazy)
            node.children = [];
        return node;
    }

    #mark(node, checked) {
        node.checked = checked;
        if (node.children) {
            for (const child of node.children)
                this.#mark(child, checked);
        }
    }

    /** The checked nodes nearest the given ones, the given ones included. */
    #checkedAmong(nodes) {
        const ids = [];
        for (const node of nodes) {
            const state = this.getState(node);
            if (state === "checked")
                ids.push(node.id);
            else if (state === "indeterminate" && node.children)
                ids.push.apply(ids, this.#checkedAmong(node.children));
        }
        return ids;
    }

    /** Drops the descendants of a node from the index. */
    #forget(node) {
        for (const child of node.children || []) {
            this.#forget(child);
            this.#byId.delete(child.id);
        }
    }
}
