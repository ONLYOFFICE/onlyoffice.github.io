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

import { InputField, Message } from "../components";
import {
    readKeyboardShortcut,
    isModifierKey,
    isLikelyUsedByEditor,
} from "../keyboard-shortcut";
import { translate } from "../services/translate-service";

/** @typedef {import("./settings").SettingsSection} SettingsSection */
/** @typedef {import("../keyboard-shortcut").KeyboardShortcut} KeyboardShortcut */

/**
 * The shortcut to insert or edit a citation on the settings page: pressed in
 * its field, it is put down there. None until the user sets one.
 * @implements {SettingsSection}
 */
class ShortcutSettings {
    #storageKey;
    #onSave;
    #field;
    #message;
    /** @type {KeyboardShortcut | null} */
    #shown = null;
    #onChange = () => {};

    /**
     * @param {string} storageKey
     * @param {(shortcut: KeyboardShortcut | null) => void} onSave
     */
    constructor(storageKey, onSave) {
        this.#storageKey = storageKey;
        this.#onSave = onSave;
        this.#field = new InputField("shortcutField", { type: "text", readonly: true });
        this.#message = new Message("shortcutMessage", { type: "warning" });

        this.#field.subscribe((/** @type {{type: string, detail: {value: string}}} */ event) => {
            // Cleared with the button of the field or with Escape.
            if (event.type === "inputfield:change" && !event.detail.value && this.#shown) {
                this.#change(null);
            }
        });
        this.#field.input.addEventListener("keydown", (event) => this.#onKeyDown(event));
    }

    /** @returns {KeyboardShortcut | null} */
    getSaved() {
        return JSON.parse(localStorage.getItem(this.#storageKey) || "null");
    }

    show() {
        this.#message.close();
        this.#display(this.getSaved());
    }

    /** @returns {boolean} */
    isChanged() {
        const saved = this.getSaved();
        return (saved && saved.id) !== (this.#shown && this.#shown.id);
    }

    save() {
        if (this.#shown) {
            localStorage.setItem(this.#storageKey, JSON.stringify(this.#shown));
        } else {
            localStorage.removeItem(this.#storageKey);
        }
        this.#onSave(this.#shown);
    }

    /** @param {() => void} callback */
    subscribe(callback) {
        this.#onChange = callback;
    }

    /** @param {KeyboardEvent} event */
    #onKeyDown(event) {
        // The combination is being chosen, not used.
        event.stopPropagation();
        const shortcut = readKeyboardShortcut(event);
        if (shortcut) {
            event.preventDefault();
            this.#change(shortcut);
            if (isLikelyUsedByEditor(shortcut)) {
                this.#message.show(translate("The editor may respond to this combination too."));
            }
        } else if (event.key === "Backspace" || event.key === "Delete") {
            this.#change(null);
        } else if (!isModifierKey(event) && event.key !== "Tab" && event.key !== "Escape") {
            this.#message.close();
            this.#message.show(translate("Use Ctrl, Alt or Cmd together with another key."));
        }
    }

    /** @param {KeyboardShortcut | null} shortcut */
    #change(shortcut) {
        this.#message.close();
        this.#display(shortcut);
        this.#onChange();
    }

    /** @param {KeyboardShortcut | null} shortcut */
    #display(shortcut) {
        this.#shown = shortcut;
        this.#field.setValue(shortcut ? shortcut.label : "");
    }
}

export { ShortcutSettings };
