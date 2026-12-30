// CitationService with real citeproc and styles, the document replaced.
// Each case was a regression of 1.2.x against 1.1.0.
import { describe, expect, it, vi } from "vitest";
import {
    bibliographyField,
    citationField,
    citationOf,
    item,
    makeService,
} from "../helpers/citation-service.js";
import { zoteroWordCitation } from "../fixtures/fields.js";
import { CslHtmlParser } from "@shared/services/csl-html-parser.js";

const alpha = item("ALPHA", { author: [{ family: "Alpha", given: "A." }], title: "First Book" });
const beta = item("BETA", { author: [{ family: "Beta", given: "B." }], title: "Second Book" });
const gamma = item("GAMMA", { author: [{ family: "Gamma", given: "C." }], title: "Third Book" });

/**
 * A citation the user edited by hand and chose to keep so: Zotero marks it
 * not to update, its text in the document no longer the formatted one.
 * @param {string} fieldId
 * @param {string} citationID
 * @param {Array<Object>} items
 */
function editedByHand(fieldId, citationID, items) {
    const field = citationField(fieldId, citationID, items, "(Alpha, my edit)");
    const data = citationOf(field);
    data.properties.plainCitation = "(Alpha, 2020)";
    data.properties.dontUpdate = true;
    field.Value = "ZOTERO_ITEM CSL_CITATION " + JSON.stringify(data);
    return field;
}

/**
 * A citation field as the document tells of the one at the cursor.
 * @param {{FieldId: string, Content: string, Value: string}} field
 */
function docCitation(field) {
    return /** @type {const} */ ({
        kind: "citation",
        id: field.FieldId,
        data: citationOf(field),
        text: field.Content,
        noteIndex: null,
        legacy: false,
    });
}

