import { describe, expect, it } from "vitest";
import { pageUrl, parsePage, readList, templates } from "../scripts/wikcionario.js";

const BONITO = [
    "{{desambiguación|Bonitto}}",
    "== {{lengua|es}} ==",
    "=== Etimología 1 ===",
    "{{etimología|diminutivo|bueno}}.",
    "==== {{adjetivo|es}} ====",
    "{{es.adj|sup=bonitísimo}}",
    ";1: {{plm|agradable}} a la [[vista]] y al sentido [[estética|estético]].",
    "{{sinónimo|bello|hermoso}}",
    "{{antónimo|feo|horrible}}",
    "{{ejemplo|Se ha quedado un día muy ''bonito''.}}",
    ";2: {{plm|grande}}.",
    "{{sinónimo|[[guapo]]|lindo|nota2=América|bello}}",
    "==== Traducciones ====",
    "{{t|fr|a1=1|t1=joli}}",
    "=== Etimología 2 ===",
    "==== {{sustantivo masculino|es}} ====",
    ";6 {{csem|peces}}: {{taxón|Katsuwonus pelamis}} Especie de peces.",
    "{{sinónimo|listado|atún listado}}",
    "== {{lengua|gl}} ==",
    "==== {{adjetivo|gl}} ====",
    "{{sinónimo|fermoso}}",
].join("\n");

describe("parsePage", () => {
    it("puts the synonyms and antonyms of the meanings together by part of speech", () => {
        expect(parsePage(BONITO)).toEqual({
            lemmas: [],
            senses: [
                {
                    label: "adjective",
                    synonyms: [
                        { text: "bello", notes: [] },
                        { text: "hermoso", notes: [] },
                        { text: "guapo", notes: [] },
                        { text: "lindo", notes: ["América"] },
                    ],
                    antonyms: [
                        { text: "feo", notes: [] },
                        { text: "horrible", notes: [] },
                    ],
                },
                {
                    label: "noun",
                    synonyms: [
                        { text: "listado", notes: [] },
                        { text: "atún listado", notes: [] },
                    ],
                    antonyms: [],
                },
            ],
        });
    });

    it("finds the base forms a form of a word points to", () => {
        const page = parsePage(
            [
                "== {{lengua|es}} ==",
                "{{pron-graf}}",
                "=== Etimología ===",
                "{{etimología|plural|casa}}.",
                "==== {{sustantivo femenino|es}} ====",
                ";1: {{plm|edificio}} para habitar.",
                "{{sinónimo|casa}}",
                "=== Forma flexiva ===",
                "==== Forma sustantiva femenina ====",
                ";1: {{forma sustantivo plural|casa}}.",
                "==== Forma verbal ====",
                ";2: {{forma verbo|casar|2s|pres|ind}}.",
                ";3: {{gerundio|casar}}.",
            ].join("\n"),
        );
        expect(page.lemmas).toEqual(["casa", "casar"]);
        expect(page.senses).toEqual([{ label: "noun", synonyms: [{ text: "casa", notes: [] }], antonyms: [] }]);
    });

    it("gives nothing for a page without a Spanish part", () => {
        expect(parsePage("== {{lengua|gl}} ==\n==== {{adjetivo|gl}} ====\n{{sinónimo|x}}")).toEqual({
            senses: [],
            lemmas: [],
        });
    });
});

describe("readList", () => {
    it("gives nota to the first word and notaN to the Nth", () => {
        const [t] = templates("{{sinónimo|yantar|nota=anticuado|almorzar|cachar|nota3=[[Perú]], jergal.}}");
        expect(t.name).toBe("sinónimo");
        expect(readList(t.args, t.named)).toEqual([
            { text: "yantar", notes: ["anticuado"] },
            { text: "almorzar", notes: [] },
            { text: "cachar", notes: ["Perú, jergal"] },
        ]);
    });
});

describe("templates", () => {
    it("keeps links and nested templates inside an argument", () => {
        const [t] = templates("{{antónimo|[[feo|Feo]]|malo{{ref|x}}|glosa=a|b}}");
        expect(t.args).toEqual(["[[feo|Feo]]", "malo{{ref|x}}", "b"]);
        expect(t.named).toEqual({ glosa: "a" });
    });
});

describe("pageUrl", () => {
    it("links the page", () => {
        expect(pageUrl("atún listado")).toBe("https://es.wiktionary.org/wiki/at%C3%BAn_listado");
    });
});
