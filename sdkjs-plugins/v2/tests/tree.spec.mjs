import { test, expect, openPage, activeDescendantText } from "./helpers.mjs";

const COLLECTIONS = `
<oo-tree id="t" checkable aria-label="Collections" style="height: 200px">
    <ul>
        <li data-id="a">Articles
            <ul>
                <li data-id="a1" data-checked>2023</li>
                <li data-id="a2">2024</li>
            </ul>
        </li>
        <li data-id="b" data-lazy>Books</li>
        <li data-id="c" data-disabled>Chapters</li>
    </ul>
</oo-tree>
<button id="after">After</button>`;

const FOLDERS = `
<oo-tree id="t" aria-label="Folder" style="height: 200px">
    <ul>
        <li data-id="docs">Documents
            <ul>
                <li data-id="work">Work
                    <ul><li data-id="reports" data-selected>Reports</li></ul>
                </li>
            </ul>
        </li>
        <li data-id="pics">Pictures</li>
    </ul>
</oo-tree>`;

function row(page, name) {
    return page.getByRole("treeitem", { name: name, exact: true });
}

async function countChanges(page) {
    await page.evaluate(() => {
        window.changes = 0;
        document.addEventListener("change", () => window.changes++);
    });
}

test("the list becomes a tree with levels, sizes and marks", async ({ page }) => {
    await openPage(page, COLLECTIONS);
    const tree = page.getByRole("tree", { name: "Collections" });
    await expect(tree).toHaveAttribute("data-oo-ready", "");
    await expect(tree).toHaveAttribute("tabindex", "0");
    await expect(tree).toHaveClass(/oo-tree--box/);
    await expect(tree.locator("ul")).toHaveCount(0);
    await expect(page.getByRole("treeitem")).toHaveText(["Articles", "Books", "Chapters"]);

    const articles = row(page, "Articles");
    await expect(articles).toHaveAttribute("aria-level", "1");
    await expect(articles).toHaveAttribute("aria-posinset", "1");
    await expect(articles).toHaveAttribute("aria-setsize", "3");
    await expect(articles).toHaveAttribute("aria-expanded", "false");
    await expect(articles).toHaveAttribute("aria-checked", "mixed");
    await expect(row(page, "Books")).toHaveAttribute("aria-expanded", "false");
    await expect(row(page, "Books")).toHaveAttribute("aria-checked", "false");
    await expect(row(page, "Chapters")).toHaveAttribute("aria-disabled", "true");
    await expect(row(page, "Chapters")).not.toHaveAttribute("aria-expanded");
    expect(await tree.evaluate((el) => el.getCheckedIds())).toEqual(["a1"]);
});

test("keys move, open, close and check; a disabled item is not checked", async ({ page }) => {
    await openPage(page, COLLECTIONS);
    await countChanges(page);
    const tree = page.getByRole("tree");
    await tree.focus();
    expect(await activeDescendantText(tree)).toBe("Articles");

    await page.keyboard.press("ArrowRight");
    await expect(row(page, "Articles")).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("treeitem")).toHaveText(["Articles", "2023", "2024", "Books", "Chapters"]);
    await expect(row(page, "2024")).toHaveAttribute("aria-level", "2");
    await expect(row(page, "2024")).toHaveAttribute("aria-posinset", "2");
    await expect(row(page, "2024")).toHaveAttribute("aria-setsize", "2");

    await page.keyboard.press("ArrowRight");
    expect(await activeDescendantText(tree)).toBe("2023");
    await page.keyboard.press("ArrowDown");
    expect(await activeDescendantText(tree)).toBe("2024");
    await page.keyboard.press(" ");
    await expect(row(page, "2024")).toHaveAttribute("aria-checked", "true");
    await expect(row(page, "Articles")).toHaveAttribute("aria-checked", "true");
    expect(await tree.evaluate((el) => el.getCheckedIds())).toEqual(["a"]);
    expect(await page.evaluate(() => window.changes)).toBe(1);

    await page.keyboard.press("ArrowLeft");
    expect(await activeDescendantText(tree)).toBe("Articles");
    await page.keyboard.press("Enter");
    await expect(row(page, "Articles")).toHaveAttribute("aria-checked", "false");
    await expect(row(page, "2023")).toHaveAttribute("aria-checked", "false");
    await page.keyboard.press("ArrowLeft");
    await expect(row(page, "Articles")).toHaveAttribute("aria-expanded", "false");

    await page.keyboard.press("End");
    expect(await activeDescendantText(tree)).toBe("Chapters");
    await page.keyboard.press(" ");
    await expect(row(page, "Chapters")).toHaveAttribute("aria-checked", "false");
    expect(await page.evaluate(() => window.changes)).toBe(2);

    await page.keyboard.press("Home");
    expect(await activeDescendantText(tree)).toBe("Articles");
    await page.keyboard.press("b");
    expect(await activeDescendantText(tree)).toBe("Books");
    await page.keyboard.press("PageUp");
    expect(await activeDescendantText(tree)).toBe("Articles");
    await page.keyboard.press("PageDown");
    expect(await activeDescendantText(tree)).toBe("Chapters");

    await page.keyboard.press("Tab");
    await expect(page.locator("#after")).toBeFocused();
});

