// The formatting of the citations written again, such as by Refresh or with
// another style: the places of all are found by the ids of the fields, and
// one command formats them.
import { afterEach, describe, expect, it, vi } from "vitest";
import { CitationDocService } from "../../src/app/services/citation-doc-service.js";
import { Paragraph } from "../helpers/paragraph.js";

/** @typedef {any} FakeRun */

/**
 * A document of paragraphs under CitationDocService.
 * @param {Array<Paragraph>} paragraphs
 * @param {Object<string, FakeRun>} fields - the run with the text of each field
 */
function openDocument(paragraphs, fields) {
    const opened = {
        /** How many commands changed the document. */
        changes: 0,
        /** Called once, before the command that formats many texts. */
        beforeFormatting: () => {},
    };
    /** @type {FakeRun | null} */
    let selected = null;
    const read = () => paragraphs.map((paragraph) => paragraph.formatted).join("\n");

    vi.stubGlobal("Api", {
        CreateRun: () => {},
        GetDocument: () => ({
            GetRangeBySelect: () => {
                if (!selected) return null;
                const range = selected.GetRange(0, selected.text.length);
                range.GetText = () => selected.text;
                return range;
            },
            GetCurrentParagraph: () => selected && selected.paragraph,
            GetPageCount: () => 1,
        }),
        // One removed from the document is still found.
        GetByInternalId: (/** @type {string} */ id) => paragraphs.find((paragraph) => paragraph.id === id) || null,
    });
    window.Asc.plugin.callCommand = (fn, isClose, isCalc, callback) => {
        if (String(fn).includes("partsOfTexts")) {
            opened.beforeFormatting();
            opened.beforeFormatting = () => {};
        }
        const before = read();
        const result = fn();
        if (read() !== before) opened.changes++;
        callback && callback(result);
    };
    window.Asc.plugin.executeMethod = (name, args, callback) => {
        /** @type {any} */
        let result;
        if (name === "SelectAddinField") {
            const run = fields[args[0]];
            result = !!run && !run.paragraph.isRemoved;
            selected = result ? run : null;
        } else if (name === "UpdateAddinFields") {
            args[0].forEach((/** @type {any} */ field) => {
                if (field.Content) fields[field.FieldId].text = field.Content;
            });
        }
        callback && callback(result);
        return true;
    };
    return opened;
}

/** @param {Object<string, string>} texts - by field id */
const update = (texts) => {
    const service = new CitationDocService("ZOTERO_ITEM", "CSL_CITATION", "ZOTERO_BIBL", "CSL_BIBLIOGRAPHY");
    return service.updateAddinFields(
        Object.keys(texts).map((id) => ({ FieldId: id, Content: texts[id], Value: "ZOTERO_ITEM CSL_CITATION {}" })),
    );
};

describe("the citations written again", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("are formatted by one command, several in one paragraph too", async () => {
        const first = new Paragraph(["Words ", "a", " and ", "b", "."], "first");
        const second = new Paragraph(["More ", "c"], "second");
        const opened = openDocument([first, second], {
            A: first.elements[1], B: first.elements[3], C: second.elements[1],
        });

        await update({ A: "Alpha, <i>One</i>, 5", B: "<b>Beta</b> <i>Two</i>", C: "<sup>3</sup>" });

        expect(first.formatted).toBe("Words Alpha, [Italic]One[], 5 and [Bold]Beta[] [Italic]Two[].");
        expect(second.formatted).toBe("More [superscript]3");
        expect(opened.changes).toBe(1);
    });

    it("keep the outer formatting after what is formatted in it", async () => {
        const paragraph = new Paragraph(["a"]);
        openDocument([paragraph], { A: paragraph.elements[0] });

        await update({ A: "Name, <i>The H<sub>2</sub>O <b>big</b> book</i>, 5" });

        expect(paragraph.formatted).toBe(
            "Name, [Italic]The H[Italic subscript]2[Italic]O [Bold Italic]big[Italic] book[], 5",
        );
    });

    it("lose the formatting of the style before", async () => {
        const paragraph = new Paragraph(["Words ", "1", " in italics"]);
        paragraph.elements[1].format = { VertAlign: "superscript", Bold: false };
        paragraph.elements[2].format = { Italic: true };
        openDocument([paragraph], { A: paragraph.elements[1] });

        await update({ A: "(Alpha, 2020)" });

        expect(paragraph.formatted).toBe("Words (Alpha, 2020)[Italic] in italics");
    });

    it("are not taken for the same words typed beside them", async () => {
        const paragraph = new Paragraph(["Alpha, One", " and ", "a"]);
        openDocument([paragraph], { A: paragraph.elements[2] });

        await update({ A: "Alpha, <i>One</i>" });

        expect(paragraph.formatted).toBe("Alpha, One and Alpha, [Italic]One");
    });

    it("are formatted where they are after someone changes the paragraph meanwhile", async () => {
        const changed = new Paragraph(["Words ", "a", " and ", "b"], "changed");
        const other = new Paragraph(["c"], "other");
        const opened = openDocument([changed, other], {
            A: changed.elements[1], B: changed.elements[3], C: other.elements[0],
        });
        opened.beforeFormatting = () => {
            changed.AddElement(new Paragraph(["New words "]).elements[0], 0);
        };

        await update({ A: "<i>Alpha</i> 1", B: "<i>Beta</i> 2", C: "<i>Gamma</i> 3" });

        expect(changed.formatted).toBe("New words Words [Italic]Alpha[] 1 and [Italic]Beta[] 2");
        expect(other.formatted).toBe("[Italic]Gamma[] 3");
    });

    it("are not taken for each other, reading the same, after such a change", async () => {
        const paragraph = new Paragraph(["Words ", "a", "b"]);
        const opened = openDocument([paragraph], { A: paragraph.elements[1], B: paragraph.elements[2] });
        // The first is now where the second was.
        opened.beforeFormatting = () => {
            paragraph.AddElement(new Paragraph(["New words "]).elements[0], 0);
        };

        await update({ A: "<i>Ibid.</i>", B: "<i>Ibid.</i>" });

        expect(paragraph.formatted).toBe("New words Words [Italic]Ibid.Ibid.");
    });

    it("are formatted without the one whose paragraph is removed meanwhile", async () => {
        const removed = new Paragraph(["a"], "removed");
        const other = new Paragraph(["b"], "other");
        const opened = openDocument([removed, other], { A: removed.elements[0], B: other.elements[0] });
        opened.beforeFormatting = () => { removed.isRemoved = true; };

        await update({ A: "<i>Alpha</i> 1", B: "<i>Beta</i> 2" });

        expect(other.formatted).toBe("[Italic]Beta[] 2");
    });
});
