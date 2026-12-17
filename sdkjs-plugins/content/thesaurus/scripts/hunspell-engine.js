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
 * Hunspell compiled to WebAssembly (vendor/hunspell/hunspell.web.mjs, from
 * @farscrl/hunspell-wasm, see 3rd-Party.txt). The module is loaded the
 * first time a dictionary needs it, not with the plugin: it is 1 MB.
 *
 * The binding below follows the package's own (src/hunspellLoader.ts,
 * MIT); the package's loader is not used, because it picks the Node or
 * the web build through a "#hunspell-glue" import the plugin does not
 * need.
 */

/**
 * @typedef {Object} HunspellInstance
 * @property {(word: string) => string[]} stem
 * @property {() => void} dispose
 */

const POINTER_SIZE = 4;

/** @type {Promise<any> | null} */
let wasmPromise = null;
let mountCounter = 0;

/**
 * import() of a module by its URL. It is made from a string, so that a
 * browser without import() (Chrome 61-62, Firefox 60-66) still loads the
 * plugin, written in ES2017: only this function does not work there.
 * @type {((url: string) => Promise<any>) | null}
 */
const importModule = (function () {
    try {
        return /** @type {(url: string) => Promise<any>} */ (new Function("url", "return import(url);"));
    } catch (e) {
        return null;
    }
})();

/**
 * Whether the browser runs the Hunspell module: WebAssembly, import(), and
 * what the module itself is written with (BigInt64Array, "?."). That is
 * Chrome 80, Firefox 74, Safari 15. Elsewhere words are looked up only as
 * they are written, and the Hunspell dictionaries are not downloaded.
 * @returns {boolean}
 */
export function isHunspellAvailable() {
    if (typeof WebAssembly !== "object" || typeof WebAssembly.instantiate !== "function") return false;
    if (typeof BigInt64Array !== "function" || !importModule) return false;
    try {
        new Function("a", "return a?.b;");
        return true;
    } catch (e) {
        return false;
    }
}

/**
 * @returns {Promise<any>}
 */
function loadWasm() {
    if (!wasmPromise) {
        if (!importModule) return Promise.reject(new Error("import() is not supported"));
        const url = new URL("vendor/hunspell/hunspell.web.mjs", document.baseURI).href;
        wasmPromise = importModule(url)
            .then((m) => m.default())
            .catch((e) => {
                wasmPromise = null;
                throw e;
            });
    }
    return wasmPromise;
}

/**
 * @param {Uint8Array} aff - in UTF-8, see hunspell-files.js
 * @param {Uint8Array} dic - in UTF-8
 * @returns {Promise<HunspellInstance>}
 */
export async function createHunspell(aff, dic) {
    const wasm = await loadWasm();
    const create = wasm.cwrap("Hunspell_create", "number", ["number", "number"]);
    const destroy = wasm.cwrap("Hunspell_destroy", null, ["number"]);
    const stem = wasm.cwrap("Hunspell_stem", "number", ["number", "number", "number"]);
    const freeList = wasm.cwrap("Hunspell_free_list", null, ["number", "number", "number"]);

    const dir = "/thesaurus-" + ++mountCounter;
    wasm.FS.mkdir(dir);
    wasm.FS.writeFile(dir + "/d.aff", aff);
    wasm.FS.writeFile(dir + "/d.dic", dic);

    const affPtr = wasm.stringToNewUTF8(dir + "/d.aff");
    const dicPtr = wasm.stringToNewUTF8(dir + "/d.dic");
    let handle;
    try {
        handle = create(affPtr, dicPtr);
    } finally {
        wasm._free(affPtr);
        wasm._free(dicPtr);
        // Hunspell has read both files into memory: the copies can go.
        wasm.FS.unlink(dir + "/d.aff");
        wasm.FS.unlink(dir + "/d.dic");
        wasm.FS.rmdir(dir);
    }

    return {
        stem: function (word) {
            const wordPtr = wasm.stringToNewUTF8(word.normalize("NFC"));
            const listPtr = wasm._malloc(POINTER_SIZE);
            try {
                const count = stem(handle, listPtr, wordPtr);
                /** @type {string[]} */
                const result = [];
                if (count > 0) {
                    const arrayPtr = wasm.getValue(listPtr, "*");
                    for (let i = 0; i < count; i++) {
                        result.push(wasm.UTF8ToString(wasm.getValue(arrayPtr + i * POINTER_SIZE, "*")));
                    }
                    freeList(handle, listPtr, count);
                }
                return result;
            } finally {
                wasm._free(listPtr);
                wasm._free(wordPtr);
            }
        },
        dispose: function () {
            destroy(handle);
        },
    };
}
