import { describe, expect, it } from "vitest";
import { readTables, toSimplified } from "../scripts/opencc.js";
import {
    pageUrl,
    parseThesaurusPage,
    parseWordPage,
    readItem,
    simplifySenses,
} from "../scripts/wiktionary-zh.js";

const converter = readTables(
    "# TSCharacters\n美\t美\n麗\t丽\n觀\t观\n漂\t漂\n亮\t亮\n醜\t丑\n陋\t陋\n標\t标\n緻\t致\n乾\t干 乾\n淨\t净\n瞭\t了 瞭\n",
    "# TSPhrases\n一目瞭然\t一目了然\n",
);

describe("toSimplified", () => {
    it("converts a phrase as a whole, other characters one by one", () => {
        expect(toSimplified(converter, "美麗")).toBe("美丽");
        expect(toSimplified(converter, "乾淨")).toBe("干净");
        expect(toSimplified(converter, "一目瞭然")).toBe("一目了然");
        expect(toSimplified(converter, "瞭")).toBe("了");
        expect(toSimplified(converter, "abc")).toBe("abc");
    });
});

describe("readItem", () => {
    it("reads a word with its note, joins its links, drops its reading", () => {
        expect(readItem("俊俏<qq:attractive and smart>")).toEqual({ text: "俊俏", notes: ["attractive and smart"] });
        expect(readItem("[[不]][[髒]]<tr:bù zāng>")).toEqual({ text: "不髒", notes: [] });
        expect(readItem("冡//")).toEqual({ text: "冡", notes: [] });
    });

    it("keeps Mandarin words and leaves out those of other Chinese languages", () => {
        expect(readItem("cmn:麻利快<qq:Beijing Mandarin>")).toEqual({ text: "麻利快", notes: ["Beijing Mandarin"] });
        expect(readItem("yue:快脆")).toBeNull();
        expect(readItem("nan-xia+nan-zha:食擔")).toBeNull();
        expect(readItem("Thesaurus:美觀")).toBeNull();
    });
});

describe("parseWordPage", () => {
    it("follows a Simplified word to its Traditional page, not to a variant", () => {
        const page = parseWordPage(
            ["==Chinese==", "===Etymology 1===", "{{zh-see|舊|sv}}", "===Etymology 2===", "{{zh-see|臼|v}}"].join("\n"),
        );
        expect(page.see).toEqual(["舊"]);
        expect(parseWordPage("==Chinese==\n{{zh-see|美麗}}").see).toEqual(["美麗"]);
    });

    it("reads the thesaurus pages and the words of the Chinese part only", () => {
        const page = parseWordPage(
            [
                "==Chinese==",
                "===Definitions===",
                "# [[beautiful]]",
                "#: {{ant|zh|醜陋}}",
                "====Synonyms====",
                "{{syn-saurus|zh|美觀}}",
                "{{dial syn|zh}}",
                "=====Antonyms=====",
                "* {{antsense|weak}} {{l|zh|強|tr=qiáng}}",
                "==Japanese==",
                "{{syn-saurus|ja|綺麗}}",
            ].join("\n"),
        );
        expect(page).toEqual({
            thesauri: ["美觀"],
            see: [],
            synonyms: [],
            antonyms: [
                { text: "醜陋", notes: [] },
                { text: "強", notes: [] },
            ],
        });
    });
});

describe("parseThesaurusPage", () => {
    it("reads the synonyms and antonyms of each meaning", () => {
        const senses = parseThesaurusPage(
            [
                "{{ws header}}",
                "==Chinese==",
                "===Adjective===",
                "===={{ws sense|zh|beautiful; good-looking; pretty}}====",
                "=====Synonyms=====",
                "{{col3|zh|美觀|漂亮<tr:piàoliang>|標緻<qq:usually of a woman>",
                "|nan-hbl:妖嬌<tr:iau-kiau>}}",
                "=====Antonyms=====",
                "{{col3|zh|醜陋}}",
                "=====Hyponyms=====",
                "{{col3|zh|秀麗}}",
            ].join("\n"),
        );
        expect(senses).toEqual([
            {
                label: "beautiful",
                synonyms: [
                    { text: "美觀", notes: [] },
                    { text: "漂亮", notes: [] },
                    { text: "標緻", notes: ["usually of a woman"] },
                ],
                antonyms: [{ text: "醜陋", notes: [] }],
            },
        ]);
    });
});

describe("simplifySenses", () => {
    it("converts the words, without the word looked up and repeated words", () => {
        const senses = [
            { label: "", synonyms: [], antonyms: [{ text: "醜陋", notes: [] }] },
            {
                label: "beautiful",
                synonyms: [
                    { text: "美觀", notes: [] },
                    { text: "美麗", notes: [] },
                    { text: "漂亮", notes: [] },
                ],
                antonyms: [],
            },
            { label: "beautiful", synonyms: [{ text: "漂亮", notes: [] }], antonyms: [] },
        ];
        expect(simplifySenses(converter, senses, "美丽")).toEqual([
            { label: "", synonyms: [], antonyms: [{ text: "丑陋", notes: [] }] },
            {
                label: "beautiful",
                synonyms: [
                    { text: "美观", notes: [] },
                    { text: "漂亮", notes: [] },
                ],
                antonyms: [],
            },
        ]);
    });
});

describe("pageUrl", () => {
    it("links the Chinese part of the page", () => {
        expect(pageUrl("美丽")).toBe("https://en.wiktionary.org/wiki/%E7%BE%8E%E4%B8%BD#Chinese");
    });
});
