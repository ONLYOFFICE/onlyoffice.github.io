/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * This program is a free software product. You can redistribute it and/or
 * modify it under the terms of the GNU Affero General Public License (AGPL)
 * version 3 as published by the Free Software Foundation. In accordance with
 * Section 7(a) of the GNU AGPL its Section 15 shall be amended to the effect
 * that Ascensio System SIA expressly excludes the warranty of non-infringement
 * of any third-party rights.
 *
 * This program is distributed WITHOUT ANY WARRANTY; without even the implied
 * warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR  PURPOSE. For
 * details, see the GNU AGPL at: http://www.gnu.org/licenses/agpl-3.0.html
 *
 * You can contact Ascensio System SIA at 20A-6 Ernesta Birznieka-Upish
 * street, Riga, Latvia, EU, LV-1050.
 *
 * The  interactive user interfaces in modified source and object code versions
 * of the Program must display Appropriate Legal Notices, as required under
 * Section 5 of the GNU AGPL version 3.
 *
 * Pursuant to Section 7(b) of the License you must retain the original Product
 * logo when distributing the program. Pursuant to Section 7(e) we decline to
 * grant you any rights under trademark law for use of our trademarks.
 *
 * All the Product's GUI elements, including illustrations and icon sets, as
 * well as technical writing content are licensed under the terms of the
 * Creative Commons Attribution-ShareAlike 4.0 International. See the License
 * terms at http://creativecommons.org/licenses/by-sa/4.0/legalcode
 *
 */


// @ts-check

/**
 * Reading of the thesauri that do not come as MyThes files: the wordnets of
 * the Open Multilingual Wordnet and the Sudachi synonym dictionary. Both are
 * turned into the entries MyThes files give, one per word with its meaning
 * lines "label|term|term", so they are stored, looked up and shown the same
 * way.
 */

import { ARABIC_MARKS, normalizeKey } from "./mythes.js";

/** @typedef {import("./mythes.js").ThesaurusEntry} ThesaurusEntry */

/**
 * Hebrew points (niqqud) and cantillation marks; U+05BE (maqaf, a hyphen)
 * and U+05C0, U+05C3, U+05C6 (punctuation) stay.
 */
const HEBREW_MARKS = /[֑-ׇֽֿׁׂׅׄ]/g;

/**
 * @typedef {Object} WordnetOptions
 * @property {boolean} [stripMarks] - remove Hebrew and Arabic vowel marks from words
 */

/**
 * The Chinese and Japanese wordnets mark where the parts of a word meet
 * with "+": "美丽+地", "呼吸+する", "OK+する". They are written together.
 */
const CJK_JOIN = /([^\s+])\+(?=[぀-ヿ㐀-鿿豈-﫿])/g;

/**
 * A word as it is shown and inserted: no characters the meaning line
 * format uses, spaces for the underscores some wordnets join words with.
 * @param {string} word
 * @param {boolean} stripMarks
 * @returns {string}
 */
function cleanWord(word, stripMarks) {
    let w = word.replace(/_/g, " ").replace(/\|/g, " ").replace(CJK_JOIN, "$1");
    if (stripMarks) w = w.replace(HEBREW_MARKS, "").replace(ARABIC_MARKS, "");
    return w.normalize("NFC").replace(/\s+/g, " ").trim();
}

/** @type {Record<string, string>} */
const PARTS_OF_SPEECH = { n: "noun", v: "verb", a: "adjective", s: "adjective", r: "adverb" };

/**
 * Turns a wordnet of the Open Multilingual Wordnet (wn-data-*.tab: lines
 * "synset<TAB>lang:lemma<TAB>word") into entries. The synonyms of a word in
 * a meaning are the other words of that synset; a synset of one word only
 * gives nothing.
 *
 * The Arabic WordNet also gives the broken plurals of a synset
 * ("arb:lemma:brokenplural": بيوت of بيت). Hunspell does not bring them to
 * the singular, so a plural finds the words of its synset, singular, and
 * is not shown among them.
 * @param {string} text
 * @param {WordnetOptions} [options]
 * @returns {ThesaurusEntry[]}
 */
