// Citations moved between the text, footnotes and endnotes: the runs of all
// are found by the ids of the fields, and one command moves them. Those that
// cannot be moved so are made anew, as in citation-doc-service-notes.test.js.
import { afterEach, describe, expect, it, vi } from "vitest";
import { CitationDocService } from "../../src/app/services/citation-doc-service.js";
import { CursorService } from "../../src/shared/services/cursor-service.js";
import { Note, Paragraph, Run } from "../helpers/paragraph.js";

/** @typedef {"footnotes" | "endnotes"} NoteStyle */

/**
 * The runs of a field, for a Paragraph.
 * @param {string} id
 * @param {string} [text]
 */
const fieldOf = (id, text = "old") => ["<" + id + " begins>", text, "<" + id + " ends>"];

/** @param {Paragraph} paragraph @returns {Array<Note>} */
const notesOf = (paragraph) =>
    paragraph.elements.flatMap((element) => (element instanceof Run && element.note ? [element.note] : []));

/**
 * Puts a note into an empty run, as the editor does.
 * @param {Paragraph} paragraph
 * @param {number} index - of the run
 * @param {NoteStyle} style
 * @param {Array<string>} [contents] - as for a Paragraph
 */
function addNote(paragraph, index, style, contents = []) {
    const run = /** @type {Run} */ (paragraph.elements[index]);
    if (run.text) throw new Error("The reference would divide the run");
    run.format.VertAlign = "superscript";
    const note = new Note(style, run);
    new Paragraph(contents).elements.forEach((element) => {
        note.paragraph.AddElement(/** @type {Run} */ (element), note.paragraph.elements.length);
    });
    return note;
}

/**
 * A document under CitationDocService.
 * @param {Array<Paragraph>} body
 */
