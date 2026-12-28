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
 * Wiktionnaire (https://fr.wiktionary.org/), the French Wiktionary, online.
 *
 * The synonyms and antonyms of a word are read from the "Synonymes" and
 * "Antonymes" sections of the French part of its page, one meaning per
 * part of speech. A page of a form of a word ("maisons", "belles",
 * "allions") points to the base form ("''Pluriel de'' [[maison]]"), which
 * is then looked up too.
 *
 * The requests and the license: see wiktionary.js.
 */

import { normalizeKey } from "./mythes.js";
import { lookupWiktionary, pageUrl as sitePageUrl } from "./wiktionary.js";

/** @typedef {import("./mythes.js").Sense} Sense */
/** @typedef {import("./mythes.js").Term} Term */
/** @typedef {import("./dictionaries.js").LookupResult} LookupResult */
/** @typedef {import("./wiktionary.js").ParsedPage} ParsedPage */

export const WIKT_SITE_URL = "https://fr.wiktionary.org/";

/**
 * @param {string} title
 * @returns {string}
 */
export function pageUrl(title) {
    return sitePageUrl(WIKT_SITE_URL, title);
}

/** Parts of speech with a label the plugin translates; others keep their French name. */
/** @type {Record<string, string>} */
const PARTS = { nom: "noun", verbe: "verb", adjectif: "adjective", adverbe: "adverb" };

/**
 * Templates that are not notes on a word: layout, links, references.
 */
const NOT_NOTES = /^(\(|\)|w|lien|l|réf|ref|r|source|voir|cf|term|ébauche|lang|siècle|date|pc|smcp|sp|nom w pc|ws|wp)$/i;

/**
 * Reads the French part of a Wiktionnaire page.
 * @param {string} wikitext
 * @returns {ParsedPage}
 */
export function parsePage(wikitext) {
    const french = frenchPart(wikitext);
    /** @type {Sense[]} */
    const senses = [];
    /** @type {string[]} */
    const lemmas = [];
    /** @type {Sense | null} */
    let part = null;
    /** @type {"synonyms"|"antonyms"|"lemmas"|null} */
    let list = null;

    function flush() {
        if (part && (part.synonyms.length || part.antonyms.length)) senses.push(part);
        part = null;
        list = null;
    }

    for (const line of french.split(/\r?\n/)) {
        const heading = /^(={3,6})\s*(.*?)\s*\1\s*(?:<!--.*-->\s*)?$/.exec(line);
        if (heading) {
            const s = /\{\{\s*S\s*\|([^|}]+)((?:\|[^}]*)?)\}\}/.exec(heading[2]);
            const name = s ? s[1].trim() : "";
            const args = s ? s[2].split("|").map((a) => a.trim()) : [];
            if (heading[1].length === 3) {
                flush();
                if (s && args.indexOf("fr") >= 0) {
                    part = { label: PARTS[name] || name, synonyms: [], antonyms: [] };
                    if (args.indexOf("flexion") >= 0) list = "lemmas";
                }
            } else if (part) {
                list =
                    name === "synonymes" || name === "quasi-synonymes"
                        ? "synonyms"
                        : name === "antonymes"
                          ? "antonyms"
                          : null;
            }
            continue;
        }
        if (!part || !list) continue;
        if (list === "lemmas") {
            const target = formOf(line);
            if (target && lemmas.indexOf(target) < 0) lemmas.push(target);
            continue;
        }
        if (line.charAt(0) === "*") {
            for (const term of parseItem(line)) {
                const terms = part[list];
                if (!terms.some((t) => normalizeKey(t.text) === normalizeKey(term.text))) terms.push(term);
            }
        }
    }
    flush();
    return { senses: senses, lemmas: lemmas };
}

/**
 * @param {string} wikitext
 * @returns {string} the "== {{langue|fr}} ==" part, empty when there is none
 */
function frenchPart(wikitext) {
    const start = /^==\s*\{\{\s*langue\s*\|\s*fr\s*\}\}\s*==\s*$/m.exec(wikitext);
    if (!start) return "";
    const rest = wikitext.slice(start.index + start[0].length);
    const end = /^==[^=]/m.exec(rest);
    return end ? rest.slice(0, end.index) : rest;
}

/**
 * The base form a definition line of a form points to:
 * "# ''Pluriel de'' [[aller#fr-verb|aller]]." -> "aller". Only the link right
 * after the italic words counts: a form page can have senses of its own, with
 * other links. Links to other namespaces ("[[w:...]]") are left out.
 * @param {string} line
 * @returns {string}
 */
function formOf(line) {
    const m =
        /^#\s*(?:\{\{[^}]*\}\}\s*)*''(?:(?!'').)+''\s*(?:\[\[([^\]|#]*)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]|\{\{\s*lien\s*\|([^|}]+))/.exec(
            line,
        );
    const target = m ? (m[1] || m[2] || "").trim() : "";
    return target && target.indexOf(":") < 0 ? target : "";
}

/**
 * One line of a list of synonyms or antonyms: "* [[formose]] {{poétique|nocat=1}}"
 * gives "formose" with the note "poétique". A line of several words
 * separated by commas gives one term for each.
 * @param {string} line
 * @returns {Term[]}
 */
export function parseItem(line) {
    /** @type {string[]} */
    const notes = [];
    let s = line.replace(/^[*#:]+\s*/, "");
    s = s.replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>|<!--[\s\S]*?-->/g, "");
    // {{lien|mot|fr}} is a link written as a template.
    s = s.replace(/\{\{\s*lien\s*\|([^|{}]+)[^{}]*\}\}/g, "$1");
    // Other templates, innermost first, become notes or go.
    let before;
    do {
        before = s;
        s = s.replace(/\{\{([^{}]*)\}\}/g, function (_, inner) {
            const name = String(inner).split("|")[0].trim();
            if (name.length > 1 && !NOT_NOTES.test(name) && name.indexOf("=") < 0) notes.push(name);
            return "";
        });
    } while (s !== before);
    s = s.replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, "$2");
    s = s.replace(/\[\[([^\]]*)\]\]/g, function (_, target) {
        return String(target).split("#")[0];
    });
    s = s.replace(/<[^>]+>/g, "");
    s = s.replace(/'''?/g, "");
    let m;
    while ((m = /^\(([^()]*)\)\s*:?\s*/.exec(s))) {
        notes.push(m[1].trim());
        s = s.slice(m[0].length);
    }
    while ((m = /\s*\(([^()]*)\)\s*$/.exec(s)) && m.index > 0) {
        notes.push(m[1].trim());
        s = s.slice(0, m.index);
    }
    /** @type {Term[]} */
    const terms = [];
    for (const part of s.split(/\s*[,;]\s*/)) {
        const text = part.replace(/[\s.:]+$/, "").replace(/^\s+/, "").replace(/\s+/g, " ");
        if (!text || text.length > 60 || text.indexOf("|") >= 0) continue;
        // "(1, 2)" numbers the senses of the page: it says nothing without them.
        terms.push({ text: text, notes: notes.filter((n) => n && !/^[\d\s,.\-–à]+$/.test(n)) });
    }
    return terms;
}

/**
 * @param {string} word
 * @returns {Promise<LookupResult[]>}
 */
export function lookupWiktionnaire(word) {
    return lookupWiktionary(WIKT_SITE_URL, parsePage, word);
}
