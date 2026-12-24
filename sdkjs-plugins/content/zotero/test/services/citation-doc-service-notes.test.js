// Citations moved between the text, footnotes and endnotes. Two of these
// were regressions of 1.2.x: a citation in the text was doubled by Refresh
// in a notes style, and switching to an in-text style deleted whole notes
// with the user's text in them.
import { afterEach, describe, expect, it, vi } from "vitest";
import { CitationDocService } from "../../src/app/services/citation-doc-service.js";
import { installEditor, opsOf } from "../helpers/editor.js";

/** @param {string} id */
const field = (id) => ({
    FieldId: id,
    Content: "Citation " + id,
    Value: "ZOTERO_ITEM CSL_CITATION {\"citationID\":\"c" + id + "\"}",
});

const service = () => new CitationDocService("ZOTERO_ITEM", "CSL_CITATION", "ZOTERO_BIBL", "CSL_BIBLIOGRAPHY");

describe("refreshing in a footnote style", () => {
    it("moves a citation in the text into a note of its own, taking it out first", async () => {
        const fields = [field("1"), field("2")];
        const editor = installEditor({ fields: fields, notes: { "1": null, "2": "footnotes" } });

        await service().convertNotesStyle(fields.map((f) => Object.assign({}, f)), "footnotes");

        // Taken out before the note is made: a note added over the
        // selection would follow it, and the citation would stay as well.
        expect(opsOf(editor.ops, "1")).toEqual(["removeSuperscript", "removeSelected", "addNote footnotes", "addField"]);
    });

    it("updates a citation already in a footnote where it is", async () => {
        const fields = [field("1"), field("2")];
        const editor = installEditor({ fields: fields, notes: { "1": null, "2": "footnotes" } });

        await service().convertNotesStyle(fields.map((f) => Object.assign({}, f)), "footnotes");

        expect(opsOf(editor.ops, "2")).not.toContain("removeSelected");
        expect(editor.ops).toContain("update [2]");
    });
});

describe("switching footnotes to endnotes", () => {
    it("remakes a note that holds only its citation", async () => {
        const fields = [field("1")];
        const editor = installEditor({ fields: fields, notes: { "1": "footnotes" }, alone: { "1": true } });

        await service().convertNotesStyle(fields.map((f) => Object.assign({}, f)), "endnotes");

        expect(opsOf(editor.ops, "1")).toEqual([
            "alone=true", "selectReference", "removeSuperscript", "removeSelected", "addNote endnotes", "addField",
        ]);
    });

    it("leaves a note that holds the user's text too", async () => {
        const fields = [field("1")];
        const editor = installEditor({ fields: fields, notes: { "1": "footnotes" }, alone: { "1": false } });

        await service().convertNotesStyle(fields.map((f) => Object.assign({}, f)), "endnotes");

        expect(opsOf(editor.ops, "1")).not.toContain("removeSelected");
        expect(editor.ops).toContain("update [1]");
    });
});

describe("switching to an in-text style", () => {
    it("brings a citation alone in its note into the text", async () => {
        const fields = [field("1")];
        const editor = installEditor({ fields: fields, notes: { "1": "footnotes" }, alone: { "1": true } });

        await service().convertNotesToText(fields.map((f) => Object.assign({}, f)));

        expect(opsOf(editor.ops, "1")).toEqual(["alone=true", "selectReference", "removeSuperscript", "removeSelected", "addField"]);
    });

    it("keeps a note with the user's text, updating the citation in it", async () => {
        const fields = [field("1"), field("2")];
        const editor = installEditor({
            fields: fields,
            notes: { "1": null, "2": "footnotes" },
            alone: { "2": false },
        });

        await service().convertNotesToText(fields.map((f) => Object.assign({}, f)));

        expect(opsOf(editor.ops, "2")).not.toContain("removeSelected");
        expect(editor.ops).toContain("update [2]");
        expect(opsOf(editor.ops, "1")).toEqual(["removeSuperscript", "removeSelected", "addField"]);
    });
});

