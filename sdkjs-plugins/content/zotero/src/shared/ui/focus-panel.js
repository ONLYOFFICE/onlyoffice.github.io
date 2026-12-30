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

const MAX_ATTEMPTS = 5;
const ATTEMPT_DELAY = 100;

/**
 * Opens the panel of the plugin, if it is hidden, and moves the focus from
 * the document to it. A browser does not let a frame of another origin take
 * the focus itself, so the editor gives it.
 * @returns {Promise<void>}
 */
async function focusPanel() {
    const guid = window.Asc.plugin.guid || "";
    await activateWindow(guid, false);
    for (let i = 0; i < MAX_ATTEMPTS && !document.hasFocus(); i++) {
        // Once the panel is open, the editor returns the focus to the document.
        await new Promise((resolve) => setTimeout(resolve, ATTEMPT_DELAY));
        await activateWindow("iframe_" + guid, true);
    }
}

/**
 * @param {string} id
 * @param {boolean} bFocus
 * @returns {Promise<void>}
 */
function activateWindow(id, bFocus) {
    return new Promise((resolve) => {
        // @ts-ignore missing from the types
        window.Asc.plugin.executeMethod("ActivateWindow", [id, bFocus], () => resolve());
    });
}

export { focusPanel };
