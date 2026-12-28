/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * ONLYOFFICE plugin UI, v2: starts the custom elements of v2 when their
 * children are in place.
 *
 * A module loaded with <script type="module"> runs after the page is
 * read, and the custom elements it defines start with their children in
 * place. One loaded earlier, with async or import() from a classic
 * script, may define an element whose start tag the parser has read but
 * not yet its children: the element starts once the page is read.
 *
 * A framework may put an element into the page first and its children
 * into the element right after, as Angular does: startWithChildren()
 * tries once more when the script has finished.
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

/**
 * Starts a custom element that takes over a child of its own. When the
 * child is not there, says in the console what to put inside.
 * @param {HTMLElement} element
 * @param {function(): boolean} start - returns false when it found no child to start with
 * @param {string} needs - what the element needs inside, for the message: "a <select>"
 */
export function startWithChildren(element, start, needs) {
    whenDocumentParsed(() => {
        if (start())
            return;
        setTimeout(() => {
            if (element.isConnected && !start())
                console.error("<" + element.localName + ">: put " + needs + " inside");
        });
    });
}
