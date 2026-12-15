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
 * Wikcionario (https://es.wiktionary.org/), the Spanish Wiktionary, online.
 *
 * Under each meaning of a word its page lists the synonyms and antonyms as
 * templates: "{{sinónimo|bello|hermoso|nota2=poético}}", where notaN is
 * the note on the Nth word and nota on the first. They are put together
 * by part of speech. A page of a form of a word points to the base form
 * with a template: "{{forma adjetivo|bonito|...}}", "{{gerundio|correr}}".
 *
 * The requests and the license: see wiktionary.js.
 */

import { normalizeKey } from "./mythes.js";
import { lookupWiktionary, pageUrl as sitePageUrl } from "./wiktionary.js";

/** @typedef {import("./mythes.js").Sense} Sense */
/** @typedef {import("./mythes.js").Term} Term */
/** @typedef {import("./dictionaries.js").LookupResult} LookupResult */
/** @typedef {import("./wiktionary.js").ParsedPage} ParsedPage */

export const WIKC_SITE_URL = "https://es.wiktionary.org/";

/**
 * @param {string} title
 * @returns {string}
 */
export function pageUrl(title) {
    return sitePageUrl(WIKC_SITE_URL, title);
}

/** Parts of speech with a label the plugin translates; others keep their Spanish name. */
/** @type {Record<string, string>} */
const PARTS = { sustantivo: "noun", verbo: "verb", adjetivo: "adjective", adverbio: "adverb" };

/** Templates of a form of a word whose first argument is the base form. */
const FORM_TEMPLATE = /^(forma\s.+|gerundio|participio)$/i;

/**
 * Reads the Spanish part of a Wikcionario page.
 * @param {string} wikitext
 * @returns {ParsedPage}
 */
export function parsePage(wikitext) {
    const spanish = spanishPart(wikitext);
    /** @type {Sense[]} */
    const senses = [];
    /** @type {string[]} */
    const lemmas = [];
    /** @type {Sense | null} */
    let part = null;

    for (const line of spanish.split(/\r?\n/)) {
        const heading = /^(={3,6})\s*(.*?)\s*\1\s*(?:<!--.*-->\s*)?$/.exec(line);
        if (heading) {
            part = null;
            // "==== {{adjetivo|es}} ====", "{{sustantivo masculino|es}}", "{{sustantivo|es|masculino}}"
            const t = /^\{\{\s*([^|}]+?)\s*\|\s*es\s*(?:\|[^}]*)?\}\}/.exec(heading[2]);
            if (t) {
                const name = t[1].split(/\s+/)[0].toLowerCase();
                const label = PARTS[name] || t[1];
                part = senses.find((s) => s.label === label) || null;
                if (!part) {
                    part = { label: label, synonyms: [], antonyms: [] };
                    senses.push(part);
                }
            }
            continue;
        }
        for (const t of templates(line)) {
            if (FORM_TEMPLATE.test(t.name)) {
                const base = t.args[0] ? cleanWord(t.args[0]) : "";
                if (base && line.charAt(0) === ";" && lemmas.indexOf(base) < 0) lemmas.push(base);
                continue;
            }
            if (!part) continue;
            const list = /^sin[oó]nimos?$/i.test(t.name)
                ? part.synonyms
                : /^ant[oó]nimos?$/i.test(t.name)
                  ? part.antonyms
                  : null;
            if (!list) continue;
            for (const term of readList(t.args, t.named)) {
                if (!list.some((x) => normalizeKey(x.text) === normalizeKey(term.text))) list.push(term);
            }
        }
    }
    return { senses: senses.filter((s) => s.synonyms.length || s.antonyms.length), lemmas: lemmas };
}

/**
 * @param {string} wikitext
 * @returns {string} the "== {{lengua|es}} ==" part, empty when there is none
 */
function spanishPart(wikitext) {
    const start = /^==\s*\{\{\s*lengua\s*\|\s*es\s*\}\}\s*==\s*$/m.exec(wikitext);
    if (!start) return "";
    const rest = wikitext.slice(start.index + start[0].length);
    const end = /^==[^=]/m.exec(rest);
    return end ? rest.slice(0, end.index) : rest;
}

/**
 * @typedef {Object} Template
 * @property {string} name
 * @property {string[]} args - the arguments without a name
 * @property {Record<string, string>} named
 */

/**
 * The outermost templates of a line, with links inside them kept whole.
 * @param {string} line
 * @returns {Template[]}
 */
export function templates(line) {
    /** @type {Template[]} */
    const out = [];
    let depth = 0;
    let start = -1;
    for (let i = 0; i < line.length - 1; i++) {
        const two = line.substr(i, 2);
        if (two === "{{" || two === "[[") {
            if (two === "{{" && depth === 0) start = i + 2;
            depth++;
            i++;
        } else if ((two === "}}" || two === "]]") && depth > 0) {
            depth--;
            if (two === "}}" && depth === 0 && start >= 0) {
                out.push(readTemplate(line.slice(start, i)));
                start = -1;
            }
            i++;
        }
    }
    return out;
}

/**
 * @param {string} inner - "sinónimo|bello|nota2=poético"
 * @returns {Template}
 */
function readTemplate(inner) {
    /** @type {string[]} */
    const parts = [];
    let depth = 0;
    let from = 0;
    for (let i = 0; i < inner.length; i++) {
        const two = inner.substr(i, 2);
        if (two === "{{" || two === "[[") {
            depth++;
            i++;
        } else if ((two === "}}" || two === "]]") && depth > 0) {
            depth--;
            i++;
        } else if (inner.charAt(i) === "|" && depth === 0) {
            parts.push(inner.slice(from, i));
            from = i + 1;
        }
    }
    parts.push(inner.slice(from));
    /** @type {string[]} */
    const args = [];
    /** @type {Record<string, string>} */
    const named = {};
    parts.slice(1).forEach(function (p) {
        const eq = /^\s*([\wÀ-ɏ]+)\s*=([\s\S]*)$/.exec(p);
        if (eq) named[eq[1].toLowerCase()] = eq[2].trim();
        else args.push(p.trim());
    });
    return { name: parts[0].trim(), args: args, named: named };
}

/**
 * The words of a sinónimo/antónimo template with their notes.
 * @param {string[]} args
 * @param {Record<string, string>} named
 * @returns {Term[]}
 */
export function readList(args, named) {
    /** @type {Term[]} */
    const terms = [];
    args.forEach(function (a, i) {
        const text = cleanWord(a);
        if (!text || text.length > 60) return;
        const note = named["nota" + (i + 1)] || (i === 0 ? named.nota : "") || "";
        const notes = note ? [cleanNote(note)].filter(Boolean) : [];
        terms.push({ text: text, notes: notes });
    });
    return terms;
}

/**
 * @param {string} s - "[[bello]]", "[[estética|estético]]"
 * @returns {string}
 */
function cleanWord(s) {
    return String(s)
        .replace(/<[^>]+>/g, "")
        .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
        .replace(/\{\{[^{}]*\}\}/g, "")
        .replace(/'''?/g, "")
        .replace(/\s+/g, " ")
        .trim();
}

/**
 * @param {string} s - "Venezuela, coloquial", "[[España]], jergal"
 * @returns {string}
 */
function cleanNote(s) {
    return cleanWord(s).replace(/[.;:,\s]+$/, "");
}

/**
 * @param {string} word
 * @returns {Promise<LookupResult[]>}
 */
export function lookupWikcionario(word) {
    return lookupWiktionary(WIKC_SITE_URL, parsePage, word);
}
