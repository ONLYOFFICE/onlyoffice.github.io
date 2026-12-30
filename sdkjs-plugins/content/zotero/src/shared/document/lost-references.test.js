// The references that their notes cannot select, as after copying them in the
// editors before 10.1.
import { afterEach, describe, expect, it, vi } from "vitest";
import { findLostReferences, selectLostReference } from "./lost-references.js";

/**
 * @typedef {Object} FakeElement
 * @property {"run" | "inlineLvlSdt" | "hyperlink"} type
 * @property {Array<any>} content - of a run, as its JSON lists it
 * @property {string} [id]
 * @property {boolean} [isRaised]
 */

/** @param {string} text @returns {FakeElement} */
const typed = (text) => ({ type: "run", content: [text] });
/** @param {...string} notes @returns {FakeElement} */
const mark = (...notes) => ({
    type: "run",
    content: notes.map((id) => ({ type: "footnoteRef", footnote: id })),
    isRaised: true,
});
/** @param {"inlineLvlSdt" | "hyperlink"} type @param {Array<FakeElement>} content @returns {FakeElement} */
const holder = (type, content) => ({ type: type, content: content, id: type });

/**
 * @param {Object<string, Array<FakeElement>>} paragraphs - of the text, by id
 * @param {Array<string>} lost - the notes that do not select their references
 */
function openDocument(paragraphs, lost) {
    const opened = {
        /** Whether the cursor is in a note, where 9.4 leaves it. */
        isInNote: true,
        /** What is selected. */
        selected: /** @type {any} */ (null),
        /** The runs whose JSON was asked for. */
        asked: /** @type {Array<Array<any>>} */ ([]),
    };
    let place = 0;
    /** @param {Array<FakeElement>} elements @returns {any} */
    const holding = (elements) => ({
        GetElementsCount: () => elements.length,
        GetElement: (/** @type {number} */ index) => wrap(elements[index]),
    });
    /** @param {FakeElement} element */
    const wrap = (element) => {
        if (element.type !== "run") {
            return Object.assign(holding(element.content), {
                GetClassType: () => element.type,
                GetInternalId: () => element.id,
            });
        }
        return {
            GetClassType: () => "run",
            GetText: () => element.content.filter((item) => typeof item === "string").join(""),
            GetTextPr: () => ({ GetVertAlign: () => (element.isRaised ? "superscript" : null), GetStyle: () => null }),
            ToJSON: () => {
                opened.asked.push(element.content);
                return JSON.stringify({ content: element.content });
            },
            MoveCursorToPos: () => (opened.isInNote = false),
            GetRange: (/** @type {number} */ start, /** @type {number} */ end) => ({
                GetStartPos: () => ++place,
                Select: () => (opened.selected = element.content.slice(start, end)),
            }),
        };
    };
    const notes = ["A", "B", "C"];
    /** @type {string} */
    let current;
    vi.stubGlobal("Api", {
        GetDocument: () => ({
            GetFootnotesFirstParagraphs: () => notes.map((id) => ({ Select: () => (current = id) })),
            GetEndNotesFirstParagraphs: () => [],
            GetCurrentFootEndnote: () => ({
                GetInternalId: () => current,
                SelectNoteReference: () => lost.indexOf(current) === -1,
            }),
            GetAllParagraphs: () =>
                Object.keys(paragraphs).map((id) =>
                    Object.assign(holding(paragraphs[id]), { GetInternalId: () => id }),
                ),
        }),
        GetByInternalId: (/** @type {string} */ id) => holding(paragraphs[id]),
    });
    window.Asc.plugin.callCommand = /** @type {any} */ (
        vi.fn((/** @type {Function} */ fn, /** @type {any} */ c, /** @type {any} */ r, /** @type {Function} */ callback) => {
            const result = fn();
            callback(result === undefined ? undefined : JSON.parse(JSON.stringify(result)));
        })
    );
    return opened;
}

afterEach(() => vi.unstubAllGlobals());

const text = {
    first: [typed("One"), mark("A"), typed("two"), holder("hyperlink", [mark("B")])],
    second: [typed("Three"), holder("inlineLvlSdt", [typed("four"), mark("C")])],
};

describe("lost references", () => {
    it("are found in the text, in a link and in a content control too", async () => {
        openDocument(text, ["A", "B", "C"]);

        expect(await findLostReferences()).toEqual({
            A: { paragraph: "first", path: [1], index: 0, position: 1, control: null },
            B: { paragraph: "first", path: [3, 0], index: 0, position: 2, control: null },
            C: { paragraph: "second", path: [1, 1], index: 0, position: 3, control: "inlineLvlSdt" },
        });
    });

    it("do not include those the notes select", async () => {
        openDocument(text, ["B"]);

        expect(Object.keys(await findLostReferences())).toEqual(["B"]);
    });

    it("are not looked for when none is lost", async () => {
        const opened = openDocument(text, []);

        expect(await findLostReferences()).toEqual({});
        expect(opened.asked).toEqual([]);
    });

    it("are not asked for from 10.1 on", async () => {
        openDocument(text, ["A"]);
        window.Asc.scope.editorVersion = 10001000;

        expect(await findLostReferences()).toEqual({});
        expect(window.Asc.plugin.callCommand).not.toHaveBeenCalled();
    });

    it("are selected alone, without the one beside", async () => {
        const opened = openDocument({ first: [typed("One"), holder("inlineLvlSdt", [mark("A", "B")])] }, ["A", "B"]);

        await selectLostReference("B");

        expect(opened.selected).toEqual([{ type: "footnoteRef", footnote: "B" }]);
        expect(opened.isInNote).toBe(false);
    });

    it("are left when they are not in the text", async () => {
        const opened = openDocument({ first: [typed("One")] }, ["A"]);

        await selectLostReference("A");

        expect(opened.selected).toBe(null);
    });
});
