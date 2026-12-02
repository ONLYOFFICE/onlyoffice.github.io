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

import { encodingLabel } from "./mythes.js";

/**
 * Brings a Hunspell dictionary to UTF-8.
 *
 * The Hunspell build passes words to the library as UTF-8 and reads its
 * answers as UTF-8, while a dictionary in an 8-bit encoding ("SET
 * ISO8859-1", or no SET at all) expects and returns its own encoding. So
 * such a dictionary is recoded: its .aff and .dic are decoded with their
 * encoding and written back as UTF-8 under "SET UTF-8".
 *
 * Its flags are recoded with it. A flag of the default type is one byte,
 * and a flag above 127 becomes two bytes in UTF-8, which Hunspell would
 * read as two flags; "FLAG UTF-8" makes it read one character per flag,
 * which is the same thing for the ASCII flags. A dictionary that names
 * its flag type ("FLAG long", "FLAG num") keeps it: those are ASCII.
 *
 * @param {Uint8Array} aff
 * @param {Uint8Array} dic
 * @returns {{aff: Uint8Array, dic: Uint8Array}}
 */
export function hunspellToUtf8(aff, dic) {
    // A UTF-8 byte order mark hides the SET line of the .aff and spoils the
    // word count on the first line of the .dic (pt_BR has both).
    aff = withoutBom(aff);
    dic = withoutBom(dic);
    const head = latin1(aff.subarray(0, Math.min(aff.length, 65536)));
    const set = /^[ \t]*SET[ \t]+(\S+)/m.exec(head);
    const label = encodingLabel(set ? set[1] : "ISO8859-1");
    if (label === "utf-8") return { aff: aff, dic: dic };

    const decoder = new TextDecoder(label);
    let affText = decoder.decode(aff);
    const dicText = decoder.decode(dic);

    if (set) {
        affText = affText.replace(/^([ \t]*)SET[ \t]+\S+/m, "$1SET UTF-8");
    } else {
        affText = "SET UTF-8\n" + affText;
    }
    if (!/^[ \t]*FLAG[ \t]+\S+/m.test(affText)) {
        affText = affText.replace(/^([ \t]*SET UTF-8[^\n]*\n?)/m, "$1FLAG UTF-8\n");
    }
    const encoder = new TextEncoder();
    return { aff: encoder.encode(affText), dic: encoder.encode(dicText) };
}

/**
 * @param {Uint8Array} bytes
 * @returns {Uint8Array}
 */
function withoutBom(bytes) {
    return bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes;
}

/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function latin1(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 8192) {
        s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 8192)));
    }
    return s;
}
