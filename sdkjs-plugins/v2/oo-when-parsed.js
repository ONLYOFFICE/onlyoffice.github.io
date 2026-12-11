/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * ONLYOFFICE plugin UI, v2: waits until the parser has read the page, for
 * the custom elements of v2.
 *
 * A module loaded with <script type="module"> runs after the page is
 * read, and the custom elements it defines start with their children in
 * place. One loaded earlier, with async or import() from a classic
 * script, may define an element whose start tag the parser has read but
 * not yet its children: the element starts once the page is read.
 */

/**
 * Runs callback now, or once the parser has read the page.
 * @param {function(): void} callback
 */
export function whenDocumentParsed(callback) {
    if (document.readyState === "loading")
        document.addEventListener("DOMContentLoaded", callback, { once: true });
    else
        callback();
}
