import { beforeEach, describe, expect, it, vi } from "vitest";
import { CitationShortcut } from "./citation-shortcut.js";

const SHORTCUT = { id: "Alt+Shift+KeyZ", label: "Alt+Shift+Z" };
const PRESS = { code: "KeyZ", key: "Z", ctrlKey: false, altKey: true, shiftKey: true, metaKey: false };

/** @type {Object<string, Function>} */
let editorEvents;
/** @type {boolean} */
let bInCitation;
/** @type {any} */
let edit;
/** @type {any} */
let insert;
/** @type {CitationShortcut} */
let shortcut;

beforeEach(() => {
    editorEvents = {};
    Object.assign(window.Asc.plugin, {
        attachEditorEvent: (/** @type {string} */ name, /** @type {Function} */ fn) => (editorEvents[name] = fn),
        detachEditorEvent: (/** @type {string} */ name) => delete editorEvents[name],
    });
    bInCitation = false;
    edit = vi.fn(async () => {});
    insert = vi.fn(async () => {});
    shortcut = new CitationShortcut(async () => bInCitation, edit, insert);
    return () => shortcut.set(null);
});

/** Lets the action started by a key press go on. */
function settle() {
    return new Promise((resolve) => setTimeout(resolve));
}

describe("CitationShortcut", () => {
    it("asks the editor for the keys only while a shortcut is set", () => {
        shortcut.set(null);
        expect(editorEvents).toEqual({});

        shortcut.set(SHORTCUT);
        expect(editorEvents).toHaveProperty("onKeyDown");

        shortcut.set(null);
        expect(editorEvents).toEqual({});
    });

    it("edits the citation at the cursor, and inserts one elsewhere", async () => {
        shortcut.set(SHORTCUT);

        editorEvents.onKeyDown(PRESS);
        await settle();
        expect([edit.mock.calls.length, insert.mock.calls.length]).toEqual([0, 1]);

        bInCitation = true;
        editorEvents.onKeyDown(PRESS);
        await settle();
        expect([edit.mock.calls.length, insert.mock.calls.length]).toEqual([1, 1]);
    });

    it("leaves the other keys alone, the former shortcut among them", async () => {
        shortcut.set(SHORTCUT);
        shortcut.set({ id: "Alt+KeyW", label: "Alt+W" });

        editorEvents.onKeyDown(PRESS);
        editorEvents.onKeyDown({ ...PRESS, code: "KeyA", key: "a", altKey: false, shiftKey: false });
        await settle();

        expect(insert).not.toHaveBeenCalled();
    });

    it("runs once for a key held down", async () => {
        /** @type {(value?: any) => void} */
        let finish = () => {};
        insert.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
        shortcut.set(SHORTCUT);

        editorEvents.onKeyDown(PRESS);
        editorEvents.onKeyDown(PRESS);
        await settle();
        expect(insert).toHaveBeenCalledTimes(1);

        finish();
        await settle();
        editorEvents.onKeyDown(PRESS);
        await settle();
        expect(insert).toHaveBeenCalledTimes(2);
    });

    it("works in the panel, which the editor does not hear", async () => {
        shortcut.set(SHORTCUT);
        window.dispatchEvent(new KeyboardEvent("keydown", PRESS));
        await settle();
        expect(insert).toHaveBeenCalledTimes(1);

        shortcut.set(null);
        window.dispatchEvent(new KeyboardEvent("keydown", PRESS));
        await settle();
        expect(insert).toHaveBeenCalledTimes(1);
    });
});
