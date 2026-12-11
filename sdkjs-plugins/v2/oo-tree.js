/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * ONLYOFFICE plugin UI, v2: <oo-tree>, a tree in the editor's style, with
 * checkboxes or with one chosen item.
 *
 *   <oo-tree checkable aria-label="Collections" style="height: 200px">
 *       <ul>
 *           <li data-id="a">Articles
 *               <ul><li data-id="a1" data-checked>2024</li></ul>
 *           </li>
 *           <li data-id="b" data-lazy>Books</li>
 *       </ul>
 *   </oo-tree>
 *
 * Without the module the nested list is shown. With it the list becomes
 * the tree (roles tree and treeitem, aria-expanded, aria-checked="mixed")
 * and goes away. The nodes may also come from JS:
 *
 *   tree.loadChildren = async (node) => [{ id: "b1", text: "Novels" }];
 *   tree.setNodes([{ id: "a", text: "Articles", children: [...] }, { id: "b", text: "Books", lazy: true }]);
 *   tree.addEventListener("change", () => console.log(tree.getCheckedIds()));
 *
 * Attributes of <oo-tree>:
 *   checkable   checkboxes; a branch is checked, unchecked or mixed by its
 *               children (CheckTree); without it one item is chosen
 * In the list: data-id, data-lazy (children from loadChildren),
 * data-checked, data-selected, data-disabled on the <li>.
 *
 * Properties and methods of <oo-tree>:
 *   setNodes(nodes)   {id, text, children?, lazy?, disabled?, data?}
 *   getNode(id)       the node: id, text, data, parent, children (null
 *                     while not loaded); do not change it
 *   getCheckedIds(), setCheckedIds(ids)   a checked branch stands for its
 *                     subtree, so its children are not listed
 *   value             the id of the chosen item, without checkable
 *   loadChildren      async function (node) returning its children
 *   expand(id), collapse(id)
 *   filter(query)     shows the loaded items whose text has every word,
 *                     with their parents; returns how many matched
 * It sends "change" (bubbles) when the user checks or chooses an item.
 *
 * Keys: ↑ ↓ Home End PageUp PageDown move, → opens a branch or goes to
 * its first child, ← closes it or goes to the parent, Space and Enter
 * check or choose, letters jump to the next item starting with them.
 *
 * Inside <oo-select> the tree never takes the focus: the select passes its
 * keys. Tree, exported by this module, is the same tree on any element,
 * without the custom element.
 */
import { CheckTree } from "./oo-check-tree.js";
import { whenDocumentParsed } from "./oo-when-parsed.js";
import "./oo-theme.js";

const PAGE_STEP = 10;
const TYPEAHEAD_RESET_MS = 700;

let nextTreeNumber = 1;

function hasChildren(node) {
    return node.children === null || node.children.length > 0;
}

function queryWords(query) {
    return String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
}

/**
 * The tree's behavior on a given element: rows, marks, keys and mouse.
 */
export class Tree {
    #element;
    #options;
    #marks;
    #idPrefix;
    /** @type {Set<string>} */
    #expanded = new Set();
    /** @type {Set<string>} */
    #loading = new Set();
    /** Visible rows in order: {node, element, level}. */
    #rows = [];
    /** @type {Map<string, string>} node id -> row element id */
    #rowIds = new Map();
    #nextRowNumber = 0;
    #activeId = null;
    #selectedId = null;
    #words = [];
    #typeaheadText = "";
    #typeaheadTimer = 0;
    /** @type {function(object): Promise<Array>|null} */
    #loadChildren = null;

