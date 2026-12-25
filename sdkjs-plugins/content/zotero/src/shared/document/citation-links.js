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

/// <reference types="@onlyoffice/doceditor-plugin-types" />
/// <reference types="@onlyoffice/doceditor-plugin-types/word" />
/// <reference path="../types-global.js" />

/**
 * @typedef {import("../services/cited-sources").SourcePosition} SourcePosition
 */

/**
 * The text of a citation and where its sources stand in it.
 * @typedef {Object} CitationSources
 * @property {string} id - the editor's id of the element that holds it
 * @property {string} text
 * @property {Array<SourcePosition>} sources
 */

/**
 * An entry of the bibliography.
 * @typedef {Object} BibliographyEntry
 * @property {Array<string>} itemIds
 * @property {string} text
 */

/**
 * A link in the text of a citation.
 * @typedef {Object} TextLink
 * @property {number} start
 * @property {number} end
 * @property {string} bookmark
 * @property {string} tip - shown over the link: the text of the entry
 */

/**
 * The links a citation is to have.
 * @typedef {Object} WantedLinks
 * @property {CitationSources} citation
 * @property {Array<TextLink>} links
 * @property {string} key - see linkedTextKey()
 */

/**
 * Where a citation stands: the paragraph or the inline content control that
 * holds it, and which of the texts in it that read the same the citation is.
 * @typedef {Object} TextLocation
 * @property {string} container - internal id
 * @property {number} index
 */

/**
 * A paragraph of the bibliography.
 * @typedef {Object} EntryParagraph
 * @property {string} id - internal id
 * @property {string} text
 * @property {Array<string>} bookmarks - ours at it
 */

/**
 * What one run of the editor command does.
 * @typedef {Object} LinkTask
 * @property {"list" | "find" | "locate" | "findEntries" | "readEntries" | "write"} name
 * @property {string} prefix - how the names of our bookmarks begin
 * @property {Array<string>} [citations] - the texts of all the citations, to
 *  tell where each one ends
 * @property {Array<string>} [texts] - find; findEntries: without spaces
 * @property {Array<string>} [except] - find: the paragraphs to pass over
 * @property {string} [text] - locate: the text of the selected citation
 * @property {Array<string>} [kept] - write: the linked texts to leave alone,
 *  as "list" tells them
 * @property {Array<{location: TextLocation, text: string, links: Array<TextLink>}>} [linked]
 *  write: the texts to put links in
 * @property {Array<string>} [removedBookmarks] - write
 * @property {Array<{paragraph: string, name: string}>} [bookmarks] - write
 */

/**
 * The links from the citations of a document to the entries of its
 * bibliography. An entry has a hidden bookmark, a citation a link to it that
 * looks as the text around it.
 *
 * All is written in one command: each command is an undo step of its own
 * where the editor cannot group them. When nothing changes, none is sent.
 */
class CitationLinks {
    /** @type {string} */
    #prefix;
    /** @type {(id: string) => Promise<boolean>} */
    #select;

    /**
     * @param {string} name - the plugin's, for the names of the bookmarks
     * @param {(id: string) => Promise<boolean>} select - selects a citation
     *  or the bibliography by its id, false if it is gone
     */
    constructor(name, select) {
        // The underscore hides a bookmark from the user's list, as in Word.
        this.#prefix = "_" + name + "Ref_";
        this.#select = select;
    }