describe("bibliography", () => {
    it("keeps a URL a style puts in angle brackets", async () => {
        // As ISO-690 (numeric, Slovenčina) does: "Dostupné na internete: <URL>."
        const page = item("PAGE", {
            type: "webpage",
            author: [{ family: "Wruck", given: "W." }],
            title: "Data management strategies",
            URL: "https://academic.oup.com/bib/article-lookup/doi/10.1093/bib/bbs064",
        });
        const { service, doc } = makeService({
            styleId: "url-in-angle-brackets",
            format: "numeric",
            fields: [citationField("1", "c1", [page]), bibliographyField("9")],
        });

        await service.insertBibliography();

        const html = doc.written.find((field) => field.FieldId === "9").Content;
        const element = document.createElement("div");
        element.innerHTML = html;
        expect(element.textContent).toContain(
            "Available at: <https://academic.oup.com/bib/article-lookup/doi/10.1093/bib/bbs064>.",
        );
    });

    // A DOI with the characters citeproc encodes for an address.
    const sici = item("SICI", {
        type: "article-journal",
        author: [{ family: "Wiley", given: "A." }],
        title: "Old style DOI",
        DOI: "10.1002/(SICI)1097-4679(199901)55:1<1::AID-JCLP1>3.0.CO;2-Q",
    });
    const siciAddress = "https://doi.org/10.1002/(SICI)1097-4679(199901)55:1%3C1::AID-JCLP1%3E3.0.CO;2-Q";
    // citeproc escapes "&" for HTML before it builds the link.
    const ampersand = item("AMP", {
        type: "article-journal",
        author: [{ family: "Amp", given: "B." }],
        title: "DOI with an ampersand",
        DOI: "10.1000/a&b",
    });

    /**
     * The links of the bibliography the service writes.
     * @param {string} styleId
     * @param {string} format
     * @param {any} [cited] - the item cited, the SICI one if not given
     */
    async function bibliographyLinks(styleId, format, cited = sici) {
        const { service, doc } = makeService({
            styleId: styleId,
            format: format,
            fields: [citationField("1", "c1", [cited]), bibliographyField("9")],
        });
        await service.insertBibliography();
        const element = document.createElement("div");
        element.innerHTML = doc.written.find((field) => field.FieldId === "9").Content;
        const citation = doc.written.find((field) => field.FieldId === "1");
        return {
            links: Array.from(element.querySelectorAll("a")).map((link) => ({
                href: link.getAttribute("href"),
                text: link.textContent,
            })),
            citation: citation ? citation.Content : "",
        };
    }

    it("links a DOI written without its address once encoded, shown as it is", async () => {
        // IEEE: "doi: 10.1002/...". citeproc links it encoded twice.
        const { links } = await bibliographyLinks("ieee", "numeric");
        expect(links).toEqual([{ href: siciAddress, text: sici.itemData.DOI }]);
    });

    it("links a DOI written as an address by that address", async () => {
        // APA: "https://doi.org/10.1002/...".
        const { links } = await bibliographyLinks("apa", "author-date");
        expect(links).toEqual([{ href: siciAddress, text: siciAddress }]);
    });

    it("links a DOI with an ampersand by that DOI", async () => {
        const address = "https://doi.org/10.1000/a&b";
        const ieee = await bibliographyLinks("ieee", "numeric", ampersand);
        expect(ieee.links).toEqual([{ href: address, text: ampersand.itemData.DOI }]);
        const apa = await bibliographyLinks("apa", "author-date", ampersand);
        expect(apa.links).toEqual([{ href: address, text: address }]);
    });

    /** @param {string} doi */
    const withDoi = (doi) =>
        item("DOI", {
            type: "article-journal",
            author: [{ family: "Doe", given: "C." }],
            title: "DOI as the user keeps it",
            "container-title": "Journal",
            DOI: doi,
        });

    it.each([
        "https://doi.org/10.1000/xyz",
        "http://dx.doi.org/10.1000/xyz",
        "https://www.doi.org/10.1000/xyz",
        "doi.org/10.1000/xyz",
        "doi:10.1000/xyz",
        "DOI: https://doi.org/10.1000/xyz",
        " 10.1000/xyz ",
    ])("links a DOI kept as \"%s\" as one without an address", async (doi) => {
        const address = "https://doi.org/10.1000/xyz";
        const apa = await bibliographyLinks("apa", "author-date", withDoi(doi));
        expect(apa.links).toEqual([{ href: address, text: address }]);
        const ieee = await bibliographyLinks("ieee", "numeric", withDoi(doi));
        expect(ieee.links).toEqual([{ href: address, text: "10.1000/xyz" }]);
    });

    it("links a DOI kept as an encoded address once encoded", async () => {
        const doi = siciAddress.replace("https://doi.org", "http://dx.doi.org");
        const { links } = await bibliographyLinks("apa", "author-date", withDoi(doi));
        expect(links).toEqual([{ href: siciAddress, text: siciAddress }]);
    });

    it("links a short DOI", async () => {
        const { links } = await bibliographyLinks("apa", "author-date", withDoi("http://dx.doi.org/10/abc"));
        expect(links).toEqual([{ href: "https://doi.org/10/abc", text: "https://doi.org/10/abc" }]);
    });

    it("leaves an address of another site in the DOI field as it is", async () => {
        const address = "https://example.org/10.1000/xyz";
        const { links } = await bibliographyLinks("apa", "author-date", withDoi(address));
        expect(links).toEqual([{ href: address, text: address }]);
    });

    it("writes the address of a DOI once in a note, and keeps the DOI as the user has it", async () => {
        const doi = "http://dx.doi.org/10.1000/xyz";
        const { service, doc } = makeService({
            styleId: "chicago-notes-bibliography",
            format: "note",
            fields: [citationField("1", "c1", [withDoi(doi)])],
        });

        await service.updateCslItems(false);

        const note = doc.written.find((field) => field.FieldId === "1");
        expect(note.Content).toMatch(/, https:\/\/doi\.org\/10\.1000\/xyz\.$/);
        expect(citationOf(note).citationItems[0].itemData.DOI).toBe(doi);
    });

    it("leaves the citations without links", async () => {
        const { citation } = await bibliographyLinks("ieee", "numeric");
        expect(citation).not.toContain("<a");
    });

    it("lists a citation that came into the document since the last action", async () => {
        const { service, doc } = makeService({
            styleId: "apa",
            format: "author-date",
            fields: [citationField("1", "c1", [alpha]), bibliographyField("9")],
        });
        // An action of the plugin while only Alpha was cited.
        await service.updateCslItems(false);
        // Beta then came in by paste, or from a co-author.
        doc.fields = [
            citationField("1", "c1", [alpha]),
            citationField("2", "c2", [beta]),
            bibliographyField("9"),
        ];
        doc.written = [];

        await service.insertBibliography();

        const bibliography = doc.written.find((field) => field.FieldId === "9");
        expect(bibliography.Content).toContain("Alpha");
        expect(bibliography.Content).toContain("Beta");
    });

    it("keeps the edits made with Zotero's bibliography editor in Word", async () => {
        const uri = (/** @type {string} */ key) => "http://zotero.org/users/1/items/" + key;
        const { service, doc } = makeService({
            styleId: "apa",
            format: "author-date",
            fields: [
                citationField("1", "c1", [alpha]),
                citationField("2", "c2", [beta]),
                bibliographyField("9", {
                    uncited: [[uri("DELTA")]],
                    omitted: [[uri("BETA")]],
                    custom: [[[uri("ALPHA")], "{\\rtf Alpha, A. {\\i Rewritten by hand}.}"]],
                }),
            ],
            zoteroItems: {
                DELTA: { id: "1/DELTA", type: "book", title: "Listed Without Citation", author: [{ family: "Delta", given: "D." }], issued: { "date-parts": [[2019]] } },
            },
        });

        await service.insertBibliography();

        const bibliography = doc.written.find((field) => field.FieldId === "9").Content;
        expect(bibliography).toContain("<i>Rewritten by hand</i>");
        expect(bibliography).not.toContain("First Book");
        expect(bibliography).not.toContain("Beta");
        expect(bibliography).toContain("Delta");
    });
    it("keeps those edits for citations an earlier version took from the web API", async () => {
        // Such a citation names its item only by the item's page on zotero.org.
        const page = (/** @type {Object} */ source) =>
            Object.assign({}, source, { uris: ["https://www.zotero.org/someone/items/" + source.id] });
        const uri = (/** @type {string} */ key) => "http://zotero.org/users/123/items/" + key;
        const { service, doc } = makeService({
            styleId: "apa",
            format: "author-date",
            fields: [
                citationField("1", "c1", [page(alpha)]),
                citationField("2", "c2", [page(beta)]),
                bibliographyField("9", {
                    uncited: [],
                    omitted: [[uri("BETA")]],
                    custom: [[[uri("ALPHA")], "CUSTOM <b>bold</b> end"]],
                }),
            ],
        });

        await service.insertBibliography();

        const bibliography = doc.written.find((field) => field.FieldId === "9").Content;
        expect(bibliography).toContain("CUSTOM <b>bold</b> end");
        expect(bibliography).not.toContain("First Book");
        expect(bibliography).not.toContain("Beta");
    });
});

