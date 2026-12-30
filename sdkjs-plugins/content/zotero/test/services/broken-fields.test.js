// Fields whose code turned into plain text, as found by "Repair broken
// citations". The scan ran over the notes twice, so a citation in a note
// was repaired twice, and it never took a bibliography for one.
import { afterEach, expect, it } from "vitest";
import { CitationDocService } from "../../src/app/services/citation-doc-service.js";

afterEach(() => {
    delete globalThis.Api;
});

/** @param {Array<string>} texts */
const paragraphs = (texts) => texts.map((text) => ({ GetText: () => text }));

/**
 * The builder API of a document; GetAllParagraphs gives the paragraphs of
 * the notes too, as sdkjs does.
 * @param {{body: Array<string>, footnotes: Array<string>}} document
 */
function useDocument(document) {
    globalThis.Api = {
        GetDocument: () => ({
            GetAllParagraphs: () => paragraphs(document.body.concat(document.footnotes)),
            GetFootnotesFirstParagraphs: () => paragraphs(document.footnotes),
            GetEndNotesFirstParagraphs: () => [],
        }),
    };
    // The command runs here, against the API above.
    window.Asc.plugin.callCommand = (fn, isClose, isCalc, callback) => callback(fn());
}

const citationCode = 'ADDIN ZOTERO_ITEM CSL_CITATION {"citationID":"x","citationItems":[]}';
const bibliographyCode = 'ADDIN ZOTERO_BIBL {"uncited":[],"omitted":[],"custom":[]} CSL_BIBLIOGRAPHY';

it("finds a citation in a footnote once", async () => {
    useDocument({ body: ["Text."], footnotes: [citationCode] });

    const found = await new CitationDocService("ZOTERO_ITEM", "CSL_CITATION", "ZOTERO_BIBL", "CSL_BIBLIOGRAPHY").scanForBrokenFields();

    expect(found).toHaveLength(1);
    expect(found[0].rawValue).toBe(citationCode);
});

it("finds a bibliography", async () => {
    useDocument({ body: [citationCode, bibliographyCode], footnotes: [] });

    const found = await new CitationDocService("ZOTERO_ITEM", "CSL_CITATION", "ZOTERO_BIBL", "CSL_BIBLIOGRAPHY").scanForBrokenFields();

    expect(found.map((match) => match.rawValue)).toEqual([citationCode, bibliographyCode]);
});

it("leaves a paragraph that only mentions Zotero", async () => {
    useDocument({ body: ["ADDIN ZOTERO_ITEM is how Zotero marks a field {see the manual}, as here."], footnotes: [] });

    const found = await new CitationDocService("ZOTERO_ITEM", "CSL_CITATION", "ZOTERO_BIBL", "CSL_BIBLIOGRAPHY").scanForBrokenFields();

    expect(found).toHaveLength(0);
});

/**
 * A paragraph of these runs; tells what was selected in it.
 * @param {Array<string>} runs - their texts
 */
function paragraphOf(runs) {
    const selections = /** @type {Array<string>} */ ([]);
    /** @param {number} start @param {number} end */
    const range = (start, end) => ({
        start: start,
        end: end,
        ExpandTo: (/** @type {{start: number, end: number}} */ other) =>
            range(Math.min(start, other.start), Math.max(end, other.end)),
        Select: () => selections.push(runs.slice(start, end + 1).join("")) > 0,
    });
    return {
        selections: selections,
        GetElementsCount: () => runs.length,
        GetElement: (/** @type {number} */ index) => ({
            GetClassType: () => "run",
            GetText: () => runs[index],
            GetRange: () => range(index, index),
        }),
        Select: () => selections.push("the whole paragraph") > 0,
    };
}

// Selected with its end, the paragraph joined the next one, and a note lost
// its number.
it.each([
    ["in one run", [citationCode]],
    ["in several runs", [citationCode.slice(0, 20), citationCode.slice(20, 40), citationCode.slice(40)]],
    // The number of a note is a run without a text, a space follows it.
    ["in a note", ["", " ", "", citationCode]],
])("replaces the text of a field %s, not its paragraph", async (name, runs) => {
    const paragraph = paragraphOf(runs);
    globalThis.Api = { CreateRun: () => ({}), GetDocument: () => ({ GetAllParagraphs: () => [paragraph] }) };
    window.Asc.plugin.callCommand = (fn, isClose, isCalc, callback) => callback(fn());
    const calls = /** @type {Array<string>} */ ([]);
    window.Asc.plugin.executeMethod = (method, args, callback) => {
        calls.push(method + ": " + paragraph.selections[paragraph.selections.length - 1]);
        if (callback) callback(null);
    };

    const service = new CitationDocService("ZOTERO_ITEM", "CSL_CITATION", "ZOTERO_BIBL", "CSL_BIBLIOGRAPHY");
    await service.repairBrokenField({ location: "body", index: 0 }, { FieldId: "", Value: citationCode, Content: "[1]" });

    expect(calls[0]).toBe("RemoveSelectedContent: " + citationCode);
    expect(calls.some((call) => call.startsWith("AddAddinField"))).toBe(true);
});
