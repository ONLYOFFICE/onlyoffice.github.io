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

// @ts-check

/*
 * The warning window the plugin opens before it replaces a formula, as the
 * Zotero plugin opens its warnings (info-window.html). The plugin sends the
 * texts, already translated; the window tells it whether "Don't show again"
 * is ticked. Its buttons are the window's own, answered in the plugin.
 */

import { Checkbox } from "./components/checkbox.js";
import { Theme } from "./components/theme.js";

const textElement = document.getElementById("text");
const notAgain = new Checkbox("notAgain", {});

notAgain.subscribe(function (event) {
    if (event.type === "checkbox:change") {
        window.Asc.plugin.sendToPlugin("thesaurusNotAgain", !!event.detail.checked);
    }
});

window.Asc.plugin.init = function () {
    window.Asc.plugin.sendToPlugin("thesaurusWindowReady", {});
};

window.Asc.plugin.attachEvent("thesaurusWarning", function (/** @type {{text: string, notAgain: string}} */ data) {
    if (textElement) textElement.textContent = data.text;
    notAgain.setLabel(data.notAgain);
    window.Asc.plugin.sendToPlugin("thesaurusHeight", document.body.scrollHeight);
});

/** @param {any} theme */
function onThemeChanged(theme) {
    window.Asc.plugin.onThemeChangedBase(theme);
    Theme.fixThemeForIE(theme);
    Theme.addStylesForComponents(theme);
    const style = document.getElementById("pluginStyles");
    if (style) style.textContent = "body { background-color: " + theme["background-normal"] + " !important; }\n";
}

window.Asc.plugin.onThemeChanged = onThemeChanged;
// The editor sends a theme switch to the plugin only; the plugin passes it on.
window.Asc.plugin.attachEvent("thesaurusTheme", function (/** @type {any} */ theme) {
    window.Asc.plugin.theme = theme;
    onThemeChanged(theme);
});