describe("a style without a bibliography", () => {
    it("updates the citations and keeps the place of the bibliography", async () => {
        const { service, doc } = makeService({
            styleId: "no-bibliography",
            format: "author-date",
            fields: [citationField("1", "c1", [alpha], "(Alpha, 2020)"), bibliographyField("9")],
        });
        // Emptied by the document each time a bibliography is written.
        window.Asc.scope.bibStyle = null;

        await service.updateCslItems(true);

        expect(doc.written.map((field) => [field.FieldId, field.Content])).toEqual([
            ["1", "[First Book]"],
            ["9", "{Bibliography}"],
        ]);
        // Without it the document stops halfway, the old bibliography removed.
        expect(window.Asc.scope.bibStyle).toEqual({});
        expect(window.__shownWindows).toHaveLength(1);
    });

    it("puts no bibliography where there was none", async () => {
        const { service, doc } = makeService({
            styleId: "no-bibliography",
            format: "author-date",
            fields: [citationField("1", "c1", [alpha])],
        });

        await expect(service.insertBibliography()).rejects.toMatch("does not describe the bibliography");

        expect(doc.written).toEqual([]);
    });
});

describe("a document whose citations cannot be read", () => {
    it("keeps its bibliography rather than emptying it", async () => {
        const { service, doc } = makeService({
            styleId: "apa",
            format: "author-date",
            fields: [
                { FieldId: "1", Content: "(Alpha, 2020)", Value: "ZOTERO_ITEM CSL_CITATION {broken" },
                bibliographyField("9"),
            ],
        });

        await service.updateCslItems(false);

        expect(doc.written.find((field) => field.FieldId === "9")).toBeUndefined();
    });

    it("empties the bibliography of a document with no citations", async () => {
        const { service, doc } = makeService({
            styleId: "apa",
            format: "author-date",
            fields: [bibliographyField("9")],
        });

        await service.updateCslItems(false);

        expect(doc.written.find((field) => field.FieldId === "9")).toBeDefined();
    });
});

describe("note styles", () => {
    it("refers back to the note a source was first cited in", async () => {
        // Note 1 holds Beta and Gamma, note 2 Alpha, note 3 Beta, note 4
        // Alpha: counting citations would give Alpha's first note as 3.
        const { service, doc } = makeService({
            styleId: "supra-test",
            format: "note",
            fields: [
                citationField("1", "c1", [beta]),
                citationField("2", "c2", [gamma]),
                citationField("3", "c3", [alpha]),
                citationField("4", "c4", [beta]),
                citationField("5", "c5", [alpha]),
            ],
            noteNumbers: [1, 1, 2, 3, 4],
        });

        await service.updateCslItemsInNotes("footnotes");

        const text = Object.fromEntries(doc.written.map((field) => [field.FieldId, field.Content]));
        expect(text["4"]).toBe("Beta (n 1)");
        expect(text["5"]).toBe("Alpha (n 2)");
        expect(citationOf(doc.written.find((field) => field.FieldId === "5")).properties.noteIndex).toBe(4);
    });

    it.each([undefined, { keepFormatting: true }])("moves citations found in notes of the other kind, whose text stays the same: %o", async (options) => {
        const { service, doc } = makeService({
            styleId: "supra-test",
            format: "note",
            fields: [citationField("1", "c1", [alpha]), citationField("2", "c2", [beta])],
            noteNumbers: [1, 2],
        });
        await service.updateCslItemsInNotes("footnotes");
        doc.fields = doc.written.reverse();
        doc.written = [];

        doc.notesStyle = "footnotes";
        await service.updateCslItemsInNotes("footnotes", options);
        expect(doc.written).toEqual([]);

        doc.notesStyle = "endnotes";
        await service.updateCslItemsInNotes("footnotes", options);
        expect(doc.written.map((field) => field.Content).sort()).toEqual(doc.fields.map((field) => field.Content).sort());
        expect(window.__shownWindows).toEqual([]);
    });

    it("records citations taken out of their notes as in no note", async () => {
        // Switched to an in-text style: the number of the note they were in
        // stayed in their data.
        const { service, doc } = makeService({
            styleId: "apa",
            format: "author-date",
            fields: [citationField("1", "c1", [alpha]), citationField("2", "c2", [beta])],
            noteNumbers: [1, 2],
        });

        await service.switchingBetweenNotesAndText();

        expect(doc.written.map((field) => citationOf(field).properties.noteIndex)).toEqual([0, 0]);
    });

    it("numbers citations in the text as the notes they are moved to", async () => {
        const { service, doc } = makeService({
            styleId: "supra-test",
            format: "note",
            fields: [
                citationField("1", "c1", [alpha]),
                citationField("2", "c2", [beta]),
                citationField("3", "c3", [alpha]),
            ],
            // Alpha in the text, Beta in note 1, Alpha again in the text.
            noteNumbers: [0, 1, 0],
        });

        await service.updateCslItemsInNotes("footnotes");

        const notes = doc.written.map((field) => citationOf(field).properties.noteIndex).sort();
        expect(notes).toEqual([1, 2, 3]);
        expect(doc.written.find((field) => field.FieldId === "3").Content).toBe("Alpha (n 1)");
    });
});

