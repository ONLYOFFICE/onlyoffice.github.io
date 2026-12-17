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
 * The downloaded dictionaries, kept in IndexedDB of the plugin's origin.
 *
 * entries      - [lang, key] -> one headword of a thesaurus
 * dictionaries - lang -> what is installed for the language
 * files        - "<lang>.aff" / "<lang>.dic" -> a Hunspell file, in UTF-8
 */

/** @typedef {import("./mythes.js").ThesaurusEntry} ThesaurusEntry */

/**
 * @typedef {Object} StoredEntry
 * @property {string} lang
 * @property {string} key
 * @property {string} word
 * @property {string[]} senses
 */

/**
 * @typedef {Object} InstalledDictionary
 * @property {string} lang
 * @property {string} commit - the commits of the files it was made from
 * @property {number} entries
 * @property {number} installed - Date.now() when it was written
 */

const DB_NAME = "onlyoffice-thesaurus";
const DB_VERSION = 2;

/** @type {Promise<IDBDatabase> | null} */
let dbPromise = null;

/**
 * @returns {boolean}
 */
export function isStoreAvailable() {
    try {
        return typeof indexedDB !== "undefined" && indexedDB !== null;
    } catch (e) {
        return false;
    }
}

/**
 * @returns {Promise<IDBDatabase>}
 */
function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = function () {
            const db = request.result;
            if (!db.objectStoreNames.contains("entries")) {
                db.createObjectStore("entries", { keyPath: ["lang", "key"] });
            }
            if (!db.objectStoreNames.contains("dictionaries")) {
                db.createObjectStore("dictionaries", { keyPath: "lang" });
            }
            if (!db.objectStoreNames.contains("files")) {
                db.createObjectStore("files", { keyPath: "id" });
            }
            if (!db.objectStoreNames.contains("online")) {
                db.createObjectStore("online", { keyPath: ["source", "word"] });
            }
        };
        request.onsuccess = function () {
            const db = request.result;
            // Another tab of the editor upgrading the database closes this one.
            db.onversionchange = function () {
                db.close();
                dbPromise = null;
            };
            resolve(db);
        };
        request.onerror = function () {
            dbPromise = null;
            reject(request.error);
        };
        request.onblocked = function () {
            dbPromise = null;
            reject(new Error("The dictionary storage is blocked by another window"));
        };
    });
    return dbPromise;
}

/**
 * @param {IDBRequest} request
 * @returns {Promise<any>}
 */
function result(request) {
    return new Promise(function (resolve, reject) {
        request.onsuccess = function () {
            resolve(request.result);
        };
        request.onerror = function () {
            reject(request.error);
        };
    });
}

/**
 * @param {IDBTransaction} tx
 * @returns {Promise<void>}
 */
function done(tx) {
    return new Promise(function (resolve, reject) {
        tx.oncomplete = function () {
            resolve();
        };
        tx.onerror = function () {
            reject(tx.error);
        };
        tx.onabort = function () {
            reject(tx.error || new Error("Transaction aborted"));
        };
    });
}

/**
 * All entries of one language, as a key range of the "entries" store:
 * [lang] sorts before every [lang, key], and an array after any string.
 * @param {string} lang
 * @returns {IDBKeyRange}
 */
function langRange(lang) {
    return IDBKeyRange.bound([lang], [lang, []]);
}

/**
 * @param {string} lang
 * @returns {Promise<InstalledDictionary | undefined>}
 */
export async function getInstalled(lang) {
    const db = await openDb();
    return result(db.transaction("dictionaries").objectStore("dictionaries").get(lang));
}

/**
 * @returns {Promise<InstalledDictionary[]>}
 */
export async function listInstalled() {
    const db = await openDb();
    return result(db.transaction("dictionaries").objectStore("dictionaries").getAll());
}

/**
 * @param {InstalledDictionary} info
 * @returns {Promise<void>}
 */
export async function setInstalled(info) {
    const db = await openDb();
    const tx = db.transaction("dictionaries", "readwrite");
    tx.objectStore("dictionaries").put(info);
    return done(tx);
}

/**
 * @param {string} lang
 * @param {ThesaurusEntry[]} entries
 * @returns {Promise<void>}
 */
export async function putEntries(lang, entries) {
    const db = await openDb();
    const tx = db.transaction("entries", "readwrite");
    const store = tx.objectStore("entries");
    for (const e of entries) {
        store.put({ lang: lang, key: e.key, word: e.word, senses: e.senses });
    }
    return done(tx);
}

/**
 * @param {string} lang
 * @param {string} key
 * @returns {Promise<StoredEntry | undefined>}
 */
export async function getEntry(lang, key) {
    const db = await openDb();
    return result(db.transaction("entries").objectStore("entries").get([lang, key]));
}

/**
 * @param {string} id
 * @param {Uint8Array} bytes
 * @returns {Promise<void>}
 */
export async function putFile(id, bytes) {
    const db = await openDb();
    const tx = db.transaction("files", "readwrite");
    tx.objectStore("files").put({ id: id, bytes: bytes });
    return done(tx);
}

/**
 * @param {string} id
 * @returns {Promise<Uint8Array | undefined>}
 */
export async function getFile(id) {
    const db = await openDb();
    const record = await result(db.transaction("files").objectStore("files").get(id));
    return record ? record.bytes : undefined;
}

/**
 * Removes everything stored for a language.
 * @param {string} lang
 * @returns {Promise<void>}
 */
export async function removeLanguage(lang) {
    const db = await openDb();
    const tx = db.transaction(["entries", "dictionaries", "files"], "readwrite");
    tx.objectStore("dictionaries").delete(lang);
    tx.objectStore("entries").delete(langRange(lang));
    tx.objectStore("files").delete(lang + ".aff");
    tx.objectStore("files").delete(lang + ".dic");
    return done(tx);
}

/**
 * The answer an online thesaurus gave for a word, kept to ask it only once.
 * @typedef {Object} OnlineRecord
 * @property {string} source - "fr-jdm", "fr-wikt"
 * @property {string} word - the word as looked up
 * @property {number} time - when it was asked, ms since the epoch
 * @property {any} results
 */

/**
 * @param {string} source
 * @param {string} word
 * @returns {Promise<OnlineRecord | undefined>}
 */
export async function getOnline(source, word) {
    const db = await openDb();
    return result(db.transaction("online").objectStore("online").get([source, word]));
}

/**
 * @param {OnlineRecord} record
 * @returns {Promise<void>}
 */
export async function putOnline(record) {
    const db = await openDb();
    const tx = db.transaction("online", "readwrite");
    tx.objectStore("online").put(record);
    return done(tx);
}

/**
 * Removes the online answers asked before a time.
 * @param {number} before - ms since the epoch
 * @returns {Promise<void>}
 */
export async function pruneOnline(before) {
    const db = await openDb();
    const tx = db.transaction("online", "readwrite");
    const request = tx.objectStore("online").openCursor();
    request.onsuccess = function () {
        const cursor = request.result;
        if (!cursor) return;
        if (!(cursor.value.time >= before)) cursor.delete();
        cursor.continue();
    };
    return done(tx);
}
