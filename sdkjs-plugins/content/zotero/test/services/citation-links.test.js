// What CitationLinks sends to the editor, and what the command does with the
// runs of a paragraph. The look of the links needs a check in a real editor.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CitationLinks } from "@shared/document/citation-links.js";
import { Paragraph } from "../helpers/paragraph.js";

/** @type {Array<any>} the tasks run, in order */
let tasks;
/** @type {Array<string>} the elements selected, in order */
let selected;
/** @type {Array<string>} the linked texts of the document */
let present;
/** @type {Array<{id: string, text: string, bookmarks: Array<string>}>} */
let paragraphs;
/** @type {Array<string>} what stands apart as a text in the document */
let texts;
/** Whether the entries can be told by their text alone. */
let areEntriesClear = true;

const entries = [
    { itemIds: ["A"], text: "Adler, T. (2001).  First." },
    { itemIds: ["B"], text: "Brown, T. (2002). Second." },
];
const citation = (/** @type {string} */ id, /** @type {string} */ itemId, /** @type {string} */ text) => ({
    id: id,
    text: "(" + text + ")",
    sources: [{ itemId: itemId, start: 1, end: 1 + text.length }],
});
const adler = citation("1", "A", "Adler, 2001");
const brown = citation("2", "B", "Brown, 2002");

beforeEach(() => {
    tasks = [];
    selected = [];
    present = [];
    areEntriesClear = true;
    texts = ["(Adler, 2001)", "(Brown, 2002)"];
    paragraphs = [
        { id: "p1", text: "Adler, T. (2001). First.\r\n", bookmarks: [] },
        { id: "p2", text: "Brown, T. (2002). Second.\r\n", bookmarks: [] },
    ];
    window.Asc.plugin.callCommand = (/** @type {any} */ fn, /** @type {any} */ isClose, /** @type {any} */ isCalc, /** @type {any} */ callback) => {
        const task = window.Asc.scope.linkTask;
        tasks.push(task);
        /** @type {any} */
        let result = null;
        if (task.name === "list") result = present;
        if (task.name === "findEntries") result = areEntriesClear ? paragraphs : null;
        if (task.name === "readEntries") result = paragraphs;
        if (task.name === "find") {
            result = texts
                .map((text, i) => ({
                    text: text,
                    key: present.find((key) => JSON.parse(key)[0] === text) || null,
                    location: { container: "t" + i, index: 0 },
                }))
                .filter(({ text }) => task.texts.includes(text));
        }
        if (task.name === "locate") result = { container: "c" + selected[selected.length - 1], index: 0 };
        callback(result);
    };
});

const makeLinks = () =>
    new CitationLinks("Zotero", async (id) => {
        selected.push(id);
        return id !== "gone";
    });
const writes = () => tasks.filter((task) => task.name === "write");

/** The document after a write: what is linked, with the bookmarks in place. */
function applyWrite() {
    const write = writes()[0];
    present = write.linked.map((/** @type {any} */ l) =>
        JSON.stringify([l.text, l.links.map((/** @type {any} */ k) => [k.start, k.end, k.bookmark, k.tip])]),
    );
    write.bookmarks.forEach((/** @type {any} */ bookmark) => {
        /** @type {any} */ (paragraphs.find((p) => p.id === bookmark.paragraph)).bookmarks.push(bookmark.name);
    });
    tasks = [];
    selected = [];
}

