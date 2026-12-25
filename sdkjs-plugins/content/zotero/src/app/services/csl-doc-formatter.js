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

/// <reference path="../../shared/types-global.js" />
/** @typedef {import("@onlyoffice/doceditor-plugin-types/word").Word.ApiRun} ApiRun */

/**
 * A part of a text and all of its formatting.
 * @typedef {Object} FormattedPart
 * @property {number} start
 * @property {number} end
 * @property {Array<{name: string, value: string | boolean}>} setters - the
 *  methods of a range that give the part its formatting
 */

/**
 * Where in the document a text is: a run of its own.
 * @typedef {Object} TextPlace
 * @property {string} text
 * @property {string} paragraph - the paragraph's internal id
 * @property {string} paragraphText - what the whole paragraph reads: the
 *  place holds while that is the same
 * @property {number} index - the run's place in the paragraph
 */

class CslDocFormatter {
    /**
     * The setter of a range for the formatting of each tag.
     * @type {Object<string, {name: string, value: string | boolean}>}
     */
    static #SETTERS = {
        sup: { name: "SetVertAlign", value: "superscript" },
        sub: { name: "SetVertAlign", value: "subscript" },
        sc: { name: "SetSmallCaps", value: true },
        u: { name: "SetUnderline", value: true },
        b: { name: "SetBold", value: true },
        i: { name: "SetItalic", value: true },
        em: { name: "SetItalic", value: true },
    };

    /**
     * Divides formatted text into parts that do not overlap. Formatting a
     * part of a run leaves the run only the text before the part, so of a
     * subscript in italics, the italics would end at the subscript.
     * @param {Array<FormattingPositions>} positions - an outer one before
     *  those in it, as CslHtmlParser sorts them
     * @returns {Array<FormattedPart>} in the order of the text
     */
    static #divideIntoParts(positions) {
        const formatted = positions.filter(({ type }) => type in CslDocFormatter.#SETTERS);
        /** @type {Array<number>} */
        const borders = [];
        formatted.forEach(({ start, end }) => borders.push(start, end));
        borders.sort((a, b) => a - b);

        /** @type {Array<FormattedPart>} */
        const parts = [];
        for (let i = 1; i < borders.length; i++) {
            const start = borders[i - 1];
            const end = borders[i];
            const covering = formatted.filter((position) => position.start <= start && position.end >= end);
            if (start === end || !covering.length) continue;
            parts.push({
                start: start,
                end: end,
                setters: covering.map(({ type }) => CslDocFormatter.#SETTERS[type]),
            });
        }
        return parts;
    }

    /**
     * Removes from the selection the formatting a citation style can set
     * @returns {Promise<void>}
     */
    static clearFormatting() {
        return new Promise(function (resolve) {
            const isCalc = false;
            const isClose = false;
            Asc.plugin.callCommand(
                function () {
                    const range = Api.GetDocument().GetRangeBySelect();
                    if (!range) return;
                    // null drops the direct value instead of setting one.
                    /** @type {any} */
                    const unset = null;
                    range.SetVertAlign(unset);
                    range.SetSmallCaps(unset);
                    range.SetUnderline(unset);
                    range.SetBold(unset);
                    range.SetItalic(unset);
                },
                isClose,
                isCalc,
                function () {
                    resolve();
                }
            );
        });
    }

    /**
     * @param {Array<FormattingPositions>} positions
     * @param {string} text
     * @returns {Promise<void>}
     */
    static formatAfterInsert(positions, text) {
        return new Promise(function (resolve) {
            const isCalc = true;
            const isClose = false;
            Asc.scope.parts = CslDocFormatter.#divideIntoParts(positions);
            Asc.scope.textToMatch = text || "";
            Asc.plugin.callCommand(
                function () {
                    const doc = Api.GetDocument();

                    // Try to find the run inside footnote via paragraph elements
                    var run = null;
                    var note = doc.GetCurrentFootEndnote();
                    if (note && Asc.scope.textToMatch) {
                        var paraCount = note.GetElementsCount();
                        for (var p = 0; p < paraCount; p++) {
                            var para = note.GetElement(p);
                            if (!para || !("GetElementsCount" in para)) continue;
                            var count = para.GetElementsCount();
                            for (var e = 0; e < count; e++) {
                                var elem = para.GetElement(e);
                                if (!elem || !("GetRange" in elem)) continue;
                                var elemText = "GetText" in elem ? elem.GetText() : "";
                                if (elemText === Asc.scope.textToMatch) {
                                    run = elem;
                                    break;
                                }
                            }
                            if (run) break;
                        }
                    }

                    if (!run) {
                        run = doc.GetCurrentRun();
                    }

                    if (!run) return;

                    /** @type {Array<FormattedPart>} */
                    const parts = Asc.scope.parts;
                    for (let i = parts.length - 1; i >= 0; i--) {
                        const range = /** @type {any} */ (run.GetRange(parts[i].start, parts[i].end));
                        if (!range) continue;
                        parts[i].setters.forEach(function (setter) {
                            range[setter.name](setter.value);
                        });
                    }
                },
                isClose,
                isCalc,
                resolve
            );
        });
    }
    /**
     * @param {{text: string, formatting: Array<FormattingPositions>}} formattingPositions
     * @returns {Promise<void>}
     */
    static formatAfterUpdate(formattingPositions) {
        const isCalc = true;
        const isClose = false;

        Asc.scope.text = formattingPositions.text;
        Asc.scope.parts = CslDocFormatter.#divideIntoParts(formattingPositions.formatting);

        return new Promise(function (resolve) {
            Asc.plugin.callCommand(
                function () {
                    const doc = Api.GetDocument();
                    const selRange = doc.GetRangeBySelect();
                    if (!selRange) {
                        return;
                    }
                    /** @type {Array<FormattedPart>} */
                    const parts = Asc.scope.parts;

                    if (parts.length === 1 && parts[0].start === 0 && parts[0].end === selRange.GetText().length) {
                        parts[0].setters.forEach(function (setter) {
                            /** @type {any} */ (selRange)[setter.name](setter.value);
                        });
                        return;
                    }

                    // Find the run containing our text by iterating paragraphs
                    // from the selected range.
                    const selStart = selRange.GetStartPos();
                    const selEnd = selRange.GetEndPos();
                    var run = null;
                    var paragraphs = selRange.GetAllParagraphs();
                    if (paragraphs && paragraphs.length) {
                        for (var p = 0; p < paragraphs.length; p++) {
                            var para = paragraphs[p];
                            if (!para) continue;
                            var count = para.GetElementsCount();
                            for (var e = 0; e < count; e++) {
                                var elem = para.GetElement(e);
                                if (!elem || !("GetRange" in elem)) continue;
                                var elemText = "GetText" in elem ? elem.GetText() : "";
                                if (elemText !== Asc.scope.text) continue;
                                var elemRange = elem.GetRange(0, elemText.length);
                                if (!elemRange) continue;
                                var elemStart = elemRange.GetStartPos();
                                if (elemStart >= selStart && elemStart < selEnd) {
                                    run = elem;
                                    break;
                                }
                            }
                            if (run) break;
                        }
                    }

                    if (!run) {
                        // Fallback: original approach for main document body
                        doc.MoveCursorToPos(
                            selRange.GetEndPos() - Asc.scope.text.length,
                        );
                        run = doc.GetCurrentRun();
                    }

                    if (!run) return;

                    for (let i = parts.length - 1; i >= 0; i--) {
                        const range = /** @type {any} */ (run.GetRange(parts[i].start, parts[i].end));
                        if (!range) continue;
                        parts[i].setters.forEach(function (setter) {
                            range[setter.name](setter.value);
                        });
                    }
                },
                isClose,
                isCalc,
                resolve,
            );
        });
    }

    /**
     * Finds a text in what is selected, for formatTexts.
     * @param {string} text
     * @returns {Promise<TextPlace | null>} null if there is not exactly one
     *  run that reads so
     */
    static findSelectedText(text) {
        return new Promise(function (resolve) {
            Asc.scope.text = text;
            Asc.plugin.callCommand(
                function () {
                    const text = Asc.scope.text;
                    const doc = Api.GetDocument();
                    const selection = doc.GetRangeBySelect();
                    const paragraph = doc.GetCurrentParagraph();
                    if (!selection || !paragraph) return null;
                    const start = selection.GetStartPos();
                    const end = selection.GetEndPos();

                    const found = [];
                    for (let i = 0; i < paragraph.GetElementsCount(); i++) {
                        const element = paragraph.GetElement(i);
                        if (!element || !("GetRange" in element) || !("GetText" in element)) continue;
                        if (element.GetText() !== text) continue;
                        // The user may have typed the same beside the selection.
                        const range = element.GetRange(0, text.length);
                        if (!range) continue;
                        const position = range.GetStartPos();
                        if (position >= start && position < end) found.push(i);
                    }
                    if (found.length !== 1) return null;
                    return {
                        text: text,
                        paragraph: paragraph.GetInternalId(),
                        paragraphText: paragraph.GetText(),
                        index: found[0],
                    };
                },
                false,
                false,
                (place) => resolve(place || null),
            );
        });
    }

    /**
     * Formats many texts in one command, which takes one step to undo. What
     * a citation style can set is cleared of the formatting they have.
     * @param {Array<{place: TextPlace, formatting: Array<FormattingPositions>}>} texts
     * @returns {Promise<Array<boolean>>} whether each was formatted: one is
     *  not when its paragraph has changed since the text was found, by the
     *  user or a co-author
     */
    static formatTexts(texts) {
        return new Promise(function (resolve) {
            Asc.scope.places = texts.map(({ place }) => place);
            Asc.scope.parts = texts.map(({ formatting }) => CslDocFormatter.#divideIntoParts(formatting));
            Asc.plugin.callCommand(
                function () {
                    /** @type {Array<TextPlace>} */
                    const places = Asc.scope.places;
                    /** @type {Array<Array<FormattedPart>>} */
                    const partsOfTexts = Asc.scope.parts;

                    /**
                     * @param {TextPlace} place
                     * @returns {ApiRun | null}
                     */
                    function findRun(place) {
                        const paragraph = /** @type {any} */ (Api.GetByInternalId(place.paragraph));
                        if (!paragraph || paragraph.GetText() !== place.paragraphText) return null;
                        const run = paragraph.GetElement(place.index);
                        return run && "GetText" in run && run.GetText() === place.text ? run : null;
                    }

                    /**
                     * @param {ApiRun} run
                     * @param {number} length
                     */
                    function clear(run, length) {
                        const own = run.GetTextPr();
                        const isPlain = [
                            own.GetVertAlign(),
                            own.GetSmallCaps(),
                            own.GetUnderline(),
                            own.GetBold(),
                            own.GetItalic(),
                        ].every(function (value) {
                            return value === undefined || value === null;
                        });
                        // Each range slows down all that is done after it.
                        if (isPlain) return;
                        // As in clearFormatting. The setters of a run leave
                        // the italics of complex scripts.
                        const range = /** @type {any} */ (run.GetRange(0, length));
                        range.SetVertAlign(null);
                        range.SetSmallCaps(null);
                        range.SetUnderline(null);
                        range.SetBold(null);
                        range.SetItalic(null);
                    }

                    // All before any is changed: formatting a part of a run
                    // divides it, which moves the runs after it.
                    const runs = places.map(findRun);

                    return runs.map(function (run, index) {
                        if (!run) return false;
                        const parts = partsOfTexts[index];
                        try {
                            clear(run, places[index].text.length);
                            for (let i = parts.length - 1; i >= 0; i--) {
                                const range = /** @type {any} */ (run.GetRange(parts[i].start, parts[i].end));
                                parts[i].setters.forEach(function (setter) {
                                    range[setter.name](setter.value);
                                });
                            }
                            return true;
                        } catch (e) {
                            // A paragraph removed since is still found by
                            // its id, and its runs give no ranges.
                            return false;
                        }
                    });
                },
                false,
                true,
                (/** @type {Array<boolean> | undefined} */ formatted) => resolve(formatted || texts.map(() => false)),
            );
        });
    }
}

export { CslDocFormatter };
