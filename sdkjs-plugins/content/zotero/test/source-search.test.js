// What the list of sources shows for the chosen places and the search text,
// and in what order it is asked for.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SourceSearch } from "../src/app/source-search.js";

/** @param {string} name */
const place = (name) => ({
    groupId: name === "Mine" || name === "Coll" || name === "Next" ? null : name,
    collectionKey: name === "Coll" || name === "Next" ? name : null,
    name: name,
    path: name,
});
/** @param {string} id */
const item = (id) => ({ id: "http://zotero.org/users/1/items/" + id, title: id });

/** @type {Array<string>} what the list shows */
let shown;
/** @type {Array<string>} the requests, as "place" or "place?text" */
let requests;
/** @type {Object<string, Array<Array<Object> | Error>>} the pages of each place */
let pages;
/** @type {any} */
let list;
let isRoomLeft = false;
/** Whether the text is looked for among the tags. */
let isByTag = false;
/** @type {any} */
let options;
/** What the answers about the tags wait for. @type {Promise<void>|undefined} */
let tagAnswer;
/** @type {SourceSearch} */
let search;

beforeEach(() => {
    shown = [];
    tagAnswer = undefined;
    requests = [];
    pages = {};
    isRoomLeft = false;
    isByTag = false;
    /** @type {any} */
    let lastPlace = null;
    list = {
        clearLibrary: () => { shown = []; lastPlace = null; },
        setUsedItemKeys: vi.fn(),
        hasRoom: () => isRoomLeft,
        displayNothingFound: () => shown.push("nothing"),
        /** @param {Array<any>} items @param {any} from */
        showItems: (items, from) => {
            if (items.length && from && from !== lastPlace) shown.push("# " + from.name);
            if (items.length) lastPlace = from;
            shown.push(...items.map((i) => i.id));
            return items.length;
        },
        /** @param {Array<any>} items @param {string} heading */
        showItemsOnTop: (items, heading) => {
            const isFirst = !shown.includes("# " + heading);
            const end = shown.findIndex((line, i) => i > 0 && line.startsWith("#"));
            if (items.length && isFirst) shown.unshift("# " + heading, ...items.map((i) => i.id));
            else shown.splice(end < 0 ? shown.length : end, 0, ...items.map((i) => i.id));
            return items.length;
        },
    };
    options = { getUsedItemKeys: async () => new Set(), isTagSearchOn: () => isByTag, onLoading: vi.fn(), onError: vi.fn() };
    const sdk = {
        browseItems: async (/** @type {any} */ groupId, /** @type {any} */ key, /** @type {string} */ text) => {
            const name = key || groupId || "Mine";
            requests.push(name + (text ? "?" + text : ""));
            return answer(name, 0);
        },
        browseTaggedItems: async (/** @type {any} */ groupId, /** @type {Array<string>} */ keys, /** @type {string} */ tag) => {
            const name = "tag " + (keys.join("+") || groupId || "Mine");
            requests.push(name + "?" + tag);
            await tagAnswer;
            return answer(name, 0);
        },
    };
    search = new SourceSearch(/** @type {any} */ (sdk), list, options);
});

/** @param {string} name @param {number} index @returns {any} */
function answer(name, index) {
    const page = (pages[name] || [])[index] || [];
    if (page instanceof Error) throw page;
    /** @type {any} */
    const result = { items: page, id: 1 };
    if ((pages[name] || []).length > index + 1) {
        result.next = async () => {
            requests.push(name + " " + (index + 2));
            return answer(name, index + 1);
        };
    }
    return result;
}

