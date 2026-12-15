import { describe, expect, it } from "vitest";
import { baseFormKeys, isBaseForm, mergeEntries, strippedPrefix } from "../scripts/dictionaries.js";

describe("isBaseForm", () => {
    it("keeps a stem that starts as the word does", () => {
        expect(isBaseForm("en", "houses", "house")).toBe(true);
        expect(isBaseForm("de", "häuser", "Haus")).toBe(true);
        expect(isBaseForm("ru", "домами", "дом")).toBe(true);
    });

    it("drops a stem made by taking a prefix off", () => {
        expect(strippedPrefix("promote", "mote")).toBe("pro");
        expect(isBaseForm("en", "promote", "mote")).toBe(false);
        expect(isBaseForm("en", "unhappy", "happy")).toBe(false);
        expect(isBaseForm("cs", "nedobrý", "dobrý")).toBe(false);
    });

    it("keeps an elided article and the inflecting prefixes of Arabic", () => {
        expect(isBaseForm("fr", "l'homme", "homme")).toBe(true);
        expect(isBaseForm("it", "dell'acqua", "acqua")).toBe(true);
        expect(isBaseForm("ar", "والبيت", "بيت")).toBe(true);
    });
});

describe("baseFormKeys", () => {
    it("is the stem alone for a language without endings", () => {
        expect(baseFormKeys("casas", "casa", [])).toEqual(["casa"]);
    });

    it("adds the endings to a bare root, the one the word goes on with first", () => {
        const endings = ["o", "a", "i", "e"];
        expect(baseFormKeys("belaj", "bel", endings)).toEqual(["bel", "bela", "belo", "beli", "bele"]);
        expect(baseFormKeys("abeloj", "abel", endings)).toEqual(["abel", "abelo", "abela", "abeli", "abele"]);
    });
});

describe("mergeEntries", () => {
    it("puts the meanings of the second thesaurus after the first's, once each", () => {
        const first = [
            { key: "فرح", word: "فرح", senses: ["(مصدر)|سُرُور|بَهْجَة", "(مصدر)|سُرُور|بَهْجَة"] },
            { key: "سهل", word: "سهل", senses: ["(صفة)|يسير"] },
        ];
        const second = [
            { key: "فرح", word: "فرح", senses: ["noun|سرور|ابتهاج"] },
            { key: "بيت", word: "بيت", senses: ["noun|منزل"] },
        ];
        expect(mergeEntries([first, second])).toEqual([
            { key: "فرح", word: "فرح", senses: ["(مصدر)|سُرُور|بَهْجَة", "noun|سرور|ابتهاج"] },
            { key: "سهل", word: "سهل", senses: ["(صفة)|يسير"] },
            { key: "بيت", word: "بيت", senses: ["noun|منزل"] },
        ]);
        expect(first[0].senses.length).toBe(2);
    });
});