describe("CitationLinks", () => {
    it("writes every link and bookmark in one command", async () => {
        await makeLinks().update([adler, brown], "bib", entries);

        expect(writes()).toHaveLength(1);
        const { linked, bookmarks } = writes()[0];
        expect(linked.map((/** @type {any} */ l) => l.location.container)).toEqual(["t0", "t1"]);
        expect(selected).toEqual([]);
        expect(bookmarks.map((/** @type {any} */ b) => b.paragraph)).toEqual(["p1", "p2"]);
        expect(linked[0].links[0].bookmark).toBe(bookmarks[0].name);
        expect(linked[0].links[0].tip).toBe("Adler, T. (2001). First.");
    });

    it("names the bookmarks as Word accepts and hides them", async () => {
        const long = "http://zotero.org/groups/123456789/items/ABCDEFGH-" + "x".repeat(80);
        await makeLinks().update([citation("1", long, "Adler, 2001")], "bib", [{ itemIds: [long], text: entries[0].text }]);

        expect(writes()[0].bookmarks[0].name).toMatch(/^_ZoteroRef_[a-z0-9]{1,29}$/);
    });

    it("writes nothing when all is linked, and selects no citation", async () => {
        await makeLinks().update([adler, brown], "bib", entries);
        applyWrite();

        await makeLinks().update([adler, brown], "bib", entries);

        expect(writes()).toEqual([]);
        expect(selected).toEqual([]);
    });

    it("selects the citations something else in the document reads as", async () => {
        texts = ["(Adler, 2001)", "(Adler, 2001)", "(Brown, 2002)"];
        await makeLinks().update([adler, brown], "bib", entries);

        expect(selected).toEqual(["1"]);
        expect(writes()[0].linked.map((/** @type {any} */ l) => l.location.container)).toEqual(["c1", "t2"]);
    });

    it("selects the citations that read the same and name other sources", async () => {
        texts = ["(Ibid.)", "(Ibid.)"];
        await makeLinks().update([citation("1", "A", "Ibid."), citation("2", "B", "Ibid.")], "bib", entries);

        expect(selected).toEqual(["1", "2"]);
        const bookmarks = writes()[0].linked.map((/** @type {any} */ l) => l.links[0].bookmark);
        expect(bookmarks[0]).not.toBe(bookmarks[1]);
    });

    it("links only the citation that is new", async () => {
        await makeLinks().update([adler], "bib", entries);
        applyWrite();

        await makeLinks().update([adler, brown], "bib", entries);

        expect(writes()[0].linked.map((/** @type {any} */ l) => l.text)).toEqual(["(Brown, 2002)"]);
        expect(writes()[0].bookmarks).toHaveLength(1);
        expect(writes()[0].removedBookmarks).toHaveLength(1);
    });

    it("takes out the links to an entry that is gone", async () => {
        await makeLinks().update([adler, brown], "bib", entries);
        applyWrite();
        const [, brownKey] = present;
        const brownBookmark = JSON.parse(brownKey)[1][0][2];
        paragraphs = [paragraphs[0]];

        await makeLinks().update([adler, brown], "bib", [entries[0]]);

        expect(writes()).toHaveLength(1);
        expect(writes()[0].kept).toEqual([present[0]]);
        expect(writes()[0].linked).toEqual([]);
        expect(writes()[0].removedBookmarks).toEqual([brownBookmark]);
    });

    it("takes out every link when the bibliography is gone", async () => {
        await makeLinks().update([adler], "bib", entries);
        applyWrite();

        await makeLinks().update([adler], null, []);

        expect(writes()[0].kept).toEqual([]);
        expect(writes()[0].bookmarks).toEqual([]);
    });

    it("does not link a source whose entry reads otherwise in the document", async () => {
        paragraphs[0].text = "Adler, my own words.";
        await makeLinks().update([adler, brown], "bib", entries);

        expect(writes()[0].linked.map((/** @type {any} */ l) => l.text)).toEqual(["(Brown, 2002)"]);
    });

    it("finds an entry of several paragraphs at its first", async () => {
        paragraphs = [
            { id: "p0", text: "", bookmarks: [] },
            { id: "p1", text: "Adler, T. (2001).", bookmarks: [] },
            { id: "p1b", text: "First.", bookmarks: [] },
            { id: "p2", text: "Brown, T. (2002). Second.", bookmarks: [] },
        ];
        await makeLinks().update([adler, brown], "bib", entries);

        expect(writes()[0].bookmarks.map((/** @type {any} */ b) => b.paragraph)).toEqual(["p1", "p2"]);
    });

    it("selects the bibliography when the text does not tell its entries", async () => {
        areEntriesClear = false;
        await makeLinks().update([adler], "bib", entries);

        expect(selected).toEqual(["bib"]);
        expect(writes()[0].linked).toHaveLength(1);
    });

    it("counts the places in a text from its first letter", async () => {
        const spaced = {
            id: "1",
            text: " " + adler.text + " ",
            sources: adler.sources.map((s) => ({ itemId: s.itemId, start: s.start + 1, end: s.end + 1 })),
        };
        await makeLinks().update([spaced], "bib", entries);

        expect(writes()[0].linked[0].text).toBe("(Adler, 2001)");
        expect(writes()[0].linked[0].links[0]).toMatchObject({ start: 1, end: 12 });
    });

    it("has the editor lay out the whole bibliography after its bookmarks", async () => {
        /** @type {Array<string>} */
        const calls = [];
        const run = {
            GetClassType: () => "run",
            GetText: () => "Adler, T. (2001). First.",
            GetRange: () => ({ AddBookmark: () => calls.push("bookmark") }),
        };
        const paragraph = {
            GetClassType: () => "paragraph",
            GetElementsCount: () => 1,
            GetElement: () => run,
            GetParaPr: () => ({ SetSpacingAfter: (/** @type {any} */ value) => calls.push("spacing " + value) }),
        };
        const runTask = window.Asc.plugin.callCommand;
        window.Asc.plugin.callCommand = (/** @type {any} */ fn, /** @type {Array<any>} */ ...rest) => {
            if (window.Asc.scope.linkTask.name === "write") fn();
            runTask(fn, ...rest);
        };
        vi.stubGlobal("Api", {
            GetDocument: () => ({
                GetRangeBySelect: () => null,
                GetAllParagraphs: () => [],
                MoveCursorLeft: () => {},
                MoveCursorToStart: () => {},
                DeleteBookmark: () => {},
            }),
            GetByInternalId: (/** @type {string} */ id) => (id.startsWith("p") ? paragraph : null),
        });

        await makeLinks().update([adler, brown], "bib", entries);

        expect(calls).toEqual(["bookmark", "spacing undefined", "bookmark"]);
        vi.unstubAllGlobals();
    });

    it("goes on past a citation that is gone", async () => {
        texts = ["(Brown, 2002)"];
        await makeLinks().update([Object.assign({}, adler, { id: "gone" }), brown], "bib", entries);

        expect(writes()[0].linked).toHaveLength(1);
    });

    it("removes the links and their bookmarks, and writes nothing without any", async () => {
        const links = makeLinks();
        await links.remove();
        expect(writes()).toEqual([]);
        expect(await links.exist()).toBe(false);

        await links.update([adler], "bib", entries);
        const name = writes()[0].bookmarks[0].name;
        applyWrite();
        expect(await links.exist()).toBe(true);
        await links.remove();
        expect(writes()[0]).toMatchObject({ kept: [], linked: [], removedBookmarks: [name], bookmarks: [] });
    });
});

