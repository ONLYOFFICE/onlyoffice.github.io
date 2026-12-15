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
 * The German Wiktionary (https://de.wiktionary.org/) online.
 *
 * A part of speech ("=== {{Wortart|Adjektiv|Deutsch}} ===") lists its
 * meanings under {{Bedeutungen}}, then their synonyms under {{Synonyme}}
 * (and the near ones under {{Sinnverwandte Wörter}}) and their antonyms
 * under {{Gegenwörter}}, one line per meaning: ":[1] [[hübsch]], [[schön]]".
 * A note in italics or a template ("''salopp:''", "{{ugs.}}") is on the
 * words after it, up to the next note or ";". A page of a form of a word
 * points to the base form: "{{Grundformverweis Dekl|Haus}}".
 *
 * The requests and the license: see wiktionary.js.
 */

import { normalizeKey } from "./mythes.js";
import { lookupWiktionary, pageUrl as sitePageUrl } from "./wiktionary.js";

/** @typedef {import("./mythes.js").Sense} Sense */
/** @typedef {import("./mythes.js").Term} Term */
/** @typedef {import("./dictionaries.js").LookupResult} LookupResult */
/** @typedef {import("./wiktionary.js").ParsedPage} ParsedPage */

export const DE_WIKT_SITE_URL = "https://de.wiktionary.org/";

/**
 * @param {string} title
 * @returns {string}
 */
export function pageUrl(title) {
    return sitePageUrl(DE_WIKT_SITE_URL, title);
}

/** Parts of speech with a label the plugin translates; others keep their German name. */
/** @type {Record<string, string>} */
const PARTS = { Substantiv: "noun", Verb: "verb", Adjektiv: "adjective", Adverb: "adverb" };

/**
 * Blocks whose lines are synonyms or antonyms. The near words are related
 * rather than the same ("groß": "dick", "dünn"), and say so in a note.
 * @type {Record<string, {list: "synonyms"|"antonyms", note: string}>}
 */
const LISTS = {
    Synonyme: { list: "synonyms", note: "" },
    "Sinnverwandte Wörter": { list: "synonyms", note: "sinnverwandt" },
    Gegenwörter: { list: "antonyms", note: "" },
};

/**
 * Reads the German part of a page.
 * @param {string} wikitext
 * @returns {ParsedPage}
 */
export function parsePage(wikitext) {
    /** @type {Sense[]} */
    const senses = [];
    /** @type {string[]} */
    const lemmas = [];
    /** @type {Sense | null} */
    let part = null;
    /** @type {{list: "synonyms"|"antonyms", note: string} | null} */
    let list = null;
    let german = false;

    for (const line of wikitext.split(/\r?\n/)) {
        // "== Haus ({{Sprache|Deutsch}}) ==": exactly two "=" on each side.
        const language = /^==([^=].*[^=])==\s*$/.exec(line);
        if (language) {
            german = /\{\{\s*Sprache\s*\|\s*Deutsch\s*\}\}/.test(language[1]);
            part = null;
            list = null;
            continue;
        }
        if (!german) continue;
        const heading = /^(={3,6})([^=].*[^=])\1\s*$/.exec(line);
        if (heading) {
            list = null;
            const pos = /\{\{\s*Wortart\s*\|\s*([^|}]+?)\s*\|\s*Deutsch\s*\}\}/.exec(heading[2]);
            if (heading[1].length === 3) {
                part = null;
                if (pos) {
                    const label = PARTS[pos[1]] || pos[1];
                    part = senses.find((s) => s.label === label) || null;
                    if (!part) {
                        part = { label: label, synonyms: [], antonyms: [] };
                        senses.push(part);
                    }
                }
            }
            continue;
        }
        const base = /\{\{\s*Grundformverweis[^|}]*\|\s*([^|}#]+)/.exec(line);
        if (base) {
            const lemma = base[1].trim();
            if (lemma && lemmas.indexOf(lemma) < 0) lemmas.push(lemma);
            continue;
        }
        const block = /^\{\{\s*([^|{}]+?)\s*\}\}\s*$/.exec(line);
        if (block) {
            list = LISTS[block[1]] || null;
            continue;
        }
        if (!part || !list || line.charAt(0) !== ":") continue;
        const terms = part[list.list];
        for (const term of parseLine(line)) {
            if (list.note) term.notes.push(list.note);
            if (!terms.some((t) => normalizeKey(t.text) === normalizeKey(term.text))) terms.push(term);
        }
    }
    return { senses: senses.filter((s) => s.synonyms.length || s.antonyms.length), lemmas: lemmas };
}

/**
 * One line of a list: ":[1, 2] ''salopp:'' [[futtern]], [[mampfen]]; {{ugs.}} [[spachteln]]".
 * @param {string} line
 * @returns {Term[]}
 */
export function parseLine(line) {
    let s = line.replace(/^:+/, "");
    s = s.replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>|<!--[\s\S]*?-->/g, "");
    // Links to other namespaces ("[[Verzeichnis:...]]", "[[w:...]]") are not words.
    s = s.replace(/\[\[[^\]|]*:[^\]]*\]\]/g, "");
    s = s.replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, "$2").replace(/\[\[([^\]]*)\]\]/g, "$1");
    // The numbers of the meanings, also inside a line: "[1]", "[1, 2]", "[1–4]".
    s = s.replace(/(^|[\s;]):?\[[^\]]*\]/g, "$1");
    // Italics are notes, kept whole as a template: "''salopp, abwertend:''".
    s = s.replace(/''((?:(?!'').)*)''/g, function (_, inner) {
        return "{{NOTE|" + String(inner).replace(/[|{}]/g, " ") + "}}";
    });
    /** @type {Term[]} */
    const terms = [];
    for (const segment of splitTop(s, ";")) {
        /** @type {string[]} */
        let notes = [];
        for (const piece of splitTop(segment, ",")) {
            const read = readPiece(piece);
            if (read.notes.length) notes = read.notes;
            for (const text of read.words) {
                if (text.length <= 60) terms.push({ text: text, notes: notes.slice() });
            }
        }
    }
    return terms;
}