describe("inserting a citation", () => {
    /**
     * Puts into the document what was written to it.
     * @param {ReturnType<typeof makeService>["doc"]} doc
     */
    function applyWritten(doc) {
        doc.fields = doc.fields.map((/** @type {any} */ field) =>
            Object.assign({}, field, doc.written.find((written) => written.FieldId === field.FieldId)),
        );
        doc.written = [];
    }

    it("reads the document once, after the citation is in it", async () => {
        const { service, doc } = makeService({
            styleId: "ieee",
            format: "numeric",
            fields: [citationField("1", "c1", [alpha], "[1]"), citationField("2", "c2", [beta], "[2]")],
        });
        await service.updateCslItems(false);
        applyWritten(doc);
        doc.readings = 0;

        const { citationID } = await service.insertSelectedCitations({ GAMMA: gamma });
        expect(doc.readings).toBe(0);
        expect(doc.fields[2].Content).toBe("[3]");
        await service.updateCslItems(undefined, { insertedCitationID: citationID, keepFormatting: true });

        expect(doc.readings).toBe(1);
        expect(doc.written).toEqual([]);
    });

    it.each([
        ["author-date", undefined],
        ["note", false],
    ])("corrects the text made of a document changed since it was read, for %s", async (format, bOverwrite) => {
        const { service, doc } = makeService({
            styleId: "apa",
            format: /** @type {any} */ (format),
            fields: [citationField("1", "c1", [alpha]), citationField("2", "c2", [beta])],
        });
        await service.updateCslItems(false);
        // Taken out by the user, with nothing to tell the plugin so.
        doc.fields = [doc.fields[1]];
        doc.written = [];

        const alphaToo = item("ALPHA2", { author: [{ family: "Alpha", given: "A." }], title: "Another Book" });
        const { citationID } = await service.insertSelectedCitations({ ALPHA2: alphaToo });
        expect(doc.fields[1].Content).toBe("(Alpha, 2020a)");
        await service.updateCslItems(bOverwrite, { skipCitations: true, insertedCitationID: citationID });

        expect(doc.written.map((field) => field.Content)).toEqual(["(Alpha, 2020)"]);
    });

    it("writes only the data of the citations whose text stays", async () => {
        const { service, doc } = makeService({
            styleId: "supra-test",
            format: "note",
            fields: [
                citationField("1", "c1", [alpha]),
                citationField("2", "c2", [beta]),
                citationField("3", "c3", [alpha]),
                citationField("4", "c4", [beta]),
            ],
            noteNumbers: [1, 2, 3, 4],
        });
        await service.updateCslItems(false);
        applyWritten(doc);

        doc.cursor = 1;
        const { citationID } = await service.insertSelectedCitations({ GAMMA: gamma });
        doc.noteNumbers = [1, 2, 3, 4, 5];
        await service.updateCslItems(false, { insertedCitationID: citationID, keepFormatting: true });

        const written = Object.fromEntries(doc.written.map((field) => [field.FieldId, field]));
        expect(Object.keys(written).sort()).toEqual(["2", "3", "4", "inserted-4"]);
        // Only their notes have other numbers.
        ["2", "3", "inserted-4"].forEach((id) => expect(written[id]).not.toHaveProperty("Content"));
        expect(citationOf(written["2"]).properties.noteIndex).toBe(3);
        expect(citationOf(written["inserted-4"]).properties.noteIndex).toBe(2);
        // It refers to the note of the first one.
        expect(written["4"].Content).toBe("Beta (n 3)");
    });

    it("changes nothing in the citations after it in the text", async () => {
        const { service, doc } = makeService({
            styleId: "apa",
            format: "author-date",
            fields: [citationField("1", "c1", [alpha]), citationField("2", "c2", [beta])],
        });
        await service.updateCslItems(false);
        applyWritten(doc);

        doc.cursor = 0;
        const { citationID } = await service.insertSelectedCitations({ GAMMA: gamma });
        await service.updateCslItems(undefined, { insertedCitationID: citationID, keepFormatting: true });
        expect(doc.written).toEqual([]);

        // citeproc wrote their places into their data, and a refresh wrote
        // each of them again.
        await service.updateCslItems(false);
        expect(doc.written).toEqual([]);
    });

    it("does not write it again for the number of its place alone", async () => {
        const { service, doc } = makeService({ styleId: "apa", format: "author-date", fields: [] });

        const { citationID } = await service.insertSelectedCitations({ ALPHA: alpha });
        // Put into a note of the user's.
        doc.noteNumbers = [1];
        await service.updateCslItems(undefined, { insertedCitationID: citationID, keepFormatting: true });

        expect(doc.written).toEqual([]);
    });

    it("leaves a refresh to write the text again, for its formatting", async () => {
        const { service, doc } = makeService({
            styleId: "supra-test",
            format: "note",
            fields: [citationField("1", "c1", [alpha])],
            noteNumbers: [1],
        });
        await service.updateCslItems(false);
        applyWritten(doc);

        // A note put before it by the user.
        doc.noteNumbers = [2];
        await service.updateCslItems(false);

        expect(doc.written.map((field) => field.Content)).toEqual([doc.fields[0].Content]);
    });
});

