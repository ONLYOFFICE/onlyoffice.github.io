// Citations that go between the text, footnotes and endnotes but cannot be
// moved run by run, as with the changes tracked: they are made anew there.
// Two of these were regressions of 1.2.x: a citation in the text was doubled
// by Refresh in a notes style, and switching to an in-text style deleted
// whole notes with the user's text in them.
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
        expect(editor.ops).toContain("update [1,2]");
    });
});

describe("switching footnotes to endnotes", () => {
    it("remakes a note that holds only its citation", async () => {
        const fields = [field("1")];
        const editor = installEditor({ fields: fields, notes: { "1": "footnotes" }, alone: { "1": true } });

        await service().convertNotesStyle(fields.map((f) => Object.assign({}, f)), "endnotes");

        expect(opsOf(editor.ops, "1")).toEqual([
            "selectReference", "removeSuperscript", "removeSelected", "addNote endnotes", "addField",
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

        expect(opsOf(editor.ops, "1")).toEqual(["selectReference", "removeSuperscript", "removeSelected", "addField"]);
    });

    it("keeps a note with the user's text, updating the citation in it", async () => {
        const fields = [field("1"), field("2")];
        const editor = installEditor({
            fields: fields,
            notes: { "1": null, "2": "footnotes" },
            alone: { "2": false },
        });

        await service().convertNotesToText(fields.map((f) => Object.assign({}, f)));

        expect(editor.ops).toContain("update [1,2]");
        expect(editor.ops.join()).not.toContain("removeSelected");
    });
});

describe("the numbers of the notes", () => {
    // The cursor is in a line of the text: its run begins at 100, its
    // paragraph at 90.
    const RUN = 100;
    const PARAGRAPH = 90;

    /**
     * @typedef {Object} FakeNote
     * @property {string} text
     * @property {number} at - where its reference is
     * @property {Array<string>} [fields] - the ids of the fields in it
     */

    /**
     * @param {Object} content
     * @param {Array<FakeNote>} [content.footnotes] - as the editor lists
     *  them, in the order they were made
     * @param {Array<FakeNote>} [content.endnotes]
     * @param {[number, number]} [cursor] - the ends of the selection, the
     *  same for none
     */
    function openDocument({ footnotes = [], endnotes = [] }, cursor = [105, 105]) {
        const opened = {
            selection: cursor,
            /** Everything that moved the cursor. */
            moves: 0,
            /** The fields the editor was asked to select. */
            asked: /** @type {Array<string>} */ ([]),
            /** The fields it does not find. */
            lost: /** @type {Array<string>} */ ([]),
            /** Those it does not find until the pages are laid out. */
            beingLaidOut: /** @type {Array<string>} */ ([]),
        };
        /** @type {FakeNote | null} the note the cursor is in */
        let current = null;
        /** @param {number} start @param {number} end */
        const select = (start, end) => {
            opened.selection = [start, end];
            opened.moves++;
        };
        /** @param {number} start @param {number} end */
        const range = (start, end) => ({
            GetStartPos: () => start,
            GetEndPos: () => end,
            SetStartPos: (/** @type {number} */ position) => { start = position; },
            SetEndPos: (/** @type {number} */ position) => { end = position; },
            Select: () => select(start, end),
            // Counted from the start of the paragraph.
            MoveCursorToPos: (/** @type {number} */ position) => select(PARAGRAPH + position, PARAGRAPH + position),
        });
        /** @param {FakeNote} note */
        const firstParagraph = (note) => ({
            GetText: () => note.text,
            GetNext: () => null,
            Select: () => {
                current = note;
                opened.moves++;
            },
        });
        const line = { GetInternalId: () => "line", GetRange: () => range(PARAGRAPH, PARAGRAPH) };
        const doc = {
            GetPageCount: () => {
                opened.beingLaidOut = [];
                return 1;
            },
            GetFootnotesFirstParagraphs: () => footnotes.map(firstParagraph),
            GetEndNotesFirstParagraphs: () => endnotes.map(firstParagraph),
            GetCurrentFootEndnote: () => {
                const note = current;
                return note && {
                    GetInternalId: () => "note at " + note.at,
                    SelectNoteReference: () => {
                        select(note.at, note.at + 1);
                        return true;
                    },
                };
            },
            // Of a cursor alone, the editor does not tell where it is.
            GetRangeBySelect: () => {
                const [start, end] = opened.selection;
                return start === end ? range(0, 0) : range(start, end);
            },
            GetCurrentRun: () => ({
                GetRange: () => range(RUN, RUN),
                MoveCursorToPos: (/** @type {number} */ position) => select(RUN + position, RUN + position),
            }),
            GetCurrentParagraph: () => line,
            MoveCursorLeft: (/** @type {number} */ count) => select(opened.selection[0] - count, opened.selection[1]),
        };
        vi.stubGlobal("Api", {
            GetDocument: () => doc,
            GetByInternalId: (/** @type {string} */ id) => (id === "line" ? line : null),
        });
        window.Asc.plugin.callCommand = (fn, isClose, isCalc, callback) => callback && callback(fn());
        window.Asc.plugin.executeMethod = (name, args, callback) => {
            const id = args[0];
            opened.asked.push(id);
            const isFound = opened.lost.concat(opened.beingLaidOut).indexOf(id) === -1;
            if (isFound) {
                current = footnotes.concat(endnotes).find((note) => (note.fields || []).indexOf(id) !== -1) || null;
                select(1, 2);
            }
            callback && callback(isFound);
            return true;
        };
        return opened;
    }

    afterEach(() => vi.unstubAllGlobals());

    const citations = [field("A"), field("B")];

    it("follow the text and not the order the notes were made in", async () => {
        // Such as by citing in the text before a citation already there.
        openDocument({
            footnotes: [
                { text: " Citation B", at: 40, fields: ["B"] },
                { text: " The user's own note", at: 20 },
                { text: " Citation A", at: 10, fields: ["A"] },
            ],
        });

        expect(await service().getNoteNumbers(citations)).toEqual([1, 3]);
    });

    it("are right for the endnotes footnotes were turned into, from the last one on", async () => {
        openDocument({
            endnotes: [
                { text: " Citation B", at: 40, fields: ["B"] },
                { text: " Citation A", at: 10, fields: ["A"] },
            ],
        });

        expect(await service().getNoteNumbers(citations)).toEqual([1, 2]);
    });

    it("are the same for the citations of one note", async () => {
        openDocument({
            footnotes: [
                { text: " The user's own note", at: 10 },
                { text: " Citation A, Citation B", at: 20, fields: ["A", "B"] },
            ],
        });

        expect(await service().getNoteNumbers(citations)).toEqual([2, 2]);
    });

    it("are not taken from a note where the user typed what a citation in the text reads", async () => {
        openDocument({
            footnotes: [
                { text: " see Citation A for more", at: 40 },
                { text: " Citation B", at: 50, fields: ["B"] },
            ],
        });

        expect(await service().getNoteNumbers(citations)).toEqual([0, 2]);
    });

    it("are told for the citations in the text without a move of the cursor", async () => {
        const opened = openDocument({
            footnotes: [{ text: " The user's own note", at: 40 }, { text: " Another", at: 10 }],
        });

        expect(await service().getNoteNumbers(citations)).toEqual([0, 0]);
        expect(opened.moves).toBe(0);
    });

    it("are asked for once, and again when the note is gone", async () => {
        const footnotes = [
            { text: " Citation A", at: 10, fields: ["A"] },
            { text: " Citation B", at: 40, fields: ["B"] },
        ];
        const opened = openDocument({ footnotes: footnotes });
        const reader = service();
        await reader.getNoteNumbers(citations);
        expect(opened.asked).toEqual(["A", "B"]);

        // A new note before both, then the second one made anew.
        footnotes.push({ text: " The user's own note", at: 5, fields: [] });
        expect(await reader.getNoteNumbers(citations)).toEqual([2, 3]);
        expect(opened.asked).toEqual(["A", "B"]);

        footnotes[1].at = 41;
        expect(await reader.getNoteNumbers(citations)).toEqual([2, 3]);
        expect(opened.asked).toEqual(["A", "B", "B"]);
    });

    it("are asked for again for a citation in the text only when it reads otherwise", async () => {
        const footnotes = [{ text: " see Citation A for more", at: 10, fields: /** @type {Array<string>} */ ([]) }];
        const opened = openDocument({ footnotes: footnotes });
        const reader = service();
        expect(await reader.getNoteNumbers([field("A")])).toEqual([0]);
        expect(await reader.getNoteNumbers([field("A")])).toEqual([0]);
        expect(opened.asked).toEqual(["A"]);

        // A field moved to a note, such as by undoing its move to the text,
        // keeps its id.
        footnotes[0] = { text: " Citation A, 5", at: 10, fields: ["A"] };
        expect(await reader.getNoteNumbers([Object.assign(field("A"), { Content: "Citation A, 5" })])).toEqual([1]);
    });

    it("are told for a field on a page the editor is laying out", async () => {
        const opened = openDocument({ footnotes: [{ text: " Citation A", at: 10, fields: ["A"] }] });
        opened.beingLaidOut = ["A"];

        expect(await service().getNoteNumbers([field("A")])).toEqual([1]);
    });

    it("are asked for again after the editor did not find the field", async () => {
        const opened = openDocument({ footnotes: [{ text: " Citation A", at: 10, fields: ["A"] }] });
        const reader = service();
        opened.lost = ["A"];
        expect(await reader.getNoteNumbers([field("A")])).toEqual([0]);

        opened.lost = [];
        expect(await reader.getNoteNumbers([field("A")])).toEqual([1]);
    });

    const twoNotes = {
        footnotes: [
            { text: " Citation B", at: 40, fields: ["B"] },
            { text: " Citation A", at: 10, fields: ["A"] },
        ],
    };

    it.each([
        ["the cursor within a run", [105, 105]],
        ["the cursor at the start of a run", [RUN, RUN]],
        ["a selection", [103, 107]],
        ["a selection begun in a paragraph before", [60, 107]],
    ])("are read with %s put back", async (_name, cursor) => {
        const opened = openDocument(twoNotes, /** @type {[number, number]} */ (cursor));

        await service().getNoteNumbers(citations);

        expect(opened.asked).toEqual(["A", "B"]);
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
});
