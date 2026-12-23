(function (window, undefined) {
    window.Asc.plugin.init = function () {
        // Creates the tab with a button on the toolbar
        this.executeMethod("AddToolbarMenuItem", [getToolbarItems()]);

        // What happens when you click the button: open the options window
        this.attachToolbarMenuClickEvent("insertNumberedEquation", function () {
            openOptionsWindow();
        });

        // Settings button: open the settings window
        this.attachToolbarMenuClickEvent("numberedEquationSettings", function () {
            openSettingsWindow();
        });

        // Context menu: "Show bookmarks" item. The editor waits for one AddContextMenuItem answer from each
        // plugin before showing the menu, so it is always sent
        this.attachEvent("onContextMenuShow", function () {
            window.Asc.plugin.executeMethod("AddContextMenuItem", [
                {
                    guid: window.Asc.plugin.info.guid,
                    items: [{ id: "showBookmarks", text: "Show bookmarks" }],
                },
            ]);
        });

        this.attachContextMenuClickEvent("showBookmarks", function () {
            openBookmarksWindow();
        });
    };

    //#region: Bookmarks window (context menu "Show bookmarks"); bookmarks.js does the search itself

    let bookmarksWindow = null;

    function openBookmarksWindow() {
        if (bookmarksWindow) {
            bookmarksWindow.activate();
            return;
        }

        bookmarksWindow = new window.Asc.PluginWindow();

        // OK, Enter or Esc in bookmarks.js
        bookmarksWindow.attachEvent("close", function () {
            closeBookmarksWindow();
        });

        bookmarksWindow.show({
            url: "bookmarks.html",
            description: "Bookmarks",
            isVisual: true,
            isModal: true,
            EditorsSupport: ["word"],
            size: [360, 120],
            buttons: [],
        });
    }

    function closeBookmarksWindow() {
        if (!bookmarksWindow) return;
        bookmarksWindow.close();
        bookmarksWindow = null;
    }

    //#endregion

    //#region: Options window

    let optionsWindow = null;

    function openOptionsWindow() {
        if (optionsWindow) {
            optionsWindow.activate();
            return;
        }

        optionsWindow = new window.Asc.PluginWindow();

        // Messages sent by options.js (sendToPlugin)
        optionsWindow.attachEvent("insert", function (options) {
            closeOptionsWindow();
            insertEquation(options);
        });
        optionsWindow.attachEvent("cancel", function () {
            closeOptionsWindow();
        });

        optionsWindow.show({
            url: "options.html",
            description: "Insert numbered equation",
            isVisual: true,
            isModal: true,
            EditorsSupport: ["word"],
            size: [360, 275],
            buttons: [],
        });
    }

    function closeOptionsWindow() {
        if (!optionsWindow) return;
        optionsWindow.close();
        optionsWindow = null;
    }

    //#endregion
    //#region: Settings window

    let settingsWindow = null;

    function openSettingsWindow() {
        if (settingsWindow) {
            settingsWindow.activate();
            return;
        }

        settingsWindow = new window.Asc.PluginWindow();

        // Messages sent by settings.js (sendToPlugin). settings.js saves the settings itself.
        settingsWindow.attachEvent("save", function () {
            closeSettingsWindow();
        });
        settingsWindow.attachEvent("cancel", function () {
            closeSettingsWindow();
        });

        settingsWindow.show({
            url: "settings.html",
            description: "Numbered equation settings",
            isVisual: true,
            isModal: true,
            EditorsSupport: ["word"],
            size: [360, 280],
            buttons: [],
        });
    }

    function closeSettingsWindow() {
        if (!settingsWindow) return;
        settingsWindow.close();
        settingsWindow = null;
    }

    //#endregion
    //#region: Insert the equation with the chosen options

    const errorMessages = {
        NotEmpty: "Place the cursor on an empty line outside of any table.",
        WidthError: "The number column width must be greater than 0 and less than 50% (Settings).",
        BookmarkError: "A bookmark with this name already exists.",
        BookmarkNameError:
            "Invalid bookmark name (prefix + name): start with a letter, use only letters, digits or _ (max. 40).",
        StyleError: 'The title style "{style}" doesn\'t exist in the document.',
        NoTitleError:
            'No paragraph uses the title style "{style}". Add a heading with this style or uncheck the title number.',
    };

    function insertEquation(options) {
        // Options go through Asc.scope: the function below runs inside the editor
        Asc.scope.centered = options.centered;
        Asc.scope.boxed = options.boxed;
        Asc.scope.addTitle = options.addTitle;
        Asc.scope.titleStyle = options.titleStyle;
        Asc.scope.bookmarkName = options.bookmarkName;

        // Settings (settings button)
        let settings = window.NumberedEquationSettings.load();
        Asc.scope.numberWidth = settings.numberWidth;
        Asc.scope.autoBookmark = settings.autoBookmark;
        Asc.scope.autoPrefix = settings.autoPrefix;
        Asc.scope.manualPrefix = settings.manualPrefix;

        window.Asc.plugin.callCommand(
            function () {
                let centered = Asc.scope.centered;
                let leftered = !centered;
                let boxed = Asc.scope.boxed;
                let addTitle = Asc.scope.addTitle;
                let titleStyle = Asc.scope.titleStyle;

                let numberWidth = Asc.scope.numberWidth; // number column width (%); centered also uses it on the left
                let bookmarkName = Asc.scope.bookmarkName;
                let autoBookmark = Asc.scope.autoBookmark;
                let autoPrefix = Asc.scope.autoPrefix;
                let manualPrefix = Asc.scope.manualPrefix;

                //#region: Start and inicial check

                let doc = Api.GetDocument();
                let par = doc.GetCurrentParagraph();
                if (!par || !par.IsEmpty() || par.GetParentTable()) {
                    return "NotEmpty";
                }

                if (typeof numberWidth !== "number" || numberWidth <= 0 || numberWidth >= 50) {
                    return "WidthError";
                }

                //#endregion
                //#region: Checks for bookmarks

                let addBookmark = false;
                // Bookmark names are case-insensitive in the editor (eqn_a and eqn_A are the same bookmark, and
                // adding an existing one moves it): compare them in lowercase
                let names = doc.GetAllBookmarksNames();
                let lowerNames = names.map(function (name) {
                    return name.toLowerCase();
                });

                // Name typed by the user: manual prefix + name
                if (bookmarkName !== "") {
                    bookmarkName = manualPrefix + bookmarkName;
                    addBookmark = true;
                }

                // Empty name with automatic bookmarks: prefix + 001, 002... (a creation counter, not the equation
                // number, which can change when equations are renumbered; 1000 and up get 4 digits)
                // Next number = the larger of (highest prefix+NNN number, count of names starting with the prefix) + 1
                if (bookmarkName === "" && autoBookmark) {
                    let lastNumber = 0;
                    let prefixCount = 0;
                    let lowerPrefix = autoPrefix.toLowerCase();
                    for (let i = 0; i < lowerNames.length; i++) {
                        if (lowerNames[i].indexOf(lowerPrefix) === 0) {
                            prefixCount++;
                            let rest = lowerNames[i].substring(lowerPrefix.length);
                            if (/^\d+$/.test(rest) && parseInt(rest, 10) > lastNumber) {
                                lastNumber = parseInt(rest, 10);
                            }
                        }
                    }
                    if (prefixCount > lastNumber) {
                        lastNumber = prefixCount;
                    }
                    bookmarkName = autoPrefix + String(lastNumber + 1).padStart(3, "0");
                    addBookmark = true;
                }

                if (addBookmark) {
                    if (lowerNames.indexOf(bookmarkName.toLowerCase()) >= 0) {
                        return "BookmarkError";
                    }
                    if (!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(bookmarkName)) {
                        return "BookmarkNameError";
                    }
                }

                //#endregion
                //#region: Checks for title style

                let titleLevel = 1;

                // The title style must exist and be used by some paragraph; otherwise the STYLEREF field
                // shows "Error! No text of specified style..." in the document
                if (addTitle) {
                    if (!doc.GetStyle(titleStyle)) {
                        return "StyleError";
                    }
                    let used = false;
                    let paragraphs = doc.GetAllParagraphs();
                    for (let i = 0; i < paragraphs.length; i++) {
                        let style = paragraphs[i].GetStyle();
                        if (style && style.GetName() === titleStyle) {
                            used = true;
                            break;
                        }
                    }
                    if (!used) {
                        return "NoTitleError";
                    }
                }

                //#endregion
                //#region: Calculate useful width of the page
                // useful width (twips → EMU: 1 twip = 635 EMU)

                let sec = par.GetSection();
                let width = sec.GetPageWidth();
                let marginLeft = sec.GetPageMarginLeft();
                let marginRight = sec.GetPageMarginRight();
                let useful = (width - marginLeft - marginRight) * 635;

                //#endregion
                //#region: Insert the table

                let columns;
                if (centered) columns = 3;
                if (leftered) columns = 2;
                let table = Api.CreateTable(1, columns);
                doc.InsertContent([table]);

                //#endregion
                //#region: Calculate widths of table columns

                let widths = [];
                if (centered) {
                    let equationWidth = 100 - 2 * numberWidth;
                    widths = [numberWidth, equationWidth, numberWidth];
                }
                if (leftered) {
                    let equationWidth = 100 - numberWidth;
                    widths = [equationWidth, numberWidth];
                }

                //#endregion
                //#region: Set columns widths

                table.SetWidth("percent", 100);
                for (let i = 0; i < widths.length; i++) {
                    table.SetColumnWidth(i, (useful * widths[i]) / 100);
                }

                //#endregion
                //#region: Vertically center all cells (equations can be taller than one line) and zero their left/right margins

                for (let i = 0; i < columns; i++) {
                    let cell = table.GetCell(0, i);
                    cell.SetVerticalAlign("center");
                    cell.SetCellMarginLeft(0); // cell inner left margin
                    cell.SetCellMarginRight(0); // cell inner right margin
                }

                //#endregion
                //#region: Text style of cells: "Body Text" ("Corpo de texto"), if the document has it

                let bodyTextStyle = doc.GetStyle("Body Text");
                if (bodyTextStyle) {
                    for (let i = 0; i < columns; i++) {
                        table.GetCell(0, i).GetContent().GetElement(0).SetStyle(bodyTextStyle);
                    }
                }

                //#endregion
                //#region: Put number placeholder (x) or (n.x) on right cell

                let rightCell = table.GetCell(0, columns - 1);
                let rightCellelement = rightCell.GetContent().GetElement(0);
                rightCellelement.SetJc("right"); // right cell justification
                rightCellelement.AddText("(");
                let titleNumber;
                if (addTitle) {
                    titleNumber = rightCellelement.AddText("n");
                    rightCellelement.AddText(".");
                }
                let equationNumber = rightCellelement.AddText("x");
                rightCellelement.AddText(")");

                //#endregion
                //#region: Fill placeholders with numbers from FIELDS

                let eqNumCode = "SEQ Equation \\* ARABIC \\* MERGEFORMAT";
                if (addTitle)
                    eqNumCode = "SEQ Equation \\* ARABIC \\s " + titleLevel + " \\* MERGEFORMAT";

                equationNumber.GetRange().AddField(eqNumCode);

                if (addTitle) {
                    let titleCode = 'STYLEREF "' + titleStyle + '" \\s \\* MERGEFORMAT';
                    titleNumber.GetRange().AddField(titleCode);
                }

                if (addBookmark) rightCellelement.GetRange().AddBookmark(bookmarkName);

                //#endregion
                //#region: Centered: left cell also center justified, like the equation cell

                if (centered) table.GetCell(0, 0).GetContent().GetElement(0).SetJc("center");

                //#endregion
                //#region: Put equation on its cell

                let equationCell = table.GetCell(0, columns - 2);
                let equationCellelement = equationCell.GetContent().GetElement(0);
                let equationCellJustification;
                if (centered) equationCellJustification = "center";
                if (leftered) equationCellJustification = "left";
                equationCellelement.SetJc(equationCellJustification);
                equationCellelement.Select();
                // Boxed formula: UnicodeMath "▭(...)" = border box (the editor's "Boxed formula")
                let equationText = "";
                if (boxed) equationText = "▭()";
                doc.AddMathEquation(equationText, "unicode");
                // The cursor ends up after the box: one step left puts it inside, ready to type
                if (boxed) doc.MoveCursorLeft(1, false, false);

                //#endregion

                return "ok";
            },
            false,
            true,
            function (result) {
                if (result !== "ok") {
                    let message = (errorMessages[result] || result).replace("{style}", options.titleStyle);
                    window.Asc.plugin.executeMethod("ShowError", [message, 0]); // 0 = warning (-1 = critical, asks to close)
                    return;
                }
                if (!options.centered) leftJustifyEquation();
            },
        );
    }

    // Left: the equation has its own justification (default "centered as group"), which ignores the paragraph's.
    // No builder API for it: with the cursor inside the equation, use the editor's toolbar "Align left"
    // command (put_PrAlign), like pressing Ctrl+L. It must run after the insertion command has finished:
    // inside the same callCommand the editor hasn't processed the new equation yet.
    function leftJustifyEquation() {
        window.Asc.plugin.callCommand(
            function () {
                try {
                    // The editor object: Asc.editor exists in macros but not in plugins; the builder Api is
                    // usually the editor itself. Try them in order
                    let candidates = [
                        typeof Api !== "undefined" ? Api : undefined,
                        typeof editor !== "undefined" ? editor : undefined,
                        typeof Asc !== "undefined" ? Asc.editor : undefined,
                        typeof window !== "undefined" && window.Asc ? window.Asc.editor : undefined,
                    ];
                    let editorApi = candidates.find(function (c) {
                        return c && typeof c.put_PrAlign === "function";
                    });
                    if (!editorApi) {
                        return "Left justify equation: editor not found (" +
                            candidates.map(function (c) { return typeof c; }).join(", ") + ")";
                    }
                    let alignLeft = typeof AscCommon !== "undefined" ? AscCommon.align_Left : 1; // align_Left = 1
                    editorApi.put_PrAlign(alignLeft);
                } catch (error) {
                    return "Left justify equation: " + error;
                }
                return "ok";
            },
            false,
            true,
            function (result) {
                if (result !== "ok") window.Asc.plugin.executeMethod("ShowError", [String(result), 0]);
            },
        );
    }

    //#endregion

    function getToolbarItems() {
        return {
            guid: window.Asc.plugin.info.guid,
            tabs: [
                {
                    // "plugins" = the editor's own Plugins tab: the buttons go there, no new tab is created
                    id: "plugins",
                    text: "Plugins",
                    items: [
                        {
                            id: "insertNumberedEquation",
                            type: "button",
                            text: "Numbered equation",
                            hint: "Insert a numbered equation in a table (centered 1x3 or left 1x2)",
                            icons: "resources/buttons/%theme-type%(light|dark)/equation%scale%(default).png", // light/dark, 100% to 200%
                            lockInViewMode: true,
                            enableToggle: false,
                            separator: true, // separates our buttons from the other plugins
                        },
                        {
                            id: "numberedEquationSettings",
                            type: "button",
                            text: "Equation settings",
                            hint: "Numbered equation settings (number column width, bookmarks)",
                            icons: "resources/buttons/%theme-type%(light|dark)/settings%scale%(default).png",
                            lockInViewMode: true,
                            enableToggle: false,
                            separator: false,
                        },
                    ],
                },
            ],
        };
    }

    // Window close button (X): buttonId = -1, windowId = the window that was closed
    window.Asc.plugin.button = function (id, windowId) {
        if (!windowId) return;
        if (optionsWindow && optionsWindow.id === windowId) {
            closeOptionsWindow();
            return;
        }
        if (settingsWindow && settingsWindow.id === windowId) {
            closeSettingsWindow();
            return;
        }
        if (bookmarksWindow && bookmarksWindow.id === windowId) {
            closeBookmarksWindow();
            return;
        }
        // Unknown window id: close all, to be safe
        closeOptionsWindow();
        closeSettingsWindow();
        closeBookmarksWindow();
    };
})(window, undefined);