describe("inserting with the other citations not updated", () => {
    it("formats the new citation where it is in the document", async () => {
        // [1] and [2] are in the text; the new citation went between them.
        const { service, doc } = makeService({
            styleId: "ieee",
            format: "numeric",
            fields: [
                citationField("1", "c1", [alpha], "[1]"),
                citationField("9", "cNew", [gamma], "[3]"),
                citationField("2", "c2", [beta], "[2]"),
            ],
        });

        await service.updateCslItems(undefined, {
            skipCitations: true,
            insertedCitationID: "cNew",
        });

        expect(doc.written.map((field) => field.FieldId)).toEqual(["9"]);
        expect(doc.written[0].Content).toBe("[2]");
    });
});

describe("field data", () => {
    it("rewrites a field of Zotero for Word without losing what it says", async () => {
        const word = zoteroWordCitation;
        const { service, doc } = makeService({
            styleId: "apa",
            format: "author-date",
            fields: [{
                FieldId: "1",
                Content: word.properties.plainCitation,
                Value: "ZOTERO_ITEM CSL_CITATION " + JSON.stringify(word),
            }],
        });

        await service.updateCslItems(false);

        const written = citationOf(doc.written[0]);
        expect(doc.written[0].Content).toContain("see Smith");
        expect(doc.written[0].Content).toContain("p. 15");
        expect(doc.written[0].Content).not.toContain("Doe");
        expect(written.citationItems.map((/** @type {any} */ i) => [i.locator, i.label, i.prefix, i.suffix, i["suppress-author"], i.uris])).toEqual(
            word.citationItems.map((i) => [i.locator, i.label, i.prefix, i.suffix, i["suppress-author"], i.uris]),
        );
    });

    it.each([
        ["apa", "author-date"],
        ["ieee", "numeric"],
        ["chicago-notes-bibliography", "note"],
    ])("keeps a source cited twice for two pages: %s", async (styleId, format) => {
        const pages = [{ locator: "5", label: "page" }, { locator: "30", label: "page" }];
        const { service, doc } = makeService({
            styleId: styleId,
            format: /** @type {"numeric"|"note"|"author-date"} */ (format),
            fields: [citationField("1", "c1", pages.map((page) => Object.assign({}, alpha, page)))],
        });

        await service.updateCslItems(true);

        const [written] = doc.written;
        expect(written.Content).toMatch(/\b5\b.*\b30\b/);
        expect(citationOf(written).citationItems.map((/** @type {any} */ i) => [i.id, i.locator])).toEqual([
            ["ALPHA", "5"],
            ["ALPHA", "30"],
        ]);
    });

    it("keeps the version and the abstract a style does not print", async () => {
        const program = item("PROG", {
            type: "software",
            title: "Toolkit",
            author: [{ family: "Coder", given: "C." }],
            version: "3.1",
            abstract: "A toolkit.",
        });
        const { service, doc } = makeService({
            styleId: "ieee",
            format: "numeric",
            fields: [citationField("1", "c1", [program])],
        });

        await service.updateCslItems(true);

        const itemData = citationOf(doc.written[0]).citationItems[0].itemData;
        expect(itemData.version).toBe("3.1");
        expect(itemData.abstract).toBe("A toolkit.");
    });
});

describe("a bibliography entry rewritten in Google Docs", () => {
    it("is pasted with its formatting but no other style", async () => {
        const uri = (/** @type {string} */ key) => "http://zotero.org/users/1/items/" + key;
        const { service, doc } = makeService({
            styleId: "apa",
            format: "author-date",
            fields: [
                citationField("1", "c1", [alpha]),
                bibliographyField("9", {
                    custom: [[[uri("ALPHA")], 'CUSTOM <span style="font-size:72pt;color:red">BIG</span> <b>bold</b> <img src=x onerror="alert(1)"> end']],
                }),
            ],
        });

        await service.insertBibliography();

        // Cleaned as the document service does before it pastes the HTML.
        const pasted = CslHtmlParser.purifyHtml(doc.written.find((field) => field.FieldId === "9").Content);
        expect(pasted).toContain("<b>bold</b>");
        expect(pasted).toContain("<span>BIG</span>");
        expect(pasted).not.toMatch(/font-size|color|<img|onerror/);
    });
});

describe("refresh", () => {
    it("re-reads a source an earlier version took from the web API", async () => {
        // Such a citation names its item only by the item's page on zotero.org.
        const old = Object.assign({}, alpha, { uris: ["https://www.zotero.org/someone/items/ALPHA"] });
        const { service, doc } = makeService({
            styleId: "apa",
            format: "author-date",
            fields: [citationField("1", "c1", [old]), bibliographyField("9")],
            zoteroItems: {
                ALPHA: { id: "123/ALPHA", type: "book", title: "Renamed in Zotero", author: [{ family: "Alpha", given: "A." }], issued: { "date-parts": [[2020]] } },
            },
        });

        await service.updateCslItems(true, { refreshItems: true });

        const bibliography = doc.written.find((field) => field.FieldId === "9").Content;
        expect(bibliography).toContain("Renamed in Zotero");
        // Named now as Zotero in Word knows it.
        const citation = citationOf(doc.written.find((field) => field.FieldId === "1"));
        expect(citation.citationItems[0].uris).toContain("http://zotero.org/users/1/items/ALPHA");
    });

    it("takes the sources fetched ahead of it, their notes not asked for then", async () => {
        // To tell the notes the cursor is moved: outside of an action, the
        // view would go with it.
        const zoteroItems = {
            ALPHA: Object.assign({}, alpha.itemData, { title: "Renamed in Zotero" }),
        };
        const { service, doc } = makeService({
            styleId: "apa",
            format: "author-date",
            fields: [citationField("1", "c1", [alpha]), bibliographyField("9")],
            zoteroItems: zoteroItems,
        });

        await service.prefetchCitedItems();
        expect(doc.noteReadings).toBe(0);
        Reflect.deleteProperty(zoteroItems, "ALPHA");
        await service.updateCslItems(true, { refreshItems: true });

        expect(doc.written.find((field) => field.FieldId === "9").Content).toContain("Renamed in Zotero");
    });
});