    /**
     * @param {HTMLElement} element - becomes the role="tree" element
     * @param {{checkable?: boolean, focusable?: boolean, typeahead?: boolean,
     *   onChange?: function(): void, onRender?: function(): void, onActiveChange?: function(string): void}} [options]
     *  focusable: the element takes the focus itself (a tree on the page);
     *  otherwise the control that has it passes its keys to handleKeydown().
     *  onChange: the user checked or chose an item; onRender: the rows were
     *  drawn again, after any change, also one made from code.
     */
    constructor(element, options) {
        this.#element = element;
        this.#options = Object.assign({
            checkable: false,
            focusable: true,
            typeahead: true,
            onChange: null,
            onRender: null,
            onActiveChange: null
        }, options);
        this.#marks = new CheckTree();
        this.#idPrefix = (element.id || "oo-tree-" + nextTreeNumber++) + "-item-";

        element.classList.add("oo-tree");
        element.setAttribute("role", "tree");

        if (this.#options.focusable) {
            element.tabIndex = 0;
            element.addEventListener("keydown", (event) => this.handleKeydown(event));
            element.addEventListener("focus", () => {
                if (!this.#activeId || !this.#rowOf(this.#activeId))
                    this.activateSelected();
            });
        } else {
            // Keep the focus where it is: in the combobox or the search field.
            element.addEventListener("mousedown", (event) => event.preventDefault());
            element.addEventListener("mousemove", (event) => {
                const row = this.#rowOfEvent(event);
                if (row && row.node.id !== this.#activeId)
                    this.#activate(row.node.id, false);
            });
        }
        element.addEventListener("click", (event) => this.#onClick(event));
    }

    set loadChildren(fn) {
        this.#loadChildren = typeof fn === "function" ? fn : null;
    }

    get loadChildren() {
        return this.#loadChildren;
    }

    /**
     * Replaces all the nodes. Open branches and marks are forgotten.
     * @param {Array<object>} specs - {id, text, children?, lazy?, disabled?, data?}
     */
    setNodes(specs) {
        this.#marks.setRoots(specs || []);
        this.#expanded.clear();
        this.#loading.clear();
        if (this.#selectedId && !this.#marks.getNode(this.#selectedId))
            this.#selectedId = null;
        this.#render();
    }

    getNode(id) {
        return this.#marks.getNode(id);
    }

    getCheckedIds() {
        return this.#marks.getCheckedIds();
    }

    /** @param {Array<string>} ids */
    setCheckedIds(ids) {
        this.#marks.setCheckedIds((ids || []).map(String));
        this.#render();
    }

    /** The chosen item's id, or "" (a tree without checkboxes). */
    get selectedId() {
        return this.#selectedId || "";
    }

    /** Choosing an item from code also opens the branches around it. */
    set selectedId(id) {
        const node = id ? this.#marks.getNode(String(id)) : null;
        this.#selectedId = node ? node.id : null;
        for (let parent = node && node.parent; parent; parent = parent.parent)
            this.#expanded.add(parent.id);
        this.#render();
    }

    /**
     * Opens a branch, loading its children first when they are not there.
     * @param {string} id
     * @returns {Promise<void>}
     */
    async expand(id) {
        const node = this.#marks.getNode(id);
        if (!node || !hasChildren(node) || this.#loading.has(node.id))
            return;
        if (node.children === null) {
            if (!this.#loadChildren) {
                node.children = [];
                this.#render();
                return;
            }
            this.#loading.add(node.id);
            this.#render();
            try {
                const specs = await this.#loadChildren(node);
                if (this.#marks.getNode(node.id) === node)
                    this.#marks.setChildren(node.id, Array.isArray(specs) ? specs : []);
            } catch (err) {
                console.error("Tree: loadChildren failed for", node.id, err);
                this.#loading.delete(node.id);
                this.#render();
                return;
            }
            this.#loading.delete(node.id);
        }
        this.#expanded.add(node.id);
        this.#render();
    }

    /** @param {string} id */
    collapse(id) {
        if (this.#expanded.delete(String(id)))
            this.#render();
    }

    /**
     * Shows the loaded items whose text has every word of the query,
     * with their parents. An empty query shows the tree again.
     * @param {string} query
     * @returns {number} how many items matched
     */
    filter(query) {
        this.#words = queryWords(query);
        this.#render();
        if (!this.#words.length)
            return this.#rows.length;
        return this.#rows.filter((row) => this.#matches(row.node)).length;
    }

    /** Puts the cursor on the chosen item, or the first checked one, or the first row. */
    activateSelected() {
        let row = this.#selectedId ? this.#rowOf(this.#selectedId) : null;
        if (!row && this.#options.checkable)
            row = this.#rows.find((r) => this.#marks.getState(r.node) !== "unchecked");
        if (!row && this.#words.length)
            row = this.#rows.find((r) => this.#matches(r.node));
        if (!row)
            row = this.#rows[0];
        this.#activate(row ? row.node.id : null, true);
    }

    deactivate() {
        this.#activate(null, false);
    }

    /**
     * @param {KeyboardEvent} event
     * @returns {boolean} true if the key was used; the event is then prevented
     */
    handleKeydown(event) {
        if (event.altKey || event.ctrlKey || event.metaKey)
            return false;
        const rows = this.#rows;
        const index = rows.findIndex((row) => row.node.id === this.#activeId);
        const row = rows[index];
        const rtl = getComputedStyle(this.#element).direction === "rtl";
        let key = event.key;
        if (rtl && key === "ArrowLeft")
            key = "ArrowRight";
        else if (rtl && key === "ArrowRight")
            key = "ArrowLeft";

        let target = -1;
        switch (key) {
            case "ArrowDown":
                target = Math.min(rows.length - 1, index + 1);
                break;
            case "ArrowUp":
                target = index === -1 ? rows.length - 1 : Math.max(0, index - 1);
                break;
            case "Home":
                target = 0;
                break;
            case "End":
                target = rows.length - 1;
                break;
            case "PageDown":
                target = Math.min(rows.length - 1, index + PAGE_STEP);
                break;
            case "PageUp":
                target = Math.max(0, index - PAGE_STEP);
                break;
            case "ArrowRight":
                if (row && hasChildren(row.node)) {
                    if (!this.#isOpen(row.node))
                        this.expand(row.node.id);
                    else if (rows[index + 1] && rows[index + 1].level > row.level)
                        target = index + 1;
                }
                break;
            case "ArrowLeft":
                if (row && this.#isOpen(row.node) && !this.#words.length) {
                    this.collapse(row.node.id);
                } else if (row && row.node.parent) {
                    target = rows.findIndex((r) => r.node === row.node.parent);
                }
                break;
            case "Enter":
                if (row)
                    this.#choose(row);
                break;
            case " ":
                if (this.#typeaheadText)
                    return this.#typeahead(event);
                if (row)
                    this.#choose(row);
                break;
            default:
                return this.#typeahead(event);
        }
        if (target !== -1 && rows[target])
            this.#activate(rows[target].node.id, true);
        event.preventDefault();
        return true;
    }

    #typeahead(event) {
        if (!this.#options.typeahead || event.key.length !== 1 || !this.#rows.length)
            return false;
        clearTimeout(this.#typeaheadTimer);
        this.#typeaheadTimer = setTimeout(() => { this.#typeaheadText = ""; }, TYPEAHEAD_RESET_MS);
        this.#typeaheadText += event.key.toLowerCase();
        const text = this.#typeaheadText;
        const repeated = text.length > 1 && text.split("").every((ch) => ch === text[0]);
        const prefix = repeated ? text[0] : text;
        const current = this.#rows.findIndex((row) => row.node.id === this.#activeId);
        const start = current + (repeated || text.length === 1 ? 1 : 0);
        const count = this.#rows.length;
        for (let step = 0; step < count; step++) {
            const row = this.#rows[(start + step + count) % count];
            if (row.node.text.toLowerCase().indexOf(prefix) === 0) {
                this.#activate(row.node.id, true);
                break;
            }
        }
        event.preventDefault();
        return true;
    }

    #onClick(event) {
        const row = this.#rowOfEvent(event);
        if (!row)
            return;
        this.#activate(row.node.id, false);
        const onCaret = event.target instanceof Element && event.target.classList.contains("oo-tree__caret");
        if (onCaret && hasChildren(row.node)) {
            if (this.#isOpen(row.node))
                this.collapse(row.node.id);
            else
                this.expand(row.node.id);
            return;
        }
        this.#choose(row);
    }

    #choose(row) {
        const node = row.node;
        if (node.disabled)
            return;
        if (this.#options.checkable) {
            this.#marks.toggle(node.id);
        } else {
            if (this.#selectedId === node.id)
                return;
            this.#selectedId = node.id;
        }
        this.#render();
        if (this.#options.onChange)
            this.#options.onChange();
    }

    #isOpen(node) {
        if (this.#words.length)
            return !!node.children && node.children.some((child) => this.#isKept(child));
        return this.#expanded.has(node.id) && !!node.children;
    }

    #matches(node) {
        const text = node.text.toLowerCase();
        return this.#words.every((word) => text.indexOf(word) !== -1);
    }

    /** While filtering: the node matches or has a loaded descendant that does. */
    #isKept(node) {
        if (this.#matches(node))
            return true;
        return !!node.children && node.children.some((child) => this.#isKept(child));
    }

    #render() {
        const rows = [];
        const filtering = this.#words.length > 0;
        const add = (nodes, level) => {
            const shown = filtering ? nodes.filter((node) => this.#isKept(node)) : nodes;
            shown.forEach((node, i) => {
                rows.push({ node: node, level: level, position: i + 1, size: shown.length });
                if (this.#isOpen(node))
                    add(node.children, level + 1);
            });
        };
        add(this.#marks.getRoots(), 1);

        const fragment = document.createDocumentFragment();
        for (const row of rows) {
            row.element = this.#createRow(row);
            fragment.appendChild(row.element);
        }
        this.#element.querySelectorAll(":scope > .oo-tree__item").forEach((item) => item.remove());
        this.#element.appendChild(fragment);
        this.#rows = rows;

        // The cursor stays on its node, or moves to the nearest shown parent.
        let active = this.#activeId ? this.#marks.getNode(this.#activeId) : null;
        while (active && !this.#rowOf(active.id))
            active = active.parent;
        if (this.#activeId)
            this.#activate(active ? active.id : (rows[0] ? rows[0].node.id : null), false);
        if (this.#options.onRender)
            this.#options.onRender();
    }

    #createRow(row) {
        const node = row.node;
        const item = document.createElement("div");
        item.className = "oo-tree__item";
        item.id = this.#rowIdOf(node.id);
        item.setAttribute("role", "treeitem");
        item.setAttribute("aria-level", String(row.level));
        item.setAttribute("aria-setsize", String(row.size));
        item.setAttribute("aria-posinset", String(row.position));
        item.style.setProperty("--oo-tree-level", String(row.level));
        if (hasChildren(node))
            item.setAttribute("aria-expanded", this.#isOpen(node) ? "true" : "false");
        if (this.#loading.has(node.id))
            item.setAttribute("aria-busy", "true");
        if (node.disabled)
            item.setAttribute("aria-disabled", "true");
        if (this.#options.checkable) {
            const state = this.#marks.getState(node);
            item.setAttribute("aria-checked", state === "indeterminate" ? "mixed" : state === "checked" ? "true" : "false");
        } else {
            item.setAttribute("aria-selected", node.id === this.#selectedId ? "true" : "false");
        }
        if (node.id === this.#activeId)
            item.classList.add("oo-tree__item--active");

        const caret = document.createElement("span");
        caret.className = "oo-tree__caret";
        caret.setAttribute("aria-hidden", "true");
        item.appendChild(caret);
        if (this.#options.checkable) {
            const check = document.createElement("span");
            check.className = "oo-tree__check";
            check.setAttribute("aria-hidden", "true");
            item.appendChild(check);
        }
        const text = document.createElement("span");
        text.className = "oo-tree__text";
        text.textContent = node.text;
        item.appendChild(text);
        return item;
    }

    #rowIdOf(nodeId) {
        let id = this.#rowIds.get(nodeId);
        if (!id) {
            id = this.#idPrefix + this.#nextRowNumber++;
            this.#rowIds.set(nodeId, id);
        }
        return id;
    }

    #rowOf(nodeId) {
        return this.#rows.find((row) => row.node.id === nodeId) || null;
    }

    #rowOfEvent(event) {
        const item = event.target instanceof Element ? event.target.closest(".oo-tree__item") : null;
        if (!item || !this.#element.contains(item))
            return null;
        return this.#rows.find((row) => row.element === item) || null;
    }

    #activate(nodeId, scroll) {
        const previous = this.#activeId ? this.#rowOf(this.#activeId) : null;
        if (previous)
            previous.element.classList.remove("oo-tree__item--active");
        this.#activeId = nodeId;
        const row = nodeId ? this.#rowOf(nodeId) : null;
        if (row) {
            row.element.classList.add("oo-tree__item--active");
            if (scroll)
                this.#scrollToRow(row.element);
        }
        const rowId = row ? row.element.id : "";
        if (this.#options.focusable) {
            if (rowId)
                this.#element.setAttribute("aria-activedescendant", rowId);
            else
                this.#element.removeAttribute("aria-activedescendant");
        }
        if (this.#options.onActiveChange)
            this.#options.onActiveChange(rowId);
    }

    /** Scrolls the box the tree is in, and only it, so the row is in view. */
    #scrollToRow(item) {
        let box = this.#element;
        while (box && box !== document.body && box.scrollHeight <= box.clientHeight)
            box = box.parentElement;
        if (!box || box === document.body)
            return;
        const boxRect = box.getBoundingClientRect();
        const rect = item.getBoundingClientRect();
        if (rect.top < boxRect.top)
            box.scrollTop -= boxRect.top - rect.top;
        else if (rect.bottom > boxRect.bottom)
            box.scrollTop += rect.bottom - boxRect.bottom;
    }
}

/** Nodes, checked ids and the chosen id from the nested list of the page. */
function readList(list) {
    const checked = [];
    let selected = null;
    let number = 0;
    const read = (ul, path) => {
        const specs = [];
        for (const li of ul.children) {
            if (!(li instanceof HTMLLIElement))
                continue;
            const id = li.getAttribute("data-id") || path + "." + number++;
            const copy = li.cloneNode(true);
            copy.querySelectorAll("ul, ol").forEach((nested) => nested.remove());
            const spec = { id: id, text: copy.textContent.replace(/\s+/g, " ").trim() };
            if (li.hasAttribute("data-disabled"))
                spec.disabled = true;
            if (li.hasAttribute("data-checked"))
                checked.push(id);
            if (li.hasAttribute("data-selected"))
                selected = id;
            const nested = li.querySelector(":scope > ul, :scope > ol");
            if (nested)
                spec.children = read(nested, id);
            else if (li.hasAttribute("data-lazy"))
                spec.lazy = true;
            specs.push(spec);
        }
        return specs;
    };
    return { nodes: read(list, "node"), checked: checked, selected: selected };
}

class OOTreeElement extends HTMLElement {
    /** @type {Tree|null} */
    #tree = null;

    connectedCallback() {
        if (!this.#tree)
            whenDocumentParsed(() => this.#start());
    }

    setNodes(nodes) {
        this.#start();
        this.#tree.setNodes(nodes);
    }

    getNode(id) {
        this.#start();
        return this.#tree.getNode(id);
    }

    getCheckedIds() {
        this.#start();
        return this.#tree.getCheckedIds();
    }

    setCheckedIds(ids) {
        this.#start();
        this.#tree.setCheckedIds(ids);
    }

    get value() {
        return this.#tree ? this.#tree.selectedId : "";
    }

    set value(id) {
        this.#start();
        this.#tree.selectedId = id;
    }

    get loadChildren() {
        return this.#tree ? this.#tree.loadChildren : null;
    }

    set loadChildren(fn) {
        this.#start();
        this.#tree.loadChildren = fn;
    }

    get checkable() {
        return this.hasAttribute("checkable");
    }

    expand(id) {
        this.#start();
        return this.#tree.expand(id);
    }

    collapse(id) {
        this.#start();
        this.#tree.collapse(id);
    }

    filter(query) {
        this.#start();
        return this.#tree.filter(query);
    }

    /* For <oo-select>, which passes its keys to the tree inside it. */

    activateSelected() {
        this.#start();
        this.#tree.activateSelected();
    }

    deactivate() {
        if (this.#tree)
            this.#tree.deactivate();
    }

    handleKeydown(event) {
        this.#start();
        return this.#tree.handleKeydown(event);
    }

    #start() {
        if (this.#tree)
            return;
        const embedded = !!this.parentElement && !!this.parentElement.closest("oo-select");
        const list = this.querySelector(":scope > ul, :scope > ol");
        this.#tree = new Tree(this, {
            checkable: this.hasAttribute("checkable"),
            focusable: !embedded,
            onChange: () => this.dispatchEvent(new Event("change", { bubbles: true })),
            onRender: () => this.dispatchEvent(new Event("oo-render")),
            onActiveChange: (rowId) => this.dispatchEvent(new CustomEvent("oo-activechange", { detail: rowId }))
        });
        if (!embedded)
            this.classList.add("oo-tree--box");
        if (list) {
            const read = readList(list);
            list.remove();
            this.#tree.setNodes(read.nodes);
            if (read.checked.length)
                this.#tree.setCheckedIds(read.checked);
            if (read.selected)
                this.#tree.selectedId = read.selected;
        }
        this.setAttribute("data-oo-ready", "");
    }
}

if (!customElements.get("oo-tree"))
    customElements.define("oo-tree", OOTreeElement);

export { OOTreeElement as TreeElement };
