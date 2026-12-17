/*
 * (c) Copyright Ascensio System SIA 2010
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

/// <reference path="../types.js" />
/// <reference types="@onlyoffice/doceditor-plugin-types" />

/**
 * @typedef {Object} Messages
 * @property {string} versionWarning
 * @property {string} updateVersionWarning
 * @property {string} installed
 * @property {string} marketplace
 * @property {string} webOnly
 * @property {string} desktopOnly
 */

const Utils = {
    bTranslate: false,          
    /** @type {AscTheme | null} */
    theme: null,                                // flag translate or not
    /** @type {'light' | 'dark'} */
    themeType: getUrlSearchValue("theme-type") === 'dark' ? 'dark' : 'light',
    /** @type {string} */
    lang: detectLanguage(),                     // current language
    /** @type {string} */
    shortLang: detectLanguage().split('-')[0],  // short language
    /** @type {Messages} */
    _MESSAGES: {
        versionWarning: 'This plugin will only work in a newer version of the editor.',
        updateVersionWarning: 'A new version of this plugin is available, but it requires a newer version of the editor.',
        installed: 'Install plugin manually',
        marketplace: 'Submit your own plugin',
        webOnly: 'Works only in the web version',
        desktopOnly: 'Works only in the desktop editors'
    },

    /** @type {Object<string, string>} */
    translate: {'Loading': 'Loading'}, // translations for current language (thouse will necessary if we don't get translation file)
    init: function() {
        this._setTextDirection();
        switch (this.shortLang) {
            case 'id':
                this.translate["Loading"] = "Memuat"
                break;
            case 'kk':
                this.translate["Loading"] = "Жүктелуде"
                break;
            case 'ar':
                this.translate["Loading"] = "جارٍ التحميل"
                break;
            case 'tr':
                this.translate["Loading"] = "Yükleniyor"
                break;
            case 'pl':
                this.translate["Loading"] = "Ładowanie"
                break;
            case 'ko':
                this.translate["Loading"] = "로드 중"
                break;
            case 'vi':
                this.translate["Loading"] = "Đang tải"
                break;
            case 'nl':
                this.translate["Loading"] = "Laden"
                break;
            case 'ru':
                this.translate["Loading"] = "Загрузка"
                break;
            case 'fr':
                this.translate["Loading"] = "Chargement"
                break;
            case 'es':
                this.translate["Loading"] = "Carga"
                break;
            case 'de':
                this.translate["Loading"] = "Laden"
                break;
            case 'cs':
                this.translate["Loading"] = "Načítání"
                break;
            case 'it':
                this.translate["Loading"] = "Caricamento"
                break;
            case 'ja':
                this.translate["Loading"] = "積み込み"
                break;
            case 'pt':
                this.translate["Loading"] = "Carregamento"
                break;
            case 'si':
                this.translate["Loading"] = "පැටවීම"
                break;
            case 'uk':
                this.translate["Loading"] = "Вантаження"
                break;
            case 'zh':
                this.translate["Loading"] = "装载量"
                break;
        }
    },
    /** Mirrors the page for languages written right to left. */
    _setTextDirection: function() {
        const rtlLangs = ['ar', 'he', 'fa', 'ur'];
        document.documentElement.dir = rtlLangs.indexOf(this.shortLang) !== -1 ? 'rtl' : 'ltr';
    },
    /**
     * Resolves after the browser has had a chance to paint a frame.
     * Uses double rAF so DOM mutations made just before the call are visually applied.
     * @returns {Promise<void>}
     */
    waitForRepaint: function() {
        return new Promise(function(resolve) {
            requestAnimationFrame(function() {
                requestAnimationFrame(function() { resolve(); });
            });
        });
    },
    /**
     * @param {string} text
     * @returns {string}
     */
    getTranslated: function(text) {
        text = text.trim().replace(/\s+/g, " ");
        if (this.translate[text]) {
            return this.translate[text];
        }
        if (window.Asc && window.Asc.plugin && window.Asc.plugin.tr) {
            const translated = window.Asc.plugin.tr(text);
            return translated || text;
        }
        return text;
    },
    /**
     * @param {keyof Messages} messageKey
     * @returns {string}
     */
    getTranslatedMessage: function(messageKey) {
        if (Object.hasOwnProperty.call(this._MESSAGES, messageKey)) {
            return this.getTranslated(this._MESSAGES[messageKey]);
        }
        throw new Error("Message key " + messageKey + " not found in MESSAGES");
    }, 
    /**
     * The one platform a plugin limits itself to in variations[0].store.platforms.
     * @param {PluginInfo} config
     * @returns {'desktop' | 'web' | ''}
     */
    getPluginPlatform: function(config) {
        const variation = config && config.variations && config.variations[0];
        /** @type {{platforms?: string[]} | undefined} */
        const store = /** @type {any} */ (variation && variation.store);
        const platforms = store && Array.isArray(store.platforms) ? store.platforms : [];
        const isWeb = platforms.indexOf('web') !== -1;
        const isDesktop = platforms.indexOf('desktop') !== -1;
        if (isWeb === isDesktop)
            return '';
        return isWeb ? 'web' : 'desktop';
    },
    /**
     * @param {'web' | 'desktop'} platform 'web' or 'desktop'
     * @returns {string}
     */
    getPlatformNote: function(platform) {
        return this.getTranslatedMessage(platform === 'web' ? 'webOnly' : 'desktopOnly');
    },
    /**
     * The same icon goes to the plate and the card, so the labelled one on the card explains the bare one in the list.
     * @param {'web' | 'desktop'} platform 'web' or 'desktop'
     * @param {number} size in pixels
     * @returns {string}
     */
    getPlatformIconHtml: function(platform, size) {
        return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
            (platform === 'web'
                ? '<circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line>' +
                    '<path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>'
                : '<rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect>' +
                    '<line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line>') +
            '</svg>';
    },
    /**
     * @param {PluginInfo} plugin
     */
    getTranslatedName: function(plugin) {
        if (this.bTranslate && plugin.nameLocale && ( plugin.nameLocale[this.lang] || plugin.nameLocale[this.shortLang] )) {
            return ( plugin.nameLocale[this.lang] || plugin.nameLocale[this.shortLang] );
        }
        return plugin.name;
    },
    /**
     * The names and keywords the marketplace search looks at: the interface language ones, plus the
     * English ones when asked. Keywords live in variations[0].store.keywords, either one array for
     * every language or an object of arrays keyed like nameLocale.
     * @param {PluginInfo} plugin
     * @param {boolean} withEnglish
     * @returns {{names: string[], keywords: string[]}}
     */
    getSearchTexts: function(plugin, withEnglish) {
        const name = this.getTranslatedName(plugin);
        const names = [name];
        if (withEnglish && plugin.name && plugin.name !== name) {
            names.push(plugin.name);
        }

        const variation = plugin.variations && plugin.variations[0];
        /** @type {{keywords?: string[] | Object<string, string[]>} | undefined} */
        const store = /** @type {any} */ (variation && variation.store);
        const keywords = store && store.keywords;
        /** @type {any} */
        let words = [];
        if (Array.isArray(keywords)) {
            words = keywords;
        } else if (keywords && typeof keywords === 'object') {
            words = keywords[this.lang] || keywords[this.shortLang] || [];
            if (withEnglish && Array.isArray(keywords.en) && words !== keywords.en) {
                words = Array.isArray(words) ? words.concat(keywords.en) : keywords.en;
            }
        }
        return { names: names, keywords: Array.isArray(words) ? words : [] };
    },
    /**
     * @param {any} variation
     */
    getTranslatedDescription: function(variation) {
        if (this.bTranslate && variation.descriptionLocale && ( variation.descriptionLocale[this.lang] || variation.descriptionLocale[this.shortLang] ) ) {
            return ( variation.descriptionLocale[this.lang] || variation.descriptionLocale[this.shortLang] )
        }
        return variation.description;
    },

    translateAll: function() {
        const self = this;
        const nodes = document.querySelectorAll(".i18n");
        const attrs = ["placeholder", "title"];
        for (let i = 0; i < nodes.length; i++) {
            const el = nodes[i];
            if (el instanceof HTMLElement === false) continue;

            for (let j = 0; j < attrs.length; j++) {
                const attr = attrs[j];
                if (el.hasAttribute(attr)) {
                    el.setAttribute(
                        attr,
                        self.getTranslated(el.getAttribute(attr) || "")
                    );
                }
            }

            const translated = self.getTranslated(
                (el.textContent || "").trim().replace(/\s+/g, " ")
            );
            if (translated) el.textContent = translated;
        }
    },
    /** @param {Object<string, string>} translations */
    setTranslations: function(translations) {
        for (var key in translations) {
            if (Object.prototype.hasOwnProperty.call(translations, key)) {
                this.translate[key] = translations[key];
            }
        }
    },
    /**
     * @param {string} text 
     * @returns {number}
     */
    convertPluginVersionToNumber: function(text) {
        let factor = 1000;
        let major = 1;
        let minor = 0;
        let build = 0;

        if (text && text.split) {
            let arValues = text.split('.');
            let count = arValues.length;
            if (count > 0) major = parseInt(arValues[0]);
            if (count > 1) minor = parseInt(arValues[1]);
            if (count > 2) build = parseInt(arValues[2]);
        }

        return major * factor * factor + minor * factor + build;
    },
    /**
     * @param {*} data 
     * @returns {Rating | null}
     */
    parseRatingPage: function(data) {
        // if we load this page, parse it
        /** @type {Rating | null} */
        let result = null;
        if (data !== 'Not Found') {
            try {
                let parser = new DOMParser();
                let doc = parser.parseFromString(data, "text/html");
                // we will have a problem if github change their page
                const totalContainer = doc.getElementsByClassName('text-small color-fg-subtle');
                let total = 0;
                if (totalContainer && totalContainer[0] && totalContainer[0].childNodes &&
                    totalContainer[0].childNodes[1] && totalContainer[0].childNodes[1].firstChild &&
                    totalContainer[0].childNodes[1].firstChild.textContent) {
                        const totalText = totalContainer[0].childNodes[1].firstChild.textContent;
                        total = Number(totalText.replace(/[\n\sa-z]/g,''));
                }
                const rowsIds = ['result-row-1', 'result-row-2', 'result-row-3', 'result-row-4', 'result-row-5'];
                const sum = rowsIds.reduce(function(acc, id, index) {
                    const element = doc.getElementById(id);
                    if (
                        !element || !element.childNodes || !element.childNodes[1] ||
                        !element.childNodes[1].childNodes || !element.childNodes[1].childNodes[3] ||
                        !element.childNodes[1].childNodes[3].textContent) {
                        return acc;
                    }
                    const textContent = element.childNodes[1].childNodes[3].textContent;
                    const value = Number(textContent.replace(/[\n\s%]/g,''));
                    return acc + Math.ceil(total * value / 100) * (rowsIds.length - index);
                }, 0);
                
                let average = total === 0 ? 0 : sum / total;
                result = {
                    total: total,
                    average: average.toFixed(1),
                    percent: average / rowsIds.length * 100
                };
            } catch (error) {
                // nothing to do
                console.error(error);
                return result;
            }
        }
        return result;
    },
    /**
     * @param {string} changelog 
     * @returns {string}
     */
    makeChangeLogHtml: function(changelog) {
        const settings = this._getMarkedSetting();
        let value = this._parseChangelog(changelog);
        // @ts-ignore
        let lexed = marked.lexer(value, settings);
        // @ts-ignore
        settings.renderer = this._makeChangelogRenderer();
        // @ts-ignore
        return marked.parser(lexed, settings);
    },
    /**
     * A changelog comes from the plugin's own folder but is shown inside the store page,
     * so whatever markup it holds must stay text: raw HTML is escaped and links lead only to the web.
     */
    _makeChangelogRenderer: function() {
        const self = this;
        // @ts-ignore
        const renderer = new marked.Renderer();
        const renderLink = renderer.link;
        /** @param {string} html */
        renderer.html = function(html) {
            return self.escapeHtml(html);
        };
        /**
         * @param {string} href
         * @param {string} title
         * @param {string} text
         */
        renderer.link = function(href, title, text) {
            if (!/^(https?:|mailto:)/i.test(href || ''))
                return text;
            return renderLink.call(this, href, title, text);
        };
        return renderer;
    },
    /**
     * Makes a value safe to put into markup, both as text and as an attribute value in quotes.
     * @param {unknown} value
     * @returns {string}
     */
    escapeHtml: function(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },
    /**
     * Whether an address from a plugin config may become a link: a javascript: or data: one would run in the store page.
     * @param {unknown} url
     * @returns {boolean}
     */
    isWebUrl: function(url) {
        return typeof url === 'string' && /^https?:\/\//i.test(url);
    },
    /** @param {string} data */
    _parseChangelog: function(data) {
        let arr = data
            .replace(/\r\n/g, '\n')
            .replace('# Change Log', '')
            .replace('# Changelog', '')
            .split('\n\n## ');
        if (arr[0] == '')
            arr.shift();

        let indLast = arr.length - 1;
        let end = arr[0].indexOf('\n\n');
        let firstVersion = this.convertPluginVersionToNumber( arr[0].slice(0, end) );
        end = arr[indLast].indexOf('\n\n');
        let lastVersion = this.convertPluginVersionToNumber( arr[indLast].slice(0, end) );
        if (lastVersion > firstVersion)
            arr = arr.reverse();

        return ( '## ' + arr.join('\n\n## ') );
    },
    _getMarkedSetting: function() {
        // function for marked librry
        let defaults = {};
        const settings = {};
        // @ts-ignore
        if (typeof marked.getDefaults === 'function') {
            // @ts-ignore
            defaults = marked.getDefaults();
            // @ts-ignore
        } else if ('defaults' in marked) {
            // @ts-ignore
            for (let prop in marked.defaults) {
                // @ts-ignore
                defaults[prop] = marked.defaults[prop];
            }
        }

        const invalidOptions = [
            'renderer',
            'tokenizer',
            'walkTokens',
            'extensions',
            'highlight',
            'sanitizer'
        ];

        for (let prop in defaults) {
            if (!invalidOptions.includes(prop))
            settings[prop] = defaults[prop]
        }

        return settings;
    },

    /**
     * @param {Array<PluginInfo>} pluginsOld 
     * @param {Array<PluginInfo>} pluginsNew 
     * @returns {boolean}
     */
    isSamePlugins: function(pluginsOld, pluginsNew) {
        if (pluginsOld.length !== pluginsNew.length) {
            return false;
        }
        
        for (let i = 0; i < pluginsOld.length; i++) {
            if (pluginsOld[i].guid !== pluginsNew[i].guid) {
                return false;
            }
        }
        
        return true;
    },
    /**
     * @param {Array<PluginInfo>} plugins
     * @param {Array<number>} unloaded
     */
    removeUnloaded: function(plugins, unloaded) {
        for (let i = unloaded.length - 1; i >= 0; i--) {
            plugins.splice(unloaded[i], 1);
        }
    },
};

