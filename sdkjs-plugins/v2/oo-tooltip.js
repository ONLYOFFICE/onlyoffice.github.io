/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * ONLYOFFICE plugin UI, v2: <oo-tooltip>, a tooltip in the editor's style.
 *
 *   <oo-tooltip>
 *       <button type="button" class="oo-btn" title="Insert the citation as a link">Link</button>
 *   </oo-tooltip>
 *
 *   <oo-tooltip>
 *       <button type="button" class="oo-help" aria-label="Help" title="The key is on the account page."></button>
 *   </oo-tooltip>
 *
 * The element wraps one control and takes its title: without the module
 * the browser shows the title as usual. The tooltip appears when the
 * mouse rests on the control and when the control gets the focus from
 * the keyboard; it goes on Escape, when the mouse leaves and on blur.
 * The control gets aria-describedby pointing at it.
 *
 * A help button (class oo-help) also opens and closes its tooltip on a
 * click, for touch screens and for those who do not know to hover.
 *
 * Attributes of <oo-tooltip>:
 *   placement   side and alignment, as for computePlacement in
 *               oo-placement.js: "bottom-start" by default, or "top", "right-end"...
 * Properties:
 *   text        the tooltip's text; setting it, or the control's title,
 *               changes it
 *   show(), hide()
 */
import { computePlacement, onLayoutChange } from "./oo-placement.js";
import { startWithChildren } from "./oo-when-parsed.js";
import "./oo-theme.js";

/** How long the mouse rests on a control before its tooltip appears, ms. */
const SHOW_DELAY = 500;
const WINDOW_PADDING = 4;

let nextTooltipNumber = 1;
/** @type {OOTooltipElement|null} */
let shownTooltip = null;

class OOTooltipElement extends HTMLElement {
    /** @type {HTMLElement|null} */
    #target = null;
    /** @type {HTMLElement|null} */
    #tip = null;
    #text = "";
    #isShown = false;
    /** Opened by a click on a help button: stays until a click elsewhere. */
    #isPinned = false;
    #showTimer = 0;
    /** @type {function(): void|null} */
    #stopAutoUpdate = null;
    #titleObserver = null;

    #onPointerEnter = (event) => {
        if (event.pointerType !== "mouse" || this.#isShown)
            return;
        clearTimeout(this.#showTimer);
        this.#showTimer = setTimeout(() => this.show(), SHOW_DELAY);
    };

    #onPointerLeave = () => {
        clearTimeout(this.#showTimer);
        if (!this.#isPinned)
            this.hide();
    };

    #onFocus = () => {
        if (this.#target.matches(":focus-visible"))
            this.show();
    };

    #onBlur = () => {
        this.hide();
    };

    #onPointerDown = () => {
        clearTimeout(this.#showTimer);
        if (!this.#isHelpButton())
            this.hide();
    };

    #onClick = () => {
        if (!this.#isHelpButton())
            return;
        if (this.#isPinned) {
            this.hide();
        } else {
            this.show();
            this.#isPinned = true;
            this.#target.classList.add("oo-help--active");
        }
    };

    #onDocumentKeydown = (event) => {
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            this.hide();
        }
    };

    #onDocumentPointerDown = (event) => {
        if (!(event.target instanceof Node) || !this.#target.contains(event.target))
            this.hide();
    };

    connectedCallback() {
        if (!this.#target)
            startWithChildren(this, () => this.#start(), "the control the tooltip is for");
    }

    disconnectedCallback() {
        this.hide();
    }

    get text() {
        return this.#text;
    }

    set text(value) {
        this.#text = String(value == null ? "" : value);
        if (this.#tip)
            this.#tip.textContent = this.#text;
        if (!this.#text)
            this.hide();
    }

    show() {
        if (this.#isShown || !this.#tip || !this.#text || !this.isConnected)
            return;
        if (shownTooltip && shownTooltip !== this)
            shownTooltip.hide();
        shownTooltip = this;
        this.#isShown = true;
        this.#tip.hidden = false;
        document.addEventListener("keydown", this.#onDocumentKeydown, true);
        document.addEventListener("pointerdown", this.#onDocumentPointerDown, true);
        this.#startPlacement();
    }

    hide() {
        clearTimeout(this.#showTimer);
        if (!this.#isShown)
            return;
        this.#isShown = false;
        this.#isPinned = false;
        if (shownTooltip === this)
            shownTooltip = null;
        document.removeEventListener("keydown", this.#onDocumentKeydown, true);
        document.removeEventListener("pointerdown", this.#onDocumentPointerDown, true);
        if (this.#stopAutoUpdate) {
            this.#stopAutoUpdate();
            this.#stopAutoUpdate = null;
        }
        this.#tip.hidden = true;
        this.#target.classList.remove("oo-help--active");
    }

    /** @returns {boolean} false when there is no control yet */
    #start() {
        if (this.#target)
            return true;
        const target = this.firstElementChild;
        if (!(target instanceof HTMLElement) || target.classList.contains("oo-tooltip"))
            return false;
        this.#target = target;

        const tip = this.#tip = document.createElement("div");
        tip.className = "oo-tooltip";
        tip.id = "oo-tooltip-" + nextTooltipNumber++;
        tip.setAttribute("role", "tooltip");
        tip.hidden = true;
        this.appendChild(tip);

        this.#takeTitle();
        this.#titleObserver = new MutationObserver(() => this.#takeTitle());
        this.#titleObserver.observe(target, { attributes: true, attributeFilter: ["title"] });

        const describedBy = (target.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
        describedBy.push(tip.id);
        target.setAttribute("aria-describedby", describedBy.join(" "));

        target.addEventListener("pointerenter", this.#onPointerEnter);
        target.addEventListener("pointerleave", this.#onPointerLeave);
        target.addEventListener("pointerdown", this.#onPointerDown);
        target.addEventListener("focus", this.#onFocus);
        target.addEventListener("blur", this.#onBlur);
        target.addEventListener("click", this.#onClick);
        this.setAttribute("data-oo-ready", "");
        return true;
    }

    /** Moves the control's title into the tooltip, so the browser does not show it too. */
    #takeTitle() {
        const target = this.#target;
        if (!target.hasAttribute("title"))
            return;
        const title = target.getAttribute("title");
        target.removeAttribute("title");
        this.text = title;
    }

    #isHelpButton() {
        return this.#target.classList.contains("oo-help");
    }

    #startPlacement() {
        const target = this.#target;
        const tip = this.#tip;
        const placementOptions = {
            placement: this.getAttribute("placement") || "bottom-start",
            offset: WINDOW_PADDING,
            padding: WINDOW_PADDING
        };
        this.#stopAutoUpdate = onLayoutChange(target, tip, () => {
            if (!this.#isShown)
                return;
            // Measured at the window's corner: near the edge the text would wrap more.
            tip.style.left = "0px";
            tip.style.top = "0px";
            const result = computePlacement(target, tip, placementOptions);
            tip.style.left = result.x + "px";
            tip.style.top = result.y + "px";
            tip.setAttribute("data-placement", result.placement);
        });
    }
}

if (!customElements.get("oo-tooltip"))
    customElements.define("oo-tooltip", OOTooltipElement);

export { OOTooltipElement as TooltipElement };
