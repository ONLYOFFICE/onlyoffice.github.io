import { beforeEach, describe, expect, it, vi } from "vitest";
import { ShortcutSettings } from "./shortcut-settings.js";

const SHORTCUT = { id: "Alt+Shift+KeyZ", label: "Alt+Shift+Z" };

/** @type {any} */
let onSave;
/** @type {any} */
let onChange;
/** @type {ShortcutSettings} */
let section;
/** @type {HTMLInputElement} */
let field;

beforeEach(() => {
    document.body.innerHTML = '<input id="shortcutField" type="text" /><div id="shortcutMessage"></div>';
    onSave = vi.fn();
    onChange = vi.fn();
    section = new ShortcutSettings("testShortcut", onSave);
    section.subscribe(onChange);
    section.show();
    field = /** @type {HTMLInputElement} */ (document.getElementById("shortcutField"));
});

/** @param {KeyboardEventInit} press */
function press(press) {
    field.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...press }));
}

function message() {
    return document.getElementById("shortcutMessage")?.textContent || "";
}

describe("ShortcutSettings", () => {
    it("has no shortcut until the user sets one", () => {
        expect(section.getSaved()).toBeNull();
        expect(field.value).toBe("");
        expect(section.isChanged()).toBe(false);
        expect(onChange).not.toHaveBeenCalled();
    });

    it("saves the combination pressed in the field", () => {
        press({ code: "KeyZ", key: "Z", altKey: true, shiftKey: true });
        expect(field.value).toBe("Alt+Shift+Z");
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(section.isChanged()).toBe(true);
        expect(section.getSaved()).toBeNull();

        section.save();
        expect(section.getSaved()).toEqual(SHORTCUT);
        expect(onSave).toHaveBeenCalledWith(SHORTCUT);
        expect(section.isChanged()).toBe(false);
    });

    it("shows the saved one again after a change that was not saved", () => {
        press({ code: "KeyZ", key: "Z", altKey: true, shiftKey: true });
        section.save();
        press({ code: "KeyW", key: "w", altKey: true });

        section.show();

        expect(field.value).toBe("Alt+Shift+Z");
        expect(section.isChanged()).toBe(false);
    });

    it.each([
        ["Backspace", () => press({ code: "Backspace", key: "Backspace" })],
        ["the button of the field", () => /** @type {HTMLElement} */ (document.querySelector(".input-field-clear")).click()],
    ])("is removed with %s", (name, clear) => {
        press({ code: "KeyZ", key: "Z", altKey: true, shiftKey: true });
        section.save();
        onChange.mockClear();

        clear();
        expect(field.value).toBe("");
        expect(onChange).toHaveBeenCalledTimes(1);

        section.save();
        expect(section.getSaved()).toBeNull();
        expect(onSave).toHaveBeenLastCalledWith(null);
    });

    it("does not take a key that types text, and says why", () => {
        press({ code: "KeyA", key: "a" });

        expect(field.value).toBe("");
        expect(onChange).not.toHaveBeenCalled();
        expect(message()).toContain("Use Ctrl, Alt or Cmd");
    });

    it("warns of a combination the editor uses, but takes it", () => {
        press({ code: "KeyS", key: "s", ctrlKey: true });

        expect(field.value).toBe("Ctrl+S");
        expect(message()).toContain("The editor may respond");
    });

    it("does not let the shortcut run while it is being chosen", () => {
        const onWindowKeyDown = vi.fn();
        window.addEventListener("keydown", onWindowKeyDown);
        press({ code: "KeyZ", key: "Z", altKey: true, shiftKey: true });
        window.removeEventListener("keydown", onWindowKeyDown);

        expect(onWindowKeyDown).not.toHaveBeenCalled();
    });
});
