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
 * The Wiktionaries online: German, French, Italian, Spanish, and the Chinese
 * thesaurus of the English Wiktionary.
 * This part asks the pages and puts the results together; each language
 * has its own reader of a page, since every Wiktionary writes its pages its
 * own way.
 *
 * The texts are under CC BY-SA 4.0: the footer names the source and links
 * the page. Wikimedia asks browser code to name itself in Api-User-Agent,
 * and lets an anonymous browser make 200 requests a minute; a lookup makes
 * one or two.
 */

import { normalizeKey } from "./mythes.js";

/** @typedef {import("./mythes.js").Sense} Sense */
/** @typedef {import("./mythes.js").Term} Term */
/** @typedef {import("./dictionaries.js").LookupResult} LookupResult */

export const WIKT_LICENSE_URL = "https://creativecommons.org/licenses/by-sa/4.0/";
const USER_AGENT = "ONLYOFFICE-Thesaurus-plugin/2.0 (https://github.com/ONLYOFFICE/onlyoffice.github.io)";

/** Base forms looked up for one word at most. */
const MAX_LEMMAS = 5;
/** Terms of its own from which a page is not looked up as a form of another word. */
const MIN_OWN_TERMS = 3;

/**
 * "limit"   - Wikimedia asks to slow down (429)
 * "network" - no answer, or not one that can be read
 * @typedef {"limit"|"network"} WiktErrorCode
 */

export class WiktError extends Error {
    /**
     * @param {WiktErrorCode} code
     * @param {string} message
     */
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}

/**
 * @typedef {Object} ParsedPage
 * @property {Sense[]} senses
 * @property {string[]} lemmas - the base forms a form of a word points to
 */

/**
 * @param {string} site - "https://fr.wiktionary.org/"
 * @param {string} title
 * @returns {string}
 */
export function pageUrl(site, title) {
    return site + "wiki/" + encodeURIComponent(title.replace(/ /g, "_"));
}

/**
 * @typedef {Object} Pages
 * @property {Map<string, string>} texts - final title -> wikitext
 * @property {(title: string) => string} resolve - asked title -> final title
 */

/**
 * @param {string} site - "https://fr.wiktionary.org/"
 * @param {string[]} titles
 * @returns {Promise<Pages>}
 */
export function fetchPages(site, titles) {
    const url =
        site +
        "w/api.php" +
        "?action=query&prop=revisions&rvprop=content&rvslots=main&redirects=1" +
        "&format=json&formatversion=2&origin=*&titles=" +
        encodeURIComponent(titles.join("|"));
    return new Promise(function (resolve, reject) {
        const xhr = new XMLHttpRequest();
        xhr.open("GET", url, true);
        xhr.setRequestHeader("Api-User-Agent", USER_AGENT);
        xhr.onload = function () {
            if (xhr.status === 429) {
                reject(new WiktError("limit", "Too many requests"));
                return;
            }
            if (xhr.status !== 200) {
                reject(new WiktError("network", "HTTP " + xhr.status));
                return;
            }
            try {
                resolve(readPages(JSON.parse(xhr.responseText)));
            } catch (e) {
                reject(new WiktError("network", "Unreadable answer"));
            }
        };
        xhr.onerror = function () {
            reject(new WiktError("network", "Network error"));
        };
        xhr.send();
    });
}

/**
 * @param {any} json - the answer of action=query, formatversion=2
 * @returns {Pages}
 */
export function readPages(json) {
    const query = (json && json.query) || {};
    /** @type {Map<string, string>} */
    const texts = new Map();
    for (const page of query.pages || []) {
        const rev = page && !page.missing && page.revisions && page.revisions[0];
        const content = rev && rev.slots && rev.slots.main && rev.slots.main.content;
        if (typeof content === "string") texts.set(page.title, content);
    }
    /** @type {Map<string, string>} */
    const moves = new Map();
    for (const n of (query.normalized || []).concat(query.redirects || [])) {
        if (n && n.from && n.to) moves.set(n.from, n.to);
    }
    return {
        texts: texts,
        resolve: function (title) {
            let t = title;
            for (let i = 0; i < 3 && moves.has(t); i++) t = /** @type {string} */ (moves.get(t));
            return t;
        },
    };
}

/**
 * Looks a word up as written and in lower case ("Belles" at the start of a
 * sentence is "belles"), then the base forms its pages point to.
 * @param {string} site - "https://fr.wiktionary.org/"
 * @param {(wikitext: string) => ParsedPage} parsePage - reads the part of a page in the site's language
 * @param {string} word
 * @param {boolean} [capitalized] - also as a noun is written, for German: "haus" is "Haus"
 * @returns {Promise<LookupResult[]>}
 */
export async function lookupWiktionary(site, parsePage, word, capitalized) {
    const w = word.trim().replace(/\s+/g, " ");
    if (!w) return [];

    const titles = [w];
    const lower = w.toLowerCase();
    if (titles.indexOf(lower) < 0) titles.push(lower);
    const upper = lower.charAt(0).toUpperCase() + lower.slice(1);
    if (capitalized && titles.indexOf(upper) < 0) titles.push(upper);
    /** @type {LookupResult[]} */
    const results = [];
    /** @type {Set<string>} */
    const done = new Set();
    /** @type {string[]} */
    const lemmas = [];

    const pages = await fetchPages(site, titles);
    for (const asked of titles) {
        const title = pages.resolve(asked);
        if (done.has(title)) continue;
        done.add(title);
        const text = pages.texts.get(title);
        if (text === undefined) continue;
        const page = parsePage(text);
        const own = addResult(results, title, undefined, page.senses);
        // A word with meanings of its own is rarely meant as the form of
        // another: "Essen" is not "Esse", "schön" not "schönen". A page with
        // a word or two ("casas": "casa") still leads to its base form.
        if (own >= MIN_OWN_TERMS) continue;
        for (const lemma of page.lemmas) {
            if (lemmas.indexOf(lemma) < 0 && titles.indexOf(lemma) < 0) lemmas.push(lemma);
        }
    }

    const wanted = lemmas.slice(0, MAX_LEMMAS);
    if (wanted.length) {
        const more = await fetchPages(site, wanted);
        for (const asked of wanted) {
            const title = more.resolve(asked);
            if (done.has(title)) continue;
            done.add(title);
            const text = more.texts.get(title);
            if (text === undefined) continue;
            addResult(results, title, w, parsePage(text).senses);
        }
    }
    return results;
}

/**
 * Adds the meanings of a page, without the word itself among its synonyms.
 * @param {LookupResult[]} results
 * @param {string} title
 * @param {string | undefined} from
 * @param {Sense[]} senses
 * @returns {number} the number of terms added
 */
function addResult(results, title, from, senses) {
    const key = normalizeKey(title);
    /** @param {Term} t */
    const other = (t) => normalizeKey(t.text) !== key;
    const kept = senses
        .map((s) => ({ label: s.label, synonyms: s.synonyms.filter(other), antonyms: s.antonyms.filter(other) }))
        .filter((s) => s.synonyms.length || s.antonyms.length);
    if (!kept.length) return 0;
    /** @type {LookupResult} */
    const result = { word: title, senses: kept };
    if (from) result.from = from;
    results.push(result);
    return kept.reduce((n, s) => n + s.synonyms.length + s.antonyms.length, 0);
}
