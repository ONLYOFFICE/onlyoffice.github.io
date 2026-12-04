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
 * @typedef {Object} BoundHandlesType
 * @property {(e: Event) => void} toggle
 * @property {(e: Event) => void} search
 * @property {(e: MouseEvent) => void} close
 * @property {(e: KeyboardEvent) => void} keydown
 * @property {(e: Event) => void} dropdownClick
 * @property {(e: Event) => void} scrollCheck
 */

/** Every open select box, so opening one closes the others. */
const instances = new Set();

class SelectBox {
    /**
     * @param {string | HTMLSelectElement | HTMLElement} selectbox
     * @param {SelectboxOptionsType} options
     */
    constructor(selectbox, options) {
        if (typeof selectbox === "string") {
            const temp = document.getElementById(selectbox);
            if (temp instanceof HTMLSelectElement) {
                selectbox = temp;
            } else if (temp instanceof HTMLElement) {
                this._container = temp;
            } else {
                throw new Error("Invalid selectbox");
            }
        } else if (selectbox instanceof HTMLElement) {
            this._container = selectbox;
        }

        if (selectbox instanceof HTMLSelectElement) {
            this._selectbox = selectbox;
            this._container = document.createElement("div");
        } else if (this._container instanceof HTMLElement === false) {
            throw new Error("Invalid container");
        }

        /** @type {SelectboxOptionsType} */
        this._options = Object.assign(options, {
            placeholder: options.placeholder || "Select...",
            searchable: options.searchable || false,
            sortable: options.sortable || false,
            translate: options.translate,
            multiple: options.multiple || false,
            usePortal: options.usePortal || false,
            description: options.description || "",
        });

        this._selectedValues = new Set();
        this.isOpen = false;
        /** @type {Array<{ value: string, text: string, selected: boolean } | null>} */
        this._items = [];
        /** @type {Array<{ value: string, text: string, selected: boolean }>} */
        this._customItems = [];
        /** @type {Function[]} */
        this._subscribers = [];
        /** @type {BoundHandlesType} */
        this._boundHandles = {
            toggle: (e) => {
                this._toggle(e);
            },
            search: (e) => {
                this._handleSearch(e);
            },
            close: (e) => {
                if (
                    e.target instanceof HTMLElement &&
                    !this._container.contains(e.target) &&
                    !e.target.classList.contains("selectbox-option")
                ) {
                    this._closeDropdown();
                }
            },
            keydown: (e) => {
                this._handleKeydown(e);
            },
            dropdownClick: (e) => {
                this._handleDropdownClick(e);
            },
            scrollCheck: () => {
                if (!this._headerRectOnOpen) return;
                const rect = this._header.getBoundingClientRect();
                if (Math.abs(rect.top - this._headerRectOnOpen.top) > 1) {
                    this._closeDropdown();
                }
            },
        };
        /** @type {HTMLElement|null} */
        this._optionsContainer = null;
        /** @type {HTMLInputElement | null} */
        this.searchInput = null;
        /** @type {HTMLElement} */
        this._select = document.createElement("div");
        this._header = document.createElement("div");
        this._selectedText = document.createElement("span");
        this._arrow = document.createElement("span");
        this._dropdown = document.createElement("div");

        this._createDOM();
        this._bindEvents();
        this._renderOptions();

        instances.add(this);
    }

