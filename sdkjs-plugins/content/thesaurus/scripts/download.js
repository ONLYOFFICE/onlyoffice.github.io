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

import { sha256 } from "./sha256.js";

/**
 * Seconds without a byte after which a download is given up: a blocked
 * address may hang instead of failing, and the next one is then tried.
 */
export const STALL_SECONDS = 20;

/**
 * Downloads a file as bytes, reporting how much of it has arrived.
 * XMLHttpRequest rather than fetch: it reports progress in every browser
 * the plugin runs in. A download that receives nothing for STALL_SECONDS
 * fails, however large the file.
 * @param {string} url
 * @param {(loaded: number) => void} [onProgress] - bytes received so far
 * @returns {Promise<Uint8Array>}
 */
export function downloadBytes(url, onProgress) {
    return new Promise(function (resolve, reject) {
        const xhr = new XMLHttpRequest();
        /** @type {ReturnType<typeof setTimeout> | undefined} */
        let timer;
        function wait() {
            clearTimeout(timer);
            timer = setTimeout(function () {
                xhr.abort();
                reject(new Error("Timeout: " + url));
            }, STALL_SECONDS * 1000);
        }
        xhr.open("GET", url, true);
        xhr.responseType = "arraybuffer";
        xhr.onprogress = function (e) {
            wait();
            if (onProgress) onProgress(e.loaded);
        };
        xhr.onload = function () {
            clearTimeout(timer);
            if (xhr.status >= 200 && xhr.status < 300 && xhr.response) {
                resolve(new Uint8Array(xhr.response));
            } else {
                reject(new Error("HTTP " + xhr.status + ": " + url));
            }
        };
        xhr.onerror = function () {
            clearTimeout(timer);
            reject(new Error("Network error: " + url));
        };
        wait();
        xhr.send();
    });
}

/**
 * jsDelivr serves no file larger than this, and no repository larger than
 * 50 MB at all: the Open Multilingual Wordnet is one.
 */
export const JSDELIVR_MAX_SIZE = 20 * 1000 * 1000;

/**
 * Where a file of a GitHub repository at a pinned commit is downloaded
 * from: GitHub itself, then the jsDelivr CDN, which mirrors the same commit
 * and is reached where GitHub is blocked or limits the requests.
 * @param {string} repository - "owner/name"
 * @param {string} commit
 * @param {string} path
 * @param {boolean} mirrored - whether jsDelivr serves the repository
 * @param {number} [size] - bytes, when known
 * @returns {string[]}
 */
export function githubUrls(repository, commit, path, mirrored, size) {
    const urls = ["https://raw.githubusercontent.com/" + repository + "/" + commit + "/" + path];
    if (mirrored && !(size && size > JSDELIVR_MAX_SIZE)) {
        urls.push("https://cdn.jsdelivr.net/gh/" + repository + "@" + commit + "/" + path);
    }
    return urls;
}

/** A file that arrived with other bytes than the plugin was released with. */
export class IntegrityError extends Error {
    /**
     * @param {string} url
     */
    constructor(url) {
        super("SHA-256 mismatch: " + url);
        this.name = "IntegrityError";
    }
}

/**
 * Downloads a file from the first of its addresses that answers with the
 * expected bytes. A file with another SHA-256 is not used: the next address
 * is tried, and if none gives the file, it fails with an IntegrityError.
 * @param {string[]} urls
 * @param {string} expected - SHA-256 of the file, hex
 * @param {(loaded: number) => void} [onProgress] - bytes of the current try
 * @returns {Promise<Uint8Array>}
 */
export async function downloadFirst(urls, expected, onProgress) {
    if (!/^[0-9a-f]{64}$/.test(expected)) throw new Error("No SHA-256 to check the download against");
    /** @type {unknown} */
    let error = new Error("No address to download from");
    let changed = false;
    for (const url of urls) {
        try {
            const bytes = await downloadBytes(url, onProgress);
            if ((await sha256(bytes)) === expected) return bytes;
            changed = true;
            error = new IntegrityError(url);
        } catch (e) {
            if (!changed) error = e;
        }
    }
    throw error;
}