function openDocument(body) {
    const opened = {
        /** How many commands changed the document. */
        changes: 0,
        /** The ids of the fields made anew. */
        made: /** @type {Array<string>} */ ([]),
        /** Called once, before the command that moves the fields. */
        beforeMoving: () => {},
        isTracked: false,
        /** The notes that cannot select their references, as after copying. @type {Array<Note>} */
        lost: [],
        /** Where there can be no note. @type {Paragraph | null} */
        header: null,
        /** What each paragraph reads, with its notes after it. */
        get lines() {
            return paragraphs().map((paragraph) => paragraph.formatted.trim());
        },
        /** The ids of the fields, in the order of the lines. */
        get fields() {
            return paragraphs()
                .flatMap(({ elements }) => elements.map((run) => /** @type {Run} */ (run).code.match(/^<(.*) ends>$/)))
                .flatMap((match) => (match ? [match[1]] : []));
        },
    };
    const paragraphs = () =>
        body.flatMap((paragraph) => [paragraph, ...notesOf(paragraph).map((note) => note.paragraph)]);

    // As the editors before 10.1 do: once a note is filled, one made later in
    // the same command is not known to them, and its fields are removed.
    let isNoteFilled = false;
    /** @type {Array<Note>} */
    let unknownNotes = [];
    const addElement = Paragraph.prototype.AddElement;
    vi.spyOn(Paragraph.prototype, "AddElement").mockImplementation(function (element, position) {
        if (body.flatMap(notesOf).some(({ paragraph }) => paragraph === this)) isNoteFilled = true;
        return addElement.call(this, element, position);
    });

    /** What is selected; without it, the cursor is where Run.cursor says. @type {{from: Run, to: Run} | null} */
    let selected = null;
    const setCursor = Run.prototype.MoveCursorToPos;
    vi.spyOn(Run.prototype, "MoveCursorToPos").mockImplementation(function (position) {
        selected = null;
        return setCursor.call(this, position);
    });
    const currentRun = () => (selected ? selected.from : Run.cursor && Run.cursor.run);
    const currentParagraph = () => {
        const run = currentRun();
        return run && run.paragraph;
    };
    const currentNote = () =>
        body.flatMap(notesOf).find(({ paragraph }) => paragraph === currentParagraph()) || null;
    /** @param {string} id */
    const findField = (id) => {
        for (const { elements } of paragraphs()) {
            const runs = /** @type {Array<Run>} */ (elements);
            const first = runs.findIndex((run) => run.code === "<" + id + " begins>");
            if (first !== -1) return { from: runs[first], text: runs[first + 1], to: runs[first + 2] };
        }
        return null;
    };
    /** @param {NoteStyle} style */
    const addNoteAtCursor = (style) => {
        const run = /** @type {Run} */ (currentRun());
        const paragraph = /** @type {Paragraph} */ (run.paragraph);
        if (paragraph === opened.header) return null;
        const note = addNote(paragraph, paragraph.elements.indexOf(run), style);
        if (isNoteFilled) unknownNotes.push(note);
        /** @type {Run} */ (note.paragraph.elements[1]).MoveCursorToPos(1);
        return note;
    };
    /** @param {NoteStyle} style */
    const firstParagraphs = (style) => body
        .flatMap(notesOf)
        .filter((note) => note.style === style)
        .map(({ paragraph }) => Object.assign(paragraph, {
            GetNext: () => null,
            Select: () => /** @type {Run} */ (paragraph.elements[0]).MoveCursorToPos(0),
        }));

    /** The run of a reference, as it is found in the text. @param {Note} note */
    const findable = ({ reference, paragraph }) => {
        const getRange = Run.prototype.GetRange;
        reference.ToJSON = () => JSON.stringify({ content: [{ type: "footnoteRef", footnote: paragraph.id }] });
        reference.GetRange = (start, end) => Object.assign(getRange.call(reference, start, start && end), {
            Select: () => { selected = { from: reference, to: reference }; },
        });
    };

    const doc = {
        GetAllParagraphs: () => {
            opened.lost.forEach(findable);
            return body;
        },
        GetPageCount: () => 1,
        IsTrackRevisions: () => opened.isTracked,
        GetCurrentRun: currentRun,
        GetCurrentParagraph: currentParagraph,
        GetCurrentFootEndnote: () => {
            const note = currentNote();
            return note && Object.assign(note, {
                GetInternalId: () => note.paragraph.id,
                SelectNoteReference: () => {
                    if (opened.lost.includes(note)) return false;
                    selected = { from: note.reference, to: note.reference };
                    return true;
                },
            });
        },
        GetRangeBySelect: () => {
            if (!selected) return null;
            const range = selected.from.GetRange().ExpandTo(selected.to.GetRange());
            const { elements } = /** @type {Paragraph} */ (selected.from.paragraph);
            const text = elements
                .slice(elements.indexOf(selected.from), elements.indexOf(selected.to) + 1)
                .map((run) => /** @type {Run} */ (run).text)
                .join("");
            range.GetText = () => text;
            return range;
        },
        GetFootnotesFirstParagraphs: () => firstParagraphs("footnotes"),
        GetEndNotesFirstParagraphs: () => firstParagraphs("endnotes"),
        AddFootnote: () => addNoteAtCursor("footnotes"),
        AddEndnote: () => addNoteAtCursor("endnotes"),
    };
    vi.stubGlobal("Api", {
        GetDocument: () => doc,
        CreateRun: () => new Run({ text: "" }),
        GetByInternalId: (/** @type {string} */ id) => paragraphs().find((paragraph) => paragraph.id === id) || null,
    });
    window.Asc.plugin.callCommand = (fn, isClose, isCalc, callback) => {
        if (String(fn).includes("standIns")) {
            opened.beforeMoving();
            opened.beforeMoving = () => {};
        }
        const before = opened.lines.join("\n");
        isNoteFilled = false;
        unknownNotes = [];
        const result = fn();
        unknownNotes.forEach(({ paragraph }) => {
            paragraph.elements.forEach((run) => { /** @type {Run} */ (run).code = ""; });
        });
        if (opened.lines.join("\n") !== before) opened.changes++;
        callback && callback(result);
    };

    /** The last field made anew: the current one after that. @type {any} */
    let added = null;
    /** @type {Object<string, function(any): any>} */
    const methods = {
        SelectAddinField: (id) => {
            selected = findField(id);
            return !!selected;
        },
        UpdateAddinFields: (fields) => {
            fields.forEach((/** @type {any} */ { FieldId, Content }) => {
                const field = findField(FieldId);
                if (field && Content) field.text.text = Content;
            });
        },
        RemoveSelectedContent: () => {
            if (!selected) return;
            const { from, to } = selected;
            const { elements } = /** @type {Paragraph} */ (from.paragraph);
            const removed = /** @type {Array<Run>} */ (elements.slice(elements.indexOf(from), elements.indexOf(to) + 1));
            removed.slice(1).forEach((run) => run.Delete());
            // The first is left empty, with the cursor in it.
            from.ClearContent();
            from.code = "";
            from.MoveCursorToPos(0);
        },
        AddAddinField: (field) => {
            added = field;
            opened.made.push(field.FieldId);
            const { run } = /** @type {{run: Run}} */ (Run.cursor);
            const paragraph = /** @type {Paragraph} */ (run.paragraph);
            new Paragraph(fieldOf(field.FieldId, field.Content)).elements.reverse().forEach((element) => {
                paragraph.AddElement(/** @type {Run} */ (element), paragraph.elements.indexOf(run) + 1);
            });
            return field;
        },
        GetCurrentAddinField: () => added,
    };
    window.Asc.plugin.executeMethod = (name, args, callback) => {
        const result = methods[name](args && args[0]);
        callback && callback(result);
        return true;
    };
    return opened;
}