    _createDOM() {
        this._container.textContent = "";
        this._container.className += " selectbox-container";

        var fragment = document.createDocumentFragment();
        this._select.className += " selectbox";
        if (this._options.multiple) {
            this._select.className += " selectbox-multiple";
        }
        fragment.appendChild(this._select);

        this._header.className += " selectbox-header";
        this._select.appendChild(this._header);
        this._header.setAttribute("tabindex", "0");

        this._selectedText.className += " selectbox-selected-text i18n";
        this._selectedText.textContent = this._options.placeholder;
        this._header.appendChild(this._selectedText);

        this._arrow.className += " selectbox-arrow";
        this._arrow.innerHTML = "<b></b>";
        this._header.appendChild(this._arrow);

        this._dropdown.className += " selectbox-dropdown";
        if (this._options.usePortal) {
            this._dropdown.className += " selectbox-fixed";
        }
        this._select.appendChild(this._dropdown);

        if (this._options.description) {
            var description = document.createElement("div");
            description.className += " i18n selectbox-description";
            description.textContent = this._options.description;
            this._dropdown.appendChild(description);
        }
        if (this._options.searchable) {
            var search = document.createElement("div");
            search.className += "i18n selectbox-search";
            this._dropdown.appendChild(search);
            this.searchInput = document.createElement("input");
            this.searchInput.className += " selectbox-search-input";
            this.searchInput.type = "text";
            this.searchInput.placeholder = "Search...";
            search.appendChild(this.searchInput);
        }

        this._optionsContainer = document.createElement("div");
        this._optionsContainer.className += " selectbox-options";
        this._dropdown.appendChild(this._optionsContainer);

        this._container.appendChild(fragment);

        if (this._selectbox) {
            const parent = this._selectbox.parentNode;
            if (parent) {
                parent.insertBefore(this._container, this._selectbox);
                const options = this._extractOptions(this._selectbox);
                this.addItems(options.values, options.selectedValue);
                this._selectbox.remove();
            }
        }
    }

    _bindEvents() {
        var self = this;

        this._header.addEventListener("click", this._boundHandles.toggle);

        if (this.searchInput) {
            this.searchInput.addEventListener(
                "input",
                this._boundHandles.search
            );
        }

        this._dropdown.addEventListener(
            "click",
            this._boundHandles.dropdownClick
        );
        this._dropdown.addEventListener("wheel", function (e) {
            e.stopPropagation();
        });

        // Keyboard navigation
        this._header.addEventListener("keydown", this._boundHandles.keydown);
        this._dropdown.addEventListener("keydown", this._boundHandles.keydown);
    }
    /**
     * @param {Event} [e]
     */
    _toggle(e) {
        e && e.stopPropagation();
        this.isOpen ? this._closeDropdown() : this.openDropdown();

        if (e && e.type === "click") {
            for (const selBox of instances) {
                if (selBox.isOpen && selBox !== this) {
                    selBox._closeDropdown();
                }
            }
        }
    }
    openDropdown() {
        if (!this.isOpen) {
            // Close on outside click
            document.addEventListener("click", this._boundHandles.close);
        }
        this.isOpen = true;
        this._dropdown.style.display = "block";
        this._headerRectOnOpen = this._header.getBoundingClientRect();
        document.addEventListener("scroll", this._boundHandles.scrollCheck, true);
        this._arrow.className += " selectbox-arrow-open";
        this._header.className += " selectbox-header-open";
        if (this.searchInput) {
            setTimeout(
                (function (self) {
                    return function () {
                        if (self.searchInput) {
                            self.searchInput.focus();
                        }
                    };
                })(this),
                100
            );
        }

        this._renderOptions();
        this._improvePositioning();
    }