describe("SourceSearch", () => {
    it("shows what one place holds, without a heading, page after page", async () => {
        pages = { Mine: [[item("A")], [item("B")]] };
        await search.run("", [place("Mine")]);
        expect(shown).toEqual(["A"]);
        expect(search.hasMore()).toBe(true);

        await search.loadMore();
        expect(shown).toEqual(["A", "B"]);
        expect(search.hasMore()).toBe(false);
    });

    it("reads several places one after another, each under its name, a source once", async () => {
        pages = { Mine: [[item("A")], [item("B")]], Coll: [[item("B"), item("C")]] };
        await search.run("", [place("Mine"), place("Coll")]);
        expect(requests).toEqual(["Mine"]);

        await search.loadMore();
        await search.loadMore();
        expect(shown).toEqual(["# Mine", "A", "B", "# Coll", "C"]);
        expect(requests).toEqual(["Mine", "Mine 2", "Coll"]);
    });

    it("looks for a text in all libraries at once, in the collections of one in turn", async () => {
        pages = { Coll: [[item("A")]], Next: [[item("B")]], 7: [[item("C")]] };
        await search.run("cell", [place("Coll"), place("Next"), place("7")]);
        expect(requests).toEqual(["Coll?cell", "7?cell"]);
        expect(shown).toEqual(["# Coll", "A", "# 7", "C"]);

        await search.loadMore();
        expect(shown).toEqual(["# Coll", "A", "# 7", "C", "# Next", "B"]);
    });

    it("goes on by itself while nothing is found or the list has room", async () => {
        pages = { Mine: [[]], Coll: [[item("A")]], 7: [[item("B")]] };
        await search.run("", [place("Mine"), place("Coll"), place("7")]);
        expect(shown).toEqual(["# Coll", "A"]);

        isRoomLeft = true;
        await search.fill();
        expect(shown).toEqual(["# Coll", "A", "# 7", "B"]);
    });

    it("says when nothing is found, and when no place is chosen", async () => {
        await search.run("cell", [place("Mine"), place("7")]);
        expect(shown).toEqual(["nothing"]);

        await search.run("", []);
        expect(shown).toEqual(["nothing"]);
        expect(options.onError).not.toHaveBeenCalled();
        expect(options.onLoading).toHaveBeenLastCalledWith(false);
    });

    it("does not search for the same again, unless it failed", async () => {
        pages = { Mine: [[item("A")]], 7: [new Error("offline")] };
        await search.run("", [place("Mine")]);
        await search.run("", [place("Mine")]);
        expect(requests).toEqual(["Mine"]);

        await search.run("", [place("7")]);
        await search.run("", [place("7")]);
        expect(requests).toEqual(["Mine", "7", "7"]);
        expect(options.onError).toHaveBeenCalledTimes(2);
    });

    it("shows the other libraries when one fails", async () => {
        pages = { Mine: [new Error("offline")], 7: [[item("B")]] };
        await search.run("cell", [place("Mine"), place("7")]);

        expect(shown).toEqual(["# 7", "B"]);
        expect(options.onError.mock.calls[0][0].message).toBe("offline");
    });

    it("drops the answers to a search that was replaced", async () => {
        pages = { Mine: [[item("A")]], 7: [[item("B")]] };
        const first = search.run("", [place("Mine")]);
        const second = search.run("", [place("7")]);
        await Promise.all([first, second]);

        expect(shown).toEqual(["B"]);
    });

    it("keeps the key, the library and the URI of a source", async () => {
        pages = { 7: [[item("A")]] };
        const showItems = vi.spyOn(list, "showItems");
        await search.run("", [place("7")]);

        expect(showItems.mock.calls[0][0]).toEqual([
            { id: "A", title: "A", groupID: 1, uris: ["http://zotero.org/users/1/items/A"] },
        ]);
    });
});

