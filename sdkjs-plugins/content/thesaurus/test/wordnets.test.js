import { describe, expect, it } from "vitest";
import { readOmw, readSudachi } from "../scripts/wordnets.js";
import { parseSenses } from "../scripts/mythes.js";

/**
 * @param {import("../scripts/mythes.js").ThesaurusEntry[]} entries
 * @param {string} key
 */
function synonymsOf(entries, key) {
    const entry = entries.find((e) => e.key === key);
    return entry ? parseSenses(entry).map((s) => [s.label, s.synonyms.map((t) => t.text)]) : null;
}

describe("readOmw", () => {
    const tab = [
        "# Open Dutch WordNet\tnld\thttp://example\tCC BY SA 4.0",
        "03544360-n\tnld:lemma\thuis",
        "03544360-n\tnld:lemma\twoning",
        "03544360-n\tnld:def\teen gebouw",
        "08078020-n\tnld:lemma\thuis",
        "08078020-n\tnld:lemma\tfamilie",
        "00001740-a\tlemma\tin_staat",
        "00001740-a\tlemma\tbekwaam",
        "09999999-n\tnld:lemma\talleen",
    ].join("\n");

    it("gives the other words of each synset, labelled by part of speech", () => {
        const entries = readOmw(tab);
        expect(synonymsOf(entries, "huis")).toEqual([
            ["noun", ["woning"]],
            ["noun", ["familie"]],
        ]);
        expect(synonymsOf(entries, "woning")).toEqual([["noun", ["huis"]]]);
    });

    it("joins words with spaces and skips synsets of one word", () => {
        const entries = readOmw(tab);
        expect(synonymsOf(entries, "in staat")).toEqual([["adjective", ["bekwaam"]]]);
        expect(synonymsOf(entries, "alleen")).toBeNull();
    });

    it("joins the parts of a Chinese word", () => {
        const entries = readOmw("00353052-r\tcmn:lemma\t美丽+地\n00353052-r\tcmn:lemma\t漂亮+地\n");
        expect(synonymsOf(entries, "美丽地")).toEqual([["adverb", ["漂亮地"]]]);
    });

    it("joins a Japanese verb with する, and keeps a plus between Latin words", () => {
        const entries = readOmw(
            "00001740-v\tjpn:lemma\t呼吸+する\n00001740-v\tjpn:lemma\t息切れ+する\n00001740-v\tjpn:lemma\tOK+する\n" +
                "00002000-n\tjpn:lemma\tC++\n00002000-n\tjpn:lemma\ta + b\n",
        );
        expect(synonymsOf(entries, "呼吸する")).toEqual([["verb", ["息切れする", "OKする"]]]);
        expect(synonymsOf(entries, "c++")).toEqual([["noun", ["a + b"]]]);
    });

    it("removes Hebrew vowel points when asked", () => {
        const heb = "00001740-n\theb:lemma\tיֵשׁוּת\n00001740-n\theb:lemma\tהֲוָיָה\n";
        const entries = readOmw(heb, { stripMarks: true });
        expect(synonymsOf(entries, "ישות")).toEqual([["noun", ["הויה"]]]);
    });

    it("removes Arabic vowel marks when asked, and reads only the lemmas", () => {
        const arb = [
            "02853224-n\tarb:lemma\tبَيْت",
            "02853224-n\tarb:lemma:root\tبيت",
            "02853224-n\tarb:lemma\tمَنْزِل",
            "02853224-n\tarb:lemma:brokenPlural\tبُيُوت",
        ].join("\n");
        const entries = readOmw(arb, { stripMarks: true });
        expect(synonymsOf(entries, "بيت")).toEqual([["noun", ["منزل"]]]);
        expect(entries.map((e) => e.key).sort()).toEqual(["بيت", "بيوت", "منزل"]);
    });

    it("leads a broken plural to the words of its synset, even a synset of one word", () => {
        const arb = [
            "02853224-n\tarb:lemma\tبَيْت",
            "02853224-n\tarb:lemma\tمَنْزِل",
            "02853224-n\tarb:lemma:brokenplural\tبُيُوت",
            "02853224-n\tarb:lemma:brokenplural\tمَنَازِل",
            "05855004-n\tarb:lemma\tشَأْن",
            "05855004-n\tarb:lemma:brokenplural\tشُؤُون",
        ].join("\n");
        const entries = readOmw(arb, { stripMarks: true });
        expect(synonymsOf(entries, "بيوت")).toEqual([["noun", ["بيت", "منزل"]]]);
        expect(synonymsOf(entries, "شؤون")).toEqual([["noun", ["شأن"]]]);
        expect(synonymsOf(entries, "شأن")).toBeNull();
        expect(synonymsOf(entries, "بيت")).toEqual([["noun", ["منزل"]]]);
    });
});

describe("readSudachi", () => {
    const text = [
        "000001,1,0,1,0,0,0,(),曖昧,,",
        "000001,1,0,1,0,0,2,(),あいまい,,",
        "000001,1,0,2,0,0,0,(),不明確,,",
        "000001,1,0,3,0,0,0,(),あやふや,,",
        "000001,1,0,4,4,0,0,(),誤用語,,",
        "000001,1,2,5,0,0,0,(),削除語,,",
        "",
        "000049,1,0,1,3,0,0,(IT/企業名),アドビシステムズ,,",
        "000049,1,0,1,0,0,0,(IT/企業名),アドビ,,",
        "",
        "000062,1,0,1,0,0,0,(IT),パソコン,,",
        "000062,1,0,1,1,0,0,(IT),personal computer,,",
        "000062,1,1,2,0,0,0,(IT),PC,,",
    ].join("\n");

    it("gives the group's words, without misuses and removed words", () => {
        const entries = readSudachi(text);
        expect(synonymsOf(entries, "曖昧")).toEqual([["", ["不明確", "あやふや"]]]);
    });

    it("finds a group by another spelling, which itself is not listed", () => {
        const entries = readSudachi(text);
        expect(synonymsOf(entries, "あいまい")).toEqual([["", ["曖昧", "不明確", "あやふや"]]]);
        expect(synonymsOf(entries, "不明確")?.[0][1]).not.toContain("あいまい");
    });

    it("leaves out names and translations; a word marked not to expand is listed but not found", () => {
        const entries = readSudachi(text);
        expect(synonymsOf(entries, "アドビ")).toBeNull();
        expect(synonymsOf(entries, "パソコン")).toEqual([["IT", ["PC"]]]);
        expect(synonymsOf(entries, "pc")).toBeNull();
        expect(synonymsOf(entries, "personal computer")).toBeNull();
    });
});
