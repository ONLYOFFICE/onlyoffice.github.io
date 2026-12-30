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

import { DocumentPreferences } from "@shared/document/document-preferences";
import { EmbeddedStyle } from "@shared/document/embedded-style";
import { LongDocumentProperty } from "@shared/document/long-document-property";
import { readDocumentPrefs, updateDocumentPrefs } from "../csl/document-prefs";

/**
 * @typedef {import("@shared/csl/styles").CslStylesManager} CslStylesManager
 * @typedef {import("@shared/csl/locales").LocalesManager} LocalesManager
 * @typedef {import("@shared/document/document-preferences").DocumentPreferencesValues} DocumentPreferencesValues
 */

/**
 * Zotero's document preferences, kept in the document as Zotero in Word keeps
 * them (ZOTERO_PREF): each takes up the style of a document the other made.
 */
class ZoteroDocumentPreferences extends DocumentPreferences {
    /**
     * @param {LocalesManager} localesManager
     * @param {LongDocumentProperty} [property]
     * @param {EmbeddedStyle} [embeddedStyle]
     */
    constructor(localesManager, property, embeddedStyle) {
        super(
            localesManager,
            property || new LongDocumentProperty("ZOTERO_PREF_"),
            embeddedStyle || new EmbeddedStyle("urn:onlyoffice:zotero:style"),
        );
    }

    /** @param {string} saved */
    readValues(saved) {
        return readDocumentPrefs(saved);
    }

    /**
     * What Zotero in Word keeps there of its own stays as it is.
     * @param {string} saved
     * @param {DocumentPreferencesValues} values
     * @param {CslStylesManager} styleManager
     */
    updateValues(saved, values, styleManager) {
        let noteType = 0;
        if (values.notesStyle) {
            noteType = values.notesStyle === "endnotes" ? 2 : 1;
        }
        return updateDocumentPrefs(saved, {
            styleId: values.styleId,
            locale: values.locale,
            hasBibliography: styleManager.isLastUsedStyleContainBibliography(),
            noteType: noteType,
        });
    }
}

export { ZoteroDocumentPreferences };
