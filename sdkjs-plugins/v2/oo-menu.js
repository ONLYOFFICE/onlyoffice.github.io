/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * ONLYOFFICE plugin UI, v2: <oo-menu>, a menu of actions behind a button,
 * as the editor's menus (.dropdown-menu, .dropdown-submenu).
 *
 *   <oo-menu>
 *       <button type="button" class="oo-btn oo-btn--icon" aria-label="Actions">…</button>
 *       <menu>
 *           <li><button type="button"><svg …></svg>Rename</button></li>
 *           <li><button type="button">Move to</button>
 *               <menu>
 *                   <li><button type="button">Articles</button></li>
 *               </menu>
 *           </li>
 *           <li role="separator"></li>
 *           <li><button type="button" disabled>Delete</button></li>
 *       </menu>
 *   </oo-menu>
 *
 * The button right before the <menu> opens it. The items are the
 * plugin's own buttons and links: their click is the action, and then the
 * menu closes. An item with a <menu> next to it opens that one as a
 * submenu. Without the module the menu is a list of the same buttons
 * under the button.
 *
 * A split button, as the editor's .btn-text-split-default: the action
 * first, then the button with the caret that opens the menu, under the
 * whole of them.
 *
 *   <oo-menu class="oo-split">
 *       <button type="button" class="oo-btn">Insert citation</button>
 *       <button type="button" class="oo-btn" aria-label="More ways to insert"></button>
 *       <menu>…</menu>
 *   </oo-menu>
 *
 * Properties of <oo-menu>: isOpen, open(), close().
 * Keys on the button: Enter, Space and ↓ open the menu on its first item,
 * ↑ on its last. In the menu: ↑ ↓ Home End move, Enter and Space act,
 * → opens a submenu and ← closes it (mirrored in RTL), letters jump to the
 * next item starting with them, Escape closes a submenu or the menu and
 * Tab closes the menu and moves on.
 */
import { startWithChildren } from "./oo-when-parsed.js";
import { Popup } from "./oo-popup.js";
import { computePlacement, onLayoutChange } from "./oo-placement.js";
import "./oo-theme.js";

/** Space kept between a submenu and the window edge, px. */
const WINDOW_PADDING = 4;

const ITEM = ":scope > li > :is(button, a[href])";

let nextMenuNumber = 1;

/** The items of one menu, without those of its submenus. */
function itemsOf(menu) {
    return Array.from(menu.querySelectorAll(ITEM));
}

function isEnabled(item) {
    return !item.disabled && item.getClientRects().length > 0;
}

/** The submenu an item opens, or null. */
function submenuOf(item) {
    const next = item.nextElementSibling;
    return next && next.localName === "menu" ? next : null;
}

class OOMenuElement extends HTMLElement {
    /** @type {HTMLButtonElement|null} */
    #trigger = null;
    /** @type {HTMLMenuElement|null} */
    #menu = null;
    /** @type {Popup|null} */
    #popup = null;
    /** The open submenus, the outermost first. @type {Array<{item: HTMLElement, menu: HTMLElement, stop: function(): void}>} */
    #submenus = [];

