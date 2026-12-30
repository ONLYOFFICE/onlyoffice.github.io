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

import { Button } from "../components";
import { translate } from "../services/translate-service";

/** The cursor moves with every letter typed: it is asked about at rest. */
const CURSOR_REST_DELAY = 200;

/**
 * "Insert/Edit Citation" of the panel: works while there are sources to
 * insert or, with none selected, while the cursor is in a citation to edit.
 */
class InsertCitationButton extends Button {
    #isCitationAtCursor;
    #selectedCount = 0;
    #hasCitationAtCursor = false;
    #isLocked = false;
    #cursorTimer = 0;

    /**
     * @param {string} id - of the element
     * @param {() => Promise<boolean>} isCitationAtCursor
     */
    constructor(id, isCitationAtCursor) {
        super(id, { disabled: true });
        this.#isCitationAtCursor = isCitationAtCursor;
        const checkCursor = () => this.#checkCursorAtRest();
        window.Asc.plugin.attachEditorEvent("onTargetPositionChanged", checkCursor);
        // A word selected by a double click hides the cursor instead.
        window.Asc.plugin.attachEditorEvent("onClick", checkCursor);
        // The editor does not tell of a selection made by dragging: looked
        // at when the mouse comes to the panel.
        document.documentElement.addEventListener("mouseenter", checkCursor);
        checkCursor();
    }

    /** @param {number} count - of the sources selected */
    setSelectedCount(count) {
        this.#selectedCount = count;
        this.setText(
            count > 1
                ? translate("Insert {count} Citations").replace("{count}", String(count))
                : translate("Insert/Edit Citation"),
        );
        this.#update();
    }

    /** Keeps the button off, whatever is selected, until it is unlocked. */
    lock() {
        this.#isLocked = true;
        this.#update();
    }

    unlock() {
        this.#isLocked = false;
        this.#update();
        // The document may have changed under the cursor.
        this.#checkCursorAtRest();
    }

    #checkCursorAtRest() {
        window.clearTimeout(this.#cursorTimer);
        this.#cursorTimer = window.setTimeout(() => this.#checkCursor(), CURSOR_REST_DELAY);
    }

    async #checkCursor() {
        // Asked again once unlocked.
        if (this.#isLocked) return;
        this.#hasCitationAtCursor = await this.#isCitationAtCursor().catch((e) => {
            console.error(e);
            return false;
        });
        this.#update();
    }

    #update() {
        if (!this.#isLocked && (this.#selectedCount > 0 || this.#hasCitationAtCursor)) {
            this.enable();
        } else {
            this.disable();
        }
    }
}

export { InsertCitationButton };
