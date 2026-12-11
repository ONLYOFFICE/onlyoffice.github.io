/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * ONLYOFFICE plugin UI, v2: a list of options to choose from.
 *
 *   import { Listbox } from "./oo-listbox.js";
 *   const listbox = new Listbox(element, {
 *       multiple: false,
 *       onSelect: (value) => {},          // the user chose or toggled an option
 *       onActiveChange: (optionId) => {}  // the highlighted option changed
 *   });
 *   listbox.setItems([
 *       { value: "a", text: "Apple" },
 *       { value: "p", text: "Pear", description: "A second, quieter line" },
 *       { label: "More", items: [{ value: "b", text: "Banana", disabled: true }] }
 *   ]);
 *
 * The list never takes the focus: the control that has it (a combobox
 * or a search field) passes its keys to handleKeydown() and points
 * aria-activedescendant at the id from onActiveChange. Keys: arrows,
 * Home, End, PageUp, PageDown, Enter; with typeahead, also letters (jump
 * to the next option starting with them) and Space (choose).
 *
 * A long list, such as thousands of citation styles, has only the rows in
 * view in the page, and the highlighted one: it opens and scrolls as fast
 * as a short one. The element is then its own scroll box, and two empty
 * elements take the space of the rows above and below the drawn ones.
 * Each option tells its place in the list (aria-posinset) and the list's
 * size (aria-setsize), which a screen reader cannot count then.
 *
 * Options that come page by page, as search results from a server:
 *
 *   listbox.loadMore = async () => {
 *       const page = await fetchNextPage();
 *       listbox.setItems(shown.concat(page.items));
 *       return page.hasNext;               // true while there may be more
 *   };
 *
 * The list calls it when the user scrolls, or moves with the keys, to
 * less than a view from its end; never by itself, as each page may be a
 * request against a rate limit. One call at a time, with aria-busy and a
 * spinner in the row at the end meanwhile. The paging ends when it
 * returns anything but true, or throws; setting loadMore starts it again.
 * While there may be more, aria-setsize is -1: the size is not known.
 */
const PAGE_STEP = 10;
const TYPEAHEAD_RESET_MS = 700;
/** A list of up to this many rows has them all in the page. */
const ALL_ROWS_UP_TO = 200;
/** Rows drawn above and below the ones in view, so that a scroll shows no gap. */
const ROWS_AROUND_VIEW = 8;
/** The height to draw rows for while the list is hidden, as it may open at that. */
const HIDDEN_VIEW_HEIGHT = 400;
/** Row heights before one is measured: an option, an option with a description, a group label. */
const ROW_HEIGHT_GUESS = [26, 42, 26];
const OPTION_KIND = 0;
const DESCRIBED_OPTION_KIND = 1;
const LABEL_KIND = 2;

let nextListboxNumber = 1;
/** @type {CanvasRenderingContext2D|null} */
let textMeasure = null;

/**
 * @typedef {{value: string, text: string, description?: string, disabled?: boolean}} ListboxOption
 *   description: a line under the text, its accessible description
 * @typedef {{label: string, items: Array<ListboxOption>}} ListboxGroup
 */