    connectedCallback() {
        if (!this.#popup)
            startWithChildren(this, () => this.#start(), "a <button> and right after it a <menu>");
    }

    disconnectedCallback() {
        this.close();
    }

    get isOpen() {
        return !!this.#popup && this.#popup.isOpen;
    }

    /** Opens the menu without moving the focus into it. */
    open() {
        this.#open(null);
    }

    close() {
        if (this.#popup)
            this.#popup.close("close");
    }

    /** @returns {boolean} false when there is no <menu> after a button yet */
    #start() {
        if (this.#popup)
            return true;
        const menu = this.querySelector(":scope > menu");
        const trigger = menu && menu.previousElementSibling;
        if (!trigger || trigger.localName !== "button")
            return false;
        this.#trigger = trigger;
        this.#menu = menu;
        const baseId = this.id || "oo-menu-" + nextMenuNumber++;
        if (!trigger.id)
            trigger.id = baseId + "-button";
        if (!menu.id)
            menu.id = baseId + "-menu";
        trigger.setAttribute("aria-haspopup", "menu");
        trigger.setAttribute("aria-expanded", "false");
        trigger.setAttribute("aria-controls", menu.id);
        if (!menu.hasAttribute("aria-label") && !menu.hasAttribute("aria-labelledby"))
            menu.setAttribute("aria-labelledby", trigger.id);

        this.#popup = new Popup(trigger, menu, {
            placement: "bottom-start",
            matchWidth: false,
            // A split button's menu opens under the whole of it.
            reference: this.classList.contains("oo-split") ? this : trigger,
            onEscape: () => this.#closeInnermost(),
            onClose: (reason) => this.#onClose(reason)
        });

        trigger.addEventListener("click", (event) => {
            if (this.isOpen)
                this.close();
            else
                // A click without the mouse, as from a screen reader, goes into the menu.
                this.#open(event.detail === 0 ? "first" : null);
        });
        trigger.addEventListener("keydown", (event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                this.#open(event.key === "ArrowDown" ? "first" : "last");
            } else if ((event.key === "Enter" || event.key === " ") && !this.isOpen) {
                // Not the click that follows: it would close the menu again.
                event.preventDefault();
                this.#open("first");
            }
        });
        menu.addEventListener("keydown", (event) => this.#onKeydown(event));
        menu.addEventListener("click", (event) => this.#onClick(event));
        menu.addEventListener("pointermove", (event) => this.#onPointerMove(event));
        this.setAttribute("data-oo-ready", "");
        return true;
    }

    /** Roles and the place of every item, also of those the plugin added since. */
    #prepare(menu) {
        menu.setAttribute("role", "menu");
        for (const li of menu.querySelectorAll(":scope > li")) {
            if (li.getAttribute("role") !== "separator")
                li.setAttribute("role", "none");
        }
        for (const item of itemsOf(menu)) {
            item.setAttribute("role", "menuitem");
            item.tabIndex = -1;
            const submenu = submenuOf(item);
            if (submenu) {
                if (!submenu.id)
                    submenu.id = menu.id + "-" + nextMenuNumber++;
                if (!item.id)
                    item.id = submenu.id + "-item";
                item.setAttribute("aria-haspopup", "menu");
                item.setAttribute("aria-expanded", "false");
                item.setAttribute("aria-controls", submenu.id);
                submenu.setAttribute("aria-labelledby", item.id);
                submenu.hidden = true;
                this.#prepare(submenu);
            } else {
                item.removeAttribute("aria-haspopup");
                item.removeAttribute("aria-expanded");
            }
        }
    }

    /** @param {"first"|"last"|null} focus - the item to put the focus on */
    #open(focus) {
        if (!this.#popup)
            return;
        if (!this.isOpen) {
            this.#prepare(this.#menu);
            this.#popup.open();
            this.#trigger.setAttribute("aria-expanded", "true");
        }
        if (focus)
            this.#focusIn(this.#menu, focus);
    }

    #onClose(reason) {
        this.#closeSubmenusFrom(0);
        this.#trigger.setAttribute("aria-expanded", "false");
        // After Escape the focus goes back to the button; after a click
        // outside or Tab it stays where it went.
        if (reason === "escape" || (reason === "action" && this.#menu.contains(document.activeElement)))
            this.#trigger.focus();
    }

    #focusIn(menu, which) {
        const items = itemsOf(menu).filter(isEnabled);
        const item = which === "last" ? items[items.length - 1] : items[0];
        if (item)
            item.focus();
    }

    /** The menu an item belongs to. */
    #menuOf(item) {
        return item.parentElement.parentElement;
    }

    /** How deep a menu is: 0 for the menu itself, 1 for its submenus, ... */
    #depthOf(menu) {
        return menu === this.#menu ? 0 : this.#submenus.findIndex((open) => open.menu === menu) + 1;
    }

    #openSubmenu(item, focusFirst) {
        const submenu = submenuOf(item);
        if (!submenu || !isEnabled(item))
            return;
        const depth = this.#depthOf(this.#menuOf(item));
        const open = this.#submenus[depth];
        if (!open || open.item !== item) {
            this.#closeSubmenusFrom(depth);
            this.#prepare(submenu);
            submenu.hidden = false;
            item.setAttribute("aria-expanded", "true");
            const stop = onLayoutChange(item, submenu, () => this.#placeSubmenu(item, submenu));
            this.#submenus.push({ item: item, menu: submenu, stop: stop });
        }
        if (focusFirst)
            this.#focusIn(submenu, "first");
    }

