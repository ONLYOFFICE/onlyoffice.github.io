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
 * A key combination chosen by the user.
 * @typedef {Object} KeyboardShortcut
 * @property {string} id - the modifiers and the place of the key on the
 *  keyboard ("Alt+Shift+KeyZ"), the same in every keyboard layout
 * @property {string} label - how it is shown to the user ("Alt+Shift+Z")
 */

/**
 * What a key press tells of itself, in the page as in the event of the editor.
 * @typedef {Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">} KeyPress
 */

const IS_MAC = /Mac/.test(window.navigator.platform);

/**
 * The letters and digits the editor uses with these modifiers by default,
 * Cmd counted as Ctrl. With Ctrl alone it uses nearly all of them.
 * @type {Object<string, string>}
 */
const EDITOR_KEYS = {
    "Ctrl+": "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
    "Ctrl+Alt+": "ACDEFGQRTVXZ123",
    "Ctrl+Shift+": "HKLMPSVXZ8",
    "Alt+": "FHQX123",
};

/**
 * @param {KeyPress} press
 * @returns {KeyboardShortcut | null} null for a press that cannot be a
 *  shortcut: without Ctrl, Alt or Cmd it types text
 */
function readKeyboardShortcut(press) {
    if (!press.code || isModifierKey(press)) return null;
    if (!press.ctrlKey && !press.altKey && !press.metaKey) return null;

    let id = "";
    let label = "";
    if (press.ctrlKey) {
        id += "Ctrl+";
        label += "Ctrl+";
    }
    if (press.altKey) {
        id += "Alt+";
        label += IS_MAC ? "Option+" : "Alt+";
    }
    if (press.shiftKey) {
        id += "Shift+";
        label += "Shift+";
    }
    if (press.metaKey) {
        id += "Meta+";
        label += IS_MAC ? "Cmd+" : "Win+";
    }
    return { id: id + press.code, label: label + getKeyName(press) };
}

/**
 * @param {KeyPress} press
 * @returns {boolean}
 */
function isModifierKey(press) {
    return /^(Control|Alt|Shift|Meta|OS)(Left|Right)?$/.test(press.code);
}

/**
 * @param {KeyPress} press
 * @returns {string}
 */
function getKeyName(press) {
    // With another alphabet, or with Option on a Mac, the key gives a
    // character that says little about where it is.
    if (/^[a-z]$/i.test(press.key)) return press.key.toUpperCase();
    return press.code.replace(/^(Key|Digit)/, "");
}

/**
 * Whether the editor is likely to respond to the combination as well. A
 * plugin can neither ask the editor nor keep the key from it, so this knows
 * the common default shortcuts only.
 * @param {KeyboardShortcut} shortcut
 * @returns {boolean}
 */
function isLikelyUsedByEditor(shortcut) {
    const keyStart = shortcut.id.lastIndexOf("+") + 1;
    const key = shortcut.id.slice(keyStart).replace(/^(Key|Digit)/, "");
    let modifiers = shortcut.id.slice(0, keyStart);
    // Option types a character on a Mac.
    if (IS_MAC && !/Ctrl|Meta/.test(modifiers)) return true;
    if (modifiers.indexOf("Meta+") !== -1) {
        modifiers = "Ctrl+" + modifiers.replace("Ctrl+", "").replace("Meta+", "");
    }
    return key.length === 1 && (EDITOR_KEYS[modifiers] || "").indexOf(key) !== -1;
}

export { readKeyboardShortcut, isModifierKey, isLikelyUsedByEditor };
