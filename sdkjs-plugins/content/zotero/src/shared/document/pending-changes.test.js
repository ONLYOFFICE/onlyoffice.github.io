// The changes of the plugin while the editor waits for the server, as it does
// after each change made with co-authors.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { changeDocument, repeatCancelledCommands } from "./pending-changes.js";

/**
 * An editor whose server has not answered yet.
 * @param {any} cancelled - what the editor answers a cancelled command with
 */
function installEditor(cancelled) {
    const editor = {
        isWaiting: true,
        /** What was done to the document. */
        done: /** @type {Array<any>} */ ([]),
        /** How many commands came, the cancelled ones too. */
        commands: 0,
    };
    vi.stubGlobal("Api", {
        CreateRun: () => {},
        Change: (/** @type {any} */ what) => {
            if (!editor.isWaiting) editor.done.push(what);
        },
    });
    const { plugin } = window.Asc;
    // As the editor does: the code runs with a scope of its own, and is
    // answered with JSON.
    plugin.callCommand = /** @type {any} */ ((/** @type {any} */ command, /** @type {any} */ _c, /** @type {any} */ _r, /** @type {Function} */ callback) => {
        editor.commands++;
        const code = "var Asc = {scope: " + JSON.stringify(window.Asc.scope) + "}; return (" + command + ")();";
        const answer = new Function(code)();
        callback(editor.isWaiting ? cancelled : answer === undefined ? undefined : JSON.parse(JSON.stringify(answer)));
    });
    plugin.executeMethod = /** @type {any} */ ((/** @type {string} */ name, /** @type {Array<any>} */ args, /** @type {Function} */ callback) => {
        if (!editor.isWaiting) editor.done.push([name, ...(args || [])]);
        callback(editor.isWaiting ? null : "answer");
    });
    repeatCancelledCommands();
    return editor;
}

/**
 * @param {Function} command
 * @returns {Promise<any>}
 */
const run = (command) =>
    new Promise((resolve) => window.Asc.plugin.callCommand(/** @type {any} */ (command), false, false, resolve));

describe.each([
    ["undefined, as before 10.0", undefined],
    ["a message, as in 10.0", { onlyoffice_id_error_message: "The editor rolled back the changes." }],
])("while the server is silent, with %s for an answer", (_name, cancelled) => {
    beforeEach(() => {
        vi.useFakeTimers();
        window.Asc.scope = {};
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it("a command is repeated, with the scope it was sent with", async () => {
        const editor = installEditor(cancelled);
        window.Asc.scope.text = "first";
        const answer = run(() => {
            /** @type {any} */ (Api).Change(Asc.scope.text);
            return Asc.scope.text;
        });
        window.Asc.scope.text = "second";

        await vi.advanceTimersByTimeAsync(200);
        expect(editor.done).toEqual([]);
        editor.isWaiting = false;
        await vi.advanceTimersByTimeAsync(100);

        expect(await answer).toBe("first");
        expect(editor.done).toEqual(["first"]);
    });

    it("a method waits, and is called once", async () => {
        const editor = installEditor(cancelled);
        const answer = changeDocument("AddAddinField", ["field"]);

        await vi.advanceTimersByTimeAsync(200);
        editor.isWaiting = false;
        await vi.advanceTimersByTimeAsync(100);

        expect(await answer).toBe("answer");
        expect(editor.done).toEqual([["AddAddinField", "field"]]);
    });

    it("a command is given up when the server never answers", async () => {
        installEditor(cancelled);
        const answer = run(() => "never");

        await vi.advanceTimersByTimeAsync(20000);

        expect(await answer).toBeUndefined();
    });
});

describe("with nothing to wait for", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("a command runs once, whatever it returns", async () => {
        window.Asc.scope = {};
        const editor = installEditor(undefined);
        editor.isWaiting = false;

        expect(await run(() => {})).toBeUndefined();
        expect(await run(() => null)).toBeNull();
        expect(await run(() => [1, 2])).toEqual([1, 2]);
        expect(editor.commands).toBe(3);
    });

    it("a command that fails is not repeated, and its error is told", async () => {
        window.Asc.scope = {};
        const editor = installEditor(undefined);
        editor.isWaiting = false;
        const log = vi.spyOn(console, "error").mockImplementation(() => {});

        expect(await run(() => { throw new Error("no such method"); })).toBeUndefined();

        expect(editor.commands).toBe(1);
        expect(log.mock.calls.join()).toContain("no such method");
        log.mockRestore();
    });

    it("the editor from 10.1 on is left to wait by itself", async () => {
        window.Asc.scope = { editorVersion: 10001000 };
        const editor = installEditor(undefined);
        editor.isWaiting = false;

        await changeDocument("RemoveSelectedContent");

        expect(editor.commands).toBe(0);
        expect(editor.done).toEqual([["RemoveSelectedContent"]]);
    });
});
