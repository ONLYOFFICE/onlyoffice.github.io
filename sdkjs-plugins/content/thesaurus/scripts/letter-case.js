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
 * The letter case of a word put in place of another: a synonym takes the
 * case of the word it replaces, as a word processor's thesaurus does.
 * "Good" at the start of a sentence becomes "Great", "GOOD" becomes "GREAT".
 */

/**
 * @param {string} s
 * @param {string} [lang]
 * @returns {boolean} whether s has letters with case and all of them are capitals
 */
function isAllCaps(s, lang) {
    return s !== s.toLocaleLowerCase(lang) && s === s.toLocaleUpperCase(lang);
}

/**
 * The language for toLocaleUpperCase, or none when the tag is not one the
 * browser takes (it throws a RangeError).
 * @param {string} [lang]
 * @returns {string | undefined}
 */
function localeOf(lang) {
    try {
        "".toLocaleUpperCase(lang);
        return lang;
    } catch (e) {
        return undefined;
    }
}

/**
 * The term written in the case of the word it replaces. Only capitals are
 * added: a term that has its own ("Paris", "iPhone") keeps them, and so does
 * a German noun put in place of a lowercase word.
 * @param {string} replaced - the word in the document
 * @param {string} term - the synonym as the dictionary has it
 * @param {string} [lang] - BCP 47 language of the dictionary, for its capitals (Turkish i)
 * @returns {string}
 */
export function matchCase(replaced, term, lang) {
    const source = replaced.trim();
    if (!source || !term) return term;
    lang = localeOf(lang);
    // Letters that have a case; \p{L} would need ES2018.
    const letters = Array.from(source)
        .filter((c) => c.toLocaleLowerCase(lang) !== c.toLocaleUpperCase(lang))
        .join("");
    if (letters.length > 1 && isAllCaps(letters, lang)) return term.toLocaleUpperCase(lang);
    // The first letter, past quotes and brackets: "«Good" starts with a capital.
    if (letters && letters.charAt(0) !== letters.charAt(0).toLocaleLowerCase(lang)) {
        const chars = Array.from(term);
        return chars[0].toLocaleUpperCase(lang) + chars.slice(1).join("");
    }
    return term;
}
