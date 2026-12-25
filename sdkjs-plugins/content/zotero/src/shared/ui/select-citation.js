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

/// <reference path="../types-global.js" />

import { translate } from "../services/translate-service";
import { Checkbox, InputField, SelectBox } from "../components";
import LOCATOR_VALUES from "../constants/locator-values";
import { collectItemKeys } from "../item-keys";

/**
 * @typedef {Object} Scroller
 * @property {function(boolean=): void} onscroll - pass true when the user
 *  scrolled; other calls only redraw the thumb
 */

/**
 * @param {string} displayNoneClass
 * @param {function(): void} fLoadMore
 * @param {function(HTMLElement): boolean} fShouldLoadMore
 */
function SelectCitationsComponent(
    displayNoneClass,
    fLoadMore,
    fShouldLoadMore
) {
    this._displayNoneClass = displayNoneClass;
    /** @type {Object<string|number, SearchResultItem>} */
    this._items = {};
    /** @type {Object<string|number, HTMLElement>} */
    this._html = {};
    /** @type {Object<string|number, Checkbox>} */
    this._checks = {};
    /**
     * Keys of the items already cited in the document. Matching search results
     * are shown above everything else, in `_priorityHolder`.
     * @type {Set<string>}
     */
    this._usedItemKeys = new Set();
    /** @type {HTMLElement|null} */
    this._priorityHolder = null;
    /** @type {Array<{key: string, element: HTMLElement}>} */
    this._priorityEntries = [];
    /** @type {HTMLElement|null} see showItemsOnTop */
    this._topHolder = null;

    this._cancelSelectBtn = document.getElementById("cancelSelectBtn");

    this._docsHolder = document.getElementById("docsHolder");
    this._nothingFound = document.getElementById("nothingFound");
    this._docsThumb = document.getElementById("docsThumb");
    this._selectedWrapper = document.getElementById("selectedWrapper");
    this._selectedHolder = document.getElementById("selectedHolder");
    this._selectedInfo = document.getElementById("selectedInfo");
    this._selectedCount = document.getElementById("selectedCount");
    this._selectedThumb = document.getElementById("selectedThumb");

    if (this._selectedHolder && this._selectedThumb) {
        /** @type {Scroller} */
        this._selectedScroller = this._initScrollBox(
            this._selectedHolder,
            this._selectedThumb,
            20
        );
    }
    if (this._docsHolder && this._docsThumb) {
        /** @type {Scroller} */
        this._docsScroller = this._initScrollBox(
            this._docsHolder,
            this._docsThumb,
            40,
            this._checkDocsScroll.bind(this)
        );
    }
    /** @type {LastSearch | null} */
    this._lastSearch = null;
    /** @type {{name: string, path: string} | null} */
    this._lastPlace = null;
    /** @type {Function[]} */
    this._subscribers = [];
    this._fShouldLoadMore = fShouldLoadMore;
    this._fLoadMore = fLoadMore;
    /** @type {number} */
    this._loadTimeout;
    this._init();
}

SelectCitationsComponent.prototype._init = function () {
    const self = this;
    if (this._cancelSelectBtn) {
        let onclickFn = function() {
            var ids = [];
            for (var id in self._items) {
                ids.push(id);
            }
            for (var i = 0; i < ids.length; i++) {
                self._removeSelected(ids[i]);
            }
        };
        this._cancelSelectBtn.onclick = onclickFn;
        this._cancelSelectBtn.onkeydown = function (e) {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onclickFn();
            }
        };
    }
    if (this._docsHolder) {
        this._docsHolder.addEventListener("keydown", function (e) {
            if ((e.ctrlKey || e.metaKey) && e.key === "a") {
                e.preventDefault();
                var checkboxes = self._docsHolder?.querySelectorAll(".checkbox-container:not(.checkbox--checked)");
                checkboxes?.forEach(function (cb) {
                    /** @type {HTMLElement} */ (cb).click();
                });
            }
        });
    }
};
SelectCitationsComponent.prototype.clearLibrary = function () {
    this._nothingFound &&
        this._nothingFound.classList.add(this._displayNoneClass);
    var holder = this._docsHolder;
    while (holder && holder.lastChild) {
        holder.removeChild(holder.lastChild);
    }
    if (holder) holder.scrollTop = 0;
    this._priorityHolder = null;
    this._priorityEntries = [];
    this._topHolder = null;
    this._lastPlace = null;
    this._docsScroller.onscroll();
};

