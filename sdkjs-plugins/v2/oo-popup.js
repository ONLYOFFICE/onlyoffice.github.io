/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * ONLYOFFICE plugin UI, v2: a panel that opens next to a control.
 *
 *   import { Popup } from "./oo-popup.js";
 *   const popup = new Popup(anchor, panel, { onClose: (reason) => {} });
 *   popup.open();
 *   popup.close();
 *
 * The panel is placed under the anchor, or above it when there is no
 * room below, and its height is limited to the room in the window.
 * reference, when given, is the element to place it at instead, such as
 * the whole of a split button whose part opens the panel.
 *
 * The popup closes itself on a click outside the anchor and the panel,
 * on Escape, on Tab, when the plugin frame loses focus and when another
 * popup opens. onClose receives the reason: "escape", "tab", "outside",
 * "blur", "other", or the one given to close(). onEscape, when given, is
 * asked first on Escape: false keeps the popup open, for a panel that
 * closes something of its own first, such as a submenu.
 */
import { computePlacement, onLayoutChange } from "./oo-placement.js";

/** Space kept between the panel and the window edge, px. */
const WINDOW_PADDING = 4;
/** The panel never gets lower than this, even in a small window, px. */
const MIN_HEIGHT = 60;

/** @type {Popup|null} */
let openedPopup = null;

export class Popup {
    #anchor;
    #panel;
    #options;
    #isOpen = false;
    /** @type {function(): void|null} */
    #stopAutoUpdate = null;

    #onPointerDown = (event) => {
        const target = event.target;
        if (target instanceof Node && (this.#anchor.contains(target) || this.#panel.contains(target)))
            return;
        this.close("outside");
    };

    #onKeydown = (event) => {
        if (event.key === "Escape") {
            // The editor and the plugin must not also act on this Escape.
            event.preventDefault();
            event.stopPropagation();
            if (this.#options.onEscape && this.#options.onEscape() === false)
                return;
            this.close("escape");
        } else if (event.key === "Tab") {
            this.close("tab");
        }
    };

    #onWindowBlur = () => {
        this.close("blur");
    };

    /**
     * @param {HTMLElement} anchor - the control the panel belongs to
     * @param {HTMLElement} panel - the element to show; it is hidden until open()
     * @param {{placement?: string, offset?: number, matchWidth?: boolean, reference?: HTMLElement, onClose?: function(string): void, onEscape?: function(): boolean}} [options]
     *  placement: as for computePlacement in oo-placement.js, "bottom-start" by default;
     *  offset: gap between the anchor and the panel, px;
     *  matchWidth: make the panel at least as wide as the anchor (true by default);
     *  reference: the element the panel is placed at, the anchor by default;
     *  onEscape: called on Escape before the popup closes; false keeps it open.
     */
    constructor(anchor, panel, options) {
        this.#anchor = anchor;
        this.#panel = panel;
        this.#options = Object.assign({
            placement: "bottom-start",
            offset: 2,
            matchWidth: true,
            reference: null,
            onClose: null,
            onEscape: null
        }, options);
        panel.classList.add("oo-popup");
        panel.hidden = true;
    }

    get isOpen() {
        return this.#isOpen;
    }

    open() {
        if (this.#isOpen)
            return;
        if (openedPopup && openedPopup !== this)
            openedPopup.close("other");
        openedPopup = this;
        this.#isOpen = true;
        this.#panel.hidden = false;

        document.addEventListener("pointerdown", this.#onPointerDown, true);
        document.addEventListener("keydown", this.#onKeydown, true);
        window.addEventListener("blur", this.#onWindowBlur);

        this.#startPlacement();
    }

    /** @param {string} [reason] - passed to onClose */
    close(reason) {
        if (!this.#isOpen)
            return;
        this.#isOpen = false;
        if (openedPopup === this)
            openedPopup = null;

        document.removeEventListener("pointerdown", this.#onPointerDown, true);
        document.removeEventListener("keydown", this.#onKeydown, true);
        window.removeEventListener("blur", this.#onWindowBlur);

        if (this.#stopAutoUpdate) {
            this.#stopAutoUpdate();
            this.#stopAutoUpdate = null;
        }
        this.#panel.hidden = true;

        if (this.#options.onClose)
            this.#options.onClose(reason || "close");
    }

    #startPlacement() {
        const reference = this.#options.reference || this.#anchor;
        const panel = this.#panel;
        const options = this.#options;
        const placementOptions = { placement: options.placement, offset: options.offset, padding: WINDOW_PADDING };

        this.#stopAutoUpdate = onLayoutChange(reference, panel, () => {
            if (!this.#isOpen)
                return;
            // Measured at the window's corner and at full height: in its old
            // place the panel might be squeezed by the window edge, and
            // limited by the last max-height it would always seem to fit.
            panel.style.left = "0px";
            panel.style.top = "0px";
            panel.style.maxHeight = "";
            panel.style.minWidth = options.matchWidth ? reference.getBoundingClientRect().width + "px" : "";
            const chosen = computePlacement(reference, panel, placementOptions);
            panel.style.maxHeight = Math.max(MIN_HEIGHT, Math.floor(chosen.availableHeight)) + "px";
            // The height may be smaller now, which moves a panel above the reference.
            const result = computePlacement(reference, panel, Object.assign({}, placementOptions, { placement: chosen.placement, flip: false }));
            panel.style.left = result.x + "px";
            panel.style.top = result.y + "px";
            panel.setAttribute("data-placement", result.placement);
        });
    }
}
