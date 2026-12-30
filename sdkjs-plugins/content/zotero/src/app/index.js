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

/// <reference path="../shared/types-global.js" />
/// <reference path="./zotero/types.js" />

/** @typedef {import("@onlyoffice/doceditor-plugin-types").AscTheme} AscTheme */
/** @typedef {import("@shared/keyboard-shortcut").KeyboardShortcut} KeyboardShortcut */

import { Theme } from "@shared/theme";
import { Router } from "@shared/router";
import { ZoteroSdk } from "./zotero";
import { SettingsPage, isReformattingNeeded } from "@shared/pages/settings";
import { ShortcutSettings } from "@shared/pages/shortcut-settings";
import { AutoUpdateSettings } from "./pages/auto-update-settings";
import { RepairBrokenCitationsButton } from "./pages/repair-broken-citations";
import { LoginPage } from "./pages/login";
import { translate, CursorService } from "./services";
import { CitationService } from "@shared/services/citation-service";
import { FieldCitationDocument } from "./document/field-citation-document";
import { ZoteroLibrary } from "./zotero/zotero-library";
import { ZoteroBibliographyEditor } from "./zotero/zotero-bibliography-editor";
import { ZoteroDocumentPreferences } from "./zotero/zotero-document-preferences";
import { ZoteroFieldRecovery } from "./zotero/zotero-field-recovery";
import { CitedItemKeys } from "@shared/item-keys";
import { SelectCitationsComponent } from "@shared/ui/select-citation";
import { PaneDivider, SearchFilterComponents } from "./ui";
import { SourceSearch } from "./source-search";
import { Button, Loader } from "@shared/components";
import { EditCitationMenuItem } from "@shared/ui/edit-citation-menu-item";
import { CitationShortcut } from "@shared/ui/citation-shortcut";
import { InsertCitationButton } from "@shared/ui/insert-citation-button";
import { repeatCancelledCommands } from "@shared/document/pending-changes";
import { focusPanel } from "@shared/ui/focus-panel";
import { AutoUpdatePreferences } from "./auto-update-preferences";

import "@shared/components.css";
import "../styles.css";