SelectCitationsComponent.prototype.displayNothingFound = function () {
    this.clearLibrary();
    this._nothingFound &&
        this._nothingFound.classList.remove(this._displayNoneClass);
};

/** @returns {boolean} whether the list says that nothing was found */
SelectCitationsComponent.prototype.isNothingFoundShown = function () {
    return !!this._nothingFound &&
        !this._nothingFound.classList.contains(this._displayNoneClass);
};

/**
 * @param {SearchResult | null} res
 * @param {Error | null} err
 * @param {LastSearch} lastSearch
 * @returns {Promise<number>}
 */
SelectCitationsComponent.prototype.displaySearchItems = function (res, err, lastSearch) {
    this._lastSearch = lastSearch;

    return new Promise((resolve, reject) => {
        const items = (res && res.items) || [];
        if (items.length === 0 && err) {
            reject(err);
        }
        resolve(this.showItems(items, null));
    });
};

/**
 * Adds a page of sources to the end of the list.
 * @param {Array<SearchResultItem>} items
 * @param {{name: string, path: string} | null} place - named above its
 *  sources, once for the pages of it that follow one another; null for none.
 *  The sources the document cites have a heading of their own then
 * @returns {number} how many are shown
 */
SelectCitationsComponent.prototype.showItems = function (items, place) {
    const holder = this._docsHolder;
    const page = document.createElement("div");
    const numOfShown = this._fillBlock(page, items, !!place);
    if (holder && page.children.length) {
        if (place && place !== this._lastPlace) {
            page.insertBefore(this._buildHeading(place.name, place.path), page.firstChild);
        }
        this._lastPlace = place;
        page.classList.add("page" + holder.children.length);
        holder.appendChild(page);
    }
    this._docsScroller.onscroll();
    return numOfShown;
};

/**
 * Adds sources to a block of their own above the rest of the list, only
 * those the document cites are higher.
 * @param {Array<SearchResultItem>} items
 * @param {string} heading - of the block
 * @returns {number} how many are shown
 */
SelectCitationsComponent.prototype.showItemsOnTop = function (items, heading) {
    const holder = this._docsHolder;
    const block = this._topHolder || document.createElement("div");
    const numOfShown = this._fillBlock(block, items, true);
    if (holder && !this._topHolder && block.children.length) {
        block.insertBefore(this._buildHeading(heading, heading), block.firstChild);
        holder.insertBefore(
            block,
            this._priorityHolder ? this._priorityHolder.nextSibling : holder.firstChild
        );
        this._topHolder = block;
    }
    this._docsScroller.onscroll();
    return numOfShown;
};

/**
 * Adds sources to a block of the list, but those the document cites to
 * theirs.
 * @param {HTMLElement} block
 * @param {Array<SearchResultItem>} items
 * @param {boolean} hasHeadings - whether the blocks say what they are
 * @returns {number} how many are added
 */
SelectCitationsComponent.prototype._fillBlock = function (block, items, hasHeadings) {
    const self = this;
    /** @type {Array<SearchResultItem>} */
    const usedItems = [];
    let numOfShown = 0;
    items.forEach(function (item) {
        if (!item.title) {
            return;
        }
        if (self._isUsedInDocument(item)) {
            usedItems.push(item);
        } else {
            block.appendChild(self._buildDocElement(item));
        }
        numOfShown++;
    });
    this._addPriorityItems(usedItems, hasHeadings);
    return numOfShown;
};

/**
 * @param {string} text
 * @param {string} tooltip
 * @returns {HTMLElement}
 */
SelectCitationsComponent.prototype._buildHeading = function (text, tooltip) {
    const heading = document.createElement("div");
    heading.className = "docs-heading truncate-text nowrap";
    heading.textContent = text;
    heading.title = tooltip;
    return heading;
};

/** @returns {boolean} whether the list is on screen and not full */
SelectCitationsComponent.prototype.hasRoom = function () {
    const holder = this._docsHolder;
    return !!holder && holder.clientHeight > 0 && holder.scrollHeight <= holder.clientHeight;
};

/**
 * Tells the list which items the document already cites, so that they can be
 * floated to the top of the search results.
 * @param {Set<string>} keys
 */
SelectCitationsComponent.prototype.setUsedItemKeys = function (keys) {
    this._usedItemKeys = keys instanceof Set ? keys : new Set();
};