describe("the numbers of the notes", () => {
    // The body is a line of text: its run begins at 100, its paragraph at 90.
    const RUN = 100;
    const PARAGRAPH = 90;

    /**
     * @param {Object} content
     * @param {Array<{text: string, at: number}>} [content.footnotes] - as the
     *  editor lists them, in the order they were made; where the reference is
     * @param {Array<{text: string, at: number}>} [content.endnotes]
     * @param {[number, number]} cursor - the ends of the selection, the same
     *  for none
     */
    function openDocument({ footnotes = [], endnotes = [] }, cursor) {
        const opened = { selection: cursor, moves: 0 };
        /** @type {number | null} the reference of the note the cursor is in */
        let reference = null;
        /** @param {number} start @param {number} end */
        const select = (start, end) => {
            opened.selection = [start, end];
            opened.moves++;
        };
        /** @param {number} start @param {number} end */
        const range = (start, end) => ({
            GetStartPos: () => start,
            GetEndPos: () => end,
            Select: () => select(start, end),
        });
        /** @param {{text: string, at: number}} note */
        const firstParagraph = ({ text, at }) => ({
            GetText: () => text,
            GetNext: () => null,
            Select: () => {
                reference = at;
                opened.moves++;
            },
        });
        const doc = {
            GetFootnotesFirstParagraphs: () => footnotes.map(firstParagraph),
            GetEndNotesFirstParagraphs: () => endnotes.map(firstParagraph),
            GetCurrentFootEndnote: () => ({
                SelectNoteReference: () => {
                    select(Number(reference), Number(reference) + 1);
                    return true;
                },
            }),
            // Of a cursor alone, the editor does not tell where it is.
            GetRangeBySelect: () => {
                const [start, end] = opened.selection;
                return start === end ? range(0, 0) : range(start, end);
            },
            GetCurrentRun: () => ({
                GetRange: () => range(RUN, RUN),
                MoveCursorToPos: (/** @type {number} */ position) => select(RUN + position, RUN + position),
            }),
            GetCurrentParagraph: () => ({ GetRange: () => range(PARAGRAPH, PARAGRAPH) }),
            MoveCursorLeft: (/** @type {number} */ count) => select(opened.selection[0] - count, opened.selection[1]),
        };
        vi.stubGlobal("Api", { GetDocument: () => doc });
        window.Asc.plugin.callCommand = (fn, isClose, isCalc, callback) => callback && callback(fn());
        return opened;
    }

    afterEach(() => vi.unstubAllGlobals());

    const citations = [field("A"), field("B")];

    it("follow the text and not the order the notes were made in", async () => {
        // Such as by citing in the text before a citation already there.
        openDocument(
            {
                footnotes: [
                    { text: " Citation B", at: 40 },
                    { text: " The user's own note", at: 20 },
                    { text: " Citation A", at: 10 },
                ],
            },
            [105, 105],
        );

        expect(await service().getNoteNumbers(citations)).toEqual([1, 3]);
    });

    it("are right for the endnotes footnotes were turned into, from the last one on", async () => {
        openDocument(
            { endnotes: [{ text: " Citation B", at: 40 }, { text: " Citation A", at: 10 }] },
            [105, 105],
        );

        expect(await service().getNoteNumbers(citations)).toEqual([1, 2]);
    });

    const twoNotes = { footnotes: [{ text: " Citation B", at: 40 }, { text: " Citation A", at: 10 }] };

    it.each([
        ["the cursor within a run", [105, 105]],
        ["the cursor at the start of a run", [RUN, RUN]],
        ["a selection", [103, 107]],
    ])("are read with %s put back", async (_name, cursor) => {
        const opened = openDocument(twoNotes, /** @type {[number, number]} */ (cursor));

        await service().getNoteNumbers(citations);

        expect(opened.selection).toEqual(cursor);
    });

    it("are read with the cursor put back at the start of a paragraph", async () => {
        const opened = openDocument(twoNotes, [RUN, RUN]);
        // A selection from there goes out of the paragraph: in a table, it
        // takes the whole of both cells.
        /** @type {any} */ (globalThis).Api.GetDocument().MoveCursorLeft = () => {
            opened.selection = [50, 130];
        };

        await service().getNoteNumbers(citations);

        expect(opened.selection).toEqual([RUN, RUN]);
    });

    it("are read without moving the cursor when there is one note", async () => {
        const opened = openDocument({ footnotes: [{ text: " Citation A", at: 10 }] }, [105, 105]);

        expect(await service().getNoteNumbers([field("A")])).toEqual([1]);
        expect(opened.moves).toBe(0);
    });
});
