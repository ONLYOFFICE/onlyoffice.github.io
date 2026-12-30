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

import { changeDocument } from "./pending-changes";

/**
 * How the text at the cursor looks. A property the editor does not tell, as
 * for a selection with several values of it, is left out.
 * @typedef {Object} TextFormat
 * @property {string} [fontFamily]
 * @property {number} [fontSize] - in points
 * @property {boolean} [bold]
 * @property {boolean} [italic]
 * @property {string} [color] - as in CSS
 */

/**
 * Pastes HTML into the document in the font of the place it goes to.
 *
 * The editor's PasteHtml keeps the size, weight, style and colour of the
 * text at the cursor but not its font: HTML without one comes in the
 * browser's default font, Times New Roman, written into the text. So the
 * font is read first and set on the HTML.
 * @param {string} html
 * @param {Object} [options] - PasteHtml options, such as MergeLast
 * @returns {Promise<void>}
 */
async function pasteHtml(html, options) {
    const fontFamily = await readFontFamily();
    const fontHtml = applyFontToHtml(replaceSupAndSub(html), fontFamily);
    /** @type {any} */
    const args = options ? [fontHtml, options] : [fontHtml];
    await changeDocument("PasteHtml", args);
}

/**
 * The font of the place HTML is pasted to: the selection's, else the font
 * of the paragraph at the cursor, of its style, or the document's default.
 * @returns {Promise<string | null>} null if none is found
 */
function readFontFamily() {
    return new Promise(function (resolve) {
        Asc.plugin.callCommand(
            function () {
                /** @param {() => any} get */
                function fontOf(get) {
                    try {
                        const textPr = get();
                        return (textPr && textPr.GetFontFamily()) || null;
                    } catch (e) {
                        return null;
                    }
                }
                const doc = Api.GetDocument();
                const selection = doc.GetRangeBySelect();
                const paragraph = doc.GetCurrentParagraph();
                const style = paragraph && paragraph.GetStyle();
                return (
                    (selection && fontOf(() => selection.GetTextPr())) ||
                    (paragraph && fontOf(() => {
                        // Without positions: the whole paragraph.
                        const range = /** @type {any} */ (paragraph).GetRange();
                        return range && range.GetTextPr();
                    })) ||
                    (style && fontOf(() => style.GetTextPr())) ||
                    fontOf(() => doc.GetDefaultTextPr())
                );
            },
            false,
            false,
            function (/** @type {any} */ fontFamily) {
                resolve(typeof fontFamily === "string" && fontFamily ? fontFamily : null);
            },
        );
    });
}

/**
 * Sets the font on the HTML's top-level nodes, wrapping bare text in a span,
 * so the editor reads it from every pasted run and paragraph.
 * @param {string} html
 * @param {string | null} fontFamily
 * @returns {string}
 */
function applyFontToHtml(html, fontFamily) {
    if (!fontFamily) return html;
    const font = '"' + fontFamily.replace(/["\\]/g, "") + '"';
    const container = document.createElement("div");
    container.innerHTML = html;
    Array.from(container.childNodes).forEach(function (node) {
        if (node instanceof HTMLElement) {
            if (!node.style.fontFamily) node.style.fontFamily = font;
        } else if (node.nodeType === Node.TEXT_NODE && (node.textContent || "").trim()) {
            const span = document.createElement("span");
            span.style.fontFamily = font;
            node.replaceWith(span);
            span.appendChild(node);
        }
    });
    return container.innerHTML;
}

/**
 * For HTML to be pasted into an empty content control: read before the
 * control is there, as PasteHtml would take the look of its grey placeholder.
 * @returns {Promise<TextFormat>}
 */
function readTextFormat() {
    return new Promise(function (resolve) {
        Asc.plugin.callCommand(
            function () {
                const range = Api.GetDocument().GetRangeBySelect();
                const textPr = range && range.GetTextPr();
                if (!textPr) return null;
                const halfPoints = textPr.GetFontSize();
                // GetColor() gives a theme colour without its shade.
                const color = JSON.parse(textPr.ToJSON(false)).color;
                return {
                    fontFamily: textPr.GetFontFamily() || undefined,
                    fontSize: halfPoints ? halfPoints / 2 : undefined,
                    bold: textPr.GetBold(),
                    italic: textPr.GetItalic(),
                    color: color ? "rgb(" + [color.r, color.g, color.b].join(", ") + ")" : undefined,
                };
            },
            false,
            false,
            (/** @type {any} */ format) => resolve(format || {}),
        );
    });
}

/**
 * @param {string} html - of a part of a paragraph
 * @param {TextFormat} format
 * @returns {string}
 */
function applyFormatToHtml(html, format) {
    const span = document.createElement("span");
    if (format.fontFamily) span.style.fontFamily = '"' + format.fontFamily.replace(/["\\]/g, "") + '"';
    if (format.fontSize) span.style.fontSize = format.fontSize + "pt";
    if (typeof format.bold === "boolean") span.style.fontWeight = format.bold ? "bold" : "normal";
    if (typeof format.italic === "boolean") span.style.fontStyle = format.italic ? "italic" : "normal";
    if (format.color) span.style.color = format.color;
    span.innerHTML = html;
    return span.outerHTML;
}

/**
 * Replaces <sup> and <sub> with spans placed the same way: a browser shows
 * the tags smaller, and the editor writes that size into the text.
 * @param {string} html
 * @returns {string}
 */
function replaceSupAndSub(html) {
    const container = document.createElement("div");
    container.innerHTML = html;
    container.querySelectorAll("sup, sub").forEach(function (element) {
        const span = document.createElement("span");
        span.style.verticalAlign = element.nodeName === "SUP" ? "super" : "sub";
        while (element.firstChild) span.appendChild(element.firstChild);
        element.replaceWith(span);
    });
    return container.innerHTML;
}

export { pasteHtml, applyFontToHtml, readTextFormat, applyFormatToHtml };
