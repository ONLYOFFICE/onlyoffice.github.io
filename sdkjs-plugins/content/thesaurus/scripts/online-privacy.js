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

/*
 * What the online thesauri may be sent. A word goes out only after the
 * user allows the service that receives it, once per service. A selection
 * is sent by itself only when it is one plain word: anything else (a whole
 * cell, digits, an address, several words) waits for the Lookup button.
 */

/**
 * @typedef {Object} Provider
 * @property {string} name - who receives the words
 * @property {string} privacyUrl - its privacy policy
 */

/** @type {Record<"wikimedia" | "bht" | "jdm", Provider>} */
export const PROVIDERS = {
    wikimedia: {
        name: "Wikimedia Foundation (Wiktionary)",
        privacyUrl: "https://foundation.wikimedia.org/wiki/Policy:Privacy_policy",
    },
    bht: {
        name: "Big Huge Thesaurus",
        privacyUrl: "https://words.bighugelabs.com/site/privacy",
    },
    jdm: {
        name: "LIRMM (JeuxDeMots)",
        privacyUrl: "https://www.lirmm.fr/informations-legales",
    },
};

/** @typedef {keyof typeof PROVIDERS} ProviderId */

const STORAGE_KEY = "Thesaurus_OnlineAllowed";

/** Allowed in this session where the browser keeps nothing. */
/** @type {Set<string>} */
const allowedHere = new Set();

/**
 * @returns {string[]}
 */
function readAllowed() {
    try {
        const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
        return Array.isArray(list) ? list.filter((x) => typeof x === "string") : [];
    } catch (e) {
        return [];
    }
}

/**
 * @param {ProviderId} id
 * @returns {boolean}
 */
export function isAllowed(id) {
    return allowedHere.has(id) || readAllowed().indexOf(id) >= 0;
}

/**
 * @param {ProviderId} id
 */
export function allow(id) {
    allowedHere.add(id);
    const list = readAllowed();
    if (list.indexOf(id) >= 0) return;
    list.push(id);
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (e) {
        // Allowed for this session only.
    }
}

/** Longer text is not sent by itself, even as one word. */
export const MAX_PLAIN_WORD = 40;
/** Chinese and Japanese write no spaces: a longer run is a phrase. */
const MAX_PLAIN_IDEOGRAPHS = 8;

/**
 * Whether a selection is one plain word, which may be sent by itself: no
 * spaces, digits or signs other than an apostrophe and a hyphen inside.
 * @param {string} text
 * @returns {boolean}
 */
export function isPlainWord(text) {
    const word = text.trim();
    if (!word || word.length > MAX_PLAIN_WORD) return false;
    // Spaces; ASCII digits and signs except ' and -; Latin-1 signs; general
    // punctuation except the apostrophe U+2019; CJK and fullwidth signs.
    if (/[\s0-9!-&(-,./:-@[-`{-~\u00a0-\u00bf\u2010-\u2018\u201a-\u2027\u2030-\u205e\u3000-\u303f\uff01-\uff20\uff3b-\uff40\uff5b-\uff65]/.test(word)) {
        return false;
    }
    if (/^['\u2019-]|['\u2019-]$/.test(word)) return false;
    const ideographs = word.match(/[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/g);
    return !ideographs || ideographs.length <= MAX_PLAIN_IDEOGRAPHS;
}
