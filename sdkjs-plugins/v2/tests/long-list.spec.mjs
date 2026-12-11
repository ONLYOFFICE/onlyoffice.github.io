// A long list has only the rows in view in the page (oo-listbox.js).
import { test, expect, openPage } from "./helpers.mjs";

const COUNT = 5000;
const LONG_TEXT = "American Psychological Association 7th edition, no ampersand, full title";

/** Options "Style 0" … "Style N-1", values s0 …; one may be chosen, one may have the long text. */
function styleOptions(count, { selected = -1, long = -1 } = {}) {
    let html = "";
    for (let i = 0; i < count; i++)
        html += `<option value="s${i}"${i === selected ? " selected" : ""}>${i === long ? LONG_TEXT : "Style " + i}</option>`;
    return html;
}

function longSelect(options, attributes = "") {
    return `<label for="style">Style</label>
<oo-select${attributes}><select id="style">${options}</select></oo-select>
<button id="after">After</button>`;
}

function parts(page) {
    const select = page.locator("oo-select");
    return {
        combobox: select.locator(".oo-select__combobox"),
        search: select.locator(".oo-select__search-input"),
        panel: select.locator(".oo-select__panel"),
        list: select.locator("[role=listbox]"),
        native: page.locator("#style")
    };
}

/** The option aria-activedescendant on owner points to, and whether it is in the list's view. */
function activeOption(owner) {
    return owner.evaluate((element) => {
        const option = document.getElementById(element.getAttribute("aria-activedescendant") || "");
        if (!option)
            return null;
        const list = option.closest("[role=listbox]");
        const rect = option.getBoundingClientRect();
        const view = list.getBoundingClientRect();
        return {
            text: option.textContent,
            inView: rect.height > 0 && rect.top >= view.top - 0.5 && rect.bottom <= view.bottom + 0.5,
            selected: option.getAttribute("aria-selected"),
            posinset: option.getAttribute("aria-posinset"),
            setsize: option.getAttribute("aria-setsize")
        };
    });
}

/** Points down the list's view: each must hit an option, and the text of each is the row at that height. */
function rowsInView(list) {
    return list.evaluate((element) => {
        const view = element.getBoundingClientRect();
        const rowHeight = element.querySelector("[role=option]").getBoundingClientRect().height;
        const wrong = [];
        for (let y = view.top + 2; y < view.bottom - 2; y += 7) {
            const option = document.elementFromPoint(view.left + 10, y)?.closest("[role=option]");
            const row = Math.floor((element.scrollTop + y - view.top) / rowHeight);
            if (!option || option.textContent !== "Style " + row)
                wrong.push(Math.round(y - view.top) + ": " + (option ? option.textContent : "nothing") + " instead of Style " + row);
        }
        return wrong;
    });
}

test("a long select opens at the chosen option with only the rows around it in the page", async ({ page }) => {
    await openPage(page, longSelect(styleOptions(COUNT, { selected: 3000 })));
    const { combobox, list } = parts(page);
    await expect(combobox).toHaveText("Style 3000");
    await combobox.click();
    await expect(list).toHaveClass(/oo-listbox--virtual/);
    expect(await activeOption(combobox)).toEqual({ text: "Style 3000", inView: true, selected: "true", posinset: "3001", setsize: String(COUNT) });
    expect(await list.locator("[role=option]").count()).toBeLessThan(60);
    // The list scrolls as far as all the rows would take.
    const rowHeight = (await list.locator("[role=option]").first().boundingBox()).height;
    const scrollHeight = await list.evaluate((element) => element.scrollHeight);
    expect(Math.abs(scrollHeight - COUNT * rowHeight)).toBeLessThan(1);
    expect(await rowsInView(list)).toEqual([]);
});

