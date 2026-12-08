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
 * Reading of MyThes thesaurus files (the th_*.dat files of LibreOffice).
 *
 * The first line names the encoding. Then each entry is a header line
 * "word|count" followed by `count` meaning lines "label|term|term|...".
 * The label is a part of speech ("(noun)", "(adj)"), a relation
 * ("(синоним)", "(антоним)") or empty / "-". A term may carry notes in
 * parentheses: "city (generic term)", "liken (engl.)", "(див.) азбука".
 */

/**
 * @typedef {Object} ThesaurusEntry
 * @property {string} key - the headword in lower case, the lookup key
 * @property {string} word - the headword as written in the file
 * @property {string[]} senses - its meaning lines, unparsed
 */

/**
 * @typedef {Object} Term
 * @property {string} text - what goes into the document
 * @property {string[]} notes - the notes in parentheses
 */

/**
 * @typedef {Object} Sense
 * @property {string} label - the part of speech or relation, without parentheses
 * @property {Term[]} synonyms
 * @property {Term[]} antonyms
 */

/**
 * The notes that mark an antonym: "(antonym)" (en), "(Antonym)" (sk),
 * "(antònim)" (ca), "(антоним)" (ru).
 */
const ANTONYM = /ant[oòóô]n|антон/i;

/**
 * Turns the encoding name of a MyThes or Hunspell file into a label of
 * TextDecoder: "ISO8859-1" -> "iso-8859-1", "UTF-8" -> "utf-8".
 * @param {string} name
 * @returns {string}
 */
export function encodingLabel(name) {
    const n = name.trim().toLowerCase();
    const iso = /^iso[-_ ]?8859[-_ ]?(\d+)$/.exec(n);
    if (iso) return "iso-8859-" + iso[1];
    if (n === "utf8") return "utf-8";
    if (/^(microsoft-)?cp-?125\d$/.test(n)) return "windows-" + n.replace(/\D/g, "");
    return n || "utf-8";
}

/**
 * Decodes a MyThes file by the encoding named on its first line.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function decodeMyThes(bytes) {
    let start = 0;
    // A UTF-8 byte order mark before the encoding name.
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) start = 3;
    let end = start;
    while (end < bytes.length && end - start < 64 && bytes[end] !== 0x0a) end++;
    let name = "";
    for (let i = start; i < end; i++) name += String.fromCharCode(bytes[i]);
    const decoder = new TextDecoder(encodingLabel(name));
    return decoder.decode(bytes.subarray(start));
}

/**
 * The entries of a decoded MyThes file, one by one.
 * @param {string} text - the decoded file, its first line the encoding
 * @returns {Generator<ThesaurusEntry>}
 */
export function* readMyThes(text) {
    const lines = text.split(/\r?\n/);
    let i = 1;
    while (i < lines.length) {
        const header = lines[i++];
        const bar = header.lastIndexOf("|");
        if (bar < 0) continue;
        const word = header.slice(0, bar).trim();
        const count = parseInt(header.slice(bar + 1), 10);
        if (!(count > 0)) continue;
        const senses = lines.slice(i, i + count).filter((s) => s.indexOf("|") >= 0);
        i += count;
        if (!word || senses.length === 0) continue;
        yield { key: normalizeKey(word), word: word, senses: senses };
    }
}

/**
 * Arabic vowel marks (harakat, shadda, sukun, dagger alif) and the tatweel:
 * written in some headwords ("تحابّ") and rarely in the text people type.
 */
export const ARABIC_MARKS = /[\u0640\u064B-\u065F\u0670]/g;

/**
 * The key a word is stored and looked up by.
 * @param {string} word
 * @returns {string}
 */
export function normalizeKey(word) {
    return word.normalize("NFC").replace(ARABIC_MARKS, "").replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * @param {string} raw
 * @returns {Term|null}
 */
function parseTerm(raw) {
    let text = raw.trim();
    /** @type {string[]} */
    const notes = [];
    let m;
    while ((m = /^\(([^()]*)\)\s*/.exec(text))) {
        notes.push(m[1].trim());
        text = text.slice(m[0].length);
    }
    while ((m = /\s*\(([^()]*)\)$/.exec(text)) && m.index > 0) {
        notes.unshift(m[1].trim());
        text = text.slice(0, m.index);
    }
    text = text.trim();
    if (!text) return null;
    return { text: text, notes: notes };
}

/**
 * Splits the meaning lines of an entry into synonyms and antonyms. The
 * headword itself, listed among its synonyms by some files, is left out.
 * @param {ThesaurusEntry} entry
 * @returns {Sense[]}
 */
export function parseSenses(entry) {
    /** @type {Sense[]} */
    const senses = [];
    for (const line of entry.senses) {
        const parts = line.split("|");
        let label = parts[0].trim();
        if (label === "-") label = "";
        label = label.replace(/^\((.*)\)$/, "$1").trim();
        const lineIsAntonym = ANTONYM.test(label);
        /** @type {Sense} */
        const sense = { label: lineIsAntonym ? "" : label, synonyms: [], antonyms: [] };
        /** @type {Set<string>} */
        const seen = new Set([entry.key]);
        for (let i = 1; i < parts.length; i++) {
            const term = parseTerm(parts[i]);
            if (!term) continue;
            const key = normalizeKey(term.text);
            if (seen.has(key)) continue;
            seen.add(key);
            const isAntonym = lineIsAntonym || term.notes.some((n) => ANTONYM.test(n));
            if (isAntonym) {
                term.notes = term.notes.filter((n) => !ANTONYM.test(n));
                sense.antonyms.push(term);
            } else {
                sense.synonyms.push(term);
            }
        }
        if (sense.synonyms.length || sense.antonyms.length) senses.push(sense);
    }
    return senses;
}
