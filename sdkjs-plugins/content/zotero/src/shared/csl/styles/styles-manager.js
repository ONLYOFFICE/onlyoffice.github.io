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

/// <reference path="./types.js" />

import { CslStylesStorage } from "./storage";
import { CslStylesParser } from "./style-parser";

/**
 * @param {string} lastStyleKey - where the style chosen is kept
 * @param {string} lastStyleCopyKey - where a copy of it is kept for offline
 *  use; each plugin has its own, as they share the storage
 */
function CslStylesManager(lastStyleKey, lastStyleCopyKey) {
    this._isOnlineAvailable = false;
    this._isDesktopAvailable = false;

    this._customStylesStorage = new CslStylesStorage();

    this._STYLES_JSON_URL = "https://www.zotero.org/styles-files/styles.json";
    this._STYLES_JSON_LOCAL = "./resources/csl/styles.json";
    this._STYLES_URL = "https://www.zotero.org/styles/";
    this._STYLES_LOCAL = "./resources/csl/styles/";

    this._lastStyleKey = lastStyleKey;
    this._lastNotesStyleKey = "zoteroNotesStyleId";
    this._lastFormatKey = "zoteroFormatId";
    this._lastUsedStyleContainBibliographyKey = "zoteroContainBibliography";
    this._lastIncludeUrlForPaperArticlesKey = "zoteroIncludeUrlForPaperArticles";
    this._lastAbbreviateJournalTitlesKey = "zoteroAbbreviateJournalTitles";
    this._lastStyleCopyKey = lastStyleCopyKey;

    /**
     * The settings by their keys, as this document has them.
     * @type {Object<string, string|null>}
     */
    this._settings = {};
    this._loadSettings();

    this._defaultStyles = [
        "american-anthropological-association",
        "american-medical-association",
        "american-political-science-association",
        "american-sociological-association",
        "apa",
        "chicago-author-date",
        "chicago-notes-bibliography",
        "harvard-cite-them-right",
        "ieee",
        "modern-language-association",
        "nature",
    ];
    /**
     * The styles shipped with the plugin. `_defaultStyles` also collects the
     * user's own styles as they load, so it cannot tell the two apart.
     */
    this._bundledStyles = this._defaultStyles.slice();

    /** @type {Object.<string, string>} */
    this._cache = {};
    /**
     * The style the open document carries, see setDocumentStyle().
     * @type {StyleCopy|null}
     */
    this._documentStyle = null;
}

/**
 * @param {File} file - The file to be added.
 * @returns {Promise<StyleInfo>} - A promise that resolves when the file is added.
 * @throws {Error} - If the file is not a .csl or .xml file, or if the file size is greater than 1 MB.
 */
CslStylesManager.prototype.addCustomStyle = function (file) {
    var self = this;

    return new Promise(function (resolve, reject) {
        let fileName = file.name.toLowerCase();
        if (fileName.slice(-4) === ".csl" || fileName.slice(-4) === ".xml") {
            fileName = fileName.substring(0, fileName.length - 4).trim();
        } else {
            reject("Please select a .csl or .xml file.");
        }

        if (file.size > 1024 * 1024) {
            reject("Maximum file size is 1 MB.");
        }
        resolve(fileName);
    }).then(function (fileName) {
        return self._readCSLFile(file).then(function (content) {
            if (self._defaultStyles.indexOf(fileName) === -1) {
                self._defaultStyles.push(fileName);
            }

            return self._customStylesStorage.setStyle(fileName, content);
        });
    });
};

/**
 * Takes the settings saved last. The storage is shared with the plugin in
 * the other open documents, so it is read only once: what is chosen there
 * later is not for this document.
 */
CslStylesManager.prototype._loadSettings = function () {
    [
        this._lastStyleKey,
        this._lastNotesStyleKey,
        this._lastFormatKey,
        this._lastUsedStyleContainBibliographyKey,
        this._lastIncludeUrlForPaperArticlesKey,
        this._lastAbbreviateJournalTitlesKey,
    ].forEach((key) => {
        this._settings[key] = localStorage.getItem(key);
    });
};

/**
 * Saves a setting for this document and for those opened later.
 * @param {string} key
 * @param {string} value
 */
CslStylesManager.prototype._saveSetting = function (key, value) {
    this._settings[key] = value;
    localStorage.setItem(key, value);
};

/**
 * @returns {StyleFormat}
 */
CslStylesManager.prototype.getLastUsedFormat = function () {
    let lastUsedFormat = this._settings[this._lastFormatKey];
    switch (lastUsedFormat) {
        case "note":
        case "numeric":
        case "author":
        case "author-date":
        case "label":
            return lastUsedFormat;
    }
    return "numeric";
};

/**
 * @returns {NoteStyle}
 */
