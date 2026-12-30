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

/** The OOXML limit of a custom property value. */
const MAX_LENGTH = 255;

/**
 * A text kept in the document's custom properties, several of them for one
 * longer than a property can be: PREFIX_1, PREFIX_2 and so on.
 */
class LongDocumentProperty {
    #prefix;

    /** @param {string} prefix - of the names, such as "ZOTERO_PREF_" */
    constructor(prefix) {
        this.#prefix = prefix;
    }

    /** @returns {Promise<string>} "" if the document has none */
    read() {
        return new Promise((resolve) => {
            Asc.scope.propertyPrefix = this.#prefix;
            Asc.plugin.callCommand(
                () => {
                    const props = Api.GetDocument().GetCustomProperties();
                    if (!props) return "";
                    let text = "";
                    const MAX_PARTS = 1000;
                    for (let i = 1; i <= MAX_PARTS; i++) {
                        const part = props.Get(Asc.scope.propertyPrefix + i);
                        if (part === null || part === undefined) break;
                        text += String(part);
                    }
                    return text;
                },
                false,
                false,
                (text) => resolve(text || ""),
            );
        });
    }

    /**
     * @param {string} text
     * @returns {Promise<void>}
     */
    write(text) {
        /** @type {Array<string>} */
        const parts = [];
        for (let i = 0; i < text.length; i += MAX_LENGTH) {
            parts.push(text.substring(i, i + MAX_LENGTH));
        }
        return new Promise((resolve) => {
            Asc.scope.propertyPrefix = this.#prefix;
            Asc.scope.propertyParts = parts;
            Asc.plugin.callCommand(
                () => {
                    const props = Api.GetDocument().GetCustomProperties();
                    /** @type {Array<string>} */
                    const parts = Asc.scope.propertyParts;
                    const nameOf = (/** @type {number} */ index) => Asc.scope.propertyPrefix + (index + 1);
                    // A longer text left more parts: the rest is emptied.
                    for (let i = 0; i < parts.length || props.Get(nameOf(i)); i++) {
                        props.Add(nameOf(i), parts[i] || "");
                    }
                },
                false,
                false,
                () => resolve(),
            );
        });
    }
}

export { LongDocumentProperty };
