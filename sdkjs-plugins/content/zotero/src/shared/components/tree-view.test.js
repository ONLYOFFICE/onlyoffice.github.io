// The tree of libraries and collections in the panel: a row checks its node,
// "Only" unchecks the others, an arrow opens a branch, which is loaded when
// first opened.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CheckTree } from "./check-tree.js";
import { TreeView } from "./tree-view.js";

/** @type {HTMLElement} */
let box;
/** @type {CheckTree} */
let tree;
let changes = 0;

beforeEach(() => {
    box = document.createElement("div");
    document.body.innerHTML = "";
    document.body.appendChild(box);
    changes = 0;
});

/** @param {(id: string) => Promise<Array<any>>} [loadChildren] */
function show(loadChildren) {
    tree = new CheckTree();
    tree.setRoots([
        { id: "mine", text: "My Library", holds: "all", lazy: true },
        {
            id: "groups",
            text: "Group Libraries",
            holds: "children",
            children: [{ id: "7", text: "Lab" }, { id: "8", text: "Club" }],
        },
    ]);
    const view = new TreeView(box, tree, { loadChildren, getTexts: () => ({ loading: "...", only: "Only" }) });
    view.subscribe(() => changes++);
    view.render();
    return view;
}

/** @param {string} text */
const row = (text) =>
    /** @type {HTMLElement} */ (
        Array.from(box.querySelectorAll(".tree-view-row")).find(
            (r) => r.querySelector(".tree-view-label")?.textContent === text,
        )
    );
/** @param {string} text */
const isInView = (text) => {
    for (let el = row(text)?.parentElement; el && el !== box; el = el.parentElement) {
        if (el.style.display === "none") return false;
    }
    return !!row(text);
};
/** @param {string} text @param {string} part */
const click = (text, part) =>
    /** @type {HTMLElement} */ (row(text).querySelector(".tree-view-" + part)).click();
/** @param {string} text @param {string} key */
const press = (text, key) =>
    row(text).dispatchEvent(new KeyboardEvent("keydown", { key: key, bubbles: true }));
const checked = () => tree.getChecked().map(({ node }) => node.id);

describe("TreeView", () => {
    it("checks any number of nodes, by the checkbox as by the name", () => {
        show();
        click("Lab", "label");
        expect(row("Group Libraries").getAttribute("aria-checked")).toBe("mixed");
        click("My Library", "checkbox");

        expect(checked()).toEqual(["mine", "7"]);
        expect(row("Lab").getAttribute("aria-checked")).toBe("true");

        click("Lab", "checkbox");
        expect(checked()).toEqual(["mine"]);
        expect(changes).toBe(3);
    });

    it("unchecks the others by the button of a node", () => {
        show();
        click("Group Libraries", "checkbox");
        click("Lab", "only");

        expect(checked()).toEqual(["7"]);
        expect(row("Club").getAttribute("aria-checked")).toBe("false");
    });

    it("loads the children once, when the node is first opened", async () => {
        const load = vi.fn(async () => [{ id: "mine:A", text: "Methods" }]);
        const view = show(load);
        expect(load).not.toHaveBeenCalled();

        view.expand("mine");
        await vi.waitFor(() => expect(isInView("Methods")).toBe(true));
        click("My Library", "expander");
        expect(isInView("Methods")).toBe(false);
        click("My Library", "expander");

        expect(isInView("Methods")).toBe(true);
        expect(load).toHaveBeenCalledTimes(1);
        expect(changes).toBe(0);
        expect(row("Methods").hasAttribute("aria-expanded")).toBe(false);
    });

    it("loads the children of a closed node without opening it", async () => {
        const view = show(async () => [{ id: "mine:A", text: "Methods" }]);

        await view.load("mine");

        expect(tree.getNode("mine:A")).not.toBeNull();
        expect(isInView("Methods")).toBe(false);
    });

    it("asks for the children again after a failure", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        const load = vi
            .fn()
            .mockRejectedValueOnce(new Error("offline"))
            .mockResolvedValueOnce([{ id: "mine:A", text: "Methods" }]);
        show(load);

        click("My Library", "expander");
        await vi.waitFor(() => expect(row("My Library").getAttribute("aria-expanded")).toBe("false"));
        click("My Library", "expander");

        await vi.waitFor(() => expect(isInView("Methods")).toBe(true));
    });

    it("works from the keyboard", () => {
        show();
        row("Group Libraries").focus();
        press("Group Libraries", "ArrowRight");
        press("Group Libraries", "ArrowDown");
        expect(document.activeElement).toBe(row("Lab"));

        press("Lab", " ");
        press("Club", "Enter");
        expect(checked()).toEqual(["groups"]);
        row("Lab").querySelector(".tree-view-only")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        expect(checked()).toEqual(["7"]);

        press("Lab", "ArrowLeft");
        expect(document.activeElement).toBe(row("Group Libraries"));
        press("Group Libraries", "ArrowUp");
        expect(document.activeElement).toBe(row("My Library"));
    });
});
