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

/**
 * The citation style a document carries, for formatting it where the style
 * cannot be had otherwise.
 */
class EmbeddedStyle {
    /**
     * Namespace of the custom XML part that carries the style. The CSL sits
     * in it as text, so it comes back exactly as stored.
     * @type {string}
     */
    #namespace;

    /** @param {string} namespace */
    constructor(namespace) {
        this.#namespace = namespace;
    }

    /**
     * Which style, in which version, the document stores: what
     * load() gives, without the CSL, which can be large.
     * @returns {Promise<{styleId: string, updated: string} | null>}
     */
    loadVersion() {
        return new Promise((resolve) => {
            Asc.scope.embeddedStyleNamespace = this.#namespace;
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
     * The citation style stored in the document by save().
     * @returns {Promise<StyleCopy|null>}
     */
    async load() {
        const xml = await new Promise((resolve) => {
            Asc.scope.embeddedStyleNamespace = this.#namespace;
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
        if (!root || root.namespaceURI !== this.#namespace) {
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
    async save(style) {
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
            '<embeddedStyle xmlns="' + this.#namespace + '"' +
            ' style-id="' + escapeXml(style.styleId) + '"' +
            ' updated="' + escapeXml(style.updated) + '">' +
            escapeXml(style.content) +
            "</embeddedStyle>";
        return new Promise((resolve) => {
            Asc.scope.embeddedStyleNamespace = this.#namespace;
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
     * Drops the citation style stored by save().
     * @returns {Promise<void>}
     */
    async remove() {
        return new Promise((resolve) => {
            Asc.scope.embeddedStyleNamespace = this.#namespace;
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
}

export { EmbeddedStyle };
