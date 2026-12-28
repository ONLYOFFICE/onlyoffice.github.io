/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * ONLYOFFICE plugin UI, v2: <oo-number>, a number field with the step
 * buttons of the editor's spinner.
 *
 *   <oo-number>
 *       <input class="oo-input" type="number" id="size" min="1" max="100" value="12">
 *   </oo-number>
 *
 * The element wraps one <input type="number"> and puts two buttons into
 * its end, drawn as in the editor (.spinner-up, .spinner-down). Without
 * the module the browser's own arrows stay.
 *
 * A button steps the value by the input's step, within its min and max,
 * as ↑ and ↓ in the field do. Held down, it repeats, faster and faster,
 * as in the editor. Each step sends "input" from the input, and letting
 * the button go sends "change" if the value changed.
 *
 * The buttons are out of the Tab order and hidden from screen readers:
 * for them the field is a spin button already, with ↑ and ↓. A disabled
 * or read-only input turns them off.
 *
 * Property: nativeInput, the <input> inside.
 */
import { startWithChildren } from "./oo-when-parsed.js";
import "./oo-theme.js";

/**
 * The pause after the step number given (1 for the first) while a button
 * is held, ms: the editor's spinner at its "medium" speed (MetricSpinner).
 */
function repeatDelay(stepNumber) {
    if (stepNumber < 2)
        return 300;
    if (stepNumber < 3)
        return 200;
    if (stepNumber < 8)
        return 120;
    return 50;
}

class OONumberElement extends HTMLElement {
    /** @type {HTMLInputElement|null} */
    #input = null;
    #repeatTimer = 0;
    #stepNumber = 0;
    /** The value when a button was pressed, or null while none is. */
    #valueAtPress = null;

    #onWindowBlur = () => {
        this.#release();
    };

    connectedCallback() {
        if (!this.#input)
            startWithChildren(this, () => this.#start(), "an <input type=\"number\">");
    }

    disconnectedCallback() {
        this.#release();
    }

    get nativeInput() {
        return this.#input;
    }

    /** @returns {boolean} false when there is no <input> yet */
    #start() {
        if (this.#input)
            return true;
        const input = this.querySelector(":scope > input[type=number]");
        if (!input)
            return false;
        this.#input = input;

        const buttons = document.createElement("span");
        buttons.className = "oo-number__buttons";
        buttons.setAttribute("aria-hidden", "true");
        buttons.append(this.#createButton(1), this.#createButton(-1));
        input.after(buttons);
        this.setAttribute("data-oo-ready", "");
        return true;
    }

    /** @param {number} direction - 1 for the button up, -1 for the one down */
    #createButton(direction) {
        const button = document.createElement("button");
        button.type = "button";
        button.tabIndex = -1;
        button.className = "oo-number__button " + (direction > 0 ? "oo-number__button--up" : "oo-number__button--down");
        button.addEventListener("pointerdown", (event) => {
            if (event.button === 0)
                this.#press(direction);
        });
        // The focus goes to the field, not to the button: ↑ and ↓ go on from there.
        button.addEventListener("mousedown", (event) => event.preventDefault());
        button.addEventListener("pointerup", () => this.#release());
        button.addEventListener("pointerleave", () => this.#release());
        button.addEventListener("pointercancel", () => this.#release());
        return button;
    }

    #isLocked() {
        const input = this.#input;
        return input.matches(":disabled") || input.readOnly;
    }

    #press(direction) {
        this.#release();
        if (this.#isLocked())
            return;
        const input = this.#input;
        if (document.activeElement !== input)
            input.focus({ preventScroll: true });
        this.#valueAtPress = input.value;
        this.#stepNumber = 0;
        window.addEventListener("blur", this.#onWindowBlur);
        this.#repeat(direction);
    }

    #repeat(direction) {
        this.#step(direction);
        this.#stepNumber++;
        this.#repeatTimer = setTimeout(() => this.#repeat(direction), repeatDelay(this.#stepNumber));
    }

    #release() {
        clearTimeout(this.#repeatTimer);
        this.#repeatTimer = 0;
        window.removeEventListener("blur", this.#onWindowBlur);
        if (this.#valueAtPress === null)
            return;
        const changed = this.#input.value !== this.#valueAtPress;
        this.#valueAtPress = null;
        if (changed)
            this.#input.dispatchEvent(new Event("change", { bubbles: true }));
    }

    /** One step, as ↑ or ↓ in the field would make it. */
    #step(direction) {
        const input = this.#input;
        const before = input.value;
        try {
            if (direction > 0)
                input.stepUp();
            else
                input.stepDown();
        } catch (err) {
            // step="any" has no step to make: go by 1.
            const min = parseFloat(input.min);
            const max = parseFloat(input.max);
            let value = (parseFloat(input.value) || 0) + direction;
            if (!isNaN(max))
                value = Math.min(value, max);
            if (!isNaN(min))
                value = Math.max(value, min);
            input.value = String(value);
        }
        if (input.value !== before)
            input.dispatchEvent(new Event("input", { bubbles: true }));
    }
}

if (!customElements.get("oo-number"))
    customElements.define("oo-number", OONumberElement);

export { OONumberElement as NumberElement };
