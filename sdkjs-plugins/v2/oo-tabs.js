/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * ONLYOFFICE plugin UI, v2: <oo-tabs>, tabs in the editor's style.
 *
 *   <oo-tabs aria-label="Settings">
 *       <h3 class="oo-tabs__tab">General</h3>
 *       <div class="oo-tabs__panel">…</div>
 *       <h3 class="oo-tabs__tab" data-disabled>Advanced</h3>
 *       <div class="oo-tabs__panel">…</div>
 *   </oo-tabs>
 *
 * Each .oo-tabs__tab names the .oo-tabs__panel after it. Without the
 * module every panel is shown under its heading. With it the headings
 * become a row of tabs (roles tablist, tab, tabpanel) and one panel is
 * shown at a time.
 *
 * Attributes: data-selected on a heading chooses its tab at start,
 * data-disabled turns a tab off.
 * Properties of <oo-tabs>: selectedIndex (get and set), and it sends
 * "change" (bubbles) when the user chooses another tab.
 * Keys on a tab: ← → go to the next tab and show it (mirrored in RTL),
 * Home and End go to the first and the last.
 */
import { startWithChildren } from "./oo-when-parsed.js";
import "./oo-theme.js";

let nextTabsNumber = 1;

class OOTabsElement extends HTMLElement {
    /** @type {Array<HTMLButtonElement>} */
    #buttons = [];
    /** @type {Array<HTMLElement>} */
    #panels = [];
    #selectedIndex = -1;

    connectedCallback() {
        if (!this.#buttons.length)
            startWithChildren(this, () => this.#start(), "headings with class=\"oo-tabs__tab\", each before its class=\"oo-tabs__panel\",");
    }

    get selectedIndex() {
        return this.#selectedIndex;
    }

    set selectedIndex(index) {
        this.#select(Number(index), false);
    }

    /** @returns {boolean} false when there are no headings yet */
    #start() {
        if (this.#buttons.length)
            return true;
        const headings = Array.from(this.querySelectorAll(":scope > .oo-tabs__tab"));
        if (!headings.length)
            return false;
        const baseId = this.id || "oo-tabs-" + nextTabsNumber++;

        const list = document.createElement("div");
        list.className = "oo-tabs__list";
        list.setAttribute("role", "tablist");
        this.#copyAttribute(list, "aria-label");
        this.#copyAttribute(list, "aria-labelledby");

        let selected = 0;
        headings.forEach((heading, i) => {
            let panel = heading.nextElementSibling;
            if (!panel || !panel.classList.contains("oo-tabs__panel")) {
                panel = document.createElement("div");
                panel.className = "oo-tabs__panel";
                heading.after(panel);
            }
            const button = document.createElement("button");
            button.type = "button";
            button.className = "oo-tabs__button";
            button.id = baseId + "-tab-" + i;
            button.setAttribute("role", "tab");
            button.textContent = heading.textContent.replace(/\s+/g, " ").trim();
            button.setAttribute("data-text", button.textContent);
            button.setAttribute("aria-controls", panel.id || (panel.id = baseId + "-panel-" + i));
            button.disabled = heading.hasAttribute("data-disabled");
            button.addEventListener("click", () => this.#select(i, true));
            button.addEventListener("keydown", (event) => this.#onKeydown(event, i));
            list.appendChild(button);

            panel.setAttribute("role", "tabpanel");
            panel.setAttribute("aria-labelledby", button.id);
            panel.tabIndex = 0;
            heading.setAttribute("aria-hidden", "true");

            if (heading.hasAttribute("data-selected"))
                selected = i;
            this.#buttons.push(button);
            this.#panels.push(panel);
        });

        this.prepend(list);
        this.setAttribute("data-oo-ready", "");
        if (this.#buttons[selected].disabled)
            selected = this.#nextEnabled(selected, 1);
        this.#select(selected, false);
        return true;
    }

    #copyAttribute(target, name) {
        const value = this.getAttribute(name);
        if (value !== null)
            target.setAttribute(name, value);
    }

    #select(index, byUser) {
        const button = this.#buttons[index];
        if (!button || button.disabled || index === this.#selectedIndex)
            return;
        this.#selectedIndex = index;
        this.#buttons.forEach((b, i) => {
            const isSelected = i === index;
            b.setAttribute("aria-selected", isSelected ? "true" : "false");
            b.tabIndex = isSelected ? 0 : -1;
            this.#panels[i].hidden = !isSelected;
        });
        if (byUser)
            this.dispatchEvent(new Event("change", { bubbles: true }));
    }

    /** The next tab that is not off, from index in the direction of step, going round. */
    #nextEnabled(index, step) {
        const count = this.#buttons.length;
        for (let n = 1; n <= count; n++) {
            const i = ((index + step * n) % count + count) % count;
            if (!this.#buttons[i].disabled)
                return i;
        }
        return index;
    }

    #onKeydown(event, index) {
        const rtl = getComputedStyle(this).direction === "rtl";
        let target = -1;
        switch (event.key) {
            case "ArrowRight":
                target = this.#nextEnabled(index, rtl ? -1 : 1);
                break;
            case "ArrowLeft":
                target = this.#nextEnabled(index, rtl ? 1 : -1);
                break;
            case "Home":
                target = this.#nextEnabled(-1, 1);
                break;
            case "End":
                target = this.#nextEnabled(this.#buttons.length, -1);
                break;
            default:
                return;
        }
        event.preventDefault();
        this.#select(target, true);
        this.#buttons[target].focus();
    }
}

if (!customElements.get("oo-tabs"))
    customElements.define("oo-tabs", OOTabsElement);

export { OOTabsElement as TabsElement };