/**
 * Splits at a character outside templates and links.
 * @param {string} s
 * @param {string} sep
 * @returns {string[]}
 */
function splitTop(s, sep) {
    /** @type {string[]} */
    const out = [];
    let depth = 0;
    let from = 0;
    for (let i = 0; i < s.length; i++) {
        const two = s.substr(i, 2);
        if (two === "{{" || two === "[[") {
            depth++;
            i++;
        } else if ((two === "}}" || two === "]]") && depth > 0) {
            depth--;
            i++;
        } else if (s.charAt(i) === sep && depth === 0) {
            out.push(s.slice(from, i));
            from = i + 1;
        }
    }
    out.push(s.slice(from));
    return out;
}

/**
 * The notes and the words of a piece between commas.
 * @param {string} piece - "''salopp:'' [[mampfen]]", "{{ugs.|,}} [[Töle]]", "sich [[übergeben]]"
 * @returns {{notes: string[], words: string[]}}
 */
function readPiece(piece) {
    /** @type {string[]} */
    const notes = [];
    let s = piece;
    // {{K|umgangssprachlich|abwertend}} and italics list their notes; {{ugs.|:}} is one.
    let before;
    do {
        before = s;
        s = s.replace(/\{\{([^{}]*)\}\}/g, function (_, inner) {
            const parts = String(inner)
                .split("|")
                .map((p) => p.trim())
                .filter((p) => p && p.indexOf("=") < 0 && !/^[,:;.]$/.test(p));
            if (parts[0] === "K" || parts[0] === "NOTE") notes.push(parts.slice(1).join(", "));
            else if (parts[0]) notes.push(parts[0]);
            return " ";
        });
    } while (s !== before);
    // "(abfahren)" after a word explains it.
    s = s.replace(/\([^()]*\)/g, " ");
    s = s.replace(/<[^>]+>/g, " ");
    const words = s
        .split("/")
        .map((w) => w.replace(/[\s:.]+$/, "").replace(/^[\s:]+/, "").replace(/\s+/g, " "))
        .filter((w) => /[A-Za-zÀ-ɏ]/.test(w));
    return {
        notes: notes
            .map((n) => n.replace(/^[\s(]+|[\s):]+$/g, "").replace(/\s+/g, " "))
            .filter((n) => /[A-Za-zÀ-ɏ]/.test(n)),
        words: words,
    };
}

/**
 * @param {string} word
 * @returns {Promise<LookupResult[]>}
 */
export function lookupDeWiktionary(word) {
    return lookupWiktionary(DE_WIKT_SITE_URL, parsePage, word, true);
}
