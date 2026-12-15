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
 * Traditional Chinese to Simplified, with the tables of OpenCC
 * (https://github.com/BYVoid/OpenCC, Apache 2.0): the Chinese thesaurus of
 * the English Wiktionary writes Traditional characters. The tables are
 * downloaded from a pinned commit on the first lookup, about 110 KB, and
 * kept for the session; they are not part of the plugin.
 *
 * A phrase of TSPhrases.txt is converted as a whole ("一目瞭然" ->
 * "一目了然"); any other character by TSCharacters.txt, its first value
 * where it has several.
 */

import { downloadFirst, githubUrls } from "./download.js";

export const OPENCC_REPOSITORY = "BYVoid/OpenCC";
export const OPENCC_COMMIT = "73c59b131d602223e91a02d6d094f787488160a9";
/** SHA-256 of the tables at that commit: a download with other bytes is not used. */
const OPENCC_SHA256 = {
    "TSCharacters.txt": "9ff46a7d30e5765375eb13d33f2b03a34d298913caf2b120380679f33ae1642d",
    "TSPhrases.txt": "1b1e60a3d50492bc088bcd4372152570b5f0ccbe2ded0b66c90b6b8eeb5f849f",
};

/**
 * @typedef {Object} Converter
 * @property {Map<string, string>} chars - one character -> its simplified form
 * @property {Map<string, string>} phrases - several characters -> their simplified form
 * @property {number} longest - characters in the longest phrase
 */

/**
 * Reads OpenCC tables: lines "key<TAB>value value", "#" for comments.
 * @param {string} chars - TSCharacters.txt
 * @param {string} phrases - TSPhrases.txt
 * @returns {Converter}
 */
export function readTables(chars, phrases) {
    /**
     * @param {string} text
     * @returns {Map<string, string>}
     */
    function read(text) {
        /** @type {Map<string, string>} */
        const map = new Map();
        for (const line of text.split(/\r?\n/)) {
            if (!line || line.charAt(0) === "#") continue;
            const tab = line.indexOf("\t");
            if (tab < 1) continue;
            const value = line.slice(tab + 1).trim().split(/\s+/)[0];
            if (value) map.set(line.slice(0, tab), value);
        }
        return map;
    }
    const p = read(phrases);
    let longest = 0;
    p.forEach(function (_, key) {
        longest = Math.max(longest, Array.from(key).length);
    });
    return { chars: read(chars), phrases: p, longest: longest };
}

/**
 * @param {Converter} converter
 * @param {string} text - in Traditional characters
 * @returns {string} in Simplified characters
 */
export function toSimplified(converter, text) {
    const chars = Array.from(text);
    let out = "";
    let i = 0;
    while (i < chars.length) {
        let done = false;
        for (let n = Math.min(converter.longest, chars.length - i); n > 1; n--) {
            const phrase = converter.phrases.get(chars.slice(i, i + n).join(""));
            if (phrase !== undefined) {
                out += phrase;
                i += n;
                done = true;
                break;
            }
        }
        if (done) continue;
        const c = chars[i];
        const s = converter.chars.get(c);
        out += s === undefined ? c : s;
        i++;
    }
    return out;
}

/** @type {Promise<Converter> | null} */
let loading = null;

/**
 * The converter, downloaded once a session. A failed download is tried
 * again on the next lookup.
 * @returns {Promise<Converter>}
 */
export function loadConverter() {
    if (!loading) {
        const file = (/** @type {"TSCharacters.txt" | "TSPhrases.txt"} */ name) =>
            downloadFirst(
                githubUrls(OPENCC_REPOSITORY, OPENCC_COMMIT, "data/dictionary/" + name, true),
                OPENCC_SHA256[name],
            );
        const decode = (/** @type {Uint8Array} */ b) => new TextDecoder("utf-8").decode(b);
        loading = Promise.all([file("TSCharacters.txt"), file("TSPhrases.txt")]).then(
            function (files) {
                return readTables(decode(files[0]), decode(files[1]));
            },
        );
        loading.catch(function () {
            loading = null;
        });
    }
    return loading;
}
