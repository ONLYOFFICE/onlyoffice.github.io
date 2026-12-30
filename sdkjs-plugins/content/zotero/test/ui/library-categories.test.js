// The choice of libraries and collections in the panel: what is searched for
// it, the row it folds into, and what is remembered of it.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LibraryCategories } from "../../src/app/ui/library-categories.js";

const COLLECTIONS = [
    { key: "B", name: "Beta", parentCollection: null, numItems: 3 },
    { key: "A", name: "Alpha", parentCollection: null, numItems: 2 },
    { key: "S", name: "Sub", parentCollection: "A", numItems: 1 },
    { key: "E", name: "Empty", parentCollection: "A", numItems: 0 },
];

/** @type {HTMLElement} */
let box;

beforeEach(() => {
    document.body.innerHTML = "<div id='box'><div id='sources'></div></div>";
    box = /** @type {HTMLElement} */ (document.getElementById("box"));
});

/** @param {(groupId: string|null) => Promise<Array<any>>} [loadCollections] */
function makeCategories(loadCollections) {
    const categories = new LibraryCategories(box, loadCollections || (async () => COLLECTIONS));
    categories.setGroups([{ id: 7, name: "Lab" }]);
    return categories;
}

/** @param {string} text @param {string} part */
const click = (text, part) => {
    const row = Array.from(box.querySelectorAll(".tree-view-row")).find(
        (r) => r.querySelector(".tree-view-label")?.textContent === text,
    );
    /** @type {HTMLElement} */ (row?.querySelector(".tree-view-" + part)).click();
};
const chips = () => Array.from(box.querySelectorAll(".categories-chip")).map((c) => c.firstChild?.textContent);
/** @param {LibraryCategories} categories */
const placesOf = async (categories) =>
    (await categories.getPlaces()).map((p) => (p.groupId || "mine") + ":" + (p.collectionKey || "*"));
const saved = () => JSON.parse(localStorage.getItem("selectedGroups") || "null");
const collectionsShown = () => vi.waitFor(() => expect(box.textContent).toContain("Alpha"));