/**
 * @param {SearchResultItem} item
 * @returns {boolean}
 */
SelectCitationsComponent.prototype._isUsedInDocument = function (item) {
    if (!this._usedItemKeys || this._usedItemKeys.size === 0) {
        return false;
    }
    const keys = collectItemKeys(item);
    for (var i = 0; i < keys.length; i++) {
        if (this._usedItemKeys.has(keys[i])) {
            return true;
        }
    }
    return false;
};

/**
 * Sort key for the items shown at the top of the list: the first author,
 * falling back to the title when the item has no usable author name.
 * @param {SearchResultItem} item
 * @returns {string}
 */
SelectCitationsComponent.prototype._getAlphabeticalKey = function (item) {
    let key = "";
    if (item.author && item.author.length > 0) {
        const author = /** @type {any} */ (item.author[0]);
        key = [author.family, author.given]
            .filter(function (part) {
                return !!part;
            })
            .join(" ")
            .trim();
        if (!key && author.literal) {
            key = String(author.literal).trim();
        }
    }
    if (!key) {
        key = (item.title || "").trim();
    }
    return key.toLowerCase();
};

/**
 * Renders the items the document already cites in their own block, kept as the
 * first child of the list. Libraries answer in an arbitrary order and further
 * pages keep arriving from the infinite scroll, so the block is re-sorted on
 * every addition instead of relying on insertion order.
 * @param {Array<SearchResultItem>} items
 * @param {boolean} hasHeading - whether the block says what it is
 */
SelectCitationsComponent.prototype._addPriorityItems = function (items, hasHeading) {
    const self = this;
    const holder = this._docsHolder;
    if (!items.length || !holder) {
        return;
    }
    if (!this._priorityHolder) {
        this._priorityHolder = document.createElement("div");
        this._priorityHolder.classList.add("docs-priority");
        if (hasHeading) {
            const text = translate("Cited in this document");
            this._priorityHolder.appendChild(this._buildHeading(text, text));
        }
    }
    const priorityHolder = this._priorityHolder;
    if (priorityHolder.parentNode !== holder) {
        holder.insertBefore(priorityHolder, holder.firstChild);
    }
    items.forEach(function (item) {
        self._priorityEntries.push({
            key: self._getAlphabeticalKey(item),
            element: self._buildDocElement(item),
        });
    });
    this._priorityEntries.sort(function (a, b) {
        return a.key.localeCompare(b.key);
    });
    this._priorityEntries.forEach(function (entry) {
        priorityHolder.appendChild(entry.element);
    });
};

/** @returns {Object<string|number, SearchResultItem>} */
SelectCitationsComponent.prototype.getSelectedItems = function () {
    const items = Object.assign({}, this._items || {});
    return items;
};

/**
 *
 * @param {Array<string|number>} keys
 */
SelectCitationsComponent.prototype.removeItems = function (keys) {
    const self = this;
    keys.forEach(function (key) {
        self._removeSelected(key);
    });
};

/**
 * @param {function(number): void} callback
 * @returns {Object}
 */
SelectCitationsComponent.prototype.subscribe = function (callback) {
    var self = this;
    this._subscribers.push(callback);

    return {
        unsubscribe: function () {
            self._subscribers = self._subscribers.filter(function (cb) {
                return cb !== callback;
            });
        },
    };
};

/**
 * @param {SearchResultItem} item
 * @returns {HTMLElement}
 */