test("a lazy branch is busy while its children load", async ({ page }) => {
    await openPage(page, COLLECTIONS);
    const tree = page.getByRole("tree");
    await tree.evaluate((el) => {
        el.loadChildren = (node) => new Promise((resolve) => {
            window.finishLoading = () => resolve([{ id: node.id + "1", text: "Novels" }, { id: node.id + "2", text: "Poems", lazy: true }]);
        });
    });
    expect(await tree.evaluate((el) => el.getNode("b").children)).toBeNull();

    const books = row(page, "Books");
    await books.locator(".oo-tree__caret").click();
    await expect(books).toHaveAttribute("aria-busy", "true");
    await expect(books).toHaveAttribute("aria-expanded", "false");
    await page.evaluate(() => window.finishLoading());

    await expect(books).not.toHaveAttribute("aria-busy");
    await expect(books).toHaveAttribute("aria-expanded", "true");
    await expect(row(page, "Novels")).toHaveAttribute("aria-level", "2");
    await expect(row(page, "Poems")).toHaveAttribute("aria-expanded", "false");
    expect(await tree.evaluate((el) => el.getNode("b").children.length)).toBe(2);

    await books.locator(".oo-tree__caret").click();
    await expect(books).toHaveAttribute("aria-expanded", "false");
    await expect(row(page, "Novels")).toHaveCount(0);
});

test("a failed load leaves the branch closed and says so in the console", async ({ page }) => {
    await openPage(page, COLLECTIONS);
    const tree = page.getByRole("tree");
    await tree.evaluate((el) => {
        el.loadChildren = () => Promise.reject(new Error("offline"));
    });
    await tree.evaluate((el) => el.expand("b"));
    await expect(row(page, "Books")).not.toHaveAttribute("aria-busy");
    await expect(row(page, "Books")).toHaveAttribute("aria-expanded", "false");
    expect(page.ooErrors.join("\n")).toContain("loadChildren failed");
    page.ooErrors.length = 0;
});

test("without checkable a click chooses one item and the value opens its branches", async ({ page }) => {
    await openPage(page, FOLDERS);
    await countChanges(page);
    const tree = page.getByRole("tree", { name: "Folder" });
    await expect(row(page, "Reports")).toHaveAttribute("aria-selected", "true");
    await expect(row(page, "Documents")).toHaveAttribute("aria-expanded", "true");
    await expect(row(page, "Work")).toHaveAttribute("aria-expanded", "true");
    await expect(row(page, "Reports")).not.toHaveAttribute("aria-checked");
    expect(await tree.evaluate((el) => el.value)).toBe("reports");

    await row(page, "Pictures").click();
    await expect(row(page, "Pictures")).toHaveAttribute("aria-selected", "true");
    await expect(row(page, "Reports")).toHaveAttribute("aria-selected", "false");
    expect(await tree.evaluate((el) => el.value)).toBe("pics");
    expect(await page.evaluate(() => window.changes)).toBe(1);

    await row(page, "Pictures").click();
    expect(await page.evaluate(() => window.changes)).toBe(1);

    await tree.evaluate((el) => {
        el.collapse("docs");
        el.value = "reports";
    });
    await expect(row(page, "Reports")).toHaveAttribute("aria-selected", "true");
    expect(await page.evaluate(() => window.changes)).toBe(1);
});