CslStylesManager.prototype.getLastUsedNotesStyle = function () {
    let lastUsedNotesStyle = this._settings[this._lastNotesStyleKey];
    if (
        lastUsedNotesStyle === "footnotes" ||
        lastUsedNotesStyle === "endnotes"
    ) {
        return lastUsedNotesStyle;
    }
    return "footnotes";
};

/**
 * @returns {string|null} - style id
 */
CslStylesManager.prototype.getLastUsedStyleId = function () {
    let lastUsedStyle = this._settings[this._lastStyleKey];
    if (lastUsedStyle) {
        return lastUsedStyle;
    }
    return null;
};

/**
 * @returns {string} - style id
 */
CslStylesManager.prototype.getLastUsedStyleIdOrDefault = function () {
    let lastUsedStyle = this._settings[this._lastStyleKey];
    if (lastUsedStyle) {
        return lastUsedStyle;
    }
    return "ieee";
};

/**
 * @param {string} styleName
 * @param {boolean} saveToLocalStorage
 * @param {Array<string>} [seen]
 * @returns {Promise<{content: string|null, styleFormat: StyleFormat}>} - csl file content
 */
CslStylesManager.prototype.getStyle = function (
    styleName,
    saveToLocalStorage = true,
    seen
) {
    const self = this;

    if (!seen) seen = [];
    return Promise.resolve(styleName)
        .then(function (styleName) {
            if (self._cache[styleName]) {
                return self._cache[styleName];
            }
            const customStyleNames = self._customStylesStorage.getStyleNames();
            if (customStyleNames.indexOf(styleName) !== -1) {
                return self._customStylesStorage.getStyle(styleName);
            }
            let url = self._STYLES_LOCAL + styleName + ".csl";
            if (self._isOnlineAvailable) {
                url = self._STYLES_URL + styleName;
            } else if (self._defaultStyles.indexOf(styleName) === -1) {
                const copy = self._getStyleCopy(styleName);
                if (!copy) {
                    throw "The style is not available in the local version of the plugin.";
                }
                return copy.content;
            }
            const fromRepository = url !== self._STYLES_LOCAL + styleName + ".csl";
            /**
             * What stands in for a style the repository did not give: the
             * copy kept with the document or on this computer, else the file
             * shipped with the plugin.
             * @param {*} failure - thrown when there is neither
             * @returns {string | Promise<string>}
             */
            const fallback = function (failure) {
                const copy = fromRepository
                    ? self._getStyleCopy(styleName)
                    : null;
                if (copy) {
                    return copy.content;
                }
                if (fromRepository && self._bundledStyles.indexOf(styleName) !== -1) {
                    return self._fetchBundledStyle(styleName);
                }
                throw failure;
            };
            return fetch(url).then(
                function (resp) {
                    // A style the repository does not have, such as one the
                    // user added on another computer, may still have come
                    // along with the document.
                    if (resp.ok) {
                        return resp.text();
                    }
                    // The error page is no style.
                    return fallback("The style " + styleName + " was not found.");
                },
                fallback
            );
        })
        .then(function (content) {
            if (
                content &&
                !self._isValidCSL(content) &&
                self._isOnlineAvailable
            ) {
                /** @type {StyleInfo} */
                let styleInfo = CslStylesParser.getStyleInfo(
                    styleName,
                    content
                );
                if (styleInfo && styleInfo.dependent > 0 && styleInfo.parent) {
                    const parentId = self._styleIdFromUri(styleInfo.parent);
                    if (parentId && seen.indexOf(parentId) === -1) {
                        return self
                            .getStyle(
                                parentId,
                                false,
                                seen.concat([styleName])
                            )
                            .then(function (parentStyle) {
                                return parentStyle.content;
                            });
                    } 
                }
            }

            return content;
        })
        .then(function (content) {
            const styleFormat =
                (content && CslStylesParser.getCitationFormat(content)) ||
                "numeric";
            const result = {
                content: content,
                styleFormat: styleFormat,
            };
            if (content && saveToLocalStorage) {
                self._saveLastUsedStyle(styleName, content, styleFormat);
            }

            return result;
        });
};

/**
 * A style shipped with the plugin, read from its files.
 * @param {string} styleName
 * @returns {Promise<string>}
 */
CslStylesManager.prototype._fetchBundledStyle = function (styleName) {
    return fetch(this._STYLES_LOCAL + styleName + ".csl").then(function (resp) {
        if (!resp.ok) {
            throw "The style " + styleName + " was not found.";
        }
        return resp.text();
    });
};

/**
 * @returns {Promise<Array<StyleInfo>>}
 */