SelectCitationsComponent.prototype._buildDocElement = function (item) {
    const self = this;
    var root = document.createElement("div");
    root.classList.add("doc");
    var docInfo = document.createElement("div");
    docInfo.classList.add("docInfo");

    var checkHolder = document.createElement("div");

    let label = "";
    if (item.author && item.author.length > 0) {
        label = item.author
            .map(function (a) {
                if (a.family && a.given) {
                    return a.family.trim() + ", " + a.given.trim();
                } else if (a.family) {
                    return a.family.trim();
                } else if (a.given) {
                    return a.given.trim();
                }
                return "";
            })
            .join("; ");
    }
    const arrow = document.createElement("div");
    arrow.classList.add("selectbox-arrow");
    arrow.setAttribute("tabindex", "0");
    arrow.innerHTML = "<b></b>";

    var title = document.createElement("div");
    title.textContent = item.title.trim();
    title.classList.add("truncate-text");
    title.classList.add("secondary-text");

    if (item.publisher || item["publisher-place"]) {
        title.textContent +=
            " · " + (item.publisher || item["publisher-place"] || "");
    }
    if (item.issued && item.issued["date-parts"]) {
        var date = item.issued["date-parts"][0];
        if (label.length > 20) {
            title.textContent += " (" + date.join("-") + ")";
        } else {
            if (
                label.length > 0 &&
                label.slice(-1) !== "." &&
                label.slice(-1) !== ","
            )
                label += ".";
            label += " " + date.join("-");
        }
    }
    if (label.length === 0) {
        label = title.textContent;
    }
    title.setAttribute("title", title.textContent);
    docInfo.appendChild(title);

    const check = document.createElement("input");

    checkHolder.appendChild(check);
    const checkInput = new Checkbox(check, {
        checked: !!this._items[item.id],
        label: label,
        title: true,
        id: item.id,
    });
    if (this._items[item.id]) {
        this._checks[item.id] = checkInput;
    }

    checkHolder.appendChild(arrow);
    root.appendChild(checkHolder);
    root.appendChild(docInfo);

    /** @type {DocumentFragment} */
    let params;

    function toggleItem() {
        root.classList.toggle("doc-open");
        if (!params) {
            params = self._buildCitationParams(item);
            root.appendChild(params);
        }
    }

    // The rest of the source works as its checkbox, which takes the focus
    // when clicked too.
    docInfo.onclick = function () {
        checkInput.toggle();
        check.focus();
    };
    arrow.onclick = toggleItem;
    arrow.onkeydown = function (e) {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggleItem();
        }
    };
    checkInput.subscribe(function (event) {
        if (event.type !== "checkbox:change") {
            return;
        }
        if (event.detail.checked) {
            self._addSelected(item, checkInput);
        } else {
            self._removeSelected(item.id);
        }
    });

    return root;
};

/**
 * @param {SearchResultItem} item
 * @returns {DocumentFragment}
 */
SelectCitationsComponent.prototype._buildCitationParams = function (item) {
    const locatorLabel = item.label || localStorage.getItem("selectedLocator") || "page";
    item.label = locatorLabel;

    const params = document.createDocumentFragment();
    const prefixSuffixContainer = document.createElement("div");
    const prefix = document.createElement("input");
    const suffix = document.createElement("input");
    const locatorContainer = document.createElement("div");
    const locatorSelect = document.createElement("div");
    const locator = document.createElement("input");
    const omitAuthorContainer = document.createElement("div");
    const omitAuthor = document.createElement("input");

    params.appendChild(prefixSuffixContainer);
    prefixSuffixContainer.appendChild(prefix);
    prefixSuffixContainer.appendChild(suffix);

    params.appendChild(locatorContainer);
    locatorContainer.appendChild(locatorSelect);
    locatorContainer.appendChild(locator);
    let locatorPlaceholder = "";

    params.appendChild(omitAuthorContainer);
    omitAuthorContainer.appendChild(omitAuthor);

    const prefixInput = new InputField(prefix, {
        type: "text",
        placeholder: translate("Prefix"),
        value: item.prefix || "",
    });
    const suffixInput = new InputField(suffix, {
        type: "text",
        placeholder: translate("Suffix"),
        value: item.suffix || "",
    });
    const locatorSelectbox = new SelectBox(locatorSelect, {
        placeholder: translate("Locator"),
        usePortal: true,
        translate: translate
    });
    LOCATOR_VALUES.forEach(function (info) {
        const selected = info[0] === locatorLabel;
        locatorSelectbox.addItem(info[0], info[1], selected);
        if (selected) {
            locatorPlaceholder = info[1];
        }
    });
    const locatorInput = new InputField(locator, {
        type: "text",
        placeholder: translate(locatorPlaceholder),
        value: item.locator || "",
    });
    const omitAuthorInput = new Checkbox(omitAuthor, {
        label: translate("Omit Author"),
        checked: !!item["suppress-author"],
    });

    prefixInput.subscribe(function (event) {
        if (event.type !== "inputfield:input") {
            return;
        }
        item.prefix = event.detail.value;
    });
    suffixInput.subscribe(function (event) {
        if (event.type !== "inputfield:input") {
            return;
        }
        item.suffix = event.detail.value;
    });
    locatorInput.subscribe(function (event) {
        if (event.type !== "inputfield:input") {
            return;
        }
        item.locator = event.detail.value;
    });

    locatorSelectbox.subscribe(function (event) {
        if (event.type !== "selectbox:change") {
            return;
        }
        if (!event.detail.items) {
            return;
        }
        const eventItem = event.detail.items[0];
        locatorInput.setPlaceholder(eventItem.text);
        item.label = event.detail.values[0].toString();
        localStorage.setItem("selectedLocator", item.label);
    });
    omitAuthorInput.subscribe(function (event) {
        if (event.type !== "checkbox:change") {
            return;
        }
        item["suppress-author"] = event.detail.checked;
    });

    return params;
};

