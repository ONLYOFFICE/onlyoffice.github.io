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
 * A source named in the text of a citation.
 * @typedef {Object} CitedSource
 * @property {string} itemId
 * @property {string} text - what the citation says of it: "Smith, 2020", "3"
 */

/**
 * Where a source stands in the text of a citation.
 * @typedef {Object} SourcePosition
 * @property {string} itemId
 * @property {number} start
 * @property {number} end - the position after its last character
 */

/** Punctuation a style moves inside closing quotes, and the quotes. */
const CLOSING_PUNCTUATION = /[.,”"’'»]+$/;

/**
 * Finds the sources of a citation in its text, in the order given. One that
 * is not there, as in a text edited by hand, is left out.
 * @param {string} text
 * @param {Array<CitedSource>} sources - in the order the citation names them
 * @returns {Array<SourcePosition>}
 */
function locateSources(text, sources) {
    /** @type {Array<SourcePosition>} */
    const positions = [];
    let from = 0;
    sources.forEach(function (source) {
        const position = isNumber(source.text)
            ? findNumber(text, source.text.trim(), from)
            : findWords(text, source.text.trim(), from);
        if (!position) return;
        positions.push({ itemId: source.itemId, start: position.start, end: position.end });
        from = position.end;
    });
    return positions;
}

/** @param {string} text */
function isNumber(text) {
    return /^\s*\d+\s*$/.test(text);
}

/**
 * A number that is not a part of a longer one, with its own brackets.
 * @param {string} text
 * @param {string} number
 * @param {number} from
 * @returns {{start: number, end: number} | null}
 */
function findNumber(text, number, from) {
    let start = text.indexOf(number, from);
    while (start !== -1) {
        const end = start + number.length;
        const before = text.charAt(start - 1);
        const after = text.charAt(end);
        if (!/\d/.test(before) && !/\d/.test(after)) {
            return before + after === "[]" || before + after === "()"
                ? { start: start - 1, end: end + 1 }
                : { start: start, end: end };
        }
        start = text.indexOf(number, start + 1);
    }
    return null;
}

/**
 * @param {string} text
 * @param {string} words
 * @param {number} from
 * @returns {{start: number, end: number} | null}
 */
function findWords(text, words, from) {
    if (!words) return null;
    const start = text.indexOf(words, from);
    if (start !== -1) {
        return { start: start, end: start + words.length };
    }
    // On its own the source ends with “Title”, in the citation with
    // “Title.”: the style's full stop goes inside the quotes.
    const opening = words.replace(CLOSING_PUNCTUATION, "");
    const openingStart = opening && opening !== words ? text.indexOf(opening, from) : -1;
    if (openingStart === -1) return null;
    const closing = /^[.,”"’'»]*/.exec(text.slice(openingStart + opening.length));
    return {
        start: openingStart,
        end: openingStart + opening.length + (closing ? closing[0].length : 0),
    };
}

export { locateSources };
