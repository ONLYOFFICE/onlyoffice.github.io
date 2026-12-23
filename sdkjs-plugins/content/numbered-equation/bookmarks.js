// "Show bookmarks" window (context menu): lists the bookmarks that touch the selected text
(function (window, undefined) {
    function $(id) {
        return document.getElementById(id);
    }

    function close() {
        window.Asc.plugin.sendToPlugin("close", {});
    }

    // Shows the result of the search in the window
    function showResult(result) {
        if (!result || result.error) {
            $("message").textContent = (result && result.error) || "Could not read the bookmarks.";
            return;
        }
        if (result.found.length === 0) {
            $("message").textContent =
                "No bookmark intersecting the selection (" + result.total + " in the document).";
            return;
        }
        $("message").textContent =
            result.found.length === 1 ? "1 bookmark intersecting the selection:" : result.found.length + " bookmarks intersecting the selection:";
        for (let i = 0; i < result.found.length; i++) {
            let item = document.createElement("li");
            item.textContent = result.found[i];
            $("list").appendChild(item);
        }
    }

    window.Asc.plugin.init = function () {
        // OK (button or Enter) and Esc close the window
        $("form").addEventListener("submit", function (event) {
            event.preventDefault();
            close();
        });
        document.addEventListener("keydown", function (event) {
            if (event.key === "Escape") {
                event.preventDefault();
                close();
            }
        });
        $("ok").focus();

        // Search runs inside the editor. Only one call at a time in a window (callCommand and executeMethod
        // share one callback queue), so the window is resized only in the callback
        window.Asc.plugin.callCommand(
            function () {
                let doc = Api.GetDocument();
                let selection = doc.GetRangeBySelect();
                // An empty selection (only the blinking cursor) returns nothing
                if (!selection) return { error: "Select at least one character." };

                let selectionStart = selection.GetStartPos();
                let selectionEnd = selection.GetEndPos();
                // Hidden bookmarks (_Ref..., _Toc...) are not listed by the API
                let names = doc.GetAllBookmarksNames();
                let found = [];
                for (let i = 0; i < names.length; i++) {
                    let bookmark = doc.GetBookmark(names[i]);
                    if (!bookmark) continue;
                    let range = bookmark.GetRange();
                    if (!range) continue; // empty bookmark (just a point) or outside the document body
                    let bookmarkStart = range.GetStartPos();
                    let bookmarkEnd = range.GetEndPos();
                    // Bookmark and selection overlap?
                    if (bookmarkStart < selectionEnd && bookmarkEnd > selectionStart) {
                        found.push(names[i]);
                    }
                }
                return { total: names.length, found: found };
            },
            false,
            false, // read only: no undo step, no recalculation
            function (result) {
                showResult(result);
                // Window height = content height
                window.NumberedEquationWindow.fit();
            },
        );
    };

    // Follows the editor theme (light/dark)
    window.Asc.plugin.onThemeChanged = function (theme) {
        window.Asc.plugin.onThemeChangedBase(theme);
        let root = document.documentElement.style;
        if (theme["background-normal"]) root.setProperty("--bg", theme["background-normal"]);
        if (theme["text-normal"]) root.setProperty("--text", theme["text-normal"]);
        if (theme["border-regular-control"]) root.setProperty("--border", theme["border-regular-control"]);
        if (theme["background-primary-dialog-button"])
            root.setProperty("--primary", theme["background-primary-dialog-button"]);
        if (theme["text-inverse"]) root.setProperty("--primary-text", theme["text-inverse"]);
    };
})(window, undefined);
