import { describe, expect, it } from "vitest";
import { decodeMyThes, encodingLabel, normalizeKey, parseSenses, readMyThes } from "../scripts/mythes.js";

/** @param {string} s */
function latin1Bytes(s) {
    return Uint8Array.from(Array.from(s), (c) => c.charCodeAt(0));
}

describe("encodingLabel", () => {
    it("maps MyThes and Hunspell names to TextDecoder labels", () => {
        expect(encodingLabel("ISO8859-1")).toBe("iso-8859-1");
        expect(encodingLabel("ISO-8859-2")).toBe("iso-8859-2");
        expect(encodingLabel("UTF-8")).toBe("utf-8");
        expect(encodingLabel("utf-8")).toBe("utf-8");
        expect(encodingLabel("KOI8-R")).toBe("koi8-r");
        expect(encodingLabel("microsoft-cp1251")).toBe("windows-1251");
    });
});

describe("decodeMyThes", () => {
    it("decodes by the encoding of the first line", () => {
        const text = decodeMyThes(latin1Bytes("ISO8859-1\nal\xed|1\n-|all\xe1\n"));
        expect(text.split("\n")[1]).toBe("alí|1");
    });

    it("skips a UTF-8 byte order mark", () => {
        const bytes = new TextEncoder().encode("﻿UTF-8\nдом|1\n(синоним)|здание\n");
        expect(decodeMyThes(bytes).startsWith("UTF-8\nдом")).toBe(true);
    });
});

describe("readMyThes", () => {
    it("reads entries and their meaning lines", () => {
        const text = "UTF-8\nHouse|2\n(noun)|home|dwelling\n(verb)|lodge\ncar|1\n-|auto\n";
        const entries = Array.from(readMyThes(text));
        expect(entries).toEqual([
            { key: "house", word: "House", senses: ["(noun)|home|dwelling", "(verb)|lodge"] },
            { key: "car", word: "car", senses: ["-|auto"] },
        ]);
    });

    it("skips an entry without a headword", () => {
        const text = "UTF-8\n|1\n-|nothing\nword|1\n-|term\n";
        expect(Array.from(readMyThes(text)).map((e) => e.key)).toEqual(["word"]);
    });
});

describe("parseSenses", () => {
    it("splits terms, notes and antonyms (English WordNet style)", () => {
        const senses = parseSenses({
            key: "good",
            word: "good",
            senses: ["(adj)|good|goodness (related term)|bad (antonym)|full (similar term)"],
        });
        expect(senses).toEqual([
            {
                label: "adj",
                synonyms: [
                    { text: "goodness", notes: ["related term"] },
                    { text: "full", notes: ["similar term"] },
                ],
                antonyms: [{ text: "bad", notes: [] }],
            },
        ]);
    });

    it("treats a whole antonym line as antonyms (Russian style)", () => {
        const senses = parseSenses({
            key: "ад",
            word: "ад",
            senses: ["(синоним)|преисподняя", "(антоним)|рай"],
        });
        expect(senses[0]).toEqual({ label: "синоним", synonyms: [{ text: "преисподняя", notes: [] }], antonyms: [] });
        expect(senses[1]).toEqual({ label: "", synonyms: [], antonyms: [{ text: "рай", notes: [] }] });
    });

    it("knows the Catalan antonym note", () => {
        const senses = parseSenses({
            key: "tard",
            word: "tard",
            senses: ["(adv)|tardanament|d'hora (antònim)"],
        });
        expect(senses[0].synonyms.map((t) => t.text)).toEqual(["tardanament"]);
        expect(senses[0].antonyms).toEqual([{ text: "d'hora", notes: [] }]);
    });

    it("keeps leading notes and drops terms that are only a note", () => {
        const senses = parseSenses({
            key: "абетка",
            word: "абетка",
            senses: ["|(див.) азбука", "-|(Jahreszahl)|anno (...) (feierlich)"],
        });
        expect(senses[0].synonyms).toEqual([{ text: "азбука", notes: ["див."] }]);
        expect(senses[1].label).toBe("");
        expect(senses[1].synonyms).toEqual([{ text: "anno", notes: ["...", "feierlich"] }]);
    });
});

describe("normalizeKey", () => {
    it("lower-cases and collapses spaces", () => {
        expect(normalizeKey("  New   York ")).toBe("new york");
    });

    it("drops Arabic vowel marks and the tatweel", () => {
        expect(normalizeKey("تحابّ")).toBe("تحاب");
        expect(normalizeKey("كَبِيــر")).toBe("كبير");
    });
});