CslStylesManager.prototype.getStylesInfo = function () {
    const self = this;
    return Promise.all([
        this._getStylesJson(),
        this._customStylesStorage.getStylesInfo(),
    ]).then(function (styles) {
        var lastStyle = self.getLastUsedStyleId() || "ieee";
        /** @type {Array<StyleInfo>} */
        var resultStyles = [];
        var resultStyleNames = self._customStylesStorage.getStyleNames();
        /** @type {Array<StyleInfo>} */
        var loadedStyles = styles[0];
        /** @type {Array<StyleInfo>} */
        var customStyles = styles[1];

        if (self._isDesktopAvailable && !self._isOnlineAvailable) {
            const copiedStyleIds = self._getStyleCopyIds();
            loadedStyles = loadedStyles.filter(function (style) {
                return (
                    self._defaultStyles.indexOf(style.name) >= 0 ||
                    style.name == lastStyle ||
                    copiedStyleIds.indexOf(style.name) >= 0
                );
            });
        }

        customStyles.forEach(function (style) {
            resultStyles.push(style);
            if (self._defaultStyles.indexOf(style.name) === -1) {
                self._defaultStyles.push(style.name);
            }
        });

        loadedStyles.forEach(function (style) {
            if (resultStyleNames.indexOf(style.name) !== -1) {
                // already added
                return;
            }
            resultStyles.push(style);
        });
        resultStyles.sort((a, b) => a.name.localeCompare(b.name));

        return resultStyles;
    });
};

CslStylesManager.prototype._getStylesJson = function () {
    const localUrl = this._STYLES_JSON_LOCAL
    let url = localUrl;
    if (this._isOnlineAvailable) {
        url = this._STYLES_JSON_URL;
    }
    return fetch(url).then(function (resp) {
        return resp.json();
    }).catch(function (error) {
        return fetch(localUrl).then(function (resp) {
            return resp.json();
        })
    });
};

/**
 * @param {string} id
 * @returns {string | null}
 */
CslStylesManager.prototype.cached = function (id) {
    if (Object.hasOwnProperty.call(this._cache, id)) {
        return this._cache[id];
    }
    return null;
};

/**
 * Hands over the style the open document carries, so that the document keeps
 * its formatting where the style repository cannot be reached.
 * @param {StyleCopy|null} style
 */
CslStylesManager.prototype.setDocumentStyle = function (style) {
    this._documentStyle =
        style && style.styleId && this._isValidCSL(style.content)
            ? style
            : null;
};

/**
 * The style in use, in the form a document carries it. Null for a style
 * shipped with the plugin, which every installation already has.
 * @returns {StyleCopy|null}
 */
CslStylesManager.prototype.getStyleToEmbed = function () {
    const styleId = this.getLastUsedStyleId();
    if (!styleId || this._bundledStyles.indexOf(styleId) !== -1) {
        return null;
    }
    const content = this.cached(styleId);
    if (!content) {
        return null;
    }
    return {
        styleId: styleId,
        updated: CslStylesParser.getStyleInfo(styleId, content).updated,
        content: content,
    };
};

/**
 * Ids of the styles that have a copy outside the repository.
 * @returns {Array<string>}
 */
CslStylesManager.prototype._getStyleCopyIds = function () {
    return [this._documentStyle, this._getLastStyleCopy()]
        .filter(function (copy) {
            return copy !== null;
        })
        .map(function (copy) {
            return copy.styleId;
        });
};

/**
 * The newest copy of a style that is kept outside the repository: the one the
 * document carries or the one last used on this computer.
 * @param {string} styleId
 * @returns {StyleCopy|null}
 */
CslStylesManager.prototype._getStyleCopy = function (styleId) {
    /** @type {StyleCopy|null} */
    let newest = null;
    [this._documentStyle, this._getLastStyleCopy()].forEach(function (copy) {
        if (!copy || copy.styleId !== styleId) {
            return;
        }
        if (!newest || isNewerStyle(copy.updated, newest.updated)) {
            newest = copy;
        }
    });
    return newest;
};

/**
 * @returns {StyleCopy|null}
 */
CslStylesManager.prototype._getLastStyleCopy = function () {
    try {
        const copy = JSON.parse(
            localStorage.getItem(this._lastStyleCopyKey) || "null"
        );
        if (copy && copy.styleId && this._isValidCSL(copy.content)) {
            return copy;
        }
    } catch (e) {
        console.error(e);
    }
    return null;
};

/**
 * Keeps the last style fetched from the repository on this computer: a new
 * document has no style of its own to fall back on offline.
 * @param {string} styleId
 * @param {string} content
 */
CslStylesManager.prototype._saveLastStyleCopy = function (styleId, content) {
    if (
        this._bundledStyles.indexOf(styleId) !== -1 ||
        this._customStylesStorage.getStyleNames().indexOf(styleId) !== -1
    ) {
        return;
    }
    /** @type {StyleCopy} */
    const copy = {
        styleId: styleId,
        updated: CslStylesParser.getStyleInfo(styleId, content).updated,
        content: content,
    };
    try {
        localStorage.setItem(this._lastStyleCopyKey, JSON.stringify(copy));
    } catch (e) {
        // A full localStorage only costs the offline copy.
        console.error(e);
    }
};

