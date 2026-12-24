// What the list of sources shows for the chosen places and the search text,
// and in what order it is asked for.
import { beforeEach, describe, expect, it, vi } from "vitest";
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
/** @type {any} */
let options;
/** @type {SourceSearch} */
let search;

beforeEach(() => {
    shown = [];
    requests = [];
    pages = {};
    isRoomLeft = false;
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
    };
    options = { getUsedItemKeys: async () => new Set(), onLoading: vi.fn(), onError: vi.fn() };
    const sdk = {
        browseItems: async (/** @type {any} */ groupId, /** @type {any} */ key, /** @type {string} */ text) => {
            const name = key || groupId || "Mine";
            requests.push(name + (text ? "?" + text : ""));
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
