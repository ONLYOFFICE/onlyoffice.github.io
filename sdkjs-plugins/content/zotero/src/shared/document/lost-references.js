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

/// <reference types="@onlyoffice/doceditor-plugin-types" />
/// <reference types="@onlyoffice/doceditor-plugin-types/word" />

/// <reference path="../types-global.js" />

// Before 10.1, a note whose reference was copied cannot select it until the
// document is opened again. The reference is looked for in the text then.

const FIRST_VERSION_WITHOUT_LOSSES = 10001000;

/**
 * Where the reference of a note is.
 * @typedef {Object} LostReference
 * @property {string} paragraph - the internal id
 * @property {Array<number>} path - to its run, from the paragraph on: the
 *  positions of the elements, one in another
 * @property {number} index - in the run
 * @property {number} position - in the document, as a range tells it
 * @property {string | null} control - the internal id of the content control
 *  around it
 */

/**
 * Finds the references that their notes cannot select. Moves the cursor.
 * @returns {Promise<Object<string, LostReference>>} by the internal id of the
 *  note
 */
function findLostReferences() {
    if (window.Asc.scope.editorVersion >= FIRST_VERSION_WITHOUT_LOSSES) return Promise.resolve({});
    return new Promise((resolve) => {
        Asc.plugin.callCommand(
            () => {
                const doc = Api.GetDocument();
                /** @type {Array<string>} */
                const notes = [];
                doc.GetFootnotesFirstParagraphs()
                    .concat(doc.GetEndNotesFirstParagraphs())
                    .forEach(function (paragraph) {
                        paragraph.Select();
                        const note = doc.GetCurrentFootEndnote();
                        if (note && !note.SelectNoteReference()) notes.push(note.GetInternalId());
                    });
                /** @type {Object<string, LostReference>} */
                const references = {};
                if (!notes.length) return references;

                /**
                 * @param {any} run
                 * @returns {Array<any>} what a reference may be among
                 */
                function getContent(run) {
                    // ToJSON alone tells the note, but is slow: it is asked
                    // only of the runs that look like a reference.
                    const format = run.GetTextPr();
                    const isRaised = format.GetVertAlign() === "superscript";
                    if (run.GetText() || (!isRaised && !format.GetStyle())) return [];
                    try {
                        return JSON.parse(run.ToJSON()).content;
                    } catch (error) {
                        // A field in the copy of a note, which is listed too.
                        return [];
                    }
                }

                /**
                 * @param {any} holder - of elements
                 * @param {string} paragraph
                 * @param {Array<number>} path - to the holder
                 * @param {string | null} control
                 */
                function lookIn(holder, paragraph, path, control) {
                    for (let i = 0; i < holder.GetElementsCount(); i++) {
                        const element = holder.GetElement(i);
                        const type = element ? element.GetClassType() : "";
                        const pathToElement = path.concat(i);
                        if (type === "run") {
                            getContent(element).forEach(function (item, index) {
                                const isReference = item.type === "footnoteRef" || item.type === "endnoteRef";
                                if (!isReference || notes.indexOf(item.footnote) === -1) return;
                                references[item.footnote] = {
                                    paragraph: paragraph,
                                    path: pathToElement,
                                    index: index,
                                    position: element.GetRange(index, index + 1).GetStartPos(),
                                    control: control,
                                };
                            });
                        } else if (type === "inlineLvlSdt") {
                            lookIn(element, paragraph, pathToElement, element.GetInternalId());
                        } else if (type === "hyperlink") {
                            lookIn(element, paragraph, pathToElement, control);
                        }
                    }
                }

                doc.GetAllParagraphs().forEach(function (paragraph) {
                    lookIn(paragraph, paragraph.GetInternalId(), [], null);
                });
                return references;
            },
            false,
            false,
            (references) => resolve(references || {}),
        );
    });
}

/**
 * Selects the reference that its note cannot select.
 * @param {string} noteId
 * @returns {Promise<void>}
 */
async function selectLostReference(noteId) {
    const reference = (await findLostReferences())[noteId];
    if (!reference) return;
    return new Promise((resolve) => {
        Asc.scope.lostReference = reference;
        Asc.plugin.callCommand(
            () => {
                /** @type {LostReference} */
                const { paragraph, path, index } = Asc.scope.lostReference;
                const run = path.reduce(function (holder, position) {
                    return holder.GetElement(position);
                }, /** @type {any} */ (Api.GetByInternalId(paragraph)));
                // In 9.4 the range alone leaves the cursor in the note.
                run.MoveCursorToPos(index);
                run.GetRange(index, index + 1).Select();
            },
            false,
            false,
            () => resolve(),
        );
    });
}

export { findLostReferences, selectLostReference };
