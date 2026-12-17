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

/** @typedef {import("@onlyoffice/doceditor-plugin-types").AscTheme} AscTheme */
/** @typedef {import("./mythes.js").Sense} Sense */
/** @typedef {import("./mythes.js").Term} Term */
/** @typedef {import("./dictionaries.js").LookupResult} LookupResult */
/** @typedef {import("./dictionaries.js").Language} Language */

import { SelectBox } from "./components/selectbox.js";
import { InputField } from "./components/input.js";
import { Button } from "./components/button.js";
import { Loader } from "./components/loader.js";
import { Message } from "./components/message.js";
import { Theme } from "./components/theme.js";
import {
    LANGUAGES,
    getLanguage,
    languageForLocale,
    downloadSize,
    installedLanguages,
    install,
    uninstall,
    lookup,
} from "./dictionaries.js";
import { isStoreAvailable } from "./store.js";
import { matchCase } from "./letter-case.js";
import { BHT_KEY_URL, BHT_SITE_URL, BhtError, getBhtKey, setBhtKey, lookupBht } from "./bht.js";
import { WIKT_LICENSE_URL, WiktError } from "./wiktionary.js";
import { WIKT_SITE_URL, lookupWiktionnaire, pageUrl as wiktPage } from "./wiktionnaire.js";
import { WIKC_SITE_URL, lookupWikcionario, pageUrl as wikcPage } from "./wikcionario.js";
import { DE_WIKT_SITE_URL, lookupDeWiktionary, pageUrl as deWiktPage } from "./wiktionary-de.js";
import { IT_WIKT_SITE_URL, lookupItWiktionary, pageUrl as itWiktPage } from "./wiktionary-it.js";
import { ZH_WIKT_SITE_URL, lookupZhWiktionary, pageUrl as zhWiktPage } from "./wiktionary-zh.js";
import { JDM_SITE_URL, JdmError, lookupJeuxDeMots, pageUrl as jdmPage } from "./jeuxdemots.js";
import { cachedLookup } from "./online-cache.js";
import { IntegrityError } from "./download.js";
import { PROVIDERS, allow, isAllowed, isPlainWord } from "./online-privacy.js";


