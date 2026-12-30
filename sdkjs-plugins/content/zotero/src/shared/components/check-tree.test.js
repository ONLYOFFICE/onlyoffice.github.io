// The marks of the tree of libraries and collections: a collection has a mark
// of its own, a library covers all that is in it, a heading only sums up.
import { beforeEach, describe, expect, it } from "vitest";
import { CheckTree } from "./check-tree.js";

/** @type {CheckTree} */
let tree;

beforeEach(() => {
    tree = new CheckTree();
    tree.setRoots([
        { id: "mine", text: "My Library", holds: "all", lazy: true },
        {
            id: "groups",
            text: "Group Libraries",
            holds: "children",
            children: [
                { id: "7", text: "Lab", holds: "all", lazy: true },
                { id: "8", text: "Club", holds: "all", lazy: true },
            ],
        },
    ]);
    tree.setChildren("mine", [
        { id: "A", text: "Alpha", children: [{ id: "A1", text: "One" }, { id: "A2", text: "Two" }] },
        { id: "B", text: "Beta" },
    ]);
});

const checked = () => tree.getChecked().map(({ node, isWhole }) => node.id + (isWhole ? "" : " alone"));

describe("CheckTree", () => {
    it("checks a node with all that is beneath it, and names it once", () => {
        tree.check("A");

        expect(["A", "A1", "A2", "mine"].map((id) => tree.getState(id))).toEqual([
            "checked",
            "checked",
            "checked",
            "indeterminate",
        ]);
        expect(checked()).toEqual(["A"]);
    });

    it("keeps a node checked when one beneath it is unchecked", () => {
        tree.check("A");
        tree.uncheck("A1");

        expect(tree.getState("A")).toBe("checked");
        expect(checked()).toEqual(["A alone", "A2"]);
    });

    it("checks a node without what is beneath it", () => {
        tree.checkAlone("A");
        expect(checked()).toEqual(["A alone"]);

        tree.uncheckAlone("A");
        expect(checked()).toEqual([]);
    });

    it("leaves what is beneath a node when only the node is unchecked", () => {
        tree.check("A");
        tree.uncheckAlone("A");

        expect(tree.getState("A")).toBe("indeterminate");
        expect(checked()).toEqual(["A1", "A2"]);
    });

    it("does not hold a library checked without one of its collections", () => {
        tree.checkAlone("mine");
        expect(checked()).toEqual(["mine"]);
        expect(tree.getState("A1")).toBe("checked");

        tree.uncheck("A1");
        expect(tree.getState("mine")).toBe("indeterminate");
        expect(checked()).toEqual(["A alone", "A2", "B"]);
    });

    it("sums up the children of a heading", () => {
        tree.check("7");
        expect(tree.getState("groups")).toBe("indeterminate");

        tree.check("8");
        expect(tree.getState("groups")).toBe("checked");
        expect(checked()).toEqual(["groups"]);
    });

    it("gives the children loaded later the mark of their library", () => {
        tree.check("7");
        tree.setChildren("7", [{ id: "7:A", text: "Methods" }]);
        tree.setChildren("8", [{ id: "8:A", text: "Plans" }]);

        expect(tree.getState("7:A")).toBe("checked");
        expect(tree.getState("8:A")).toBe("unchecked");
    });
});