    _closeDropdown() {
        if (this.isOpen && document && this._boundHandles) {
            document.removeEventListener("click", this._boundHandles.close);
            document.removeEventListener("scroll", this._boundHandles.scrollCheck, true);
        }
        this.isOpen = false;
        this._dropdown.style.display = "none";
        if (this._options.usePortal) {
            this._dropdown.style.left = "";
            this._dropdown.style.width = "";
            this._dropdown.style.top = "";
        } else {
            this._dropdown.classList.remove('selectbox-dropdown-top');
        }

        var arrowClasses = this._arrow.className.split(" ");
        var newArrowClasses = [];
        for (var i = 0; i < arrowClasses.length; i++) {
            if (arrowClasses[i] !== "selectbox-arrow-open") {
                newArrowClasses.push(arrowClasses[i]);
            }
        }
        this._arrow.className = newArrowClasses.join(" ");

        var headerClasses = this._header.className.split(" ");
        var newHeaderClasses = [];
        for (var i = 0; i < headerClasses.length; i++) {
            if (headerClasses[i] !== "selectbox-header-open") {
                newHeaderClasses.push(headerClasses[i]);
            }
        }
        this._header.className = newHeaderClasses.join(" ");

        if (this.searchInput) {
            this.searchInput.value = "";
        }
    }
    /**
     * @param {Event} e
     */
    _handleSearch(e) {
        var target = e.target;
        if (!(target instanceof HTMLInputElement)) {
            return;
        }
        var searchTerm = target.value.toLowerCase();
        this._renderOptions(searchTerm);
    }
    /**
     * @param {'up'|'down'} direction
     */
    _selectNextPrevItem(direction) {
        const searchTerm = this.searchInput
            ? this.searchInput.value.toLowerCase()
            : "";
        let newItem;
        let items = this._items.filter(function (item) {
            return item !== null;
        });
        if (searchTerm) {
            items = items.filter(function (item) {
                return item.text.toLowerCase().indexOf(searchTerm) !== -1;
            });
        }
        if (items.length === 0) {
            return;
        }
        if (direction === "up") {
            if (this._selectedValues.size === 0 && items.length > 0) {
                newItem = items[items.length - 1];
                this._selectedValues.add(newItem.value);
            } else {
                var selectedArray = Array.from(this._selectedValues);
                var currentIndex = -1;
                for (var i = 0; i < items.length; i++) {
                    if (items[i].value === selectedArray[0]) {
                        currentIndex = i;
                        break;
                    }
                }
                var prevIndex =
                    (currentIndex - 1 + items.length) % items.length;
                this._selectedValues.clear();
                newItem = items[prevIndex];
                this._selectedValues.add(newItem.value);
            }
        } else {
            if (this._selectedValues.size === 0 && items.length > 0) {
                newItem = items[0];
                this._selectedValues.add(newItem.value);
            } else {
                var selectedArray = Array.from(this._selectedValues);
                var currentIndex = -1;
                for (var i = 0; i < items.length; i++) {
                    if (items[i].value === selectedArray[0]) {
                        currentIndex = i;
                        break;
                    }
                }
                var nextIndex = (currentIndex + 1) % items.length;
                if (nextIndex === items.length) {
                    nextIndex = 0;
                }
                this._selectedValues.clear();
                newItem = items[nextIndex];
                this._selectedValues.add(newItem.value);
            }
        }

        this._updateSelectedText();
        this._renderOptions(searchTerm, true);
        this._triggerChange(newItem.value, true);
    }
    /**
     * @param {KeyboardEvent} e
     */
    _handleKeydown(e) {
        var key = e.key || e.keyCode;

        switch (key) {
            case "Enter":
            case 13:
                e.preventDefault();
                this._toggle(e);
                break;
            case "Escape":
            case 27:
                this._closeDropdown();
                break;
            case "ArrowDown":
            case 40:
                e.preventDefault();
                this._selectNextPrevItem("down");
                break;
            case "ArrowUp":
            case 38:
                e.preventDefault();
                this._selectNextPrevItem("up");
                break;
            case "Tab":
            case 9:
                this._closeDropdown();
                break;
        }
    }
    /**
     * @param {string} [searchTerm]
     * @param {boolean} [scrollIntoView]
     * */
    _renderOptions(searchTerm, scrollIntoView) {
        searchTerm = searchTerm || "";
        if (!this._optionsContainer) return;
        this._optionsContainer.textContent = "";

        /** @type {HTMLDivElement | null} */
        var selectedOption = null;

        var filteredItems = this._items;
        if (searchTerm) {
            var searchWords = searchTerm.split(/\s+/).filter(Boolean);
            filteredItems = filteredItems.filter(function (item) {
                if (item === null) return false;
                var text = item.text.toLowerCase();
                return searchWords.every(function (word) {
                    return text.indexOf(word) !== -1;
                });
            });
        }

        var fragment = document.createDocumentFragment();
        for (var i = 0; i < filteredItems.length; i++) {
            let item = filteredItems[i];
            if (!item) {
                const hr = document.createElement("hr");
                hr.className += " selectbox-option-divider";
                fragment.appendChild(hr);
                continue;
            }
            let option = document.createElement("div");
            option.className += " selectbox-option";
            if (this._selectedValues.has(item.value)) {
                option.className +=
                    " selectbox-option-selected checkbox--checked";
                selectedOption = option;
            }
            option.setAttribute("data-value", item.value);

            let label = document.createElement("label");
            label.className += " selectbox-option-text i18n";
            if (this._options.translate) {
                item.text = this._options.translate(item.text);
            }
            label.textContent = item.text;

            if (this._options.multiple) {
                option.className += " selectbox-option-checkbox";
                let input = document.createElement("input");
                input.type = "checkbox";
                input.id = "checkbox-" + item.value;
                input.className += " selectbox-checkbox";
                input.checked = this._selectedValues.has(item.value);
                option.appendChild(input);
                //label.htmlFor = input.id;
                const visualCheckbox = document.createElement("span");
                visualCheckbox.className = "checkbox-visual";
                visualCheckbox.setAttribute("aria-hidden", "true");

                const svgNS = "http://www.w3.org/2000/svg";
                const checkmarkSVG = document.createElementNS(svgNS, "svg");
                checkmarkSVG.setAttribute("viewBox", "0 0 10 8");
                checkmarkSVG.setAttribute("class", "checkbox-checkmark");

                const path = document.createElementNS(svgNS, "path");
                path.setAttribute(
                    "d",
                    "M0.682129 3.40702L3.68213 6.20702L9.18218 0.707116"
                );
                path.setAttribute("fill", "none");
                path.setAttribute("stroke", "currentColor");
                path.setAttribute("stroke-width", "2");

                checkmarkSVG.appendChild(path);
                visualCheckbox.appendChild(checkmarkSVG);
                option.appendChild(visualCheckbox);
            }

            option.appendChild(label);
            fragment.appendChild(option);
        }
        if (this._customItems.length) {
            const hr = document.createElement("hr");
            hr.className += " selectbox-option-divider";
            fragment.appendChild(hr);
        }
        for (var i = 0; i < this._customItems.length; i++) {
            let item = this._customItems[i];

            let option = document.createElement("label");
            option.className += " selectbox-custom-option";
            option.setAttribute("data-value", item.value);
            option.setAttribute("for", item.value);

            var span = document.createElement("span");
            span.className += " selectbox-option-text i18n";
            if (this._options.translate) {
                item.text = this._options.translate(item.text);
            }
            span.textContent = item.text;
            option.appendChild(span);
            fragment.appendChild(option);
        }

        this._optionsContainer.appendChild(fragment);

        if (
            scrollIntoView &&
            this.isOpen &&
            this._optionsContainer &&
            selectedOption
        ) {
            try {
                if (selectedOption.scrollIntoView) {
                    selectedOption.scrollIntoView({ block: "nearest" });
                }
            } catch (err) {
                console.error(err);
            }
        }
    }
    /**
     * @param {Event} e
     */
    _handleDropdownClick(e) {
        var target = e.target || e.srcElement;
        var option = null;

        if (target && target instanceof HTMLElement) {
            var temp = null;
            var classList = target.className.split(" ");
            var hasOptionClass = false;
            for (var i = 0; i < classList.length; i++) {
                if (classList[i] === "selectbox-option") {
                    hasOptionClass = true;
                    break;
                } else if (classList[i] === "selectbox-custom-option") {
                    const val = target.getAttribute("data-value");
                    if (val) {
                        e.stopPropagation();
                        this._triggerCustomChange(val);
                        this._closeDropdown();
                        return;
                    }
                    break;
                }
            }

            if (hasOptionClass) {
                temp = target;
            } else if (
                target.parentNode &&
                target.parentNode instanceof HTMLElement
            ) {
                var parentClassList = target.parentNode.className.split(" ");
                var parentHasOptionClass = false;
                for (var i = 0; i < parentClassList.length; i++) {
                    if (parentClassList[i] === "selectbox-option") {
                        parentHasOptionClass = true;
                        break;
                    } else if (
                        parentClassList[i] === "selectbox-custom-option"
                    ) {
                        const val =
                            target.parentNode.getAttribute("data-value");
                        if (val) {
                            e.stopPropagation();
                            this._triggerCustomChange(val);
                            this._closeDropdown();
                            return;
                        }
                        break;
                    }
                }

                if (parentHasOptionClass) {
                    temp = target.parentNode;
                }
            }

            if (temp instanceof HTMLDivElement) {
                option = temp;
            } else {
                return;
            }
        } else {
            return;
        }

        var value = option.getAttribute("data-value");
        if (value === null) return;
        let enabled = true;

        if (this._options.multiple) {
            if (this._selectedValues.has(value)) {
                this.unselectItems(value, true);
                enabled = false;
            } else {
                this.selectItems(value, true);
            }
        } else {
            this.selectItems(value, true);
            this._closeDropdown();
        }

        this._updateSelectedText();

        this._triggerChange(value, enabled);
    }