/**
 * @param {SearchResultItem} item
 * @returns {HTMLElement}
 */
SelectCitationsComponent.prototype._buildSelectedElement = function (item) {
    const self = this;
    var root = document.createElement("div");
    root.classList.add("selDoc");
    root.setAttribute("data-id", String(item.id));

    const span = document.createElement("span");
    if (item.author && item.author.length > 0) {
        span.textContent = item.author
            .map(function (a) {
                return a.family + ", " + a.given;
            })
            .join("; ");
    } else {
        span.textContent = item.title;
    }

    if (item.issued && item.issued["date-parts"]) {
        span.textContent += " " + item.issued["date-parts"][0].join("-");
    }
    span.setAttribute("title", span.textContent);
    root.appendChild(span);

    var remove = document.createElement("span");
    remove.onclick = function () {
        self._removeSelected(item.id);
    };
    remove.innerHTML =
        '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">' +
        '<path d="M12.0718 4.6333L11.564 5.14404L10.5483 6.1665L8.70459 8.02002L10.3862 9.7124L11.4829' +
        " 10.8149L12.0308 11.3667L11.3218 12.0718L10.7729 11.52L9.67725 10.4175L7.99951 8.729L6.32275" +
        " 10.4165L5.22705 11.52L4.67822 12.0718L3.96924 11.3667L4.51709 10.8149L5.61377 9.7124L7.29443" +
        " 8.02002L5.45166 6.1665L4.43604 5.14404L3.92822 4.6333L4.63721 3.92822L5.14502 4.43896L6.16162" +
        ' 5.46143L7.99951 7.31104L9.83838 5.46143L10.855 4.43896L11.3628 3.92822L12.0718 4.6333Z"' +
        ' fill="currentColor" fill-opacity="0.8"/></svg>';
    root.appendChild(remove);

    return root;
};

/**
 * @param {SearchResultItem} item
 * @param {Checkbox} checkbox
 */
SelectCitationsComponent.prototype._addSelected = function (item, checkbox) {
    /** @type {HTMLElement} */
    var el = this._buildSelectedElement(item);
    this._items[item.id] = item;
    this._html[item.id] = el;
    this._checks[item.id] = checkbox;
    if (this._selectedHolder) {
        this._selectedHolder.appendChild(el);
    }
    this._docsScroller.onscroll();
    this._selectedScroller.onscroll();
    this._checkSelected();
};

/**
 * @param {HTMLElement} holder - The element that contains the document list.
 * @param {HTMLElement} [thumb]
 * @param {boolean} [byUser] - whether the user scrolled the list
 */
SelectCitationsComponent.prototype._checkDocsScroll = function (holder, thumb, byUser) {
    const self = this;
    // Only the user's scrolling asks for the next page. Redraws after a page
    // arrives would otherwise keep fetching until the list overflows, and
    // every page is a request against the Zotero API rate limit.
    if (!byUser) {
        return;
    }
    if (this._fShouldLoadMore(holder)) {
        if (this._loadTimeout) {
            clearTimeout(this._loadTimeout);
        }

        if (
            this._lastSearch &&
            !this._lastSearch.obj &&
            !this._lastSearch.text.trim() &&
            !this._lastSearch.groups.length
        )
            return;

        this._loadTimeout = setTimeout(function () {
            if (self._fShouldLoadMore(holder)) {
                self._fLoadMore();
            }
        }, 500);
    }
};

/**
 * The vertical distance of a wheel event in pixels. A touchpad reports many
 * small pixel deltas; only line and page deltas need scaling.
 * @param {WheelEvent} e
 * @param {HTMLElement} holder
 * @returns {number}
 */