/** @param {Object<string, string>} texts - by field id */
const citations = (texts) =>
    Object.keys(texts).map((id) => ({ FieldId: id, Content: texts[id], Value: "ZOTERO_ITEM CSL_CITATION {}" }));

const service = () => new CitationDocService("ZOTERO_ITEM", "CSL_CITATION", "ZOTERO_BIBL", "CSL_BIBLIOGRAPHY");

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Run.cursor = null;
});

describe("citations in the text moved to notes", () => {
    it("get a note each, formatted as the style says, all in one command", async () => {
        const first = new Paragraph(["Words ", ...fieldOf("A"), " and ", ...fieldOf("B"), "."], "first");
        const second = new Paragraph([...fieldOf("C"), " begins"], "second");
        const opened = openDocument([first, second]);

        await service().convertTextToNotes(
            citations({ A: "Alpha, <i>One</i>, 5", B: "<b>Beta</b>", C: "<i>Ibid.</i>" }), "footnotes",
        );

        expect(opened.lines).toEqual([
            "Words {footnotes} and {footnotes}.", "Alpha, [Italic]One[], 5", "[Bold]Beta",
            "{footnotes} begins", "[Italic]Ibid.",
        ]);
        expect(opened.fields).toEqual(["A", "B", "C"]);
        expect(opened.changes).toBe(1);
        expect(opened.made).toEqual([]);
    });

    it("go to endnotes by the user's choice", async () => {
        const opened = openDocument([new Paragraph(["Words ", ...fieldOf("A")])]);

        await service().convertTextToNotes(citations({ A: "Alpha" }), "endnotes");

        expect(opened.lines).toEqual(["Words {endnotes}", "Alpha"]);
    });

    it("are told apart when one follows another and they read the same", async () => {
        const paragraph = new Paragraph([...fieldOf("A"), ...fieldOf("B"), " after"]);
        const opened = openDocument([paragraph]);

        await service().convertTextToNotes(citations({ A: "<i>Ibid.</i>", B: "<b>Ibid.</b>" }), "footnotes");

        expect(opened.lines).toEqual(["{footnotes}{footnotes} after", "[Italic]Ibid.", "[Bold]Ibid."]);
        expect(opened.made).toEqual([]);
    });

    it("are not taken for the same words typed beside them", async () => {
        const opened = openDocument([new Paragraph(["Alpha", " and ", ...fieldOf("A"), "Alpha"])]);

        await service().convertTextToNotes(citations({ A: "Alpha" }), "footnotes");

        expect(opened.lines).toEqual(["Alpha and {footnotes}Alpha", "Alpha"]);
    });

    it("leave the formatting of the text there, with what is typed after them", async () => {
        const paragraph = new Paragraph(["Words ", ...fieldOf("A")]);
        paragraph.elements.forEach((run) => { /** @type {Run} */ (run).format = { FontSize: 28, Bold: true }; });
        const opened = openDocument([paragraph]);

        await service().convertTextToNotes(citations({ A: "Alpha" }), "footnotes");

        expect(opened.lines).toEqual(["[Bold 28]Words {footnotes}", "Alpha"]);
        const inNote = notesOf(paragraph)[0].paragraph.elements;
        expect(/** @type {Run} */ (inNote[inNote.length - 1]).format).toEqual({});
        // The reference is as the text around it.
        expect(/** @type {Run} */ (paragraph.elements[1]).format).toMatchObject({ FontSize: 28, Bold: true });
    });

    it("stay in a header, where there are no notes", async () => {
        const header = new Paragraph(["In a header ", ...fieldOf("A")], "header");
        const opened = openDocument([header, new Paragraph(["Words ", ...fieldOf("B")], "body")]);
        opened.header = header;

        await service().convertTextToNotes(citations({ A: "Alpha", B: "Beta" }), "footnotes");

        expect(opened.lines).toEqual(["In a header Alpha", "Words {footnotes}", "Beta"]);
        expect(opened.made).toEqual(["A"]);
    });

    it("are numbered by their notes then, reading the same as in the text", async () => {
        vi.spyOn(CursorService, "getSelection").mockResolvedValue(null);
        const paragraph = new Paragraph(["Words ", ...fieldOf("A", "Alpha"), " and ", "", "."]);
        addNote(paragraph, 5, "footnotes", ["see Alpha for more"]);
        openDocument([paragraph]);
        const reader = service();
        const alpha = citations({ A: "Alpha" });
        expect(await reader.getNoteNumbers(alpha)).toEqual([0]);

        await reader.convertTextToNotes(citations({ A: "Alpha" }), "footnotes");

        expect(await reader.getNoteNumbers(alpha)).toEqual([1]);
    });
});

