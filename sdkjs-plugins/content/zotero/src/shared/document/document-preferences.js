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
 * @typedef {import("../csl/styles").CslStylesManager} CslStylesManager
 * @typedef {import("../csl/locales").LocalesManager} LocalesManager
 * @typedef {import("./citation-document").NoteStyle} NoteStyle
 * @typedef {import("./embedded-style").EmbeddedStyle} EmbeddedStyle
 * @typedef {import("./long-document-property").LongDocumentProperty} LongDocumentProperty
 */

/**
 * @typedef {Object} DocumentPreferencesValues
 * @property {string} styleId - as in the style repository, "" for none
 * @property {string} locale - "" for none
 * @property {NoteStyle | null} notesStyle - null for citations in the text
 */

/**
 * The style, the language and the kind of notes of a document, kept in it
 * together with the style itself. How they are written is up to the plugin.
 */
class DocumentPreferences {
    /** @type {LocalesManager} */
    #localesManager;
    /** @type {LongDocumentProperty} */
    #property;
    /** @type {EmbeddedStyle} */
    #embeddedStyle;
    /**
     * The preferences as they were when this plugin last read or wrote them,
     * "" for none: what haveChanged() compares the document's with.
     * @type {string}
     */
    #known = "";
    #areInUse = false;

    /**
     * @param {LocalesManager} localesManager
     * @param {LongDocumentProperty} property - where the document keeps them
     * @param {EmbeddedStyle} embeddedStyle
     */
    constructor(localesManager, property, embeddedStyle) {
        this.#localesManager = localesManager;
        this.#property = property;
        this.#embeddedStyle = embeddedStyle;
    }

    /**
     * Whether the document has preferences and the plugin follows them: the
     * citations are then where the settings say.
     * @returns {boolean}
     */
    get areInUse() {
        return this.#areInUse;
    }

    /**
     * @param {string} saved - never ""
     * @returns {DocumentPreferencesValues | null} null if they cannot be read
     */
    readValues(saved) {
        throw new Error("readValues is not implemented");
    }

    /**
     * @param {string} saved - "" if the document has none
     * @param {DocumentPreferencesValues} values
     * @param {CslStylesManager} styleManager
     * @returns {string | null} what to write, null if the document has it
     *  already
     */
    updateValues(saved, values, styleManager) {
        throw new Error("updateValues is not implemented");
    }

    /**
     * Takes up the document's preferences, unconditionally: this document's
     * own saved style wins over whatever was last used elsewhere, since
     * save() keeps them in sync with the citation changes made here.
     * @param {CslStylesManager} styleManager
     * @returns {Promise<{unavailableStyle: boolean}>} whether the document's
     *  style could not be had and the user's stays
     */
    async load(styleManager) {
        await this.#loadEmbeddedStyle(styleManager);

        const saved = await this.#property.read();
        this.#known = saved;
        if (!saved) {
            this.#areInUse = false;
            return { unavailableStyle: false };
        }
        return this.apply(saved, styleManager);
    }

    /**
     * Whether the document's preferences are no longer those this plugin
     * last read or wrote: Undo and Redo put back the document's preferences
     * together with its citations, while the plugin keeps its own.
     * @returns {Promise<boolean>}
     */
    async haveChanged() {
        return (await this.#property.read()) !== this.#known;
    }

    /**
     * Saves the given preferences as the ones to use. A style that cannot be
     * had - one the repository does not know, or one out of reach offline -
     * is not taken: the style in use stays.
     * @param {string} saved - as the document keeps them
     * @param {CslStylesManager} styleManager
     * @returns {Promise<{unavailableStyle: boolean}>} whether the style could
     *  not be had and differs from the one in use
     */
    async apply(saved, styleManager) {
        this.#areInUse = false;
        const values = this.readValues(saved);
        if (!values) return { unavailableStyle: false };

        let unavailableStyle = false;
        if (values.styleId) {
            const isAvailable = await styleManager.getStyle(values.styleId).then(
                (/** @type {{content: string | null}} */ style) => !!style.content,
                () => false,
            );
            unavailableStyle = !isAvailable && values.styleId !== styleManager.getLastUsedStyleId();
        }
        if (values.locale) {
            this.#localesManager.saveLastUsedLanguage(values.locale);
        }
        if (values.notesStyle) {
            styleManager.saveLastUsedNotesStyle(values.notesStyle);
        }
        this.#areInUse = !unavailableStyle;
        return { unavailableStyle: unavailableStyle };
    }

    /**
     * Writes the settings in use into the document, and keeps the style
     * itself in it.
     * @param {CslStylesManager} styleManager
     * @param {string} locale
     * @returns {Promise<void>}
     */
    async save(styleManager, locale) {
        const styleId = styleManager.getLastUsedStyleId();
        if (!styleId) return;

        const isNoteStyle = styleManager.getLastUsedFormat() === "note";
        const saved = await this.#property.read();
        const updated = this.updateValues(
            saved,
            {
                styleId: styleId,
                locale: locale,
                notesStyle: isNoteStyle ? styleManager.getLastUsedNotesStyle() : null,
            },
            styleManager,
        );
        if (updated !== null) {
            await this.#property.write(updated);
        }
        this.#known = updated !== null ? updated : saved;
        this.#areInUse = true;
        await this.#saveEmbeddedStyle(styleManager);
    }

    /**
     * The style the document carries, for formatting where the style
     * repository is out of reach.
     * @param {CslStylesManager} styleManager
     * @returns {Promise<void>}
     */
    #loadEmbeddedStyle(styleManager) {
        return this.#embeddedStyle
            .load()
            .then((style) => {
                styleManager.setDocumentStyle(style);
            })
            .catch((e) => console.error("Failed to read the document style:", e));
    }

    /**
     * Keeps the CSL of the style in use inside the document, so the document
     * can be formatted where the style repository is out of reach. A style
     * the repository updated replaces the stored one on the next save, once
     * the citations have been formatted with it.
     * @param {CslStylesManager} styleManager
     * @returns {Promise<void>}
     */
    async #saveEmbeddedStyle(styleManager) {
        const style = styleManager.getStyleToEmbed();
        const key = embeddedStyleKey(style);
        try {
            const stored = await this.#embeddedStyle.loadVersion();
            if (key === embeddedStyleKey(stored)) {
                return;
            }
            if (style) {
                await this.#embeddedStyle.save(style);
            } else {
                await this.#embeddedStyle.remove();
            }
        } catch (e) {
            console.error("Failed to store the style in the document:", e);
        }
    }
}

/**
 * @param {{styleId: string, updated: string} | null} style
 * @returns {string}
 */
function embeddedStyleKey(style) {
    return style ? style.styleId + "\n" + style.updated : "";
}

export { DocumentPreferences };
