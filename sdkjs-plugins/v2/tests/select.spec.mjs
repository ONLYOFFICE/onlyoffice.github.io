import { test, expect, openPage, activeDescendantText } from "./helpers.mjs";

const STYLES = `
<label for="style">Style</label>
<oo-select>
    <select id="style" name="style">
        <option value="apa">APA</option>
        <optgroup label="Numeric">
            <option value="ieee">IEEE</option>
            <option value="nature" disabled>Nature</option>
            <option value="vancouver">Vancouver</option>
        </optgroup>
        <option value="mla">MLA</option>
    </select>
</oo-select>
<button id="after">After</button>`;

function parts(page) {
    const select = page.locator("oo-select:has(#style)");
    return {
        select: select,
        combobox: select.locator(".oo-select__combobox"),
        list: select.locator("[role=listbox]"),
        native: page.locator("#style")
    };
}

test("the field is a combobox named by the label, the native select is hidden from it", async ({ page }) => {
    await openPage(page, STYLES);
    const { combobox, native } = parts(page);
    await expect(combobox).toHaveAttribute("role", "combobox");
    await expect(combobox).toHaveAttribute("aria-expanded", "false");
    await expect(combobox).toHaveAttribute("aria-haspopup", "listbox");
    await expect(combobox).toHaveAccessibleName("Style");
    await expect(combobox).toHaveText("APA");
    await expect(native).toHaveAttribute("aria-hidden", "true");
    await expect(native).toHaveAttribute("tabindex", "-1");
});

test("a click on the label focuses the field", async ({ page }) => {
    await openPage(page, STYLES);
    await page.getByText("Style", { exact: true }).click();
    await expect(parts(page).combobox).toBeFocused();
});

test("keys open the list, move past a disabled option and choose", async ({ page }) => {
    await openPage(page, STYLES);
    const { select, combobox, list, native } = parts(page);
    await page.evaluate(() => {
        window.changes = [];
        document.getElementById("style").addEventListener("change", (e) => window.changes.push(e.target.value));
    });
    await combobox.focus();
    await page.keyboard.press("ArrowDown");
    await expect(combobox).toHaveAttribute("aria-expanded", "true");
    await expect(list).toBeVisible();
    await expect(list.locator("[role=group]")).toHaveAccessibleName("Numeric");
    expect(await activeDescendantText(combobox)).toBe("APA");

    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    expect(await activeDescendantText(combobox)).toBe("Vancouver");
    await page.keyboard.press("Enter");

    await expect(native).toHaveValue("vancouver");
    await expect(combobox).toHaveText("Vancouver");
    await expect(combobox).toHaveAttribute("aria-expanded", "false");
    await expect(combobox).toBeFocused();
    await expect(combobox).not.toHaveAttribute("aria-activedescendant");
    expect(await page.evaluate(() => window.changes)).toEqual(["vancouver"]);
    expect(await select.evaluate((el) => el.value)).toBe("vancouver");
});

test("Home, End, letters and Escape", async ({ page }) => {
    await openPage(page, STYLES);
    const { combobox, native } = parts(page);
    await combobox.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("End");
    expect(await activeDescendantText(combobox)).toBe("MLA");
    await page.keyboard.press("Home");
    expect(await activeDescendantText(combobox)).toBe("APA");
    await page.keyboard.press("v");
    expect(await activeDescendantText(combobox)).toBe("Vancouver");
    await page.keyboard.press("Escape");
    await expect(combobox).toHaveAttribute("aria-expanded", "false");
    await expect(combobox).toBeFocused();
    await expect(native).toHaveValue("apa");
});

test("the mouse chooses; a disabled option is not chosen", async ({ page }) => {
    await openPage(page, STYLES);
    const { combobox, list, native } = parts(page);
    await combobox.click();
    await list.getByRole("option", { name: "Nature" }).click({ force: true });
    await expect(native).toHaveValue("apa");
    await list.getByRole("option", { name: "IEEE" }).click();
    await expect(native).toHaveValue("ieee");
    await expect(list).toBeHidden();
});

test("Tab, a click outside and another list close it", async ({ page }) => {
    await openPage(page, STYLES + `<oo-select id="second" style="position: absolute; top: 8px; right: 8px; width: 160px"><select aria-label="Second"><option>One</option></select></oo-select>`);
    const { combobox, list } = parts(page);
    await combobox.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Tab");
    await expect(list).toBeHidden();

    await combobox.click();
    await page.mouse.click(600, 500);
    await expect(list).toBeHidden();

    await combobox.click();
    await page.locator("#second .oo-select__combobox").click();
    await expect(list).toBeHidden();
    await expect(page.locator("#second [role=listbox]")).toBeVisible();
});