describe("citations in notes moved to the text", () => {
    /** @param {Array<string>} contents - of the note */
    const withNote = (contents) => {
        const paragraph = new Paragraph(["Words ", "", " after"]);
        const note = addNote(paragraph, 1, "footnotes", contents);
        return { paragraph, note, opened: openDocument([paragraph]) };
    };

    it("take the place of the references, formatted as the style says, all in one command", async () => {
        const paragraph = new Paragraph(["Words ", "", " and ", "", "."]);
        addNote(paragraph, 1, "footnotes", fieldOf("A"));
        addNote(paragraph, 3, "endnotes", fieldOf("B"));
        const opened = openDocument([paragraph]);

        await service().convertNotesToText(citations({ A: "(<i>Alpha</i>, <b>2020</b>)", B: "<sup>2</sup>" }));

        expect(opened.lines).toEqual(["Words ([Italic]Alpha[], [Bold]2020[]) and [superscript]2[]."]);
        expect(opened.fields).toEqual(["A", "B"]);
        expect(opened.changes).toBe(1);
        expect(opened.made).toEqual([]);
    });

    it("take on the formatting of the text around, but for what makes a reference", async () => {
        const { paragraph, note, opened } = withNote(fieldOf("A"));
        const around = { FontSize: 28, Highlight: "yellow" };
        paragraph.elements.forEach((run) => { Object.assign(/** @type {Run} */ (run).format, around); });
        /** @type {Run} */ (note.paragraph.elements[3]).format = { FontSize: 20 };

        await service().convertNotesToText(citations({ A: "Alpha, <i>One</i>" }));

        expect(opened.lines).toEqual(["[28 yellow]Words Alpha, [28 yellow Italic]One[28 yellow] after"]);
        // The user's text after the citation goes on from its last run.
        expect(/** @type {Run} */ (paragraph.elements.find((run) => run instanceof Run && run.code === "<A ends>")).format)
            .toEqual(around);
    });

    it("do not take on the formatting of the word before", async () => {
        const { paragraph, opened } = withNote(fieldOf("A"));
        /** @type {Run} */ (paragraph.elements[0]).format = { Italic: true };

        await service().convertNotesToText(citations({ A: "Alpha" }));

        expect(opened.lines).toEqual(["[Italic]Words []Alpha after"]);
    });

    it("stay with the user's words", async () => {
        const { opened } = withNote([...fieldOf("A"), " and my words"]);

        await service().convertNotesToText(citations({ A: "<i>Alpha</i>" }));

        expect(opened.lines).toEqual(["Words {footnotes} after", "[Italic]Alpha[] and my words"]);
        expect(opened.made).toEqual([]);
    });

    it("stay with a picture", async () => {
        const { note, opened } = withNote(fieldOf("A"));
        note.pictures.push("picture");

        await service().convertNotesToText(citations({ A: "Alpha" }));

        expect(opened.lines).toEqual(["Words {footnotes} after", "Alpha"]);
    });

    it("stay with the words the user writes there meanwhile", async () => {
        const { note, opened } = withNote(fieldOf("A"));
        opened.beforeMoving = () => note.paragraph.AddElement(new Run({ text: " and my words" }), 5);

        await service().convertNotesToText(citations({ A: "<i>Alpha</i>" }));

        expect(opened.lines).toEqual(["Words {footnotes} after", "[Italic]Alpha[] and my words"]);
        expect(opened.made).toEqual([]);
    });
});

