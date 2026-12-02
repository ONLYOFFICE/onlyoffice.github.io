import { describe, expect, it } from "vitest";
import { baseFormKeys } from "../scripts/dictionaries.js";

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