    /** @returns {Promise<boolean>} whether the document has such links */
    async exist() {
        return (await this.#list()).length > 0;
    }

    /**
     * Links the citations to the entries, and takes out the links that lead
     * nowhere. A source without an entry gets no link.
     * @param {Array<CitationSources>} citations
     * @param {string | null} bibliographyId
     * @param {Array<BibliographyEntry>} entries - in the order they are listed
     * @returns {Promise<void>}
     */
    async update(citations, bibliographyId, entries) {
        citations = citations.map(withoutOuterSpaces);
        const citationTexts = citations.map(({ text }) => text);
        const present = await this.#list(citationTexts);
        const paragraphs = bibliographyId === null ? [] : await this.#readEntries(bibliographyId, entries);
        const targets = this.#findTargets(paragraphs, entries);
        /** @type {Map<string, string>} */
        const tips = new Map();
        entries.forEach((entry) => {
            entry.itemIds.forEach((id) => tips.set(this.#bookmarkName(id), screenTip(entry.text)));
        });

        /** @type {Map<string, number>} */
        const counts = new Map();
        present.forEach((text) => counts.set(text, (counts.get(text) || 0) + 1));

        /** @type {Array<WantedLinks>} */
        const wanted = [];
        citations.forEach((citation) => {
            /** @type {Array<TextLink>} */
            const links = [];
            citation.sources.forEach((source) => {
                const bookmark = this.#bookmarkName(source.itemId);
                if (targets.has(bookmark)) {
                    links.push({
                        start: source.start,
                        end: source.end,
                        bookmark: bookmark,
                        tip: tips.get(bookmark) || "",
                    });
                }
            });
            if (links.length) {
                wanted.push({ citation: citation, links: links, key: linkedTextKey(citation.text, links) });
            }
        });
        /** @type {Map<string, number>} */
        const wantedCounts = new Map();
        wanted.forEach(({ key }) => wantedCounts.set(key, (wantedCounts.get(key) || 0) + 1));

        // Only citations have our links: with as many texts linked so as
        // there are citations to link so, each of them is.
        const linked = await this.#findUnlinked(
            citations,
            wanted.filter(({ key }) => (counts.get(key) || 0) < (wantedCounts.get(key) || 0)),
            paragraphs.map(({ id }) => id),
        );

        /** @type {Set<string>} */
        const linkedTo = new Set();
        wanted.forEach(({ links }) => links.forEach((link) => linkedTo.add(link.bookmark)));
        /** @type {NonNullable<LinkTask["bookmarks"]>} */
        const bookmarks = [];
        targets.forEach((paragraph, name) => {
            if (linkedTo.has(name) && paragraph.bookmarks.indexOf(name) === -1) {
                bookmarks.push({ paragraph: paragraph.id, name: name });
            }
        });

        const isStale = present.some((text) => !wantedCounts.has(text));
        if (!linked.length && !bookmarks.length && !isStale) return;
        await this.#write({
            citations: citationTexts,
            kept: Array.from(wantedCounts.keys()),
            linked: linked,
            // A bookmark is moved by making it anew.
            removedBookmarks: bookmarkNames(present)
                .filter((name) => !linkedTo.has(name))
                .concat(bookmarks.map((bookmark) => bookmark.name)),
            bookmarks: bookmarks,
        });
    }