describe("SourceSearch by tags", () => {
    beforeEach(() => {
        isByTag = true;
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    /** @returns {() => void} lets the answers about the tags come */
    function holdTagAnswer() {
        vi.useFakeTimers();
        /** @type {() => void} */
        let release = () => {};
        tagAnswer = new Promise((resolve) => { release = resolve; });
        return release;
    }

    it("shows the tagged sources first, the found ones under the name of their place", async () => {
        pages = { "tag Mine": [[item("T"), item("A")]], Mine: [[item("A"), item("B")]] };
        await search.run("cell", [place("Mine")]);

        expect(requests).toEqual(["tag Mine?cell", "Mine?cell"]);
        expect(shown).toEqual(['# Tagged "cell"', "T", "A", "# Mine", "B"]);
    });

    it("leaves the list as it was when nothing has the tag", async () => {
        pages = { Mine: [[item("A")]] };
        await search.run("cell", [place("Mine")]);
        expect(shown).toEqual(["A"]);
    });

    it("does not ask about tags without a text", async () => {
        pages = { Mine: [[item("A")]] };
        await search.run("", [place("Mine")]);
        expect(requests).toEqual(["Mine"]);
    });

    it("puts the tagged sources of all libraries together, asking once about each", async () => {
        pages = { "tag Coll+Next": [[item("T")]], "tag 7": [[item("U")]], Coll: [[item("A")]], 7: [[item("B")]] };
        await search.run("cell", [place("Coll"), place("Next"), place("7")]);

        expect(requests).toEqual(["tag Coll+Next?cell", "Coll?cell", "7?cell", "tag 7?cell"]);
        expect(shown).toEqual(['# Tagged "cell"', "T", "U", "# Coll", "A", "# 7", "B"]);
    });

    it("shows all of the tagged sources before the found ones", async () => {
        pages = { "tag Mine": [[item("T")], [item("U")]], Mine: [[item("A")]] };
        await search.run("cell", [place("Mine")]);
        expect(shown).toEqual(['# Tagged "cell"', "T"]);

        await search.loadMore();
        await search.loadMore();
        expect(shown).toEqual(['# Tagged "cell"', "T", "U", "# Mine", "A"]);
        expect(search.hasMore()).toBe(false);
    });

    it("waits a second for the tags, then adds the late ones on top", async () => {
        const release = holdTagAnswer();
        pages = { "tag Mine": [[item("T"), item("A")], [item("U")]], Mine: [[item("A")], [item("B")]] };
        const done = search.run("cell", [place("Mine")]);
        await vi.advanceTimersByTimeAsync(900);
        expect(shown).toEqual([]);

        await vi.advanceTimersByTimeAsync(200);
        await done;
        expect(shown).toEqual(["# Mine", "A"]);
        expect(options.onLoading).toHaveBeenLastCalledWith(false);

        release();
        await vi.advanceTimersByTimeAsync(0);
        expect(shown).toEqual(['# Tagged "cell"', "T", "# Mine", "A"]);

        await search.loadMore();
        await search.loadMore();
        expect(shown).toEqual(['# Tagged "cell"', "T", "U", "# Mine", "A", "B"]);
    });

    it("does not hold up the other libraries when the tags are slow", async () => {
        const release = holdTagAnswer();
        pages = { "tag 7": [[item("T")]], Mine: [[item("A")]], 7: [[item("B")]] };
        const done = search.run("cell", [place("Mine"), place("7")]);
        expect(requests).toEqual(["tag Mine?cell", "Mine?cell", "7?cell"]);
        await vi.advanceTimersByTimeAsync(1100);
        await done;
        expect(shown).toEqual(["# Mine", "A", "# 7", "B"]);

        release();
        await vi.advanceTimersByTimeAsync(0);
        expect(shown).toEqual(['# Tagged "cell"', "T", "# Mine", "A", "# 7", "B"]);
    });

    it("says that nothing is found only once the tags have answered", async () => {
        const release = holdTagAnswer();
        const done = search.run("cell", [place("Mine")]);
        await vi.advanceTimersByTimeAsync(3000);
        expect(shown).toEqual([]);
        expect(options.onLoading).toHaveBeenLastCalledWith(true);

        release();
        await done;
        expect(shown).toEqual(["nothing"]);
        expect(options.onLoading).toHaveBeenLastCalledWith(false);
    });

    it("drops the late tags of a search that was replaced", async () => {
        const release = holdTagAnswer();
        pages = { "tag Mine": [[item("T")]], Mine: [[item("A")]], 7: [[item("B")]] };
        const first = search.run("cell", [place("Mine")]);
        await vi.advanceTimersByTimeAsync(1100);
        await first;
        await search.run("", [place("7")]);
        release();
        await vi.advanceTimersByTimeAsync(0);
        expect(shown).toEqual(["B"]);
    });

    it("keeps what the text is found in when the tags fail", async () => {
        const log = vi.spyOn(console, "error").mockImplementation(() => {});
        pages = { "tag Mine": [new Error("offline")], Mine: [[item("A")]] };
        await search.run("cell", [place("Mine")]);

        expect(shown).toEqual(["A"]);
        expect(options.onError).not.toHaveBeenCalled();
        expect(log).toHaveBeenCalled();
        log.mockRestore();
    });

    it("searches again once the option is changed", async () => {
        pages = { "tag Mine": [[item("T")]], Mine: [[item("A")]] };
        isByTag = false;
        await search.run("cell", [place("Mine")]);
        expect(shown).toEqual(["A"]);

        isByTag = true;
        await search.run("cell", [place("Mine")]);
        expect(shown).toEqual(['# Tagged "cell"', "T", "# Mine", "A"]);
    });
});
