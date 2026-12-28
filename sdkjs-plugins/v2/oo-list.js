/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * ONLYOFFICE plugin UI, v2: <oo-list>, a list to choose from in the
 * editor's style (listview.less).
 *
 *   <label for="style">Citation style</label>
 *   <oo-list>
 *       <select id="style" name="style" size="6">
 *           <option value="apa" selected>APA</option>
 *           <option value="mla">MLA</option>
 *       </select>
 *   </oo-list>
 *
 * Like <oo-select>, the native <select> stays inside and keeps the value:
 * read it, listen to its "change" and "input" events, submit it with a
 * form. Without the module the native list box works. size sets how many
 * rows are seen; multiple gives checkboxes. The height may also be set on
 * <oo-list> in CSS.
 *
 * Properties and methods of <oo-list>:
 *   value          the select's value; setting it updates the list
 *   nativeSelect   the <select> inside
 *   refresh()      shows the select's state again; not needed after
 *                  a change of the select, its options, select.value,
 *                  selectedIndex or option.selected, which are followed
 *   loadMore       an async function that adds the next options to the
 *                  select and returns true while there may be more
 *
 * Options that come page by page, as search results from a server:
 *
 *   list.loadMore = async () => {
 *       const page = await fetchNextPage();
 *       for (const item of page.items)
 *           list.nativeSelect.add(new Option(item.title, item.id));
 *       return page.hasNext;
 *   };
 *
 * The list calls it when the user scrolls, or moves with the keys, near
 * its end, one call at a time, with a spinner at the end meanwhile. The
 * first page is the plugin's to add. The paging ends when it returns
 * anything but true, or throws; setting loadMore starts it again.
 *
 * Keys: ↑ ↓ Home End PageUp PageDown move, Space and Enter choose (toggle
 * in a multiple list), letters jump to the next option starting with them.
 */
import { Listbox } from "./oo-listbox.js";
import { itemsFromSelect, selectedIndexes, setSelectedIndexes, onSelectionChange } from "./oo-native-select.js";
import { startWithChildren } from "./oo-when-parsed.js";
import "./oo-theme.js";

let nextListNumber = 1;

class OOListElement extends HTMLElement {
    /** @type {HTMLSelectElement|null} */
    #select = null;
    #list;
    #listbox;
    /** The chosen options the list shows, as selectedIndexes() joined. */
    #shownSelection = "";
    /** @type {function(): Promise<boolean>|null} */
    #loadMore = null;

    connectedCallback() {
        if (!this.#select)
            startWithChildren(this, () => this.#start(), "a <select>");
    }

    get nativeSelect() {
        return this.#select || this.querySelector(":scope > select");
    }

    get loadMore() {
        return this.#loadMore;
    }

    set loadMore(fn) {
        this.#loadMore = typeof fn === "function" ? fn : null;
        if (this.#listbox)
            this.#listbox.loadMore = this.#loadMore;
    }

    get value() {
        const select = this.nativeSelect;
        return select ? select.value : "";
    }

    set value(value) {
        const select = this.nativeSelect;
        if (!select)
            return;
        select.value = value;
        this.refresh();
    }

    refresh() {
        if (this.#select)
            this.#render();
    }

    /** @returns {boolean} false when there is no <select> yet */
    #start() {
        if (this.#select)
            return true;
        const select = this.querySelector(":scope > select");
        if (!select)
            return false;
        this.#select = select;
        select.tabIndex = -1;
        select.setAttribute("aria-hidden", "true");
        select.addEventListener("focus", () => this.#list.focus());

        const list = this.#list = document.createElement("div");
        list.id = (select.id || "oo-list-" + nextListNumber++) + "-oo-list";
        this.appendChild(list);
        this.#listbox = new Listbox(list, {
            multiple: select.multiple,
            typeahead: true,
            onSelect: () => this.#onChoose(),
            onActiveChange: (optionId) => {
                if (optionId)
                    list.setAttribute("aria-activedescendant", optionId);
                else
                    list.removeAttribute("aria-activedescendant");
            }
        });
        // The list keeps the focus itself, also after a click on it.
        list.addEventListener("mousedown", () => {
            if (!select.disabled)
                list.focus();
        });
        list.addEventListener("keydown", (event) => this.#listbox.handleKeydown(event));
        list.addEventListener("focus", () => {
            if (!list.hasAttribute("aria-activedescendant"))
                this.#listbox.activateSelected();
        });
        if (this.#loadMore)
            this.#listbox.loadMore = this.#loadMore;

        new MutationObserver(() => this.#render()).observe(select, {
            childList: true,
            subtree: true,
            attributes: true,
            characterData: true
        });
        // A choice from code: the list shows it, unless it is the one made here.
        onSelectionChange(select, () => {
            if (selectedIndexes(select).join() !== this.#shownSelection)
                this.#render();
        });
        this.setAttribute("data-oo-ready", "");
        this.#render();
        return true;
    }

    #render() {
        const select = this.#select;
        const list = this.#list;
        const scrollTop = list.scrollTop;
        const selection = selectedIndexes(select).join();
        const isChoiceFromCode = selection !== this.#shownSelection;
        // The highlighted option stays, when it is still there: options
        // added at the end do not move the keyboard's place.
        this.#listbox.setItems(itemsFromSelect(select));
        this.#listbox.setSelectedValues(selectedIndexes(select));
        this.#shownSelection = selection;
        list.scrollTop = scrollTop;
        // As in the native list, the cursor goes to an option chosen from
        // code; also when its option is gone.
        if (document.activeElement === list && (isChoiceFromCode || !list.hasAttribute("aria-activedescendant")))
            this.#listbox.activateSelected();

        if (select.size > 1)
            this.style.setProperty("--oo-list-rows", String(select.size));
        const labelIds = Array.from(select.labels).map((label, i) => label.id || (label.id = list.id + "-label-" + i));
        if (select.getAttribute("aria-labelledby"))
            labelIds.push(select.getAttribute("aria-labelledby"));
        if (labelIds.length)
            list.setAttribute("aria-labelledby", labelIds.join(" "));
        else
            list.removeAttribute("aria-labelledby");
        for (const name of ["aria-label", "aria-describedby", "aria-invalid"]) {
            const value = select.getAttribute(name);
            if (value === null)
                list.removeAttribute(name);
            else
                list.setAttribute(name, value);
        }
        if (select.disabled) {
            list.setAttribute("aria-disabled", "true");
            list.removeAttribute("tabindex");
        } else {
            list.removeAttribute("aria-disabled");
            list.tabIndex = 0;
        }
        this.toggleAttribute("disabled", select.disabled);
    }

    #onChoose() {
        const select = this.#select;
        setSelectedIndexes(select, this.#listbox.getSelectedValues());
        this.#shownSelection = selectedIndexes(select).join();
        select.dispatchEvent(new Event("input", { bubbles: true }));
        select.dispatchEvent(new Event("change", { bubbles: true }));
    }
}

if (!customElements.get("oo-list"))
    customElements.define("oo-list", OOListElement);

export { OOListElement as ListElement };
