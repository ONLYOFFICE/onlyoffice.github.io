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
 * Big Huge Thesaurus (https://words.bighugelabs.com/), English, online.
 * Its terms want each user of a distributed app to use their own API key,
 * so the plugin has none of its own: the user enters theirs.
 */

/** @typedef {import("./mythes.js").Sense} Sense */

export const BHT_KEY_URL = "https://words.bighugelabs.com/account/getkey";
export const BHT_SITE_URL = "https://words.bighugelabs.com/";

const STORAGE_KEY = "UserApiKey_Thesaurus";
// The key earlier versions of the plugin shipped with: it was shared by
// every user, and some saved it as their own. It is not used any more.
const OLD_SHARED_KEY = "34aacef03e39ff2e622f10d1fc5313f3";

/**
 * "key"      - the key is wrong or blocked
 * "limit"    - the key has used up its requests
 * "network"  - no answer
 * @typedef {"key"|"limit"|"network"} BhtErrorCode
 */

export class BhtError extends Error {
    /**
     * @param {BhtErrorCode} code
     * @param {string} message
     */
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}

/**
 * @returns {string}
 */
export function getBhtKey() {
    try {
        const key = localStorage.getItem(STORAGE_KEY) || "";
        return key === OLD_SHARED_KEY ? "" : key;
    } catch (e) {
        return "";
    }
}

/**
 * @param {string} key
 */
export function setBhtKey(key) {
    try {
        if (key) localStorage.setItem(STORAGE_KEY, key);
        else localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
        // Storage off: the key lasts until the plugin closes.
    }
}

const PARTS = ["noun", "verb", "adjective", "adverb"];

/**
 * Whether a word can be asked at all: the word goes in the path of the
 * request, and the service answers a "/" in it (even as %2F) and a path of
 * dots ("..") without the CORS header, which the browser reports as a
 * network error. Such words are not in the thesaurus anyway.
 * @param {string} word
 * @returns {boolean}
 */
export function isAskable(word) {
    const w = word.trim();
    return !!w && w.indexOf("/") < 0 && !/^\.+$/.test(w);
}

/**
 * @param {string} word
 * @param {string} key
 * @returns {Promise<Sense[]>} empty when the word is not found
 */
export function lookupBht(word, key) {
    if (!isAskable(word)) return Promise.resolve([]);
    const url =
        BHT_SITE_URL +
        "api/2/" +
        encodeURIComponent(key) +
        "/" +
        encodeURIComponent(word.trim()) +
        "/json";
    return new Promise(function (resolve, reject) {
        const xhr = new XMLHttpRequest();
        xhr.open("GET", url, true);
        xhr.onload = function () {
            if (xhr.status === 200) {
                try {
                    resolve(toSenses(JSON.parse(xhr.responseText)));
                } catch (e) {
                    resolve([]);
                }
            } else if (xhr.status === 404 || xhr.status === 303) {
                resolve([]);
            } else if (xhr.status === 401 || xhr.status === 403) {
                reject(new BhtError("key", "Invalid API key"));
            } else if (xhr.status === 500) {
                // The service answers 500 both for a key it does not know
                // ("500 Inactive key") and for one over its limit ("500
                // Usage Exceeded"); only the status text tells them apart.
                if (/usage|exceed|limit/i.test(xhr.statusText)) {
                    reject(new BhtError("limit", "Usage limit exceeded"));
                } else {
                    reject(new BhtError("key", "Invalid API key"));
                }
            } else {
                reject(new BhtError("network", "HTTP " + xhr.status));
            }
        };
        xhr.onerror = function () {
            reject(new BhtError("network", "Network error"));
        };
        xhr.send();
    });
}

/**
 * @param {any} json - { noun: { syn: [...], ant: [...] }, verb: ... }
 * @returns {Sense[]}
 */
function toSenses(json) {
    /** @type {Sense[]} */
    const senses = [];
    for (const part of PARTS) {
        const p = json && json[part];
        if (!p) continue;
        /** @param {any} list */
        const terms = (list) =>
            Array.isArray(list)
                ? list.filter((t) => typeof t === "string" && t).map((t) => ({ text: t, notes: [] }))
                : [];
        const sense = { label: part, synonyms: terms(p.syn), antonyms: terms(p.ant) };
        if (sense.synonyms.length || sense.antonyms.length) senses.push(sense);
    }
    return senses;
}
