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

/// <reference path="../types-global.js" />

/**
 * What is selected. The positions are counted from the start of a paragraph,
 * so that they hold when the text before it changes.
 * @typedef {Object} DocSelection
 * @property {string} paragraph - the internal id of the one the cursor is in
 * @property {number} start
 * @property {number} end - the start again for a cursor alone
 */

class CursorService {
    
    /** @returns {Promise<number>} */
    static getCursorPosition() {
        return new Promise(function (resolve) {
            const isCalc = false;
            const isClose = false;
            Asc.plugin.callCommand(
                () => {
                    const doc = Api.GetDocument();
                    let pos = 0;
                    if (!doc) {
                        return pos;
                    }

                    const currentRun = doc.GetCurrentRun();
                    if (!currentRun) {
                        return pos;
                    }
                    const range = currentRun.GetRange(0, 0);
                    if (range) {
                        return range.GetEndPos();
                    }
                    return pos;
                },
                isClose,
                isCalc,
                resolve,
            );
        });
    }

    /**
     * @param {number} pos 
     * @returns {Promise<void>}
     */
    static setCursorPosition(pos) {
        return new Promise(function (resolve) {
            const isCalc = false;
            const isClose = false;
            Asc.scope.pos = pos;
            Asc.plugin.callCommand(
                function () {
                    const doc = Api.GetDocument();
                    doc.MoveCursorToPos(Asc.scope.pos);
                },
                isClose,
                isCalc,
                resolve,
            );
        });
    }

    /**
     * The selection, or the cursor where there is none, exact to the
     * character and in a note or a table too. Changes nothing.
     * @returns {Promise<DocSelection | null>} null outside of text
     */
    static getSelection() {
        return new Promise(function (resolve) {
            Asc.plugin.callCommand(
                () => {
                    const doc = Api.GetDocument();
                    const run = doc.GetCurrentRun();
                    const paragraph = doc.GetCurrentParagraph();
                    const paragraphStart = paragraph && paragraph.GetRange(0, 0);
                    if (!paragraph || !paragraphStart) return null;
                    const origin = paragraphStart.GetStartPos();

                    const selected = doc.GetRangeBySelect();
                    if (selected && selected.GetStartPos() !== selected.GetEndPos()) {
                        return {
                            paragraph: paragraph.GetInternalId(),
                            start: selected.GetStartPos() - origin,
                            end: selected.GetEndPos() - origin,
                        };
                    }

                    const runStart = run && run.GetRange(0, 0);
                    if (!run || !runStart) return null;
                    let position = runStart.GetStartPos();
                    // The place of a cursor in its run is told only by a
                    // selection that ends at it.
                    doc.MoveCursorLeft(1, true);
                    const left = doc.GetRangeBySelect();
                    // At the start of a paragraph, the selection goes out of
                    // it: in a table, over the whole cells.
                    if (left && Math.min(left.GetStartPos(), left.GetEndPos()) >= origin) {
                        position = Math.max(position, left.GetStartPos(), left.GetEndPos());
                    }
                    run.MoveCursorToPos(position - runStart.GetStartPos());
                    return {
                        paragraph: paragraph.GetInternalId(),
                        start: position - origin,
                        end: position - origin,
                    };
                },
                false,
                false,
                (selection) => resolve(selection || null),
            );
        });
    }

    /**
     * @param {DocSelection} selection
     * @returns {Promise<void>}
     */
    static setSelection(selection) {
        return new Promise(function (resolve) {
            Asc.scope.docSelection = selection;
            Asc.plugin.callCommand(
                () => {
                    /** @type {DocSelection} */
                    const selection = Asc.scope.docSelection;
                    const paragraph = /** @type {any} */ (Api.GetByInternalId(selection.paragraph));
                    const range = paragraph && paragraph.GetRange(0, 0);
                    if (!range) return;
                    if (selection.start === selection.end) {
                        range.MoveCursorToPos(selection.start);
                        return;
                    }
                    const origin = range.GetStartPos();
                    // The end first: the start may not go beyond it.
                    range.SetEndPos(origin + selection.end);
                    range.SetStartPos(origin + selection.start);
                    range.Select();
                },
                false,
                false,
                () => resolve(),
            );
        });
    }

}

export { CursorService };