(function (window) {
    const BHT_ID = "en-bht";
    /** The thesauri looked up online, not downloaded: their dictionary language. */
    /** @type {Record<string, string>} */
    const ONLINE = {
        "en-bht": "en",
        "de-wikt": "de",
        "fr-jdm": "fr",
        "fr-wikt": "fr",
        "es-wikc": "es",
        "it-wikt": "it",
        "zh-wikt": "zh",
    };
    /**
     * Who receives the words each online thesaurus is sent: allowed once per
     * receiver, before the first word goes out.
     * @type {Record<string, import("./online-privacy.js").ProviderId>}
     */
    const PROVIDER_OF = {
        "en-bht": "bht",
        "de-wikt": "wikimedia",
        "fr-jdm": "jdm",
        "fr-wikt": "wikimedia",
        "es-wikc": "wikimedia",
        "it-wikt": "wikimedia",
        "zh-wikt": "wikimedia",
    };

    /**
     * The online thesauri that need no key. The footer names the source,
     * links the page of the word and the license: CC BY-SA asks for it,
     * and JeuxDeMots was promised it.
     * @typedef {Object} OpenSource
     * @property {string} name
     * @property {string} owner - shown after the name, "" for none
     * @property {string} site
     * @property {(title: string) => string} page
     * @property {string} license
     * @property {string} licenseUrl
     * @property {(word: string) => Promise<LookupResult[]>} lookup
     * @property {string} limitText
     * @property {string} downText
     */
    /** @type {Record<string, OpenSource>} */
    const OPEN_SOURCES = {
        "de-wikt": {
            name: "Wiktionary",
            owner: "",
            site: DE_WIKT_SITE_URL,
            page: deWiktPage,
            license: "CC BY-SA 4.0",
            licenseUrl: WIKT_LICENSE_URL + "deed.de",
            lookup: lookupDeWiktionary,
            limitText: "Wiktionary asks to wait. Try again in a minute.",
            downText: "Wiktionary does not answer. Check the connection and try again.",
        },
        "fr-jdm": {
            name: "JeuxDeMots",
            owner: "LIRMM",
            site: JDM_SITE_URL,
            page: jdmPage,
            license: "CC0",
            licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/deed.fr",
            lookup: lookupJeuxDeMots,
            limitText: "JeuxDeMots asks to wait. Try again in a minute.",
            downText: "JeuxDeMots does not answer. Check the connection and try again.",
        },
        "fr-wikt": {
            name: "Wiktionnaire",
            owner: "",
            site: WIKT_SITE_URL,
            page: wiktPage,
            license: "CC BY-SA 4.0",
            licenseUrl: WIKT_LICENSE_URL + "deed.fr",
            lookup: lookupWiktionnaire,
            limitText: "Wiktionnaire asks to wait. Try again in a minute.",
            downText: "Wiktionnaire does not answer. Check the connection and try again.",
        },
        "es-wikc": {
            name: "Wikcionario",
            owner: "",
            site: WIKC_SITE_URL,
            page: wikcPage,
            license: "CC BY-SA 4.0",
            licenseUrl: WIKT_LICENSE_URL + "deed.es",
            lookup: lookupWikcionario,
            limitText: "Wikcionario asks to wait. Try again in a minute.",
            downText: "Wikcionario does not answer. Check the connection and try again.",
        },
        "it-wikt": {
            name: "Wikizionario",
            owner: "",
            site: IT_WIKT_SITE_URL,
            page: itWiktPage,
            license: "CC BY-SA 4.0",
            licenseUrl: WIKT_LICENSE_URL + "deed.it",
            lookup: lookupItWiktionary,
            limitText: "Wikizionario asks to wait. Try again in a minute.",
            downText: "Wikizionario does not answer. Check the connection and try again.",
        },
        // The Chinese thesaurus of the English Wiktionary.
        "zh-wikt": {
            name: "Wiktionary",
            owner: "",
            site: ZH_WIKT_SITE_URL,
            page: zhWiktPage,
            license: "CC BY-SA 4.0",
            licenseUrl: WIKT_LICENSE_URL + "deed.zh-hans",
            lookup: lookupZhWiktionary,
            limitText: "Wiktionary asks to wait. Try again in a minute.",
            downText: "Wiktionary does not answer. Check the connection and try again.",
        },
    };
    const LANGUAGE_STORAGE_KEY = "Thesaurus_Language";
    /** "off" once the warning before replacing a formula is not to be shown again. */
    const FORMULA_WARNING_STORAGE_KEY = "Thesaurus_FormulaWarning";
    /** What GetSelectedText gives: the text alone, one line per paragraph. */
    const SELECTED_TEXT_OPTIONS = {
        Numbering: false,
        Math: false,
        TableCellSeparator: "\n",
        ParaSeparator: "\n",
        TabSymbol: " ",
    };
    /** Longer selections are not a word to look up. */
    const MAX_WORD_LENGTH = 100;

    /** @param {string} text */
    function tr(text) {
        return window.Asc.plugin.tr(text);
    }

    /**
     * The eye of the API key field: open while the key is hidden and can be
     * shown, crossed out while it is shown.
     * @param {boolean} crossed
     * @returns {SVGSVGElement}
     */
    function makeEye(crossed) {
        const ns = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(ns, "svg");
        svg.setAttribute("width", "16");
        svg.setAttribute("height", "16");
        svg.setAttribute("viewBox", "0 0 16 16");
        svg.setAttribute("fill", "none");
        const shapes = ["M1 8C2.5 5 5 3.5 8 3.5S13.5 5 15 8C13.5 11 11 12.5 8 12.5S2.5 11 1 8Z"];
        if (crossed) shapes.push("M2.5 13.5L13.5 2.5");
        for (const d of shapes) {
            const path = document.createElementNS(ns, "path");
            path.setAttribute("d", d);
            path.setAttribute("stroke", "currentColor");
            svg.appendChild(path);
        }
        const pupil = document.createElementNS(ns, "circle");
        pupil.setAttribute("cx", "8");
        pupil.setAttribute("cy", "8");
        pupil.setAttribute("r", "2.5");
        pupil.setAttribute("stroke", "currentColor");
        svg.appendChild(pupil);
        return svg;
    }
    /**
     * Browsers without -webkit-text-security hide the key as a password
     * field; elsewhere the field stays a text one, which password managers
     * do not offer to save.
     */
    const MASK_WITH_CSS = !!(window.CSS && CSS.supports && CSS.supports("-webkit-text-security", "disc"));

    /**
     * The button in the API key field that shows or hides the key.
     * @returns {HTMLButtonElement}
     */
    function makeKeyToggle() {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "key-toggle";
        /** @type {HTMLElement} */ (keyInput.parentElement).appendChild(button);
        button.addEventListener("mousedown", function (e) {
            e.preventDefault(); // the caret stays in the field
        });
        button.addEventListener("click", function () {
            showKey(button.getAttribute("aria-pressed") !== "true");
        });
        return button;
    }

    /**
     * @param {boolean} visible
     */
    function showKey(visible) {
        if (MASK_WITH_CSS) keyInput.classList.toggle("key-masked", !visible);
        else keyInput.type = visible ? "text" : "password";
        keyToggle.setAttribute("aria-pressed", visible ? "true" : "false");
        keyToggle.textContent = "";
        keyToggle.appendChild(makeEye(visible));
        keyToggle.title = tr(visible ? "Hide key" : "Show key");
        keyToggle.setAttribute("aria-label", keyToggle.title);
    }

    /**
     * @param {string} id
     * @returns {HTMLElement}
     */
    function byId(id) {
        const el = document.getElementById(id);
        if (!el) throw new Error("No element #" + id);
        return el;
    }

    const elements = {
        onlinePanel: byId("onlinePanel"),
        onlineText: byId("onlineText"),
        onlinePrivacyLink: /** @type {HTMLAnchorElement} */ (byId("onlinePrivacyLink")),
        bhtPanel: byId("bhtPanel"),
        bhtKeyLink: /** @type {HTMLAnchorElement} */ (byId("bhtKeyLink")),
        statusWrapper: byId("statusWrapper"),
        statusText: byId("statusText"),
        selectHint: byId("selectHint"),
        results: byId("results"),
        footer: byId("footer"),
        sourceText: byId("sourceText"),
        removeLink: byId("removeLink"),
    };
    elements.bhtKeyLink.href = BHT_KEY_URL;

    const languageSelect = new SelectBox("languageSelect", {
        placeholder: "Language",
        searchable: true,
    });
    const searchField = new InputField("searchField", { type: "text", showClear: false });
    const searchBtn = new Button("searchBtn", { variant: "secondary" });
    const keyField = new InputField("bhtKeyField", { type: "text", showClear: false });
    const keySaveBtn = new Button("bhtSaveBtn", { variant: "secondary" });
    const onlineAllowBtn = new Button("onlineAllowBtn", { variant: "primary" });
    const keyInput = /** @type {HTMLInputElement} */ (byId("bhtKeyField"));
    const keyToggle = makeKeyToggle();
    const downloadBtn = new Button("downloadBtn", { variant: "primary" });
    // Its container takes the place of the button: hide that, not the button.
    const downloadBtnContainer = /** @type {HTMLElement} */ (byId("downloadBtn").parentElement);
    // Stays until the selection changes, a new lookup or its close button.
    // The type is the one the Zotero plugin shows its messages with; the
    // components style no other.
    const selectHint = new Message("selectHint", { type: "error", closeOnClickOutside: false });
    byId("downloadBtn").classList.remove("hidden");
    downloadBtnContainer.classList.add("hidden");

    const state = {
        /** @type {string} */
        lang: "",
        /** @type {Set<string>} */
        installed: new Set(),
        /** The word on screen, to skip looking it up again. */
        shownWord: "",
        /** Whether the selection ended in a space, which the pasted word keeps. */
        trailingSpace: false,
        /** A dictionary is being downloaded or deleted. */
        busy: false,
        /** A download asked for while busy: of the language selected then. */
        downloadWaits: false,
        /** Lookups answer out of order; only the latest one is shown. */
        lookupId: 0,
        storeAvailable: isStoreAvailable(),
        /** The page of the online thesaurus the results on screen come from, linked in the footer. */
        onlineTitle: "",
        /**
         * The search field holds what the selection put there and is not one
         * plain word (a whole cell, digits, several words): an online
         * thesaurus is sent it only by the Lookup button.
         */
        askOnline: false,
        /** The status shows that a word must be selected to be replaced. */
    };

    // ---- language list ---------------------------------------------------

    /**
     * @param {number} bytes
     * @returns {string}
     */
    function formatSize(bytes) {
        return (bytes / 1048576).toFixed(1) + " " + tr("MB");
    }

    function fillLanguageList() {
        /** @type {Array<[string, string]>} */
        // One order for everyone: by the browser's language a Russian
        // editor would put Cyrillic names before Latin ones.
        const items = LANGUAGES.slice()
            .sort((a, b) => a.name.localeCompare(b.name, "en"))
            .map((l) => [l.id, l.name + (state.installed.has(l.id) ? "  ✓" : "")]);
        const englishIndex = items.findIndex((i) => i[0] === "en");
        items.splice(englishIndex + 1, 0, [BHT_ID, "English — Big Huge Thesaurus (" + tr("online") + ")"]);
        const frenchIndex = items.findIndex((i) => i[0] === "fr");
        items.splice(
            frenchIndex + 1,
            0,
            ["fr-jdm", "Français — JeuxDeMots (" + tr("online") + ")"],
            ["fr-wikt", "Français — Wiktionnaire (" + tr("online") + ")"],
        );
        const germanIndex = items.findIndex((i) => i[0] === "de");
        items.splice(germanIndex + 1, 0, ["de-wikt", "Deutsch — Wiktionary (" + tr("online") + ")"]);
        const italianIndex = items.findIndex((i) => i[0] === "it");
        items.splice(italianIndex + 1, 0, ["it-wikt", "Italiano — Wikizionario (" + tr("online") + ")"]);
        const chineseIndex = items.findIndex((i) => i[0] === "zh");
        items.splice(chineseIndex + 1, 0, ["zh-wikt", "中文（简体）— Wiktionary (" + tr("online") + ")"]);
        const spanishIndex = items.findIndex((i) => i[0] === "es");
        items.splice(spanishIndex + 1, 0, ["es-wikc", "Español — Wikcionario (" + tr("online") + ")"]);
        languageSelect.clearItems();
        languageSelect.addItems(items, state.lang);
    }

    function initialLanguage() {
        let saved = "";
        try {
            saved = localStorage.getItem(LANGUAGE_STORAGE_KEY) || "";
        } catch (e) {
            // No storage: fall back to the editor's language.
        }
        if (ONLINE[saved] || getLanguage(saved)) return saved;
        const byLocale = languageForLocale(window.Asc.plugin.info.lang || "");
        return byLocale ? byLocale.id : "en";
    }

    /**
     * @param {string} id
     */
    function saveLanguage(id) {
        try {
            localStorage.setItem(LANGUAGE_STORAGE_KEY, id);
        } catch (e) {
            // Remembered for this session only.
        }
    }

    /**
     * Shows what a language needs and, when it is ready, looks the word up.
     * @param {string} id
     * @param {boolean} startDownload - download the dictionary when missing
     */
    function setLanguage(id, startDownload) {
        state.lang = id;
        state.shownWord = "";
        state.onlineTitle = "";
        clearResults();
        elements.bhtPanel.classList.toggle("hidden", id !== BHT_ID);
        elements.bhtPanel.classList.remove("key-missing");
        updateOnlinePanel();
        updateFooter();

        if (OPEN_SOURCES[id]) {
            hideStatus();
            search();
            return;
        }
        if (id === BHT_ID) {
            hideStatus();
            keyField.setValue(getBhtKey());
            showKey(false);
            if (getBhtKey()) search();
            else showStatus(tr("Enter your API key to look words up."), false);
            return;
        }
        const lang = getLanguage(id);
        if (!lang) return;
        if (!state.storeAvailable) {
            showStatus(tr("This browser cannot keep dictionaries, so only the online thesauri work here."), false);
            return;
        }
        if (state.installed.has(id)) {
            hideStatus();
            search();
        } else if (startDownload) {
            downloadLanguage(lang);
        } else {
            showNotDownloaded(lang);
        }
    }

    /**
     * @param {Language} lang
     */
    function showNotDownloaded(lang) {
        showStatus(
            tr("The dictionary for this language is not downloaded yet.") +
                " " +
                tr("Size:") +
                " " +
                formatSize(downloadSize(lang)) +
                ".",
            true,
        );
    }

    /**
     * @param {Language} lang
     */
    async function downloadLanguage(lang) {
        if (state.busy) {
            // One download at a time: this one starts when the running one
            // ends, if the language is still selected then.
            state.downloadWaits = true;
            return;
        }
        state.busy = true;
        hideStatus();
        Loader.setText(tr("Downloading the dictionary...") + " 0%");
        Loader.setProgress(0);
        Loader.show();
        let changed = false;
        try {
            await install(lang, function (stage, fraction) {
                const percent = Math.round(fraction * 100) + "%";
                Loader.setText(
                    (stage === "download" ? tr("Downloading the dictionary...") : tr("Preparing the dictionary...")) +
                        " " +
                        percent,
                );
                Loader.setProgress(fraction);
            });
            state.installed.add(lang.id);
            fillLanguageList();
        } catch (e) {
            changed = e instanceof IntegrityError;
            console.error("Thesaurus: the dictionary could not be installed", e);
        } finally {
            Loader.hide();
            Loader.setProgress(null);
            state.busy = false;
        }
        if (state.lang !== lang.id) {
            startWaitingDownload();
            return;
        }
        state.downloadWaits = false;
        if (state.installed.has(lang.id)) {
            hideStatus();
            updateFooter();
            search();
        } else if (changed) {
            // Not the file the plugin was released with: from a mirror, or
            // changed on the way.
            showStatus(
                tr("The downloaded dictionary differs from the one the plugin expects, so it was not installed."),
                true,
            );
        } else {
            showStatus(tr("The dictionary could not be downloaded. Check the connection and try again."), true);
        }
    }

    async function removeCurrentLanguage() {
        const lang = getLanguage(state.lang);
        if (!lang || state.busy) return;
        state.busy = true;
        try {
            await uninstall(lang.id);
            state.installed.delete(lang.id);
        } catch (e) {
            console.error("Thesaurus: the dictionary could not be deleted", e);
        } finally {
            state.busy = false;
        }
        fillLanguageList();
        if (state.lang !== lang.id) {
            startWaitingDownload();
            return;
        }
        setLanguage(lang.id, false);
    }

    /**
     * After a download or a deletion: the download of the language selected
     * meanwhile, which had to wait.
     */
    function startWaitingDownload() {
        if (!state.downloadWaits) return;
        state.downloadWaits = false;
        const lang = getLanguage(state.lang);
        if (lang && !state.installed.has(lang.id)) downloadLanguage(lang);
    }

    // ---- status and footer -------------------------------------------------

    /**
     * @param {string} text
     * @param {boolean} withDownload - offer the download button
     */
    function showStatus(text, withDownload) {
        elements.statusText.textContent = text;
        downloadBtnContainer.classList.toggle("hidden", !withDownload);
        elements.statusWrapper.classList.remove("hidden");
    }

    function hideStatus() {
        elements.statusWrapper.classList.add("hidden");
    }

    /**
     * @param {string} [text] - what to do instead; by default, select a word
     */
    function showSelectHint(text) {
        const hint = text || tr("Select the word to replace in the text.");
        hideStatus();
        // A message being closed fades out with its opacity at 0.
        const shown = elements.selectHint.lastElementChild;
        const shownText = shown && shown.querySelector(".message-text");
        if (shown instanceof HTMLElement && shown.style.opacity !== "0" && shownText && shownText.textContent === hint) {
            // Shown already: a click changes nothing else on screen, so it shakes.
            shown.classList.remove("message-shake");
            void shown.offsetWidth;
            shown.classList.add("message-shake");
            return;
        }
        selectHint.close();
        selectHint.show(hint, tr("Warning"));
    }

    function hideSelectHint() {
        selectHint.close();
    }

    /**
     * Whether the text selected in a cell being edited is a formula from its
     * start: a word put in its place makes the cell text. A formula in a cell
     * that is only selected is read with a command, see replaceInSheet.
     * @param {string} selected - as GetSelectedText gave it
     * @returns {boolean}
     */
    function isFormula(selected) {
        return window.Asc.plugin.info.editorType === "cell" && /^\s*=/.test(selected);
    }

    function isFormulaWarningOff() {
        try {
            return localStorage.getItem(FORMULA_WARNING_STORAGE_KEY) === "off";
        } catch (e) {
            return false;
        }
    }

    function turnFormulaWarningOff() {
        try {
            localStorage.setItem(FORMULA_WARNING_STORAGE_KEY, "off");
        } catch (e) {
            // Shown again next time.
        }
    }

    /**
     * The open warning window before a formula is replaced, and what its
     * Replace button puts in place.
     * @type {{ window: any, method: "PasteText" | "InputText", word: string, notAgain: boolean } | null}
     */
    let formulaWarning = null;

    /**
     * Asks before a formula is replaced with a word, in a window of its own
     * as the Zotero plugin shows its warnings: Replace puts the word, Cancel
     * or the close leaves the formula. "Don't show again" counts with Replace.
     * @param {"PasteText" | "InputText"} method
     * @param {string} word
     */
    function showFormulaWarning(method, word) {
        hideSelectHint();
        if (formulaWarning) formulaWarning.window.close();
        const warningWindow = new window.Asc.PluginWindow();
        const warning = { window: warningWindow, method: method, word: word, notAgain: false };
        formulaWarning = warning;
        warningWindow.attachEvent("thesaurusWindowReady", function () {
            warningWindow.command("thesaurusWarning", {
                text: tr("The selected text is a formula: the synonym will replace it with text."),
                notAgain: tr("Don't show again"),
            });
        });
        warningWindow.attachEvent("thesaurusNotAgain", function (/** @type {boolean} */ checked) {
            warning.notAgain = checked;
        });
        warningWindow.attachEvent("thesaurusHeight", function (/** @type {number} */ height) {
            window.Asc.plugin.executeMethod("ResizeWindow", [warningWindow.id, [348, height]]);
        });
        warningWindow.show({
            url: "warning-window.html",
            description: tr("Warning"),
            type: "window",
            isVisual: true,
            isModal: true,
            isInsideMode: false,
            EditorsSupport: ["cell"],
            buttons: [
                { text: tr("Replace"), primary: true },
                { text: tr("Cancel"), primary: false },
            ],
            size: [350, 76],
        });
    }

    /**
     * @param {boolean} replace - Replace was clicked
     */
    function answerFormulaWarning(replace) {
        const warning = formulaWarning;
        if (!warning) return;
        formulaWarning = null;
        warning.window.close();
        if (!replace) return;
        if (warning.notAgain) turnFormulaWarningOff();
        window.Asc.plugin.executeMethod(warning.method, [warning.word]);
    }

    /**
     * @param {string} href
     * @param {string} text
     * @returns {HTMLAnchorElement}
     */
    function externalLink(href, text) {
        const a = document.createElement("a");
        a.href = href;
        a.target = "_blank";
        a.rel = "noopener";
        a.className = "link";
        a.textContent = text;
        return a;
    }

    function updateFooter() {
        const source = elements.sourceText;
        source.textContent = "";
        const open = OPEN_SOURCES[state.lang];
        if (open) {
            const title = state.onlineTitle;
            const lang = ONLINE[state.lang];
            const quoted =
                lang === "fr"
                    ? "« " + title + " »"
                    : lang === "de"
                      ? "„" + title + "“"
                      : lang === "zh"
                        ? "“" + title + "”"
                        : "«" + title + "»";
            source.appendChild(document.createTextNode(tr("Source:") + " "));
            source.appendChild(
                externalLink(title ? open.page(title) : open.site, title ? open.name + ", " + quoted : open.name),
            );
            if (open.owner) source.appendChild(document.createTextNode(" (" + open.owner + ")"));
            source.appendChild(document.createTextNode(". " + tr("License:") + " "));
            source.appendChild(externalLink(open.licenseUrl, open.license));
            source.appendChild(document.createTextNode("."));
            elements.removeLink.classList.add("hidden");
            elements.footer.classList.remove("hidden");
            return;
        }
        if (state.lang === BHT_ID) {
            source.appendChild(document.createTextNode(tr("Source:") + " "));
            source.appendChild(externalLink(BHT_SITE_URL, "Big Huge Thesaurus"));
            elements.removeLink.classList.add("hidden");
            elements.footer.classList.remove("hidden");
            return;
        }
        const lang = getLanguage(state.lang);
        if (!lang) {
            elements.footer.classList.add("hidden");
            return;
        }
        source.textContent =
            tr("Source:") + " " + lang.source + ". " + tr("License:") + " " + lang.license + ".";
        elements.removeLink.classList.toggle("hidden", !state.installed.has(lang.id));
        elements.footer.classList.remove("hidden");
    }

    // ---- online thesauri: what may be sent -----------------------------------

    /**
     * Before the first word goes to an online thesaurus: who receives it, its
     * privacy policy and the button that allows it.
     */
    function updateOnlinePanel() {
        const provider = PROVIDER_OF[state.lang];
        const show = !!provider && !isAllowed(provider);
        elements.onlinePanel.classList.toggle("hidden", !show);
        elements.onlinePanel.classList.remove("online-missing");
        if (!provider || !show) return;
        elements.onlineText.textContent = tr("The words you look up are sent to %1.").replace(
            "%1",
            PROVIDERS[provider].name,
        );
        elements.onlinePrivacyLink.href = PROVIDERS[provider].privacyUrl;
    }

    /** A lookup asked for before it is allowed: the panel shakes, as the key field does. */
    function markOnlinePanel() {
        const panel = elements.onlinePanel;
        panel.classList.remove("online-missing");
        void panel.offsetWidth;
        panel.classList.add("online-missing");
    }

    function allowOnline() {
        const provider = PROVIDER_OF[state.lang];
        if (!provider) return;
        allow(provider);
        updateOnlinePanel();
        if (state.lang === BHT_ID && !getBhtKey()) return;
        search();
    }

    // ---- lookup and results ------------------------------------------------

    function clearResults() {
        elements.results.textContent = "";
    }

    /**
     * Looks up the word in the search field.
     * @param {boolean} [asked] - by the Lookup button or Enter
     */
    async function search(asked) {
        hideSelectHint();
        const word = String(searchField.getValue() || "").trim();
        if (!word) {
            // A lookup still on its way is not shown either.
            state.lookupId++;
            clearResults();
            state.shownWord = "";
            if (state.onlineTitle) {
                state.onlineTitle = "";
                updateFooter();
            }
            return;
        }
        const provider = PROVIDER_OF[state.lang];
        if (provider && (!isAllowed(provider) || (!asked && state.askOnline))) {
            // Nothing goes out: not allowed yet, or not a word to send by itself.
            state.lookupId++;
            clearResults();
            state.shownWord = "";
            if (!isAllowed(provider)) {
                hideStatus();
                updateOnlinePanel();
                if (asked) markOnlinePanel();
            } else {
                showStatus(tr("Click Lookup to look it up online."), false);
            }
            return;
        }
        const id = ++state.lookupId;
        const lang = state.lang;
        /** @type {LookupResult[]} */
        let results = [];
        try {
            if (OPEN_SOURCES[lang]) {
                results = await cachedLookup(lang, word, OPEN_SOURCES[lang].lookup);
            } else if (lang === BHT_ID) {
                const key = getBhtKey();
                if (!key) {
                    showStatus(tr("Enter your API key to look words up."), false);
                    return;
                }
                const senses = await lookupBht(word, key);
                if (senses.length) results = [{ word: word, senses: senses }];
            } else {
                if (!state.installed.has(lang)) return;
                results = await lookup(lang, word);
            }
        } catch (e) {
            if (id !== state.lookupId) return;
            clearResults();
            if (e instanceof BhtError) {
                showStatus(
                    e.code === "key"
                        ? tr("The API key is not valid.")
                        : e.code === "limit"
                          ? tr("The API key has used up its requests for today.")
                          : tr("Big Huge Thesaurus does not answer. Check the connection and try again."),
                    false,
                );
                if (e.code === "key") markKeyField(!!asked);
            } else if ((e instanceof WiktError || e instanceof JdmError) && OPEN_SOURCES[lang]) {
                const open = OPEN_SOURCES[lang];
                showStatus(tr(e.code === "limit" ? open.limitText : open.downText), false);
            } else {
                console.error("Thesaurus: lookup failed", e);
            }
            return;
        }
        if (id !== state.lookupId || lang !== state.lang) return;
        if (ONLINE[lang]) hideStatus();
        state.shownWord = word;
        if (OPEN_SOURCES[lang]) {
            state.onlineTitle = results.length ? results[0].word : "";
            updateFooter();
        }
        renderResults(results, word);
    }

    /**
     * @param {LookupResult[]} results
     * @param {string} word - the word looked up
     */
    function renderResults(results, word) {
        clearResults();
        const box = elements.results;
        if (!results.length) {
            const empty = document.createElement("div");
            empty.className = "nothing-found";
            empty.textContent = tr("No synonyms found.");
            box.appendChild(empty);
            return;
        }
        const editable = isEditable();
        // One headword that is the word in the search field, in any case
        // ("Good" at the start of a sentence finds "good"), says nothing
        // new; several ones, or a base form, are told apart by it.
        const same = (/** @type {string} */ s) => s.normalize().toLocaleLowerCase();
        const titled = results.length > 1 || !!results[0].from || same(results[0].word) !== same(word);
        for (const result of results) {
            const section = document.createElement("div");
            section.className = "result";
            // The words are in the dictionary's language: the browser picks
            // the right glyphs for it (Japanese and Chinese differ), and
            // Hebrew and Arabic run right to left.
            section.lang = ONLINE[state.lang] || state.lang;
            const title = document.createElement("div");
            title.className = "result-title";
            title.dir = "auto";
            title.textContent = result.word;
            if (result.from) {
                const from = document.createElement("span");
                from.className = "result-from";
                from.textContent = " — " + tr("base form of") + " “" + result.from + "”";
                title.appendChild(from);
            }
            if (titled) section.appendChild(title);
            // Meanings in a row with the same label ("(синоним)" over every
            // one of them) show it once.
            let previousLabel = "";
            for (const sense of result.senses) {
                section.appendChild(renderSense(sense, editable, sense.label !== previousLabel));
                previousLabel = sense.label;
            }
            box.appendChild(section);
        }
        box.scrollTop = 0;
    }

    /** Parts of speech the English thesaurus of LibreOffice abbreviates. */
    const LABEL_NAMES = /** @type {Record<string, string>} */ ({ adj: "Adjective", adv: "Adverb" });

    /**
     * A sense label as the translations know it: capitalized, abbreviations
     * written out ("adj" -> "Adjective").
     * @param {string} label
     * @returns {string}
     */
    function labelText(label) {
        return LABEL_NAMES[label.toLowerCase()] || label.charAt(0).toUpperCase() + label.slice(1);
    }

    /**
     * @param {Sense} sense
     * @param {boolean} editable
     * @param {boolean} showLabel
     * @returns {HTMLElement}
     */
    function renderSense(sense, editable, showLabel) {
        const el = document.createElement("div");
        el.className = "sense";
        if (sense.label && showLabel) {
            const label = document.createElement("div");
            label.className = "sense-label";
            label.textContent = tr(labelText(sense.label));
            el.appendChild(label);
        }
        if (sense.synonyms.length) el.appendChild(renderTerms(sense.synonyms, editable));
        if (sense.antonyms.length) {
            const caption = document.createElement("div");
            caption.className = "terms-caption";
            caption.textContent = tr("Antonyms");
            el.appendChild(caption);
            el.appendChild(renderTerms(sense.antonyms, editable));
        }
        return el;
    }

    /**
     * @param {Term[]} terms
     * @param {boolean} editable
     * @returns {HTMLElement}
     */
    function renderTerms(terms, editable) {
        const list = document.createElement("div");
        list.className = "terms";
        for (const term of terms) {
            const item = document.createElement("span");
            item.className = "term" + (editable ? "" : " term-disabled");
            item.dir = "auto";
            item.textContent = term.text;
            if (term.notes.length) {
                const note = document.createElement("span");
                note.className = "term-note";
                note.textContent = "(" + term.notes.join(", ") + ")";
                item.appendChild(note);
            }
            if (editable) {
                item.tabIndex = 0;
                item.title = tr("Click to replace the selected word");
                item.addEventListener("click", function () {
                    insertTerm(term.text);
                });
                item.addEventListener("keydown", function (e) {
                    if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        insertTerm(term.text);
                    }
                });
            }
            list.appendChild(item);
        }
        return list;
    }

    /**
     * Whether a word can be put in the document. The PDF editor tells
     * plugins that every PDF is in view mode, also with Edit PDF on, so
     * there it is known only at the click, from the selection
     * (isPdfPageText).
     * @returns {boolean}
     */
    function isEditable() {
        const info = window.Asc.plugin.info;
        return info.editorSubType === "pdf" || !info.isViewMode;
    }

    /**
     * Whether the selection in a PDF is the text of the page, not text being
     * edited. Pasted there, a word becomes a new text box on the page. The
     * page text comes with a line break after each line (CFile.copySelection
     * in sdkjs/pdf/src/file.js); text being edited, in a text box or a form
     * field, comes from the document without one.
     * @param {string} selected - as GetSelectedText gave it
     * @returns {boolean}
     */
    function isPdfPageText(selected) {
        return window.Asc.plugin.info.editorSubType === "pdf" && /\n$/.test(selected);
    }

    /**
     * Replaces the selection with a word, in the letter case of the word it
     * replaces ("Good" -> "Great"). A space that ended the selection is kept
     * after it.
     * @param {string} text
     */
    function insertTerm(text) {
        if (!isEditable()) return;
        const lang = ONLINE[state.lang] || state.lang;
        if (window.Asc.plugin.info.editorType === "cell") replaceInSheet(text, lang);
        else replaceSelectedText(text, lang);
    }

    /**
     * Pastes a word in place of the selected text: the editors other than the
     * spreadsheet one.
     * @param {string} text - the synonym
     * @param {string} lang - its language, for the letter case
     */
    function replaceSelectedText(text, lang) {
        window.Asc.plugin.executeMethod("GetSelectedText", [SELECTED_TEXT_OPTIONS], function (selected) {
            const replaced = typeof selected === "string" ? selected : "";
            if (!replaced.trim()) {
                showSelectHint();
                return;
            }
            if (isPdfPageText(replaced)) {
                showSelectHint(tr("In a PDF, a word can be replaced in text being edited: turn on “Edit PDF”, click “Edit Text” and select the word."));
                return;
            }
            const word = matchCase(replaced, text, lang) + (state.trailingSpace ? " " : "");
            if (window.Asc.plugin.info.editorType !== "slide") {
                hideSelectHint();
                window.Asc.plugin.executeMethod("PasteText", [word]);
                return;
            }
            // Cells of a table selected as a whole are "drawing": the word
            // would be pasted onto the slide as a new text box. A word selected
            // in text is "slide" or "text".
            window.Asc.plugin.executeMethod("GetSelectionType", [], function (type) {
                if (type === "drawing") {
                    showSelectHint();
                    return;
                }
                hideSelectHint();
                window.Asc.plugin.executeMethod("PasteText", [word]);
            });
        });
    }

    /**
     * What a command reads of the sheet before a word replaces anything:
     * - drawing: a drawing is selected, the word goes into its text;
     * - legacy: an editor before 9.3, which cannot tell a drawing (see below);
     * - count: the cells selected; formula: the active cell holds one (text
     *   that only begins with "=", in a cell formatted as text, is none, and
     *   GetFormula gives it as its value); text: the text of the active cell.
     * @typedef {{ drawing?: boolean, legacy?: boolean, count?: number, formula?: boolean, text?: string }} SheetSelection
     */

    /**
     * The spreadsheet editor gets the word as typed text: its PasteText never
     * finishes while a cell is being edited (the paste there does not call
     * back), and the editor then stays busy and stops answering the plugin.
     * Typed into a cell that is only selected, the word replaces the cell's
     * text and the cell stays open until Enter, as when the user types.
     *
     * Where the word goes is read with a command first. GetSelectedText
     * cannot tell: since 10.0.1 it gives the text of cells that are only
     * selected as well, the value of a formula among them, as if it were text
     * selected in a cell. GetSelectionInfo (10.0.5) could, but throws while a
     * formula is being edited, and the editor then stops with an error. The
     * command fails there instead (the sheet has no selection while a formula
     * is edited) and answers nothing, which tells that case; the text
     * selected in the formula is replaced then, after the warning if it is
     * the formula from its start. A formula in a cell that is only selected
     * is replaced whole, after the warning; several cells selected, the
     * plugin asks to select the word. The command is sent to the editor as
     * text: a comment in it breaks it.
     * @param {string} text - the synonym
     * @param {string} lang - its language, for the letter case
     */
    function replaceInSheet(text, lang) {
        window.Asc.plugin.callCommand(
            function () {
                const sheet = Api.GetActiveSheet();
                const legacy = typeof sheet.GetSelectedDrawings !== "function";
                if (!legacy && sheet.GetSelectedDrawings().length) return { drawing: true };
                const cell = sheet.GetActiveCell();
                const formula = cell.GetFormula();
                return {
                    legacy: legacy,
                    count: sheet.GetSelection().GetCount(),
                    formula: typeof formula === "string" && formula.charAt(0) === "=" && formula !== String(cell.GetValue2()),
                    text: String(cell.GetText()),
                };
            },
            false,
            false,
            function (/** @type {SheetSelection | null | undefined} */ answer) {
                const cell = answer && !answer.drawing ? answer : null;
                if (cell && !cell.legacy && (cell.count !== 1 || cell.formula)) {
                    replaceCell(cell, text, lang);
                    return;
                }
                window.Asc.plugin.executeMethod("GetSelectedText", [SELECTED_TEXT_OPTIONS], function (selected) {
                    const replaced = typeof selected === "string" ? selected : "";
                    if (!replaced.trim()) {
                        // A cell only selected, before 10.0.1, or a cell
                        // being edited with nothing selected in it.
                        if (cell) replaceCell(cell, text, lang);
                        else showSelectHint();
                        return;
                    }
                    // Not answered: a formula being edited. An editor before
                    // 9.3 answers for the cell, which tells nothing then.
                    const formula = (!answer || !!(cell && cell.legacy)) && isFormula(replaced);
                    // A formula has no letter case for the word to follow.
                    const word = (formula ? text : matchCase(replaced, text, lang)) + (state.trailingSpace ? " " : "");
                    if (formula && !isFormulaWarningOff()) {
                        showFormulaWarning("InputText", word);
                        return;
                    }
                    hideSelectHint();
                    window.Asc.plugin.executeMethod("InputText", [word, ""]);
                });
            },
        );
    }

    /**
     * Types a word in place of the whole active cell, a formula after the
     * warning. Several cells or an empty one: the plugin asks to select the
     * word.
     * @param {SheetSelection} cell
     * @param {string} text - the synonym
     * @param {string} lang - its language, for the letter case
     */
    function replaceCell(cell, text, lang) {
        if (cell.count !== 1 || (!cell.formula && !String(cell.text || "").trim())) {
            showSelectHint();
            return;
        }
        // A formula has no letter case for the word to follow.
        const word = cell.formula ? text : matchCase(String(cell.text), text, lang);
        if (cell.formula && !isFormulaWarningOff()) {
            showFormulaWarning("InputText", word);
            return;
        }
        hideSelectHint();
        window.Asc.plugin.executeMethod("InputText", [word, ""]);
    }

    // ---- the editor --------------------------------------------------------

    /**
     * @param {string} text - the selected text
     * @param {boolean} picked - selected by the user, not the value of a
     *     whole cell the editor gives for a selected one
     */
    function onSelection(text, picked) {
        if (typeof text !== "string") return;
        const word = text.replace(/\r/g, " ").trim();
        if (!word || word.length > MAX_WORD_LENGTH || word.indexOf("\n") >= 0) return;
        hideSelectHint();
        state.trailingSpace = /\s$/.test(text);
        if (word === state.shownWord) return;
        state.askOnline = !picked || !isPlainWord(word);
        searchField.setValue(word);
        search();
    }

    let started = false;

    /**
     * The Lookup button or Enter in the search field. With no word, the
     * results are cleared and the cursor goes to the search field (no key
     * is needed for that). Big Huge Thesaurus: a key typed but
     * not saved is saved and used; with none, the key field is shown as the
     * one to fill.
     */
    function lookupAsked() {
        if (!String(searchField.getValue() || "").trim()) {
            search(true);
            searchField.focus();
            return;
        }
        state.askOnline = false;
        if (state.lang === BHT_ID) {
            const typed = String(keyField.getValue() || "").trim();
            if (typed && typed !== getBhtKey()) {
                setBhtKey(typed);
                elements.bhtPanel.classList.remove("key-missing");
                hideStatus();
            }
            if (!typed) {
                showStatus(tr("Enter your API key to look words up."), false);
                markKeyField(true);
                return;
            }
        }
        search(true);
    }

    /**
     * Shows the key field as the one to fill: outlined, shaken, and with the
     * cursor when the user asked for the lookup (not for one started by the
     * selection in the document).
     * @param {boolean} focus
     */
    function markKeyField(focus) {
        const panel = elements.bhtPanel;
        panel.classList.remove("key-missing");
        // Read the layout so the shake plays again on the next click.
        void panel.offsetWidth;
        panel.classList.add("key-missing");
        if (focus) keyField.focus();
    }

    function saveKey() {
        setBhtKey(String(keyField.getValue() || "").trim());
        elements.bhtPanel.classList.remove("key-missing");
        if (state.lang === BHT_ID) setLanguage(BHT_ID, false);
    }

    function start() {
        started = true;
        state.lang = initialLanguage();
        fillLanguageList();
        languageSelect.subscribe(function (event) {
            if (event.type !== "selectbox:change") return;
            const value = String(event.detail.current || "");
            if (!value || value === state.lang) return;
            saveLanguage(value);
            setLanguage(value, true);
        });
        searchField.subscribe(function (event) {
            // A word typed is the user's own: no longer the selection's.
            if (event.type === "inputfield:input") state.askOnline = false;
            if (event.type === "inputfield:submit") lookupAsked();
        });
        onlineAllowBtn.subscribe(function (event) {
            if (event.type === "button:click") allowOnline();
        });
        searchBtn.subscribe(function (event) {
            if (event.type === "button:click") lookupAsked();
        });
        keySaveBtn.subscribe(function (event) {
            if (event.type === "button:click") saveKey();
        });
        keyField.subscribe(function (event) {
            if (event.type === "inputfield:input") elements.bhtPanel.classList.remove("key-missing");
            if (event.type === "inputfield:submit") saveKey();
        });
        downloadBtn.subscribe(function (event) {
            if (event.type !== "button:click") return;
            const lang = getLanguage(state.lang);
            if (lang) downloadLanguage(lang);
        });
        elements.removeLink.addEventListener("click", removeCurrentLanguage);
        elements.removeLink.addEventListener("keydown", function (e) {
            if (e.key === "Enter" || e.key === " ") removeCurrentLanguage();
        });

        const ready = state.storeAvailable
            ? installedLanguages().catch(function (e) {
                  console.error("Thesaurus: the dictionary storage is not available", e);
                  state.storeAvailable = false;
                  return new Set();
              })
            : Promise.resolve(new Set());
        return ready.then(function (installed) {
            state.installed = /** @type {Set<string>} */ (installed);
            fillLanguageList();
            setLanguage(state.lang, false);
        });
    }

    /** @type {Promise<void> | null} */
    let startPromise = null;

    window.Asc.plugin.init = function (text) {
        if (!startPromise) startPromise = start();
        startPromise.then(function () {
            window.Asc.plugin.executeMethod(
                "GetSelectedText",
                [SELECTED_TEXT_OPTIONS],
                function (data) {
                    // Nothing selected: the editor gives the value of the
                    // selected cell, which is not sent online by itself.
                    const picked = typeof data === "string" && !!data.trim();
                    onSelection(picked ? data : text, picked);
                },
            );
        });
    };

    window.Asc.plugin.button = function (id, windowId) {
        if (formulaWarning && windowId && windowId === formulaWarning.window.id) {
            answerFormulaWarning(id === 0);
            return;
        }
        this.executeCommand("close", "");
    };

    window.Asc.plugin.onExternalMouseUp = function () {
        const evt = document.createEvent("MouseEvents");
        evt.initMouseEvent("mouseup", true, true, window, 1, 0, 0, 0, 0, false, false, false, false, 0, null);
        document.dispatchEvent(evt);
    };

    window.Asc.plugin.onTranslate = function () {
        const elementsToTranslate = document.querySelectorAll("label.i18n, span.i18n, a.i18n");
        for (let i = 0; i < elementsToTranslate.length; i++) {
            const el = elementsToTranslate[i];
            if (el instanceof HTMLElement && el.children.length === 0 && el.textContent) {
                el.textContent = tr(el.textContent.trim());
            }
        }
        searchField.setPlaceholder(tr("Enter a word"));
        keyField.setPlaceholder(tr("API key"));
        searchBtn.setText(tr("Lookup"));
        keySaveBtn.setText(tr("Save"));
        onlineAllowBtn.setText(tr("Allow"));
        showKey(keyToggle.getAttribute("aria-pressed") === "true");
        downloadBtn.setText(tr("Download"));
        if (started) {
            fillLanguageList();
            setLanguage(state.lang, false);
        }
    };

    /**
     * @param {AscTheme} theme
     */
    window.Asc.plugin.onThemeChanged = function (theme) {
        window.Asc.plugin.onThemeChangedBase(theme);
        // The window gets no theme switch of its own.
        if (formulaWarning) formulaWarning.window.command("thesaurusTheme", theme);
        Theme.fixThemeForIE(theme);
        Theme.addStylesForComponents(theme);
        const rules =
            ".link, .link:visited, .link:hover { color: " + theme["text-normal"] + " !important; }\n" +
            ".term { color: " + theme["text-normal"] + "; }\n" +
            ".term:not(.term-disabled):hover, .term:not(.term-disabled):focus-visible { background-color: " +
            theme["highlight-button-hover"] + "; }\n" +
            ".term:not(.term-disabled):active { background-color: " + theme["highlight-button-pressed"] + "; }\n" +
            ".term-note, .result-from, #footer, .nothing-found { color: " +
            theme["text-secondary"] + "; }\n" +
            "#footer { border-top-color: " + theme["border-regular-control"] + "; }\n" +
            ".key-toggle { color: " + theme["text-secondary"] + "; }\n" +
            ".key-toggle:hover { color: " + theme["text-normal"] + "; }\n";
        let style = document.getElementById("pluginStyles");
        if (!style) {
            style = document.createElement("style");
            style.id = "pluginStyles";
            document.head.appendChild(style);
        }
        style.textContent = rules;
        document.body.classList.remove("theme-dark", "theme-light");
        document.body.classList.add("theme-" + (theme.type || "light"));
    };
})(window);
