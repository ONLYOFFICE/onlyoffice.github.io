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
 * @typedef {import('../router').Router} Router
 */

import {
    Button,
    SelectBox,
    Radio,
    Checkbox,
    Message,
    Loader,
} from "../components";
import { translate } from "../services/translate-service";
import { CslStylesManager } from "../csl/styles";
import { CslStylesParser } from "../csl/styles/style-parser";
import { CslHtmlParser } from "../services/csl-html-parser";
import { LocalesManager } from "../csl/locales";
import { AbbreviationsManager } from "../csl/abbreviations";
import { CitationItemData } from "../csl/citation/citation-item-data";

const PREVIEW_ITEMS = [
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
 * @typedef {Object} Settings
 * @property {string} [language]
 * @property {string} style
 * @property {NoteStyle} notesStyle
 * @property {StyleFormat} styleFormat
 * @property {boolean} includeUrlForPaperArticles
 * @property {boolean} abbreviateJournalTitles
 * @property {boolean} linkCitations - whether the citations are links to
 *  their entries in the bibliography
 */

/**
 * Whether the citations and the bibliography are to be formatted anew for
 * the new settings.
 * @param {Settings} newSettings
 * @param {Settings} oldSettings
 * @returns {boolean}
 */
function isReformattingNeeded(newSettings, oldSettings) {
    return (
        newSettings.language !== oldSettings.language ||
        newSettings.style !== oldSettings.style ||
        newSettings.notesStyle !== oldSettings.notesStyle ||
        newSettings.styleFormat !== oldSettings.styleFormat ||
        newSettings.includeUrlForPaperArticles !== oldSettings.includeUrlForPaperArticles ||
        newSettings.abbreviateJournalTitles !== oldSettings.abbreviateJournalTitles
    );
}

/**
 * Settings a plugin adds to the page, saved and cancelled with the others.
 * @typedef {Object} SettingsSection
 * @property {() => void} show - shows the values saved
 * @property {() => boolean} isChanged - whether a value shown is not
 *  the one saved
 * @property {() => void} save - saves the values shown
 * @property {(callback: () => void) => void} subscribe - tells of a value
 *  changed on the page
 */

/**
 * The settings of the citations: the style and its options, the language,
 * the notes, with a preview of the style.
 * @param {Router} router
 * @param {string} displayNoneClass
 * @param {{styleKey: string, styleCopyKey: string, linkCitationsKey: string, sections?: Array<SettingsSection>}} options -
 *  where the style chosen, its offline copy and the choice to link the
 *  citations are kept, and the settings the plugin adds
 */
function SettingsPage(router, displayNoneClass, options) {
    this._router = router;
    this._displayNoneClass = displayNoneClass;
    /** @type {Array<SettingsSection>} */
    this._sections = options.sections || [];
    this._linkCitationsKey = options.linkCitationsKey;

    this._saveBtn = new Button("saveSettingsBtn", {
        variant: "primary",
    });
    this._cancelBtn = new Button("cancelBtn", {
        variant: "secondary",
    });

    this._styleSelect = new SelectBox("styleSelectList", {
        placeholder: "Enter style name",
        sortable: true
    });
    this._styleSelectListOther = new SelectBox("styleSelectedListOther", {
        placeholder: "Enter style name",
        searchable: true,
    });

    this._notesStyleWrapper = document.getElementById("notesStyle");
    if (!this._notesStyleWrapper) {
        throw new Error("notesStyleWrapper not found");
    }

    this._footNotes = new Radio("footNotes", {
        label: "Footnotes",
    });
    this._endNotes = new Radio("endNotes", {
        label: "Endnotes",
    });

    this._includeUrlWrapper = document.getElementById("includeUrlWrapper");
    if (!this._includeUrlWrapper) {
        throw new Error("includeUrlWrapper not found");
    }

    this._includeUrlCheckbox = new Checkbox("includeUrlForPaperArticles", {
        label: "Include URLs of paper articles",
    });

    this._abbreviateJournalTitlesWrapper = document.getElementById(
        "abbreviateJournalTitlesWrapper"
    );
    if (!this._abbreviateJournalTitlesWrapper) {
        throw new Error("abbreviateJournalTitlesWrapper not found");
    }

    this._abbreviateJournalTitlesCheckbox = new Checkbox(
        "abbreviateJournalTitles",
        {
            label: "Use MEDLINE journal abbreviations",
        }
    );

    this._linkCitationsCheckbox = new Checkbox("linkCitations", {
        label: "Link citations to the bibliography",
    });

    this._cslFileInput = document.getElementById("cslFileInput");
    if (!this._cslFileInput) {
        throw new Error("cslFileInput not found");
    }

    this._languageSelect = new SelectBox("styleLangList", {
        placeholder: "Select language",
    });

    this._previewWrapper = document.getElementById("previewWrapper");
    if (!this._previewWrapper) {
        throw new Error("previewWrapper not found");
    }

    this._cslStylesManager = new CslStylesManager(options.styleKey, options.styleCopyKey);
    this._localesManager = new LocalesManager();
    this._abbreviationsManager = new AbbreviationsManager();

    /** @type {HTMLElement[]} */
    this._selectLists = [];
    /**
     * @param {Settings} newSettings
     * @param {Settings} oldSettings 
     * @returns {void}
     */
    this._onChangeState = function (newSettings, oldSettings) {};
    this._styleMessage = new Message("styleMessage", { type: "error" });
    this._langMessage = new Message("langMessage", { type: "error" });
    /** @type {Array<[string, string]>} */
    this._LANGUAGES = [
        ["af-ZA", "Afrikaans"],
        ["ar", "Arabic"],
        ["hy-AM", "Armenian"],
        ["bal-PK", "Balochi"],
        ["eu", "Basque"],
        ["brh-PK", "Brahui"],
        ["bg-BG", "Bulgarian"],
        ["ca-AD", "Catalan"],
        ["zh-CN", "Chinese (PRC)"],
        ["zh-TW", "Chinese (Taiwan)"],
        ["hr-HR", "Croatian"],
        ["cs-CZ", "Czech"],
        ["da-DK", "Danish"],
        ["nl-NL", "Dutch"],
        ["en-GB", "English (UK)"],
        ["en-US", "English (US)"],
        ["et-EE", "Estonian"],
        ["fi-FI", "Finnish"],
        ["fr-CA", "French (Canada)"],
        ["fr-FR", "French (France)"],
        ["gl-ES", "Galician"],
        ["de-AT", "German (Austria)"],
        ["de-DE", "German (Germany)"],
        ["de-CH", "German (Switzerland)"],
        ["el-GR", "Greek"],
        ["he-IL", "Hebrew"],
        ["hi-IN", "Hindi"],
        ["hu-HU", "Hungarian"],
        ["is-IS", "Icelandic"],
        ["id-ID", "Indonesian"],
        ["it-IT", "Italian"],
        ["ja-JP", "Japanese"],
        ["km-KH", "Khmer"],
        ["ko-KR", "Korean"],
        ["la", "Latin"],
        ["lv-LV", "Latvian"],
        ["lij-IT", "Ligurian"],
        ["lt-LT", "Lithuanian"],
        ["ms-MY", "Malay"],
        ["mn-MN", "Mongolian"],
        ["nb-NO", "Norwegian (Bokmål)"],
        ["nn-NO", "Norwegian (Nynorsk)"],
        ["fa-IR", "Persian"],
        ["pl-PL", "Polish"],
        ["pt-BR", "Portuguese (Brazil)"],
        ["pt-PT", "Portuguese (Portugal)"],
        ["pa-PK", "Punjabi (Pakistan)"],
        ["ro-RO", "Romanian"],
        ["ru-RU", "Russian"],
        ["sr-Cyrl-RS", "Serbian (Cyrillic)"],
        ["sr-Latn-RS", "Serbian (Latin)"],
        ["sk-SK", "Slovak"],
        ["sl-SI", "Slovenian"],
        ["es-CL", "Spanish (Chile)"],
        ["es-MX", "Spanish (Mexico)"],
        ["es-ES", "Spanish (Spain)"],
        ["sv-SE", "Swedish"],
        ["tl-PH", "Tagalog"],
        ["th-TH", "Thai"],
        ["tr-TR", "Turkish"],
        ["uk-UA", "Ukrainian"],
        ["vi-VN", "Vietnamese"],
        ["cy-GB", "Welsh"],
    ];

    this._bNumFormat = false;

    /** @type {string|null} */
    this._currentStyleContent = null;
    /**
     * The language the options that depend on the style were worked out
     * for, so that they are worked out again for another one.
     * @type {string|null}
     */
    this._optionsLanguage = null;
    /** Whether the list of styles is still on its way. */
    this._isLoadingStyles = false;

    /** @type {Settings} */
    this._stateSettings = {
        style: "",
        notesStyle: "footnotes",
        styleFormat: "numeric",
        includeUrlForPaperArticles: false,
        abbreviateJournalTitles: false,
        linkCitations: false,
    };
}

/**
 * @returns {LocalesManager}
 */
SettingsPage.prototype.getLocalesManager = function () {
    return this._localesManager;
};

/**
 * @returns {CslStylesManager}
 */
SettingsPage.prototype.getStyleManager = function () {
    return this._cslStylesManager;
};

/**
 * @returns {AbbreviationsManager}
 */
SettingsPage.prototype.getAbbreviationsManager = function () {
    return this._abbreviationsManager;
};

/**
 * @returns {string|null}
 */
SettingsPage.prototype.getLocale = function () {
    return this._localesManager.getLocale();
};

/**
 * @returns {string|null}
 */
SettingsPage.prototype.getLastUsedStyleId = function () {
    return this._cslStylesManager.getLastUsedStyleId();
};

/**
 * Whether the citations are to be links to their entries in the
 * bibliography. Off until the user turns it on.
 * @returns {boolean}
 */
SettingsPage.prototype.shouldLinkCitations = function () {
    return localStorage.getItem(this._linkCitationsKey) === "true";
};

/**
 * @returns
 */
SettingsPage.prototype.init = function () {
    const self = this;
    var lastStyle = this._cslStylesManager.getLastUsedStyleId() || "ieee";
    const savedLang = this._localesManager.getLastUsedLanguage();
    this._addEventListeners();
    // A document made elsewhere may bring a language the list does not
    // name. It is offered by its code, or nothing would be selected.
    const languages = this._LANGUAGES.slice();
    if (!languages.some((language) => language[0] === savedLang)) {
        languages.push([savedLang, savedLang]);
    }
    this._languageSelect.addItems(languages, savedLang);

    const previewPromise = Promise.all([
        this._localesManager.loadLocale(savedLang),
        this._abbreviationsManager.load(),
    ]).then(function () {
        return self._onStyleChange(lastStyle);
    });

    // Only the settings page lists the styles, and the list may come from
    // the Zotero site, so the plugin does not wait for it.
    this._loadStyles();

    return previewPromise;
};

/**
 * Takes up the style and the language saved by something else than this
 * page, such as the preferences of an imported document: loads them and
 * shows them as chosen.
 * @returns {Promise<void>}
 */
SettingsPage.prototype.loadSavedSettings = function () {
    const self = this;
    const styleId = this._cslStylesManager.getLastUsedStyleIdOrDefault();
    const language = this._localesManager.getLastUsedLanguage();
    // Named as in the list if it is there, by its code otherwise.
    this._languageSelect.addItem(language, language, true);

    return this._localesManager
        .loadLocale(language)
        .then(function () {
            return self._onStyleChange(styleId);
        })
        .then(function () {
            const content = self._currentStyleContent;
            const title = content
                ? CslStylesParser.getStyleInfo(styleId, content).title
                : "";
            self._styleSelect.addItem(styleId, title || styleId, true);
            self._styleSelectListOther.selectItems(styleId, true);
        });
};

/**
 * @param {function(Settings, Settings): void} callbackFn
 */
SettingsPage.prototype.onChangeState = function (callbackFn) {
    this._onChangeState = callbackFn;
};

/**
 * @param {boolean} isAvailable
 */
SettingsPage.prototype.setDesktopApiAvailable = function (isAvailable) {
    this._localesManager.setDesktopApiAvailable(isAvailable);
    this._cslStylesManager.setDesktopApiAvailable(isAvailable);
};

/**
 * @param {boolean} isAvailable
 */
SettingsPage.prototype.setRestApiAvailable = function (isAvailable) {
    this._localesManager.setRestApiAvailable(isAvailable);
    this._cslStylesManager.setRestApiAvailable(isAvailable);
};

SettingsPage.prototype._addEventListeners = function () {
    const self = this;

    this._saveBtn.subscribe(function (event) {
        if (event.type !== "button:click") {
            return;
        }
        const selectedLang = self._languageSelect.getSelectedValue();
        if (selectedLang === null) {
            console.error("No language selected");
            return;
        }

        /** @type {Settings} */
        const oldState = {...self._stateSettings};

        const promises = [];
        if (self._stateSettings.language !== selectedLang) {
            self._localesManager.saveLastUsedLanguage(selectedLang);
            promises.push(
                self._localesManager
                    .loadLocale(selectedLang)
                    .catch(function (err) {
                        console.error(err);
                        self._langMessage.show(
                            translate("Failed to load language")
                        );
                        throw err;
                    })
            );
        }

        /** @type {NoteStyle} */
        let noteValue = "footnotes";
        if (self._endNotes.getState().checked) {
            noteValue = "endnotes";
        }
        if (self._stateSettings.notesStyle !== noteValue) {
            self._cslStylesManager.saveLastUsedNotesStyle(noteValue);
            if (self._cslStylesManager.getLastUsedFormat() === "note") {
                promises.push(Promise.resolve());
            }
        }

        const selectedStyleId = self._styleSelect.getSelectedValue();
        if (
            self._stateSettings.style !== selectedStyleId &&
            selectedStyleId !== null
        ) {
            promises.push(self._saveStyle(selectedStyleId));
        }

        const includeUrlChecked = self._includeUrlCheckbox.getState().checked;
        if (
            self._stateSettings.includeUrlForPaperArticles !==
            includeUrlChecked
        ) {
            self._cslStylesManager.saveIncludeUrlForPaperArticles(
                includeUrlChecked
            );
            promises.push(Promise.resolve());
        }

        const abbreviateJournalTitlesChecked =
            self._abbreviateJournalTitlesCheckbox.getState().checked;
        if (
            self._stateSettings.abbreviateJournalTitles !==
            abbreviateJournalTitlesChecked
        ) {
            self._cslStylesManager.saveAbbreviateJournalTitles(
                abbreviateJournalTitlesChecked
            );
            promises.push(Promise.resolve());
        }

        const linkCitationsChecked =
            self._linkCitationsCheckbox.getState().checked;
        if (self._stateSettings.linkCitations !== linkCitationsChecked) {
            localStorage.setItem(
                self._linkCitationsKey,
                String(linkCitationsChecked)
            );
            promises.push(Promise.resolve());
        }

        self._sections.forEach(function (/** @type {SettingsSection} */ section) {
            if (section.isChanged()) {
                section.save();
                promises.push(Promise.resolve());
            }
        });

        if (promises.length) {
            self._showLoader();
            Promise.all(promises)
                .then(function () {
                    self._hide();
                    self._hideLoader();

                    const newState = {
                        language: selectedLang,
                        style: selectedStyleId || "ieee",
                        notesStyle: noteValue,
                        styleFormat: self._cslStylesManager.getLastUsedFormat(),
                        includeUrlForPaperArticles: includeUrlChecked,
                        abbreviateJournalTitles: abbreviateJournalTitlesChecked,
                        linkCitations: linkCitationsChecked,
                    };

                    self._onChangeState(newState, oldState);
                })
                .catch(function (err) {
                    console.error(err);
                    self._hideLoader();
                });
        } else {
            self._hide();
        }
    });
    this._cancelBtn.subscribe(function (event) {
        if (event.type !== "button:click") {
            return;
        }

        const selectedLang = self._languageSelect.getSelectedValue();
        const selectedStyleId = self._styleSelect.getSelectedValue();

        if (
            selectedLang !== null &&
            self._localesManager.getLastUsedLanguage() !== selectedLang
        ) {
            self._languageSelect.selectItems(
                self._localesManager.getLastUsedLanguage(),
                true
            );
        }
        if (
            self._stateSettings.style !== selectedStyleId &&
            selectedStyleId !== null
        ) {
            self._styleSelect.selectItems(self._stateSettings.style, true);
            self._styleSelectListOther.selectItems(
                self._stateSettings.style,
                true
            );
            self._onStyleChange(self._stateSettings.style, true).then(
                function () {
                    self._hide();
                }
            );
        } else {
            self._hide();
        }
    });

    this._cslFileInput.onchange = function (e) {
        if (!(e.target instanceof HTMLInputElement)) return;
        /** @type {HTMLInputElement} */
        const target = e.target;
        if (!target.files) return;
        var file = target.files[0];
        if (!file) {
            console.error("No file selected");
            return;
        }
        //showLoader(true);

        self._cslStylesManager
            .addCustomStyle(file)
            .then(function (styleValue) {
                self._addStylesToList([styleValue]);
            })
            .catch(function (error) {
                console.error(error);
                self._styleMessage.show(translate("Invalid CSL style file"));
            })
            .finally(function () {
                self._hideLoader();
            });
    };

    this._styleSelect.subscribe(function (event) {
        if (event.type === "selectbox:change") {
            self._styleSelectListOther.selectItems(
                event.detail.current.toString(),
                true
            );
            self._somethingWasChanged();
            self._onStyleChange(event.detail.current.toString(), true);
            return;
        } else if (event.type !== "selectbox:custom") {
            return;
        }
        const actionId = event.detail.current;
        if (actionId === "more_styles") {
            self._styleSelectListOther.openDropdown();
        }
    });
    self._styleSelectListOther.subscribe(function (event) {
        if (event.type !== "selectbox:change") {
            return;
        }
        if (!event.detail.items) return;
        const item = event.detail.items[0];
        self._styleSelect.addItem(item.value, item.text, true);
        self._somethingWasChanged();
        self._onStyleChange(item.value, true);
    });
    this._languageSelect.subscribe(function (event) {
        if (event.type !== "selectbox:change") {
            return;
        }
        self._somethingWasChanged();
        const language = self._languageSelect.getSelectedValue();
        if (!language) {
            return;
        }
        self._showLoader();
        self._localesManager
            .loadLocale(language)
            .then(function () {
                // Another language may have been chosen meanwhile.
                if (
                    self._currentStyleContent &&
                    self._getPreviewLanguage() === language
                ) {
                    self._showPreview(self._currentStyleContent, language);
                    self._updateStyleOptions(language);
                }
            })
            .catch(function (err) {
                console.error(err);
                self._langMessage.show(translate("Failed to load language"));
            })
            .finally(function () {
                self._hideLoader();
            });
    });
    this._footNotes.subscribe(function (event) {
        self._somethingWasChanged();
    });
    this._endNotes.subscribe(function (event) {
        self._somethingWasChanged();
    });
    this._linkCitationsCheckbox.subscribe(function (event) {
        self._somethingWasChanged();
    });
    this._sections.forEach(function (/** @type {SettingsSection} */ section) {
        section.subscribe(function () {
            self._somethingWasChanged();
        });
    });
    this._includeUrlCheckbox.subscribe(function (event) {
        self._somethingWasChanged();
        if (self._currentStyleContent) {
            self._showPreview(
                self._currentStyleContent,
                self._getPreviewLanguage()
            );
        }
    });
    this._abbreviateJournalTitlesCheckbox.subscribe(function (event) {
        self._somethingWasChanged();
        if (self._currentStyleContent) {
            self._showPreview(
                self._currentStyleContent,
                self._getPreviewLanguage()
            );
        }
    });
};

SettingsPage.prototype._hideAllMessages = function () {
    this._langMessage.close();
    this._styleMessage.close();
};

SettingsPage.prototype._hide = function () {
    this._router.openMain();
};

SettingsPage.prototype.show = function () {
    this._stateSettings = {
        language: this._localesManager.getLastUsedLanguage(),
        style: this._cslStylesManager.getLastUsedStyleIdOrDefault(),
        notesStyle: this._cslStylesManager.getLastUsedNotesStyle(),
        styleFormat: this._cslStylesManager.getLastUsedFormat(),
        includeUrlForPaperArticles:
            this._cslStylesManager.getIncludeUrlForPaperArticles(),
        abbreviateJournalTitles:
            this._cslStylesManager.getAbbreviateJournalTitles(),
        linkCitations: this.shouldLinkCitations(),
    };
    this._saveBtn.disable();
    this._router.openSettings();
    if (this._stateSettings.notesStyle === this._endNotes.getState().value) {
        this._endNotes.check(true);
    } else {
        this._footNotes.check(true);
    }
    if (this._stateSettings.includeUrlForPaperArticles) {
        this._includeUrlCheckbox.check(true);
    } else {
        this._includeUrlCheckbox.uncheck(true);
    }
    if (this._stateSettings.abbreviateJournalTitles) {
        this._abbreviateJournalTitlesCheckbox.check(true);
    } else {
        this._abbreviateJournalTitlesCheckbox.uncheck(true);
    }
    if (this._stateSettings.linkCitations) {
        this._linkCitationsCheckbox.check(true);
    } else {
        this._linkCitationsCheckbox.uncheck(true);
    }
    this._sections.forEach(function (/** @type {SettingsSection} */ section) {
        section.show();
    });
    if (this._currentStyleContent) {
        const language =
            this._stateSettings.language ||
            this._localesManager.getLastUsedLanguage();
        // Worked out for a language chosen meanwhile and then cancelled,
        // or for the one saved before.
        if (this._optionsLanguage !== language) {
            this._updateStyleOptions(language);
        }
        this._showPreview(this._currentStyleContent, language);
    }
};

/** @returns {Promise<void>} */
SettingsPage.prototype._loadStyles = function () {
    const self = this;
    // Nothing to choose from until the list is there.
    this._isLoadingStyles = true;
    this._styleSelect.disable();
    return this._cslStylesManager
        .getStylesInfo()
        .then(
            /** @param {Array<StyleInfo>} stylesInfo*/ function (stylesInfo) {
                self._addStylesToList(stylesInfo);
                self._styleSelect.addCustomItem(
                    "more_styles",
                    translate("More Styles...")
                );
                self._styleSelect.addCustomItem(
                    "cslFileInput",
                    translate("Add custom style...")
                );
            }
        )
        .catch(function (err) {
            console.error(err);
        })
        .finally(function () {
            self._isLoadingStyles = false;
            self._styleSelect.enable();
        });
};

/**
 * @param {Array<StyleInfo>} stylesInfo
 */
SettingsPage.prototype._addStylesToList = function (stylesInfo) {
    const self = this;
    var lastStyle = this._cslStylesManager.getLastUsedStyleIdOrDefault();

    /** @type {[string, string][]} */
    const allStyles = stylesInfo.map(function (style) {
        return [style.name, style.title];
    });
    const mainStyles = allStyles.filter(function (style) {
        if (style[0] == lastStyle) return true;
        if (self._cslStylesManager.isStyleDefault(style[0])) return true;
        return false;
    });

    this._styleSelect.addItems(mainStyles, lastStyle);
    this._styleSelectListOther.addItems(allStyles, lastStyle);
};

SettingsPage.prototype._somethingWasChanged = function () {
    this._saveBtn.enable();
};

/**
 * @param {string|null} styleContent
 * @param {string} language
 */
SettingsPage.prototype._showPreview = function (styleContent, language) {
    if (!styleContent) {
        this._previewWrapper.classList.add(this._displayNoneClass);
        this._previewWrapper.textContent = "";
        return;
    }

    try {
        const skipUrlForPaperArticles =
            !this._includeUrlCheckbox.getState().checked;

        const previewItems = Object.fromEntries(
            PREVIEW_ITEMS.map(function (item) {
                return [item.id, item];
            })
        );
        const localesManager = this._localesManager;
        /** @type {Object<string, any>} */
        const sys = {
            retrieveLocale: function (/** @type {string} */ id) {
                return (
                    localesManager.getLocale(id) ||
                    localesManager.getLocale(language) ||
                    localesManager.getLocale()
                );
            },
            retrieveItem: function (/** @type {string} */ id) {
                const raw = previewItems[id];
                if (!raw) return null;
                const itemData = new CitationItemData(id);
                itemData.fillFromObject(raw);
                return itemData.toJSON(skipUrlForPaperArticles);
            },
        };
        if (
            this._abbreviationsManager.isLoaded() &&
            this._abbreviateJournalTitlesCheckbox.getState().checked
        ) {
            sys.getAbbreviation = this._abbreviationsManager.createCiteprocHook();
        }
        // @ts-ignore citeproc does not expose an Engine constructor declaration.
        const formatter = new CSL.Engine(sys, styleContent, language, true);
        formatter.updateItems(PREVIEW_ITEMS.map((item) => item.id));
        const bibliography = formatter.makeBibliography();
        const bibMeta = bibliography && bibliography[0];
        const entries = bibliography && bibliography[1];

        if (!entries || !entries.length) {
            this._previewWrapper.classList.add(this._displayNoneClass);
            this._previewWrapper.textContent = "";
            return;
        }

        const title = document.createElement("div");
        title.className = "preview-title";
        title.textContent = translate("Bibliography preview");
        const content = document.createElement("div");
        content.className = "preview-content";
        content.innerHTML = CslHtmlParser.purifyHtml(entries.join(""));
        this._applyBibliographyStyles(content, bibMeta);
        this._previewWrapper.textContent = "";
        this._previewWrapper.appendChild(title);
        this._previewWrapper.appendChild(content);
        this._previewWrapper.classList.remove(this._displayNoneClass);
    } catch (error) {
        console.error("Failed to render bibliography preview:", error);
        this._previewWrapper.classList.add(this._displayNoneClass);
        this._previewWrapper.textContent = "";
    }
};

/**
 * citeproc only returns bibliography formatting (hanging indent,
 * left-margin/right-inline layout, entry/line spacing) as metadata in
 * `makeBibliography()[0]` — the returned HTML entries carry classes
 * (csl-entry, csl-left-margin, csl-right-inline) but no styling. Apply
 * that metadata as inline styles so the preview actually reflects it.
 * @param {HTMLElement} container
 * @param {{entryspacing?: number, linespacing?: number, hangingindent?: boolean, "second-field-align"?: boolean, maxoffset?: number}} [meta]
 */
SettingsPage.prototype._applyBibliographyStyles = function (container, meta) {
    if (!meta) return;

    const entries = container.querySelectorAll(".csl-entry");
    for (let i = 0; i < entries.length; i++) {
        const entry = /** @type {HTMLDivElement} */ (entries[i]);
        entry.style.clear = "both";
        if (meta.entryspacing) {
            entry.style.marginBottom = meta.entryspacing + "em";
        }
        if (meta.linespacing) {
            entry.style.lineHeight = String(meta.linespacing);
        }
        if (meta.hangingindent && !meta["second-field-align"]) {
            entry.style.marginLeft = "2em";
            entry.style.textIndent = "-2em";
        }
    }

    if (meta["second-field-align"]) {
        const marginWidthEm = (meta.maxoffset || 0) + 0.5;
        const elemsLeftMargin = container.querySelectorAll(".csl-left-margin");
        for (let i = 0; i < elemsLeftMargin.length; i++) {
            const el = /** @type {HTMLDivElement} */ (elemsLeftMargin[i]);
            el.style.float = "left";
            el.style.minWidth = marginWidthEm + "em";
        }
        
        const elemsRightInline = container.querySelectorAll(".csl-right-inline");
        for (let i = 0; i < elemsRightInline.length; i++) {
            const el = /** @type {HTMLDivElement} */ (elemsRightInline[i]);
            el.style.display = "block";
            el.style.marginLeft = marginWidthEm + "em";
        }
    }
};

/**
 * Empirically checks whether "Include URLs of paper articles" changes the
 * rendered bibliography for this style: renders the synthetic paginated
 * preview article through the real CSL engine with the setting on and off
 * and diffs the output. A static XML heuristic can't do this reliably,
 * since CSL condition trees can gate URL/accessed on anything (DOI, ISBN,
 * container-title, ...) - running the actual engine is the only way to get
 * an exact answer.
 * @param {string} styleContent
 * @param {string} language
 * @returns {boolean}
 */
SettingsPage.prototype._styleRespondsToIncludeUrlToggle = function (
    styleContent,
    language
) {
    const localesManager = this._localesManager;
    const previewItems = Object.fromEntries(
        PREVIEW_ITEMS.map(function (item) {
            return [item.id, item];
        })
    );

    /**
     * @param {boolean} skipUrlForPaperArticles
     * @returns {string}
     */
    function render(skipUrlForPaperArticles) {
        // @ts-ignore citeproc does not expose an Engine constructor declaration.
        const formatter = new CSL.Engine(
            {
                retrieveLocale: function (/** @type {string} */ id) {
                    return (
                        localesManager.getLocale(id) ||
                        localesManager.getLocale(language) ||
                        localesManager.getLocale()
                    );
                },
                retrieveItem: function (/** @type {string} */ id) {
                    const raw = previewItems[id];
                    if (!raw) return null;
                    const itemData = new CitationItemData(id);
                    itemData.fillFromObject(raw);
                    return itemData.toJSON(skipUrlForPaperArticles);
                },
            },
            styleContent,
            language,
            true
        );
        formatter.updateItems(PREVIEW_ITEMS.map((item) => item.id));
        const bibliography = formatter.makeBibliography();
        const entries = bibliography && bibliography[1];
        return entries ? entries.join("") : "";
    }

    try {
        const withUrl = render(false);
        const withoutUrl = render(true);
        return withoutUrl !== withUrl;
    } catch (error) {
        console.error("Failed to probe include-URL toggle:", error);
        return true;
    }
};

/**
 * Empirically checks whether "Use MEDLINE journal abbreviations" changes
 * the rendered bibliography for this style: renders the synthetic preview
 * article through the real CSL engine with and without the MEDLINE
 * abbreviation hook and diffs the output. Whether a style requests the
 * short form of `container-title` can depend on item type or other
 * conditions (e.g. Chicago only abbreviates periodicals in some contexts),
 * so a static XML check can't answer this reliably - same reasoning as
 * _styleRespondsToIncludeUrlToggle.
 * @param {string} styleContent
 * @param {string} language
 * @returns {boolean}
 */
SettingsPage.prototype._styleRespondsToAbbreviateJournalTitles = function (
    styleContent,
    language
) {
    if (!this._abbreviationsManager.isLoaded()) {
        // Fail open: don't hide a potentially-relevant option just because
        // the MEDLINE table hasn't finished loading yet.
        return true;
    }

    const abbreviationsManager = this._abbreviationsManager;
    const localesManager = this._localesManager;
    const skipUrlForPaperArticles = !this._includeUrlCheckbox.getState().checked;
    const previewItems = Object.fromEntries(
        PREVIEW_ITEMS.map(function (item) {
            return [item.id, item];
        })
    );

    /**
     * @param {boolean} withAbbreviations
     * @returns {string}
     */
    function render(withAbbreviations) {
        /** @type {Object<string, any>} */
        const sys = {
            retrieveLocale: function (/** @type {string} */ id) {
                return (
                    localesManager.getLocale(id) ||
                    localesManager.getLocale(language) ||
                    localesManager.getLocale()
                );
            },
            retrieveItem: function (/** @type {string} */ id) {
                const raw = previewItems[id];
                if (!raw) return null;
                const itemData = new CitationItemData(id);
                itemData.fillFromObject(raw);
                return itemData.toJSON(skipUrlForPaperArticles);
            },
        };
        if (withAbbreviations) {
            sys.getAbbreviation = abbreviationsManager.createCiteprocHook();
        }
        // @ts-ignore citeproc does not expose an Engine constructor declaration.
        const formatter = new CSL.Engine(sys, styleContent, language, true);
        formatter.updateItems(PREVIEW_ITEMS.map((item) => item.id));
        const bibliography = formatter.makeBibliography();
        const entries = bibliography && bibliography[1];
        return entries ? entries.join("") : "";
    }

    try {
        const withoutAbbreviations = render(false);
        const withAbbreviations = render(true);
        return withoutAbbreviations !== withAbbreviations;
    } catch (error) {
        console.error(
            "Failed to probe abbreviate-journal-titles toggle:",
            error
        );
        return true;
    }
};

/**
 * @param {String} styleName - The name of the selected style.
 * @param {Boolean} [isClick] - Whether the style was selected manually or not.
 * @returns {Promise<void>}
 */
SettingsPage.prototype._onStyleChange = function (styleName, isClick) {
    const self = this;
    isClick && self._showLoader();

    return self._cslStylesManager
        .getStyle(styleName, !isClick)
        .then(function (styleInfo) {
            let styleFormat = styleInfo.styleFormat;
            self._bNumFormat = styleFormat == "numeric";
            if ("note" === styleFormat) {
                self._notesStyleWrapper.classList.remove(
                    self._displayNoneClass
                );
            } else {
                self._notesStyleWrapper.classList.add(self._displayNoneClass);
            }

            self._currentStyleContent = styleInfo.content;

            self._showPreview(styleInfo.content, self._getPreviewLanguage());
            self._updateStyleOptions(self._getPreviewLanguage());

            isClick && self._hideLoader();
        })
        .catch(function (err) {
            console.error(err);
            if (typeof err === "string") {
                self._styleMessage.show(translate(err));
            }
            isClick && self._hideLoader();
            throw err;
        });
};

/**
 * Shows the options that change the bibliography of the current style in
 * the given language and hides the others.
 * @param {string} language
 */
SettingsPage.prototype._updateStyleOptions = function (language) {
    const content = this._currentStyleContent;
    this._optionsLanguage = language;

    const canUseIncludeUrl = Boolean(
        content && this._styleRespondsToIncludeUrlToggle(content, language)
    );
    if (canUseIncludeUrl) {
        this._includeUrlWrapper.classList.remove(this._displayNoneClass);
    } else {
        this._includeUrlWrapper.classList.add(this._displayNoneClass);
    }

    const canAbbreviateJournalTitles = Boolean(
        content &&
            this._styleRespondsToAbbreviateJournalTitles(content, language)
    );
    if (canAbbreviateJournalTitles) {
        this._abbreviateJournalTitlesWrapper.classList.remove(
            this._displayNoneClass
        );
    } else {
        this._abbreviateJournalTitlesWrapper.classList.add(
            this._displayNoneClass
        );
    }
};

/**
 * The preview shows the language chosen on the page, saved or not.
 * @returns {string}
 */
SettingsPage.prototype._getPreviewLanguage = function () {
    return (
        this._languageSelect.getSelectedValue() ||
        this._localesManager.getLastUsedLanguage()
    );
};

/**
 * Makes the chosen style the one in use. Choosing it has already shown its
 * preview and options, so they are not worked out again for a page that is
 * being closed.
 * @param {string} styleName
 * @returns {Promise<void>}
 */
SettingsPage.prototype._saveStyle = function (styleName) {
    const self = this;
    return this._cslStylesManager.getStyle(styleName, true).then(
        function () {},
        function (err) {
            console.error(err);
            if (typeof err === "string") {
                self._styleMessage.show(translate(err));
            }
            throw err;
        }
    );
};

SettingsPage.prototype._showLoader = function () {
    this._cancelBtn.disable();
    this._saveBtn.disable();
    this._styleSelect.disable();
    this._languageSelect.disable();
    Loader.setText(translate("Loading..."));
    Loader.show();
};
SettingsPage.prototype._hideLoader = function () {
    this._cancelBtn.enable();
    this._saveBtn.enable();
    // The list of styles enables it itself once it is there.
    if (!this._isLoadingStyles) {
        this._styleSelect.enable();
    }
    this._languageSelect.enable();
    Loader.hide();
};

export { SettingsPage, isReformattingNeeded };
