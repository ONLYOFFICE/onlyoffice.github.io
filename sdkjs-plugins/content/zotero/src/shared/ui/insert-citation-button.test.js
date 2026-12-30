import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InsertCitationButton } from "./insert-citation-button.js";

/** @type {HTMLButtonElement} */
let element;
/** @type {InsertCitationButton} */
let button;
let isInCitation = false;
const isCitationAtCursor = vi.fn(async () => isInCitation);
/** @type {Object<string, () => void>} */
let editorEvents;

const rest = () => vi.advanceTimersByTimeAsync(1000);

/** @param {boolean} inCitation */
const putCursor = (inCitation) => {
    isInCitation = inCitation;
    editorEvents.onTargetPositionChanged();
    return rest();
};

beforeEach(() => {
    vi.useFakeTimers();
    isInCitation = false;
    isCitationAtCursor.mockClear();
    editorEvents = {};
    /** @type {any} */ (window).Asc = {
        plugin: {
            tr: (/** @type {string} */ text) => text,
            attachEditorEvent: (/** @type {string} */ name, /** @type {() => void} */ fn) => (editorEvents[name] = fn),
        },
    };
    document.body.innerHTML = "<div><button id='button' class='i18n'>Insert/Edit Citation</button></div>";
    element = /** @type {HTMLButtonElement} */ (document.getElementById("button"));
    button = new InsertCitationButton("button", isCitationAtCursor);
});

afterEach(() => {
    vi.useRealTimers();
});

describe("The button that inserts or edits a citation", () => {
    it("works while sources are selected and tells how many", async () => {
        await rest();
        expect(element.disabled).toBe(true);
        button.setSelectedCount(1);
        expect(element.disabled).toBe(false);
        expect(element.textContent).toBe("Insert/Edit Citation");
        button.setSelectedCount(3);
        expect(element.textContent).toBe("Insert 3 Citations");
        button.setSelectedCount(0);
        expect(element.disabled).toBe(true);
        expect(element.textContent).toBe("Insert/Edit Citation");
    });

    it("works with none selected while the cursor is in a citation", async () => {
        await putCursor(true);
        expect(element.disabled).toBe(false);
        await putCursor(false);
        expect(element.disabled).toBe(true);
    });

    it("knows the citation the cursor was in at the start", async () => {
        isInCitation = true;
        await rest();
        expect(element.disabled).toBe(false);
    });

    it("notices a selection, which hides the cursor", async () => {
        await rest();
        isInCitation = true;
        editorEvents.onClick();
        await rest();
        expect(element.disabled).toBe(false);

        isInCitation = false;
        document.documentElement.dispatchEvent(new MouseEvent("mouseenter"));
        await rest();
        expect(element.disabled).toBe(true);
    });

    it("asks the document once the cursor rests, not at every move", async () => {
        await rest();
        isCitationAtCursor.mockClear();
        for (let i = 0; i < 20; i++) {
            editorEvents.onTargetPositionChanged();
            await vi.advanceTimersByTimeAsync(50);
        }
        expect(isCitationAtCursor).not.toHaveBeenCalled();
        await rest();
        expect(isCitationAtCursor).toHaveBeenCalledTimes(1);
    });

    it("stays off while locked and looks at the cursor again after it", async () => {
        await putCursor(true);
        button.lock();
        button.setSelectedCount(2);
        isCitationAtCursor.mockClear();
        await putCursor(false);
        expect(element.disabled).toBe(true);
        expect(isCitationAtCursor).not.toHaveBeenCalled();

        button.setSelectedCount(0);
        button.unlock();
        await rest();
        expect(element.disabled).toBe(true);
    });

    it("stays off when the document cannot be asked", async () => {
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        isCitationAtCursor.mockRejectedValueOnce(new Error("no answer"));
        await putCursor(true);
        expect(element.disabled).toBe(true);
        error.mockRestore();
    });
});
