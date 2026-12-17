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
 * The answers of the online thesauri, kept in the browser for a month so
 * that a word is asked once: their servers are free and shared, and the
 * author of JeuxDeMots asked for it. Errors are not kept, an empty answer
 * is. Without the browser storage the answers are kept until the plugin
 * closes.
 */

import * as store from "./store.js";

/** @typedef {import("./dictionaries.js").LookupResult} LookupResult */

const MAX_AGE = 30 * 24 * 60 * 60 * 1000;

/** @type {Map<string, LookupResult[]>} */
const memory = new Map();
let pruned = false;

/**
 * @returns {boolean}
 */
function canStore() {
    return store.isStoreAvailable();
}

/**
 * @param {string} source - "fr-jdm", "fr-wikt"
 * @param {string} word
 * @param {(word: string) => Promise<LookupResult[]>} ask
 * @param {number} [now]
 * @returns {Promise<LookupResult[]>}
 */
export async function cachedLookup(source, word, ask, now) {
    const time = now === undefined ? Date.now() : now;
    const id = source + "\n" + word;
    const kept = memory.get(id);
    if (kept) return kept;

    if (canStore()) {
        if (!pruned) {
            pruned = true;
            store.pruneOnline(time - MAX_AGE).catch(function () {});
        }
        try {
            const record = await store.getOnline(source, word);
            if (record && record.time >= time - MAX_AGE && Array.isArray(record.results)) {
                memory.set(id, record.results);
                return record.results;
            }
        } catch (e) {
            // The storage may be blocked or full: ask the server instead.
        }
    }

    const results = await ask(word);
    memory.set(id, results);
    if (canStore()) {
        store.putOnline({ source: source, word: word, time: time, results: results }).catch(function () {});
    }
    return results;
}

/**
 * For the tests: forgets the answers kept in memory.
 */
export function clearMemory() {
    memory.clear();
    pruned = false;
}