test("keys move through the whole list and choose a row that was not drawn at first", async ({ page }) => {
    await openPage(page, longSelect(styleOptions(COUNT)));
    const { combobox, native } = parts(page);
    await page.evaluate(() => {
        window.changes = [];
        document.getElementById("style").addEventListener("change", (e) => window.changes.push(e.target.value));
    });
    await combobox.focus();
    await page.keyboard.press("ArrowDown");
    expect(await activeOption(combobox)).toMatchObject({ text: "Style 0", inView: true });

    await page.keyboard.press("End");
    expect(await activeOption(combobox)).toMatchObject({ text: "Style 4999", inView: true, posinset: "5000" });
    await page.keyboard.press("Home");
    expect(await activeOption(combobox)).toMatchObject({ text: "Style 0", inView: true });
    for (let i = 0; i < 3; i++)
        await page.keyboard.press("PageDown");
    expect(await activeOption(combobox)).toMatchObject({ text: "Style 30", inView: true });
    // Down past the rows that were drawn when the list opened.
    for (let i = 0; i < 40; i++)
        await page.keyboard.press("ArrowDown");
    expect(await activeOption(combobox)).toMatchObject({ text: "Style 70", inView: true });

    await page.keyboard.press("Enter");
    await expect(combobox).toHaveAttribute("aria-expanded", "false");
    await expect(combobox).toHaveText("Style 70");
    await expect(native).toHaveValue("s70");
    expect(await page.evaluate(() => window.changes)).toEqual(["s70"]);
});

test("the wheel scrolls without gaps, and a click chooses the row under the mouse", async ({ page }) => {
    await openPage(page, longSelect(styleOptions(COUNT)));
    const { combobox, list, native } = parts(page);
    await combobox.click();
    await list.hover();
    await page.mouse.wheel(0, 50000);
    await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(40000);
    // The wheel may still be moving the list: wait until it rests.
    let last = -1;
    await expect.poll(async () => {
        const top = await list.evaluate((element) => element.scrollTop);
        const resting = top === last;
        last = top;
        return resting;
    }).toBe(true);
    expect(await rowsInView(list)).toEqual([]);

    const box = await list.boundingBox();
    const under = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y).closest("[role=option]").textContent, { x: box.x + 10, y: box.y + box.height / 2 });
    await page.mouse.click(box.x + 10, box.y + box.height / 2);
    await expect(combobox).toHaveText(under);
    await expect(native).toHaveValue("s" + under.replace("Style ", ""));
});

test("the highlighted option stays in the page while the wheel scrolls it away", async ({ page }) => {
    await openPage(page, longSelect(styleOptions(COUNT)));
    const { combobox, list } = parts(page);
    await combobox.click();
    expect(await activeOption(combobox)).toMatchObject({ text: "Style 0", inView: true });
    await list.evaluate((element) => { element.scrollTop = 30000; });
    await expect.poll(() => rowsInView(list)).toEqual([]);
    // Far out of view, yet aria-activedescendant still names an element in the list.
    expect(await activeOption(combobox)).toMatchObject({ text: "Style 0", inView: false, selected: "true" });

    // A key goes on from it and brings it back into view.
    await combobox.focus();
    await page.keyboard.press("ArrowDown");
    expect(await activeOption(combobox)).toMatchObject({ text: "Style 1", inView: true });
    expect(await list.evaluate((element) => element.scrollTop)).toBeLessThan(100);
});

test("the search finds in all options, also those never drawn", async ({ page }) => {
    await openPage(page, longSelect(styleOptions(COUNT, { selected: 10 }), ` search search-placeholder="Find a style"`));
    const { combobox, search, list, native } = parts(page);
    await combobox.click();
    await expect(search).toBeFocused();
    await search.fill("4321");
    await expect(list.getByRole("option")).toHaveText(["Style 4321"]);
    // One row: the list has it all, and its place is in the found ones.
    await expect(list).not.toHaveClass(/oo-listbox--virtual/);
    expect(await activeOption(search)).toMatchObject({ text: "Style 4321", posinset: "1", setsize: "1" });

    await search.fill("");
    await expect(list).toHaveClass(/oo-listbox--virtual/);
    expect(await activeOption(search)).toMatchObject({ text: "Style 4321", inView: true, posinset: "4322" });
    // A narrower search keeps the highlighted option where it is found.
    await search.fill("432");
    await expect(list.getByRole("option")).toHaveCount(15);
    await page.keyboard.press("ArrowDown");
    expect(await activeOption(search)).toMatchObject({ text: "Style 4322", inView: true, posinset: "7", setsize: "15" });
    await page.keyboard.press("Enter");
    await expect(native).toHaveValue("s4322");
});

