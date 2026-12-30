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

/** How far an arrow key moves the divider, in pixels. */
const KEY_STEP = 10;

/**
 * The dots between a pane and its neighbour that are dragged to change the
 * size of the pane: its greatest height when the two are one above the other,
 * for the pane is no higher than what is in it, and its width when they are
 * side by side. The two sizes are kept apart, and the styles take them from
 * --pane-height and --pane-width. With --pane-least-height, the least that can
 * be set, the dots are not shown while the pane is lower than that anyway.
 */
class PaneDivider {
    #element = document.createElement("div");
    #pane;
    #storageKey;
    /** What moving the divider down or to the right does to the pane. */
    #growth;
    /** @type {(() => void)|null} */
    #collapse = null;

    /**
     * @param {HTMLElement} pane - already in its place
     * @param {string} storageKey - where the sizes set by the user are kept
     * @param {"before"|"after"} side - of the pane to put the divider on
     */
    constructor(pane, storageKey, side) {
        this.#pane = pane;
        this.#storageKey = storageKey;
        this.#growth = side === "after" ? 1 : -1;
        ["height", "width"].forEach((dimension) => {
            const saved = localStorage.getItem(storageKey + dimension);
            if (saved) pane.style.setProperty("--pane-" + dimension, saved);
        });
        this.#element.className = "pane-divider";
        this.#element.setAttribute("role", "separator");
        this.#element.setAttribute("tabindex", "0");
        this.#listen();
        pane.insertAdjacentElement(side === "after" ? "afterend" : "beforebegin", this.#element);
        if (typeof ResizeObserver === "function") {
            new ResizeObserver(() => this.#showIfUseful()).observe(pane);
        }
    }

    /**
     * Lets the user hide the pane too, when it is above or below its
     * neighbour: by letting go of the divider where the pane would have less
     * than half of its least height.
     * @param {() => void} collapse - hides the pane; its height is kept
     */
    onCollapse(collapse) {
        this.#collapse = collapse;
    }

    #listen() {
        const divider = this.#element;
        let startPosition = 0;
        let askedSize = 0;
        let before = this.#measure();
        divider.addEventListener("pointerdown", (event) => {
            if (event.button !== 0) return;
            startPosition = this.#positionOf(event);
            before = this.#measure();
            askedSize = before.size;
            // The moves come here from outside the panel too. In Desktop (Chrome
            // 109) only while the default of mousedown is not prevented.
            divider.setPointerCapture(event.pointerId);
        });
        divider.addEventListener("pointermove", (event) => {
            if (!divider.hasPointerCapture(event.pointerId)) return;
            const shift = this.#positionOf(event) - startPosition;
            askedSize = before.size + shift * this.#growth;
            this.#resize(askedSize, before);
        });
        divider.addEventListener("lostpointercapture", () => {
            // The pane has its least height by now if less was asked for.
            if (this.#collapse && !this.#isBeside() && askedSize < this.#getSize() / 2) {
                this.#setValue(before.value);
                this.#collapse();
            } else {
                this.#save();
            }
        });
        divider.addEventListener("keydown", (event) => {
            const [less, more] = this.#isBeside()
                ? ["ArrowLeft", "ArrowRight"]
                : ["ArrowUp", "ArrowDown"];
            if (event.key !== less && event.key !== more) return;
            event.preventDefault();
            const shift = event.key === more ? KEY_STEP : -KEY_STEP;
            const measured = this.#measure();
            this.#resize(measured.size + shift * this.#growth, measured);
            this.#save();
        });
    }

    /** The place of the dots stays: their coming and going moves nothing. */
    #showIfUseful() {
        const least = getComputedStyle(this.#pane).getPropertyValue("--pane-least-height");
        const isUseless = this.#pane.offsetHeight < parseFloat(least);
        this.#element.style.visibility = isUseless ? "hidden" : "";
    }

    /** @returns {boolean} whether the pane is beside its neighbour */
    #isBeside() {
        const parent = this.#pane.parentElement;
        return !!parent && getComputedStyle(parent).flexDirection === "row";
    }

    /** @param {PointerEvent} event */
    #positionOf(event) {
        return this.#isBeside() ? event.clientX : event.clientY;
    }

    #getSize() {
        return this.#isBeside() ? this.#pane.offsetWidth : this.#pane.offsetHeight;
    }

    /**
     * What the pane has: its size, the one it may get to when there is more in
     * it, and the value the styles take that from, empty for their own one.
     * @returns {{size: number, limit: number, value: string}}
     */
    #measure() {
        const size = this.#getSize();
        return {
            size,
            limit: this.#isBeside() ? size : parseFloat(getComputedStyle(this.#pane).maxHeight),
            value: this.#pane.style.getPropertyValue(this.#getProperty()),
        };
    }

    /**
     * A pane with little in it is lower than its limit, and the divider may
     * have nowhere to go. The limit does not get lower then.
     * @param {number} askedSize - the styles have the last word on it
     * @param {{size: number, limit: number, value: string}} before - what the pane had
     */
    #resize(askedSize, before) {
        const isMore = askedSize > before.size;
        const limit = isMore ? Math.max(askedSize, before.limit) : Math.max(askedSize, 0);
        this.#setValue(limit + "px");
        if (!isMore && this.#getSize() === before.size) this.#setValue(before.value);
    }

    #getProperty() {
        return this.#isBeside() ? "--pane-width" : "--pane-height";
    }

    /** @param {string} value */
    #setValue(value) {
        this.#pane.style.setProperty(this.#getProperty(), value);
    }

    #save() {
        const { value } = this.#measure();
        if (value) {
            localStorage.setItem(this.#storageKey + (this.#isBeside() ? "width" : "height"), value);
        }
    }
}

export { PaneDivider };
