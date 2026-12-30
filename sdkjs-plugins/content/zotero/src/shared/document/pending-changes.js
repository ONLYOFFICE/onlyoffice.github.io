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

// With co-authors, the editor asks the server about each change. Until the
// server answers, an editor before 10.1 cancels the commands that change the
// document, ignores such methods, and never answers PasteHtml.

const FIRST_VERSION_THAT_WAITS = 10001000;
const REPEAT_DELAY = 50;
const MAX_REPEATS = 100;

/** @returns {boolean} */
function doesEditorWait() {
    return window.Asc.scope.editorVersion >= FIRST_VERSION_THAT_WAITS;
}

/** Makes the plugin run again each command that the editor cancels. */
function repeatCancelledCommands() {
    const plugin = window.Asc.plugin;
    const callCommand = plugin.callCommand;
    /**
     * @param {Function} command
     * @param {boolean} isClose
     * @param {boolean} isCalc
     * @param {(result: any) => void} [callback]
     */
    const repeatCommand = (command, isClose, isCalc, callback) => {
        if (doesEditorWait()) {
            callCommand.call(plugin, /** @type {any} */ (command), isClose, isCalc, callback);
            return;
        }
        const code = markAnswer(command);
        let repeats = 0;
        const run = () => {
            callCommand.call(plugin, code, isClose, isCalc, (/** @type {any} */ answer) => {
                const isCancelled = !Array.isArray(answer);
                if (isCancelled && repeats++ < MAX_REPEATS) {
                    setTimeout(run, REPEAT_DELAY);
                    return;
                }
                const [result, error] = isCancelled ? [] : answer;
                if (error) console.error(error);
                if (callback) callback(error ? undefined : result);
            });
        };
        run();
    };
    /** @type {any} */ (plugin).callCommand = repeatCommand;
}

/**
 * Wraps the answer of a command in an array: a cancelled one answers with
 * undefined or an object. The scope goes with it, to be the same if repeated.
 * @param {Function} command
 * @returns {any} what callCommand turns to the code to run
 */
function markAnswer(command) {
    const code =
        "function () {" +
        "Asc.scope = " + JSON.stringify(window.Asc.scope) + ";" +
        "try { var result = (" + command + ")(); return result === undefined ? [] : [result]; }" +
        "catch (error) { return [undefined, String(error)]; }" +
        "}";
    return { toString: () => code };
}

/**
 * Waits until the server answers about the last change: this command makes
 * something that stays out of the document, and is repeated while cancelled.
 * @returns {Promise<void>}
 */
function waitForServer() {
    if (doesEditorWait()) return Promise.resolve();
    return new Promise((/** @type {(value: void) => void} */ resolve) => {
        window.Asc.plugin.callCommand(
            () => {
                Api.CreateRun();
            },
            false,
            false,
            () => resolve(),
        );
    });
}

/**
 * Calls a method of the editor that changes the document.
 * @param {string} method
 * @param {Array<any>} [args]
 * @returns {Promise<any>}
 */
async function changeDocument(method, args) {
    await waitForServer();
    return new Promise((resolve) => {
        window.Asc.plugin.executeMethod(/** @type {any} */ (method), args, resolve);
    });
}

export { repeatCancelledCommands, changeDocument };