describe("speed", () => {
    it("formats all citations of a refresh in one pass of citeproc", async () => {
        // Rebuilt for each citation in turn, the work grew with the square
        // of their number: minutes for a few hundred notes.
        const fields = [];
        for (let i = 0; i < 30; i++) {
            fields.push(citationField(String(i + 1), "c" + i, [i % 2 ? alpha : beta]));
        }
        const { service, doc } = makeService({ styleId: "ieee", format: "numeric", fields });
        const rebuild = vi.spyOn(CSL.Engine.prototype, "rebuildProcessorState");

        await service.updateCslItems(true);

        expect(doc.written).toHaveLength(30);
        expect(rebuild).toHaveBeenCalledTimes(1);
        rebuild.mockRestore();
    });
});

describe("styles", () => {
    it("formats with AMA, whose layout crashed the XML DOM path", async () => {
        const { service, doc } = makeService({
            styleId: "american-medical-association",
            format: "numeric",
            fields: [citationField("1", "c1", [alpha])],
        });

        await service.updateCslItems(true);

        expect(doc.written[0].Content).toMatch(/1/);
    });
});

describe("sources cited with Zotero in Word", () => {
    /**
     * The source as Zotero in Word writes it: with an id of that computer.
     * @param {{id: string, uris: Array<string>, itemData: Object}} source
     * @param {number | string} id
     */
    const inWord = (source, id) => ({ ...source, id: id, itemData: { ...source.itemData, id: id } });
    const bibliography = bibliographyField("9");
    /**
     * @param {Array<Object>} written
     * @param {string} fieldId
     */
    const textOf = (written, fieldId) => {
        const element = document.createElement("div");
        element.innerHTML = written.find((field) => field.FieldId === fieldId).Content;
        return element.textContent;
    };

    it.each([
        ["with the plugin", inWord(alpha, 12), alpha],
        ["in Word on another computer", inWord(alpha, 12), inWord(alpha, 77)],
        ["in Word where the library does not have it", inWord(alpha, "a8zDCWkA/VRxkGzMU"), alpha],
    ])("are one source when cited again %s", async (_where, first, second) => {
        const { service, doc } = makeService({
            styleId: "apa",
            format: "author-date",
            fields: [citationField("1", "c1", [first]), citationField("2", "c2", [second]), bibliography],
        });

        await service.updateCslItems(true);

        expect(textOf(doc.written, "1")).toBe("(Alpha, 2020)");
        expect(textOf(doc.written, "2")).toBe("(Alpha, 2020)");
        expect(textOf(doc.written, "9").match(/First Book/g)).toHaveLength(1);
    });

    it("are two sources when two computers gave them one number", async () => {
        const { service, doc } = makeService({
            styleId: "apa",
            format: "author-date",
            fields: [
                citationField("1", "c1", [inWord(alpha, 12)]),
                citationField("2", "c2", [inWord(beta, 12)]),
                bibliography,
            ],
        });

        await service.updateCslItems(true);

        expect(textOf(doc.written, "1")).toBe("(Alpha, 2020)");
        expect(textOf(doc.written, "2")).toBe("(Beta, 2020)");
        expect(textOf(doc.written, "9")).toMatch(/First Book.*Second Book/s);
    });
});

describe("the style of a document from Word", () => {
    /** @param {string} styleId */
    const prefs = (styleId) =>
        '<data data-version="3" zotero-version="7.0.11"><session id="S"/>' +
        '<style id="http://www.zotero.org/styles/' + styleId + '" locale="en-US" hasBibliography="1" bibliographyStyleHasBeenSet="1"/>' +
        "<prefs/></data>";
    const repository = async (/** @type {string} */ id) => {
        if (id === "chicago-author-date") return { content: "<style/>" };
        throw "The style " + id + " was not found.";
    };

    it("takes a style it can have", async () => {
        const { preferences, stylesManager } = makeService({
            styleId: "apa",
            format: "author-date",
            fields: [],
            getStyle: repository,
            documentPrefs: prefs("chicago-author-date"),
        });

        const result = await preferences.load(/** @type {any} */ (stylesManager));

        expect(stylesManager.getLastUsedStyleId()).toBe("chicago-author-date");
        expect(result.unavailableStyle).toBe(false);
    });

    it("keeps the user's style, and tells it, for one it cannot have", async () => {
        const { preferences, stylesManager } = makeService({
            styleId: "apa",
            format: "author-date",
            fields: [],
            getStyle: repository,
            documentPrefs: prefs("apa-modified"),
        });

        const result = await preferences.load(/** @type {any} */ (stylesManager));

        expect(stylesManager.getLastUsedStyleId()).toBe("apa");
        // The caller shows the warning.
        expect(result.unavailableStyle).toBe(true);
        expect(window.__shownWindows).toHaveLength(0);
    });
});