export class Listbox {
    #element;
    #options;
    #idPrefix;
    /**
     * Options in display order. element: made when first drawn; height: as
     * measured, 0 until then; group: an index in #groups, or -1.
     * @type {Array<{value: string, text: string, description: string, searchText: string, disabled: boolean, group: number, element: HTMLElement|null, height: number, position: number}>}
     */
    #entries = [];
    /** @type {Array<{label: string, element: HTMLElement|null, labelElement: HTMLElement|null, height: number}>} */
    #groups = [];
    /** What the list shows, in order: an entry's index, or (-1 - index) for a group's label. */
    #rows = [];
    /** For each entry, its index in #rows, or -1 while the search hides it. */
    #rowOfEntry = new Int32Array(0);
    /** Options shown at the top level, then in each group: what aria-setsize tells. */
    #setSizes = new Int32Array(1);
    /** Where each row starts, and last the height of all; null when it is to be counted again. */
    #offsets = null;
    /** Measured row heights by kind, 0 before the first. */
    #heightOfKind = [0, 0, 0];
    #elementIndex = new WeakMap();
    /** True while the list has only the rows in view in the page. */
    #isVirtual = false;
    /** The rows drawn: from #firstDrawn up to #endDrawn, and the active one out of view, or -1. */
    #firstDrawn = -1;
    #endDrawn = -1;
    #outOfViewRow = -1;
    /** @type {Array<number>} the indexes in #rows of the rows drawn */
    #drawnRows = [];
    /** The space of the rows above the drawn ones. */
    #spaceAbove;
    /** The space of the rows below the drawn ones; it is also as wide as the widest. */
    #spaceBelow;
    /** The width of the widest row in px, or 0 before it is measured. */
    #widestRow = 0;
    #viewWidth = -1;
    #selected = new Set();
    #activeIndex = -1;
    #typeaheadText = "";
    #typeaheadTimer = 0;
    /** @type {function(): Promise<boolean>|null} */
    #loadMore = null;
    /** True from setting loadMore until it returns anything but true. */
    #mayHaveMore = false;
    /** True while a call of loadMore runs. */
    #isLoading = false;
    /** Counts the settings of loadMore: a call made before the last one is not waited for. */
    #loadMoreSetting = 0;
    /**
     * The row at the end while there may be more options, with a spinner
     * seen while they load. It is there before: a scroll to the end shows
     * it, and the list does not grow when the loading starts.
     */
    #moreRow;
    /** Where the view was at the last scroll: the list asks for more when it moves down. */
    #lastScrollTop = 0;

