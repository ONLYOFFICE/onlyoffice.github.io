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

import { readKeyboardShortcut } from "../keyboard-shortcut";

/** @typedef {import("../keyboard-shortcut").KeyboardShortcut} KeyboardShortcut */
/** @typedef {import("../keyboard-shortcut").KeyPress} KeyPress */

/**
 * The shortcut of the user: edits the citation at the cursor or, elsewhere,
 * starts inserting one. The editor sends the keys pressed in the document
 * only while a shortcut is set.
 */
class CitationShortcut {
    /** @type {string | null} */
    #id = null;
    #isRunning = false;
    #isCitationAtCursor;
    #editCitation;
    #insertCitation;
    #onPanelKeyDown = (/** @type {KeyboardEvent} */ event) => {
        if (!this.#isPressed(event)) return;
        event.preventDefault();
        if (!event.repeat) this.#run();
    };

    /**
     * @param {() => Promise<boolean>} isCitationAtCursor
     * @param {() => Promise<void>} editCitation
     * @param {() => Promise<void>} insertCitation
     */
    constructor(isCitationAtCursor, editCitation, insertCitation) {
        this.#isCitationAtCursor = isCitationAtCursor;
        this.#editCitation = editCitation;
        this.#insertCitation = insertCitation;
    }

    /** @param {KeyboardShortcut | null} shortcut - null for none */
    set(shortcut) {
        const bWasSet = this.#id !== null;
        this.#id = shortcut ? shortcut.id : null;
        if (shortcut && !bWasSet) {
            window.Asc.plugin.attachEditorEvent("onKeyDown", (/** @type {any} */ press) => {
                if (this.#isPressed(press)) this.#run();
            });
            // The editor does not hear the keys pressed in the panel.
            window.addEventListener("keydown", this.#onPanelKeyDown);
        } else if (!shortcut && bWasSet) {
            window.Asc.plugin.detachEditorEvent("onKeyDown");
            window.removeEventListener("keydown", this.#onPanelKeyDown);
        }
    }

    /**
     * @param {KeyPress} press
     * @returns {boolean}
     */
    #isPressed(press) {
        const pressed = readKeyboardShortcut(press);
        return !!pressed && pressed.id === this.#id;
    }

    /** @returns {Promise<void>} */
    async #run() {
        // A key held down is sent by the editor again and again.
        if (this.#isRunning) return;
        this.#isRunning = true;
        try {
            if (await this.#isCitationAtCursor()) {
                await this.#editCitation();
            } else {
                await this.#insertCitation();
            }
        } catch (e) {
            console.error(e);
        } finally {
            this.#isRunning = false;
        }
    }
}

export { CitationShortcut };
