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

/// <reference path="../../../../zotero/src/shared/types-global.js" />

import { CitationDocument } from "@shared/document/citation-document";
import { CitationLinks } from "@shared/document/citation-links";
import { CslHtmlParser } from "@shared/services/csl-html-parser";
import { CitationDocService } from "../services/citation-doc-service";

/** @typedef {import("@shared/document/citation-document").DocCitation} DocCitation */
/** @typedef {import("@shared/document/citation-document").DocBibliography} DocBibliography */
/** @typedef {import("@shared/document/citation-document").CitationChange} CitationChange */
/** @typedef {import("@shared/document/citation-document").BibliographyChange} BibliographyChange */
/** @typedef {import("@shared/document/citation-document").NoteStyle} NoteStyle */
/** @typedef {import("@shared/document/citation-links").CitationSources} CitationSources */
/** @typedef {import("@shared/document/citation-links").BibliographyEntry} BibliographyEntry */
/** @typedef {import("@shared/csl/citation").CSLCitation} CSLCitation */
/** @typedef {import("./mendeley-document-preferences").MendeleyDocumentPreferences} MendeleyDocumentPreferences */

// The tags of Mendeley Cite for Word.
const CITATION_PREFIX = "MENDELEY_CITATION";
const BIBLIOGRAPHY_PREFIX = "MENDELEY_BIBLIOGRAPHY";
const TAG_VERSION = "_v3_";

/**
 * The citations of a document kept in content controls, as Mendeley Cite for
 * Word keeps them: the tag holds the citation's JSON in base64, the control's
 * text is the citation.
 */
class ContentControlCitationDocument extends CitationDocument {
    /** @type {CitationDocService} */
    #controls;
    /** @type {MendeleyDocumentPreferences} */
    #preferences;
    /**
     * The controls read, for writing back what was read.
     * @type {WeakMap<DocCitation | DocBibliography, ContentControlProperties>}
     */
    #source = new WeakMap();
    /** @type {CitationLinks} */
    #links;
    /**
     * The paragraphs of the notes by their controls, read when first needed
     * while the citations are linked.
     * @type {Object<string, string> | null}
     */
    #noteParagraphIds = null;

    /**
     * @param {MendeleyDocumentPreferences} preferences - of the document
     * @param {CitationDocService} [controls] - the editor's controls
     */
    constructor(preferences, controls) {
        super();
        this.#preferences = preferences;
        this.#controls =
            controls || new CitationDocService(CITATION_PREFIX, BIBLIOGRAPHY_PREFIX);
        this.#links = new CitationLinks("Mendeley", (id) => this.#selectText(id));
    }

    /** The tags tell no notes; the citations are numbered by their order. */
    get numbersCitationsByOrder() {
        return true;
    }

    /**
     * The service the controls are read and written with, for what only
     * Mendeley does: upgrading the fields of its old versions.
     * @returns {CitationDocService}
     */
    get controls() {
        return this.#controls;
    }

