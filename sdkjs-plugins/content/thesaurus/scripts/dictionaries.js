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

import data from "./dictionaries-data.js";
import { downloadFirst, githubUrls } from "./download.js";
import { decodeMyThes, readMyThes, normalizeKey, parseSenses } from "./mythes.js";
import { readOmw, readSudachi } from "./wordnets.js";
import { hunspellToUtf8 } from "./hunspell-files.js";
import { createHunspell, isHunspellAvailable } from "./hunspell-engine.js";
import * as store from "./store.js";

/** @typedef {import("./mythes.js").ThesaurusEntry} ThesaurusEntry */
/** @typedef {import("./mythes.js").Sense} Sense */
/** @typedef {import("./hunspell-engine.js").HunspellInstance} HunspellInstance */

/**
 * @typedef {Object} FileRef
 * @property {string} path
 * @property {number} size
 * @property {string} sha256 - hex: a download with other bytes is not used
 */

/**
 * "mythes"  - a LibreOffice thesaurus (th_*.dat)
 * "omw"     - a wordnet of the Open Multilingual Wordnet (wn-data-*.tab)
 * "sudachi" - the Sudachi synonym dictionary (synonyms.txt)
 * @typedef {"mythes"|"omw"|"sudachi"} ThesaurusFormat
 */

/**
 * @typedef {Object} ThesaurusFile
 * @property {string} source - the repository it comes from, a key of data.sources
 * @property {ThesaurusFormat} format
 * @property {string} path
 * @property {number} size
 * @property {string} sha256 - hex: a download with other bytes is not used
 * @property {boolean} [stripMarks] - remove Hebrew and Arabic vowel marks from the words
 * @property {string} [license] - of a second thesaurus: its license
 * @property {string} [author] - of a second thesaurus: who made it
 */

/**
 * @typedef {Object} HunspellFiles
 * @property {string} source
 * @property {FileRef} aff
 * @property {FileRef} dic
 * @property {string[]} [stemEndings] - endings to add to the stems Hunspell gives,
 *     where they are bare roots and the thesaurus has whole words (eo: "abel" -> "abelo")
 */

/**
 * @typedef {Object} Language
 * @property {string} id
 * @property {string} name
 * @property {string[]} locales
 * @property {string} license
 * @property {string} source
 * @property {string} licenseFolder
 * @property {ThesaurusFile} thesaurus
 * @property {ThesaurusFile[]} [moreThesauri] - merged with the first on install (ar: Arabic WordNet)
 * @property {HunspellFiles} [hunspell] - none where the words are not brought to their base form
 */

/**
 * @typedef {Object} LookupResult
 * @property {string} word - the headword found
 * @property {string} [from] - the word looked up, when the headword is its base form
 * @property {Sense[]} senses
 */

/**
 * "download" - the files are arriving; fraction is the share received
 * "prepare"  - the thesaurus is read and written into the browser storage
 * @typedef {(stage: "download"|"prepare", fraction: number) => void} ProgressCallback
 */

/** @type {Language[]} */
export const LANGUAGES = /** @type {Language[]} */ (data.languages);

/** @type {Record<string, {repository: string, commit: string}>} */
const SOURCES = data.sources;

/** The sources jsDelivr serves; the Open Multilingual Wordnet is too large for it. */
const MIRRORED = ["libreoffice", "sudachi"];

/**
 * Where a file of a source is downloaded from: the pinned commit, so it
 * never changes under the plugin, on GitHub and then on jsDelivr.
 * @param {string} source
 * @param {string} path
 * @param {number} size
 * @returns {string[]}
 */
function fileUrls(source, path, size) {
    const s = SOURCES[source];
    return githubUrls(s.repository, s.commit, path, MIRRORED.indexOf(source) >= 0, size);
}

/**
 * What a stored dictionary was made from: the commits of its thesaurus and
 * of its Hunspell dictionary. A stored one from other commits is out of date.
 * @param {Language} lang
 * @returns {string}
 */
function revision(lang) {
    /** @type {string[]} */
    const used = [];
    for (const t of thesauriOf(lang)) {
        if (used.indexOf(t.source) < 0) used.push(t.source);
    }
    if (lang.hunspell && used.indexOf(lang.hunspell.source) < 0) used.push(lang.hunspell.source);
    return used.map((s) => SOURCES[s].commit).join("+");
}

/**
 * @param {Language} lang
 * @returns {ThesaurusFile[]} the thesaurus, then the ones merged with it
 */
function thesauriOf(lang) {
    return [lang.thesaurus].concat(lang.moreThesauri || []);
}

/**
 * The files a language downloads here: its thesauri and, where words can
 * be brought to their base form, the Hunspell dictionary.
 * @param {Language} lang
 * @returns {{urls: string[], size: number, sha256: string}[]}
 */
function filesOf(lang) {
    /**
     * @param {string} source
     * @param {FileRef} f
     */
    const file = (source, f) => ({ urls: fileUrls(source, f.path, f.size), size: f.size, sha256: f.sha256 });
    const files = thesauriOf(lang).map((t) => file(t.source, t));
    const h = lang.hunspell;
    if (h && isHunspellAvailable()) {
        files.push(file(h.source, h.aff));
        files.push(file(h.source, h.dic));
    }
    return files;
}