    /**
     * Next to its item, its first item level with it, as .dropdown-submenu;
     * below or above the item in a panel too narrow for the two.
     */
    #placeSubmenu(item, submenu) {
        submenu.style.left = "0px";
        submenu.style.top = "0px";
        submenu.style.maxHeight = "";
        const rtl = getComputedStyle(this).direction === "rtl";
        const result = computePlacement(item, submenu, { placement: rtl ? "left-start" : "right-start", offset: -1, padding: WINDOW_PADDING });
        submenu.style.maxHeight = Math.floor(result.availableHeight) + "px";
        const style = getComputedStyle(submenu);
        const height = submenu.getBoundingClientRect().height;
        const viewHeight = document.documentElement.clientHeight;
        const isBeside = /^(left|right)/.test(result.placement);
        const y = isBeside ? result.y - parseFloat(style.paddingTop) - parseFloat(style.borderTopWidth) : result.y;
        submenu.style.left = result.x + "px";
        submenu.style.top = Math.max(WINDOW_PADDING, Math.min(y, viewHeight - WINDOW_PADDING - height)) + "px";
        submenu.setAttribute("data-placement", result.placement);
    }

    /** Closes the submenus from the depth given on: 0 closes them all. */
    #closeSubmenusFrom(depth) {
        while (this.#submenus.length > depth) {
            const open = this.#submenus.pop();
            open.stop();
            open.menu.hidden = true;
            open.item.setAttribute("aria-expanded", "false");
        }
    }

    /** Escape: the innermost submenu closes, back on its item; false keeps the menu open. */
    #closeInnermost() {
        const open = this.#submenus[this.#submenus.length - 1];
        if (!open)
            return true;
        this.#closeSubmenusFrom(this.#submenus.length - 1);
        open.item.focus();
        return false;
    }

    #onClick(event) {
        const item = event.target instanceof Element && event.target.closest(":is(button, a[href])[role='menuitem']");
        if (!item || !this.#menu.contains(item))
            return;
        if (submenuOf(item)) {
            event.preventDefault();
            this.#openSubmenu(item, event.detail === 0);
            return;
        }
        // The plugin's own click handler on the item has run by now.
        this.#popup.close("action");
    }

    #onPointerMove(event) {
        const item = event.target instanceof Element && event.target.closest("[role='menuitem']");
        if (!item || !this.#menu.contains(item))
            return;
        // The item under the mouse is the one the keys go on from, as in the editor.
        if (isEnabled(item) && document.activeElement !== item)
            item.focus({ preventScroll: true });
        const depth = this.#depthOf(this.#menuOf(item));
        if (submenuOf(item))
            this.#openSubmenu(item, false);
        else
            this.#closeSubmenusFrom(depth);
    }

    #onKeydown(event) {
        const item = event.target instanceof Element && event.target.closest("[role='menuitem']");
        if (!item || event.altKey || event.ctrlKey || event.metaKey)
            return;
        const menu = this.#menuOf(item);
        const items = itemsOf(menu).filter(isEnabled);
        const index = items.indexOf(item);
        const rtl = getComputedStyle(this).direction === "rtl";
        const into = rtl ? "ArrowLeft" : "ArrowRight";
        const back = rtl ? "ArrowRight" : "ArrowLeft";
        let target = null;
        switch (event.key) {
            case "ArrowDown":
                target = items[(index + 1) % items.length];
                break;
            case "ArrowUp":
                target = items[(index - 1 + items.length) % items.length];
                break;
            case "Home":
                target = items[0];
                break;
            case "End":
                target = items[items.length - 1];
                break;
            case into:
                if (submenuOf(item)) {
                    event.preventDefault();
                    this.#openSubmenu(item, true);
                }
                return;
            case back:
                if (menu !== this.#menu) {
                    event.preventDefault();
                    this.#closeInnermost();
                }
                return;
            case "Enter":
            case " ":
                if (submenuOf(item)) {
                    event.preventDefault();
                    this.#openSubmenu(item, true);
                } else if (event.key === " " && item.localName === "a") {
                    // Space does not follow a link by itself.
                    event.preventDefault();
                    item.click();
                }
                return;
            default:
                if (event.key.length === 1 && event.key !== " ")
                    target = this.#itemStartingWith(items, index, event.key);
                if (!target)
                    return;
        }
        event.preventDefault();
        if (target) {
            this.#closeSubmenusFrom(this.#depthOf(menu));
            target.focus();
        }
    }

    /** The next item after index whose text starts with the letter, going round. */
    #itemStartingWith(items, index, letter) {
        const lower = letter.toLocaleLowerCase();
        for (let n = 1; n <= items.length; n++) {
            const item = items[(index + n) % items.length];
            if (item.textContent.trim().toLocaleLowerCase().startsWith(lower))
                return item;
        }
        return null;
    }
}

if (!customElements.get("oo-menu"))
    customElements.define("oo-menu", OOMenuElement);

export { OOMenuElement as MenuElement };
