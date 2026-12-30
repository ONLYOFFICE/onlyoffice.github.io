import { beforeEach, describe, expect, it } from "vitest";
import { AdditionalWindow } from "./additional-window.js";

describe("a message", () => {
    /** @type {Object<string, Function>} */
    let events;
    /** @type {Array<string>} */
    let calls;
    beforeEach(() => {
        events = {};
        calls = [];
        window.Asc.PluginWindow = /** @type {any} */ (
            class {
                id = "w1";
                show() {}
                close() {
                    calls.push("close");
                }
                command(/** @type {string} */ name) {
                    calls.push(name);
                }
                attachEvent(/** @type {string} */ name, /** @type {Function} */ action) {
                    events[name] = action;
                }
            }
        );
        window.Asc.plugin.executeMethod = /** @type {any} */ (
            (/** @type {string} */ name, /** @type {Array<any>} */ args) => calls.push([name, ...args].join(" "))
        );
    });

    it("has the focus until a key closes it, and the document has it then", async () => {
        const message = new AdditionalWindow("Test").showInfoWindow("Success!", "Done", "success");

        events.onWindowReady();
        expect(calls).toEqual(["onSuccess", "ActivateWindow w1 true"]);

        calls.length = 0;
        events.onCancel();
        expect(calls).toEqual(["FocusEditor", "close"]);
        expect(await message).toBe(false);
    });

    it("leaves the focus where it is when it is a question", () => {
        new AdditionalWindow("Test").show("Question", "Sure?");

        events.onWindowReady();
        expect(calls).toEqual(["onAttachedContent"]);
    });
});

describe("a window not answered yet that another takes the place of", () => {
    it("answers as its close button does", async () => {
        const additionalWindow = new AdditionalWindow("Test");

        const question = additionalWindow.show("Question", "First?");
        const edit = additionalWindow.showEditWindow({ citationID: "c1", citationItems: [] });
        const message = additionalWindow.showInfoWindow("Warning!", "Message");

        expect(await question).toBe(false);
        expect(await edit).toEqual({ saved: false, data: null });

        window.Asc.plugin.button(0);
        expect(await message).toBe(true);
    });

    it("keeps the answer it was given", async () => {
        const additionalWindow = new AdditionalWindow("Test");

        const question = additionalWindow.show("Question", "First?");
        window.Asc.plugin.button(0);
        additionalWindow.show("Question", "Second?");

        expect(await question).toBe(true);
    });
});