/** Entries written to IndexedDB in one transaction. */
const BATCH = 5000;

/** @type {Map<string, Promise<HunspellInstance | null>>} */
const hunspellByLang = new Map();

/**
 * @param {string} id
 * @returns {Language | undefined}
 */
export function getLanguage(id) {
    return LANGUAGES.find((l) => l.id === id);
}

/**
 * Bytes a language downloads: the thesaurus and, where words can be
 * brought to their base form, the Hunspell dictionary.
 * @param {Language} lang
 * @returns {number}
 */
export function downloadSize(lang) {
    return filesOf(lang).reduce((s, f) => s + f.size, 0);
}

/**
 * The language whose dictionary fits an editor UI language ("de-DE" -> de).
 * @param {string} locale
 * @returns {Language | undefined}
 */
export function languageForLocale(locale) {
    if (!locale) return undefined;
    const l = locale.replace("_", "-").toLowerCase();
    const exact = LANGUAGES.find((lang) => lang.locales.some((x) => x.toLowerCase() === l));
    if (exact) return exact;
    const base = l.split("-")[0];
    return LANGUAGES.find((lang) => lang.locales.some((x) => x.toLowerCase() === base));
}

/**
 * Whether the dictionary of a language is stored, from the current commits.
 * @param {string} langId
 * @returns {Promise<boolean>}
 */
export async function isInstalled(langId) {
    const lang = getLanguage(langId);
    const info = await store.getInstalled(langId);
    return !!lang && !!info && info.commit === revision(lang);
}

/**
 * @returns {Promise<Set<string>>} the ids of the installed languages
 */
export async function installedLanguages() {
    const all = await store.listInstalled();
    return new Set(
        all
            .filter((d) => {
                const lang = getLanguage(d.lang);
                return !!lang && d.commit === revision(lang);
            })
            .map((d) => d.lang),
    );
}

/**
 * Downloads a language and stores it in the browser.
 * @param {Language} lang
 * @param {ProgressCallback} onProgress
 * @returns {Promise<void>}
 */
export async function install(lang, onProgress) {
    const files = filesOf(lang);
    const thesauri = thesauriOf(lang);
    const withHunspell = files.length === thesauri.length + 2;
    const total = files.reduce((s, f) => s + f.size, 0);
    let before = 0;
    /** @type {Uint8Array[]} */
    const bytes = [];
    for (const file of files) {
        const offset = before;
        bytes.push(
            await downloadFirst(file.urls, file.sha256, function (loaded) {
                onProgress("download", Math.min(1, (offset + loaded) / total));
            }),
        );
        before += file.size;
    }

    onProgress("prepare", 0);
    await store.removeLanguage(lang.id);
    hunspellByLang.delete(lang.id);
    try {
        const entries = mergeEntries(thesauri.map((t, i) => readThesaurus(t, bytes[i])));
        for (let i = 0; i < entries.length; i += BATCH) {
            await store.putEntries(lang.id, entries.slice(i, i + BATCH));
            onProgress("prepare", Math.min(1, (i + BATCH) / entries.length));
        }
        if (withHunspell) {
            const utf8 = hunspellToUtf8(bytes[thesauri.length], bytes[thesauri.length + 1]);
            await store.putFile(lang.id + ".aff", utf8.aff);
            await store.putFile(lang.id + ".dic", utf8.dic);
        }
        await store.setInstalled({
            lang: lang.id,
            commit: revision(lang),
            entries: entries.length,
            installed: Date.now(),
        });
    } catch (e) {
        await store.removeLanguage(lang.id).catch(function () {});
        throw e;
    }
}

/**
 * @param {ThesaurusFile} file
 * @param {Uint8Array} bytes
 * @returns {ThesaurusEntry[]}
 */
function readThesaurus(file, bytes) {
    if (file.format === "mythes") return collectEntries(decodeMyThes(bytes));
    const text = new TextDecoder("utf-8").decode(bytes);
    if (file.format === "omw") return readOmw(text, { stripMarks: file.stripMarks });
    if (file.format === "sudachi") return readSudachi(text);
    throw new Error("Unknown thesaurus format: " + file.format);
}

/**
 * Reads a MyThes thesaurus into entries, one per lookup key: headwords differing
 * only in case ("Bill" and "bill") share their key, so their meanings
 * are put together.
 * @param {string} text
 * @returns {ThesaurusEntry[]}
 */
function collectEntries(text) {
    return mergeEntries([readMyThes(text)]);
}

/**
 * Puts entries of the same key together, the meanings of the first list
 * first: the thesaurus of a language, then the one merged with it.
 * @param {Iterable<ThesaurusEntry>[]} lists
 * @returns {ThesaurusEntry[]}
 */
