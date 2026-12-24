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

import { CitationItemData } from "../csl/citation/citation-item-data";

/**
 * @typedef {import("../csl/locales").LocalesManager} LocalesManager
 * @typedef {import("../csl/abbreviations").AbbreviationsManager} AbbreviationsManager
 */

/**
 * @typedef {Object} SampleOptions
 * @property {boolean} includeUrls - of articles on paper too
 * @property {boolean} abbreviateJournalTitles - as MEDLINE does; not done
 *  until its table is loaded
 */

const SAMPLE_ITEMS = [
    {
        id: "preview-book",
        type: "book",
        title: "The Art of Scientific Writing",
        author: [{ family: "Miller", given: "Alex" }],
        issued: { "date-parts": [[2022]] },
        publisher: "North Star Press",
        "publisher-place": "New York",
        edition: "2",
        volume: "1",
        URL: "https://example.com/scientific-writing",
        accessed: { "date-parts": [[2024, 3, 15]] },
    },
    {
        id: "preview-article",
        type: "article-journal",
        title: "Designing Better Research Workflows",
        author: [{ family: "Giannis", given: "Dimitris" }],
        issued: { "date-parts": [[2021, 6, 10]] },
        "container-title": "Journal of Computational Biology",
        volume: "14",
        issue: "3",
        page: "45-58",
        DOI: "10.1234/jdr.2021.14.3.45",
        URL: "https://example.com/research-workflows",
        accessed: { "date-parts": [[2024, 3, 15]] },
    },
];

/**
 * The bibliography of a few made-up sources, to see how a style looks and
 * which options change it. Building the citeproc engine of a large style
 * takes up to a second and formatting with it a few milliseconds, so the
 * engine is kept while the style and the language are the same.
 */
class SampleBibliography {
    /** @type {LocalesManager} */
    #localesManager;
    /** @type {(...args: Array<any>) => string} */
    #abbreviationHook;
    /** @type {AbbreviationsManager} */
    #abbreviationsManager;
    /** @type {any} CSL.Engine */
    #engine = null;
    #styleContent = "";
    #language = "";
    #includeUrls = false;

    /**
     * @param {LocalesManager} localesManager - with the locales loaded
     * @param {AbbreviationsManager} abbreviationsManager
     */
    constructor(localesManager, abbreviationsManager) {
        this.#localesManager = localesManager;
        this.#abbreviationsManager = abbreviationsManager;
        this.#abbreviationHook = abbreviationsManager.createCiteprocHook();
    }

    /**
     * @param {string} styleContent - CSL
     * @param {string} language
     * @param {SampleOptions} options
     * @returns {any} as citeproc's makeBibliography() gives it: false for a
     *  style without a bibliography
     * @throws if citeproc cannot use the style
     */
    format(styleContent, language, options) {
        if (!this.#engine || this.#styleContent !== styleContent || this.#language !== language) {
            // None is left of the style before if this one is broken.
            this.#engine = null;
            this.#engine = this.#buildEngine(styleContent, language);
            this.#styleContent = styleContent;
            this.#language = language;
        }
        this.#includeUrls = options.includeUrls;
        // citeproc looks for the hook each time it formats.
        const sys = this.#engine.sys;
        if (options.abbreviateJournalTitles && this.#abbreviationsManager.isLoaded()) {
            sys.getAbbreviation = this.#abbreviationHook;
        } else {
            delete sys.getAbbreviation;
        }
        // It reads only the items it does not know: it forgets them first.
        this.#engine.updateItems([]);
        this.#engine.updateItems(SAMPLE_ITEMS.map((item) => item.id));
        return this.#engine.makeBibliography();
    }

    /**
     * @param {string} styleContent
     * @param {string} language
     * @returns {any} CSL.Engine
     */
    #buildEngine(styleContent, language) {
        const localesManager = this.#localesManager;
        const sys = {
            retrieveLocale: (/** @type {string} */ id) =>
                localesManager.getLocale(id) ||
                localesManager.getLocale(language) ||
                localesManager.getLocale(),
            retrieveItem: (/** @type {string} */ id) => {
                const sample = SAMPLE_ITEMS.find((item) => item.id === id);
                if (!sample) return null;
                const itemData = new CitationItemData(id);
                itemData.fillFromObject(sample);
                return itemData.toJSON(!this.#includeUrls);
            },
        };
        // @ts-ignore citeproc does not expose an Engine constructor declaration.
        return new CSL.Engine(sys, styleContent, language, true);
    }
}

export { SampleBibliography };