test("the list is as wide as its widest option before that one is drawn", async ({ page }) => {
    // A narrow field: the panel is as wide as the rows, not as the field.
    await openPage(page, longSelect(styleOptions(COUNT, { long: COUNT - 1 }), ` style="width: 120px"`));
    const { combobox, panel, list } = parts(page);
    await combobox.click();
    const width = (await panel.boundingBox()).width;
    expect(width).toBeGreaterThan(200);
    await combobox.focus();
    await page.keyboard.press("End");
    expect(await activeOption(combobox)).toMatchObject({ text: LONG_TEXT, inView: true });
    expect((await panel.boundingBox()).width).toBe(width);
    // Its text is not cut.
    const text = list.locator(".oo-listbox__option--active .oo-listbox__text");
    expect(await text.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    // Nor is the list wider than the room it has.
    expect(await list.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
});

test("a group keeps its name and its options their place in it when its label is scrolled away", async ({ page }) => {
    let options = "";
    for (let g = 1; g <= 3; g++) {
        options += `<optgroup label="Group ${g}">`;
        for (let i = 0; i < 300; i++)
            options += `<option value="g${g}-${i}"${g === 2 && i === 150 ? " selected" : ""}>Group ${g} style ${i}</option>`;
        options += "</optgroup>";
    }
    await openPage(page, longSelect(options));
    const { combobox, list } = parts(page);
    await combobox.click();
    expect(await activeOption(combobox)).toMatchObject({ text: "Group 2 style 150", inView: true, posinset: "151", setsize: "300" });
    const group = list.locator("[role=group]:has(.oo-listbox__option--active)");
    await expect(group).toHaveAccessibleName("Group 2");
    // The label is far above the rows drawn, so it is not seen.
    await expect(group.locator(".oo-listbox__group-label")).toBeHidden();

    await combobox.focus();
    await page.keyboard.press("Home");
    await expect(list.locator(".oo-listbox__group-label").first()).toBeVisible();
    await expect(list.locator("[role=group]").first()).toHaveAccessibleName("Group 1");
});

test("a choice from code in a long select is shown, and the list opens at it", async ({ page }) => {
    await openPage(page, longSelect(styleOptions(COUNT)));
    const { combobox } = parts(page);
    await page.evaluate(() => { document.getElementById("style").value = "s4500"; });
    await expect(combobox).toHaveText("Style 4500");
    await combobox.click();
    expect(await activeOption(combobox)).toMatchObject({ text: "Style 4500", inView: true, selected: "true" });
});

test("options added from code while closed are in the list when it opens", async ({ page }) => {
    await openPage(page, longSelect(styleOptions(300)));
    const { combobox, list } = parts(page);
    await combobox.click();
    await page.keyboard.press("Escape");
    await page.evaluate(() => {
        const select = document.getElementById("style");
        for (let i = 300; i < 3000; i++)
            select.add(new Option("Style " + i, "s" + i));
    });
    await combobox.click();
    await combobox.focus();
    await page.keyboard.press("End");
    expect(await activeOption(combobox)).toMatchObject({ text: "Style 2999", inView: true, setsize: "3000" });
    expect(await list.locator("[role=option]").count()).toBeLessThan(60);
});

test("a long oo-list: keys, the mouse and checkboxes reach every row", async ({ page }) => {
    let options = "";
    for (let i = 0; i < 2000; i++)
        options += `<option value="t${i}">Style ${i}</option>`;
    await openPage(page, `<label for="tags">Tags</label><oo-list><select id="tags" multiple size="8">${options}</select></oo-list>`);
    const list = page.getByRole("listbox");
    const native = page.locator("#tags");
    await page.getByText("Tags").click();
    await expect(list).toBeFocused();
    await expect(list).toHaveClass(/oo-listbox--virtual/);
    expect(await list.locator("[role=option]").count()).toBeLessThan(40);

    await page.keyboard.press("End");
    expect(await activeOption(list)).toMatchObject({ text: "Style 1999", inView: true });
    await page.keyboard.press(" ");
    expect(await native.evaluate((select) => Array.from(select.selectedOptions, (o) => o.value))).toEqual(["t1999"]);
    expect(await activeOption(list)).toMatchObject({ selected: "true" });

    await list.evaluate((element) => { element.scrollTop = 20 * 1000; });
    await expect.poll(() => rowsInView(list)).toEqual([]);
    await list.getByRole("option", { name: "Style 1003" }).click();
    expect(await native.evaluate((select) => Array.from(select.selectedOptions, (o) => o.value))).toEqual(["t1003", "t1999"]);
    expect(await activeOption(list)).toMatchObject({ text: "Style 1003", inView: true, selected: "true" });
});

test("a short list has all its rows in the page", async ({ page }) => {
    await openPage(page, longSelect(styleOptions(150)));
    const { combobox, list } = parts(page);
    await combobox.click();
    await expect(list.locator("[role=option]")).toHaveCount(150);
    await expect(list).not.toHaveClass(/oo-listbox--virtual/);
});