test("the cursor goes to the chosen item when the tree gets the focus", async ({ page }) => {
    await openPage(page, FOLDERS);
    const tree = page.getByRole("tree");
    await tree.focus();
    expect(await activeDescendantText(tree)).toBe("Reports");
    await page.keyboard.press("ArrowLeft");
    expect(await activeDescendantText(tree)).toBe("Work");
    await page.keyboard.press("ArrowLeft");
    await expect(row(page, "Work")).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Enter");
    expect(await tree.evaluate((el) => el.value)).toBe("work");
});

test("the filter keeps the items with every word and their parents", async ({ page }) => {
    await openPage(page, COLLECTIONS);
    const tree = page.getByRole("tree");
    expect(await tree.evaluate((el) => el.filter("2024"))).toBe(1);
    await expect(page.getByRole("treeitem")).toHaveText(["Articles", "2024"]);
    await expect(row(page, "Articles")).toHaveAttribute("aria-expanded", "true");
    await expect(row(page, "2024")).toHaveAttribute("aria-setsize", "1");

    expect(await tree.evaluate((el) => el.filter("nothing here"))).toBe(0);
    await expect(page.getByRole("treeitem")).toHaveCount(0);

    expect(await tree.evaluate((el) => el.filter(""))).toBe(3);
    await expect(page.getByRole("treeitem")).toHaveText(["Articles", "Books", "Chapters"]);
    await expect(row(page, "Articles")).toHaveAttribute("aria-expanded", "false");
});

test("nodes and checked ids from code", async ({ page }) => {
    await openPage(page, `<oo-tree checkable aria-label="Tags" style="height: 150px"></oo-tree>`);
    const tree = page.getByRole("tree");
    await tree.evaluate((el) => {
        el.setNodes([
            { id: "x", text: "Colors", children: [{ id: "x1", text: "Red" }, { id: "x2", text: "Blue" }] },
            { id: "y", text: "Shapes", lazy: true, data: { count: 4 } }
        ]);
        el.setCheckedIds(["x1", "x2"]);
    });
    await expect(row(page, "Colors")).toHaveAttribute("aria-checked", "true");
    expect(await tree.evaluate((el) => el.getCheckedIds())).toEqual(["x"]);
    expect(await tree.evaluate((el) => el.getNode("y").data)).toEqual({ count: 4 });
    await tree.evaluate((el) => el.expand("x"));
    await expect(row(page, "Red")).toHaveAttribute("aria-checked", "true");
});

test("in a right-to-left page ← opens a branch and → closes it", async ({ page }) => {
    await openPage(page, COLLECTIONS, { dir: "rtl" });
    const tree = page.getByRole("tree");
    await tree.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(row(page, "Articles")).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("ArrowLeft");
    expect(await activeDescendantText(tree)).toBe("2023");
    await page.keyboard.press("ArrowRight");
    expect(await activeDescendantText(tree)).toBe("Articles");
    await page.keyboard.press("ArrowRight");
    await expect(row(page, "Articles")).toHaveAttribute("aria-expanded", "false");
});