describe("the links in a paragraph", () => {
    const FIELD = ["<begin>", "<code>", "<separate>"];

    /**
     * @param {string} id
     * @param {Array<string>} contents - of its runs
     */
    function entryParagraph(id, contents) {
        const entry = new Paragraph(contents);
        /** @type {Array<{name: string}>} */
        const bookmarks = [];
        Object.assign(entry, {
            GetInternalId: () => id,
            GetText: () => entry.read,
            ToJSON: () => JSON.stringify(bookmarks),
            GetParaPr: () => ({ SetSpacingAfter: () => {} }),
        });
        const AddBookmark = (/** @type {string} */ name) => bookmarks.push({ name: name });
        Object.assign(entry.elements[0], { GetRange: () => ({ AddBookmark: AddBookmark }) });
        return entry;
    }

    /**
     * @param {Paragraph} paragraph
     * @param {Array<Paragraph>} [bibliography]
     */
    function openDocument(paragraph, bibliography) {
        Object.assign(paragraph, { GetText: () => paragraph.read });
        const listed = bibliography || entries.map(({ text }, i) => entryParagraph("entry" + i, [text]));
        const all = [paragraph, ...listed];
        vi.stubGlobal("Api", {
            GetDocument: () => ({
                GetAllParagraphs: () => all,
                GetRangeBySelect: () => null,
                MoveCursorLeft: () => {},
                MoveCursorToStart: () => {},
                DeleteBookmark: () => {},
            }),
            GetByInternalId: (/** @type {string} */ id) => all.find((one) => one.GetInternalId() === id),
        });
        window.Asc.plugin.callCommand = (/** @type {any} */ fn, /** @type {any} */ _isClose, /** @type {any} */ _isCalc, /** @type {any} */ callback) => {
            tasks.push(window.Asc.scope.linkTask);
            callback(fn());
        };
    }
    afterEach(() => vi.unstubAllGlobals());

    // As the editor leaves citations just inserted: an empty run after each,
    // and the end of the field in one run with the text that follows.
    const typed = () =>
        new Paragraph([
            "Start ", ...FIELD, adler.text, "", "<end> says that ",
            ...FIELD, brown.text, "", "<end>, then ",
            ...FIELD, adler.text, "", "<end> end.", "", "",
        ]);
    const cited = [adler, brown, Object.assign({}, adler, { id: "3" })];
    const linked = "Start ({Adler, 2001}) says that ({Brown, 2002}), then ({Adler, 2001}) end.";

    it("are made in all of its citations at once, and stay with an update", async () => {
        const paragraph = typed();
        openDocument(paragraph);

        await makeLinks().update(cited, "bib", entries);
        expect(paragraph.read).toBe(linked);
        expect(paragraph.fieldRuns).toBe(12);

        tasks = [];
        await makeLinks().update(cited, "bib", entries);
        expect(paragraph.read).toBe(linked);
        expect(selected).toEqual([]);
    });

    it("are taken out without harm to the text", async () => {
        const paragraph = new Paragraph([
            "Start ", ...FIELD, adler.text, "<end>", ...FIELD, brown.text, "<end>", " end.", "",
        ]);
        openDocument(paragraph);
        await makeLinks().update([adler, brown], "bib", entries);
        expect(paragraph.read).toBe("Start ({Adler, 2001})({Brown, 2002}) end.");
        // Such as those the editor leaves at a citation inserted before them.
        ["", "", ""].forEach(() => paragraph.AddElement(new Paragraph([""]).elements[0], 1));

        await makeLinks().remove();

        expect(paragraph.read).toBe("Start (Adler, 2001)(Brown, 2002) end.");
        expect(paragraph.fieldRuns).toBe(8);
    });

    it("leave no empty run inside a citation", async () => {
        const paragraph = new Paragraph([...FIELD, "(see ", "Adler", ", 2001)", "<end>"]);
        openDocument(paragraph);
        const see = { id: "1", text: "(see Adler, 2001)", sources: [{ itemId: "A", start: 5, end: 10 }] };

        await makeLinks().update([see], "bib", entries);
        expect(paragraph.read).toBe("(see {Adler}, 2001)");

        tasks = [];
        await makeLinks().update([see], "bib", entries);
        expect(tasks.map((task) => task.name)).not.toContain("write");
    });

    it("are not looked for in the numbers of the bibliography", async () => {
        const paragraph = new Paragraph([...FIELD, "[1]", "<end> text"]);
        const numbered = [{ itemIds: ["A"], text: "[1]First." }];
        openDocument(paragraph, [entryParagraph("numbered", ["[1]", "First."])]);

        await makeLinks().update([{ id: "1", text: "[1]", sources: [{ itemId: "A", start: 1, end: 2 }] }], "bib", numbered);

        expect(selected).toEqual([]);
        expect(paragraph.read).toBe("[{1}] text");
    });
});
