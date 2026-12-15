import { describe, expect, it } from "vitest";
import { pageUrl, parseLine, parsePage } from "../scripts/wiktionary-de.js";

const GROSS = [
    "{{Siehe auch|[[Groß]]}}",
    "== groß ({{Sprache|Deutsch}}) ==",
    "=== {{Wortart|Adjektiv|Deutsch}} ===",
    "{{Bedeutungen}}",
    ":[1] räumlich ausgedehnt",
    "{{Synonyme}}",
    ":[1] [[riesig]], [[gigantisch]]",
    "{{Sinnverwandte Wörter}}",
    ":[1] [[ausgedehnt]], [[riesig]]",
    "{{Gegenwörter}}",
    ":[1] [[mikroskopisch]], [[winzig]]",
    ":[1–4] [[klein]]",
    "{{Beispiele}}",
    ":[1] Das Haus ist [[groß]].",
    "==== {{Übersetzungen}} ====",
    "{{Ü-Tabelle|Ü-links=*{{en}}: [1] {{Ü|en|big}}}}",
    "=== {{Wortart|Substantiv|Deutsch}}, {{n}} ===",
    "{{Synonyme}}",
    ":[1] [[Größe]]",
    "== groß ({{Sprache|Englisch}}) ==",
    "=== {{Wortart|Adjektiv|Englisch}} ===",
    "{{Synonyme}}",
    ":[1] [[big]]",
].join("\n");

describe("parsePage", () => {
    it("reads the synonyms, near words and antonyms of each German part of speech", () => {
        expect(parsePage(GROSS)).toEqual({
            lemmas: [],
            senses: [
                {
                    label: "adjective",
                    synonyms: [
                        { text: "riesig", notes: [] },
                        { text: "gigantisch", notes: [] },
                        { text: "ausgedehnt", notes: ["sinnverwandt"] },
                    ],
                    antonyms: [
                        { text: "mikroskopisch", notes: [] },
                        { text: "winzig", notes: [] },
                        { text: "klein", notes: [] },
                    ],
                },
                { label: "noun", synonyms: [{ text: "Größe", notes: [] }], antonyms: [] },
            ],
        });
    });

    it("finds the base form a form of a word points to", () => {
        const page = parsePage(
            [
                "== Häuser ({{Sprache|Deutsch}}) ==",
                "=== {{Wortart|Deklinierte Form|Deutsch}} ===",
                "{{Grundformverweis Dekl|Haus}}",
                "== ging ({{Sprache|Deutsch}}) ==",
                "=== {{Wortart|Konjugierte Form|Deutsch}} ===",
                "{{Grundformverweis Konj|gehen#Deutsch}}",
            ].join("\n"),
        );
        expect(page.lemmas).toEqual(["Haus", "gehen"]);
        expect(page.senses).toEqual([]);
    });
});

describe("parseLine", () => {
    it("gives a note to the words after it, up to the next note or ;", () => {
        expect(
            parseLine(
                ":[1, 2] ''landschaftlich:'' [[fratzen]], [[präpeln]]; ''salopp, emotional:'' [[fressen]]; [[essen]]",
            ),
        ).toEqual([
            { text: "fratzen", notes: ["landschaftlich"] },
            { text: "präpeln", notes: ["landschaftlich"] },
            { text: "fressen", notes: ["salopp, emotional"] },
            { text: "essen", notes: [] },
        ]);
    });

    it("reads note templates and drops references, numbers and other namespaces", () => {
        expect(
            parseLine(
                ':[1] {{ugs.|,}} [[Töle]]<ref name="K"/>; :[2] {{K|umgangssprachlich|abwertend}} [[Kiste]], sich [[übergeben]]; [[Kailoff]]/[[Keiloff]] ([[Gaunersprache]]); \'\'siehe auch:\'\' [[Verzeichnis:Deutsch/Essen]]',
            ),
        ).toEqual([
            { text: "Töle", notes: ["ugs."] },
            { text: "Kiste", notes: ["umgangssprachlich, abwertend"] },
            { text: "sich übergeben", notes: ["umgangssprachlich, abwertend"] },
            { text: "Kailoff", notes: [] },
            { text: "Keiloff", notes: [] },
        ]);
    });
});

describe("pageUrl", () => {
    it("links the page", () => {
        expect(pageUrl("groß")).toBe("https://de.wiktionary.org/wiki/gro%C3%9F");
    });
});