describe("citations moved to notes of the other kind", () => {
    it("get new notes at the same places, all in one command", async () => {
        const paragraph = new Paragraph(["Words ", "", " and ", "", "."]);
        addNote(paragraph, 1, "footnotes", fieldOf("A"));
        addNote(paragraph, 3, "footnotes", fieldOf("B"));
        const opened = openDocument([paragraph]);

        await service().convertNotesStyle(citations({ A: "Alpha, <i>One</i>", B: "Beta" }), "endnotes");

        expect(opened.lines).toEqual(["Words {endnotes} and {endnotes}.", "Alpha, [Italic]One", "Beta"]);
        expect(opened.fields).toEqual(["A", "B"]);
        expect(opened.changes).toBe(1);
        expect(opened.made).toEqual([]);
    });

    it("are only updated where the note is of that kind already", async () => {
        const paragraph = new Paragraph(["Words ", "", " and ", ...fieldOf("B")]);
        const note = addNote(paragraph, 1, "endnotes", fieldOf("A"));
        const opened = openDocument([paragraph]);

        await service().convertNotesStyle(citations({ A: "<i>Alpha</i>", B: "Beta" }), "endnotes");

        expect(opened.lines).toEqual(["Words {endnotes} and {endnotes}", "[Italic]Alpha", "Beta"]);
        expect(notesOf(paragraph)[0]).toBe(note);
    });
});

