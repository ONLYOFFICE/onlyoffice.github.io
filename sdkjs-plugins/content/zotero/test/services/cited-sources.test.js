// Where the sources of a citation stand in its text.
import { describe, expect, it } from "vitest";
import { locateSources } from "@shared/services/cited-sources.js";

/**
 * The parts of a text its sources are found at, by item.
 * @param {string} text
 * @param {Array<[string, string]>} sources - item id and text
 */
function found(text, sources) {
    return locateSources(
        text,
        sources.map(([itemId, sourceText]) => ({ itemId: itemId, text: sourceText })),
    ).map(({ itemId, start, end }) => [itemId, text.slice(start, end)]);
}

describe("locateSources", () => {
    it("finds each source of an author-date citation", () => {
        expect(found("(Adler, 2001; Brown, 2002, p. 5)", [["A", "Adler, 2001"], ["B", "Brown, 2002, p. 5"]])).toEqual([
            ["A", "Adler, 2001"],
            ["B", "Brown, 2002, p. 5"],
        ]);
    });

    it("takes a number with its own brackets, and not a part of a longer one", () => {
        expect(found("[12], [1], [2]", [["C", "12"], ["A", "1"], ["B", "2"]])).toEqual([
            ["C", "[12]"],
            ["A", "[1]"],
            ["B", "[2]"],
        ]);
        expect(found("[11,1]", [["A", "1"]])).toEqual([["A", "1"]]);
    });

    it("finds the ends of a range of numbers", () => {
        expect(found("[1–4]", [["A", "1"], ["D", "4"]])).toEqual([["A", "1"], ["D", "4"]]);
    });

    it("tells apart two sources that read the same", () => {
        const positions = locateSources("Ibid.; Ibid.", [
            { itemId: "A", text: "Ibid." },
            { itemId: "B", text: "Ibid." },
        ]);
        expect(positions.map(({ start }) => start)).toEqual([0, 7]);
    });

    it("finds a title whose full stop goes inside the quotes", () => {
        expect(found("Brown, “Second”; Cole, “Third.”", [["B", "Brown, “Second”"], ["C", "Cole, “Third”"]])).toEqual([
            ["B", "Brown, “Second”"],
            ["C", "Cole, “Third.”"],
        ]);
    });

    it("leaves out a source the user took out of the text", () => {
        expect(found("(see Brown, 2002)", [["A", "Adler, 2001"], ["B", "Brown, 2002"]])).toEqual([["B", "Brown, 2002"]]);
        expect(found("my own words", [["A", "1"], ["B", ""]])).toEqual([]);
    });
});
