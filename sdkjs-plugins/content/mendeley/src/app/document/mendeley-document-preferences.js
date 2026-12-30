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

/**
 * @typedef {import("@shared/csl/locales").LocalesManager} LocalesManager
 * @typedef {import("@shared/document/document-preferences").DocumentPreferencesValues} DocumentPreferencesValues
 */

/** The preferences of a document, kept in it as JSON of this plugin's own. */
class MendeleyDocumentPreferences extends DocumentPreferences {
    /**
     * @param {LocalesManager} localesManager
     * @param {LongDocumentProperty} [property]
     * @param {EmbeddedStyle} [embeddedStyle]
     */
    constructor(localesManager, property, embeddedStyle) {
        super(
            localesManager,
            property || new LongDocumentProperty("ONLYOFFICE_MENDELEY_PREF_"),
            embeddedStyle || new EmbeddedStyle("urn:onlyoffice:mendeley:style"),
        );
    }

    /** @param {string} saved */
    readValues(saved) {
        try {
            const { styleId, locale, notesStyle } = JSON.parse(saved);
            return {
                styleId: String(styleId || ""),
                locale: String(locale || ""),
                notesStyle: notesStyle === "footnotes" || notesStyle === "endnotes" ? notesStyle : null,
            };
        } catch (e) {
            console.error("Failed to parse the document preferences:", e);
            return null;
        }
    }

    /**
     * @param {string} saved
     * @param {DocumentPreferencesValues} values
     */
    updateValues(saved, values) {
        const updated = JSON.stringify(values);
        return updated === saved ? null : updated;
    }
}

export { MendeleyDocumentPreferences };
