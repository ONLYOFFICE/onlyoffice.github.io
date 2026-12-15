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
 * The Italian Wikizionario (https://it.wiktionary.org/) online.
 *
 * The Italian part of a page ("== {{-it-}} ==") is cut in sections by
 * lines such as "{{-agg-|it}}", "{{-sin-}}", "{{-ant-}}". The synonyms and
 * antonyms are one section each for the whole word, a line per meaning,
 * with the meaning in notes at its start: "* {{Fig}} ''(di tempo)''
 * [[mite]], [[temperato]]". Commas between words are sometimes missing:
 * two links side by side are taken as two words. A page of a form of a
 * word says whose form it is: "# plurale di [[casa]]".
 *
 * The requests and the license: see wiktionary.js.
 */

import { normalizeKey } from "./mythes.js";
import { lookupWiktionary, pageUrl as sitePageUrl } from "./wiktionary.js";

/** @typedef {import("./mythes.js").Sense} Sense */
/** @typedef {import("./mythes.js").Term} Term */
/** @typedef {import("./dictionaries.js").LookupResult} LookupResult */
/** @typedef {import("./wiktionary.js").ParsedPage} ParsedPage */

export const IT_WIKT_SITE_URL = "https://it.wiktionary.org/";

/**
 * @param {string} title
 * @returns {string}
 */
export function pageUrl(title) {
    return sitePageUrl(IT_WIKT_SITE_URL, title);
}

/**
 * Longer notes are whole definitions ("casa in cui si radunano gli studenti
 * per apprendere..."), too long to stand next to a word.
 */
const MAX_NOTE = 40;

/** Note templates without an argument. */
/** @type {Record<string, string>} */
const NOTE_NAMES = {
    Fig: "figurato",
    Est: "per estensione",
    Spreg: "spregiativo",
    Lett: "letterario",
    Fam: "familiare",
    Volg: "volgare",
    Antiq: "antiquato",
    Raro: "raro",
};

/**
 * Reads the Italian part of a page.
 * @param {string} wikitext
 * @returns {ParsedPage}
 */
export function parsePage(wikitext) {
    /** @type {Sense} */
    const sense = { label: "", synonyms: [], antonyms: [] };
    /** @type {string[]} */
    const lemmas = [];
    let italian = false;
    /** @type {"synonyms"|"antonyms"|"form"|null} */
    let section = null;

    for (const line of wikitext.split(/\r?\n/)) {
        const language = /^==([^=].*[^=])==\s*$/.exec(line);
        if (language) {
            italian = /\{\{\s*-it-\s*\}\}/.test(language[1]);
            section = null;
            continue;
        }
        if (!italian) continue;
        const head = /^\{\{\s*(-[^|{}]*-)\s*(\|[^{}]*)?\}\}\s*$/.exec(line);
        if (head) {
            const name = head[1].replace(/\s+/g, " ");
            section =
                name === "-sin-" ? "synonyms" : name === "-ant-" ? "antonyms" : / form-$/.test(name) ? "form" : null;
            continue;
        }
        if (section === "form") {
            const base = /^#[^*:#]/.test(line) ? formOf(line) : "";
            if (base && lemmas.indexOf(base) < 0) lemmas.push(base);
            continue;
        }
        if (!section || line.charAt(0) !== "*") continue;
        const terms = sense[section];
        for (const term of parseLine(line)) {
            if (!terms.some((t) => normalizeKey(t.text) === normalizeKey(term.text))) terms.push(term);
        }
    }
    const senses = sense.synonyms.length || sense.antonyms.length ? [sense] : [];
    return { senses: senses, lemmas: lemmas };
}

/**
 * The base form in "# prima persona singolare ... di [[andare]]",
 * "# plurale di [[casa]]", "#participio presente di importare".
 * @param {string} line
 * @returns {string}
 */
export function formOf(line) {
    const at = line.lastIndexOf(" di ");
    if (at < 0) return "";
    const rest = line.slice(at + 4).trim();
    const link = /^\[\[([^\]|#]+)(?:#([^\]|]*))?(?:\|[^\]]*)?\]\]/.exec(rest);
    if (link) {
        // "[[donner#Francese|donner]]" is the form of a word of another language.
        if (link[2] && link[2] !== "Italiano") return "";
        return link[1].indexOf(":") < 0 ? link[1].trim() : "";
    }
    const word = /^([A-Za-z\u00C0-\u024F'’]+)\s*\.?\s*$/.exec(rest);
    return word ? word[1] : "";
}

/**
 * One line of a list: "* {{Fig}} ''(di freddo)'' [[forte]], [[intenso]]".
 * The notes at its start are on all its words.
 * @param {string} line
 * @returns {Term[]}
 */
export function parseLine(line) {
    /** @type {string[]} */
    const notes = [];
    let s = line.replace(/^\*+/, "");
    s = s.replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>|<!--[\s\S]*?-->/g, "");
    // {{Term|letterario|it}}, {{Glossa|letterario}}: their first argument; {{Fig}}: its name.
    s = s.replace(/\{\{([^{}]*)\}\}/g, function (_, inner) {
        const parts = String(inner)
            .split("|")
            .map((p) => p.trim());
        const name = parts[0];
        if (NOTE_NAMES[name]) notes.push(NOTE_NAMES[name]);
        else if ((name === "Term" || name === "Glossa") && parts[1]) notes.push(parts[1]);
        return " ";
    });
    // "''(di tempo)''" says which meaning; some pages write it in bold.
    s = s.replace(/'''/g, "''");
    s = s.replace(/''\s*\(([^()]*)\)\s*''|''([^']*)''/g, function (_, paren, plain) {
        const note = String(paren || plain || "").trim();
        if (note) notes.push(note);
        return " ";
    });
    // Words side by side without a comma: "[[gradevole]] [[grazioso]]".
    s = s.replace(/\]\]\s+\[\[/g, "]], [[");
    s = s.replace(/\[\[[^\]|]*:[^\]]*\]\]/g, "");
    s = s.replace(/\[\[([^\]|#]*)(?:#[^\]|]*)?\|([^\]]*)\]\]/g, "$2").replace(/\[\[([^\]#]*)(?:#[^\]]*)?\]\]/g, "$1");
    // A leading "(specialmente di cosa)" is a note; one after a word explains it.
    s = s.replace(/^\s*\(([^()]*)\)/, function (_, inner) {
        notes.push(String(inner).trim());
        return " ";
    });
    s = s.replace(/\([^()]*\)/g, " ");
    // An unclosed "(per es. palazzo d'abitazione" is a remark cut short.
    s = s.replace(/\([^)]*$/, " ");
    s = s.replace(/<[^>]+>/g, " ").replace(/[{}]/g, " ");
    /** @type {Term[]} */
    const terms = [];
    for (const part of s.split(/[,;]/)) {
        const text = part.replace(/[\s.:]+$/, "").replace(/^[\s:]+/, "").replace(/\s+/g, " ");
        if (!text || text.length > 60 || !/[A-Za-z\u00C0-\u024F]/.test(text)) continue;
        terms.push({ text: text, notes: notes.filter((n) => n && n.length <= MAX_NOTE) });
    }
    return terms;
}

/**
 * @param {string} word
 * @returns {Promise<LookupResult[]>}
 */
export function lookupItWiktionary(word) {
    return lookupWiktionary(IT_WIKT_SITE_URL, parsePage, word);
}
