// Citations in the notes of the user: a note added inside a note only puts
// one more number into it, "111 See Evans" instead of "1 See Evans".
import { afterEach, describe, expect, it } from "vitest";
import { CitationDocService } from "../src/app/services/citation-doc-service.js";

/**
 * A stand-in for the editor that runs the plugin's commands: it knows which
 * control the cursor is in and whether that control is inside a note, and
 * records what is done there. It is not the editor.
 * @param {Object<string, boolean>} inNote - by control, whether it is in a note
 * @param {boolean} [cursorInNote] - where the cursor is at the start
 */
function installEditor(inNote, cursorInNote = false) {
    const ops = /** @type {Array<string>} */ ([]);
    /** @type {string | null} */
    let current = null;
    const isInNote = () => (current === null ? cursorInNote : inNote[current]);
    const control = (/** @type {string} */ id) => ({
        GetInternalId: () => id,
        Select: () => ((current = id), true),
        SetTag: (/** @type {string} */ tag) => ops.push(id + ": tag " + tag),
        SetPlaceholderText: () => {},
        AddText: () => {},
    });
    const doc = {
        GetAllContentControls: () => Object.keys(inNote).map(control),
        GetCurrentContentControl: () => (current === null ? null : control(current)),
        GetCurrentFootEndnote: () => (isInNote() ? {} : null),
        AddFootnote: () => ops.push(current + ": addNote"),
        GetRangeBySelect: () => null,
        GetCurrentParagraph: () => null,
        GetDefaultTextPr: () => null,
    };
    /** @type {any} */ (globalThis).Api = { GetDocument: () => doc, CreateRun: () => {} };
    window.Asc.plugin.callCommand = /** @type {any} */ (
        (/** @type {Function} */ fn, /** @type {any} */ c, /** @type {any} */ r, /** @type {Function} */ callback) => callback(fn())
    );
    window.Asc.plugin.executeMethod = /** @type {any} */ (
        (/** @type {string} */ name, /** @type {Array<any>} */ args, /** @type {Function} */ callback) => {
            if (name === "SelectContentControl") current = args[0];
            if (name === "AddContentControl") {
                inNote["new"] = isInNote();
                current = "new";
            }
            if (name === "RemoveSelectedContent") ops.push(current + ": remove");
            if (name === "PasteHtml") ops.push(current + ": paste " + args[0]);
            callback();
        }
    );
    return ops;
}

const service = () => new CitationDocService("MENDELEY_CITATION", "MENDELEY_BIBLIOGRAPHY");
const control = (/** @type {string} */ id) => ({ InternalId: id, Tag: "MENDELEY_CITATION_" + id, PlaceHolderText: "text " + id });

describe("a citation in a note of the user", () => {
    afterEach(() => {
        delete (/** @type {any} */ (globalThis).Api);
    });

    it("is rewritten where it is when the others go into notes", async () => {
        const ops = installEditor({ body: false, own: true });

        await service().convertNotesStyle([control("own"), control("body")], "footnotes");

        expect(ops.filter((op) => op.startsWith("body"))).toEqual([
            "body: tag MENDELEY_CITATION_body", "body: remove", "body: addNote", "body: paste text body",
        ]);
        expect(ops.filter((op) => op.startsWith("own"))).toEqual(["own: tag MENDELEY_CITATION_own", "own: paste text own"]);
    });

    it("is inserted into it without a note of its own", async () => {
        const ops = installEditor({}, true);

        await service().addCitation("(Evans)", "tag", "footnotes");

        expect(ops).toEqual(["new: paste <span>(Evans)</span>"]);
    });

    it("gets a note when inserted into the text", async () => {
        const ops = installEditor({}, false);

        await service().addCitation("(Evans)", "tag", "footnotes");

        expect(ops).toEqual(["new: addNote", "new: paste (Evans)"]);
    });
});

describe("a citation inserted into the text", () => {
    afterEach(() => {
        delete (/** @type {any} */ (globalThis).Api);
    });

    it("looks as the text, not as the placeholder of its control", async () => {
        const ops = installEditor({});
        const doc = /** @type {any} */ (globalThis).Api.GetDocument();
        doc.GetRangeBySelect = () => {
            const shade = doc.GetCurrentContentControl() ? 102 : 0;
            return {
                GetTextPr: () => ({
                    GetFontFamily: () => null,
                    GetFontSize: () => 24,
                    GetBold: () => false,
                    GetItalic: () => false,
                    ToJSON: () => JSON.stringify({ color: { r: shade, g: shade, b: shade } }),
                }),
            };
        };

        await service().addCitation("(Evans)", "tag", null);

        expect(ops).toHaveLength(1);
        expect(ops[0]).toContain("color: rgb(0, 0, 0)");
        expect(ops[0]).toContain("font-size: 12pt");
    });
});

// As after the text with the notes is copied, in the editors before 10.1.
describe("a note that lost its reference", () => {
    afterEach(() => {
        delete (/** @type {any} */ (globalThis).Api);
    });

    /** @param {string} lost - the note that does not select its reference */
    function openDocument(lost) {
        const notes = ["one", "two"];
        /** @type {string} */
        let current;
        let isInText = false;
        const run = (/** @type {string} */ note) => ({
            GetClassType: () => "run",
            GetText: () => "",
            GetTextPr: () => ({ GetVertAlign: () => "superscript", GetStyle: () => null }),
            ToJSON: () => JSON.stringify({ content: [{ type: "footnoteRef", footnote: note }] }),
            GetRange: () => ({ GetStartPos: () => 1 }),
        });
        const doc = {
            GetFootnotesFirstParagraphs: () => notes.map((note) => ({
                GetInternalId: () => "paragraph of " + note,
                Select: () => ((current = note), (isInText = false)),
            })),
            GetEndNotesFirstParagraphs: () => [],
            GetCurrentFootEndnote: () => ({
                GetInternalId: () => current,
                GetText: () => " text of " + current,
                SelectNoteReference: () => (isInText = current !== lost),
            }),
            GetCurrentContentControl: () => (isInText ? { GetInternalId: () => "control of " + current } : null),
            GetAllParagraphs: () => [{
                GetInternalId: () => "line",
                GetElementsCount: () => notes.length,
                GetElement: (/** @type {number} */ index) => ({
                    GetClassType: () => "inlineLvlSdt",
                    GetInternalId: () => "control of " + notes[index],
                    GetElementsCount: () => 1,
                    GetElement: () => run(notes[index]),
                }),
            }],
        };
        /** @type {any} */ (globalThis).Api = { GetDocument: () => doc };
        window.Asc.plugin.callCommand = /** @type {any} */ (
            (/** @type {Function} */ fn, /** @type {any} */ c, /** @type {any} */ r, /** @type {Function} */ callback) => callback(fn())
        );
    }

    it.each(["none", "one", "two"])("still gives its text and paragraph to its control: %s", async (lost) => {
        openDocument(lost);

        expect(await service().getFootnotesControls(["control of two", "control of one"], "footnotes"))
            .toEqual(["text of two", "text of one"]);
        expect(await service().getNoteParagraphIds())
            .toEqual({ "control of one": "paragraph of one", "control of two": "paragraph of two" });
    });
});