    _updateSelectedText() {
        if (this._selectedValues.size === 0) {
            this._selectedText.textContent = this._options.placeholder;
            return;
        }

        if (this._options.multiple) {
            var selectedItems = [];
            for (var i = 0; i < this._items.length; i++) {
                var item = this._items[i];
                if (item && this._selectedValues.has(item.value)) {
                    selectedItems.push(item);
                }
            }

            if (selectedItems.length === 0) {
                this._selectedText.textContent = this._options.placeholder;
            } else if (selectedItems.length === 1) {
                this._selectedText.textContent = selectedItems[0].text;
            } else {
                this._selectedText.textContent =
                    selectedItems.length + " items selected";
            }
        } else {
            var selectedItem = null;
            for (var i = 0; i < this._items.length; i++) {
                var item = this._items[i];
                if (item && this._selectedValues.has(item.value)) {
                    selectedItem = item;
                    break;
                }
            }

            this._selectedText.textContent = selectedItem
                ? selectedItem.text
                : this._options.placeholder;
        }
    }
    _improvePositioning() {
        const viewportHeight = window.innerHeight;

        if (this._options.usePortal) {
            const headerRect = this._header.getBoundingClientRect();
            const dropdownHeight = this._dropdown.offsetHeight;

            this._dropdown.style.left = headerRect.left + "px";
            this._dropdown.style.width = (headerRect.width - 2) + "px";

            const spaceBelow = viewportHeight - headerRect.bottom;
            if (spaceBelow < dropdownHeight && headerRect.top > spaceBelow) {
                this._dropdown.style.top = ((headerRect.top - dropdownHeight) - 2) + "px";
            } else {
                this._dropdown.style.top = headerRect.bottom + 2 + "px";
            }
        } else {
             const dropdownRect = this._dropdown.getBoundingClientRect();
            if (dropdownRect.bottom > viewportHeight) {
                this._dropdown.classList.add('selectbox-dropdown-top');
            }
        }
        
    }
    /**
     * @param {string} currentValue
     * @param {boolean} enabled
     */
    _triggerChange(currentValue, enabled) {
        var values = Array.from(this._selectedValues);
        var items = [];
        for (var i = 0; i < this._items.length; i++) {
            var item = this._items[i];
            if (item && this._selectedValues.has(item.value)) {
                items.push(item);
            }
        }

        /** @type {SelectboxEventDetail} */
        var detail = {
            values: values,
            items: items,
            current: currentValue,
            enabled: enabled,
        };

        this._subscribers.forEach(function (cb) {
            cb({
                type: "selectbox:change",
                detail: detail,
            });
        });
    }
    /**
     * @param {string} currentValue
     */
    _triggerCustomChange(currentValue) {
        /** @type {SelectboxEventDetail} */
        var detail = {
            values: [],
            current: currentValue,
            enabled: false,
        };

        this._subscribers.forEach(function (cb) {
            cb({
                type: "selectbox:custom",
                detail: detail,
            });
        });
    }
    /**
     * @param {HTMLSelectElement} selectbox 
     * @returns {{values: Array<[string, string]>, selectedValue?: string}}
     */
    _extractOptions(selectbox) {
        /** @type {Array<[string, string]>} */
        const options = Array.from(selectbox.options).map((option) => {
            return [option.value, option.text];
        });
        /** @type {{values: Array<[string, string]>, selectedValue?: string}} */
        const result = { values: options };
        const selectedValue = selectbox.value;
        if (selectedValue) result.selectedValue = selectedValue;
        return result;
    }
    /**
     * @param {function(SelectboxEventType): void} callback
     * @returns {Object}
     */
    subscribe(callback) {
        var self = this;
        this._subscribers.push(callback);

        return {
            unsubscribe() {
                self._subscribers = self._subscribers.filter(function (cb) {
                    return cb !== callback;
                });
            },
        };
    }
    /**
     * @param {string} value
     * @param {string} text
     * @param {boolean} selected
     */
    addItem(value, text, selected) {
        selected = selected || false;
        const bHasItem = this._items.some(
            (item) => item && item.value === value
        );
        if (bHasItem) {
            const item = this._items.find(
                (item) => item && item.value === value
            );
            if (item) item.selected = selected;
        } else {
            this._items.push({ value: value, text: text, selected: selected });
            if (this._options.sortable) {
                this._items.sort((a, b) => (!!a && !!b ? a.text.localeCompare(b.text) : (!!a ? -1 : (!!b ? 1 : 0))));
            }
        }

        if (selected) {
            if (this._options.multiple) {
                this._selectedValues.add(value);
            } else {
                this._selectedValues.clear();
                this._selectedValues.add(value);
            }
        }

        this._updateSelectedText();
    }
    /**
     * @param {Array<[string,string]>} values
     * @param {string} [selectedValue]
     */
    addItems(values, selectedValue) {
        const self = this;
        /** @type {Set<string>} */
        const existingValues = new Set();
        this._items.forEach(function (item) {
            if (item) existingValues.add(item.value);
        });
        values.forEach(function (pair, index) {
            if (existingValues.has(pair[0])) return;
            existingValues.add(pair[0]);
            const isSelected = selectedValue
                ? pair[0] === selectedValue
                : index === 0;

            if (isSelected) {
                if (self._options.multiple) {
                    self._selectedValues.add(pair[0]);
                } else {
                    self._selectedValues.clear();
                    self._selectedValues.add(pair[0]);
                }
            }

            self._items.push({
                value: pair[0],
                text: pair[1],
                selected: isSelected,
            });
        }, this);

        if (this.isOpen) {
            this._renderOptions();
        }

        this._updateSelectedText();
    }
    /**
     * @param {string} value
     * @param {string} text
     */
    addCustomItem(value, text) {
        this._customItems.push({ value: value, text: text, selected: false });
    }
    addSeparator() {
        this._items.push(null);
    }
    /**
     * @param {string} value
     */
    removeItem(value) {
        this._items = this._items.filter(function (item) {
            if (item === null || item.value !== value) {
                return true;
            }
            return false;
        });
        this._customItems = this._customItems.filter(function (item) {
            if (item === null || item.value !== value) {
                return true;
            }
            return false;
        });
        this._selectedValues.delete(value);
        this._updateSelectedText();
    }
    clearItems() {
        this._items = [];
        this._customItems = [];
        this._selectedValues.clear();
        this._updateSelectedText();
        this._renderOptions();
    }
    /**
     * @return {null | string}
     */
    getSelectedValue() {
        if (this._options.multiple) {
            console.error(
                "Method getSelectedValue is only available for single-select boxes."
            );
            return null;
        } else {
            var values = Array.from(this._selectedValues);
            return values.length > 0 ? values[0] : null;
        }
    }
    /**
     * @return {null | string | Array<string>}
     */
    getSelectedValues() {
        if (this._options.multiple) {
            return Array.from(this._selectedValues);
        } else {
            var values = Array.from(this._selectedValues);
            return values.length > 0 ? values[0] : null;
        }
    }
    /**
     * @param {string | Array<string>} values
     * @param {boolean} [bSilent]
     */
    selectItems(values, bSilent) {
        const self = this;
        if (!this._options.multiple && Array.isArray(values)) {
            console.error(
                "Method selectItem is only available for multi-select boxes."
            );
            return;
        }
        /** @type {string} */
        let value = "";

        if (this._options.multiple) {
            /**
             * @param {string} value
             */
            let checkMultiOption = function (value) {
                if (self._optionsContainer) {
                    let option = self._optionsContainer.querySelector(
                        '[data-value="' + value + '"]'
                    );

                    if (option) {
                        let checkbox = option.querySelector(
                            'input[type="checkbox"]'
                        );
                        if (checkbox && checkbox instanceof HTMLInputElement) {
                            checkbox.checked = true;
                        }
                        option.classList.add("selectbox-option-selected");
                        option.classList.add("checkbox--checked");
                    }
                }
            };
            if (Array.isArray(values)) {
                for (var i = 0; i < values.length; i++) {
                    value = values[i];
                    if (!this._selectedValues.has(value)) {
                        this._selectedValues.add(value);
                        checkMultiOption(value);
                    }
                }
            } else {
                value = values;
                if (!this._selectedValues.has(value)) {
                    this._selectedValues.add(value);
                    checkMultiOption(value);
                }
            }
        } else if (!Array.isArray(values)) {
            value = values;
            this._selectedValues.clear();
            this._selectedValues.add(value);

            if (this._optionsContainer) {
                let selectedOptions = this._optionsContainer.querySelectorAll(
                    '.selectbox-option-selected[data-value="' + value + '"]'
                );
                selectedOptions.forEach(function (option) {
                    option.classList.remove("selectbox-option-selected");
                    option.classList.remove("checkbox--checked");
                });
                let option = this._optionsContainer.querySelector(
                    '[data-value="' + value + '"]'
                );

                if (option) {
                    option.classList.add("selectbox-option-selected");
                    option.classList.add("checkbox--checked");
                }
            }
            this._closeDropdown();
        }

        this._updateSelectedText();

        if (bSilent) {
            return;
        }

        this._triggerChange(value, true);
    }
    /**
     * @param {string | Array<string>} values
     * @param {boolean} [bSilent]
     */
    unselectItems(values, bSilent) {
        const self = this;
        if (!this._options.multiple) {
            console.error(
                "Method unselectItem is only available for multi-select boxes."
            );
            return;
        }
        /** @type {string} */
        let value = "";

        /**
         * @param {string} value
         */
        let uncheckMultiOption = function (value) {
            if (self._optionsContainer) {
                let option = self._optionsContainer.querySelector(
                    '[data-value="' + value + '"]'
                );

                if (option) {
                    let checkbox = option.querySelector(
                        'input[type="checkbox"]'
                    );
                    if (checkbox && checkbox instanceof HTMLInputElement) {
                        checkbox.checked = false;
                    }
                    option.classList.remove("selectbox-option-selected");
                    option.classList.remove("checkbox--checked");
                }
            }
        };

        if (Array.isArray(values)) {
            for (var i = 0; i < values.length; i++) {
                value = values[i];
                if (this._selectedValues.has(value)) {
                    this._selectedValues.delete(value);
                    uncheckMultiOption(value);
                }
            }
        } else {
            value = values;
            if (this._selectedValues.has(value)) {
                this._selectedValues.delete(value);
                uncheckMultiOption(value);
            }
        }

        this._updateSelectedText();

        if (bSilent) {
            return;
        }

        this._triggerChange(value, true);
    }
    disable() {
        this._select.classList.add("selectbox-disabled");
    }
    enable() {
        this._select.classList.remove("selectbox-disabled");
    }
    /**
     * @param {boolean} bSelectFirst
     */
    clear(bSelectFirst) {
        bSelectFirst = bSelectFirst || false;
        this._selectedValues.clear();
        if (bSelectFirst && this._items.length > 0) {
            var firstItem = this._items[0];
            if (firstItem) {
                this._selectedValues.add(firstItem.value);
            }
        }
        this._updateSelectedText();
        this._renderOptions();
    }
    destroy() {
        this._subscribers = [];
        instances.delete(this);
        try {
            if (this._header && this._boundHandles) {
                this._header.removeEventListener(
                    "click",
                    this._boundHandles.toggle
                );
            }
            if (this.searchInput && this._boundHandles) {
                this.searchInput.removeEventListener(
                    "input",
                    this._boundHandles.search
                );
            }
            if (this._dropdown && this._boundHandles) {
                this._dropdown.removeEventListener(
                    "click",
                    this._boundHandles.dropdownClick
                );
            }
            if (document && this._boundHandles) {
                document.removeEventListener("click", this._boundHandles.close);
            }
            if (this._header && this._boundHandles) {
                this._header.removeEventListener(
                    "keydown",
                    this._boundHandles.keydown
                );
            }
            if (this._dropdown && this._boundHandles) {
                this._dropdown.removeEventListener(
                    "keydown",
                    this._boundHandles.keydown
                );
            }
        } catch (error) {
            console.error(error);
        }

        this._container.textContent = "";

        var containerClasses = this._container.className.split(" ");
        var newClasses = [];
        for (var i = 0; i < containerClasses.length; i++) {
            if (containerClasses[i] !== "selectbox-container") {
                newClasses.push(containerClasses[i]);
            }
        }
        this._container.className = newClasses.join(" ");
    }
}

export { SelectBox };
