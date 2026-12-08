import { describe, expect, it } from "vitest";
import { pageUrl, readRelations } from "../scripts/jeuxdemots.js";

const BEAU = {
    nodes: [
        { id: 108166, name: "beau", type: 1, w: 25365 },
        { id: 1, name: "joli", type: 1, w: 9000 },
        { id: 2, name: "charmant", type: 1, w: 8000 },
        { id: 3, name: "gracieux>108166", type: 1, w: 58 },
        { id: 4, name: "en:pretty", type: 1, w: 30 },
        { id: 5, name: "mignon", type: 1, w: 3000 },
        { id: 6, name: "laid", type: 1, w: 5000 },
        { id: 7, name: "_COM", type: 777, w: 1 },
        { id: 8, name: "Joli", type: 1, w: 10 },
        { id: 9, name: "ignoble", type: 1, w: 100 },
    ],
    relations: [
        { node1: 108166, node2: 2, type: 5, w: 989.46 },
        { node1: 108166, node2: 1, type: 5, w: 1000 },
        { node1: 108166, node2: 3, type: 5, w: 58 },
        { node1: 108166, node2: 4, type: 5, w: 30 },
        { node1: 108166, node2: 5, type: 5, w: -471 },
        { node1: 108166, node2: 6, type: 7, w: 796 },
        { node1: 108166, node2: 7, type: 5, w: 20 },
        { node1: 108166, node2: 8, type: 5, w: 10 },
        { node1: 108166, node2: 108166, type: 5, w: 5 },
        { node1: 108166, node2: 9, type: 7, w: -4 },
    ],
};

describe("readRelations", () => {
    it("keeps the terms by weight, without wrong relations, meanings, other languages and the word itself", () => {
        const r = readRelations(BEAU, "beau");
        expect(r.word).toBe("beau");
        expect(r.synonyms.map((t) => t.text)).toEqual(["joli", "charmant"]);
        expect(r.antonyms.map((t) => t.text)).toEqual(["laid"]);
        expect(r.lemmas).toEqual([]);
        expect(r.best).toBe(1000);
    });

    it("drops names told apart in brackets", () => {
        const r = readRelations(
            {
                nodes: [
                    { id: 1, name: "bel", type: 1 },
                    { id: 2, name: "Békésy (audiométrie automatique)", type: 1 },
                    { id: 3, name: "handsome", type: 1 },
                ],
                relations: [
                    { node1: 1, node2: 2, type: 5, w: 35 },
                    { node1: 1, node2: 3, type: 5, w: 10 },
                ],
            },
            "bel",
        );
        expect(r.synonyms.map((t) => t.text)).toEqual(["handsome"]);
        expect(r.best).toBe(10);
    });

    it("reads the base forms of a form of a word", () => {
        const r = readRelations(
            {
                nodes: [
                    { id: 1986517, name: "allions", type: 2, w: 0 },
                    { id: 141757, name: "allier", type: 1, w: 728 },
                    { id: 22824, name: "aller", type: 1, w: 121029 },
                ],
                relations: [
                    { node1: 1986517, node2: 22824, type: 19, w: 75 },
                    { node1: 1986517, node2: 141757, type: 19, w: 82 },
                ],
            },
            "allions",
        );
        expect(r.synonyms).toEqual([]);
        expect(r.lemmas).toEqual(["allier", "aller"]);
    });

    it("gives nothing for an empty answer", () => {
        expect(readRelations({ nodes: [], relations: [] }, "belles")).toEqual({
            word: "belles",
            synonyms: [],
            antonyms: [],
            lemmas: [],
            best: 0,
        });
    });
});

describe("pageUrl", () => {
    it("links the word on the site", () => {
        expect(pageUrl("pomme de terre")).toBe(
            "https://www.jeuxdemots.org/diko.php?gotermsubmit=Chercher&gotermrel=pomme%20de%20terre",
        );
    });
});
