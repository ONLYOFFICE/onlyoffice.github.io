import { test, expect, openPage, activeDescendantText } from "./helpers.mjs";

const STYLES = `
<label for="style">Citation style</label>
<oo-list>
    <select id="style" name="style" size="4">
        <option value="apa" selected>APA</option>
        <option value="mla">MLA</option>
        <option value="ieee" disabled>IEEE</option>
        <option value="harvard">Harvard</option>
        <option value="vancouver">Vancouver</option>
        <option value="chicago">Chicago</option>
    </select>
</oo-list>
<button id="after">After</button>`;

function parts(page) {
    return {
        list: page.getByRole("listbox"),
        native: page.locator("#style")
    };
}

async function recordChanges(page) {
    await page.evaluate(() => {
        window.changes = [];
        document.getElementById("style").addEventListener("change", (e) => window.changes.push(e.target.value));
    });
}

test("the list is a listbox named by the label, the native select is hidden from it", async ({ page }) => {
    await openPage(page, STYLES);
    const { list, native } = parts(page);
    await expect(list).toHaveAccessibleName("Citation style");
    await expect(list).toHaveAttribute("tabindex", "0");
    await expect(list).not.toHaveAttribute("aria-multiselectable");
    await expect(list.getByRole("option")).toHaveText(["APA", "MLA", "IEEE", "Harvard", "Vancouver", "Chicago"]);
    await expect(list.getByRole("option", { name: "APA" })).toHaveAttribute("aria-selected", "true");
    await expect(list.getByRole("option", { name: "IEEE" })).toHaveAttribute("aria-disabled", "true");
    await expect(native).toHaveAttribute("aria-hidden", "true");
    // Hidden from the eye only, so that <label for> still reaches it.
    await expect(native).toHaveCSS("opacity", "0");
    expect((await native.boundingBox()).width).toBeLessThanOrEqual(1);
});

test("size sets how many rows are seen", async ({ page }) => {
    await openPage(page, STYLES);
    await expect(page.locator("oo-list")).toHaveCSS("--oo-list-rows", "4");
    const option = await page.getByRole("option", { name: "APA" }).boundingBox();
    const box = await page.locator("oo-list").boundingBox();
    expect(Math.round(box.height)).toBe(Math.round(option.height * 4 + 2));
});

test("a click on the label focuses the list and puts the cursor on the chosen option", async ({ page }) => {
    await openPage(page, STYLES);
    const { list } = parts(page);
    await page.getByText("Citation style").click();
    await expect(list).toBeFocused();
    expect(await activeDescendantText(list)).toBe("APA");
});

test("keys move past a disabled option, Enter and Space choose", async ({ page }) => {
    await openPage(page, STYLES);
    await recordChanges(page);
    const { list, native } = parts(page);
    await list.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    expect(await activeDescendantText(list)).toBe("Harvard");
    await expect(native).toHaveValue("apa");
    await page.keyboard.press("Enter");
    await expect(native).toHaveValue("harvard");
    await expect(list.getByRole("option", { name: "Harvard" })).toHaveAttribute("aria-selected", "true");
    await expect(list.getByRole("option", { name: "APA" })).toHaveAttribute("aria-selected", "false");

    await page.keyboard.press("End");
    expect(await activeDescendantText(list)).toBe("Chicago");
    await page.keyboard.press(" ");
    await expect(native).toHaveValue("chicago");
    await page.keyboard.press("Home");
    expect(await activeDescendantText(list)).toBe("APA");
    await page.keyboard.press("v");
    expect(await activeDescendantText(list)).toBe("Vancouver");
    expect(await page.evaluate(() => window.changes)).toEqual(["harvard", "chicago"]);
    expect(await page.locator("oo-list").evaluate((el) => el.value)).toBe("chicago");

    await page.keyboard.press("Tab");
    await expect(page.locator("#after")).toBeFocused();
});

test("the mouse chooses and focuses the list; a disabled option is not chosen", async ({ page }) => {
    await openPage(page, STYLES);
    const { list, native } = parts(page);
    await list.getByRole("option", { name: "IEEE" }).click({ force: true });
    await expect(native).toHaveValue("apa");
    await list.getByRole("option", { name: "MLA" }).click();
    await expect(native).toHaveValue("mla");
    await expect(list).toBeFocused();
});

