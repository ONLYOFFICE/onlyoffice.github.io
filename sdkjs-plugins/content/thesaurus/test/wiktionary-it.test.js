import { describe, expect, it } from "vitest";
import { formOf, pageUrl, parseLine, parsePage } from "../scripts/wiktionary-it.js";

const VELOCE = [
    "== {{-it-}} ==",
    "{{-agg-|it}}",
    "{{Pn}} ''m'' e ''f sing'' {{Linkp|veloci}}",
    "# {{Term|fisica|it}} [[ratto]] e [[presto]] nel moto",
    "{{-sin-}}",
    "*''(specialmente di persona)'' [[celere]], [[svelto]], [[rapido]]",
    "* [[attivo]] [[dinamico]], [[veloce]]",
    "*(specialmente di cosa) [[sciolto]], a pieno ritmo",
    "* {{Term|letterario|it}} [[ratto]]",
    "{{-ant-}}",
    "* {{Fig}} [[lento]], [[tardo]] (per es. di mente)",
    "{{-trad-}}",
    ":* {{en}}: [[fast]]",
    "== {{-en-}} ==",
    "{{-sin-}}",
    "* [[quick]]",
].join("\n");

describe("parsePage", () => {
    it("reads the synonyms and antonyms of the Italian part, with the notes of each line", () => {
        expect(parsePage(VELOCE)).toEqual({
            lemmas: [],
            senses: [
                {
                    label: "",
                    synonyms: [
                        { text: "celere", notes: ["specialmente di persona"] },
                        { text: "svelto", notes: ["specialmente di persona"] },
                        { text: "rapido", notes: ["specialmente di persona"] },
                        { text: "attivo", notes: [] },
                        { text: "dinamico", notes: [] },
                        { text: "veloce", notes: [] },
                        { text: "sciolto", notes: ["specialmente di cosa"] },
                        { text: "a pieno ritmo", notes: ["specialmente di cosa"] },
                        { text: "ratto", notes: ["letterario"] },
                    ],
                    antonyms: [
                        { text: "lento", notes: ["figurato"] },
                        { text: "tardo", notes: ["figurato"] },
                    ],
                },
            ],
        });
    });

    it("finds the base forms a form of a word points to", () => {
        const page = parsePage(
            [
                "== {{-it-}} ==",
                "{{-sost form-|it}}",
                "# plurale di [[casa]]",
                "{{-verb form-|it}}",
                "#prima persona singolare dell'imperfetto indicativo di [[andare]]",
                "#participio presente di importare",
                "== {{-fr-}} ==",
                "{{-verb form-|fr}}",
                "# terza persona di [[donner]]",
            ].join("\n"),
        );
        expect(page.lemmas).toEqual(["casa", "andare", "importare"]);
        expect(page.senses).toEqual([]);
    });
});

describe("formOf", () => {
    it("takes the word after the last \"di\", not a word of another language", () => {
        expect(formOf("# [[participio passato]] maschile  di [[mangiare]]")).toBe("mangiare");
        expect(formOf("# passato remoto di [[donner#Francese|donner]]")).toBe("");
        expect(formOf("# [[imperativo]] [[presente]]")).toBe("");
    });
});

describe("parseLine", () => {
    it("reads a note in bold", () => {
        expect(parseLine("*'''(sostantivo)''' [[andata]], [[andatura]]")).toEqual([
            { text: "andata", notes: ["sostantivo"] },
            { text: "andatura", notes: ["sostantivo"] },
        ]);
    });

    it("drops long notes and a remark left open", () => {
        expect(
            parseLine(
                "* ''(genericamente:casa adibita a vari scopi e anche ad altri usi)'' [[edificio]], (per es. palazzo d'abitazione",
            ),
        ).toEqual([{ text: "edificio", notes: [] }]);
    });
});

describe("pageUrl", () => {
    it("links the page", () => {
        expect(pageUrl("a pieno ritmo")).toBe("https://it.wiktionary.org/wiki/a_pieno_ritmo");
    });
});