    /**
     * @param {HTMLElement} element - becomes the role="listbox" element
     * @param {{multiple?: boolean, typeahead?: boolean, onSelect?: function(string): void, onActiveChange?: function(string): void}} [options]
     */
    constructor(element, options) {
        this.#element = element;
        this.#options = Object.assign({
            multiple: false,
            typeahead: false,
            onSelect: null,
            onActiveChange: null
        }, options);
        this.#idPrefix = (element.id || "oo-listbox-" + nextListboxNumber++) + "-option-";

        element.classList.add("oo-listbox");
        element.setAttribute("role", "listbox");
        if (this.#options.multiple)
            element.setAttribute("aria-multiselectable", "true");

        const spaceAbove = this.#spaceAbove = document.createElement("div");
        spaceAbove.className = "oo-listbox__space-above";
        spaceAbove.setAttribute("aria-hidden", "true");
        const spaceBelow = this.#spaceBelow = document.createElement("div");
        spaceBelow.className = "oo-listbox__space-below";
        spaceBelow.setAttribute("aria-hidden", "true");
        const moreRow = this.#moreRow = document.createElement("div");
        moreRow.className = "oo-listbox__more";
        moreRow.setAttribute("aria-hidden", "true");
        const spinner = document.createElement("span");
        spinner.className = "oo-loader__spinner";
        moreRow.appendChild(spinner);

        // Keep the focus where it is: in the combobox or the search field.
        element.addEventListener("mousedown", (event) => event.preventDefault());
        element.addEventListener("mousemove", (event) => {
            const index = this.#indexOfEventTarget(event);
            if (index !== -1 && index !== this.#activeIndex && this.#isAvailable(index))
                this.#activate(index, false);
        });
        element.addEventListener("click", (event) => {
            const index = this.#indexOfEventTarget(event);
            if (index !== -1)
                this.#choose(index);
        });
        element.addEventListener("scroll", () => {
            if (this.#isVirtual)
                this.#draw(false);
            // Only a move down: not the list getting shorter, or its place kept after a redraw.
            const movedDown = element.scrollTop > this.#lastScrollTop;
            this.#lastScrollTop = element.scrollTop;
            if (movedDown)
                this.#loadMoreNearEnd();
        }, { passive: true });
        // The wheel at the end of the list, or over a list too short to scroll.
        element.addEventListener("wheel", (event) => {
            if (event.deltaY > 0 && !event.ctrlKey)
                this.#loadMoreNearEnd();
        }, { passive: true });
        new ResizeObserver(() => {
            // Wrapped lines make rows higher in a narrower list.
            if (element.clientWidth !== this.#viewWidth) {
                this.#viewWidth = element.clientWidth;
                this.#forgetHeights();
            }
            if (this.#isVirtual)
                this.#draw(true);
        }).observe(element);
    }

    get multiple() {
        return this.#options.multiple;
    }

    /** @returns {function(): Promise<boolean>|null} */
    get loadMore() {
        return this.#loadMore;
    }

    /**
     * An async function that adds the next options and returns true while
     * there may be more, or null. Setting it, also to the same function,
     * starts the paging again; a call still running is not waited for.
     * @param {function(): Promise<boolean>|null} fn
     */
    set loadMore(fn) {
        this.#loadMore = typeof fn === "function" ? fn : null;
        this.#loadMoreSetting++;
        this.#mayHaveMore = !!this.#loadMore;
        this.#isLoading = false;
        this.#renderPaging();
    }

    /**
     * Shows these options instead. The highlighted one stays highlighted
     * while an option with its value is there: a page of options added at
     * the end does not move the keyboard's place.
     * @param {Array<ListboxOption|ListboxGroup>} items
     */
    setItems(items) {
        const previous = this.#entries[this.#activeIndex];
        const activeValue = previous ? previous.value : null;
        this.#entries = [];
        this.#groups = [];
        this.#elementIndex = new WeakMap();
        this.#activeIndex = -1;
        this.#widestRow = 0;
        this.#spaceBelow.style.width = "";
        const known = new Set();

        const addOption = (item, group) => {
            const value = String(item.value);
            known.add(value);
            this.#entries.push({
                value: value,
                text: item.text,
                description: item.description || "",
                searchText: item.text.toLowerCase(),
                disabled: !!item.disabled,
                group: group,
                element: null,
                height: 0,
                position: 0
            });
        };
        for (const item of items) {
            if (item && Array.isArray(item.items)) {
                const group = this.#groups.length;
                this.#groups.push({ label: item.label, element: null, labelElement: null, height: 0 });
                for (const child of item.items)
                    addOption(child, group);
            } else if (item) {
                addOption(item, -1);
            }
        }

        for (const value of Array.from(this.#selected)) {
            if (!known.has(value))
                this.#selected.delete(value);
        }
        if (activeValue !== null)
            this.#activeIndex = this.#entries.findIndex((entry) => entry.value === activeValue && !entry.disabled);
        this.#showMatching(() => true);
        // Its element is a new one, maybe with another id.
        if (activeValue !== null && this.#options.onActiveChange) {
            const active = this.#entries[this.#activeIndex];
            this.#options.onActiveChange(active ? active.element.id : "");
        }
    }

    /** @returns {Array<string>} the chosen values, in list order */
    getSelectedValues() {
        return this.#entries.filter((entry) => this.#selected.has(entry.value)).map((entry) => entry.value);
    }

    /** @param {Array<string>} values */
    setSelectedValues(values) {
        this.#selected = new Set(values.map(String));
        if (!this.#options.multiple && this.#selected.size > 1)
            this.#selected = new Set([Array.from(this.#selected)[0]]);
        this.#renderDrawnOptions();
    }

    /**
     * Hides the options whose text does not contain every word of the query.
     * @param {string} query
     * @returns {number} how many options are left visible
     */
    filter(query) {
        const words = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
        const visible = this.#showMatching((entry) => words.every((word) => entry.searchText.indexOf(word) !== -1));
        if (this.#activeIndex === -1 || !this.#isAvailable(this.#activeIndex))
            this.activateSelected();
        else
            this.#activate(this.#activeIndex, true); // the rows around it changed: keep it in view
        return visible;
    }

    /** Highlights the first chosen visible option, or else the first available one. */
    activateSelected() {
        let index = this.#entries.findIndex((entry, i) => this.#selected.has(entry.value) && this.#isAvailable(i));
        if (index === -1)
            index = this.#findAvailable(0, 1);
        this.#activate(index, true);
    }

    /** Removes the highlight. */
    deactivate() {
        this.#activate(-1, false);
    }

    /**
     * @param {KeyboardEvent} event
     * @returns {boolean} true if the key was used; the event is then prevented
     */
    handleKeydown(event) {
        if (event.altKey || event.ctrlKey || event.metaKey)
            return false;

        const last = this.#entries.length - 1;
        let index = -1;
        switch (event.key) {
            case "ArrowDown":
                index = this.#activeIndex === -1 ? this.#findAvailable(0, 1) : this.#findAvailable(this.#activeIndex + 1, 1);
                break;
            case "ArrowUp":
                index = this.#activeIndex === -1 ? this.#findAvailable(last, -1) : this.#findAvailable(this.#activeIndex - 1, -1);
                break;
            case "Home":
                index = this.#findAvailable(0, 1);
                break;
            case "End":
                index = this.#findAvailable(last, -1);
                break;
            case "PageDown":
                index = this.#findAvailable(Math.min(last, this.#activeIndex + PAGE_STEP), 1);
                if (index === -1)
                    index = this.#findAvailable(last, -1);
                break;
            case "PageUp":
                index = this.#findAvailable(Math.max(0, this.#activeIndex - PAGE_STEP), -1);
                if (index === -1)
                    index = this.#findAvailable(0, 1);
                break;
            case "Enter":
                if (this.#activeIndex !== -1)
                    this.#choose(this.#activeIndex);
                event.preventDefault();
                return true;
            case " ":
                if (!this.#options.typeahead || this.#typeaheadText)
                    return this.#typeahead(event);
                if (this.#activeIndex !== -1)
                    this.#choose(this.#activeIndex);
                event.preventDefault();
                return true;
            default:
                return this.#typeahead(event);
        }
        if (index !== -1)
            this.#activate(index, true);
        // Also at the last option, where the view does not move.
        if (event.key === "ArrowDown" || event.key === "PageDown" || event.key === "End")
            this.#loadMoreNearEnd();
        event.preventDefault();
        return true;
    }

    /** Calls loadMore when less than a view is left below the view. */
    #loadMoreNearEnd() {
        if (!this.#loadMore || !this.#mayHaveMore || this.#isLoading)
            return;
        const list = this.#element;
        const view = list.clientHeight;
        const below = list.scrollHeight - list.scrollTop - view;
        // A hidden list has no view to fill.
        if (!view || below >= view)
            return;
        const loadMore = this.#loadMore;
        const setting = this.#loadMoreSetting;
        this.#isLoading = true;
        this.#renderPaging();
        // The last option at the bottom of the view, as after End: the view
        // goes on to the spinner under it.
        if (below <= this.#moreRow.offsetHeight + 1)
            list.scrollTop = list.scrollHeight - view;
        const finish = (more) => {
            // loadMore was set again meanwhile: the paging is the new function's.
            if (setting !== this.#loadMoreSetting)
                return;
            this.#isLoading = false;
            this.#mayHaveMore = more === true;
            this.#renderPaging();
        };
        Promise.resolve().then(() => loadMore()).then(finish, (err) => {
            console.error("Listbox: loadMore failed", err);
            finish(false);
        });
    }

    /**
     * Shows the paging: the row at the end while there may be more options,
     * aria-busy while they load (the row's spinner is seen then), and
     * aria-setsize, which is -1 while the size is not known.
     */
    #renderPaging() {
        const list = this.#element;
        const row = this.#moreRow;
        if (this.#isLoading)
            list.setAttribute("aria-busy", "true");
        else
            list.removeAttribute("aria-busy");
        if (!this.#mayHaveMore)
            row.remove();
        else if (list.lastChild !== row)
            list.appendChild(row);
        this.#renderDrawnOptions();
    }

    #typeahead(event) {
        if (!this.#options.typeahead || event.key.length !== 1)
            return false;
        clearTimeout(this.#typeaheadTimer);
        this.#typeaheadTimer = setTimeout(() => { this.#typeaheadText = ""; }, TYPEAHEAD_RESET_MS);
        this.#typeaheadText += event.key.toLowerCase();

        // The same letter again moves on to the next option with it.
        const text = this.#typeaheadText;
        const repeated = text.length > 1 && text.split("").every((ch) => ch === text[0]);
        const prefix = repeated ? text[0] : text;
        const start = this.#activeIndex + (repeated || text.length === 1 ? 1 : 0);
        const count = this.#entries.length;
        for (let step = 0; step < count; step++) {
            const i = (start + step) % count;
            if (this.#isAvailable(i) && this.#entries[i].searchText.indexOf(prefix) === 0) {
                this.#activate(i, true);
                break;
            }
        }
        event.preventDefault();
        return true;
    }

    #choose(index) {
        const entry = this.#entries[index];
        if (!entry || entry.disabled)
            return;
        if (this.#options.multiple) {
            if (this.#selected.has(entry.value))
                this.#selected.delete(entry.value);
            else
                this.#selected.add(entry.value);
        } else {
            this.#selected = new Set([entry.value]);
        }
        this.#activate(index, false);
        this.#renderDrawnOptions();
        if (this.#options.onSelect)
            this.#options.onSelect(entry.value);
    }

    #activate(index, scroll) {
        const previous = this.#entries[this.#activeIndex];
        if (previous && previous.element)
            previous.element.classList.remove("oo-listbox__option--active");
        this.#activeIndex = index;
        const entry = this.#entries[index];
        // A long list draws the active option: in view, or out of it.
        if (this.#isVirtual) {
            if (entry && scroll)
                this.#scrollToRow(this.#rowOfEntry[index]);
            else
                this.#draw(false);
        }
        if (entry) {
            entry.element.classList.add("oo-listbox__option--active");
            if (scroll && !this.#isVirtual)
                this.#scrollToOption(entry.element);
        }
        if (this.#options.onActiveChange)
            this.#options.onActiveChange(entry ? entry.element.id : "");
    }

    /**
     * Scrolls the list, and only the list, so the option is in view.
     * scrollIntoView() would also scroll the page under a fixed panel.
     */
    #scrollToOption(option) {
        const list = this.#element;
        const listRect = list.getBoundingClientRect();
        const rect = option.getBoundingClientRect();
        if (rect.top < listRect.top)
            list.scrollTop -= listRect.top - rect.top;
        else if (rect.bottom > listRect.bottom)
            list.scrollTop += rect.bottom - listRect.bottom;
    }

    /** Scrolls a long list so the row is in view, and draws the rows there. */
    #scrollToRow(row) {
        const list = this.#element;
        // A row measured for the first time may move the ones after it: then again.
        for (let pass = 0; pass < 3; pass++) {
            const offsets = this.#rowOffsets();
            const view = list.clientHeight;
            if (view && offsets[row] < list.scrollTop)
                list.scrollTop = offsets[row];
            else if (view && offsets[row + 1] > list.scrollTop + view)
                list.scrollTop = offsets[row + 1] - view;
            this.#draw(false);
            if (this.#offsets === offsets)
                return;
        }
    }

    /** Builds the rows of the entries that match, and draws them. */
    #showMatching(matches) {
        const entries = this.#entries;
        const rows = [];
        const rowOfEntry = new Int32Array(entries.length).fill(-1);
        const setSizes = new Int32Array(this.#groups.length + 1);
        let labelledGroup = -1;
        let visible = 0;
        entries.forEach((entry, index) => {
            if (!matches(entry))
                return;
            if (entry.group !== -1 && entry.group !== labelledGroup) {
                rows.push(-1 - entry.group);
                labelledGroup = entry.group;
            }
            rowOfEntry[index] = rows.length;
            rows.push(index);
            entry.position = ++setSizes[entry.group + 1];
            visible++;
        });
        this.#rows = rows;
        this.#rowOfEntry = rowOfEntry;
        this.#setSizes = setSizes;
        this.#offsets = null;
        this.#draw(true);
        return visible;
    }

    /**
     * Puts the rows into the list: all of a short one; of a long one, those
     * in view and around them, and the active one wherever it is.
     * @param {boolean} force - also when the same rows are drawn already
     */
    #draw(force) {
        const list = this.#element;
        const count = this.#rows.length;
        const isVirtual = count > ALL_ROWS_UP_TO;
        if (isVirtual !== this.#isVirtual) {
            this.#isVirtual = isVirtual;
            list.classList.toggle("oo-listbox--virtual", isVirtual);
            force = true;
        }
        for (let pass = 0; pass < 3; pass++) {
            let first = 0;
            let end = count;
            let outOfView = -1;
            if (isVirtual) {
                const offsets = this.#rowOffsets();
                const view = list.clientHeight || HIDDEN_VIEW_HEIGHT;
                const top = Math.max(0, Math.min(list.scrollTop, offsets[count] - view));
                first = Math.max(0, this.#rowAt(top) - ROWS_AROUND_VIEW);
                end = Math.min(count, this.#rowAt(top + view) + 1 + ROWS_AROUND_VIEW);
                const activeRow = this.#activeIndex === -1 ? -1 : this.#rowOfEntry[this.#activeIndex];
                if (activeRow !== -1 && (activeRow < first || activeRow >= end))
                    outOfView = activeRow;
            }
            if (!force && first === this.#firstDrawn && end === this.#endDrawn && outOfView === this.#outOfViewRow)
                return;
            this.#firstDrawn = first;
            this.#endDrawn = end;
            this.#outOfViewRow = outOfView;
            this.#putRows(first, end, outOfView);
            // Rows measured for the first time change where the others are.
            if (!isVirtual || !this.#measureDrawnRows())
                return;
            force = true;
        }
    }

    #putRows(first, end, outOfView) {
        const rows = this.#rows;
        const drawn = [];
        if (outOfView !== -1 && outOfView < first)
            drawn.push(outOfView);
        for (let i = first; i < end; i++)
            drawn.push(i);
        if (outOfView !== -1 && outOfView >= end)
            drawn.push(outOfView);
        this.#drawnRows = drawn;

        const isVirtual = this.#isVirtual;
        const offsets = isVirtual ? this.#rowOffsets() : null;
        if (isVirtual)
            this.#spaceAbove.style.height = offsets[first] + "px";
        const children = [];
        // The space above goes right before the first row in view.
        let spaceAboveToPut = isVirtual;
        let openGroup = -1;
        let groupElement = null;
        for (const i of drawn) {
            const row = rows[i];
            const group = row < 0 ? -1 - row : this.#entries[row].group;
            if (group !== openGroup) {
                openGroup = group;
                groupElement = group === -1 ? null : this.#groupElement(group);
                if (groupElement) {
                    if (spaceAboveToPut && i === first) {
                        children.push(this.#spaceAbove);
                        spaceAboveToPut = false;
                    }
                    // The label names the group also when its row is not drawn.
                    const label = this.#groups[group].labelElement;
                    label.hidden = true;
                    groupElement.replaceChildren(label);
                    children.push(groupElement);
                }
            }
            if (row < 0) {
                this.#groups[group].labelElement.hidden = false;
                continue;
            }
            // Inside the group, when the active option out of view opened it.
            if (spaceAboveToPut && i === first) {
                if (groupElement)
                    groupElement.appendChild(this.#spaceAbove);
                else
                    children.push(this.#spaceAbove);
                spaceAboveToPut = false;
            }
            const option = this.#optionElement(row);
            this.#renderOption(row);
            option.classList.toggle("oo-listbox__option--out-of-view", i === outOfView);
            option.style.top = i === outOfView ? offsets[i] + "px" : "";
            if (groupElement)
                groupElement.appendChild(option);
            else
                children.push(option);
        }

        const list = this.#element;
        if (isVirtual) {
            this.#spaceBelow.style.height = (offsets[rows.length] - offsets[end]) + "px";
            children.push(this.#spaceBelow);
        }
        if (this.#mayHaveMore)
            children.push(this.#moreRow);
        list.replaceChildren(...children);
        if (isVirtual && !this.#widestRow) {
            this.#measureWidestRow();
            this.#spaceBelow.style.width = this.#widestRow ? this.#widestRow + "px" : "";
        }
    }

    /**
     * Measures the rows drawn for the first time.
     * @returns {boolean} true if a height differs from the one counted with
     */
    #measureDrawnRows() {
        let changed = false;
        for (const i of this.#drawnRows) {
            const row = this.#rows[i];
            const holder = row < 0 ? this.#groups[-1 - row] : this.#entries[row];
            const element = row < 0 ? holder.labelElement : holder.element;
            const height = element.getBoundingClientRect().height;
            // A hidden list has no heights.
            if (!height || height === holder.height)
                continue;
            if (!holder.height && height === this.#rowHeight(row)) {
                holder.height = height;
                continue;
            }
            holder.height = height;
            const kind = this.#kindOf(row);
            if (!this.#heightOfKind[kind])
                this.#heightOfKind[kind] = height;
            changed = true;
        }
        if (changed)
            this.#offsets = null;
        return changed;
    }

    /**
     * The width the rows need, so that the list keeps it while other rows
     * scroll into view: the widest text with the option's padding and box.
     */
    #measureWidestRow() {
        const first = this.#drawnRows.map((i) => this.#rows[i]).find((row) => row >= 0);
        const option = first === undefined ? null : this.#entries[first].element;
        if (!option || !option.isConnected)
            return;
        if (!textMeasure)
            textMeasure = document.createElement("canvas").getContext("2d");
        const textStyle = getComputedStyle(option.querySelector(".oo-listbox__text"));
        textMeasure.font = textStyle.fontStyle + " " + textStyle.fontWeight + " " + textStyle.fontSize + " " + textStyle.fontFamily;
        let widest = 0;
        for (const entry of this.#entries)
            widest = Math.max(widest, textMeasure.measureText(entry.text).width);
        for (const group of this.#groups)
            widest = Math.max(widest, textMeasure.measureText(group.label).width);
        if (!widest)
            return;
        const style = getComputedStyle(option);
        let box = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
        const check = option.querySelector(".oo-listbox__check");
        if (check)
            box += parseFloat(getComputedStyle(check).width) + (parseFloat(style.columnGap) || 0);
        this.#widestRow = Math.ceil(widest + box);
    }

    #forgetHeights() {
        for (const entry of this.#entries)
            entry.height = 0;
        for (const group of this.#groups)
            group.height = 0;
        this.#heightOfKind = [0, 0, 0];
        this.#offsets = null;
    }

    #kindOf(row) {
        if (row < 0)
            return LABEL_KIND;
        return this.#entries[row].description ? DESCRIBED_OPTION_KIND : OPTION_KIND;
    }

    #rowHeight(row) {
        const holder = row < 0 ? this.#groups[-1 - row] : this.#entries[row];
        const kind = this.#kindOf(row);
        return holder.height || this.#heightOfKind[kind] || ROW_HEIGHT_GUESS[kind];
    }

    #rowOffsets() {
        if (!this.#offsets) {
            const rows = this.#rows;
            const offsets = new Float64Array(rows.length + 1);
            for (let i = 0; i < rows.length; i++)
                offsets[i + 1] = offsets[i] + this.#rowHeight(rows[i]);
            this.#offsets = offsets;
        }
        return this.#offsets;
    }

    /** The index of the row at y px from the top of the rows. */
    #rowAt(y) {
        const offsets = this.#rowOffsets();
        let low = 0;
        let high = this.#rows.length - 1;
        while (low < high) {
            const middle = (low + high + 1) >> 1;
            if (offsets[middle] <= y)
                low = middle;
            else
                high = middle - 1;
        }
        return low;
    }

    /** The element of an option, made when it is first drawn. */
    #optionElement(index) {
        const entry = this.#entries[index];
        if (entry.element)
            return entry.element;
        const option = document.createElement("div");
        option.className = "oo-listbox__option";
        option.id = this.#idPrefix + index;
        option.setAttribute("role", "option");
        if (entry.disabled)
            option.setAttribute("aria-disabled", "true");
        if (this.#options.multiple) {
            const check = document.createElement("span");
            check.className = "oo-listbox__check";
            check.setAttribute("aria-hidden", "true");
            option.appendChild(check);
        }
        const text = document.createElement("span");
        text.className = "oo-listbox__text";
        text.textContent = entry.text;
        if (entry.description) {
            // The option is named by its text alone; the line under it describes it.
            const description = document.createElement("span");
            description.className = "oo-listbox__description";
            description.id = option.id + "-description";
            description.setAttribute("aria-hidden", "true");
            description.textContent = entry.description;
            option.setAttribute("aria-describedby", description.id);
            option.classList.add("oo-listbox__option--described");
            const lines = document.createElement("span");
            lines.className = "oo-listbox__lines";
            lines.append(text, description);
            option.appendChild(lines);
        } else {
            option.appendChild(text);
        }
        entry.element = option;
        this.#elementIndex.set(option, index);
        return option;
    }

    #groupElement(index) {
        const group = this.#groups[index];
        if (!group.element) {
            const element = document.createElement("div");
            element.className = "oo-listbox__group";
            element.setAttribute("role", "group");
            const label = document.createElement("div");
            label.className = "oo-listbox__group-label";
            label.id = this.#idPrefix + "group-" + index;
            label.textContent = group.label;
            element.setAttribute("aria-labelledby", label.id);
            group.element = element;
            group.labelElement = label;
        }
        return group.element;
    }

    /** Shows on a drawn option whether it is chosen, highlighted, and its place. */
    #renderOption(index) {
        const entry = this.#entries[index];
        const option = entry.element;
        option.setAttribute("aria-selected", this.#selected.has(entry.value) ? "true" : "false");
        option.classList.toggle("oo-listbox__option--active", index === this.#activeIndex);
        option.setAttribute("aria-posinset", String(entry.position));
        // -1: not known, while more options may come.
        option.setAttribute("aria-setsize", this.#mayHaveMore ? "-1" : String(this.#setSizes[entry.group + 1]));
    }

    #renderDrawnOptions() {
        for (const i of this.#drawnRows) {
            const row = this.#rows[i];
            if (row >= 0)
                this.#renderOption(row);
        }
    }

    #isAvailable(index) {
        const entry = this.#entries[index];
        return !!entry && !entry.disabled && this.#rowOfEntry[index] !== -1;
    }

    /** The first available option from start in the direction of step (1 or -1), or -1. */
    #findAvailable(start, step) {
        for (let i = start; i >= 0 && i < this.#entries.length; i += step) {
            if (this.#isAvailable(i))
                return i;
        }
        return -1;
    }

    #indexOfEventTarget(event) {
        const option = event.target instanceof Element ? event.target.closest(".oo-listbox__option") : null;
        if (!option || !this.#element.contains(option))
            return -1;
        const index = this.#elementIndex.get(option);
        return index === undefined ? -1 : index;
    }
}