test("a multiple list toggles options", async ({ page }) => {
    await openPage(page, `
        <oo-list>
            <select id="fields" aria-label="Fields" multiple size="3">
                <option value="title" selected>Title</option>
                <option value="author">Author</option>
                <option value="year">Year</option>
            </select>
        </oo-list>`);
    const list = page.getByRole("listbox", { name: "Fields" });
    await expect(list).toHaveAttribute("aria-multiselectable", "true");
    await list.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press(" ");
    // The choice does not move the cursor back to the first chosen option.
    expect(await activeDescendantText(list)).toBe("Author");
    await page.keyboard.press("Home");
    await page.keyboard.press("Enter");
    await expect(list.getByRole("option", { name: "Author" })).toHaveAttribute("aria-selected", "true");
    await expect(list.getByRole("option", { name: "Title" })).toHaveAttribute("aria-selected", "false");
    expect(await page.locator("#fields").evaluate((s) => Array.from(s.selectedOptions, (o) => o.value))).toEqual(["author"]);
});

test("disabled, invalid and changes of the select from code reach the list", async ({ page }) => {
    await openPage(page, STYLES);
    const { list, native } = parts(page);
    await native.evaluate((s) => s.setAttribute("aria-invalid", "true"));
    await expect(list).toHaveAttribute("aria-invalid", "true");
    await native.evaluate((s) => { s.disabled = true; });
    await expect(list).toHaveAttribute("aria-disabled", "true");
    await expect(list).not.toHaveAttribute("tabindex");
    await expect(page.locator("oo-list")).toHaveAttribute("disabled", "");
    await list.getByRole("option", { name: "MLA" }).click({ force: true });
    await expect(native).toHaveValue("apa");

    await native.evaluate((s) => { s.disabled = false; s.add(new Option("Turabian", "turabian")); });
    await expect(list.getByRole("option", { name: "Turabian" })).toBeAttached();
    await page.locator("oo-list").evaluate((el) => { el.value = "turabian"; });
    await expect(list.getByRole("option", { name: "Turabian" })).toHaveAttribute("aria-selected", "true");
    await native.evaluate((s) => { s.value = "mla"; });
    await expect(list.getByRole("option", { name: "MLA" })).toHaveAttribute("aria-selected", "true");
});

test("a choice made from code, as ngModel, React and v-model make it, reaches the list", async ({ page }) => {
    await openPage(page, `<form id="form">${STYLES}</form>`);
    const { list, native } = parts(page);
    const selected = list.locator("[aria-selected=true]");
    await native.evaluate((s) => { s.selectedIndex = 3; });
    await expect(selected).toHaveText(["Harvard"]);
    await native.evaluate((s) => { s.options[1].selected = true; });
    await expect(selected).toHaveText(["MLA"]);
    await native.evaluate((s) => { s.add(new Option("Turabian", "turabian")); });
    await native.evaluate((s) => { s.options[s.options.length - 1].selected = true; });
    await expect(selected).toHaveText(["Turabian"]);
    await page.evaluate(() => document.getElementById("form").reset());
    await expect(selected).toHaveText(["APA"]);
});

test("size counts rows of one line; max-height sets the height in pixels", async ({ page }) => {
    const options = (title) => Array.from({ length: 30 }, (_, i) => `<option${title ? ` title="Author, 2024"` : ""}>Source ${i}</option>`).join("");
    await openPage(page, `
        <oo-list id="one"><select size="7" aria-label="a">${options(false)}</select></oo-list>
        <oo-list id="two"><select size="13" aria-label="b">${options(true)}</select></oo-list>
        <oo-list id="px" style="max-height: 300px"><select size="4" aria-label="c">${options(false)}</select></oo-list>
        <div style="display: flex; flex-direction: column; height: 260px"><p style="margin: 0; height: 60px"></p>
            <oo-list id="rest" style="flex: 1; max-height: none"><select aria-label="d">${options(false)}</select></oo-list></div>`);
    const rowsSeen = (id) => page.locator(`#${id} [role=listbox]`).evaluate((list) => list.clientHeight / list.querySelector("[role=option]").offsetHeight);
    const height = async (id) => (await page.locator("#" + id).boundingBox()).height;
    expect(await rowsSeen("one")).toBe(7);
    expect(Math.floor(await rowsSeen("two"))).toBe(7);
    expect(await height("px")).toBe(300);
    expect(await height("rest")).toBe(200);
});