test.describe("inside <oo-select>", () => {
    const CHECKABLE = `
<span id="col-label">Collections</span>
<oo-select search search-placeholder="Search" empty-text="Nothing found" placeholder="All collections">
    <oo-tree checkable aria-labelledby="col-label">
        <ul>
            <li data-id="a">Articles
                <ul><li data-id="a1">2023</li><li data-id="a2">2024</li></ul>
            </li>
            <li data-id="b">Books</li>
        </ul>
    </oo-tree>
</oo-select>
<button id="after">After</button>`;

    const SINGLE = `
<oo-select>
    <oo-tree aria-label="Folder">
        <ul>
            <li data-id="docs">Documents<ul><li data-id="work">Work</li></ul></li>
            <li data-id="pics" data-selected>Pictures</li>
        </ul>
    </oo-tree>
</oo-select>`;

    test("the field is a combobox of a tree, named by the tree's label", async ({ page }) => {
        await openPage(page, CHECKABLE);
        const combobox = page.locator(".oo-select__combobox");
        const tree = page.locator("oo-tree");
        await expect(combobox).toHaveAttribute("role", "combobox");
        await expect(combobox).toHaveAttribute("aria-haspopup", "tree");
        await expect(combobox).toHaveAttribute("aria-controls", await tree.getAttribute("id"));
        await expect(combobox).toHaveAccessibleName("Collections");
        await expect(combobox).toHaveText("All collections");
        await expect(combobox).toHaveClass(/oo-select__combobox--placeholder/);
        await expect(tree).not.toHaveAttribute("tabindex");
        await expect(tree).not.toHaveClass(/oo-tree--box/);
        expect(await page.locator("oo-select").evaluate((el) => el.tree === document.querySelector("oo-tree"))).toBe(true);
    });

    test("the search finds items with their parents; checking keeps the list open", async ({ page }) => {
        await openPage(page, CHECKABLE);
        await countChanges(page);
        const combobox = page.locator(".oo-select__combobox");
        const search = page.getByRole("combobox", { name: "Search" });
        await combobox.click();
        await expect(search).toBeFocused();
        await expect(page.getByRole("tree")).toBeVisible();
        expect(await activeDescendantText(search)).toBe("Articles");

        await page.keyboard.type("2024");
        await expect(page.getByRole("treeitem")).toHaveText(["Articles", "2024"]);
        await page.keyboard.press("ArrowDown");
        expect(await activeDescendantText(search)).toBe("2024");
        await page.keyboard.press("Enter");
        await expect(row(page, "2024")).toHaveAttribute("aria-checked", "true");
        await expect(page.getByRole("tree")).toBeVisible();
        await expect(combobox).toHaveText("2024");
        expect(await page.evaluate(() => window.changes)).toBe(1);

        await page.keyboard.type("zz");
        await expect(page.getByText("Nothing found")).toBeVisible();

        await page.keyboard.press("Escape");
        await expect(page.getByRole("tree")).toBeHidden();
        await expect(combobox).toBeFocused();
        await expect(combobox).toHaveAttribute("aria-expanded", "false");
        expect(await page.locator("oo-tree").evaluate((el) => el.getCheckedIds())).toEqual(["a2"]);
    });

    test("← and → open and close branches while the search is empty", async ({ page }) => {
        await openPage(page, CHECKABLE);
        const search = page.getByRole("combobox", { name: "Search" });
        await page.locator(".oo-select__combobox").click();
        await page.keyboard.press("ArrowRight");
        await expect(row(page, "Articles")).toHaveAttribute("aria-expanded", "true");
        await page.keyboard.press("ArrowRight");
        expect(await activeDescendantText(search)).toBe("2023");
        await page.keyboard.press("ArrowLeft");
        await page.keyboard.press("ArrowLeft");
        await expect(row(page, "Articles")).toHaveAttribute("aria-expanded", "false");

        await page.keyboard.type("a");
        await page.keyboard.press("ArrowLeft");
        await expect(search).toHaveValue("a");
        expect(await search.evaluate((input) => input.selectionStart)).toBe(0);
    });

    test("a tree without checkboxes closes on a choice", async ({ page }) => {
        await openPage(page, SINGLE);
        const combobox = page.locator(".oo-select__combobox");
        await expect(combobox).toHaveText("Pictures");
        await combobox.focus();
        await page.keyboard.press("ArrowDown");
        await expect(combobox).toHaveAttribute("aria-expanded", "true");
        expect(await activeDescendantText(combobox)).toBe("Pictures");
        await page.keyboard.press("Home");
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("ArrowRight");
        expect(await activeDescendantText(combobox)).toBe("Work");
        await page.keyboard.press("Enter");
        await expect(combobox).toHaveAttribute("aria-expanded", "false");
        await expect(combobox).toHaveText("Work");
        await expect(combobox).toBeFocused();
        expect(await page.locator("oo-select").evaluate((el) => el.value)).toBe("work");
    });

    test("the mouse chooses in the tree and the focus stays on the field", async ({ page }) => {
        await openPage(page, SINGLE);
        const combobox = page.locator(".oo-select__combobox");
        await combobox.click();
        await row(page, "Documents").click();
        await expect(combobox).toHaveText("Documents");
        await expect(combobox).toBeFocused();
        await expect(page.getByRole("tree")).toBeHidden();
    });

    test("disabled goes on <oo-select>", async ({ page }) => {
        await openPage(page, SINGLE);
        const combobox = page.locator(".oo-select__combobox");
        await page.locator("oo-select").evaluate((el) => el.setAttribute("disabled", ""));
        await expect(combobox).toHaveAttribute("aria-disabled", "true");
        await combobox.click({ force: true });
        await expect(combobox).toHaveAttribute("aria-expanded", "false");
        await page.locator("oo-select").evaluate((el) => el.removeAttribute("disabled"));
        await expect(combobox).not.toHaveAttribute("aria-disabled");
    });
});