    /** @param {NoteStyle | null} [notesStyle] */
    async readCitations(notesStyle) {
        const all = await this.#controls.getAddinMendeleyControls();
        const bibControl = all.find(isBibliographyControl);
        const citationControls = all.filter(isCitationControl);
        const citations = citationControls.map((control) =>
            this.#toCitation(control),
        );
        for (const kind of this.#notesToRead(notesStyle)) {
            // The text of a citation in a note is the note's. A control
            // without an id keeps its place in the list, matching nothing.
            const noteTexts = await this.#controls.getFootnotesControls(
                citationControls.map((control) => control.InternalId || ""),
                kind,
            );
            noteTexts.forEach((text, index) => {
                if (!text) return;
                citations[index].text = text;
                citations[index].notesStyle = kind;
            });
        }
        return {
            citations: citations,
            bibliography: bibControl ? this.#toBibliography(bibControl) : null,
        };
    }

    /**
     * Settings that are not the document's do not tell where its citations
     * are: in the text, or in which notes.
     * @param {NoteStyle | null} [notesStyle]
     * @returns {Array<NoteStyle>}
     */
    #notesToRead(notesStyle) {
        if (notesStyle === undefined) return [];
        if (!this.#preferences.areInUse) return ["footnotes", "endnotes"];
        return notesStyle ? [notesStyle] : [];
    }

    async getCurrent() {
        const control = await this.#controls.getCurrentContentControlPr();
        if (!control || !control.Tag) {
            return null;
        }
        if (isBibliographyControl(control)) {
            return this.#toBibliography(control);
        }
        if (isCitationControl(control)) {
            return this.#toCitation(control);
        }
        return null;
    }

    /**
     * @param {string} html
     * @param {Object} data
     * @param {NoteStyle | null} notesStyle
     */
    async insertCitation(html, data, notesStyle) {
        // citeproc does not escape the quotes of a style, which may have come with the document.
        const safeHtml = CslHtmlParser.purifyHtml(html);
        const id = await this.#controls.addCitation(safeHtml, encodeTag(data), notesStyle);
        // In a note of the user's as well: the rest is to be updated in notes.
        return { id: id || null, inNote: !!notesStyle };
    }

    /**
     * @param {string} html
     * @param {Object | null} data - unused: the bibliography stores nothing
     */
    async insertBibliography(html, data) {
        return (await this.#controls.addBibliography(html)) || "";
    }

    /**
     * @param {Array<CitationChange>} changes
     * @param {BibliographyChange | null} [bibliography]
     */
    updateCitations(changes, bibliography) {
        const controls = changes.map((change) => this.#toControl(change));
        if (bibliography) {
            controls.push(
                Object.assign({}, this.#raw(bibliography.bibliography), {
                    PlaceHolderText: bibliography.html,
                }),
            );
        }
        return this.#controls.updateContentControls(controls);
    }

    /** @param {Array<CitationChange>} changes */
    convertNotesToText(changes) {
        return this.#controls.convertNotesToText(
            changes.map((change) => this.#toControl(change)),
        );
    }

    /**
     * @param {Array<CitationChange>} changes
     * @param {NoteStyle} notesStyle
     */
    convertTextToNotes(changes, notesStyle) {
        return this.#controls.convertTextToNotes(
            changes.map((change) => this.#toControl(change)),
            notesStyle,
        );
    }

    /**
     * @param {Array<CitationChange>} changes
     * @param {NoteStyle} notesStyle
     */
    convertNotesStyle(changes, notesStyle) {
        return this.#controls.convertNotesStyle(
            changes.map((change) => this.#toControl(change)),
            notesStyle,
        );
    }

    /**
     * @param {Array<CitationSources>} citations
     * @param {DocBibliography | null} bibliography
     * @param {Array<BibliographyEntry>} entries
     */
    linkCitations(citations, bibliography, entries) {
        this.#noteParagraphIds = null;
        return this.#links.update(citations, bibliography ? bibliography.id : null, entries);
    }

    unlinkCitations() {
        return this.#links.remove();
    }

    hasCitationLinks() {
        return this.#links.exist();
    }

    /**
     * @param {string} id
     * @param {boolean} [isBefore] - unused: the cursor goes after the control
     */
    moveCursorOutside(id, isBefore) {
        return this.#controls.moveCursorOutsideControl(id);
    }

    async saveAsText() {
        // The editor tells nothing of how it went.
        await this.#controls.saveAsText();
        return true;
    }

    /**
     * Mendeley Cite keeps the text as the citeproc text of manualOverride;
     * plainCitation, which the plugin writes as well, is read first and must
     * not keep the text of an earlier style.
     * @param {CSLCitation} cslCitation
     * @param {string} text
     * @param {string | null} previousText
     */
    recordText(cslCitation, text, previousText) {
        cslCitation.setManualOverride(text);
        cslCitation.setPlainCitation(text);
    }

    /**
     * Mendeley Cite keeps both texts, the edited one marked as overriding.
     * @param {CSLCitation} cslCitation
     * @param {string} formattedText
     * @param {string} editedText
     */
    recordManualEdit(cslCitation, formattedText, editedText) {
        cslCitation.setManualOverride(formattedText, editedText);
    }

    /**
     * The override is dropped with the text recorded anew.
     * @param {CSLCitation} cslCitation
     * @param {string} text
     */
    discardManualEdit(cslCitation, text) {
        cslCitation.clearDoNotUpdate();
        this.recordText(cslCitation, text, null);
    }

    /**
     * Selects the text of a citation or the bibliography: a citation in a
     * note has it in the note, its control holds only the reference.
     * @param {string} id
     * @returns {Promise<boolean>}
     */
    async #selectText(id) {
        if (!this.#noteParagraphIds) {
            this.#noteParagraphIds = await this.#controls.getNoteParagraphIds();
        }
        const paragraphId = this.#noteParagraphIds[id];
        return paragraphId
            ? this.#controls.selectParagraph(paragraphId)
            : this.#controls.selectControl(id);
    }

    /**
     * @param {ContentControlProperties} control
     * @returns {DocCitation}
     */
    #toCitation(control) {
        /** @type {DocCitation} */
        const citation = {
            kind: "citation",
            id: control.InternalId || "",
            data: decodeTag(control.Tag),
            text: control.PlaceHolderText || "",
            noteIndex: null,
            legacy: false,
        };
        this.#source.set(citation, control);
        return citation;
    }

    /**
     * @param {ContentControlProperties} control
     * @returns {DocBibliography}
     */
    #toBibliography(control) {
        /** @type {DocBibliography} */
        const bibliography = {
            kind: "bibliography",
            id: control.InternalId || "",
            data: null,
            text: control.PlaceHolderText || "",
        };
        this.#source.set(bibliography, control);
        return bibliography;
    }

    /**
     * The control to write for a change: the one read, with the new tag and
     * the new text, an empty one keeping the text it has.
     * @param {CitationChange} change
     * @returns {ContentControlProperties}
     */
    #toControl(change) {
        return Object.assign({}, this.#raw(change.citation), {
            Tag: encodeTag(change.data),
            PlaceHolderText: change.html === null ? "" : CslHtmlParser.purifyHtml(change.html),
        });
    }

    /**
     * @param {DocCitation | DocBibliography} item
     * @returns {ContentControlProperties}
     */
    #raw(item) {
        const control = this.#source.get(item);
        if (!control) {
            throw new Error("ContentControlCitationDocument: " + item.kind + " " + item.id + " was not read from this document");
        }
        return control;
    }
}