// As after the text with the notes is copied, in the editors before 10.1.
describe("citations in notes that lost their references", () => {
    /** @param {(note: Note) => boolean} isLost */
    const withNotes = (isLost) => {
        const paragraph = new Paragraph(["", "Words ", "", " and ", "", "."]);
        const notes = [
            addNote(paragraph, 2, "footnotes", fieldOf("A", "Alpha")),
            addNote(paragraph, 4, "footnotes", fieldOf("B", "Beta")),
        ];
        const opened = openDocument([paragraph]);
        opened.lost = notes.filter(isLost);
        return { opened, notes, paragraph };
    };

    it("are moved to notes of the other kind", async () => {
        const { opened } = withNotes(() => true);

        await service().convertNotesStyle(citations({ A: "Alpha", B: "Beta" }), "endnotes");

        expect(opened.lines).toEqual(["Words {endnotes} and {endnotes}.", "Alpha", "Beta"]);
        expect(opened.fields).toEqual(["A", "B"]);
        expect(opened.changes).toBe(1);
        expect(opened.made).toEqual([]);
    });

    it("are moved to the text", async () => {
        const { opened } = withNotes(() => true);

        await service().convertNotesToText(citations({ A: "[1]", B: "[2]" }));

        expect(opened.lines).toEqual(["Words [1] and [2]."]);
        expect(opened.fields).toEqual(["A", "B"]);
    });

    it("are made anew where they cannot be moved", async () => {
        const { opened } = withNotes(() => true);
        opened.isTracked = true;

        await service().convertNotesToText(citations({ A: "[1]", B: "[2]" }));

        expect(opened.lines).toEqual(["Words [1] and [2]."]);
        expect(opened.made).toEqual(["A", "B"]);
    });

    it("are made anew when the text of the references changes meanwhile", async () => {
        const { opened, paragraph } = withNotes(() => true);
        opened.beforeMoving = () => paragraph.AddElement(new Run({ text: "New " }), 0);

        await service().convertNotesToText(citations({ A: "[1]", B: "[2]" }));

        expect(opened.lines).toEqual(["New Words [1] and [2]."]);
        expect(opened.made).toEqual(["A", "B"]);
    });

    it("are numbered by the text, also when only one is lost", async () => {
        vi.spyOn(CursorService, "getSelection").mockResolvedValue(null);
        const { opened, notes, paragraph } = withNotes(() => true);
        // Made last, and listed so by the editor.
        const first = addNote(paragraph, 0, "footnotes", fieldOf("C", "Gamma"));
        for (const lost of [[first], notes, [first, ...notes]]) {
            opened.lost = lost;

            expect(await service().getNoteNumbers(citations({ A: "Alpha", B: "Beta", C: "Gamma" }))).toEqual([2, 3, 1]);
        }
    });
});

describe("a citation that cannot be moved run by run is made anew", () => {
    it("when its paragraph changes meanwhile, and only that one", async () => {
        const changed = new Paragraph(["Words ", ...fieldOf("A")], "changed");
        const opened = openDocument([changed, new Paragraph(["More ", ...fieldOf("B")], "other")]);
        opened.beforeMoving = () => changed.AddElement(new Run({ text: "New words. " }), 0);

        await service().convertTextToNotes(citations({ A: "<i>Alpha</i>", B: "Beta" }), "footnotes");

        expect(opened.lines).toEqual(["New words. Words {footnotes}", "[Italic]Alpha", "More {footnotes}", "Beta"]);
        expect(opened.made).toEqual(["A"]);
    });

    it("when the changes are tracked", async () => {
        const opened = openDocument([new Paragraph(["Words ", ...fieldOf("A")])]);
        opened.isTracked = true;

        await service().convertTextToNotes(citations({ A: "Alpha" }), "footnotes");

        expect(opened.lines).toEqual(["Words {footnotes}", "Alpha"]);
        expect(opened.made).toEqual(["A"]);
    });

    it.each([
        ["the end of its code", ["Words ", "<A begins>", "old", "<A ends> my words"]],
        ["the start of its code", ["Words ", "<A begins>my words ", "old", "<A ends>"]],
    ])("when the user's words are in one run with %s", async (_name, contents) => {
        const opened = openDocument([new Paragraph(contents)]);

        await service().convertTextToNotes(citations({ A: "Alpha" }), "footnotes");

        expect(opened.made).toEqual(["A"]);
    });
});
