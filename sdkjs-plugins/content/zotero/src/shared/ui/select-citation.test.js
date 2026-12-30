// The list of found sources, as each plugin lays it out in its index.html:
// both plugins share the component, so it has to find its way in both.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SelectCitationsComponent } from "./select-citation.js";

const CONTENT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

/** @param {string} plugin */
function loadLayout(plugin) {
    const html = readFileSync(resolve(CONTENT, plugin, "index.html"), "utf8");
    document.body.innerHTML = html.slice(html.indexOf("<body"), html.lastIndexOf("</body>"));
}

/**
 * @param {string} id
 * @param {string} family
 * @param {string} title
 */
function item(id, family, title) {
    return { id: id, type: "book", title: title, author: [{ family: family, given: "J." }], issued: { "date-parts": [[2020]] } };
}

const LAST_SEARCH = { text: "x", obj: null, groups: [], groupOrder: [], groupsHash: "" };

/** @param {HTMLElement} doc */
function titleOf(doc) {
    return doc.textContent || "";
}

describe("the authors of a source", () => {
    it.each([
        ["a person", [{ family: "Adams", given: "Z." }], "Adams, Z. 2020", "Adams, Z., 2020"],
        ["an organization in Mendeley", [{ family: "WHO", given: undefined }], "WHO. 2020", "WHO, 2020"],
        ["an organization in Zotero", [{ literal: "WHO" }], "WHO. 2020", "WHO, 2020"],
        ["a single name", [{ family: undefined, given: "Plato" }], "Plato. 2020", "Plato, 2020"],
        ["several", [{ literal: "WHO" }, {}, { family: "Adams", given: "Z." }], "WHO; Adams, Z. 2020", "WHO; Adams, Z., 2020"],
        ["none", undefined, "2020", "Alpha, 2020"],
    ])("are shown among the found and the chosen: %s", async (_, author, found, chosen) => {
        loadLayout("mendeley");
        const list = new SelectCitationsComponent("display-none", () => {}, () => false);
        const source = /** @type {any} */ (Object.assign(item("A1", "", "Alpha"), { author: author }));
        await list.displaySearchItems({ id: 1, items: [source] }, null, LAST_SEARCH);

        const doc = /** @type {HTMLElement} */ (document.querySelector("#docsHolder .doc"));
        expect(titleOf(doc).trim()).toBe(found + "Alpha");

        /** @type {HTMLElement} */ (doc.querySelector(".checkbox-container")).click();
        const line = /** @type {HTMLElement} */ (document.querySelector("#selectedHolder .selDoc span"));
        expect(line.textContent).toBe(chosen);
        expect(line.title).toBe(chosen);
    });
});

