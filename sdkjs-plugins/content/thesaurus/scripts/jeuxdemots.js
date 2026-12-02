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
 * JeuxDeMots (https://www.jeuxdemots.org/), the French lexical network of
 * the LIRMM (Université de Montpellier), online through its API.
 *
 * One request gives the synonyms (relation 5), the antonyms (7) and the
 * base forms (19) of a word. The weight of a relation says how sure the
 * players are of it: negative ones are wrong, the heaviest come first.
 * A form of a word ("belles", "allions") without relations of its own is
 * looked up by its base forms.
 *
 * The data is CC0. Its author allowed the plugin to use the API, one
 * request per word looked up, and asked to keep the answers: see
 * online-cache.js.
 */

import { normalizeKey } from "./mythes.js";

/** @typedef {import("./mythes.js").Term} Term */
/** @typedef {import("./dictionaries.js").LookupResult} LookupResult */

export const JDM_SITE_URL = "https://www.jeuxdemots.org/";
const API_URL = "https://jdm-api.demo.lirmm.fr/v0/relations/from/";

const R_SYN = 5;
const R_ANTO = 7;
const R_LEMMA = 19;

const MAX_SYNONYMS = 40;
const MAX_ANTONYMS = 20;
/** Base forms looked up for one word at most. */
const MAX_LEMMAS = 3;
/**
 * A base form is shown only when its best relation weighs this much: the
 * weak ones are guesses ("belles" -> "bel", whose synonyms are English).
 */
const MIN_LEMMA_WEIGHT = 40;
/** A small request that always succeeds, to tell an unknown word from a server down. */
const PROBE_URL = API_URL + "maison?types_ids=" + 19;

/**
 * "limit"   - the server asks to slow down (429)
 * "network" - no answer, or not one that can be read
 * @typedef {"limit"|"network"} JdmErrorCode
 */

export class JdmError extends Error {
    /**
     * @param {JdmErrorCode} code
     * @param {string} message
     */
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}

/**
 * The page of a word on the site, linked under the results.
 * @param {string} word
 * @returns {string}
 */
export function pageUrl(word) {
    return JDM_SITE_URL + "diko.php?gotermsubmit=Chercher&gotermrel=" + encodeURIComponent(word);
}

/**
 * @typedef {Object} Relations
 * @property {string} word - the word the relations come from, as the network writes it
 * @property {Term[]} synonyms
 * @property {Term[]} antonyms
 * @property {string[]} lemmas - its base forms, other than itself
 * @property {number} best - the weight of its strongest synonym or antonym
 */

/**
 * Reads an answer of /v0/relations/from/{word}.
 * @param {any} json
 * @param {string} asked
 * @returns {Relations}
 */
export function readRelations(json, asked) {
    /** @type {Map<number, any>} */
    const nodes = new Map();
    for (const n of (json && json.nodes) || []) {
        if (n && typeof n.id === "number") nodes.set(n.id, n);
    }
    const relations = ((json && json.relations) || []).filter((r) => r && r.w > 0);
    const from = relations.length ? nodes.get(relations[0].node1) : null;
    const word = from && typeof from.name === "string" ? from.name : asked;
    const self = normalizeKey(word);

    let best = 0;

    /**
     * @param {number} type
     * @returns {string[]}
     */
    function targets(type) {
        /** @type {string[]} */
        const out = [];
        const seen = new Set([self]);
        relations
            .filter((r) => r.type === type)
            .sort((a, b) => b.w - a.w)
            .forEach(function (r) {
                const node = nodes.get(r.node2);
                // Type 1 is a term. Names with ">" are one meaning of a term
                // ("gracieux>108166"), with ":" another language ("en:pretty"),
                // with "_" or "::" the network's own notes, with "(" a name
                // told apart from another ("Békésy (audiométrie automatique)").
                if (!node || node.type !== 1 || typeof node.name !== "string") return;
                const name = node.name.trim();
                if (!name || /[>:_=(]/.test(name)) return;
                const key = normalizeKey(name);
                if (seen.has(key)) return;
                seen.add(key);
                out.push(name);
                if (type !== R_LEMMA && r.w > best) best = r.w;
            });
        return out;
    }

    /** @param {string} text @returns {Term} */
    const term = (text) => ({ text: text, notes: [] });
    return {
        word: word,
        synonyms: targets(R_SYN).slice(0, MAX_SYNONYMS).map(term),
        antonyms: targets(R_ANTO).slice(0, MAX_ANTONYMS).map(term),
        lemmas: targets(R_LEMMA).slice(0, MAX_LEMMAS),
        best: best,
    };
}

/**
 * @param {string} word
 * @param {number[]} types
 * @returns {Promise<Relations | null>} null when the network does not know the word
 */
function fetchRelations(word, types) {
    const url =
        API_URL +
        encodeURIComponent(word) +
        "?" +
        types.map((t) => "types_ids=" + t).join("&") +
        "&min_weight=1";
    return new Promise(function (resolve, reject) {
        const xhr = new XMLHttpRequest();
        xhr.open("GET", url, true);
        xhr.onload = function () {
            if (xhr.status === 429) {
                reject(new JdmError("limit", "Too many requests"));
                return;
            }
            /** @type {any} */
            let json = null;
            try {
                json = JSON.parse(xhr.responseText);
            } catch (e) {
                // Read below as an answer that cannot be read.
            }
            // An unknown word comes as an error whose status_code is 404.
            if (xhr.status === 404 || (json && json.status_code === 404)) {
                resolve(null);
                return;
            }
            if (xhr.status !== 200 || !json) {
                reject(new JdmError("network", "HTTP " + xhr.status));
                return;
            }
            resolve(readRelations(json, word));
        };
        xhr.onerror = function () {
            // The server answers an unknown word without the header that lets
            // the browser read it: it looks like no answer at all. Ask for a
            // known word to tell which.
            probe().then(
                function () {
                    resolve(null);
                },
                function () {
                    reject(new JdmError("network", "Network error"));
                },
            );
        };
        xhr.send();
    });
}

/**
 * @returns {Promise<void>} resolves when the server answers
 */
function probe() {
    return new Promise(function (resolve, reject) {
        const xhr = new XMLHttpRequest();
        xhr.open("GET", PROBE_URL, true);
        xhr.onload = function () {
            if (xhr.status === 200) resolve();
            else reject(new Error("HTTP " + xhr.status));
        };
        xhr.onerror = function () {
            reject(new Error("Network error"));
        };
        xhr.send();
    });
}

/**
 * Looks a word up as written, then in lower case ("Belles" at the start of
 * a sentence is "belles"), then by its base forms when it has no synonyms
 * or antonyms of its own.
 * @param {string} word
 * @returns {Promise<LookupResult[]>}
 */
export async function lookupJeuxDeMots(word) {
    const w = word.trim().replace(/\s+/g, " ");
    if (!w) return [];
    let found = await fetchRelations(w, [R_SYN, R_ANTO, R_LEMMA]);
    if (w !== w.toLowerCase() && (!found || !hasTerms(found))) {
        const lower = await fetchRelations(w.toLowerCase(), [R_SYN, R_ANTO, R_LEMMA]);
        if (lower && (!found || hasTerms(lower) || lower.lemmas.length)) found = lower;
    }
    if (!found) return [];
    if (hasTerms(found)) return [toResult(found)];

    /** @type {LookupResult[]} */
    const results = [];
    for (const lemma of found.lemmas) {
        const base = await fetchRelations(lemma, [R_SYN, R_ANTO]);
        if (base && hasTerms(base) && base.best >= MIN_LEMMA_WEIGHT) results.push(toResult(base, w));
    }
    return results;
}

/**
 * @param {Relations} r
 * @returns {boolean}
 */
function hasTerms(r) {
    return r.synonyms.length > 0 || r.antonyms.length > 0;
}

/**
 * @param {Relations} r
 * @param {string} [from]
 * @returns {LookupResult}
 */
function toResult(r, from) {
    /** @type {LookupResult} */
    const result = { word: r.word, senses: [{ label: "", synonyms: r.synonyms, antonyms: r.antonyms }] };
    if (from) result.from = from;
    return result;
}
