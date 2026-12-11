/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * ONLYOFFICE plugin UI, v2: every component in one module.
 *
 *   <script src="https://onlyoffice.github.io/sdkjs-plugins/v1/plugins.js"></script>
 *   <link rel="stylesheet" href="https://onlyoffice.github.io/sdkjs-plugins/v2/oo-ui.css">
 *   <script type="module" src="https://onlyoffice.github.io/sdkjs-plugins/v2/oo-ui.js"></script>
 *
 * It applies the editor's theme to the page (oo-theme.js) and defines
 * <oo-select>, <oo-list>, <oo-tree>, <oo-tabs>, <oo-tooltip> and
 * <oo-number>. What the other modules of v2 export is exported here too.
 *
 * For plain scripts the same is on window.OOUI once this module has run,
 * which is after the page is read: use it from Asc.plugin.init or after
 * DOMContentLoaded.
 */
import { applyTheme } from "./oo-theme.js";
import { computePlacement, onLayoutChange } from "./oo-placement.js";
import { Popup } from "./oo-popup.js";
import { Listbox } from "./oo-listbox.js";
import { CheckTree } from "./oo-check-tree.js";
import { Tree, TreeElement } from "./oo-tree.js";
import { SelectElement } from "./oo-select.js";
import { ListElement } from "./oo-list.js";
import { TabsElement } from "./oo-tabs.js";
import { TooltipElement } from "./oo-tooltip.js";
import { NumberElement } from "./oo-number.js";
import { createMessage, closeMessage } from "./oo-message.js";

export const version = "2.0.0";

export {
    applyTheme,
    computePlacement,
    onLayoutChange,
    Popup,
    Listbox,
    CheckTree,
    Tree,
    TreeElement,
    SelectElement,
    ListElement,
    TabsElement,
    TooltipElement,
    NumberElement,
    createMessage,
    closeMessage
};

if (!window.OOUI) {
    window.OOUI = Object.freeze({
        version,
        applyTheme,
        computePlacement,
        onLayoutChange,
        Popup,
        Listbox,
        CheckTree,
        Tree,
        TreeElement,
        SelectElement,
        ListElement,
        TabsElement,
        TooltipElement,
        NumberElement,
        createMessage,
        closeMessage
    });
}
