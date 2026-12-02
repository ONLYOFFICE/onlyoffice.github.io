import { describe, expect, it } from "vitest";
import { baseFormKeys, mergeEntries } from "../scripts/dictionaries.js";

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