function detectLanguage() {
    // detect language or return default
    let lang = getUrlSearchValue("lang");
    if (lang.length == 2)
        lang = (lang.toLowerCase() + "-" + lang.toUpperCase());
    return lang || 'en-EN';
};

/**
 * @param {string} key 
 * @returns {string}
 */
function getUrlSearchValue(key) {
    let res = '';
    if (window.location && window.location.search) {
        let search = window.location.search;
        let pos1 = search.indexOf(key + '=');
        if (-1 != pos1) {
            pos1 += key.length + 1;
            let pos2 = search.indexOf("&", pos1);
            res = search.substring(pos1, (pos2 != -1 ? pos2 : search.length) )
        }
    }
    return res;
};

/**
 * @param {{message: string}} err 
 * @param {boolean} [bDontShow]
 * @returns 
 */
function createError(err, bDontShow) {
	// creates a modal window with error message for user and error in console
	console.error(err);
	let divErr = document.getElementById('div_error');
	if (!divErr) {
		return;
	}
	// we don't show a new error if we have previous one
	if (!divErr.classList.contains('hidden') || bDontShow)
		return;
	let background = document.createElement('div');
	background.className = 'asc-plugin-loader';
	let span = document.createElement('span');
	span.className = 'error_caption';
	let message = err.message || 'Problem with loading some resources';
	span.textContent = Utils.getTranslated(message);
	background.appendChild(span);
	divErr.appendChild(background);
	divErr.classList.remove('hidden');
	setTimeout(function() {
		// remove error after 5 seconds
		background.remove();
		divErr.classList.add('hidden');
	}, 5000);
};