describe.each(["zotero", "mendeley"])("SelectCitationsComponent in the %s layout", (plugin) => {
    it("lists the found sources, the ones the document cites first", async () => {
        loadLayout(plugin);
        const list = new SelectCitationsComponent("display-none", () => {}, () => false);
        list.setUsedItemKeys(new Set(["B2"]));

        const shown = await list.displaySearchItems(
            { id: 1, items: [item("A1", "Adams", "Alpha"), item("B2", "Brown", "Beta"), item("C3", "Clark", "Gamma")] },
            null,
            LAST_SEARCH,
        );

        expect(shown).toBe(3);
        const docs = /** @type {Array<HTMLElement>} */ (Array.from(document.querySelectorAll("#docsHolder .doc")));
        expect(docs).toHaveLength(3);
        expect(titleOf(docs[0])).toContain("Beta");
        expect(document.querySelector("#docsHolder > .docs-priority")).not.toBeNull();
    });

    it("selects a source when its box is checked, and drops it on cancel", async () => {
        loadLayout(plugin);
        const list = new SelectCitationsComponent("display-none", () => {}, () => false);
        /** @type {Array<number>} */
        const counts = [];
        list.subscribe((count) => counts.push(count));
        await list.displaySearchItems({ id: 1, items: [item("A1", "Adams", "Alpha")] }, null, LAST_SEARCH);

        /** @type {HTMLElement} */ (document.querySelector("#docsHolder .checkbox-container")).click();

        expect(Object.keys(list.getSelectedItems())).toEqual(["A1"]);
        expect(document.querySelectorAll("#selectedHolder .selDoc")).toHaveLength(1);

        /** @type {HTMLElement} */ (document.getElementById("cancelSelectBtn")).click();

        expect(Object.keys(list.getSelectedItems())).toEqual([]);
        expect(counts[counts.length - 1]).toBe(0);
    });

    it("selects a source by a click on its title too", async () => {
        loadLayout(plugin);
        const list = new SelectCitationsComponent("display-none", () => {}, () => false);
        await list.displaySearchItems({ id: 1, items: [item("A1", "Adams", "Alpha")] }, null, LAST_SEARCH);
        const title = /** @type {HTMLElement} */ (document.querySelector("#docsHolder .docInfo > div"));

        title.click();
        expect(Object.keys(list.getSelectedItems())).toEqual(["A1"]);
        expect(document.querySelector("#docsHolder .checkbox--checked")).not.toBeNull();
        expect(document.activeElement?.closest(".doc")).not.toBeNull();

        title.click();
        expect(Object.keys(list.getSelectedItems())).toEqual([]);
    });

    it("names a place once above the pages of it", () => {
        loadLayout(plugin);
        const list = new SelectCitationsComponent("display-none", () => {}, () => false);
        const place = { name: "Beta", path: "My Library / Beta" };
        const headings = () => Array.from(document.querySelectorAll(".docs-heading")).map((h) => h.textContent);

        expect(list.showItems([item("A1", "Adams", "Alpha")], place)).toBe(1);
        list.showItems([item("B2", "Brown", "Beta")], place);
        list.showItems([], { name: "Empty", path: "" });
        expect(headings()).toEqual(["Beta"]);

        list.clearLibrary();
        list.showItems([item("A1", "Adams", "Alpha")], place);
        list.showItems([item("C3", "Clark", "Gamma")], null);
        expect(headings()).toEqual(["Beta"]);
    });

    it("names the block of what the document cites when the places are named", () => {
        loadLayout(plugin);
        const list = new SelectCitationsComponent("display-none", () => {}, () => false);
        const place = { name: "Beta", path: "My Library / Beta" };
        const lines = () => Array.from(document.querySelectorAll("#docsHolder .docs-heading, #docsHolder .doc")).map((el) =>
            el.classList.contains("doc") ? "-" : el.textContent,
        );
        list.setUsedItemKeys(new Set(["B2", "D4"]));

        list.showItems([item("A1", "Adams", "Alpha"), item("D4", "Davis", "Delta")], place);
        list.showItems([item("B2", "Brown", "Beta")], place);
        expect(lines()).toEqual(["Cited in this document", "-", "-", "Beta", "-"]);

        list.clearLibrary();
        list.showItems([item("A1", "Adams", "Alpha"), item("B2", "Brown", "Beta")], null);
        expect(lines()).toEqual(["-", "-"]);
    });

    it("keeps a block above the rest, below what the document cites", () => {
        loadLayout(plugin);
        const list = new SelectCitationsComponent("display-none", () => {}, () => false);
        const place = { name: "Beta", path: "My Library / Beta" };
        const lines = () => Array.from(document.querySelectorAll("#docsHolder .docs-heading, #docsHolder .doc")).map((el) =>
            el.classList.contains("doc") ? "-" : el.textContent,
        );
        list.setUsedItemKeys(new Set(["B2"]));

        list.showItems([item("A1", "Adams", "Alpha")], place);
        expect(list.showItemsOnTop([], "Tagged")).toBe(0);
        expect(lines()).toEqual(["Beta", "-"]);

        expect(list.showItemsOnTop([item("B2", "Brown", "Beta"), item("C3", "Clark", "Gamma")], "Tagged")).toBe(2);
        list.showItemsOnTop([item("D4", "Davis", "Delta")], "Tagged");
        expect(lines()).toEqual(["Cited in this document", "-", "Tagged", "-", "-", "Beta", "-"]);

        list.clearLibrary();
        list.showItemsOnTop([item("C3", "Clark", "Gamma")], "Tagged");
        expect(lines()).toEqual(["Tagged", "-"]);
    });

    it("tells whether it says that nothing was found", async () => {
        loadLayout(plugin);
        // The class both plugins hide elements with, as the layout starts.
        const list = new SelectCitationsComponent("hidden", () => {}, () => false);
        expect(list.isNothingFoundShown()).toBe(false);

        list.displayNothingFound();
        expect(list.isNothingFoundShown()).toBe(true);

        list.clearLibrary();
        expect(list.isNothingFoundShown()).toBe(false);
    });
});
