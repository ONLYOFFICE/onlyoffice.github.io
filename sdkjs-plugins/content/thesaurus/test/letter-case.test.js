import { describe, expect, it } from "vitest";
import { matchCase } from "../scripts/letter-case.js";

describe("matchCase", () => {
    it("starts with a capital where the replaced word does", () => {
        expect(matchCase("Good", "great", "en")).toBe("Great");
        expect(matchCase("«Хороший", "добрый", "ru")).toBe("Добрый");
        expect(matchCase("Ich", "selbst", "de")).toBe("Selbst");
    });

    it("writes the term in capitals where the word is", () => {
        expect(matchCase("GOOD", "great", "en")).toBe("GREAT");
        expect(matchCase("NATO-based", "allied", "en")).toBe("Allied");
    });

    it("keeps the capitals of the term", () => {
        expect(matchCase("good", "Paris", "en")).toBe("Paris");
        expect(matchCase("gut", "Besitz", "de")).toBe("Besitz");
        expect(matchCase("iPhone", "phone", "en")).toBe("phone");
        expect(matchCase("good", "great", "en")).toBe("great");
    });

    it("leaves a single capital letter and scripts without case to the first rule", () => {
        expect(matchCase("I", "me", "en")).toBe("Me");
        expect(matchCase("美丽", "漂亮", "zh")).toBe("漂亮");
    });

    it("uses the capitals of the language", () => {
        expect(matchCase("İyi", "iyi", "tr")).toBe("İyi");
    });

    it("takes a language tag the browser does not know", () => {
        expect(matchCase("Good", "great", "zh-wikt_")).toBe("Great");
    });

    it("leaves the term as it is with nothing selected", () => {
        expect(matchCase("", "great", "en")).toBe("great");
        expect(matchCase("  ", "great", "en")).toBe("great");
    });
});