function wheelDeltaInPixels(e, holder) {
    if (e.deltaMode === 1) {
        return e.deltaY * 20; // lines
    }
    if (e.deltaMode === 2) {
        return e.deltaY * holder.clientHeight; // pages
    }
    return e.deltaY;
}

/**
 * @param {HTMLElement} holder
 * @param {HTMLElement} thumb
 * @param {number} minThumbHeight
 * @param {function(HTMLElement): void} [onscroll]
 * @returns {Scroller}
 */
SelectCitationsComponent.prototype._initScrollBox = function (
    holder,
    thumb,
    minThumbHeight,
    onscroll
) {
    var scroller = {};
    scroller.onscroll = this._checkScroll(
        holder,
        thumb,
        minThumbHeight,
        onscroll
    );

    holder.onwheel = function (e) {
        holder.scrollTop += wheelDeltaInPixels(e, holder);
        scroller.onscroll(true);
    };

    thumb.onmousedown = function (e) {
        thumb.classList.add("scrolling");
        var y = e.clientY;
        var initialPos = holder.scrollTop;

        var stopDragging = function () {
            thumb.classList.remove("scrolling");
            window.onmouseup = null;
            window.onmousemove = null;
        };
        window.onmouseup = stopDragging;
        window.onmousemove = function (e) {
            // The button was released outside the plugin frame, where the
            // mouseup never reaches us: without this, merely moving the
            // pointer would keep dragging the list.
            if (e.buttons === 0) {
                stopDragging();
                return;
            }
            var delta = e.clientY - y;

            var percMoved = delta / holder.clientHeight;
            var deltaScroll = holder.scrollHeight * percMoved;
            holder.scrollTop = initialPos + deltaScroll;

            scroller.onscroll(true);
        };
    };

    if (typeof ResizeObserver === "function") {
        new ResizeObserver(function () {
            scroller.onscroll();
        }).observe(holder);
    }

    return scroller;
};

/**
 * @param {HTMLElement} holder
 * @param {HTMLElement} thumb
 * @param {number} minThumbHeight
 * @param {function} [func] - an optional function to be called with the holder, the thumb and whether the user scrolled.
 * @returns {function(boolean=): void} - a function that checks the scroll state and updates the thumb accordingly.
 * */
SelectCitationsComponent.prototype._checkScroll = function (
    holder,
    thumb,
    minThumbHeight,
    func
) {
    const displayNoneClass = this._displayNoneClass;
    return function (byUser) {
        if (holder.scrollHeight <= holder.clientHeight) {
            thumb.classList.add(displayNoneClass);
        } else {
            thumb.classList.remove(displayNoneClass);
            var height =
                (holder.clientHeight / holder.scrollHeight) *
                holder.clientHeight;
            height = height < minThumbHeight ? minThumbHeight : height;
            thumb.style.height = height + "px";

            var scroll = holder.scrollHeight - holder.clientHeight;
            var percScrolled = holder.scrollTop / scroll;

            var margin = percScrolled * (holder.clientHeight - height);
            thumb.style.marginTop = margin + "px";
        }

        if (func) func(holder, thumb, byUser === true);
    };
};

/** @param {string|number} id */
SelectCitationsComponent.prototype._removeSelected = function (id) {
    var el = this._html[id];
    if (this._selectedHolder) {
        this._selectedHolder.removeChild(el);
    }

    delete this._items[id];
    delete this._html[id];
    if (this._checks[id]) {
        this._checks[id].uncheck(true);
        delete this._checks[id];
    }

    this._docsScroller.onscroll();
    this._selectedScroller.onscroll();
    this._checkSelected();
};

SelectCitationsComponent.prototype._checkSelected = function () {
    const numOfSelected = this.count();
    if (!this._selectedInfo || !this._selectedCount || !this._selectedWrapper) {
        return;
    }
    if (numOfSelected <= 0) {
        this._selectedWrapper.classList.add(this._displayNoneClass);
        this._selectedInfo.classList.add(this._displayNoneClass);
    } else {
        this._selectedWrapper.classList.remove(this._displayNoneClass);
        this._selectedInfo.classList.remove(this._displayNoneClass);
        this._selectedCount.textContent =
            numOfSelected + " " + translate("selected");
    }
    this._subscribers.forEach(function (cb) {
        cb(numOfSelected);
    });
};

SelectCitationsComponent.prototype.count = function () {
    var k = 0;
    for (var i in this._items) k++;
    return k;
};

export { SelectCitationsComponent };