test("a multiple select toggles options and stays open", async ({ page }) => {
    await openPage(page, `
        <oo-select placeholder="No columns">
            <select id="cols" aria-label="Columns" multiple>
                <option value="title" selected>Title</option>
                <option value="author">Author</option>
                <option value="year">Year</option>
            </select>
        </oo-select>`);
    const combobox = page.locator(".oo-select__combobox");
    const list = page.locator("[role=listbox]");
    await expect(combobox).toHaveText("Title");
    await combobox.focus();
    await page.keyboard.press("ArrowDown");
    await expect(list).toHaveAttribute("aria-multiselectable", "true");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    // The choice does not move the cursor back to the first chosen option.
    expect(await activeDescendantText(combobox)).toBe("Author");
    await expect(list).toBeVisible();
    await expect(list.getByRole("option", { name: "Author" })).toHaveAttribute("aria-selected", "true");
    await expect(combobox).toHaveText("Title, Author");
    await page.keyboard.press("Home");
    await page.keyboard.press(" ");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press(" ");
    await expect(combobox).toHaveText("No columns");
    await expect(combobox).toHaveClass(/oo-select__combobox--placeholder/);
    expect(await page.locator("#cols").evaluate((s) => s.selectedOptions.length)).toBe(0);
});

test("the search filters by every word and shows the empty text", async ({ page }) => {
    await openPage(page, `
        <oo-select search search-placeholder="Search" empty-text="Nothing found">
            <select id="lang" aria-label="Language">
                <option value="en-gb">English (United Kingdom)</option>
                <option value="en-us" selected>English (United States)</option>
                <option value="pt-br">Portuguese (Brazil)</option>
                <option value="pt-pt">Portuguese (Portugal)</option>
            </select>
        </oo-select>`);
    const combobox = page.locator(".oo-select__combobox");
    const search = page.getByRole("combobox", { name: "Search" });
    const options = page.locator("[role=option]:visible");
    await combobox.click();
    await expect(search).toBeFocused();
    await expect(search).toHaveAttribute("aria-controls", await page.locator("[role=listbox]").getAttribute("id"));
    expect(await activeDescendantText(search)).toBe("English (United States)");

    await page.keyboard.type("port bra");
    await expect(options).toHaveText(["Portuguese (Brazil)"]);
    await page.keyboard.type("zz");
    await expect(options).toHaveCount(0);
    await expect(page.getByText("Nothing found")).toBeVisible();

    await search.fill("portugal");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(page.locator("#lang")).toHaveValue("pt-pt");
    await expect(combobox).toBeFocused();
});

test("Space types into the search of a multiple select", async ({ page }) => {
    await openPage(page, `
        <oo-select search search-placeholder="Search tags">
            <select aria-label="Tags" multiple><option>Read later</option><option>Review</option></select>
        </oo-select>`);
    await page.locator(".oo-select__combobox").click();
    await page.keyboard.type("read l");
    await expect(page.getByRole("combobox", { name: "Search tags" })).toHaveValue("read l");
    await expect(page.locator("[role=option]:visible")).toHaveText(["Read later"]);
});

test("disabled, invalid and changes of the select from code reach the field", async ({ page }) => {
    await openPage(page, STYLES);
    const { combobox, native } = parts(page);
    await native.evaluate((s) => s.setAttribute("aria-invalid", "true"));
    await expect(combobox).toHaveAttribute("aria-invalid", "true");
    await native.evaluate((s) => { s.disabled = true; });
    await expect(combobox).toHaveAttribute("aria-disabled", "true");
    await expect(combobox).not.toHaveAttribute("tabindex");
    await combobox.click({ force: true });
    await expect(combobox).toHaveAttribute("aria-expanded", "false");

    await native.evaluate((s) => { s.disabled = false; s.add(new Option("Harvard", "harvard")); });
    await page.locator("oo-select").evaluate((el) => { el.value = "harvard"; });
    await expect(combobox).toHaveText("Harvard");
});

test("a choice made from code, as ngModel, React and v-model make it, reaches the field and the open list", async ({ page }) => {
    await openPage(page, `<form id="form">${STYLES}</form>`);
    const { combobox, list, native } = parts(page);
    await expect(combobox).toHaveText("APA");
    await native.evaluate((s) => { s.value = "mla"; });
    await expect(combobox).toHaveText("MLA");
    await native.evaluate((s) => { s.selectedIndex = 1; });
    await expect(combobox).toHaveText("IEEE");
    await combobox.click();
    await native.evaluate((s) => { s.options[3].selected = true; });
    await expect(combobox).toHaveText("Vancouver");
    await expect(list.locator("[aria-selected=true]")).toHaveText(["Vancouver"]);
    await page.keyboard.press("Escape");
    await native.evaluate((s) => { s.add(new Option("Harvard", "harvard")); });
    await native.evaluate((s) => { s.options[s.options.length - 1].selected = true; });
    await expect(combobox).toHaveText("Harvard");
    await page.evaluate(() => document.getElementById("form").reset());
    await expect(combobox).toHaveText("APA");
});