describe("LibraryCategories", () => {
    it("begins with all libraries", async () => {
        const categories = makeCategories();

        expect(await placesOf(categories)).toEqual(["mine:*", "7:*"]);
        expect(chips()).toEqual(["My Library", "Group Libraries"]);
        expect(saved()).toBeNull();
    });

    it("gives a collection with those beneath it, which can be left out", async () => {
        const categories = makeCategories();
        const onChange = vi.fn();
        categories.subscribe(onChange);
        await collectionsShown();

        click("Alpha", "only");
        // The empty one is not asked for.
        expect(await placesOf(categories)).toEqual(["mine:A", "mine:S"]);
        expect(chips()).toEqual(["Alpha"]);
        expect(saved()).toEqual(["my_library:A"]);

        click("Sub", "label");
        click("Empty", "label");
        expect(await placesOf(categories)).toEqual(["mine:A"]);
        expect(saved()).toEqual(["=my_library:A"]);
        expect(onChange).toHaveBeenCalledTimes(3);
    });

    it("names a place with what it is in", async () => {
        const categories = makeCategories();
        await collectionsShown();
        click("Sub", "only");

        expect((await categories.getPlaces())[0]).toMatchObject({
            name: "Sub",
            path: "My Library / Alpha / Sub",
        });
    });

    it("checks what 2.1.0 saved, once the collections are there", async () => {
        localStorage.setItem("selectedGroups", JSON.stringify(["7:A", "my_library:B"]));
        const categories = makeCategories();

        expect(await placesOf(categories)).toEqual(["mine:B", "7:A", "7:S"]);
        expect(chips()).toEqual(["Beta", "Alpha"]);
    });

    it("checks a collection saved without what is beneath it", async () => {
        localStorage.setItem("selectedGroups", JSON.stringify(["=7:A"]));

        expect(await placesOf(makeCategories())).toEqual(["7:A"]);
    });

    it("begins with all libraries when nothing saved is there any more", async () => {
        localStorage.setItem("selectedGroups", JSON.stringify(["7:GONE", "9"]));

        expect(await placesOf(makeCategories())).toEqual(["mine:*", "7:*"]);
    });

    it("does not make a new choice wait for the one being restored", async () => {
        localStorage.setItem("selectedGroups", JSON.stringify(["7:A"]));
        const categories = makeCategories((groupId) =>
            groupId ? new Promise(() => {}) : Promise.resolve(COLLECTIONS),
        );
        await collectionsShown();
        click("Beta", "only");

        expect(await placesOf(categories)).toEqual(["mine:B"]);
    });

    it("takes up the translations that come after the libraries", async () => {
        const categories = makeCategories();
        await collectionsShown();
        window.Asc.plugin.tr = (/** @type {string} */ text) => (text === "My Library" ? "Meine Bibliothek" : text);

        categories.translate();

        expect(box.querySelector(".tree-view-label")?.textContent).toBe("Meine Bibliothek");
        expect(chips()).toEqual(["Meine Bibliothek", "Group Libraries"]);
        expect((await categories.getPlaces())[0].name).toBe("Meine Bibliothek");
    });

    it("names what the row has room for and counts the rest", async () => {
        localStorage.setItem("selectedGroups", JSON.stringify(["my_library:A", "my_library:B", "7"]));
        const categories = makeCategories();
        const row = /** @type {HTMLElement} */ (box.querySelector(".categories-chips"));
        const shown = () => Array.from(row.querySelectorAll(".categories-chip")).filter((c) => /** @type {HTMLElement} */ (c).style.display !== "none");
        // Each chip takes 100 pixels here.
        Object.defineProperty(row, "clientWidth", { get: () => 150 });
        Object.defineProperty(row, "scrollWidth", { get: () => shown().length * 100 });
        await categories.getPlaces();

        const count = /** @type {HTMLElement} */ (row.lastChild);
        expect(shown().map((chip) => chip.firstChild?.textContent)).toEqual(["Alpha"]);
        expect(count.textContent).toBe("+2");
        expect(count.title).toBe("My Library / Beta\nGroup Libraries");
    });

    it("drops a place by the cross on its chip", async () => {
        const categories = makeCategories();
        const onChange = vi.fn();
        categories.subscribe(onChange);
        await collectionsShown();

        /** @type {HTMLElement} */ (box.querySelector(".categories-chip-remove")).click();

        expect(await placesOf(categories)).toEqual(["7:*"]);
        expect(onChange).toHaveBeenCalledTimes(1);
        // It does not open the tree.
        expect(box.classList.contains("categories-collapsed")).toBe(true);
    });

    it("asks for nothing until the libraries are known", () => {
        const categories = new LibraryCategories(box, async () => COLLECTIONS);
        categories.translate();

        expect(box.classList.contains("categories-empty")).toBe(false);
        expect(box.querySelector(".categories-chips")?.textContent).toBe("");
    });

    it("asks for a choice when nothing is checked", async () => {
        const categories = makeCategories();
        await collectionsShown();
        expect(box.classList.contains("categories-empty")).toBe(false);

        click("My Library", "label");
        click("Group Libraries", "label");
        expect(await placesOf(categories)).toEqual([]);
        expect(box.classList.contains("categories-empty")).toBe(true);

        click("Beta", "label");
        expect(box.classList.contains("categories-empty")).toBe(false);
    });

    it("opens by the button, pressed while the tree is there, and stays so the next time", () => {
        const button = () => /** @type {HTMLButtonElement} */ (box.querySelector(".categories-header button"));
        const isFolded = () => {
            const bFolded = box.classList.contains("categories-collapsed");
            expect(button().classList.contains("custom-button-pressed")).toBe(!bFolded);
            expect(button().getAttribute("aria-pressed")).toBe(String(!bFolded));
            return bFolded;
        };
        const reopen = () => {
            box.className = "";
            box.innerHTML = "";
            return makeCategories();
        };
        makeCategories();
        expect(isFolded()).toBe(true);
        button().click();
        expect(isFolded()).toBe(false);

        reopen();
        expect(isFolded()).toBe(false);
        button().click();
        const categories = reopen();
        expect(isFolded()).toBe(true);
        categories.open();
        expect(isFolded()).toBe(false);
    });
});