/** @param {ContentControlProperties} control */
function isCitationControl(control) {
    return !!control.Tag && control.Tag.indexOf(CITATION_PREFIX) !== -1;
}

/** @param {ContentControlProperties} control */
function isBibliographyControl(control) {
    return !!control.Tag && control.Tag.indexOf(BIBLIOGRAPHY_PREFIX) !== -1;
}

/**
 * The tag of a citation: its JSON as UTF-8 in base64.
 * @param {Object} data
 * @returns {string}
 */
function encodeTag(data) {
    const json = JSON.stringify(data);
    let binary = "";
    if (typeof TextEncoder !== "undefined") {
        const bytes = new TextEncoder().encode(json);
        for (let i = 0; i < bytes.length; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
    } else {
        binary = encodeURIComponent(json).replace(/%([0-9A-F]{2})/g, function (match, p1) {
            return String.fromCharCode(parseInt(p1, 16));
        });
    }
    return CITATION_PREFIX + TAG_VERSION + btoa(binary);
}

/**
 * The citation in a tag, null when it cannot be read.
 * @param {string} tag
 * @returns {CitationData | null}
 */
function decodeTag(tag) {
    // After the version: MENDELEY_CITATION_v3_<base64>.
    const start = tag.indexOf("_", CITATION_PREFIX.length + 1) + 1;
    if (start <= 0) {
        return null;
    }
    try {
        const binary = atob(tag.slice(start));
        let json;
        if (typeof TextDecoder !== "undefined") {
            const bytes = Uint8Array.from(binary, function (c) {
                return c.charCodeAt(0);
            });
            json = new TextDecoder("utf-8").decode(bytes);
        } else {
            let escaped = "";
            for (let i = 0; i < binary.length; i++) {
                escaped += "%" + ("00" + binary.charCodeAt(i).toString(16)).slice(-2);
            }
            json = decodeURIComponent(escaped);
        }
        return JSON.parse(json);
    } catch (e) {
        return null;
    }
}

export { ContentControlCitationDocument, encodeTag as encodeCitationTag };
