// What CitationService finds to link, with real citeproc and styles.
import { describe, expect, it, vi } from "vitest";
import { bibliographyField, citationField, item, makeService } from "../helpers/citation-service.js";

const alpha = item("ALPHA", { author: [{ family: "Alpha", given: "A." }], title: "First Book" });
const beta = item("BETA", { author: [{ family: "Beta", given: "B." }], title: "Second Book" });

/**
 * @param {string} styleId
 * @param {"numeric"|"note"|"author-date"} format
 * @param {Array<Object>} citations - citation fields
 * @param {Object} [edits]
 * @param {Array<number>} [noteNumbers] - of the citations; in order by default
 */
async function linked(styleId, format, citations, edits, noteNumbers) {
    const { service, doc } = makeService({
        styleId: styleId,
        format: format,
        shouldLinkCitations: true,
        fields: [...citations, bibliographyField("9", edits)],
        noteNumbers: format === "note" ? noteNumbers || citations.map((_, i) => i + 1) : undefined,
    });
    // What the document reads once it is updated.
    await (format === "note" ? service.updateCslItemsInNotes("footnotes") : service.updateCslItems(true));
    doc.written.forEach((written) => {
        const field = /** @type {any} */ (doc.fields.find((f) => /** @type {any} */ (f).FieldId === written.FieldId));
        const element = document.createElement("div");
        element.innerHTML = written.Content;
        field.Value = written.Value;
        field.Content = element.textContent;
    });
    /** @type {any} */
    let given;
    doc.onLink = (/** @type {any} */ citations, /** @type {any} */ bibliography, /** @type {any} */ entries) => {
        given = { citations, bibliography, entries };
    };
    await service.updateCitationLinks();
    return {
        parts: given.citations.map((/** @type {any} */ c) =>
            c.sources.map((/** @type {any} */ s) => [s.itemId, c.text.slice(s.start, s.end)]),
        ),
        entries: given.entries,
        bibliography: given.bibliography,
    };
}

describe("updateCitationLinks", () => {
    it("tells the sources of author-date citations", async () => {
        const { parts, entries, bibliography } = await linked("apa", "author-date", [
            citationField("1", "c1", [alpha, beta]),
            citationField("2", "c2", [beta]),
        ]);
        expect(parts).toEqual([[["ALPHA", "Alpha, 2020"], ["BETA", "Beta, 2020"]], [["BETA", "Beta, 2020"]]]);
        expect(bibliography.id).toBe("9");
        expect(entries.map((/** @type {any} */ e) => e.itemIds)).toEqual([["ALPHA"], ["BETA"]]);
        expect(entries[0].text).toContain("First Book");
    });

    it("tells the sources of numbers", async () => {
        const { parts } = await linked("ieee", "numeric", [
            citationField("1", "c1", [beta]),
            citationField("2", "c2", [beta, alpha]),
        ]);
        expect(parts).toEqual([[["BETA", "[1]"]], [["BETA", "[1]"], ["ALPHA", "[2]"]]]);
    });

    it.each([
        ["apa", "author-date"],
        ["ieee", "numeric"],
        ["chicago-notes-bibliography", "note"],
    ])("tells a source cited twice in a citation: %s", async (styleId, format) => {
        const { parts } = await linked(styleId, /** @type {"numeric"|"note"|"author-date"} */ (format), [
            citationField("1", "c1", [
                Object.assign({}, alpha, { locator: "5", label: "page" }),
                Object.assign({}, alpha, { locator: "30", label: "page" }),
            ]),
        ]);
        expect(parts[0].map((/** @type {any} */ s) => s[0])).toEqual(["ALPHA", "ALPHA"]);
        expect(parts[0][0][1]).toContain("5");
        expect(parts[0][1][1]).toContain("30");
    });

    it("tells the sources of notes, a short form included", async () => {
        const { parts } = await linked("chicago-notes-bibliography", "note", [
            citationField("1", "c1", [alpha]),
            citationField("2", "c2", [beta]),
            citationField("3", "c3", [alpha]),
        ]);
        expect(parts.map((/** @type {any} */ p) => p.map((/** @type {any} */ s) => s[0]))).toEqual([["ALPHA"], ["BETA"], ["ALPHA"]]);
    });

    // The number of a note is told from its text and may not be found.
    it("tells a short form whose note is not found", async () => {
        const { parts } = await linked(
            "chicago-notes-bibliography",
            "note",
            [citationField("1", "c1", [alpha]), citationField("2", "c2", [alpha, beta])],
            undefined,
            [7, 0],
        );
        expect(parts[1]).toEqual([
            ["ALPHA", "Alpha, First Book"],
            ["BETA", expect.stringContaining("Second Book")],
        ]);
    });

    it("lists no entry left out of the bibliography", async () => {
        const { entries } = await linked(
            "apa",
            "author-date",
            [citationField("1", "c1", [alpha, beta])],
            { omitted: [beta.uris] },
        );
        expect(entries.map((/** @type {any} */ e) => e.itemIds)).toEqual([["ALPHA"]]);
    });

    it.each([
        ["neither wanted nor there", false, false, 0],
        ["wanted", true, false, 1],
        ["there already, as made by a co-author", false, true, 1],
    ])("links that are %s", async (_, isWanted, hasLinks, expected) => {
        const { service, doc } = makeService({
            styleId: "apa",
            format: "author-date",
            shouldLinkCitations: isWanted,
            fields: [citationField("1", "c1", [alpha]), bibliographyField("9")],
        });
        doc.hasLinks = hasLinks;
        doc.onLink = vi.fn();
        await service.updateCitationLinks();
        expect(doc.onLink).toHaveBeenCalledTimes(expected);
    });

    it("leaves the document as written when linking fails", async () => {
        const { service, doc } = makeService({
            styleId: "apa",
            format: "author-date",
            shouldLinkCitations: true,
            fields: [citationField("1", "c1", [alpha]), bibliographyField("9")],
        });
        const logged = vi.spyOn(console, "error").mockImplementation(() => {});
        doc.onLink = () => {
            throw new Error("no editor");
        };
        await service.updateCitationLinks();
        expect(logged).toHaveBeenCalled();
        logged.mockRestore();
    });

    it("goes on when the links cannot be taken out", async () => {
        const { service, doc } = makeService({ styleId: "apa", format: "author-date", fields: [] });
        const logged = vi.spyOn(console, "error").mockImplementation(() => {});
        doc.onUnlink = () => {
            throw new Error("no editor");
        };
        await service.unlinkCitations();
        expect(logged).toHaveBeenCalled();
        logged.mockRestore();
    });

    it("leaves the citations formatted as before", async () => {
        const { service, doc } = makeService({
            styleId: "apa",
            format: "author-date",
            shouldLinkCitations: true,
            fields: [citationField("1", "c1", [alpha, beta]), bibliographyField("9")],
        });
        await service.updateCitationLinks();
        await service.updateCslItems(true);
        expect(doc.written[0].Content).toBe("(Alpha, 2020; Beta, 2020)");
    });
});
