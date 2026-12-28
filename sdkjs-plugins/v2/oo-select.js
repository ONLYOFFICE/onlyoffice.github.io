/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * ONLYOFFICE plugin UI, v2: <oo-select>, a drop-down list in the editor's style.
 *
 *   <label for="lang">Language</label>
 *   <oo-select search search-placeholder="Search" empty-text="Nothing found">
 *       <select id="lang" name="lang">
 *           <option value="en">English</option>
 *           <optgroup label="Other">
 *               <option value="fr">French</option>
 *           </optgroup>
 *       </select>
 *   </oo-select>
 *
 * The native <select> stays inside and keeps the value: read it, listen
 * to its "change" and "input" events (they bubble up to <oo-select>),
 * submit it with a form. Without the module the native list works.
 *
 * A tree instead of a list:
 *
 *   <oo-select search placeholder="All collections">
 *       <oo-tree checkable aria-label="Collections"></oo-tree>
 *   </oo-select>
 *
 * The nodes come from the tree's setNodes() and loadChildren; read them
 * with its getCheckedIds() or value, and listen to its "change". The
 * field shows the checked items, or the chosen one. A tree with
 * checkboxes stays open while they are checked.
 *
 * Attributes of <oo-select>:
 *   search              a search field over the list
 *   search-placeholder  its placeholder and accessible name
 *   empty-text          shown when the search finds nothing
 *   placeholder         shown when nothing is chosen
 *   disabled            with a tree; a <select> gives its own
 * From the <select>: multiple (fixed when the element starts), disabled,
 * required, aria-invalid, aria-describedby, its <label for>. From the
 * <oo-tree>: aria-label, aria-labelledby, aria-describedby.
 *
 * Properties and methods of <oo-select>:
 *   value          the select's value, or the chosen id of a tree
 *   nativeSelect   the <select> inside
 *   tree           the <oo-tree> inside
 *   isOpen, open(), close()
 *   refresh()      shows the select's state again; not needed after
 *                  a change of the select, its options, select.value,
 *                  selectedIndex or option.selected, which are followed
 */
import { Popup } from "./oo-popup.js";
import { Listbox } from "./oo-listbox.js";
import { itemsFromSelect, selectedIndexes, setSelectedIndexes, onSelectionChange } from "./oo-native-select.js";
import "./oo-tree.js";
import { whenDocumentParsed } from "./oo-when-parsed.js";
import "./oo-theme.js";

const LIST_KEYS = { ArrowDown: true, ArrowUp: true, PageDown: true, PageUp: true, Enter: true };
const OPEN_KEYS = { ArrowDown: true, ArrowUp: true, Enter: true, " ": true };
const CONTENT = ":scope > select, :scope > oo-tree";

let nextSelectNumber = 1;

function ensureId(element, fallback) {
    if (!element.id)
        element.id = fallback;
    return element.id;
}

class OOSelectElement extends HTMLElement {
    /** @type {HTMLSelectElement|null} */
    #select = null;
    /** @type {HTMLElement|null} the <oo-tree> */
    #tree = null;
    #combobox;
    #valueText;
    #panel;
    /** @type {HTMLInputElement|null} */
    #searchInput = null;
    #emptyMessage;
    /** @type {object|null} Listbox over the select's options */
    #listbox = null;
    #popup = null;
    /** @type {MutationObserver|null} */
    #waitForContent = null;
    /** The chosen options the field shows, as selectedIndexes() joined. */
    #shownSelection = "";
    /** While the field sets the element's own disabled from the select. */
    #settingDisabled = false;
    /** The list has the select's options as they are: no need to read them on opening. */
    #listIsUpToDate = false;

    static get observedAttributes() {
        return ["disabled"];
    }

    connectedCallback() {
        if (this.#popup)
            return;
        whenDocumentParsed(() => {
            const content = this.querySelector(CONTENT);
            if (content) {
                this.#start(content);
            } else if (!this.#waitForContent) {
                // The select comes later, from code.
                this.#waitForContent = new MutationObserver(() => {
                    const found = this.querySelector(CONTENT);
                    if (found) {
                        this.#waitForContent.disconnect();
                        this.#waitForContent = null;
                        this.#start(found);
                    }
                });
                this.#waitForContent.observe(this, { childList: true });
                setTimeout(() => {
                    // Empty is not a mistake: what it needs may still come.
                    if (!this.#popup && this.childElementCount)
                        console.error("<oo-select>: put a <select> or an <oo-tree> inside");
                });
            }
        });
    }

