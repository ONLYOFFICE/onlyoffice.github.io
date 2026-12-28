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
 * The Chinese thesaurus of the English Wiktionary (https://en.wiktionary.org/)
 * online, for Simplified Chinese.
 *
 * A word is looked up in three steps:
 * 1. its page; a page of a Simplified word only points to the Traditional
 *    one: "{{zh-see|美麗}}";
 * 2. the Chinese part of that page names the thesaurus pages of its
 *    meanings, "{{syn-saurus|zh|美觀}}", and may list a few words itself:
 *    "{{ant|zh|小}}";
 * 3. a thesaurus page, "Thesaurus:美觀", lists the synonyms and antonyms of
 *    each meaning: "{{col3|zh|美觀|好看|俊俏<qq:attractive and smart>}}".
 *
 * Words of other Chinese languages, "yue:快脆" (Cantonese), "nan-hbl:緊氣"
 * (Hokkien), are left out; Mandarin ones ("cmn:...") stay. The words are
 * Traditional: they are converted with OpenCC (opencc.js).
 *
 * The requests and the license: see wiktionary.js.
 */

import { normalizeKey } from "./mythes.js";
import { loadConverter, toSimplified } from "./opencc.js";
import { templates } from "./wikcionario.js";
import { WiktError, fetchPages, pageUrl as sitePageUrl } from "./wiktionary.js";

/** @typedef {import("./mythes.js").Sense} Sense */
/** @typedef {import("./mythes.js").Term} Term */
/** @typedef {import("./dictionaries.js").LookupResult} LookupResult */
/** @typedef {import("./opencc.js").Converter} Converter */

export const ZH_WIKT_SITE_URL = "https://en.wiktionary.org/";

/** Thesaurus pages read for one word at most: "說" has six. */
const MAX_THESAURI = 6;
/** Pages a Simplified word points to, read at most. */
const MAX_SEE = 3;

/**
 * @param {string} title
 * @returns {string}
 */
export function pageUrl(title) {
    return sitePageUrl(ZH_WIKT_SITE_URL, title) + "#Chinese";
}

/**
 * The "==Chinese==" part of a page.
 * @param {string} wikitext
 * @returns {string}
 */
export function chineseSection(wikitext) {
    const m = /^==\s*Chinese\s*==\s*$/m.exec(wikitext);
    if (!m) return "";
    const rest = wikitext.slice(m.index + m[0].length);
    const next = /^==[^=].*==\s*$/m.exec(rest);
    return next ? rest.slice(0, next.index) : rest;
}

/**
 * One word of a list, as the page writes it: "俊俏<qq:attractive and smart>",
 * "[[不]][[髒]]<tr:bù zāng>", "nan-hbl:妖嬌". Null for a word of another
 * Chinese language, or for no word.
 * @param {string} raw
 * @returns {Term | null}
 */
export function readItem(raw) {
    let s = raw.trim();
    const lang = /^([a-z][a-zA-Z0-9+-]*):/.exec(s);
    if (lang) {
        if (!lang[1].split("+").some((l) => l.indexOf("cmn") === 0)) return null;
        s = s.slice(lang[0].length);
    }
    /** @type {string[]} */
    const notes = [];
    s = s.replace(/<(\w+):([^<>]*)>/g, function (_, kind, value) {
        if ((kind === "qq" || kind === "q") && String(value).trim()) notes.push(String(value).trim());
        return "";
    });
    s = s.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2");
    // "幹//干", "冡//": the first is the Traditional form.
    s = s.split("/")[0];
    s = s.replace(/'''?/g, "").trim();
    // A link to a page ("Thesaurus:美觀") is not a word.
    if (!s || s.indexOf(":") >= 0 || !/[㐀-鿿豈-﫿]/.test(s)) return null;
    return { text: s, notes: notes };
}

/**
 * @typedef {Object} WordPage
 * @property {string[]} thesauri - the thesaurus pages of its meanings, without "Thesaurus:"
 * @property {string[]} see - the pages it only points to: a Simplified word to its Traditional one
 * @property {Term[]} synonyms - listed on the page itself
 * @property {Term[]} antonyms
 */

/**
 * Reads the Chinese part of the page of a word.
 * @param {string} wikitext
 * @returns {WordPage}
 */
export function parseWordPage(wikitext) {
    /** @type {WordPage} */
    const page = { thesauri: [], see: [], synonyms: [], antonyms: [] };
    /** @type {"synonyms"|"antonyms"|null} */
    let list = null;
    for (const line of chineseSection(wikitext).split(/\r?\n/)) {
        const head = /^=+\s*([^=]+?)\s*=+\s*$/.exec(line);
        if (head) {
            list = head[1] === "Synonyms" ? "synonyms" : head[1] === "Antonyms" ? "antonyms" : null;
            continue;
        }
        for (const t of templates(line)) {
            const name = t.name;
            if (t.args[0] !== "zh") {
                // "{{zh-see|美麗}}", "{{zh-see|寫|sv}}": the Simplified form
                // of another; "{{zh-see|傗|v}}" names only a variant of it.
                if (name === "zh-see" && t.args[0] && (t.args.length === 1 || t.args[1].indexOf("s") >= 0)) {
                    page.see.push(t.args[0]);
                }
                continue;
            }
            const args = t.args.slice(1);
            if (name === "syn-saurus") {
                if (args[0]) page.thesauri.push(args[0]);
            } else if (name === "syn" || name === "ant") {
                const terms = name === "syn" ? page.synonyms : page.antonyms;
                for (const a of args) {
                    if (a.indexOf("Thesaurus:") === 0) {
                        if (name === "syn") page.thesauri.push(a.slice("Thesaurus:".length));
                        continue;
                    }
                    const term = readItem(a);
                    if (term) terms.push(term);
                }
            } else if (name === "l" && list && /^\*/.test(line)) {
                const term = readItem(args[0] || "");
                if (term) page[list].push(term);
            }
        }
    }
    return page;
}

/**
 * Reads the meanings of a thesaurus page: "===={{ws sense|zh|beautiful;
 * good-looking}}====", then "=====Synonyms=====" and "=====Antonyms=====",
 * each with lists "{{col3|zh|...}}" or lines "* {{l|zh|...}}".
 * @param {string} wikitext
 * @returns {Sense[]}
 */
export function parseThesaurusPage(wikitext) {
    /** @type {Sense[]} */
    const senses = [];
    /** @type {Sense | null} */
    let sense = null;
    /** @type {"synonyms"|"antonyms"|null} */
    let list = null;
    const text = chineseSection(wikitext);
    // A list template may run over several lines: read the text between headings at once.
    const blocks = text.split(/^(?==)/m);
    for (const block of blocks) {
        const head = /^=+\s*(.+?)\s*=+\s*$/m.exec(block.split("\n")[0]);
        if (head) {
            const ws = /\{\{ws sense\|zh\|([^}|]*)/.exec(head[1]);
            if (ws) {
                sense = { label: ws[1].split(";")[0].trim(), synonyms: [], antonyms: [] };
                senses.push(sense);
                list = null;
                continue;
            }
            list = head[1] === "Synonyms" ? "synonyms" : head[1] === "Antonyms" ? "antonyms" : null;
        }
        if (!list) continue;
        if (!sense) {
            sense = { label: "", synonyms: [], antonyms: [] };
            senses.push(sense);
        }
        const terms = sense[list];
        for (const t of templates(block)) {
            if (t.args[0] !== "zh" || !/^(col\d*|col-auto|l|ws)$/.test(t.name)) continue;
            const items = t.name === "l" || t.name === "ws" ? t.args.slice(1, 2) : t.args.slice(1);
            for (const raw of items) {
                const term = readItem(raw);
                if (term) terms.push(term);
            }
        }
    }
    return senses.filter((s) => s.synonyms.length || s.antonyms.length);
}

/**
 * Converts the words to Simplified characters and leaves out the word
 * itself and repeated words; meanings of the same label are put together.
 * @param {Converter} converter
 * @param {Sense[]} senses
 * @param {string} word
 * @returns {Sense[]}
 */
export function simplifySenses(converter, senses, word) {
    const self = normalizeKey(toSimplified(converter, word));
    /** @type {Map<string, Sense>} */
    const byLabel = new Map();
    for (const s of senses) {
        let out = byLabel.get(s.label);
        if (!out) {
            out = { label: s.label, synonyms: [], antonyms: [] };
            byLabel.set(s.label, out);
        }
        for (const kind of /** @type {const} */ (["synonyms", "antonyms"])) {
            const list = out[kind];
            for (const t of s[kind]) {
                const text = toSimplified(converter, t.text);
                const key = normalizeKey(text);
                if (key === self || list.some((x) => normalizeKey(x.text) === key)) continue;
                list.push({ text: text, notes: t.notes });
            }
        }
    }
    return Array.from(byLabel.values()).filter((s) => s.synonyms.length || s.antonyms.length);
}

/**
 * @param {string} word
 * @returns {Promise<LookupResult[]>}
 */
export async function lookupZhWiktionary(word) {
    const w = word.trim();
    if (!w) return [];
    const converting = loadConverter();
    // An unhandled rejection while the pages are asked is reported below.
    converting.catch(function () {});

    const first = await fetchPages(ZH_WIKT_SITE_URL, [w]);
    const text = first.texts.get(first.resolve(w));
    if (text === undefined) return [];
    let page = parseWordPage(text);
    if (!page.thesauri.length && !page.synonyms.length && !page.antonyms.length && page.see.length) {
        const see = page.see.slice(0, MAX_SEE);
        const more = await fetchPages(ZH_WIKT_SITE_URL, see);
        /** @type {WordPage} */
        const joined = { thesauri: [], see: [], synonyms: [], antonyms: [] };
        for (const title of see) {
            const t = more.texts.get(more.resolve(title));
            if (t === undefined) continue;
            const p = parseWordPage(t);
            joined.thesauri = joined.thesauri.concat(p.thesauri);
            joined.synonyms = joined.synonyms.concat(p.synonyms);
            joined.antonyms = joined.antonyms.concat(p.antonyms);
        }
        page = joined;
    }

    /** @type {Sense[]} */
    let senses = [];
    if (page.synonyms.length || page.antonyms.length) {
        senses.push({ label: "", synonyms: page.synonyms, antonyms: page.antonyms });
    }
    const thesauri = page.thesauri.filter((t, i) => page.thesauri.indexOf(t) === i).slice(0, MAX_THESAURI);
    if (thesauri.length) {
        const titles = thesauri.map((t) => "Thesaurus:" + t);
        const th = await fetchPages(ZH_WIKT_SITE_URL, titles);
        for (const title of titles) {
            const t = th.texts.get(th.resolve(title));
            if (t !== undefined) senses = senses.concat(parseThesaurusPage(t));
        }
    }
    if (!senses.length) return [];

    /** @type {Converter} */
    let converter;
    try {
        converter = await converting;
    } catch (e) {
        throw new WiktError("network", "OpenCC tables: " + (e instanceof Error ? e.message : String(e)));
    }
    const simplified = simplifySenses(converter, senses, w);
    return simplified.length ? [{ word: w, senses: simplified }] : [];
}