    /**
     * Turns the links into plain text and removes their bookmarks.
     * @returns {Promise<void>}
     */
    async remove() {
        const present = await this.#list();
        if (!present.length) return;
        await this.#write({
            kept: [],
            linked: [],
            removedBookmarks: bookmarkNames(present),
            bookmarks: [],
        });
    }

    /**
     * Where the links are to go. The editor tells the place of a citation
     * only by selecting it, one at a time, which is slow and moves the
     * cursor. So the citations are looked up by their text, and selected
     * only when something else in the document reads the same.
     * @param {Array<CitationSources>} citations - all of the document
     * @param {Array<WantedLinks>} unlinked
     * @param {Array<string>} entryParagraphs - the ids of the bibliography's:
     *  the number of an entry reads as a citation
     * @returns {Promise<NonNullable<LinkTask["linked"]>>}
     */
    async #findUnlinked(citations, unlinked, entryParagraphs) {
        /** @type {NonNullable<LinkTask["linked"]>} */
        const linked = [];
        /** @type {Map<string, Array<WantedLinks>>} */
        const byText = new Map();
        unlinked.forEach((wanted) => {
            const same = byText.get(wanted.citation.text) || [];
            same.push(wanted);
            byText.set(wanted.citation.text, same);
        });
        if (!byText.size) return linked;

        /** @type {Map<string, number>} */
        const citationCounts = new Map();
        citations.forEach(({ text }) => citationCounts.set(text, (citationCounts.get(text) || 0) + 1));
        const citationTexts = Array.from(citationCounts.keys());
        const places = await this.#find(Array.from(byText.keys()), citationTexts, entryParagraphs);
        for (const [text, same] of byText) {
            const { links, key } = same[0];
            const found = places.filter((place) => place.text === text);
            const areAlike = same.every((wanted) => wanted.key === key);
            if (areAlike && same.length === citationCounts.get(text) && same.length === found.length) {
                found.forEach((place) => {
                    if (place.key !== key) linked.push({ location: place.location, text: text, links: links });
                });
                continue;
            }
            for (const wanted of same) {
                if (!(await this.#select(wanted.citation.id))) continue;
                const location = await this.#locate(text, citationTexts);
                if (location) linked.push({ location: location, text: text, links: wanted.links });
            }
        }
        return linked;
    }

    /**
     * The paragraph each entry begins with, by the name of its bookmark. An
     * entry whose text is not the document's, as one the user edited, has
     * none.
     * @param {Array<EntryParagraph>} paragraphs
     * @param {Array<BibliographyEntry>} entries
     * @returns {Map<string, EntryParagraph>}
     */
    #findTargets(paragraphs, entries) {
        /** @type {Map<string, EntryParagraph>} */
        const targets = new Map();
        const texts = paragraphs.map((paragraph) => withoutSpaces(paragraph.text));
        let next = 0;
        entries.forEach((entry) => {
            const text = withoutSpaces(entry.text);
            if (!text) return;
            for (let i = next; i < texts.length; i++) {
                // An entry may take several paragraphs.
                let read = "";
                let end = i;
                while (end < texts.length && read.length < text.length) {
                    read += texts[end++];
                }
                if (!texts[i] || read !== text) continue;
                entry.itemIds.forEach((id) => targets.set(this.#bookmarkName(id), paragraphs[i]));
                next = end;
                return;
            }
        });
        return targets;
    }

    /**
     * Letters and digits only, and short: Word takes no more than 40.
     * @param {string} itemId
     * @returns {string}
     */
    #bookmarkName(itemId) {
        return this.#prefix + hash(itemId);
    }

    /**
     * @param {Array<string>} [citations] - the texts of all the citations
     * @returns {Promise<Array<string>>} the linked texts, as linkedTextKey()
     */
    async #list(citations) {
        return (await runLinkTask({ name: "list", prefix: this.#prefix, citations: citations })) || [];
    }

    /**
     * Every place in the document with one of the texts.
     * @param {Array<string>} texts
     * @param {Array<string>} citations - the texts of all the citations
     * @param {Array<string>} except - the ids of the paragraphs to pass over
     * @returns {Promise<Array<{text: string, key: string | null, location: TextLocation}>>}
     */
    async #find(texts, citations, except) {
        return (
            (await runLinkTask({
                name: "find",
                prefix: this.#prefix,
                citations: citations,
                texts: texts,
                except: except,
            })) || []
        );
    }

    /**
     * @param {string} text - of the selected citation
     * @param {Array<string>} citations - the texts of all the citations
     * @returns {Promise<TextLocation | null>}
     */
    async #locate(text, citations) {
        return (
            (await runLinkTask({ name: "locate", prefix: this.#prefix, citations: citations, text: text })) || null
        );
    }

    /**
     * The paragraphs of the entries, looked up by their text as the
     * citations are. The bibliography is selected only when that does not
     * tell them.
     * @param {string} bibliographyId
     * @param {Array<BibliographyEntry>} entries
     * @returns {Promise<Array<EntryParagraph>>}
     */
    async #readEntries(bibliographyId, entries) {
        const found = await runLinkTask({
            name: "findEntries",
            prefix: this.#prefix,
            texts: entries.map((entry) => withoutSpaces(entry.text)),
        });
        if (found) return found;
        if (!(await this.#select(bibliographyId))) return [];
        return (await runLinkTask({ name: "readEntries", prefix: this.#prefix })) || [];
    }

    /** @param {Pick<LinkTask, "citations" | "kept" | "linked" | "removedBookmarks" | "bookmarks">} changes */
    async #write(changes) {
        await runLinkTask(Object.assign({ name: /** @type {const} */ ("write"), prefix: this.#prefix }, changes));
    }
}

/**
 * A text with its links as one string, to compare them by. The editor
 * command makes it the same way.
 * @param {string} text
 * @param {Array<TextLink>} links
 * @returns {string}
 */
function linkedTextKey(text, links) {
    return JSON.stringify([text, links.map((link) => [link.start, link.end, link.bookmark, link.tip])]);
}

/**
 * @param {Array<string>} keys - as linkedTextKey() makes them
 * @returns {Array<string>} the bookmarks they link to, each once
 */
function bookmarkNames(keys) {
    /** @type {Set<string>} */
    const names = new Set();
    keys.forEach(function (key) {
        JSON.parse(key)[1].forEach((/** @type {[number, number, string, string]} */ link) => names.add(link[2]));
    });
    return Array.from(names);
}

/**
 * A text to show over a link: without one, the editor shows the name of the
 * bookmark. Word takes no more than 260 characters.
 * @param {string} text
 * @returns {string}
 */
function screenTip(text) {
    const tip = text.replace(/\s+/g, " ").trim();
    return tip.length > 250 ? tip.slice(0, 249).trim() + "…" : tip;
}

/**
 * A citation in a note may share its text with the space before it: the
 * spaces around a text are no part of it, here and in the editor command.
 * @param {CitationSources} citation
 * @returns {CitationSources}
 */
function withoutOuterSpaces(citation) {
    const shift = citation.text.length - citation.text.replace(/^\s+/, "").length;
    return {
        id: citation.id,
        text: citation.text.trim(),
        sources: citation.sources.map((source) => ({
            itemId: source.itemId,
            start: source.start - shift,
            end: source.end - shift,
        })),
    };
}

/** @param {string} text */
function withoutSpaces(text) {
    return text.replace(/[\s\u200B\uFEFF]+/g, "");
}

/**
 * A 53-bit hash of a string (cyrb53), in base 36.
 * @param {string} text
 * @returns {string}
 */
function hash(text) {
    let high = 0xdeadbeef;
    let low = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        high = Math.imul(high ^ code, 2654435761);
        low = Math.imul(low ^ code, 1597334677);
    }
    high = Math.imul(high ^ (high >>> 16), 2246822507) ^ Math.imul(low ^ (low >>> 13), 3266489909);
    low = Math.imul(low ^ (low >>> 16), 2246822507) ^ Math.imul(high ^ (high >>> 13), 3266489909);
    return (4294967296 * (2097151 & low) + (high >>> 0)).toString(36);
}

/**
 * Runs a task in the editor. The tasks share one command because a command
 * reaches nothing outside itself.
 * @param {LinkTask} task
 * @returns {Promise<any>}
 */
function runLinkTask(task) {
    return new Promise(function (resolve) {
        Asc.scope.linkTask = task;
        Asc.plugin.callCommand(
            function () {
                /** @type {LinkTask} */
                const task = Asc.scope.linkTask;
                const doc = Api.GetDocument();
                /** @type {Object<string, boolean>} */
                const isCitation = Object.create(null);
                (task.citations || []).forEach(function (text) {
                    isCitation[text] = true;
                });

                /**
                 * The name of our bookmark a link leads to.
                 * @param {any} element
                 * @returns {string | null} null for any other element
                 */
                function bookmarkOf(element) {
                    if (element.GetClassType() !== "hyperlink") return null;
                    const anchor = JSON.parse(element.ToJSON(false)).anchor;
                    return anchor && anchor.indexOf(task.prefix) === 0 ? anchor : null;
                }

                /**
                 * The paragraph and the inline content controls in it.
                 * @param {any} paragraph
                 * @returns {Array<any>}
                 */
                function containersOf(paragraph) {
                    const containers = [paragraph];
                    for (let c = 0; c < containers.length; c++) {
                        const count = containers[c].GetElementsCount();
                        for (let i = 0; i < count; i++) {
                            const element = containers[c].GetElement(i);
                            if (element && element.GetClassType && element.GetClassType() === "inlineLvlSdt") {
                                containers.push(element);
                            }
                        }
                    }
                    return containers;
                }

                /**
                 * @param {Array<{element: any, index: number, text: string, bookmark: string | null}>} parts
                 * @returns {{text: string, parts: Array<{element: any, index: number, start: number, end: number, bookmark: string | null}>}}
                 *  without the spaces around the text
                 */
                function toText(parts) {
                    const read = parts
                        .map(function (part) {
                            return part.text;
                        })
                        .join("");
                    let position = read.replace(/^\s+/, "").length - read.length;
                    return {
                        text: read.trim(),
                        parts: parts.map(function (part) {
                            const start = position;
                            position += part.text.length;
                            return {
                                element: part.element,
                                index: part.index,
                                start: start,
                                end: position,
                                bookmark: part.bookmark,
                            };
                        }),
                    };
                }

                /**
                 * How many of the parts, from the first one, are a citation.
                 * @param {Array<{text: string}>} parts
                 * @returns {number} all of them if none is
                 */
                function citationLength(parts) {
                    let read = "";
                    let length = 0;
                    parts.forEach(function (part, p) {
                        read += part.text;
                        if (isCitation[read.trim()]) length = p + 1;
                    });
                    return length || parts.length;
                }

                /**
                 * The texts of a container, without the spaces around them.
                 * The characters of a field are in runs without text: they
                 * part its text from the text around. Only its end may share
                 * a run with the text after the field: a citation is told
                 * from that by its own text.
                 * @param {any} container
                 * @returns {Array<{text: string, parts: Array<{element: any, index: number, start: number, end: number, bookmark: string | null}>}>}
                 */
                function textsOf(container) {
                    const texts = [];
                    let current = null;
                    const count = container.GetElementsCount();
                    for (let i = 0; i < count; i++) {
                        const element = container.GetElement(i);
                        const type = element && element.GetClassType ? element.GetClassType() : "";
                        if (type !== "run" && type !== "hyperlink") {
                            // A bookmark is no end of a text.
                            if (type === "inlineLvlSdt") current = null;
                            continue;
                        }
                        const text = type === "run" ? element.GetText() : element.GetDisplayedText();
                        if (!text) {
                            current = null;
                            continue;
                        }
                        if (!current) {
                            current = /** @type {Array<any>} */ ([]);
                            texts.push(current);
                        }
                        current.push({ element: element, index: i, text: text, bookmark: bookmarkOf(element) });
                    }
                    /** @type {ReturnType<typeof textsOf>} */
                    const read = [];
                    texts.forEach(function (parts) {
                        const length = citationLength(parts);
                        read.push(toText(parts.slice(0, length)));
                        if (length < parts.length) read.push(toText(parts.slice(length)));
                    });
                    return read;
                }

                /**
                 * @param {ReturnType<typeof textsOf>} texts
                 * @param {number} t
                 * @returns {number} which of those that read the same it is
                 */
                function indexAmongSame(texts, t) {
                    return texts.slice(0, t).filter(function (text) {
                        return text.text === texts[t].text;
                    }).length;
                }

                /**
                 * @param {{text: string, parts: Array<{element: any, start: number, end: number, bookmark: string | null}>}} text
                 * @returns {string | null} as linkedTextKey(), null without our links
                 */
                function keyOf(text) {
                    /** @type {Array<any>} */
                    const links = [];
                    text.parts.forEach(function (part) {
                        if (part.bookmark) {
                            links.push([part.start, part.end, part.bookmark, part.element.GetScreenTipText()]);
                        }
                    });
                    return links.length ? JSON.stringify([text.text, links]) : null;
                }

                /**
                 * @param {any} paragraph
                 * @returns {EntryParagraph}
                 */
                function readEntry(paragraph) {
                    const names = paragraph.ToJSON(false, false).match(/"name":"[^"]*"/g) || [];
                    return {
                        id: paragraph.GetInternalId(),
                        text: paragraph.GetText(),
                        bookmarks: names
                            .map(function (/** @type {string} */ name) {
                                return name.slice('"name":"'.length, -1);
                            })
                            .filter(function (/** @type {string} */ name) {
                                return name.indexOf(task.prefix) === 0;
                            }),
                    };
                }

                /**
                 * Our links in a container that are not to be there.
                 * @param {any} container
                 * @returns {Array<{element: any, index: number}>}
                 */
                function strayLinks(container) {
                    const kept = task.kept || [];
                    /** @type {Array<any>} */
                    const links = [];
                    textsOf(container).forEach(function (text) {
                        const key = keyOf(text);
                        if (!key || kept.indexOf(key) !== -1) return;
                        text.parts.forEach(function (part) {
                            if (part.bookmark) links.push(part);
                        });
                    });
                    return links;
                }

                /**
                 * Puts the runs of a link in its place.
                 * @param {any} container
                 * @param {{element: any, index: number}} link
                 */
                function unlink(container, link) {
                    for (let r = link.element.GetElementsCount() - 1; r >= 0; r--) {
                        const run = link.element.GetElement(r);
                        if (run && run.GetText()) {
                            container.AddElement(run.Copy(), link.index + 1);
                        }
                    }
                    container.RemoveElement(link.index);
                }

                /**
                 * The places of the links to a bookmark.
                 * @param {any} paragraph
                 * @param {string} bookmark
                 * @returns {Array<number>}
                 */
                function linksTo(paragraph, bookmark) {
                    /** @type {Array<number>} */
                    const indexes = [];
                    const count = paragraph.GetElementsCount();
                    for (let i = 0; i < count; i++) {
                        const element = paragraph.GetElement(i);
                        if (element && element.GetClassType && bookmarkOf(element) === bookmark) indexes.push(i);
                    }
                    return indexes;
                }

                /**
                 * Links runs of a paragraph, the first and the last maybe in
                 * part.
                 * @param {any} paragraph
                 * @param {Array<{element: any, index: number, start: number, end: number}>} parts
                 * @param {TextLink} link
                 * @param {number} textLength - of the text the link is in
                 * @returns {any} the hyperlink, null if none was made
                 */
                function linkInParagraph(paragraph, parts, link, textLength) {
                    let range = null;
                    for (let p = 0; p < parts.length; p++) {
                        const part = parts[p];
                        const piece = part.element.GetRange(
                            Math.max(part.start, link.start) - part.start,
                            Math.min(part.end, link.end) - part.start,
                        );
                        range = range && piece ? range.ExpandTo(piece) : piece;
                        if (!range) return null;
                    }
                    const linksBefore = linksTo(paragraph, link.bookmark).filter(function (index) {
                        return index < parts[0].index;
                    }).length;
                    const hyperlink = range && range.AddHyperlink("", link.tip, link.bookmark);
                    if (!hyperlink) return null;

                    // Where the link begins or ends with a run, the editor
                    // may leave an empty run beside it. Inside the text it
                    // would part it. At its ends it does not, and there a run
                    // without text may be a character of the field.
                    [
                        { offset: 1, isInside: link.end < textLength },
                        { offset: -1, isInside: link.start > 0 },
                    ].forEach(function (side) {
                        if (!side.isInside) return;
                        const index = linksTo(paragraph, link.bookmark)[linksBefore] + side.offset;
                        const element = paragraph.GetElement(index);
                        if (element && element.GetClassType() === "run" && !element.GetText()) {
                            paragraph.RemoveElement(index);
                        }
                    });
                    return hyperlink;
                }

                /**
                 * The same for runs of an inline content control. The editor
                 * makes no links in one: the link is made in a paragraph
                 * outside the document and put in place of the runs.
                 * @param {any} control
                 * @param {Array<{element: any, index: number, start: number, end: number}>} parts
                 * @param {TextLink} link
                 * @returns {any} the hyperlink, null if none was made
                 */
                function linkInControl(control, parts, link) {
                    /**
                     * @param {{element: any, start: number, end: number}} part
                     * @param {number} start
                     * @param {number} end
                     */
                    function copyPiece(part, start, end) {
                        const copy = part.element.Copy();
                        if (start > part.start || end < part.end) {
                            const text = part.element.GetText().slice(start - part.start, end - part.start);
                            copy.ClearContent();
                            copy.AddText(text);
                        }
                        return copy;
                    }
                    const paragraph = Api.CreateParagraph();
                    parts.forEach(function (part) {
                        paragraph.AddElement(
                            copyPiece(part, Math.max(part.start, link.start), Math.min(part.end, link.end)),
                        );
                    });
                    const hyperlink = paragraph.AddHyperlink("", link.tip, link.bookmark);
                    if (!hyperlink) return null;
                    for (let i = paragraph.GetElementsCount() - 1; i >= 0; i--) {
                        const element = paragraph.GetElement(i);
                        if (element && element.GetClassType() === "hyperlink") paragraph.RemoveElement(i);
                    }

                    const first = parts[0];
                    const last = parts[parts.length - 1];
                    const pieces = [hyperlink];
                    if (first.start < link.start) pieces.unshift(copyPiece(first, first.start, link.start));
                    if (last.end > link.end) pieces.push(copyPiece(last, link.end, last.end));
                    pieces.forEach(function (piece, i) {
                        control.AddElement(piece, last.index + 1 + i);
                    });
                    for (let p = parts.length - 1; p >= 0; p--) {
                        control.RemoveElement(parts[p].index);
                    }
                    return hyperlink;
                }

                /**
                 * Links a part of a text that has no links in it, keeping
                 * its look.
                 * @param {any} container
                 * @param {{text: string, parts: Array<{element: any, index: number, start: number, end: number}>}} text
                 * @param {TextLink} link
                 */
                function addLink(container, text, link) {
                    const parts = text.parts.filter(function (part) {
                        return part.start < link.end && part.end > link.start;
                    });
                    // A link of the user's is left as it is.
                    const areRuns = parts.every(function (part) {
                        return part.element.GetClassType() === "run";
                    });
                    if (!parts.length || !areRuns) return;
                    const looks = parts.map(function (part) {
                        return {
                            end: Math.min(part.end, link.end) - link.start,
                            textPr: part.element.Copy().GetTextPr(),
                        };
                    });
                    const hyperlink =
                        container.GetClassType() === "paragraph"
                            ? linkInParagraph(container, parts, link, text.text.length)
                            : linkInControl(container, parts, link);
                    if (!hyperlink) return;

                    // The editor gives a link the hyperlink style and drops
                    // the colour and the underline the text had.
                    let position = 0;
                    for (let r = 0; r < hyperlink.GetElementsCount(); r++) {
                        const run = hyperlink.GetElement(r);
                        const runLength = run && run.GetText ? run.GetText().length : 0;
                        if (!runLength) continue;
                        const look = looks.filter(function (l) {
                            return l.end > position;
                        })[0];
                        position += runLength;
                        const textPr = run.GetTextPr();
                        /** @type {any} */
                        const noStyle = null;
                        textPr.SetStyle(noStyle);
                        if (run.GetTextPr().GetStyle()) {
                            // Before 10.0 a style is not taken off, only
                            // replaced: by the one that changes nothing.
                            textPr.SetStyle(doc.GetDefaultStyle("run"));
                        }
                        if (look) run.SetTextPr(look.textPr);
                    }
                }

                if (task.name === "list") {
                    /** @type {Array<string>} */
                    const keys = [];
                    doc.GetAllParagraphs().forEach(function (paragraph) {
                        containersOf(paragraph).forEach(function (container) {
                            textsOf(container).forEach(function (text) {
                                const key = keyOf(text);
                                if (key) keys.push(key);
                            });
                        });
                    });
                    return keys;
                }

                if (task.name === "find") {
                    const wanted = task.texts || [];
                    /** @type {Array<any>} */
                    const places = [];
                    const except = task.except || [];
                    doc.GetAllParagraphs().forEach(function (paragraph) {
                        if (except.indexOf(paragraph.GetInternalId()) !== -1) return;
                        containersOf(paragraph).forEach(function (container) {
                            textsOf(container).forEach(function (text, t, texts) {
                                if (wanted.indexOf(text.text) === -1) return;
                                places.push({
                                    text: text.text,
                                    key: keyOf(text),
                                    location: { container: container.GetInternalId(), index: indexAmongSame(texts, t) },
                                });
                            });
                        });
                    });
                    return places;
                }

                if (task.name === "locate") {
                    const selection = doc.GetRangeBySelect();
                    if (!selection) return null;
                    const start = selection.GetStartPos();
                    const end = selection.GetEndPos();
                    const paragraphs = selection.GetAllParagraphs() || [];
                    for (let p = 0; p < paragraphs.length; p++) {
                        const containers = containersOf(paragraphs[p]);
                        for (let c = 0; c < containers.length; c++) {
                            const texts = textsOf(containers[c]);
                            for (let t = 0; t < texts.length; t++) {
                                if (texts[t].text !== task.text) continue;
                                const first = texts[t].parts[0].element.GetRange(0, 1);
                                const position = first ? first.GetStartPos() : -1;
                                if (position >= start && position < end) {
                                    return { container: containers[c].GetInternalId(), index: indexAmongSame(texts, t) };
                                }
                            }
                        }
                    }
                    return null;
                }

                if (task.name === "findEntries") {
                    /** @type {Object<string, {entries: number, paragraphs: number}>} */
                    const counts = {};
                    (task.texts || []).forEach(function (text) {
                        if (!text) return;
                        counts[text] = counts[text] || { entries: 0, paragraphs: 0 };
                        counts[text].entries++;
                    });
                    /** @type {Array<any>} */
                    const found = [];
                    /** @type {Array<string>} */
                    const others = [];
                    doc.GetAllParagraphs().forEach(function (paragraph) {
                        const text = paragraph.GetText().replace(/[\s\u200B\uFEFF]+/g, "");
                        if (Object.prototype.hasOwnProperty.call(counts, text)) {
                            counts[text].paragraphs++;
                            found.push(paragraph);
                        } else if (text) {
                            others.push(text);
                        }
                    });
                    const isClear = Object.keys(counts).every(function (text) {
                        const count = counts[text];
                        // Not there, it may still take several paragraphs.
                        return count.paragraphs
                            ? count.paragraphs === count.entries
                            : !others.some(function (other) {
                                return text.indexOf(other) === 0;
                            });
                    });
                    return isClear ? found.map(readEntry) : null;
                }

                if (task.name === "readEntries") {
                    const selection = doc.GetRangeBySelect();
                    return selection ? (selection.GetAllParagraphs() || []).map(readEntry) : [];
                }

                // Making a link moves the cursor: it is put back after. A
                // place without a selection is kept as the character before.
                let selection = doc.GetRangeBySelect();
                const isCursor = !selection || !selection.GetText();
                if (isCursor) {
                    doc.MoveCursorLeft(1, true);
                    selection = doc.GetRangeBySelect();
                }

                doc.GetAllParagraphs().forEach(function (paragraph) {
                    containersOf(paragraph).forEach(function (container) {
                        // Read anew after each: with any change in it, the
                        // editor removes the empty runs of the paragraph.
                        for (let left = strayLinks(container).length; left > 0; left--) {
                            const link = strayLinks(container)[0];
                            if (link) unlink(container, link);
                        }
                    });
                });
                (task.linked || []).forEach(function (citation) {
                    const container = /** @type {any} */ (Api.GetByInternalId(citation.location.container));
                    if (!container) return;
                    for (let l = citation.links.length - 1; l >= 0; l--) {
                        // Read anew: a link parts the runs it is made in.
                        const text = textsOf(container).filter(function (same) {
                            return same.text === citation.text;
                        })[citation.location.index];
                        if (!text) return;
                        addLink(container, text, citation.links[l]);
                    }
                });
                (task.removedBookmarks || []).forEach(function (name) {
                    doc.DeleteBookmark(name);
                });
                (task.bookmarks || []).forEach(function (bookmark, index) {
                    const paragraph = /** @type {any} */ (Api.GetByInternalId(bookmark.paragraph));
                    const text = paragraph && textsOf(paragraph)[0];
                    if (!text) return;
                    // At the text and not at the paragraph: the end of the
                    // last one would be outside the bibliography's field and
                    // stay in the document when the field is written anew.
                    const first = text.parts[0];
                    const range = first.element.GetRange(0, first.end - first.start);
                    if (range) range.AddBookmark(bookmark.name);
                    // For a bookmark alone, the editor lays out only its
                    // paragraph. With the first one of a field, it loses the
                    // field's end, and the bibliography is not found when it
                    // is to be updated. The paragraph's own properties set
                    // again change nothing, but have all after it laid out.
                    if (index === 0) paragraph.GetParaPr().SetSpacingAfter(undefined);
                });

                if (selection) selection.Select();
                if (isCursor && selection) doc.MoveCursorRight(1, false);
                if (!selection) doc.MoveCursorToStart();
                return null;
            },
            false,
            // Only writing changes the layout, and the look stays the same.
            task.name === "write",
            resolve,
        );
    });
}

export { CitationLinks };