    disconnectedCallback() {
        if (this.#popup)
            this.#popup.close("removed");
    }

    attributeChangedCallback() {
        if (this.#tree && !this.#settingDisabled)
            this.#renderField();
    }

    get nativeSelect() {
        return this.#select || this.querySelector(":scope > select");
    }

    get tree() {
        return this.#tree || this.querySelector(":scope > oo-tree, .oo-select__list > oo-tree");
    }

    get value() {
        if (this.#tree)
            return this.#tree.value;
        const select = this.nativeSelect;
        return select ? select.value : "";
    }

    set value(value) {
        if (this.#tree) {
            this.#tree.value = value;
            return;
        }
        const select = this.nativeSelect;
        if (!select)
            return;
        select.value = value;
        this.refresh();
    }

    get isOpen() {
        return !!this.#popup && this.#popup.isOpen;
    }

    open() {
        if (!this.#popup || this.#popup.isOpen || this.#isDisabled())
            return;

        if (this.#select) {
            if (!this.#listIsUpToDate) {
                this.#listbox.setItems(itemsFromSelect(this.#select));
                this.#listIsUpToDate = true;
            }
            this.#listbox.setSelectedValues(selectedIndexes(this.#select));
        }
        if (this.#searchInput) {
            this.#searchInput.value = "";
            this.#content().filter("");
            this.#emptyMessage.hidden = true;
        }

        this.#popup.open();
        // The open state is on the field, not on <oo-select>: a change of
        // its class together with the panel made Chrome go through the
        // native select's options again, for a screen reader.
        this.#combobox.setAttribute("aria-expanded", "true");
        this.#content().activateSelected();
        if (this.#searchInput)
            this.#searchInput.focus();
    }

    close() {
        if (this.#popup)
            this.#popup.close("close");
    }

    refresh() {
        this.#listIsUpToDate = false;
        if (this.#popup)
            this.#render();
    }

    #start(content) {
        if (this.#popup)
            return;
        const number = nextSelectNumber++;
        const baseId = content.id ? content.id + "-oo" : "oo-select-" + number;
        let controlsId;
        if (content instanceof HTMLSelectElement) {
            this.#select = content;
            controlsId = baseId + "-list";
            content.classList.add("oo-select__native");
            content.tabIndex = -1;
            content.setAttribute("aria-hidden", "true");
            // A click on the <label for> focuses the select: hand it over.
            content.addEventListener("focus", () => this.#combobox.focus());
        } else {
            this.#tree = content;
            controlsId = ensureId(content, baseId + "-tree");
        }

        const combobox = this.#combobox = document.createElement("div");
        combobox.className = "oo-select__combobox";
        combobox.setAttribute("role", "combobox");
        combobox.setAttribute("aria-haspopup", this.#tree ? "tree" : "listbox");
        combobox.setAttribute("aria-expanded", "false");
        combobox.setAttribute("aria-controls", controlsId);
        const valueText = this.#valueText = document.createElement("span");
        valueText.className = "oo-select__value";
        const caret = document.createElement("span");
        caret.className = "oo-select__caret";
        caret.setAttribute("aria-hidden", "true");
        combobox.append(valueText, caret);

        const panel = this.#panel = document.createElement("div");
        panel.className = "oo-select__panel";
        if (this.hasAttribute("search")) {
            const search = document.createElement("div");
            search.className = "oo-select__search";
            const input = this.#searchInput = document.createElement("input");
            input.type = "text";
            input.className = "oo-input oo-select__search-input";
            input.autocomplete = "off";
            input.spellcheck = false;
            input.setAttribute("role", "combobox");
            input.setAttribute("aria-autocomplete", "list");
            input.setAttribute("aria-expanded", "true");
            input.setAttribute("aria-controls", controlsId);
            const placeholder = this.getAttribute("search-placeholder") || "";
            if (placeholder) {
                input.placeholder = placeholder;
                input.setAttribute("aria-label", placeholder);
            }
            input.addEventListener("input", () => this.#applySearch());
            input.addEventListener("keydown", (event) => this.#onSearchKeydown(event));
            search.appendChild(input);
            panel.appendChild(search);
        }
        const list = document.createElement("div");
        list.className = "oo-select__list";
        const empty = this.#emptyMessage = document.createElement("div");
        empty.className = "oo-select__empty";
        empty.hidden = true;
        empty.textContent = this.getAttribute("empty-text") || "";
        panel.append(list, empty);

        // Opened and closed, the panel changes the children of its holder,
        // not of <oo-select>. With a screen reader on, Chrome then does not
        // go through the native select's options again: for thousands of
        // them that took 80 ms on each opening and closing.
        const panelHolder = document.createElement("div");
        panelHolder.className = "oo-select__panel-holder";
        panelHolder.appendChild(panel);
        this.append(combobox, panelHolder);

        if (this.#select) {
            list.id = controlsId;
            this.#listbox = new Listbox(list, {
                multiple: this.#select.multiple,
                typeahead: !this.#searchInput,
                onSelect: () => this.#onChoose(),
                onActiveChange: (optionId) => this.#showActiveOption(optionId)
            });
            new MutationObserver(() => {
                this.#listIsUpToDate = false;
                this.#render();
            }).observe(this.#select, {
                childList: true,
                subtree: true,
                attributes: true,
                characterData: true
            });
            // A choice from code: the field shows it, unless it is the one made here.
            onSelectionChange(this.#select, () => {
                if (selectedIndexes(this.#select).join() !== this.#shownSelection)
                    this.#render();
            });
        } else {
            const tree = this.#tree;
            list.appendChild(tree);
            tree.addEventListener("change", () => {
                if (!tree.checkable)
                    this.#popup.close("choose");
            });
            tree.addEventListener("oo-render", () => this.#renderField());
            tree.addEventListener("oo-activechange", (event) => this.#showActiveOption(event.detail));
        }
        this.#popup = new Popup(combobox, panel, {
            onClose: (reason) => this.#onClose(reason)
        });

        combobox.addEventListener("click", () => {
            if (this.isOpen)
                this.close();
            else
                this.open();
        });
        combobox.addEventListener("keydown", (event) => this.#onComboboxKeydown(event));

        this.setAttribute("data-oo-ready", "");
        this.#render();
    }

    /** The list or the tree in the panel: both filter, take keys and keep a cursor. */
    #content() {
        return this.#listbox || this.#tree;
    }

    #isDisabled() {
        return this.#select ? this.#select.disabled : this.hasAttribute("disabled");
    }

    /** Shows the state: on the field, and in the list when it is open. */
    #render() {
        this.#renderField();
        if (this.isOpen && this.#select) {
            this.#listbox.setItems(itemsFromSelect(this.#select));
            this.#listIsUpToDate = true;
            this.#listbox.setSelectedValues(selectedIndexes(this.#select));
            if (this.#searchInput)
                this.#applySearch();
            else
                this.#listbox.activateSelected();
        }
    }

    /** The chosen items' texts, and whether the field shows the placeholder instead. */
    #chosenText() {
        if (this.#tree) {
            const tree = this.#tree;
            const ids = tree.checkable ? tree.getCheckedIds() : (tree.value ? [tree.value] : []);
            const texts = ids.map((id) => tree.getNode(id)).filter(Boolean).map((node) => node.text);
            return { text: texts.join(", "), isPlaceholder: !texts.length, isList: tree.checkable };
        }
        const select = this.#select;
        const chosen = Array.from(select.selectedOptions);
        return {
            text: chosen.map((option) => option.text).join(", "),
            isPlaceholder: !chosen.length || (!select.multiple && chosen[0].hidden),
            isList: select.multiple
        };
    }

    /** Shows the value, name and state on the field. */
    #renderField() {
        const combobox = this.#combobox;
        const source = this.#select || this.#tree;

        const chosen = this.#chosenText();
        if (this.#select)
            this.#shownSelection = selectedIndexes(this.#select).join();
        this.#valueText.textContent = (chosen.isPlaceholder ? "" : chosen.text) || this.getAttribute("placeholder") || chosen.text;
        combobox.classList.toggle("oo-select__combobox--placeholder", chosen.isPlaceholder);
        if (chosen.isList && chosen.text)
            combobox.title = chosen.text;
        else
            combobox.removeAttribute("title");

        const labelIds = this.#select
            ? Array.from(this.#select.labels).map((label, i) => ensureId(label, combobox.getAttribute("aria-controls") + "-label-" + i))
            : [];
        const labelledBy = source.getAttribute("aria-labelledby");
        if (labelledBy)
            labelIds.push(labelledBy);
        if (labelIds.length)
            combobox.setAttribute("aria-labelledby", labelIds.join(" "));
        else
            combobox.removeAttribute("aria-labelledby");
        this.#copyAttribute(source, "aria-label");
        this.#copyAttribute(source, "aria-describedby");
        this.#copyAttribute(source, "aria-invalid");
        // The open list has the field's name, and so has the search field
        // when no placeholder names it. A tree has a name of its own.
        const search = this.#searchInput;
        for (const element of [this.#select && this.#panel.querySelector(".oo-select__list"), search && !search.placeholder && search]) {
            if (!element)
                continue;
            this.#copyAttribute(combobox, "aria-labelledby", element);
            this.#copyAttribute(combobox, "aria-label", element);
        }
        if (this.#select && this.#select.required)
            combobox.setAttribute("aria-required", "true");
        else
            combobox.removeAttribute("aria-required");

        const disabled = this.#isDisabled();
        if (disabled) {
            combobox.setAttribute("aria-disabled", "true");
            combobox.removeAttribute("tabindex");
            this.close();
        } else {
            combobox.removeAttribute("aria-disabled");
            combobox.tabIndex = 0;
        }
        if (this.#select) {
            this.#settingDisabled = true;
            this.toggleAttribute("disabled", disabled);
            this.#settingDisabled = false;
        }
    }

    #copyAttribute(source, name, target = this.#combobox) {
        const value = source.getAttribute(name);
        if (value === null)
            target.removeAttribute(name);
        else
            target.setAttribute(name, value);
    }

    #onChoose() {
        const select = this.#select;
        setSelectedIndexes(select, this.#listbox.getSelectedValues());
        this.#renderField();
        select.dispatchEvent(new Event("input", { bubbles: true }));
        select.dispatchEvent(new Event("change", { bubbles: true }));
        if (!select.multiple)
            this.#popup.close("choose");
    }

    #onClose(reason) {
        this.#combobox.setAttribute("aria-expanded", "false");
        this.#content().deactivate();
        const searchHasFocus = !!this.#searchInput && document.activeElement === this.#searchInput;
        // After Escape or a choice the focus goes back to the field; on Tab
        // too when it is in the search field, so Tab goes on from the field.
        if (reason === "escape" || reason === "choose" || (reason === "tab" && searchHasFocus))
            this.#combobox.focus();
    }

    #showActiveOption(optionId) {
        const target = this.#searchInput || this.#combobox;
        if (optionId && this.isOpen)
            target.setAttribute("aria-activedescendant", optionId);
        else
            target.removeAttribute("aria-activedescendant");
    }

    #applySearch() {
        const visible = this.#content().filter(this.#searchInput.value);
        this.#emptyMessage.hidden = visible > 0 || !this.#emptyMessage.textContent;
    }

    #onComboboxKeydown(event) {
        if (this.#isDisabled())
            return;
        if (!this.isOpen) {
            if (OPEN_KEYS[event.key] || (event.altKey && event.key === "ArrowDown")) {
                event.preventDefault();
                this.open();
            }
            return;
        }
        if (event.altKey && event.key === "ArrowUp") {
            event.preventDefault();
            this.close();
            return;
        }
        this.#content().handleKeydown(event);
    }

    #onSearchKeydown(event) {
        if (event.altKey && event.key === "ArrowUp") {
            event.preventDefault();
            this.#popup.close("escape");
            return;
        }
        // ← and → open and close branches while there is no text to move in.
        const branchKey = !!this.#tree && (event.key === "ArrowLeft" || event.key === "ArrowRight") && !this.#searchInput.value;
        if (LIST_KEYS[event.key] || branchKey)
            this.#content().handleKeydown(event);
    }
}

if (!customElements.get("oo-select"))
    customElements.define("oo-select", OOSelectElement);

export { OOSelectElement as SelectElement };
