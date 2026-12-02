import { describe, expect, it } from "vitest";
import { parseItem, parsePage } from "../scripts/wiktionnaire.js";
import { readPages } from "../scripts/wiktionary.js";

const BEAU = [
    "{{voir|Beau}}",
    "== {{langue|fr}} ==",
    "=== {{S|étymologie}} ===",
    ": Du latin ''bellus''.",
    "=== {{S|adjectif|fr|num=1}} ===",
    "'''beau''' {{pron|bo|fr}}",
    "# Qui a de la [[beauté]].",
    "==== {{S|synonymes}} ====",
    "{{(|(1)}}",
    "* [[joli]]",
    "* [[formose]] {{poétique|nocat=1}}",
    "* [[cute]] {{Canada|nocat=1}} {{anglicisme|nocat=1}}",
    "* [[beau]]",
    "{{)}}",
    "==== {{S|antonymes}} ====",
    "* [[laid]]",
    "* {{lien|vilain|fr}}",
    "==== {{S|traductions}} ====",
    "* {{T|en}} : {{trad+|en|beautiful}}",
    "=== {{S|nom|fr|num=1}} ===",
    "==== {{S|synonymes}} ====",
    "* [[beauté]]",
    "=== {{S|prononciation}} ===",
    "* {{pron|bo|fr}}",
    "== {{langue|en}} ==",
    "=== {{S|nom|en}} ===",
    "==== {{S|synonymes}} ====",
    "* [[dandy]]",
].join("\n");

describe("parsePage", () => {
    it("reads the synonyms and antonyms of each French part of speech", () => {
        const page = parsePage(BEAU);
        expect(page.lemmas).toEqual([]);
        expect(page.senses).toEqual([
            {
                label: "adjective",
                synonyms: [
                    { text: "joli", notes: [] },
                    { text: "formose", notes: ["poétique"] },
                    { text: "cute", notes: ["Canada", "anglicisme"] },
                    { text: "beau", notes: [] },
                ],
                antonyms: [
                    { text: "laid", notes: [] },
                    { text: "vilain", notes: [] },
                ],
            },
            { label: "noun", synonyms: [{ text: "beauté", notes: [] }], antonyms: [] },
        ]);
    });

    it("finds the base form a form of a word points to", () => {
        const page = parsePage(
            [
                "== {{langue|fr}} ==",
                "=== {{S|verbe|fr|flexion}} ===",
                "{{fr-verbe-flexion|aller|ind.i.1p=oui}}",
                "# ''Première personne du pluriel de l’indicatif imparfait du verbe'' [[aller#fr-verb|aller]].",
                "#* {{exemple|Nous [[partir|partions]].}}",
            ].join("\n"),
        );
        expect(page.lemmas).toEqual(["aller"]);
        expect(page.senses).toEqual([]);
    });

    it("ignores the links of a form's own senses", () => {
        const page = parsePage(
            [
                "== {{langue|fr}} ==",
                "=== {{S|adjectif|fr|flexion}} ===",
                "# ''Féminin pluriel de l'adjectif'' [[beau]].",
                "# Se joint [[pareillement]] à divers autres termes par une espèce de [[redondance]].",
                "=== {{S|nom|fr|flexion}} ===",
                "# ''Pluriel de'' {{lien|belle|fr}}.",
            ].join("\n"),
        );
        expect(page.lemmas).toEqual(["beau", "belle"]);
    });

    it("gives nothing for a page without a French part", () => {
        expect(parsePage("== {{langue|en}} ==\n=== {{S|nom|en}} ===\n==== {{S|synonymes}} ====\n* [[x]]")).toEqual({
            senses: [],
            lemmas: [],
        });
    });
});

describe("parseItem", () => {
    it("splits a line of several words and keeps leading notes", () => {
        expect(parseItem("* ''(Familier)'' [[chouette]], [[sympa]]")).toEqual([
            { text: "chouette", notes: ["Familier"] },
            { text: "sympa", notes: ["Familier"] },
        ]);
    });

    it("drops the numbers of the senses", () => {
        expect(parseItem("* [[retour]] (1, 2, 3)")).toEqual([{ text: "retour", notes: [] }]);
        expect(parseItem("* (1-3) [[départ]] {{figuré|fr}}")).toEqual([{ text: "départ", notes: ["figuré"] }]);
    });

    it("keeps a phrase whole and drops references to the thesaurus", () => {
        expect(parseItem("* [[à]] [[toute]] [[allure]]")).toEqual([{ text: "à toute allure", notes: [] }]);
        expect(parseItem("* {{voir thésaurus|fr|beauté}}")).toEqual([]);
    });
});

describe("readPages", () => {
    it("follows normalization and redirects to the page text", () => {
        const pages = readPages({
            query: {
                normalized: [{ from: "beau_temps", to: "beau temps" }],
                redirects: [{ from: "beau temps", to: "beau-temps" }],
                pages: [
                    { title: "beau-temps", revisions: [{ slots: { main: { content: "text" } } }] },
                    { title: "xyz", missing: true },
                ],
            },
        });
        expect(pages.resolve("beau_temps")).toBe("beau-temps");
        expect(pages.texts.get("beau-temps")).toBe("text");
        expect(pages.texts.has("xyz")).toBe(false);
    });
});