(function () {
    const displayNoneClass = "hidden";

    /** @type {Router} */
    let router;
    /** @type {ZoteroSdk} */
    let sdk;

    /** @type {SettingsPage} */
    let settings;

    /** @type {CitationService} */
    let citationService;
    /** @type {FieldCitationDocument} */
    let citationDocument;
    /** @type {ZoteroDocumentPreferences} */
    let documentPreferences;
    /** @type {ZoteroFieldRecovery} */
    let fieldRecovery;

    let bInProgress = false;

    /**
     * Items already cited in the document, so that the search results can put
     * them on top of the list.
     * @type {CitedItemKeys}
     */
    let citedItems;

    /** @type {SearchFilterComponents} */
    let searchFilter;
    /** @type {SelectCitationsComponent} */
    let selectCitation;
    /** @type {SourceSearch} */
    let sourceSearch;
    /** @type {Button} */
    let saveAsTextBtn;
    /** @type {InsertCitationButton} */
    let insertLinkBtn;
    /** @type {Button} */
    let openSettingsBtn;
    /** @type {Button} */
    let insertBibBtn;
    /** @type {Button} */
    let refreshBtn;
    const libLoader = new Loader("libLoader", translate("Loading..."));
    /** @type {Object.<string, HTMLElement | HTMLInputElement>} */
    let elements = {};
    function initElements() {
        const error = document.getElementById("errorWrapper");
        if (!error) {
            throw new Error("errorWrapper not found");
        }

        const mainState = document.getElementById("mainState");
        if (!mainState) {
            throw new Error("mainState not found");
        }

        const selectedList = document.getElementById("selectedList");
        if (!selectedList) {
            throw new Error("selectedList not found");
        }
        new PaneDivider(selectedList, "zoteroSelected-", "before");

        searchFilter = new SearchFilterComponents(function (groupId) {
            return sdk.getCollections(groupId);
        });
        selectCitation = new SelectCitationsComponent(
            displayNoneClass,
            () => sourceSearch.loadMore(),
            shouldLoadMore
        );
        saveAsTextBtn = new Button("saveAsTextBtn", {
            variant: "secondary",
        });
        insertLinkBtn = new InsertCitationButton("insertLinkBtn", isCitationAtCursor);
        openSettingsBtn = new Button("settingsBtn", {
            variant: "icon-only",
            size: "small",
        });
        insertBibBtn = new Button("insertBibBtn", {
            variant: "secondary",
        });
        refreshBtn = new Button("refreshBtn", {
            variant: "icon-only",
            size: "small",
        });
        elements = {
            error: error,
            mainState: mainState,
        };
    }

    window.Asc.plugin.init = function () {
        repeatCancelledCommands();
        Loader.show();
        initElements();

        router = new Router();
        sdk = new ZoteroSdk();
        sourceSearch = new SourceSearch(sdk, selectCitation, {
            getUsedItemKeys: getUsedItemKeys,
            isTagSearchOn: () => searchFilter.isTagSearchOn(),
            onLoading: (isLoading) => (isLoading ? libLoader.show() : libLoader.hide()),
            onError: (error) => showError(translate(error.message)),
        });
        const loginPage = new LoginPage(router, sdk);
        const citationShortcut = new CitationShortcut(
            isCitationAtCursor,
            editCitationAtCursor,
            openSearch,
        );
        /** @param {KeyboardShortcut | null} shortcut */
        const setCitationShortcut = (shortcut) => {
            citationShortcut.set(shortcut);
            insertLinkBtn.setTooltip(shortcut ? shortcut.label : "");
        };
        const shortcutSettings = new ShortcutSettings("zoteroCitationShortcut", setCitationShortcut);
        settings = new SettingsPage(router, displayNoneClass, {
            styleKey: "zoteroStyleId",
            styleCopyKey: "zoteroLastStyleCopy",
            linkCitationsKey: "zoteroLinkCitations",
            sections: [new AutoUpdateSettings(), shortcutSettings],
        });
        citationDocument = new FieldCitationDocument();
        citedItems = new CitedItemKeys(citationDocument);
        citationService = new CitationService({
            name: "Zotero",
            document: citationDocument,
            localesManager: settings.getLocalesManager(),
            cslStylesManager: settings.getStyleManager(),
            abbreviationsManager: settings.getAbbreviationsManager(),
            shouldLinkCitations: () => settings.shouldLinkCitations(),
            library: new ZoteroLibrary(sdk, settings.getStyleManager()),
            bibliographyEditor: new ZoteroBibliographyEditor(sdk),
        });
        documentPreferences = new ZoteroDocumentPreferences(settings.getLocalesManager());
        fieldRecovery = new ZoteroFieldRecovery(citationDocument, documentPreferences);
        let isInit = false;

        addEventListeners();

        loginPage
            .init()
            .onOpen(function () {
                Loader.hide();
            })
            .onChangeState(function (apis) {
                settings.setDesktopApiAvailable(apis.desktop);
                settings.setRestApiAvailable(apis.online);
            })
            .onAuthorized(function (apis) {
                Loader.show();

                let loadGroupsPromise = loadGroups().catch((e) => {
                    console.error(e);
                    // The user library is there without them.
                    searchFilter.addGroups([]);
                    showError(translate("An error occurred while loading library groups. Try restarting the plugin."));
                });

                if (isInit) {
                    return loadGroupsPromise.then(showSources).finally(function () {
                        Loader.hide();
                    });
                }
                openSearch();

                let initSettingsPromise = loadDocumentPreferences()
                    .catch((e) => console.error("Failed to read document prefs:", e))
                    .then(() => settings.init())
                    .catch((e) => {
                        console.error(e);
                        showError(translate("An error occurred while loading settings. Try restarting the plugin."));
                        settings.show();
                    });

                Promise.all([loadGroupsPromise, initSettingsPromise]).then(function () {
                    Loader.hide();
                    isInit = true;
                    return showSources();
                }).finally(function () {
                    Loader.hide();
                });
            });

        window.Asc.plugin.onTranslate = applyTranslations;
        
        getEditorVersion().then((editorVersion) => {
            window.Asc.scope.editorVersion = editorVersion; // 9003000
            new EditCitationMenuItem(isCitationAtCursor, editCitationAtCursor);
            setCitationShortcut(shortcutSettings.getSaved());
        }).catch((e) => {
            console.error(e);
        });
        
    };

    /**
     * Takes up the style, language and note type of the document, as Zotero
     * in Word left them, and says so when the document's style cannot be had.
     * @returns {Promise<void>}
     */
    async function loadDocumentPreferences() {
        const result = await documentPreferences.load(settings.getStyleManager());
        if (result.unavailableStyle) {
            citationService.showWarningMessage(
                "The citation style of this document is not available. Your current style is used instead.",
            );
        }
    }

    /**
     * Writes the style, language and note type in use into the document, for
     * Zotero in Word.
     * @returns {Promise<void>}
     */
    function saveDocumentPreferences() {
        const locale = settings.getLocalesManager().getLastUsedLanguage() || "en-US";
        return documentPreferences.save(settings.getStyleManager(), locale);
    }

    /**
     * Loads the document's preferences again if they changed since the
     * plugin last read or wrote them, as Undo and Redo change them: the
     * document's style is the one its citations are in. A document without
     * them keeps the plugin's.
     * @returns {Promise<void>}
     */
    async function followDocumentPreferences() {
        try {
            const changed = await documentPreferences.haveChanged();
            if (changed) {
                await loadDocumentPreferences();
                await settings.loadSavedSettings();
            }
        } catch (e) {
            console.error("Failed to read document prefs:", e);
        }
    }

    /** @returns {Promise<Set<string>>} */
    function getUsedItemKeys() {
        if (bInProgress) {
            // A document action owns the editor: reading the fields would have
            // to wait for it, and the search results must not wait for a sort
            // hint. Read them once the action is over.
            return Promise.resolve(citedItems.known);
        }
        return citedItems.read();
    }

    /**
     * Shows the sources of the chosen libraries and collections, those found
     * by the text in the search field if there is one.
     * @returns {Promise<void>}
     */
    async function showSources() {
        const places = await searchFilter.getPlaces();
        await sourceSearch.run(searchFilter.getText(), places);
    }

    /** @returns {Promise<UserGroupInfo[]>} */
    function loadGroups() {
        return sdk
            .getUserGroups()
            .then(function (/** @type {Array<UserGroupInfo>} */ groups) {
                searchFilter.clearGroups();
                sourceSearch.clear();
                searchFilter.addGroups(groups);
                return groups;
            });
    }

    function addEventListeners() {
        selectCitation.subscribe((/** @type {number} */ count) => insertLinkBtn.setSelectedCount(count));

        // The user has moved on from what the error was about.
        searchFilter.onChange(function () {
            showError(false);
        });
        searchFilter.subscribe(function () {
            if (elements.mainState.classList.contains(displayNoneClass)) {
                return;
            }
            showSources().catch((e) => console.error(e));
        });
        // The list grows with the panel, and when the collections make way.
        const docsHolder = document.getElementById("docsHolder");
        if (docsHolder && typeof ResizeObserver === "function") {
            new ResizeObserver(() => sourceSearch.fill()).observe(docsHolder);
        }

        refreshBtn.subscribe(async function (event) {
            if (event.type !== "button:click") {
                return;
            }
            await followDocumentPreferences();
            if (!settings.getLastUsedStyleId()) {
                showError(translate("Style is not selected"));
                return;
            }
            if (!settings.getLocale()) {
                showError(translate("Language is not selected"));
                return;
            }

            // Zotero's "Refresh" brings back the fields of a document it
            // converted for another word processor, and so does ours.
            if (await fieldRecovery.isTransferDocument()) {
                await importTransferDocument();
            }

            // Re-reading the items from Zotero is one queued request per
            // cited item and can take a while, so it happens before the
            // document is locked; the lock then covers only the update.
            insertBibBtn.disable();
            refreshBtn.disable();
            insertLinkBtn.lock();
            const updatingText = "Zotero (" + translate("Updating citations") + ")";
            Loader.setText(updatingText);
            Loader.setProgress(0);
            Loader.show();
            try {
                await citationService.prefetchCitedItems(function (progress) {
                    Loader.setProgress(progress.completed / progress.total);
                    Loader.setText(
                        "Zotero (" +
                            translate("Updating citations") +
                            " " +
                            progress.completed +
                            "/" +
                            progress.total +
                            ")",
                    );
                });
            } catch (error) {
                // The refresh below fetches what is missing itself.
                console.error(error);
            }
            Loader.setProgress(null);
            Loader.setText(updatingText);

            await onStartAction(true, updatingText);

            let updateFn = citationService.updateCslItems.bind(
                citationService,
                false,
                { refreshItems: true }
            );
            
            const styleManager = settings.getStyleManager();
            if (styleManager.getLastUsedFormat() === "note") {
                // this way, because "SelectAddinField" does not work with notes
                updateFn = citationService.updateCslItemsInNotes.bind(
                    citationService,
                    styleManager.getLastUsedNotesStyle(),
                    { refreshItems: true }
                );
            }

            updateFn()
                .catch(function (error) {
                    console.error(error);
                    let message = translate("Failed to refresh");
                    if (typeof error === "string") {
                        message += ". " + translate(error);
                    }
                    showError(message);
                })
                .finally(async function () {
                    // Within the action, so that one undo takes it back
                    // together with the citations.
                    await citationService.updateCitationLinks();
                    await saveDocumentPreferences();
                    await onEndAction(false, "Zotero (" + translate("Updating citations") + ")");
                    Loader.hide();
                    Loader.setText(translate("Loading..."));
                });
        });

        insertBibBtn.subscribe(async (event) => {
            if (event.type !== "button:click") {
                return;
            }
            await followDocumentPreferences();
            if (!settings.getLastUsedStyleId()) {
                showError(translate("Style is not selected"));
                return;
            }
            if (!settings.getLocale()) {
                showError(translate("Language is not selected"));
                return;
            }
            await onStartAction(false, "Zotero (" + translate("Inserting bibliography") + ")");
            /** @type {string} */
            let addedFieldId = "";
            let isNewBibliography = false;

            citationService
                .insertBibliography()
                .then(function (result) {
                    addedFieldId = result.id;
                    isNewBibliography = result.isNew;
                })
                .catch(function (error) {
                    console.error(error);
                    citationService.showWarningMessage("Failed to insert bibliography");

                    if (typeof error === "string") {
                        let message = translate(error);
                        showError(message);
                    }
                })
                .finally(async function () {
                    await citationService.updateCitationLinks();
                    if (addedFieldId) {
                        await citationService.moveCursorOutside(addedFieldId);
                        // Writing goes on below a new bibliography; an
                        // updated one is left as it stood.
                        const editorVersion = window.Asc.scope.editorVersion;
                        if (isNewBibliography && editorVersion && editorVersion >= 10000000) {
                            await citationDocument.fields.addParagraphAfterCursor();
                        }
                    }
                    await saveDocumentPreferences();
                    await onEndAction(false, "Zotero (" + translate("Inserting bibliography") + ")");
                });
        });

        insertLinkBtn.subscribe(async (event) => {
            if (event.type !== "button:click") {
                return;
            }
            if (!selectCitation.count()) {
                // The second click of a double one opens no second window.
                insertLinkBtn.lock();
                await editCitationAtCursor().finally(() => insertLinkBtn.unlock());
                return;
            }
            await followDocumentPreferences();
            if (!settings.getLastUsedStyleId()) {
                showError(translate("Style is not selected"));
                return;
            }
            if (!settings.getLocale()) {
                showError(translate("Language is not selected"));
                return;
            }
            await onStartAction(true, "Zotero (" + translate("Inserting citation") + ")");
            const items = selectCitation.getSelectedItems();
            let bHasNotes = false;

            const current = await citationService.getCurrent();
            if (current && current.kind === "bibliography") {
                // Nothing is inserted, so the chosen sources stay selected.
                citationService.showWarningMessage("Citations cannot be inserted into the bibliography. Place the cursor outside it.");
                await onEndAction(false, "Zotero (" + translate("Inserting citation") + ")");
                return;
            }
            if (current && current.kind === "citation" && !current.data) {
                // Nothing is added, so the chosen sources stay selected.
                citationService.showWarningMessage("A citation in this document is corrupted and cannot be processed. Please remove or replace it.");
                await onEndAction(false, "Zotero (" + translate("Inserting citation") + ")");
                return;
            }
            if (current && current.kind === "citation") {
                const citation = current;
                // Taken before the sources are added to the citation.
                const idsInDocument = citationService.getCitationItemIds(citation.data);
                return citationService.insertSelectedCitationsToCurrent(items, citation)
                    .then((data) => {
                        selectCitation.removeItems(Object.keys(items));
                        return showEditCitationWindow(citation, data, idsInDocument);
                    })
                    .then((bSuccess) => {
                        if (bSuccess) {
                            citationService.showSuccessMessage("Citation has been updated successfully");
                        }
                    })
                    .finally(async () => {
                        onEndAction(false, "Zotero (" + translate("Inserting citation") + ")");
                    });
            }

            /** @type {string | null} */
            let insertedId = null;
            return citationService.insertSelectedCitations(items)
                .then(function (inserted) {
                    bHasNotes = inserted.hasNotes;
                    insertedId = inserted.id;
                    selectCitation.removeItems(Object.keys(items));
                    const updateOptions = {
                        skipCitations:
                            !AutoUpdatePreferences.shouldUpdateCitations(),
                        skipBibliography:
                            !AutoUpdatePreferences.shouldUpdateBibliography(),
                        insertedCitationID: inserted.citationID,
                        keepFormatting: true,
                    };
                    // By the style, not by the note made: a citation put
                    // into a note that is already there makes none.
                    const bIsNotesFormat =
                        settings.getStyleManager().getLastUsedFormat() === "note";
                    if (bIsNotesFormat) {
                        return citationService.updateCslItems(false, updateOptions);
                    }
                    return citationService.updateCslItems(undefined, updateOptions);
                })
                .catch(function (error) {
                    console.error(error);
                    let message = translate("Failed to insert citation");
                    if (typeof error === "string") {
                        message += ". " + translate(error);
                    }
                    showError(message);
                })
                .finally(async () => {
                    await citationService.updateCitationLinks();
                    await saveDocumentPreferences();
                    if (bHasNotes && insertedId) {
                        // The update took the cursor away, and not every
                        // editor puts it back when the action ends.
                        await citationDocument.fields.selectNoteReference(insertedId);
                    }
                    await onEndAction(false, "Zotero (" + translate("Inserting citation") + ")");
                    if (bHasNotes) {
                        await citationDocument.fields.moveCursorRight();
                    } else if (insertedId) {
                        await citationService.moveCursorOutside(insertedId);
                    }
                });
        });

        openSettingsBtn.subscribe(async function (event) {
            if (event.type !== "button:click") {
                return;
            }
            await followDocumentPreferences();
            settings.show();
        });

        saveAsTextBtn.subscribe(async (event) => {
            if (event.type !== "button:click") {
                return;
            }
            await onStartAction(false, "Zotero (" + translate("Saving as text") + ")");
            try {
                await citationService.saveAsText();
            } finally {
                await onEndAction(false, "Zotero (" + translate("Saving as text") + ")");
            }
        });

        new RepairBrokenCitationsButton(citationService, async function () {
            const repairingText = "Zotero (" + translate("Updating citations") + ")";
            // One action, so that one undo takes back the repaired fields
            // together with the update that gives them their text.
            await onStartAction(true, repairingText);
            try {
                const result = await fieldRecovery.repairBrokenCitations();
                if (result.repaired > 0) {
                    // A repaired field has the text it had, a bibliography
                    // none: they are formatted as on a refresh, from the
                    // data the document holds.
                    const styleManager = settings.getStyleManager();
                    if (styleManager.getLastUsedFormat() === "note") {
                        await citationService.updateCslItemsInNotes(
                            styleManager.getLastUsedNotesStyle(),
                        );
                    } else {
                        await citationService.updateCslItems(false);
                    }
                    await citationService.updateCitationLinks();
                }
                return result;
            } finally {
                await onEndAction(false, repairingText);
            }
        });

        settings.onChangeState(async function (newState, oldState) {
            const bReformat = isReformattingNeeded(newState, oldState);
            const bLinksToggled = newState.linkCitations !== oldState.linkCitations;
            if (!bReformat && !bLinksToggled) {
                return;
            }

            // Zotero leaves the citations edited by hand as they are; asked
            // here, the new settings reach them too.
            const manualEdits = bReformat ? await citationService.countManualEdits() : 0;
            const options = {
                discardManualEdits:
                    manualEdits > 0 &&
                    (await citationService.confirmDiscardManualEdits(manualEdits)),
            };

            // The settings page is closed by now, while every citation of
            // the document is formatted anew, which can take a while.
            Loader.setText("Zotero (" + translate("Updating citations") + ")");
            Loader.show();
            await onStartAction(
                true,
                "Zotero (" + translate("Updating citations") + ")",
            );

            let updateFn = citationService.updateCslItems.bind(
                citationService,
                true,
                options,
            );

            if ([newState.styleFormat, oldState.styleFormat].includes("note")) {
                if (newState.styleFormat !== oldState.styleFormat) {
                    if (newState.styleFormat === "note") {
                        updateFn =
                            citationService.switchingBetweenNotesAndText.bind(
                                citationService,
                                newState.notesStyle,
                                undefined,
                                options,
                            );
                    } else {
                        updateFn =
                            citationService.switchingBetweenNotesAndText.bind(
                                citationService,
                                undefined,
                                undefined,
                                options,
                            );
                    }
                } else if (newState.notesStyle !== oldState.notesStyle) {
                    updateFn = citationService.convertNotesStyle.bind(
                        citationService,
                        newState.notesStyle,
                        undefined,
                        options,
                    );
                } else {
                    updateFn = citationService.updateCslItems.bind(
                        citationService,
                        true,
                        options,
                    );
                }
            }

            // Updating the links keeps those the document has, so they are
            // taken out here.
            if (bLinksToggled && !newState.linkCitations) {
                await citationService.unlinkCitations();
            }

            (bReformat ? updateFn() : Promise.resolve())
                .catch(function (error) {
                    console.error(error);
                    let message = translate("Failed to refresh");
                    if (typeof error === "string") {
                        message += ". " + translate(error);
                    }
                    showError(message);
                })
                .finally(async function () {
                    await citationService.updateCitationLinks();
                    if (bReformat) await saveDocumentPreferences();
                    await onEndAction(
                        false,
                        "Zotero (" + translate("Updating citations") + ")",
                    );
                    Loader.hide();
                    Loader.setText(translate("Loading..."));
                });
        });
    }

    /**
     * @param {AscTheme} theme - The new theme of the SDK.
     */
    Asc.plugin.onThemeChanged = function (theme) {
        window.Asc.plugin.onThemeChangedBase(theme);
        Theme.fixThemeForIE(theme);
        Theme.addStylesForComponents(theme);
        let rules = "";
        rules +=
            ".link:not(:focus-visible), .link:visited:not(:focus-visible), .link:hover:not(:focus-visible) { color : " +
            window.Asc.plugin.theme["text-normal"] +
            " !important;}\n";
        rules +=
            ".doc { border-color: " +
            theme["border-regular-control"] +
            "; background-color: " +
            theme["background-normal"] +
            "; }\n";
        rules +=
            ".categories-chip { background-color: " +
            theme["highlight-button-hover"] +
            "; }\n";
        rules +=
            ".pane-divider:focus-visible { outline: 1px solid " +
            theme["border-control-focus"] +
            "; }\n";
        rules +=
            ".pane-divider { border-color: " +
            theme["border-regular-control"] +
            "; }\n";
        rules +=
            ".pane-divider::before { color: " +
            theme["text-secondary"] +
            "; }\n";
        rules +=
            ".pane-divider:hover::before, .pane-divider:active::before { color: " +
            theme["border-control-focus"] +
            "; }\n";
        rules +=
            ".scrollThumb { box-shadow: 0 0 8px 8px " +
            theme["highlight-button-hover"] +
            " inset; }\n";
        rules +=
            ".scrollThumb:active, .scrollThumb.scrolling { box-shadow: 0 0 8px 8px " +
            theme["canvas-scroll-thumb-pressed"] +
            " inset; }\n";
        rules +=
            ".scrollThumb:hover { box-shadow: 0 0 8px 8px " +
            theme["canvas-scroll-thumb-hover"] +
            " inset; }\n";
        // Rules of their own: a browser that does not know the scrollbar's
        // selector drops the whole rule it is in.
        const treeThumb = ".categories .tree-view::-webkit-scrollbar-thumb";
        rules +=
            treeThumb +
            " { box-shadow: 0 0 8px 8px " +
            theme["highlight-button-hover"] +
            " inset; }\n";
        rules +=
            treeThumb +
            ":hover { box-shadow: 0 0 8px 8px " +
            theme["canvas-scroll-thumb-hover"] +
            " inset; }\n";
        rules +=
            treeThumb +
            ":active { box-shadow: 0 0 8px 8px " +
            theme["canvas-scroll-thumb-pressed"] +
            " inset; }\n";
        if (
            ["theme-white", "theme-night"].indexOf(theme.name) !== -1 ||
            ["theme-white", "theme-night"].indexOf(theme.Name) !== -1
        ) {
            rules += ".doc { border-radius: 4px; }\n";
        }

        let styleTheme = document.getElementById("pluginStyles");
        if (!styleTheme) {
            styleTheme = document.createElement("style");
            styleTheme.id = "pluginStyles";
            styleTheme.innerHTML = rules;
            document.getElementsByTagName("head")[0].appendChild(styleTheme);
        } else {
            styleTheme.innerHTML = rules;
        }

        const themeType = theme.type || "light";
        const body = document.body;
        body.classList.remove("theme-dark");
        body.classList.remove("theme-light");
        body.classList.add("theme-" + themeType);
    };

    function applyTranslations() {
        searchFilter.translate();
        let elements = document.getElementsByClassName("i18n");

        for (let i = 0; i < elements.length; i++) {
            let el = elements[i];
            if (el instanceof HTMLElement === false) continue;

            ["placeholder", "title"].forEach((attr) => {
                if (el.hasAttribute(attr)) {
                    el.setAttribute(
                        attr,
                        translate(el.getAttribute(attr) || ""),
                    );
                }
            });

            const translated = translate(
                el.innerText.trim().replace(/\s+/g, " "),
            );
            if (translated) el.innerText = translated;
        }
    }

    /**
     * @param {string|boolean} message
     */
    function showError(message) {
        if (message && typeof message === "string") {
            let m = translate("");
            elements.error.classList.remove(displayNoneClass);
            elements.error.textContent = message;
            setTimeout(function () {
                window.onclick = function () {
                    showError(false);
                };
            }, 100);
        } else {
            elements.error.classList.add(displayNoneClass);
            elements.error.textContent = "";
            window.onclick = null;
        }
    }

    /**
     * Turns the links of a document Zotero converted for moving it between
     * word processors back into fields and takes up the style and the
     * language the document was written with.
     * @returns {Promise<void>}
     */
    async function importTransferDocument() {
        const importingText = "Zotero (" + translate("Updating citations") + ")";
        // The document changes too much for the selection to be kept.
        await onStartAction(false, importingText);
        try {
            const result = await fieldRecovery.importTransferDocument(
                settings.getStyleManager()
            );
            if (result.unavailableStyle) {
                citationService.showWarningMessage(
                    "The citation style of this document is not available. Your current style is used instead.",
                );
            }
            if (result.failed) {
                console.error(
                    result.failed + " transferred citation(s) could not be imported"
                );
            }
            if (result.hasPreferences) {
                await settings.loadSavedSettings();
            }
        } catch (error) {
            console.error(error);
        } finally {
            await onEndAction(false, importingText);
        }
    }

    /**
     * @param {boolean} keepSelection
     * @param {string} [preloaderMessage]
     */
    async function onStartAction(keepSelection, preloaderMessage) {
        bInProgress = true;
        insertBibBtn.disable();
        refreshBtn.disable();
        insertLinkBtn.lock();
        openSettingsBtn.disable();
        saveAsTextBtn.disable();
        settings.lock();

        const editorVersion = window.Asc.scope.editorVersion;
        if (editorVersion && editorVersion < 9004000) {
            // @ts-ignore
            window._cursorPosition = await CursorService.getCursorPosition();
        } else {
            await new Promise(resolve => {
                Asc.plugin.executeMethod("StartAction", ["GroupActions", { "lockScroll" : true, "keepSelection" : keepSelection }], resolve);
            });
        }
        /*if (preloaderMessage) {
            await new Promise(resolve => {
                Asc.plugin.executeMethod("StartAction", ["Info", preloaderMessage], function(returnValue){
                    resolve(returnValue);
                });
            });
        }*/
    }

    /**
     * @param {boolean} scrollToTarget
     * @param {string} [preloaderMessage]
     */
    async function onEndAction(scrollToTarget, preloaderMessage) {
        bInProgress = false;
        citedItems.invalidate();
        insertBibBtn.enable();
        refreshBtn.enable();
        insertLinkBtn.unlock();
        openSettingsBtn.enable();
        saveAsTextBtn.enable();
        settings.unlock();
        
        const editorVersion = window.Asc.scope.editorVersion;
        if (editorVersion && editorVersion < 9004000) {
            // @ts-ignore
            await CursorService.setCursorPosition(window._cursorPosition || 0);
        } else {
            await new Promise(resolve => {
                Asc.plugin.executeMethod("EndAction", ["GroupActions", { "scrollToTarget" : scrollToTarget }], resolve);
            });
        }
        /*if (preloaderMessage) {
            await new Promise(resolve => {
                Asc.plugin.executeMethod("EndAction", ["Info", preloaderMessage], function(returnValue){
                    resolve(returnValue);
                });
            });
        }*/
    }

    /**
     * @param {HTMLElement} holder
     * @returns {boolean}
     */
    function shouldLoadMore(holder) {
        if (router.getRoute() != "main") return false;
        // A pixel of slack: native scrolling can stop a fraction short of
        // the end at some zoom levels.
        if (holder.scrollTop + holder.clientHeight < holder.scrollHeight - 1) {
            return false;
        }
        return sourceSearch.hasMore();
    }

    async function getEditorVersion() {
        try {
            let version = await new Promise(resolve => {
                Asc.plugin.executeMethod("GetVersion", [], resolve);
            });
            if ("develop" == version)
                version = "99.99.99";

            let arrVer = version.split(".");
            while (3 > arrVer.length)
                arrVer.push("0");

            return 1000000 * parseInt(arrVer[0]) +  1000 * parseInt(arrVer[1]) + parseInt(arrVer[2]);
        } catch (error) {
            console.error(error);
            return 99_999_999;
        }
		
	}

    /** @returns {Promise<boolean>} */
    async function isCitationAtCursor() {
        // A document action owns the editor: nobody waits for it.
        if (bInProgress) return false;
        const current = await citationService.getCurrent();
        return !!current && current.kind === "citation";
    }

    async function editCitationAtCursor() {
        await followDocumentPreferences();
        const current = await citationService.getCurrent();
        await onStartAction(false, "Zotero (" + translate("Updating citations") + ")");
        try {
            await showEditCitationWindow(current);
        } finally {
            await onEndAction(false, "Zotero (" + translate("Updating citations") + ")");
        }
    }

    /** Opens the panel with the cursor in the search field. */
    async function openSearch() {
        // A document action owns the editor: the panel does not get in its way.
        if (bInProgress) return;
        if (router.getRoute() === "settings") settings.closeIfUnchanged();
        await focusPanel();
        if (router.getRoute() === "main") searchFilter.focus();
    }

    /**
     * @param {import("@shared/document/citation-document").DocCitation | import("@shared/document/citation-document").DocBibliography | null} current
     *  - the citation at the cursor
     * @param {CitationData | null} [data] - its data with sources just added, if
     *  other than the stored data
     * @param {Array<string>} [idsInDocument]
     * @returns {Promise<boolean>}
     */
    async function showEditCitationWindow(current, data, idsInDocument) {
        // A citation of an old version of the plugin is not edited.
        if (!current || current.kind !== "citation" || current.legacy) {
            citationService.showWarningMessage("No Zotero citation found at the cursor. Please click directly on a citation to edit it.");
            return false;
        }
        if (!current.data) {
            citationService.showWarningMessage("A citation in this document is corrupted and cannot be processed. Please remove or replace it.");
            return false;
        }
        const idsBeforeEdit = idsInDocument || citationService.getCitationItemIds(current.data);
        const updatedField = await citationService.showEditCitationWindow(data || current.data, !!data);
        if (!updatedField) {
            return false;
        }
        const idsAfterEdit = (updatedField.citationItems || []).map(
            (/** @type {{id: string|number}} */ item) => String(item.id)
        );
        const bItemsChanged =
            idsBeforeEdit.join("\u0000") !==
            idsAfterEdit.join("\u0000");

        let updateFn = citationService.updateItem.bind(
            citationService,
            current,
            updatedField
        );

        const styleManager = settings.getStyleManager();
        const bIsNotesFormat = styleManager.getLastUsedFormat() === "note";
        if (bIsNotesFormat) {
            // this way, because "SelectAddinField" does not work with notes
            updateFn = citationService.updateItem.bind(
                citationService,
                current,
                updatedField,
                styleManager.getLastUsedNotesStyle()
            );
        }

        return updateFn()
            .then(() => {
                if (!bItemsChanged) {
                    return;
                }
                const updateOptions = {
                    skipCitations:
                        !AutoUpdatePreferences.shouldUpdateCitations(),
                    skipBibliography:
                        !AutoUpdatePreferences.shouldUpdateBibliography(),
                    keepFormatting: true,
                };
                return citationService.updateCslItems(
                    bIsNotesFormat ? false : undefined,
                    updateOptions
                );
            })
            .then(() => citationService.updateCitationLinks())
            .then(() => {
                citationService.moveCursorOutside(current.id);
                return true;
            })
            .catch(function (error) {
                console.error(error);
                let message = translate("Failed to insert citation");
                if (typeof error === "string") {
                    message += ". " + translate(error);
                }
                showError(message);
                return false;
            });
    }
})();