describe("the style of a document changed by Undo", () => {
    /** @param {string} styleId */
    const prefs = (styleId) =>
        '<data data-version="3" zotero-version="5.0.96">' +
        '<style id="http://www.zotero.org/styles/' + styleId + '" locale="en-US" hasBibliography="1" bibliographyStyleHasBeenSet="0"/>' +
        "<prefs/></data>";
    const repository = async () => ({ content: "<style/>" });

    it("is taken up when the document's preferences change", async () => {
        const options = {
            styleId: "apa",
            format: /** @type {"author-date"} */ ("author-date"),
            fields: [],
            getStyle: repository,
            documentPrefs: prefs("apa"),
        };
        const { preferences, stylesManager } = makeService(options);
        await preferences.load(/** @type {any} */ (stylesManager));
        // The user chose another style here; Undo then put back the
        // preferences the document had.
        await stylesManager.getStyle("ieee");

        expect(await preferences.haveChanged()).toBe(false);

        options.documentPrefs = prefs("chicago-author-date");
        expect(await preferences.haveChanged()).toBe(true);
        await preferences.load(/** @type {any} */ (stylesManager));
        expect(stylesManager.getLastUsedStyleId()).toBe("chicago-author-date");
        expect(await preferences.haveChanged()).toBe(false);
    });

    it("is not taken up again after the plugin wrote it", async () => {
        const options = {
            styleId: "apa",
            format: /** @type {"author-date"} */ ("author-date"),
            fields: [],
            getStyle: repository,
            documentPrefs: prefs("apa"),
        };
        const { preferences, stylesManager } = makeService(options);
        await preferences.load(/** @type {any} */ (stylesManager));

        await stylesManager.getStyle("ieee");
        await preferences.save(/** @type {any} */ (stylesManager), "en-US");

        expect(options.documentPrefs).toContain("/styles/ieee");
        expect(await preferences.haveChanged()).toBe(false);
    });

    it("leaves the plugin's style for a document without preferences", async () => {
        const options = {
            styleId: "apa",
            format: /** @type {"author-date"} */ ("author-date"),
            fields: [],
            getStyle: repository,
            documentPrefs: prefs("ieee"),
        };
        const { preferences, stylesManager } = makeService(options);
        await preferences.load(/** @type {any} */ (stylesManager));
        await stylesManager.getStyle("apa");

        // Undo took back the first preferences ever written to it.
        options.documentPrefs = "";
        expect(await preferences.haveChanged()).toBe(true);
        await preferences.load(/** @type {any} */ (stylesManager));
        expect(stylesManager.getLastUsedStyleId()).toBe("apa");
        expect(await preferences.haveChanged()).toBe(false);
    });
});

describe("the citation edit window", () => {
    /**
     * A window that answers "Save" with `reply`: the edited data, or null
     * for none edited.
     * @param {any} reply
     */
    function windowReplying(reply) {
        window.Asc.PluginWindow = function () {
            /** @type {Object<string, Function>} */
            const events = {};
            this.show = () => {};
            this.close = () => {};
            this.attachEvent = (/** @type {string} */ name, /** @type {Function} */ fn) => (events[name] = fn);
            this.command = () => events.onSaveFields(reply);
        };
    }

    /** @param {number} buttonId */
    async function press(buttonId) {
        await vi.waitFor(() => expect(window.Asc.plugin.button).toBeTypeOf("function"));
        window.Asc.plugin.button(buttonId);
    }

    const added = { citationID: "c1", citationItems: [{ id: "ALPHA" }, { id: "BETA" }] };

    it("saves sources just added when nothing else is edited", async () => {
        windowReplying(null);
        const { service } = makeService({ styleId: "apa", format: "author-date", fields: [] });

        const shown = service.showEditCitationWindow(added, true);
        await press(0);

        expect(await shown).toBe(added);
    });

    it("saves nothing for a citation saved as it was", async () => {
        windowReplying(null);
        const { service } = makeService({ styleId: "apa", format: "author-date", fields: [] });

        const shown = service.showEditCitationWindow(added);
        await press(0);

        expect(await shown).toBe(null);
    });

    it("adds no source when cancelled", async () => {
        windowReplying(null);
        const { service } = makeService({ styleId: "apa", format: "author-date", fields: [] });

        const shown = service.showEditCitationWindow(added, true);
        await press(1);

        expect(await shown).toBe(null);
    });

    it("asks before it edits a citation edited by hand, and edits nothing on No", async () => {
        /** @type {Array<string>} */
        const opened = [];
        window.Asc.PluginWindow = function () {
            this.show = (/** @type {{url: string}} */ variation) => opened.push(variation.url);
            this.close = () => {};
            this.attachEvent = () => {};
            this.command = () => {};
        };
        const { service } = makeService({ styleId: "apa", format: "author-date", fields: [] });
        const data = citationOf(editedByHand("1", "c1", [alpha]));

        const shown = service.showEditCitationWindow(data);
        await press(1);

        expect(await shown).toBe(null);
        expect(opened).toEqual(["info-window.html"]);
    });

    it("writes a citation edited by hand saved as it was, giving up the edit", async () => {
        windowReplying(null);
        const { service } = makeService({ styleId: "apa", format: "author-date", fields: [] });
        const data = citationOf(editedByHand("1", "c1", [alpha]));

        const shown = service.showEditCitationWindow(data);
        await press(0);
        // Then "Save" in the edit window, open once the question is answered.
        await press(0);

        expect(await shown).toBe(data);
    });

    it("formats a citation edited by hand once it is edited", async () => {
        // A source added: before, nothing at all was written.
        const field = editedByHand("1", "c1", [alpha]);
        const { service, doc } = makeService({ styleId: "apa", format: "author-date", fields: [field] });
        const edited = citationOf(field);
        edited.citationItems.push(beta);

        await service.updateItem(docCitation(field), edited);

        expect(doc.written).toHaveLength(1);
        expect(doc.written[0].Content).toContain("Beta");
        expect(citationOf(doc.written[0]).properties).not.toHaveProperty("dontUpdate");
    });
});

