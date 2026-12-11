// Run from the repository root: node --test sdkjs-plugins/v2/tests/check-tree.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { CheckTree } from "../oo-check-tree.js";

function library() {
    const marks = new CheckTree();
    marks.setRoots([
        { id: "a", text: "Articles", children: [
            { id: "a1", text: "2023" },
            { id: "a2", text: "2024", children: [{ id: "a2x", text: "Draft" }, { id: "a2y", text: "Final" }] }
        ] },
        { id: "b", text: "Books", lazy: true },
        { id: "c", text: "Notes" }
    ]);
    return marks;
}

test("every node starts unchecked", () => {
    const marks = library();
    assert.equal(marks.getState("a"), "unchecked");
    assert.deepEqual(marks.getCheckedIds(), []);
});

test("checking a branch checks its subtree and lists only the branch", () => {
    const marks = library();
    assert.equal(marks.toggle("a"), true);
    assert.equal(marks.getState("a2y"), "checked");
    assert.deepEqual(marks.getCheckedIds(), ["a"]);
});

test("a branch with some children checked is indeterminate", () => {
    const marks = library();
    marks.setChecked("a2x", true);
    assert.equal(marks.getState("a2"), "indeterminate");
    assert.equal(marks.getState("a"), "indeterminate");
    assert.deepEqual(marks.getCheckedIds(), ["a2x"]);
});

test("toggling an indeterminate branch checks it whole", () => {
    const marks = library();
    marks.setChecked("a1", true);
    assert.equal(marks.toggle("a"), true);
    assert.equal(marks.getState("a"), "checked");
    assert.equal(marks.toggle("a"), false);
    assert.equal(marks.getState("a1"), "unchecked");
});

test("the last child checked makes the parent checked", () => {
    const marks = library();
    marks.setChecked("a1", true);
    marks.setChecked("a2x", true);
    marks.setChecked("a2y", true);
    assert.equal(marks.getState("a"), "checked");
    assert.deepEqual(marks.getCheckedIds(), ["a"]);
});

test("children loaded later inherit the mark of their parent", () => {
    const marks = library();
    marks.setChecked("b", true);
    assert.equal(marks.getState("b"), "checked");
    marks.setChildren("b", [{ id: "b1", text: "Novels" }, { id: "b2", text: "Poems" }]);
    assert.equal(marks.getState("b1"), "checked");
    assert.deepEqual(marks.getCheckedIds(), ["b"]);
});

test("children given again keep the marks inside an indeterminate branch", () => {
    const marks = library();
    marks.setChildren("b", [{ id: "b1", text: "Novels" }, { id: "b2", text: "Poems" }]);
    marks.setChecked("b2", true);
    marks.setChildren("b", [{ id: "b2", text: "Poems" }, { id: "b3", text: "Plays" }]);
    assert.equal(marks.getState("b2"), "checked");
    assert.equal(marks.getState("b3"), "unchecked");
    assert.equal(marks.getNode("b1"), null);
});

test("setCheckedIds() takes back what getCheckedIds() gives", () => {
    const marks = library();
    marks.setCheckedIds(["a2", "c", "unknown"]);
    assert.deepEqual(marks.getCheckedIds(), ["a2", "c"]);
    const copy = library();
    copy.setCheckedIds(marks.getCheckedIds());
    assert.equal(copy.getState("a"), "indeterminate");
    assert.equal(copy.getState("a2x"), "checked");
});

test("a leaf without lazy has an empty list of children", () => {
    const marks = library();
    assert.deepEqual(marks.getNode("c").children, []);
    assert.equal(marks.getNode("b").children, null);
    assert.equal(marks.getNode("a1").parent.id, "a");
});
