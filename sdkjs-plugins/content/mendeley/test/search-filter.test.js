// The places the search filter offers: my library and the public catalog.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SearchFilterComponents } from "../src/app/ui/search-filter.js";

beforeEach(() => {
    const html = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../index.html"), "utf8");
    document.body.innerHTML = html.slice(html.indexOf("<body"), html.lastIndexOf("</body>"));
});

/** @returns {HTMLButtonElement} */
function filterButton() {
    return /** @type {HTMLButtonElement} */ (document.getElementById("filterButton"));
}

/**
 * Presses Enter in the search field and returns where the search was sent.
 * @param {SearchFilterComponents} filter
 * @returns {Array<string>}
 */
function searchedPlaces(filter) {
    /** @type {Array<string>} */
    let places = [];
    filter.subscribe((/** @type {string} */ text, /** @type {Array<string>} */ selected) => { places = selected; });
    const field = /** @type {HTMLInputElement} */ (document.getElementById("searchField"));
    field.value = "climate";
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    return places;
}

describe("SearchFilterComponents places", () => {
    it("offers my library and the public catalog, my library checked at first", () => {
        const filter = new SearchFilterComponents();
        filter.setPlaces(false);

        expect(filterButton().disabled).toBe(false);
        expect(searchedPlaces(filter)).toEqual(["library"]);
        expect(filter.searchesEverywhere()).toBe(false);
    });

    it("checks what was checked last time", () => {
        localStorage.setItem("mendSearchPlaces", JSON.stringify(["library", "catalog"]));
        const filter = new SearchFilterComponents();
        filter.setPlaces(false);

        expect(searchedPlaces(filter)).toEqual(["library", "catalog"]);
        expect(filter.searchesEverywhere()).toBe(true);
    });

    it("opens itself when nothing is checked", async () => {
        localStorage.setItem("mendSearchPlaces", "[]");
        const filter = new SearchFilterComponents();
        filter.setPlaces(false);

        expect(searchedPlaces(filter)).toEqual([]);
        const dropdown = /** @type {HTMLElement} */ (document.querySelector("#librarySelectList .selectbox-dropdown"));
        await vi.waitFor(() => expect(dropdown.style.display).toBe("block"));
    });

    it("is off when signed in to the public catalog only", () => {
        const filter = new SearchFilterComponents();
        filter.setPlaces(false);
        filter.setPlaces(true);

        expect(filterButton().disabled).toBe(true);
        expect(searchedPlaces(filter)).toEqual([]);
        expect(filter.searchesEverywhere()).toBe(true);
    });
});
