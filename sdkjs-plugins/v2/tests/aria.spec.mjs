// What assistive technology is told: the roles, names and states of the
// components, as Playwright's ARIA snapshots see them. A snapshot lists what
// must be there; what it leaves out is not checked.
import { test, expect, openPage } from "./helpers.mjs";

test("a select is a named combobox, and its open list has the same name", async ({ page }) => {
    await openPage(page, `
        <label for="style">Citation style</label>
        <oo-select><select id="style">
            <optgroup label="Numeric"><option>IEEE</option><option selected>Vancouver</option></optgroup>
            <optgroup label="Author-date"><option>APA</option><option disabled>Nature</option></optgroup>
        </select></oo-select>`);
    const select = page.locator("oo-select");
    await expect(select).toMatchAriaSnapshot(`
        - combobox "Citation style": Vancouver
    `);
    await expect(page.getByRole("listbox")).toHaveCount(0);

    await page.getByRole("combobox").click();
    await expect(select).toMatchAriaSnapshot(`
        - combobox "Citation style" [expanded]: Vancouver
        - listbox "Citation style":
          - group "Numeric":
            - option "IEEE"
            - option "Vancouver" [selected]
          - group "Author-date":
            - option "APA"
            - option "Nature" [disabled]
    `);
});

test("a multiple select shows its choices, and its list marks each of them", async ({ page }) => {
    await openPage(page, `
        <label for="fields">Fields</label>
        <oo-select><select id="fields" multiple>
            <option selected>Title</option><option selected>Author</option><option>Year</option>
        </select></oo-select>`);
    await page.getByRole("combobox").click();
    await expect(page.locator("oo-select")).toMatchAriaSnapshot(`
        - combobox "Fields" [expanded]: Title, Author
        - listbox "Fields":
          - option "Title" [selected]
          - option "Author" [selected]
          - option "Year"
    `);
});

test("the search field is named by its placeholder, else as the select", async ({ page }) => {
    await openPage(page, `
        <label for="lang">Language</label>
        <oo-select search><select id="lang"><option>English</option><option selected>French</option></select></oo-select>
        <label for="tag">Tag</label>
        <oo-select search search-placeholder="Find a tag"><select id="tag"><option>Red</option></select></oo-select>`);
    await page.getByRole("combobox", { name: "Language" }).click();
    await expect(page.locator("oo-select").first()).toMatchAriaSnapshot(`
        - combobox "Language" [expanded]: French
        - combobox "Language" [expanded]
        - listbox "Language":
          - option "English"
          - option "French" [selected]
    `);
    await page.keyboard.press("Escape");

    await page.getByRole("combobox", { name: "Tag" }).click();
    await expect(page.locator("oo-select").last()).toMatchAriaSnapshot(`
        - combobox "Tag" [expanded]: Red
        - combobox "Find a tag" [expanded]
        - listbox "Tag":
          - option "Red" [selected]
    `);
});

test("a select with a tree opens a tree of its own name", async ({ page }) => {
    await openPage(page, `
        <span id="col-label">Collection</span>
        <oo-select search><oo-tree checkable aria-labelledby="col-label"><ul>
            <li data-id="a">Articles<ul><li data-id="a1" data-checked>2023</li><li data-id="a2">2024</li></ul></li>
            <li data-id="b">Books</li>
        </ul></oo-tree></oo-select>`);
    await page.getByRole("combobox").click();
    await expect(page.locator("oo-select")).toMatchAriaSnapshot(`
        - combobox "Collection" [expanded]: "2023"
        - combobox "Collection" [expanded]
        - tree "Collection":
          - treeitem "Articles" [checked=mixed] [level=1]
          - treeitem "Books" [level=1]
    `);
});

test("a list is a named listbox", async ({ page }) => {
    await openPage(page, `
        <label for="style">Style</label>
        <oo-list><select id="style" size="3">
            <option selected>APA</option><option>MLA</option><option disabled>IEEE</option>
        </select></oo-list>
        <label for="columns">Columns</label>
        <oo-list><select id="columns" size="3" multiple>
            <option selected>Title</option><option>Author</option>
        </select></oo-list>`);
    await expect(page.locator("body")).toMatchAriaSnapshot(`
        - listbox "Style":
          - option "APA" [selected]
          - option "MLA"
          - option "IEEE" [disabled]
        - listbox "Columns":
          - option "Title" [selected]
          - option "Author"
    `);
});

test("a tree tells the level, the branches open and the marks", async ({ page }) => {
    await openPage(page, `
        <oo-tree checkable aria-label="Collections" style="height: 150px"><ul>
            <li data-id="a">Articles<ul><li data-id="a1" data-checked>2023</li><li data-id="a2">2024</li></ul></li>
            <li data-id="b" data-lazy>Books</li>
            <li data-id="c" data-disabled>Chapters</li>
        </ul></oo-tree>
        <oo-tree aria-label="Folder" style="height: 150px"><ul>
            <li data-id="docs">Documents<ul><li data-id="work" data-selected>Work</li></ul></li>
            <li data-id="pics">Pictures</li>
        </ul></oo-tree>`);
    await expect(page.locator("body")).toMatchAriaSnapshot(`
        - tree "Collections":
          - treeitem "Articles" [checked=mixed] [level=1]
          - treeitem "Books" [level=1]
          - treeitem "Chapters" [disabled] [level=1]
        - tree "Folder":
          - treeitem "Documents" [expanded] [level=1]
          - treeitem "Work" [level=2] [selected]
          - treeitem "Pictures" [level=1]
    `);
});

test("tabs name their panel", async ({ page }) => {
    await openPage(page, `
        <oo-tabs aria-label="Settings">
            <h3 class="oo-tabs__tab">General</h3><div class="oo-tabs__panel">General panel</div>
            <h3 class="oo-tabs__tab" data-disabled>Sync</h3><div class="oo-tabs__panel">Sync panel</div>
        </oo-tabs>`);
    await expect(page.locator("oo-tabs")).toMatchAriaSnapshot(`
        - tablist "Settings":
          - tab "General" [selected]
          - tab "Sync" [disabled]
        - tabpanel "General": General panel
    `);
});

test("a number field is one spin button, its buttons are not read", async ({ page }) => {
    await openPage(page, `
        <label for="size">Size</label>
        <oo-number><input class="oo-input" type="number" id="size" value="3" min="1" max="9"></oo-number>`);
    await expect(page.locator("oo-number")).toMatchAriaSnapshot(`
        - /children: equal
        - spinbutton "Size": "3"
    `);
});