export function readOmw(text, options) {
    const stripMarks = !!(options && options.stripMarks);
    /** @type {Map<string, string[]>} synset -> its words */
    const synsets = new Map();
    /** @type {Map<string, string[]>} synset -> its broken plurals */
    const plurals = new Map();
    for (const line of text.split(/\r?\n/)) {
        if (!line || line.charAt(0) === "#") continue;
        const cols = line.split("\t");
        if (cols.length < 3) continue;
        const type = cols[1].toLowerCase();
        const target =
            type === "lemma" || type.endsWith(":lemma")
                ? synsets
                : type.endsWith(":lemma:brokenplural")
                  ? plurals
                  : null;
        if (!target) continue;
        const word = cleanWord(cols[2], stripMarks);
        if (!word) continue;
        let words = target.get(cols[0]);
        if (!words) {
            words = [];
            target.set(cols[0], words);
        }
        if (!words.some((w) => normalizeKey(w) === normalizeKey(word))) words.push(word);
    }

    /** @type {Map<string, ThesaurusEntry>} */
    const entries = new Map();
    for (const [synset, words] of synsets) {
        const label = PARTS_OF_SPEECH[synset.slice(synset.lastIndexOf("-") + 1)] || "";
        const line = label + "|" + words.join("|");
        if (words.length > 1) {
            for (const word of words) addSense(entries, word, line);
        }
        const keys = words.map(normalizeKey);
        for (const plural of plurals.get(synset) || []) {
            if (keys.indexOf(normalizeKey(plural)) < 0) addSense(entries, plural, line);
        }
    }
    return Array.from(entries.values());
}

/**
 * @param {Map<string, ThesaurusEntry>} entries
 * @param {string} word
 * @param {string} line
 */
function addSense(entries, word, line) {
    const key = normalizeKey(word);
    const entry = entries.get(key);
    if (!entry) {
        entries.set(key, { key: key, word: word, senses: [line] });
    } else if (entry.senses.indexOf(line) < 0) {
        entry.senses.push(line);
    }
}

/**
 * Domains of Sudachi groups that are names of companies, people, places,
 * schools and the like: their "synonyms" are other names of the same one,
 * of no use in a thesaurus.
 */
const NAME_DOMAIN = /名|キャラ/;

/**
 * @typedef {Object} SudachiWord
 * @property {string} text
 * @property {boolean} listed - shown among the synonyms of the group
 * @property {boolean} lookup - finds the group when looked up
 */

/**
 * Turns the Sudachi synonym dictionary (synonyms.txt) into entries. Each
 * line is "group,kind,expand,lexeme,form,abbreviation,variant,(domain),word,,"
 * (see docs/synonyms.md of SudachiDict); the words of a group are synonyms.
 *
 * - expand 2: a word kept only so it is not added again; left out
 * - expand 1: shown in its group, but looking it up does not find it
 * - form 1 (a translation, mostly English) and 4 (a misuse): left out
 * - variant other than 0 (another spelling: あいまい for 曖昧): found when
 *   looked up, but not shown, as the main spelling is
 * - groups whose domain is a kind of name: left out
 * The domain becomes the label of the meaning.
 * @param {string} text
 * @returns {ThesaurusEntry[]}
 */
export function readSudachi(text) {
    /** @type {Map<string, ThesaurusEntry>} */
    const entries = new Map();
    /** @type {SudachiWord[]} */
    let group = [];
    let groupId = "";
    let domain = "";

    function flush() {
        const listed = group.filter((w) => w.listed).map((w) => w.text);
        if (listed.length > 1 || (listed.length === 1 && group.some((w) => w.lookup && w.text !== listed[0]))) {
            if (!NAME_DOMAIN.test(domain)) {
                const line = domain + "|" + listed.join("|");
                for (const w of group) {
                    if (w.lookup) addSense(entries, w.text, line);
                }
            }
        }
        group = [];
        domain = "";
    }

    for (const line of text.split(/\r?\n/)) {
        const cols = line.split(",");
        if (cols.length < 9) continue;
        if (cols[0] !== groupId) {
            flush();
            groupId = cols[0];
        }
        const expand = cols[2];
        const form = cols[4];
        if (expand === "2" || form === "1" || form === "4") continue;
        const word = cleanWord(cols[8], false);
        if (!word || group.some((w) => w.text === word)) continue;
        const d = cols[7].replace(/^\((.*)\)$/, "$1").trim();
        if (d && !domain) domain = d;
        group.push({
            text: word,
            listed: (cols[6] || "0") === "0",
            lookup: expand !== "1",
        });
    }
    flush();
    return Array.from(entries.values());
}