/**
 * @returns {boolean}
 */
CslStylesManager.prototype.isLastUsedStyleContainBibliography = function () {
    return this._settings[this._lastUsedStyleContainBibliographyKey] !== "false";
};

/**
 * @param {string} styleName
 * @returns {boolean}
 */
CslStylesManager.prototype.isStyleDefault = function (styleName) {
    return this._defaultStyles.indexOf(styleName) >= 0;
};

/**
 * Extracts the style id from a CSL identifier such as
 * "http://www.zotero.org/styles/institute-of-physics-numeric".
 * @param {string} uri
 * @returns {string}
 */
CslStylesManager.prototype._styleIdFromUri = function (uri) {
    return String(uri)
        .split(/[#?]/)[0]
        .replace(/\/+$/, "")
        .split("/")
        .pop() || "";
};

/**
 * @param {string} content
 * @returns {boolean}
 */
CslStylesManager.prototype._isValidCSL = function (content) {
    return (
        content.indexOf("<?xml") > -1 &&
        content.indexOf("<style") > -1 &&
        content.indexOf("<macro") > -1 &&
        content.indexOf("citation") > -1
    );
};

/**
 * Reads a file and returns its content as a string.
 * Rejects the promise if the file is not a valid CSL file.
 * @param {File} file - The file to be read.
 * @returns {Promise<string>} - A promise that resolves with the file content if the file is a valid CSL file.
 * @throws {Error} - If the file is not a valid CSL file.
 */
CslStylesManager.prototype._readCSLFile = function (file) {
    const self = this;
    return new Promise(function (resolve, reject) {
        var reader = new FileReader();

        reader.onload = function (e) {
            var fileContent = e.target ? String(e.target.result) : "";

            if (!self._isValidCSL(fileContent)) {
                reject("The file is not a valid CSL file");
                return;
            }

            resolve(fileContent);
        };

        reader.onerror = function () {
            reject("Failed to read file");
        };

        reader.readAsText(file);
    });
};

/**
 * @param {string} content
 * @param {string} id
 * @param {StyleFormat} currentStyleFormat
 */
CslStylesManager.prototype._saveLastUsedStyle = function (
    id,
    content,
    currentStyleFormat
) {
    this._cache[id] = content;
    this._saveSetting(this._lastStyleKey, id);
    this._saveSetting(this._lastFormatKey, currentStyleFormat);
    this._saveLastStyleCopy(id, content);
    const containBibliography =
        CslStylesParser.isStyleContainBibliography(content);
    this._saveSetting(
        this._lastUsedStyleContainBibliographyKey,
        containBibliography.toString()
    );
};

/**
 * @param {NoteStyle} notesStyle
 */
CslStylesManager.prototype.saveLastUsedNotesStyle = function (notesStyle) {
    this._saveSetting(this._lastNotesStyleKey, notesStyle);
};

/**
 * @returns {boolean}
 */
CslStylesManager.prototype.getIncludeUrlForPaperArticles = function () {
    return this._settings[this._lastIncludeUrlForPaperArticlesKey] !== "false";
};

/**
 * @param {boolean} value
 */
CslStylesManager.prototype.saveIncludeUrlForPaperArticles = function (value) {
    this._saveSetting(
        this._lastIncludeUrlForPaperArticlesKey,
        value ? "true" : "false"
    );
};

/**
 * @returns {boolean}
 */
CslStylesManager.prototype.getAbbreviateJournalTitles = function () {
    return this._settings[this._lastAbbreviateJournalTitlesKey] === "true";
};

/**
 * @param {boolean} value
 */
CslStylesManager.prototype.saveAbbreviateJournalTitles = function (value) {
    this._saveSetting(
        this._lastAbbreviateJournalTitlesKey,
        value ? "true" : "false"
    );
};

/**
 * @param {boolean} isApiAvailable
 */
CslStylesManager.prototype.setDesktopApiAvailable = function (isApiAvailable) {
    this._isDesktopAvailable = isApiAvailable;
};
/**
 * @param {boolean} isApiAvailable
 */
CslStylesManager.prototype.setRestApiAvailable = function (isApiAvailable) {
    this._isOnlineAvailable = isApiAvailable;
};

/**
 * Compares two `<info><updated>` timestamps. A copy without a date never
 * wins over one that has it.
 * @param {string} updated
 * @param {string} than
 * @returns {boolean}
 */
function isNewerStyle(updated, than) {
    const a = Date.parse(updated);
    const b = Date.parse(than);
    if (isNaN(a)) {
        return false;
    }
    return isNaN(b) || a > b;
}

export { CslStylesManager };