test("a hidden selected option is shown as a placeholder", async ({ page }) => {
    await openPage(page, `<oo-select><select aria-label="Font"><option value="" hidden selected>Choose a font</option><option>Arial</option></select></oo-select>`);
    const combobox = page.locator(".oo-select__combobox");
    await expect(combobox).toHaveText("Choose a font");
    await expect(combobox).toHaveClass(/oo-select__combobox--placeholder/);
    await combobox.click();
    await expect(page.locator("[role=option]")).toHaveText(["Arial"]);
});

test("the list opens above the field near the bottom of the window", async ({ page }) => {
    const options = Array.from({ length: 20 }, (_, i) => `<option>Option ${i + 1}</option>`).join("");
    await openPage(page, `<div style="height: 480px"></div><oo-select><select aria-label="Low">${options}</select></oo-select>`);
    await page.locator(".oo-select__combobox").click();
    const panel = page.locator(".oo-select__panel");
    await expect(panel).toHaveAttribute("data-placement", /^top/);
    const field = await page.locator(".oo-select__combobox").boundingBox();
    const box = await panel.boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(field.y);
    expect(box.y).toBeGreaterThanOrEqual(0);
});

test("a select added from code starts too", async ({ page }) => {
    await openPage(page, `<div id="host"></div>`);
    await page.evaluate(() => {
        const element = document.createElement("oo-select");
        document.getElementById("host").appendChild(element);
        const select = document.createElement("select");
        select.setAttribute("aria-label", "Late");
        select.add(new Option("Late option"));
        element.appendChild(select);
    });
    await expect(page.locator(".oo-select__combobox")).toHaveText("Late option");
});

test("the open list follows the field when the page scrolls", async ({ page }) => {
    await openPage(page, `<div style="height: 100px"></div>${STYLES}<div style="height: 2000px"></div>`);
    const { combobox } = parts(page);
    const panel = page.locator(".oo-select__panel");
    await combobox.click();
    await expect(panel).toBeVisible();
    await page.evaluate(() => window.scrollBy(0, 60));
    await expect.poll(async () => {
        const field = await combobox.boundingBox();
        const box = await panel.boundingBox();
        return Math.round(box.y - (field.y + field.height));
    }).toBe(2);
});

test("the list is at least as wide as the field and stays in the window", async ({ page }) => {
    await page.setViewportSize({ width: 400, height: 600 });
    await openPage(page, `<div style="display: flex; justify-content: flex-end"><oo-select style="width: 80px"><select aria-label="Long">
        <option>A rather long option text that is wider than the field</option></select></oo-select></div>`);
    await page.locator(".oo-select__combobox").click();
    const panel = page.locator(".oo-select__panel");
    await expect(panel).toBeVisible();
    const field = await page.locator(".oo-select__combobox").boundingBox();
    const box = await panel.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(field.width - 0.5);
    expect(box.x + box.width).toBeLessThanOrEqual(400 - 4 + 0.5);
    expect(box.x).toBeGreaterThanOrEqual(4 - 0.5);
});

test("an option's title is a line under its text and its description, not part of its name", async ({ page }) => {
    await openPage(page, `<oo-select style="width: 160px"><select aria-label="Apply result as">
        <option value="hint" title="Shows suggestions or analysis without changing the text, in a long line that has to wrap">Hint</option>
        <option value="replace">Replace</option></select></oo-select>`);
    const combobox = page.locator(".oo-select__combobox");
    await combobox.click();
    const hint = page.getByRole("option", { name: "Hint", exact: true });
    await expect(hint).toHaveAccessibleDescription("Shows suggestions or analysis without changing the text, in a long line that has to wrap");
    await expect(hint.locator(".oo-listbox__description")).toBeVisible();
    await expect(page.getByRole("option", { name: "Replace" })).not.toHaveAttribute("aria-describedby");
    // The description wraps in the list's width instead of widening it.
    const field = await combobox.boundingBox();
    const panel = await page.locator(".oo-select__panel").boundingBox();
    expect(panel.width).toBeLessThan(field.width + 1);
    await hint.click();
    await expect(combobox).toHaveText("Hint");

    // On the chosen option's background the line takes the option's color:
    // the quieter one would be too faint there.
    await combobox.click();
    await expect(hint).toHaveAttribute("aria-selected", "true");
    const color = await hint.evaluate((option) => getComputedStyle(option).color);
    await expect(hint.locator(".oo-listbox__description")).toHaveCSS("color", color);
});

test("the caret is in the middle of the field", async ({ page }) => {
    await openPage(page, STYLES);
    const field = await page.locator(".oo-select__combobox").boundingBox();
    const caret = await page.locator(".oo-select__caret").boundingBox();
    expect(Math.abs(caret.y + caret.height / 2 - (field.y + field.height / 2))).toBeLessThan(1);
});
