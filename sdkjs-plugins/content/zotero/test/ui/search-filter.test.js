// The search field of the panel: when it asks for another search.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SearchFilterComponents } from "../../src/app/ui/search-filter.js";

/** @type {HTMLInputElement} */
let field;
/** @type {SearchFilterComponents} */
let filter;
const onChange = vi.fn();
const onSearch = vi.fn();

beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = "<div id='libraryBrowser'><input id='searchField'><button id='searchTagsBtn'></button></div>";
    field = /** @type {HTMLInputElement} */ (document.getElementById("searchField"));
    filter = new SearchFilterComponents(async () => []);
    filter.addGroups([]);
    onChange.mockClear();
    onSearch.mockClear();
    filter.onChange(onChange);
    filter.subscribe(onSearch);
});

/** @param {string} text */
function type(text) {
    field.focus();
    field.value = text;
    field.dispatchEvent(new Event("input", { bubbles: true }));
}
const cross = () => /** @type {HTMLElement} */ (document.querySelector(".input-field-clear"));

describe("SearchFilterComponents", () => {
    it("searches for what is typed once it is entered", () => {
        type("study");
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onSearch).not.toHaveBeenCalled();

        field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        expect(onSearch).toHaveBeenCalledTimes(1);
        expect(filter.getText()).toBe("study");
    });

    it("searches anew at once when the field is cleared by its cross", () => {
        expect(cross().style.display).toBe("none");
        type("study");
        expect(cross().style.display).toBe("block");

        // Pressed, it leaves the focus in the field: no search for the old text.
        expect(cross().dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }))).toBe(false);
        expect(onSearch).not.toHaveBeenCalled();
        cross().click();

        expect(filter.getText()).toBe("");
        expect(onSearch).toHaveBeenCalledTimes(1);
        expect(cross().style.display).toBe("none");
        expect(document.activeElement).toBe(field);
    });

    it("searches by tags too while the button is pressed, and remembers it", () => {
        const button = /** @type {HTMLElement} */ (document.getElementById("searchTagsBtn"));
        expect(filter.isTagSearchOn()).toBe(false);
        expect(button.getAttribute("aria-pressed")).toBe("false");
        type("study");
        onChange.mockClear();

        // Pressed, it leaves the focus in the field: one search, not two.
        expect(button.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }))).toBe(false);
        onSearch.mockImplementationOnce(() => expect(filter.isTagSearchOn()).toBe(true));
        button.click();
        expect(onSearch).toHaveBeenCalledTimes(1);
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(button.getAttribute("aria-pressed")).toBe("true");
        expect(field.placeholder).toBe("Search by author, title, year or tag");

        button.dispatchEvent(new Event("mouseenter"));
        expect(onSearch).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem("zoteroSearchTags")).toBe("true");

        button.click();
        expect(filter.isTagSearchOn()).toBe(false);
        expect(field.placeholder).toBe("Search by author, title or year");
    });
});