export function mergeEntries(lists) {
    /** @type {Map<string, ThesaurusEntry>} */
    const byKey = new Map();
    for (const list of lists) {
        for (const entry of list) {
            let had = byKey.get(entry.key);
            if (!had) {
                had = { key: entry.key, word: entry.word, senses: [] };
                byKey.set(entry.key, had);
            }
            for (const sense of entry.senses) {
                if (had.senses.indexOf(sense) < 0) had.senses.push(sense);
            }
        }
    }
    return Array.from(byKey.values());
}

/**
 * @param {string} langId
 * @returns {Promise<void>}
 */
export async function uninstall(langId) {
    const hunspell = hunspellByLang.get(langId);
    hunspellByLang.delete(langId);
    if (hunspell) {
        hunspell.then((h) => h && h.dispose()).catch(function () {});
    }
    await store.removeLanguage(langId);
}

/**
 * The Hunspell instance of a language, created on its first lookup.
 * @param {string} langId
 * @returns {Promise<HunspellInstance | null>}
 */
function getHunspell(langId) {
    let p = hunspellByLang.get(langId);
    if (!p) {
        p = (async function () {
            if (!isHunspellAvailable()) return null;
            const aff = await store.getFile(langId + ".aff");
            const dic = await store.getFile(langId + ".dic");
            if (!aff || !dic) return null;
            return createHunspell(aff, dic);
        })().catch(function (e) {
            console.error("Thesaurus: Hunspell could not start", e);
            return null;
        });
        hunspellByLang.set(langId, p);
    }
    return p;
}

/**
 * Looks a word up: as it is written, then by its base forms. "casas" finds
 * nothing itself and is found as "casa".
 * @param {string} langId
 * @param {string} word
 * @returns {Promise<LookupResult[]>}
 */
export async function lookup(langId, word) {
    const key = normalizeKey(word);
    if (!key) return [];
    /** @type {LookupResult[]} */
    const results = [];
    const seen = new Set();

    const direct = await store.getEntry(langId, key);
    seen.add(key);
    if (direct) {
        const senses = parseSenses(direct);
        if (senses.length) results.push({ word: direct.word, senses: senses });
    }

    const hunspell = await getHunspell(langId);
    if (hunspell) {
        const lang = getLanguage(langId);
        const endings = (lang && lang.hunspell && lang.hunspell.stemEndings) || [];
        const stems = hunspell.stem(word.trim()).concat(hunspell.stem(key));
        for (const stem of stems) {
            if (!isBaseForm(langId, key, stem)) continue;
            // The stem itself, or for a language of bare roots the first
            // whole word made of it: one headword per stem.
            for (const candidate of baseFormKeys(key, stem, endings)) {
                if (seen.has(candidate)) continue;
                seen.add(candidate);
                const entry = await store.getEntry(langId, candidate);
                if (!entry) continue;
                const senses = parseSenses(entry);
                if (senses.length) {
                    results.push({ word: entry.word, from: word.trim(), senses: senses });
                    break;
                }
            }
        }
    }
    return results;
}

/**
 * Languages whose Hunspell prefixes inflect a word rather than make a new
 * one: Arabic al-, wa-, bi- and the like.
 */
const INFLECTING_PREFIXES = ["ar"];

/**
 * The beginning Hunspell took off a word to give a stem: "pro" of
 * "promote" for "mote", "l'" of "l'homme" for "homme". Empty when the stem
 * starts as the word does.
 * @param {string} key - the looked-up word, normalized
 * @param {string} stem
 * @returns {string}
 */
export function strippedPrefix(key, stem) {
    const s = normalizeKey(stem);
    if (!s || key.charAt(0) === s.charAt(0)) return "";
    const at = key.indexOf(s.slice(0, 3));
    return at > 0 ? key.slice(0, at) : "";
}

/**
 * Whether a stem Hunspell gave is the base form of the word, not another
 * word: prefixes make new words in most languages ("promote" is not a form
 * of "mote", "nedobrý" is the opposite of "dobrý"). An elided article
 * ("l'", "dell'") and the prefixes of INFLECTING_PREFIXES are kept.
 * @param {string} langId
 * @param {string} key - the looked-up word, normalized
 * @param {string} stem
 * @returns {boolean}
 */
export function isBaseForm(langId, key, stem) {
    const prefix = strippedPrefix(key, stem);
    return !prefix || /['’]$/.test(prefix) || INFLECTING_PREFIXES.indexOf(langId) >= 0;
}

/**
 * The keys to look a stem up by, in order: the stem, then the stem with
 * each ending. An ending the looked-up word goes on with comes first, so
 * "belaj" (stem "bel") tries "bela" before "belo".
 * @param {string} key - the looked-up word, normalized
 * @param {string} stem - a stem Hunspell gave for it
 * @param {string[]} endings
 * @returns {string[]}
 */
export function baseFormKeys(key, stem, endings) {
    const s = normalizeKey(stem);
    if (!s) return [];
    const rest = key.indexOf(s) === 0 ? key.slice(s.length) : "";
    const first = endings.filter((e) => rest.indexOf(e) === 0);
    const others = endings.filter((e) => rest.indexOf(e) !== 0);
    return [s].concat(first.concat(others).map((e) => s + e));
}