describe("a citation copied in the document", () => {
    // The editor copies the data with the citation, its citationID too.
    const original = citationField("1", "c1", [alpha], "(Alpha, 2020)");
    const copied = citationField("2", "c1", [alpha], "(Alpha, 2020)");

    it("is written when it is edited, not the original", async () => {
        const { service, doc } = makeService({ styleId: "apa", format: "author-date", fields: [original, copied] });
        const edited = citationOf(copied);
        Object.assign(edited.citationItems[0], { locator: "15", label: "page" });

        await service.updateItem(docCitation(copied), edited);

        expect(doc.written.map((field) => field.FieldId)).toEqual(["2"]);
        expect(doc.written[0].Content).toContain("p. 15");
        expect(citationOf(doc.written[0]).citationID).not.toBe("c1");
    });

    it("leaves the original its citationID when that is edited", async () => {
        const { service, doc } = makeService({ styleId: "apa", format: "author-date", fields: [original, copied] });
        const edited = citationOf(original);
        Object.assign(edited.citationItems[0], { locator: "15", label: "page" });

        await service.updateItem(docCitation(original), edited);

        expect(doc.written.map((field) => field.FieldId)).toEqual(["1"]);
        expect(citationOf(doc.written[0]).citationID).toBe("c1");
    });

    it("takes the sources added to it", async () => {
        // The copy was edited since: it has a page of its own.
        const copy = citationField("2", "c1", [{ ...alpha, locator: "15", label: "page" }], "(Alpha, 2020, p. 15)");
        const { service, doc } = makeService({ styleId: "apa", format: "author-date", fields: [original, copy] });
        const current = docCitation(copy);

        const data = await service.insertSelectedCitationsToCurrent({ BETA: beta }, current);
        await service.updateItem(current, data);

        expect(doc.written.map((field) => field.FieldId)).toEqual(["2"]);
        expect(doc.written[0].Content).toContain("p. 15");
        expect(doc.written[0].Content).toContain("Beta");
    });
});

describe("citations edited by hand when the settings change", () => {
    it("are counted", async () => {
        const { service } = makeService({
            styleId: "apa",
            format: "author-date",
            fields: [editedByHand("1", "c1", [alpha]), citationField("2", "c2", [beta])],
        });

        expect(await service.countManualEdits()).toBe(1);
    });

    it("keep their text unless their edits are given up", async () => {
        const { service, doc } = makeService({
            styleId: "apa",
            format: "author-date",
            fields: [editedByHand("1", "c1", [alpha])],
        });

        await service.updateCslItems(true);
        expect(doc.written).toEqual([]);

        await service.updateCslItems(true, { discardManualEdits: true });
        expect(doc.written).toHaveLength(1);
        expect(doc.written[0].Content).toBe("(Alpha, 2020)");
        expect(citationOf(doc.written[0]).properties).not.toHaveProperty("dontUpdate");
    });

    it("are formatted in notes without being asked about again", async () => {
        const { service, doc } = makeService({
            styleId: "supra-test",
            format: "note",
            fields: [editedByHand("1", "c1", [alpha])],
            noteNumbers: [1],
        });

        await service.updateCslItemsInNotes("footnotes", { discardManualEdits: true });

        expect(window.__shownWindows).toEqual([]);
        expect(doc.written).toHaveLength(1);
        expect(citationOf(doc.written[0]).properties).not.toHaveProperty("dontUpdate");
    });

    it("move into notes together with the others, from the note a change of style left them in", async () => {
        // An in-text style kept the edited citation in its footnote; going
        // to endnotes with its edit given up, it moves with the others.
        const { service, doc } = makeService({
            styleId: "supra-test",
            format: "note",
            fields: [
                citationField("1", "c1", [alpha]),
                editedByHand("2", "c2", [beta]),
                citationField("3", "c3", [gamma]),
            ],
            noteNumbers: [0, 1, 0],
        });

        await service.switchingBetweenNotesAndText("endnotes", undefined, { discardManualEdits: true });

        // Each is moved from where it stands, not as if all were in the text.
        expect(doc.movedFromText).toEqual([]);
        const notes = Object.fromEntries(
            doc.written.map((field) => [field.FieldId, citationOf(field).properties.noteIndex]),
        );
        expect(notes).toEqual({ "1": 1, "2": 2, "3": 3 });
    });
});
