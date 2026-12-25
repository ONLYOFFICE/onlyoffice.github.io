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
/// <reference path="../../shared/types-global.js" />
/// <reference path="../../shared/csl/citation/types.js" />
/// <reference path="../../shared/csl/styles/types.js" />

import { CslHtmlParser } from "@shared/services/csl-html-parser";
import { isInNote } from "@shared/document/is-in-note";
import { pasteHtml } from "@shared/document/paste-html";
import { CslDocFormatter } from "./csl-doc-formatter";
import { mayBeInNotes } from "@shared/csl/citation/note-numbers";
import { CursorService } from "@shared/services/cursor-service";

/** @typedef {import("@onlyoffice/doceditor-plugin-types/word").Word.ApiParagraph} ApiParagraph */
/** @typedef {import("./csl-doc-formatter").TextPlace} TextPlace */
/** @typedef {import("@onlyoffice/doceditor-plugin-types/word").Word.ApiHyperlink} ApiHyperlink */

class CitationDocService {
    #citPrefixOld;
    #citPrefix;
    #bibPrefixOld;
    #citSuffix;
    #bibPrefix;
    #bibSuffix;
    /**
     * Namespace of the custom XML part that carries the document's citation
     * style. The CSL sits in it as text, so it comes back exactly as stored.
     */
    #EMBEDDED_STYLE_NAMESPACE = "urn:onlyoffice:zotero:style";
    /**
     * The first paragraph of a document Zotero converted for moving it
     * between word processors; the second one is the older name.
     */
    #TRANSFER_MARKERS = ["ZOTERO_TRANSFER_DOCUMENT", "ZOTERO_EXPORTED_DOCUMENT"];
    /** How the links that carry Zotero's data begin in such a document. */
    #TRANSFER_LINK_PREFIXES = [
        "ITEM CSL_CITATION ",
        "BIBL ",
        "DOCUMENT_PREFERENCES ",
    ];
    /**
     * The note each field is in, by the field's id: null for one in the text
     * that reads as something in a note. A field keeps its id until the
     * document is closed, and one moved elsewhere is a new field.
     * @type {Map<string, string | null>}
     */
    #notesOfFields = new Map();

    /**
     * @param {string} citPrefix
     * @param {string} citSuffix
     * @param {string} bibPrefix
     * @param {string} bibSuffix
     */
    constructor(citPrefix, citSuffix, bibPrefix, bibSuffix) {
        this.#citPrefixOld = "ZOTERO_CITATION";
        this.#bibPrefixOld = "ZOTERO_BIBLIOGRAPHY";

        this.#citPrefix = citPrefix;
        this.#citSuffix = citSuffix;
        this.#bibPrefix = bibPrefix;
        this.#bibSuffix = bibSuffix;
    }

    /**
     * @param {string} text
     * @param {string} value
     * @returns {Promise<string>}
     */
    async addBibliography(text, value) {
        await this.#addParagraphIfNeeded();

        const editorVersion = window.Asc.scope.editorVersion;
        if (editorVersion && editorVersion < 9004000) {
            const formattingPositions = CslHtmlParser.parseHtmlFormatting(text);
            let fieldId = "";
            /** @type {AddinFieldData} */
            const field = {
                FieldId: fieldId,
                Value: this.#bibliographyCode(value),
                Content: formattingPositions.text,
            };

            return this.#addAddinField(field)
                .then(() => {
                    return this.getCurrentField();
                }).then((addedField) => {
                    fieldId = addedField?.FieldId || "";
                    if (!formattingPositions.formatting.length) return;
                    if (fieldId) {
                        return this.selectField(fieldId).then(() =>
                            CslDocFormatter.formatAfterUpdate(formattingPositions)
                        );
                    }
                    return CslDocFormatter.formatAfterInsert(
                        formattingPositions.formatting,
                        formattingPositions.text,
                    );
                }).then(() => fieldId);
        } else {
            /** @type {AddinFieldData} */
            const field = {
                FieldId: "",
                Value: this.#bibliographyCode(value),
                Content: " ",
            };

            return await this.#pasteBibliographyWithHtml(field, text);
        }
    }

    /**
     * The code of a bibliography field, spaced the way the Zotero plugin for
     * Word writes it: ZOTERO_BIBL {json} CSL_BIBLIOGRAPHY. A bibliography
     * without stored settings has no JSON part.
     * @param {string} value
     * @returns {string}
     */
    #bibliographyCode(value) {
        return [this.#bibPrefix, value.trim(), this.#bibSuffix]
            .filter(function (part) {
                return part !== "";
            })
            .join(" ");
    }

    /**
     * @param {string} text
     * @param {string} value
     * @param {NoteStyle | null} notesStyle
     * @returns {Promise<{id: string | null, inNote: boolean}>} the id of the
     *  new field, null when the editor does not tell it, and whether a note
     *  was made for it
     */
    async addCitation(text, value, notesStyle) {
        const formattingPositions = CslHtmlParser.parseHtmlFormatting(text);
        /** @type {AddinFieldData} */
        const field = {
            FieldId: "",
            Value: this.#citPrefix + " " + this.#citSuffix + " " + value,
            Content: formattingPositions.text,
        };
        // Inserting while the cursor already sits inside a footnote/endnote
        // must not open a second note nested in the first one.
        const wantsNote = !!(notesStyle && ["footnotes", "endnotes"].indexOf(notesStyle) !== -1);
        const bHasNotes = wantsNote && !(await isInNote());

        if (bHasNotes) {
            await this.#addNote(notesStyle);
        }

        await this.#addAddinField(field);
        const addedField = await this.getCurrentField();
        const id = (addedField && addedField.FieldId) || null;

        if (formattingPositions.formatting.length) {
            if (id) {
                await this.selectField(id);
                await CslDocFormatter.formatAfterUpdate(
                    formattingPositions,
                );
            } else {
                await CslDocFormatter.formatAfterInsert(formattingPositions.formatting, formattingPositions.text);
            }
        }

        if (bHasNotes) {
            await this.#selectFieldReference();
        }
        return { id: id, inNote: bHasNotes };
    }

    /** @returns {Promise<AddinFieldData | null>} */
    getCurrentField() {
        return new Promise(function (resolve, reject) {
            window.Asc.plugin.executeMethod("GetCurrentAddinField", undefined, resolve);
        });
    }

    /** @returns {Promise<Array<AddinFieldData>>} */
    getAddinZoteroFields() {
        const self = this;
        return new Promise(function (resolve, reject) {
            self.#getAllAddinFields().then(function (arrFields) {
                try {
                    if (arrFields.length) {
                        arrFields = arrFields.filter(function (field) {
                            return (
                                field.Value.indexOf(self.#citPrefix) !== -1 ||
                                field.Value.indexOf(self.#bibPrefix) !== -1 ||
                                field.Value.indexOf(self.#citPrefixOld) !==
                                    -1 ||
                                field.Value.indexOf(self.#bibPrefixOld) !== -1
                            );
                        });
                    }
                } catch (e) {
                    reject(e);
                }
                resolve(arrFields);
            });
        });
    }

    /**
     * Has the editor lay out the whole document now, and not page by page
     * in the background.
     * @returns {Promise<void>}
     */
    finishLayout() {
        return new Promise(function (resolve) {
            Asc.plugin.callCommand(
                () => {
                    // It lays the document out before it counts the pages.
                    Api.GetDocument().GetPageCount();
                },
                false,
                false,
                () => resolve(),
            );
        });
    }

    /**
     * The number of the footnote or endnote each field is in, 0 for a field
     * in the text: citeproc's noteIndex.
     * @param {Array<AddinFieldData>} fields
     * @returns {Promise<Array<number>>}
     */
    async getNoteNumbers(fields) {
        const inNotes = mayBeInNotes(
            fields.map((field) => field.Content || ""),
            await this.#getNoteTexts(),
        );
        if (inNotes.indexOf(true) === -1) return fields.map(() => 0);

        // Put back at once, and not when the action ends: a citation is
        // inserted at the cursor after the document is read.
        const selection = await CursorService.getSelection();
        const numbers = await this.#getNumbersOfNotes();
        const known = this.#notesOfFields;
        this.#notesOfFields = new Map();
        for (let i = 0; i < fields.length; i++) {
            if (!inNotes[i]) continue;
            const id = fields[i].FieldId;
            let note = known.get(id);
            if (note === undefined || (note !== null && !numbers.has(note))) {
                note = await this.#findNote(id);
            }
            if (note !== undefined) this.#notesOfFields.set(id, note);
        }
        if (selection) await CursorService.setSelection(selection);

        return fields.map((field) => {
            const note = this.#notesOfFields.get(field.FieldId);
            return (note && numbers.get(note)) || 0;
        });
    }

    /** @returns {Promise<Array<string>>} the text of every footnote and endnote */
    #getNoteTexts() {
        return new Promise((resolve) => {
            Asc.plugin.callCommand(
                () => {
                    const doc = Api.GetDocument();
                    return doc
                        .GetFootnotesFirstParagraphs()
                        .concat(doc.GetEndNotesFirstParagraphs())
                        .map(function (first) {
                            let text = "";
                            // The paragraphs after the first end with the note.
                            for (let p = /** @type {ApiParagraph|null} */ (first); p; p = p.GetNext()) {
                                text += p.GetText() + "\n";
                            }
                            return text;
                        });
                },
                false,
                false,
                (result) => resolve(result || []),
            );
        });
    }

    /**
     * The number of every note, by the note's internal id. The editor lists
     * the notes as they were made: a note put before another one comes after
     * it. So they are sorted by their references, which are selected on the
     * way.
     * @returns {Promise<Map<string, number>>}
     */
    #getNumbersOfNotes() {
        return new Promise((resolve) => {
            Asc.plugin.callCommand(
                () => {
                    const doc = Api.GetDocument();

                    /**
                     * @param {Array<ApiParagraph>} firstParagraphs
                     * @returns {Array<string>} the ids of the notes in
                     *  document order
                     */
                    function sortByReference(firstParagraphs) {
                        return firstParagraphs
                            .map(function (first) {
                                first.Select();
                                const note = doc.GetCurrentFootEndnote();
                                const reference =
                                    note && note.SelectNoteReference() ? doc.GetRangeBySelect() : null;
                                return {
                                    id: note ? note.GetInternalId() : "",
                                    position: reference ? reference.GetStartPos() : Infinity,
                                };
                            })
                            .sort(function (a, b) {
                                return a.position < b.position ? -1 : a.position > b.position ? 1 : 0;
                            })
                            .map(function (note) {
                                return note.id;
                            });
                    }

                    return [
                        sortByReference(doc.GetFootnotesFirstParagraphs()),
                        sortByReference(doc.GetEndNotesFirstParagraphs()),
                    ];
                },
                false,
                false,
                (/** @type {Array<Array<string>> | undefined} */ result) => {
                    /** @type {Map<string, number>} */
                    const numbers = new Map();
                    (result || []).forEach((ids) => ids.forEach((id, index) => numbers.set(id, index + 1)));
                    resolve(numbers);
                },
            );
        });
    }

    /**
     * Asks the editor for the note a field is in, which selects the field.
     * @param {string} fieldId
     * @returns {Promise<string | null | undefined>} the note's internal id,
     *  null for a field in the text, undefined if the editor finds no such
     *  field
     */
    async #findNote(fieldId) {
        if (!(await this.selectField(fieldId))) return undefined;
        return new Promise((resolve) => {
            Asc.plugin.callCommand(
                () => {
                    const note = Api.GetDocument().GetCurrentFootEndnote();
                    return note ? note.GetInternalId() : null;
                },
                false,
                false,
                (id) => resolve(id || null),
            );
        });
    }

    /**
     * Scans the document body, footnotes and endnotes for paragraphs whose
     * ENTIRE text is a complex field's raw instruction text (e.g. "ADDIN
     * ZOTERO_ITEM CSL_CITATION {json}") exposed as visible content instead
     * of hidden field code. This happens when a field is copy/pasted into a
     * different document and the host editor fails to preserve the field
     * wrapper. Only whole-paragraph matches are reported, so paragraphs
     * that merely mention Zotero amid other text are left untouched.
     * @returns {Promise<Array<{location: "body" | "footnote" | "endnote", index: number, rawValue: string}>>}
     */
    scanForBrokenFields() {
        return new Promise((resolve) => {
            const isCalc = true;
            const isClose = false;
            Asc.plugin.callCommand(
                () => {
                    /**
                     * @param {Array<ApiParagraph>} paragraphs
                     * @param {"body" | "footnote" | "endnote"} location
                     */
                    function scan(paragraphs, location) {
                        const found = [];
                        for (let i = 0; i < paragraphs.length; i++) {
                            const text = paragraphs[i].GetText().trim();
                            // A citation's code ends with its JSON, a
                            // bibliography's with CSL_BIBLIOGRAPHY.
                            const isCitation =
                                /^ADDIN\s*ZOTERO_ITEM\b[\s\S]*\{[\s\S]*\}$/i.test(text);
                            const isBibliography =
                                /^ADDIN\s*ZOTERO_BIBL\b[\s\S]*\{[\s\S]*\}\s*CSL_BIBLIOGRAPHY$/i.test(text);
                            if (!isCitation && !isBibliography) continue;
                            found.push({ location: location, index: i, rawValue: text });
                        }
                        return found;
                    }

                    // The paragraphs of the notes, headers and footers are
                    // among them: scanning the notes as well found each
                    // field there twice.
                    return scan(Api.GetDocument().GetAllParagraphs(), "body");
                },
                isClose,
                isCalc,
                (result) => resolve(result || []),
            );
        });
    }

    /**
     * Whether Zotero converted the document for moving it between word
     * processors: its first paragraph is the transfer marker then.
     * @returns {Promise<boolean>}
     */
    isTransferDocument() {
        return new Promise((resolve) => {
            Asc.scope.transferMarkers = this.#TRANSFER_MARKERS;
            Asc.plugin.callCommand(
                () => {
                    const first = Api.GetDocument().GetElement(0);
                    if (!first || first.GetClassType() !== "paragraph") {
                        return false;
                    }
                    const text = /** @type {ApiParagraph} */ (first).GetText();
                    return Asc.scope.transferMarkers.indexOf(text.trim()) !== -1;
                },
                false,
                false,
                (result) => resolve(result === true),
            );
        });
    }

    /**
     * The links of a transfer document that carry Zotero's data, in the
     * body, the notes, the headers and the footers.
     * @returns {Promise<Array<TransferLink>>}
     */
    findTransferLinks() {
        return new Promise((resolve) => {
            Asc.scope.transferLinkPrefixes = this.#TRANSFER_LINK_PREFIXES;
            Asc.plugin.callCommand(
                () => {
                    /** @type {Array<string>} */
                    const prefixes = Asc.scope.transferLinkPrefixes;
                    /**
                     * @param {Array<ApiParagraph>} paragraphs
                     * @param {"body" | "footnote" | "endnote"} location
                     */
                    function scan(paragraphs, location) {
                        const found = [];
                        for (let i = 0; i < paragraphs.length; i++) {
                            const paragraph = paragraphs[i];
                            const count = paragraph.GetElementsCount();
                            for (let j = 0; j < count; j++) {
                                const element = paragraph.GetElement(j);
                                if (!element || element.GetClassType() !== "hyperlink") {
                                    continue;
                                }
                                const text = /** @type {ApiHyperlink} */ (element)
                                    .GetDisplayedText()
                                    .trim();
                                const isZotero = prefixes.some(function (prefix) {
                                    return text.indexOf(prefix) === 0;
                                });
                                if (isZotero) {
                                    found.push({
                                        location: location,
                                        paragraph: i,
                                        element: j,
                                        text: text,
                                    });
                                }
                            }
                        }
                        return found;
                    }

                    return scan(Api.GetDocument().GetAllParagraphs(), "body");
                },
                false,
                false,
                (result) => resolve(result || []),
            );
        });
    }

    /**
     * Puts a field in the place of a link found by findTransferLinks.
     * @param {TransferLink} link
     * @param {AddinFieldData} field
     * @returns {Promise<AddinFieldData | null>} null if the link is gone
     */
    async replaceTransferLink(link, field) {
        const removed = await this.#removeTransferLink(link);
        if (!removed) return null;
        await this.#addAddinField(field);
        return this.getCurrentField();
    }

    /**
     * Deletes the paragraph of a link found by findTransferLinks, such as
     * the one Zotero writes the document preferences in.
     * @param {TransferLink} link
     * @returns {Promise<boolean>} false if the link is gone
     */
    removeTransferLinkParagraph(link) {
        return new Promise((resolve) => {
            Asc.scope.transferLink = link;
            Asc.plugin.callCommand(
                () => {
                    /** @type {TransferLink} */
                    const link = Asc.scope.transferLink;
                    const doc = Api.GetDocument();
                    let paragraphs;
                    if ("footnote" === link.location) {
                        paragraphs = doc.GetFootnotesFirstParagraphs();
                    } else if ("endnote" === link.location) {
                        paragraphs = doc.GetEndNotesFirstParagraphs();
                    } else {
                        paragraphs = doc.GetAllParagraphs();
                    }
                    const paragraph = paragraphs[link.paragraph];
                    if (!paragraph) return false;
                    const element = paragraph.GetElement(link.element);
                    if (
                        !element ||
                        element.GetClassType() !== "hyperlink" ||
                        /** @type {ApiHyperlink} */ (element).GetDisplayedText().trim() !== link.text
                    ) {
                        return false;
                    }
                    return paragraph.Delete();
                },
                false,
                true,
                (result) => resolve(result === true),
            );
        });
    }

    /**
     * Deletes what Zotero puts at the start of a transfer document: the
     * marker, the instructions and the empty paragraphs around them.
     * @returns {Promise<void>}
     */
    removeTransferHeader() {
        return new Promise((resolve) => {
            Asc.scope.transferMarkers = this.#TRANSFER_MARKERS;
            Asc.plugin.callCommand(
                () => {
                    const doc = Api.GetDocument();
                    /**
                     * @param {number} index
                     * @returns {ApiParagraph | null}
                     */
                    function getParagraph(index) {
                        const element = doc.GetElement(index);
                        return element && element.GetClassType() === "paragraph"
                            ? /** @type {ApiParagraph} */ (element)
                            : null;
                    }
                    /** @param {ApiParagraph | null} paragraph */
                    function isEmpty(paragraph) {
                        return !!paragraph && paragraph.GetText().trim() === "";
                    }

                    const marker = getParagraph(0);
                    if (
                        !marker ||
                        Asc.scope.transferMarkers.indexOf(marker.GetText().trim()) === -1
                    ) {
                        return;
                    }
                    /** @type {Array<ApiParagraph | null>} */
                    let header = [marker];
                    const instructions = getParagraph(2);
                    // Zotero writes four paragraphs: the marker, an empty
                    // one, the instructions and another empty one. If they
                    // were changed, only the marker is surely Zotero's.
                    if (isEmpty(getParagraph(1)) && instructions && isEmpty(getParagraph(3))) {
                        header = [marker, getParagraph(1), instructions, getParagraph(3)];
                    }
                    for (let i = header.length - 1; i >= 0; i--) {
                        const paragraph = header[i];
                        if (paragraph) paragraph.Delete();
                    }
                },
                false,
                true,
                () => resolve(),
            );
        });
    }

    /**
     * Takes a link found by findTransferLinks out of its paragraph and puts
     * the cursor in its place.
     * @param {TransferLink} link
     * @returns {Promise<boolean>} false if the link is gone
     */
    #removeTransferLink(link) {
        return new Promise((resolve) => {
            Asc.scope.transferLink = link;
            Asc.plugin.callCommand(
                () => {
                    /** @type {TransferLink} */
                    const link = Asc.scope.transferLink;
                    const doc = Api.GetDocument();
                    let paragraphs;
                    if ("footnote" === link.location) {
                        paragraphs = doc.GetFootnotesFirstParagraphs();
                    } else if ("endnote" === link.location) {
                        paragraphs = doc.GetEndNotesFirstParagraphs();
                    } else {
                        paragraphs = doc.GetAllParagraphs();
                    }
                    const paragraph = paragraphs[link.paragraph];
                    if (!paragraph) return false;
                    const element = paragraph.GetElement(link.element);
                    if (
                        !element ||
                        element.GetClassType() !== "hyperlink" ||
                        /** @type {ApiHyperlink} */ (element).GetDisplayedText().trim() !== link.text
                    ) {
                        return false;
                    }
                    if (!paragraph.RemoveElement(link.element)) return false;
                    // An empty run keeps the place of the link, so that the
                    // field goes there and not into the text around it.
                    const run = Api.CreateRun();
                    if (!paragraph.AddElement(run, link.element)) return false;
                    return run.MoveCursorToPos(0);
                },
                false,
                true,
                (result) => resolve(result === true),
            );
        });
    }

    /**
     * Replaces a broken (plain-text) field's paragraph content with a real
     * field carrying the given data.
     * @param {{location: "body" | "footnote" | "endnote", index: number}} match
     * @param {AddinFieldData} field
     * @returns {Promise<AddinFieldData | null>}
     */
    async repairBrokenField(match, field) {
        const selected = await this.#selectBrokenFieldParagraph(match.location, match.index);
        if (!selected) return null;
        await this.#removeSelectedContent();
        await this.#addAddinField(field);
        return this.getCurrentField();
    }

    /** @returns {Promise<boolean>} */
    saveAsText() {
        return this.getAddinZoteroFields().then(function (arrFields) {
            let count = arrFields.length;
            if (!count) {
                window.Asc.plugin.executeCommand("close", "");
                return false;
            }
            const promises = arrFields.map(function (field) {
                return new Promise(function (resolve) {
                    window.Asc.plugin.executeMethod(
                        "RemoveFieldWrapper",
                        [field.FieldId],
                        resolve,
                    );
                });
            });
            return Promise.all(promises).then(() => {
                return true;
            }).catch(e => {
                console.error(e);
                return false;
            });
        });
    }

    /**
     * @param {Array<AddinFieldData>} fields
     * @returns {Promise<string[]>}
     */
    async updateAddinFields(fields) {
        const fieldIds = fields.map(field => field.FieldId);
        const editorVersion = window.Asc.scope.editorVersion;
        const bibFields = fields.filter(field => field.Value.indexOf(this.#bibPrefix) === 0);

        if (bibFields.length && editorVersion && editorVersion >= 9004000) {
            const field = bibFields[0];
            // The bibliography is written anew where the old one was. If
            // that one is gone, it is updated in place like the other
            // fields, so that no second one appears at the cursor.
            const removed = await this.#removeAddinField(field.FieldId);
            if (removed) {
                fields = fields.filter(field => field.Value.indexOf(this.#bibPrefix) !== 0);
                const text = field.Content || '';
                field.Content = " ";
                await this.#pasteBibliographyWithHtml(field, text);
            }
        }

        await this.#updateFieldsInPlace(fields, this.#makeFormattingPositions(fields));
        return fieldIds;
    }

    /**
     * @param {Array<AddinFieldData>} fields
     * @returns {Promise<void>}
     */
    async convertNotesToText(fields) {
        /** @type {Array<AddinFieldData>} */
        const keptInNotes = [];
        const currentTexts = await this.#getCurrentFieldTexts();
        const formats = this.#makeFormattingPositions(fields);

        for (let i = 0; i < fields.length; i++) {
            const field = fields[i];
            if (!field.FieldId) {
                console.error("Field id is not defined");
                continue;
            }

            const selectFieldResult = await this.selectField(field.FieldId);
            if (!selectFieldResult) continue;
            if (await this.#getNoteStyle()) {
                // Taking the citation out of its note deletes the note with
                // all it holds; one with more than this citation is kept,
                // and the citation updated in it.
                const isAlone = await this.#isAloneInNote(
                    currentTexts.get(field.FieldId) || "",
                );
                if (!isAlone) {
                    keptInNotes.push(field);
                    continue;
                }
                const isReferenceSelected = await this.#selectFieldReference();
                if (!isReferenceSelected) continue;
            }
            // The note reference, or the field itself, is selected: it is
            // replaced by the field in the text.
            await this.#removeSuperscript();
            await this.#removeSelectedContent();
            await this.#addAddinField(field);
            const formatting = formats.get(field.FieldId);
            if (!formatting) continue;
            const addedField = await this.getCurrentField();
            if (addedField && addedField.FieldId) {
                await this.selectField(addedField.FieldId);
                await CslDocFormatter.formatAfterUpdate(formatting);
            } else {
                await CslDocFormatter.formatAfterInsert(formatting.formatting, formatting.text);
            }
        }
        await this.#updateFieldsInPlace(keptInNotes, formats);
    }

    /**
     * @param {Array<AddinFieldData>} fields
     * @param {"footnotes" | "endnotes"} notesStyle
     * @returns {Promise<void>}
     */
    async convertTextToNotes(fields, notesStyle) {
        const formats = this.#makeFormattingPositions(fields);

        for (let i = 0; i < fields.length; i++) {
            const field = fields[i];
            if (!field.FieldId) continue;

            const selectFieldResult = await this.selectField(field.FieldId);
            if (!selectFieldResult) continue;
            await this.#removeSelectedContent();
            await this.#addNote(notesStyle);
            await this.#addAddinField(field);
            const formatting = formats.get(field.FieldId);
            if (!formatting) continue;
            const addedField = await this.getCurrentField();
            if (addedField && addedField.FieldId) {
                await this.selectField(addedField.FieldId);
                await CslDocFormatter.formatAfterUpdate(formatting);
            } else {
                await CslDocFormatter.formatAfterInsert(formatting.formatting, formatting.text);
            }
        }
    }

    /**
     * @param {Array<AddinFieldData>} fields
     * @param {"footnotes" | "endnotes"} notesStyle
     * @returns {Promise<void>}
     */
    async convertNotesStyle(fields, notesStyle) {
        /** @type {Array<AddinFieldData>} */
        const editedFields = [];
        const currentTexts = await this.#getCurrentFieldTexts();
        const formats = this.#makeFormattingPositions(fields);

        for (let i = 0; i < fields.length; i++) {
            const field = fields[i];
            if (!field.FieldId) continue;

            if (!field.Content) {
                // save user changes
                editedFields.push(field);
                continue;
            }

            const selectFieldResult = await this.selectField(field.FieldId);
            if (!selectFieldResult) continue;

            const noteStyle = await this.#getNoteStyle();
            if (noteStyle === notesStyle) {
                // Already in a note of the chosen kind - update in place
                editedFields.push(field);
                continue;
            }
            if (noteStyle) {
                // A note of the other kind is made anew, which drops all it
                // holds; one with more than this citation is left as it is.
                const isAlone = await this.#isAloneInNote(
                    currentTexts.get(field.FieldId) || "",
                );
                if (!isAlone) {
                    editedFields.push(field);
                    continue;
                }
                const isReferenceSelected = await this.#selectFieldReference();
                if (!isReferenceSelected) continue;
            }
            // The note reference, or the field itself in the text, is
            // selected: it goes, and a new note takes its place. A note
            // added over a selection would only follow it.
            await this.#removeSuperscript();
            await this.#removeSelectedContent();
            await this.#addNote(notesStyle);
            await this.#addAddinField(field);
            const formatting = formats.get(field.FieldId);
            if (!formatting) continue;
            const addedField = await this.getCurrentField();
            if (addedField && addedField.FieldId) {
                await this.selectField(addedField.FieldId);
                await CslDocFormatter.formatAfterUpdate(formatting);
            } else {
                await CslDocFormatter.formatAfterInsert(formatting.formatting, formatting.text);
            }
        }
        await this.#updateFieldsInPlace(editedFields, formats);
    }

    /**
     * What the fields of the document read now, by field id, to tell a
     * note that holds nothing but its citation.
     * @returns {Promise<Map<string, string>>}
     */
    async #getCurrentFieldTexts() {
        /** @type {Map<string, string>} */
        const texts = new Map();
        (await this.#getAllAddinFields()).forEach(function (field) {
            if (field.FieldId) texts.set(field.FieldId, field.Content || "");
        });
        return texts;
    }

    /**
     * Gives fields their new text where they are, formatted as the style
     * says.
     * @param {Array<AddinFieldData>} fields - with plain text, as
     *  #makeFormattingPositions leaves them; one without a text keeps the
     *  text and the formatting it has
     * @param {Map<string, {text: string, formatting: Array<FormattingPositions>}>} formats
     * @returns {Promise<void>}
     */
    async #updateFieldsInPlace(fields, formats) {
        if (!fields.length) return;
        await new Promise(function (resolve) {
            window.Asc.plugin.executeMethod(
                "UpdateAddinFields",
                [fields],
                resolve,
            );
        });
        await this.#formatFields(fields, formats);
    }

    /**
     * Formats the texts of fields as the style says, in place of what they
     * have: a new text takes on the formatting of the old one. The editor
     * tells the place of a field only when it is selected, so the places are
     * asked for one by one, and then all the texts are formatted at once.
     * @param {Array<AddinFieldData>} fields - as in #updateFieldsInPlace
     * @param {Map<string, {text: string, formatting: Array<FormattingPositions>}>} formats
     * @returns {Promise<void>}
     */
    async #formatFields(fields, formats) {
        /** @type {Array<{fieldId: string, place: TextPlace, formatting: Array<FormattingPositions>}>} */
        const texts = [];
        /** @type {Array<string>} the ids of those formatted one by one */
        const others = [];
        for (const field of fields) {
            const fieldId = field.FieldId;
            if (!field.Content || !fieldId || !(await this.selectField(fieldId))) continue;
            const place = await CslDocFormatter.findSelectedText(field.Content);
            const format = formats.get(fieldId);
            if (place) {
                texts.push({ fieldId: fieldId, place: place, formatting: format ? format.formatting : [] });
            } else {
                others.push(fieldId);
            }
        }

        if (texts.length) {
            const formatted = await CslDocFormatter.formatTexts(texts);
            texts.forEach(({ fieldId }, index) => {
                if (!formatted[index]) others.push(fieldId);
            });
        }

        for (const fieldId of others) {
            if (!(await this.selectField(fieldId))) continue;
            await CslDocFormatter.clearFormatting();
            const format = formats.get(fieldId);
            if (format) await CslDocFormatter.formatAfterUpdate(format);
        }
    }

    /**
     * @param {string} fieldId
     * @param {boolean} [isBegin]
     * @returns {Promise<void>}
    */
    async moveCursorToField(fieldId, isBegin) {
        return new Promise((resolve) => {
            isBegin = isBegin ?? true;
            window.Asc.plugin.executeMethod("MoveCursorToField", [fieldId, isBegin], () => resolve());
        });
    }

    /**
     * @returns {Promise<void>}
     */
    addParagraphAfterCursor() {
        return new Promise((resolve) => {
            Asc.plugin.callCommand(
                () => {
                    const doc = Api.GetDocument();
                    const paragraph = doc.GetCurrentParagraph();
                    if (!paragraph) return;
                    if (!paragraph.InsertParagraph("", "after", true)) return;
                    doc.MoveCursorRight(1);
                },
                false,
                false,
                () => resolve(),
            );
        });
    }

    /**
     * @param {string} fieldId
     * @param {boolean} [isBeforeField]
     * @returns {Promise<void>}
    */
    async moveCursorOutsideField(fieldId, isBeforeField) {
        return new Promise((resolve) => {
            isBeforeField = isBeforeField ?? false;
            window.Asc.plugin.executeMethod("MoveCursorOutsideField", [fieldId, isBeforeField], () => resolve());
        });
    }

    /**
     * Selects the reference of the note a field is in.
     * @param {string} fieldId
     * @returns {Promise<void>}
     */
    async selectNoteReference(fieldId) {
        if (await this.selectField(fieldId)) {
            await this.#selectFieldReference();
        }
    }

    /**
     * @returns {Promise<void>}
    */
    async moveCursorRight() {
        return new Promise((resolve) => {
            const isCalc = true;
            const isClose = false;
            Asc.plugin.callCommand(
                () => {
                    const doc = Api.GetDocument();
                    doc.MoveCursorRight(1, false);
                },
                isClose,
                isCalc,
                resolve,
            );
        });
    }

    /**
     * @param {AddinFieldData} field
     * @returns {Promise<AddinFieldData | null>}
     */
    #addAddinField(field) {
        return new Promise(function (resolve) {
            window.Asc.plugin.executeMethod("AddAddinField", [field], resolve);
        });
    }

    /**
     * @returns {Promise<void>}
     */
    #addParagraphIfNeeded() {
        return new Promise((resolve) => {
            Asc.plugin.callCommand(
                () => {
                    const oDocument = Api.GetDocument();
                    const oParagraph = oDocument.GetCurrentParagraph();
                    if (!oParagraph) {
                        return;
                    }
                    const text = oParagraph.GetText();
                    if (text === "" || text === "\r\n") {
                        return;
                    }

                    const oNewParagraph = oParagraph.InsertParagraph(
                        "",
                        "after",
                        true,
                    );
                    if (!oNewParagraph) {
                        return;
                    }

                    const oRange = oNewParagraph.GetRange();
                    if (oRange) {
                        oRange.MoveCursorToPos(0);
                    }
                },
                false,
                false,
                resolve,
            );
        });
    }

    /**
     * @param {"footnotes" | "endnotes"} notesStyle
     * @returns {Promise<void>}
     */
    #addNote(notesStyle) {
        Asc.scope.notesStyle = notesStyle;
        return new Promise((resolve) => {
            Asc.plugin.callCommand(
                () => {
                    const oDocument = Api.GetDocument();
                    if ("footnotes" === Asc.scope.notesStyle) {
                        oDocument.AddFootnote();
                    } else if ("endnotes" === Asc.scope.notesStyle) {
                        oDocument.AddEndnote();
                    }
                },
                false,
                false,
                resolve,
            );
        });
    }

    /**
     * @returns {Promise<Array<AddinFieldData>>}
     */
    #getAllAddinFields() {
        return new Promise(function (resolve, reject) {
            window.Asc.plugin.executeMethod("GetAllAddinFields", undefined, resolve);
        });
    }

    /**
     * @param {Array<AddinFieldData>} fields
     * @returns {Map<string, {text: string, formatting: Array<FormattingPositions>}>}
     * @modifies {fields}
     */
    #makeFormattingPositions(fields) {
        /** @type {Map<string, {text: string, formatting: Array<FormattingPositions>}>} */
        const formats = new Map();
        fields.forEach(function (field) {
            if (!field.Content) return;
            const formattingPositions = CslHtmlParser.parseHtmlFormatting(
                field.Content,
            );
            field.Content = formattingPositions.text;
            if (formattingPositions.formatting.length && field.FieldId) {
                formats.set(field.FieldId, formattingPositions);
            }
        });
        return formats;
    }

    /**
     * @param {string} html
     * @returns {Promise<void>}
     */
    #pasteHtml(html) {
        return pasteHtml(html, { MergeLast: true });
    }

    /**
     * The kind of note the cursor is in.
     * @returns {Promise<NoteStyle | null>} null outside notes
     */
    #getNoteStyle() {
        return new Promise((resolve) => {
            Asc.plugin.callCommand(
                () => {
                    const note = Api.GetDocument().GetCurrentFootEndnote();
                    if (!note) return null;
                    if (note.IsEndnote()) return "endnotes";
                    if (note.IsFootnote()) return "footnotes";
                    return null;
                },
                false,
                false,
                (result) =>
                    resolve(
                        result === "footnotes" || result === "endnotes"
                            ? result
                            : null,
                    ),
            );
        });
    }

    /**
     * Whether the note the cursor is in holds nothing but the given text.
     * @param {string} text
     * @returns {Promise<boolean>}
     */
    #isAloneInNote(text) {
        return new Promise((resolve) => {
            Asc.scope.noteText = text;
            Asc.plugin.callCommand(
                () => {
                    const note = Api.GetDocument().GetCurrentFootEndnote();
                    if (!note) return false;
                    return note.GetText().trim() === String(Asc.scope.noteText).trim();
                },
                false,
                false,
                (result) => resolve(result === true),
            );
        });
    }

    /**
     * Removes a field, leaving the cursor where the field was.
     * Not with the editor's RemoveAddinField: it removes outside an editor
     * action, so co-authors and the saved file never get the removal - a
     * field of several paragraphs stays there but for its first one.
     * @param {string} fieldId
     * @returns {Promise<boolean>} false if the editor found no such field
     */
    async #removeAddinField(fieldId) {
        if (!(await this.selectField(fieldId))) {
            return false;
        }
        await this.#removeSelectedContent();
        return true;
    }

    /** @returns {Promise<void>} */
    #removeSelectedContent() {
        return new Promise((resolve) => {
            window.Asc.plugin.executeMethod(
                "RemoveSelectedContent",
                undefined,
                () => resolve(),
            );
        });
    }
    /**
     * @param {string} fieldId
     * @returns {Promise<boolean>} false if the document has no such field
     */
    async selectField(fieldId) {
        /** @returns {Promise<boolean>} */
        const select = () =>
            new Promise(function (resolve) {
                window.Asc.plugin.executeMethod(
                    "SelectAddinField",
                    [fieldId],
                    (result) => resolve(result !== false),
                );
            });
        if (await select()) return true;
        // The editor does not find a field either while it lays out the page
        // the field is on, which it does in the background after a change.
        await this.finishLayout();
        return select();
    }

    /**
     * Re-locates a paragraph reported by `scanForBrokenFields` by its stable
     * index (paragraph object references don't survive across separate
     * `callCommand` calls, so it has to be looked up again each time) and
     * selects it, ready for `#removeSelectedContent`.
     * @param {"body" | "footnote" | "endnote"} location
     * @param {number} index
     * @returns {Promise<boolean>}
     */
    #selectBrokenFieldParagraph(location, index) {
        return new Promise((resolve) => {
            Asc.scope.brokenFieldLocation = location;
            Asc.scope.brokenFieldIndex = index;
            const isCalc = true;
            const isClose = false;
            Asc.plugin.callCommand(
                () => {
                    const doc = Api.GetDocument();
                    let paragraphs;
                    if ("footnote" === Asc.scope.brokenFieldLocation) {
                        paragraphs = doc.GetFootnotesFirstParagraphs();
                    } else if ("endnote" === Asc.scope.brokenFieldLocation) {
                        paragraphs = doc.GetEndNotesFirstParagraphs();
                    } else {
                        paragraphs = doc.GetAllParagraphs();
                    }
                    const paragraph = paragraphs[Asc.scope.brokenFieldIndex];
                    if (!paragraph) return false;
                    paragraph.Select();
                    return true;
                },
                isClose,
                isCalc,
                (result) => resolve(!!result),
            );
        });
    }

    /**
     * @returns {Promise<boolean>}
     */
    #selectFieldReference() {
        return new Promise(function (resolve) {
            const isCalc = true;
            const isClose = false;
            Asc.plugin.callCommand(
                () => {
                    const doc = Api.GetDocument();
                    const note = doc.GetCurrentFootEndnote();
                    if (!note) return;
                    const reference = note.SelectNoteReference();
                    if (!reference) return;
                },
                isClose,
                isCalc,
                () => resolve(true),
            );
        });
    }

    #removeSuperscript() {
        return new Promise(function (resolve) {
            const isCalc = false;
            const isClose = false;
            Asc.plugin.callCommand(
                () => {
                    const doc = Api.GetDocument();
                    const selRange = doc.GetRangeBySelect();
                    if (!selRange) return;
                    selRange.SetVertAlign("baseline");
                },
                isClose,
                isCalc,
                resolve,
            );
        });
    }

    /**
     * @param {AddinFieldData} field 
     * @param {string} html - HTML string with formatting
     * @returns {Promise<string>}
     */
    async #pasteBibliographyWithHtml(field, html) {
        html = CslHtmlParser.purifyHtml(html, { keepDoiLinks: true });
        await this.#addAddinField(field);
        await new Promise((resolve) => {
            const isCalc = true;
            const isClose = false;
            Asc.plugin.callCommand(
                () => {
                    const doc = Api.GetDocument();
                    doc.MoveCursorLeft(1, true);
                },
                isClose,
                isCalc,
                resolve,
            );
        });

        // Only apply bibliography style if this is a bibliography field (starts with bibPrefix)
        if (!Asc.scope.bibStyle) {
            throw "Bibliography style is not defined";
        }
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, "text/html");
        const paragraphs = doc.querySelectorAll(".csl-entry");
        const numbers = new Array(paragraphs.length);
        const hash = Date.now().toString(36);
        paragraphs.forEach((p, index) => {
            const margin = p.querySelector(".csl-left-margin");
            const right = p.querySelector(".csl-right-inline");
            right?.replaceWith(...right.childNodes);
            if (margin) {
                numbers[index] = margin.textContent.trim() + hash;
                const em = document.createElement("em");
                while (margin.firstChild) {
                    em.appendChild(margin.firstChild);
                }
                const span = document.createElement("span");
                span.textContent = hash;
                em.appendChild(span);
                margin.replaceWith(em);
            }
            const paragraph = document.createElement('p');
            while (p.firstChild) {
                paragraph.appendChild(p.firstChild);
            }
            p.replaceWith(paragraph);
        });
        
        html = doc.body.innerHTML;
        await this.#pasteHtml(html);

        let addedField = await this.getCurrentField();
        if (!addedField) {
            console.warn('Failed to get current field after paste');
            // I don't know why the field is unavailable, but this happens with a large number of quotes.
            for (let i = 0; i < 5; i++) {
                await new Promise(r => {
                    setTimeout(() => {r(true)}, 100);
                });
                addedField = await this.getCurrentField();
                if (addedField) {
                    break;
                }
            }
            
            if (!addedField) {
                throw new Error('Failed to get current field after paste');
            }
            
        }
        
        await this.selectField(addedField.FieldId);
        await new Promise((resolve) => {
            const isCalc = false;
            const isClose = false;
            Asc.scope.numbers = numbers;
            Asc.scope.hash = hash;
            Asc.plugin.callCommand(
                () => {
                    const doc = Api.GetDocument();
                    const range = doc.GetRangeBySelect();
                    if (!range) return;
                    /** @type {BibliographyStyles} */
                    const style = Asc.scope.bibStyle;
                    const paragraphs = range.GetAllParagraphs();
                    paragraphs.forEach((paragraph, index) => {
                        const text = paragraph.GetText().trim();
                        if (text === '') {
                            return;
                        }
                        // The document's hyperlink style, as in Word: PasteHtml
                        // gives a link the colour of the editor's theme.
                        for (let i = 0; i < paragraph.GetElementsCount(); i++) {
                            const element = paragraph.GetElement(i);
                            if (element && element.GetClassType() === "hyperlink") {
                                /** @type {ApiHyperlink} */ (element).SetDefaultStyle();
                            }
                        }
                        if (typeof style.linespacing === "number") {
                            paragraph.SetSpacingLine(240 * style.linespacing, "exact");
                        }
                        if (typeof style.entryspacing === "number") {
                            paragraph.SetSpacingAfter(240 * style.entryspacing);
                        }
                        if (style['second-field-align']) { 
                            const numberText = String(Asc.scope.numbers[index]);
                            
                            for (let i = 0; i < paragraph.GetElementsCount(); i++) {
                                 let margin = paragraph.GetElement(i);
                                 if (!margin || !("GetText" in margin) || !("AddText" in margin)) continue;
                                 if (margin.GetText() === numberText) {
                                    margin.AddText("\t");
                                    margin.SetItalic(false);
                                    break;
                                 }
                            }
                            let margin = paragraph.Search(Asc.scope.hash, true)[0];
                            if (!margin) return;
                            margin.Delete();

                            paragraph.SetIndLeft(style.maxoffset * 120);
                            paragraph.SetIndFirstLine(-(style.maxoffset * 120));
                        } else if (style.hangingindent) {
                            paragraph.SetIndLeft(720);
                            paragraph.SetIndFirstLine(-720);
                        }
                    });
                },
                isClose,
                isCalc,
                resolve,
            );
        });
        Asc.scope.bibStyle = null;
        return addedField.FieldId;
    }

    async loadStyleFromDocument() {
        return new Promise((resolve) => {
            Asc.plugin.callCommand(
                () => {
                    const doc = Api.GetDocument();
                    const props = doc.GetCustomProperties();
                    if (!props) return "";
                    let xml = "";
                    let i = 1;
                    const MAX_ZOTERO_PREF_CHUNKS = 1000;
                    while (i <= MAX_ZOTERO_PREF_CHUNKS) {
                        const val = props.Get("ZOTERO_PREF_" + i);
                        if (val === null || val === undefined) break;
                        xml += String(val);
                        i++;
                    }
                    return xml;
                },
                false,
                true,
                (result) => resolve(result || ""),
            );
        });
    }

    /**
     * Which style, in which version, the document stores: what
     * loadEmbeddedStyle() gives, without the CSL, which can be large.
     * @returns {Promise<{styleId: string, updated: string} | null>}
     */
    loadEmbeddedStyleVersion() {
        return new Promise((resolve) => {
            Asc.scope.embeddedStyleNamespace = this.#EMBEDDED_STYLE_NAMESPACE;
            Asc.plugin.callCommand(
                function () {
                    const doc = Api.GetDocument();
                    const customParts = doc ? doc.GetCustomXmlParts() : null;
                    if (!customParts) return null;
                    const parts = customParts
                        .GetByNamespace(Asc.scope.embeddedStyleNamespace);
                    if (!parts.length) return null;
                    const root = new DOMParser().parseFromString(
                        parts[0].GetXml(),
                        "application/xml"
                    ).documentElement;
                    if (!root || root.namespaceURI !== Asc.scope.embeddedStyleNamespace) {
                        return null;
                    }
                    return {
                        styleId: root.getAttribute("style-id") || "",
                        updated: root.getAttribute("updated") || "",
                    };
                },
                false,
                false,
                (result) => resolve(result || null)
            );
        });
    }

    /**
     * The citation style stored in the document by saveEmbeddedStyle().
     * @returns {Promise<StyleCopy|null>}
     */
    async loadEmbeddedStyle() {
        const xml = await new Promise((resolve) => {
            Asc.scope.embeddedStyleNamespace = this.#EMBEDDED_STYLE_NAMESPACE;
            Asc.plugin.callCommand(
                function () {
                    const doc = Api.GetDocument();
                    if (!doc) {
                        return "";
                    }
                    const customParts = doc.GetCustomXmlParts();
                    if (!customParts) {
                        return "";
                    }
                    const parts = customParts
                        .GetByNamespace(Asc.scope.embeddedStyleNamespace);
                    return parts.length ? parts[0].GetXml() : "";
                },
                false,
                false,
                resolve
            );
        });
        if (!xml) {
            return null;
        }
        const root = new DOMParser().parseFromString(
            xml,
            "application/xml"
        ).documentElement;
        if (!root || root.namespaceURI !== this.#EMBEDDED_STYLE_NAMESPACE) {
            return null;
        }
        return {
            styleId: root.getAttribute("style-id") || "",
            updated: root.getAttribute("updated") || "",
            content: root.textContent || "",
        };
    }

    /**
     * Stores the citation style in the document, replacing the one there -
     * unless the document already holds this style in the same or a newer
     * version, which a co-author may have stored meanwhile.
     * @param {StyleCopy} style
     * @returns {Promise<void>}
     */
    async saveEmbeddedStyle(style) {
        /**
         * @param {string} text
         * @returns {string}
         */
        const escapeXml = (text) => String(text)
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;");

        const xml =
            '<?xml version="1.0" encoding="UTF-8"?>' +
            '<embeddedStyle xmlns="' + this.#EMBEDDED_STYLE_NAMESPACE + '"' +
            ' style-id="' + escapeXml(style.styleId) + '"' +
            ' updated="' + escapeXml(style.updated) + '">' +
            escapeXml(style.content) +
            "</embeddedStyle>";
        return new Promise((resolve) => {
            Asc.scope.embeddedStyleNamespace = this.#EMBEDDED_STYLE_NAMESPACE;
            Asc.scope.embeddedStyle = {
                styleId: style.styleId,
                updated: style.updated,
                xml: xml,
            };
            Asc.plugin.callCommand(
                function () {
                    const style = Asc.scope.embeddedStyle;
                    const doc = Api.GetDocument();
                    if (!doc) {
                        return;
                    }
                    const customParts = doc.GetCustomXmlParts();
                    if (!customParts) {
                        return;
                    }
                    const stored = customParts.GetByNamespace(
                        Asc.scope.embeddedStyleNamespace
                    );
                    for (let i = 0; i < stored.length; i++) {
                        // The attributes come before the CSL text.
                        const head = stored[i].GetXml().slice(0, 1000);
                        const id = /style-id="([^"]*)"/.exec(head);
                        const updated = /updated="([^"]*)"/.exec(head);
                        if (!id || id[1] !== style.styleId || !updated) {
                            continue;
                        }
                        const storedTime = Date.parse(updated[1]);
                        const newTime = Date.parse(style.updated);
                        if (isNaN(newTime) || storedTime >= newTime) {
                            return;
                        }
                    }
                    for (let i = 0; i < stored.length; i++) {
                        stored[i].Delete();
                    }
                    customParts.Add(style.xml);
                },
                false,
                false,
                function () {
                    resolve();
                }
            );
        });
    }

    /**
     * Drops the citation style stored by saveEmbeddedStyle().
     * @returns {Promise<void>}
     */
    async removeEmbeddedStyle() {
        return new Promise((resolve) => {
            Asc.scope.embeddedStyleNamespace = this.#EMBEDDED_STYLE_NAMESPACE;
            Asc.plugin.callCommand(
                function () {
                    const doc = Api.GetDocument();
                    if (!doc) {
                        return;
                    }
                    const customParts = doc.GetCustomXmlParts();
                    if (!customParts) {
                        return;
                    }
                    const stored = customParts
                        .GetByNamespace(Asc.scope.embeddedStyleNamespace);
                    for (let i = 0; i < stored.length; i++) {
                        stored[i].Delete();
                    }
                },
                false,
                false,
                function () {
                    resolve();
                }
            );
        });
    }

    /**
     * @param {Array<string>} chunks
     * @returns 
     */
    async saveStyleToDocument(chunks) {
        return new Promise(function (resolve) {
            Asc.scope.prefChunks = chunks;
            Asc.plugin.callCommand(
                function () {
                    var doc = Api.GetDocument();
                    var props = doc.GetCustomProperties();
                    var chunks = Asc.scope.prefChunks;
                    var slotsToClear = Math.max(chunks.length, 10);
                    for (var i = 0; i < slotsToClear; i++) {
                        props.Add("ZOTERO_PREF_" + (i + 1), i < chunks.length ? chunks[i] : "");
                    }
                },
                false,
                false,
                resolve
            );
        });
    }
}

export { CitationDocService };
