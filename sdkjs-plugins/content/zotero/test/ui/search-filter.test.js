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
    document.body.innerHTML = "<div id='libraryBrowser'><input id='searchField'></div>";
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
});
