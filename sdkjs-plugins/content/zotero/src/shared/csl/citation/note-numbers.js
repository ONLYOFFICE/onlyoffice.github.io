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
 * The note numbers of citations, citeproc's noteIndex: the number of the
 * footnote or endnote a citation is in, 0 for one in the text.
 */

/**
 * Which of the fields may be in a note, by their text. It tells only the one
 * way: a field whose text no note has is in the text of the document, while
 * the same text in a note may be the user's own words.
 * @param {Array<string>} fieldTexts
 * @param {Array<string>} noteTexts - the text of every note
 * @returns {Array<boolean>}
 */
function mayBeInNotes(fieldTexts, noteTexts) {
    /** @param {string} text */
    const withoutSpaces = (text) => text.replace(/\s+/g, "");
    const notes = noteTexts.map(withoutSpaces);
    return fieldTexts.map((fieldText) => {
        const text = withoutSpaces(fieldText);
        return notes.some((note) => note.indexOf(text) !== -1);
    });
}

/**
 * The note numbers citations will have once those in the text are put into
 * notes of their own, as a notes style has them: each takes the note after
 * the last one before it, and the notes after it move up.
 * @param {Array<number>} noteNumbers - in document order, 0 for a citation
 *  in the text
 * @returns {Array<number>}
 */
function numberAsInNotes(noteNumbers) {
    let added = 0;
    let lastNote = 0;
    return noteNumbers.map(function (note) {
        if (note === 0) {
            added++;
            return lastNote + added;
        }
        lastNote = note;
        return note + added;
    });
}

export { mayBeInNotes, numberAsInNotes };
