import { describe, expect, it } from "vitest";
import { isLikelyUsedByEditor, readKeyboardShortcut } from "./keyboard-shortcut.js";

/** @param {Object<string, any>} press */
function read(press) {
    return readKeyboardShortcut(
        Object.assign({ ctrlKey: false, altKey: false, shiftKey: false, metaKey: false }, /** @type {any} */ (press)),
    );
}

describe("readKeyboardShortcut", () => {
    it("names the modifiers and the key", () => {
        expect(read({ code: "KeyZ", key: "Z", altKey: true, shiftKey: true })).toEqual({
            id: "Alt+Shift+KeyZ",
            label: "Alt+Shift+Z",
        });
        expect(read({ code: "Digit5", key: "5", ctrlKey: true, altKey: true })?.label).toBe("Ctrl+Alt+5");
    });

    it("is the same shortcut in another keyboard layout", () => {
        const russian = read({ code: "KeyZ", key: "Я", altKey: true, shiftKey: true });

        expect(russian).toEqual({ id: "Alt+Shift+KeyZ", label: "Alt+Shift+Z" });
    });

    it("shows the letter of a key that is elsewhere in the layout", () => {
        expect(read({ code: "KeyY", key: "z", altKey: true })).toEqual({ id: "Alt+KeyY", label: "Alt+Z" });
    });

    it.each([
        ["a letter being typed", { code: "KeyA", key: "a" }],
        ["a capital letter", { code: "KeyA", key: "A", shiftKey: true }],
        ["a modifier alone", { code: "AltLeft", key: "Alt", altKey: true }],
        ["a key without a place", { code: "", key: "Process", ctrlKey: true }],
    ])("is none for %s", (name, press) => {
        expect(read(press)).toBeNull();
    });
});

describe("isLikelyUsedByEditor", () => {
    it.each([
        ["Ctrl+KeyS", true],
        ["Meta+KeyS", true],
        ["Ctrl+Alt+KeyC", true],
        ["Alt+KeyF", true],
        ["Alt+Shift+KeyZ", false],
        ["Ctrl+Alt+KeyW", false],
    ])("%s: %s", (id, expected) => {
        expect(isLikelyUsedByEditor({ id: id, label: id })).toBe(expected);
    });
});
