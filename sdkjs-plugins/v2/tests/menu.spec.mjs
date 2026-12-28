// <oo-menu>: the button and its menu, the keys, the mouse, submenus, what it
// draws, and the page without the module.
import { test, expect, openPage } from "./helpers.mjs";

const ICON = `<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><rect x="4" y="4" width="12" height="12"/></svg>`;

const ACTIONS = `
<button id="before">Before</button>
<oo-menu id="actions">
    <button type="button" class="oo-btn oo-btn--icon" aria-label="Actions">⋯</button>
    <menu>
        <li><button type="button" id="rename">${ICON}Rename</button></li>
        <li><button type="button" id="copy">Copy</button></li>
        <li><button type="button" id="move">${ICON}Move to</button>
            <menu>
                <li><button type="button" id="articles">Articles</button></li>
                <li><button type="button" id="books">Books</button></li>
                <li><button type="button" id="thesis">Thesis</button>
                    <menu>
                        <li><button type="button" id="intro">Introduction</button></li>
                    </menu>
                </li>
            </menu>
        </li>
        <li role="separator"></li>
        <li><button type="button" id="delete" disabled>Delete</button></li>
    </menu>
</oo-menu>
<button id="after">After</button>`;

function item(page, name) {
    return page.getByRole("menuitem", { name: name, exact: true });
}

/** Counts the clicks on the items: window.clicks lists their ids. */
async function countClicks(page) {
    await page.evaluate(() => {
        window.clicks = [];
        for (const button of document.querySelectorAll("oo-menu li > button"))
            button.addEventListener("click", () => window.clicks.push(button.id));
    });
}

test("the button opens a menu of items named by it", async ({ page }) => {
    await openPage(page, ACTIONS);
    const button = page.getByRole("button", { name: "Actions" });
    await expect(button).toHaveAttribute("aria-haspopup", "menu");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("menu")).toHaveCount(0);

    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    const menu = page.getByRole("menu", { name: "Actions" });
    await expect(menu).toBeVisible();
    await expect(button).toHaveAttribute("aria-controls", await menu.getAttribute("id"));
    await expect(menu).toMatchAriaSnapshot(`
      - menu "Actions":
        - menuitem "Rename"
        - menuitem "Copy"
        - menuitem "Move to" [expanded=false]
        - separator
        - menuitem "Delete" [disabled]
    `);
    await expect(item(page, "Move to")).toHaveAttribute("aria-haspopup", "menu");
    // A click with the mouse leaves the focus on the button.
    await expect(button).toBeFocused();

    await button.click();
    await expect(menu).toBeHidden();
    await expect(button).toHaveAttribute("aria-expanded", "false");
});

test("keys on the button open the menu on its first or last item", async ({ page }) => {
    await openPage(page, ACTIONS);
    const button = page.getByRole("button", { name: "Actions" });
    for (const [key, first] of [["Enter", "Rename"], [" ", "Rename"], ["ArrowDown", "Rename"], ["ArrowUp", "Move to"]]) {
        await button.focus();
        await page.keyboard.press(key === " " ? "Space" : key);
        await expect(item(page, first), key).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("menu")).toHaveCount(0);
        await expect(button).toBeFocused();
    }
});

test("↑ ↓ Home End and letters move over the items that are on, going round", async ({ page }) => {
    await openPage(page, ACTIONS);
    await page.getByRole("button", { name: "Actions" }).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowDown");
    await expect(item(page, "Copy")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(item(page, "Move to")).toBeFocused();
    // Delete is off, so the next one is the first.
    await page.keyboard.press("ArrowDown");
    await expect(item(page, "Rename")).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(item(page, "Move to")).toBeFocused();
    await page.keyboard.press("Home");
    await expect(item(page, "Rename")).toBeFocused();
    await page.keyboard.press("End");
    await expect(item(page, "Move to")).toBeFocused();
    await page.keyboard.press("c");
    await expect(item(page, "Copy")).toBeFocused();
    await page.keyboard.press("R");
    await expect(item(page, "Rename")).toBeFocused();
});

test("→ opens a submenu on its first item, ← and Escape close it, Escape then the menu", async ({ page }) => {
    await openPage(page, ACTIONS);
    const button = page.getByRole("button", { name: "Actions" });
    await button.focus();
    await page.keyboard.press("ArrowUp");
    await expect(item(page, "Move to")).toBeFocused();

    await page.keyboard.press("ArrowRight");
    await expect(item(page, "Articles")).toBeFocused();
    await expect(item(page, "Move to")).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("menu", { name: "Move to" })).toBeVisible();

    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await expect(item(page, "Introduction")).toBeFocused();
    await expect(page.getByRole("menu")).toHaveCount(3);

    await page.keyboard.press("ArrowLeft");
    await expect(item(page, "Thesis")).toBeFocused();
    await expect(page.getByRole("menu")).toHaveCount(2);

    await page.keyboard.press("Escape");
    await expect(item(page, "Move to")).toBeFocused();
    await expect(item(page, "Move to")).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("menu")).toHaveCount(1);

    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(button).toBeFocused();
});

test("an item acts once and closes the menu; the focus goes back to the button", async ({ page }) => {
    await openPage(page, ACTIONS);
    await countClicks(page);
    const button = page.getByRole("button", { name: "Actions" });
    await button.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    expect(await page.evaluate(() => window.clicks)).toEqual(["copy"]);
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(button).toBeFocused();

    await button.click();
    await item(page, "Move to").hover();
    await item(page, "Books").click();
    expect(await page.evaluate(() => window.clicks)).toEqual(["copy", "books"]);
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(button).toBeFocused();

    // An item off does nothing, and the menu stays.
    await button.click();
    await page.locator("#delete").click({ force: true });
    expect(await page.evaluate(() => window.clicks)).toEqual(["copy", "books"]);
    await expect(page.getByRole("menu", { name: "Actions" })).toBeVisible();
});

test("an action that moves the focus keeps it there", async ({ page }) => {
    await openPage(page, ACTIONS);
    await page.evaluate(() => document.getElementById("rename").addEventListener("click", () => document.getElementById("after").focus()));
    await page.getByRole("button", { name: "Actions" }).click();
    await item(page, "Rename").click();
    await expect(page.locator("#after")).toBeFocused();
});

test("the mouse takes the focus along and opens a submenu on its item", async ({ page }) => {
    await openPage(page, ACTIONS);
    await page.getByRole("button", { name: "Actions" }).click();
    await item(page, "Copy").hover();
    await expect(item(page, "Copy")).toBeFocused();
    await item(page, "Move to").hover();
    await expect(item(page, "Move to")).toBeFocused();
    await expect(page.getByRole("menu", { name: "Move to" })).toBeVisible();
    // The keys go on from the item under the mouse.
    await page.keyboard.press("ArrowUp");
    await expect(item(page, "Copy")).toBeFocused();
    await expect(page.getByRole("menu", { name: "Move to" })).toHaveCount(0);

    await item(page, "Move to").hover();
    await item(page, "Thesis").hover();
    await expect(page.getByRole("menu", { name: "Thesis" })).toBeVisible();
    // The items of the open submenus keep their highlight, as .dropdown-submenu.over.
    const hover = await page.evaluate(() => {
        const probe = document.createElement("span");
        probe.style.color = "var(--highlight-button-hover)";
        document.body.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
    });
    await expect(item(page, "Move to")).toHaveCSS("background-color", hover);
    await expect(item(page, "Thesis")).toHaveCSS("background-color", hover);
    await expect(item(page, "Copy")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await item(page, "Articles").hover();
    await expect(page.getByRole("menu", { name: "Thesis" })).toHaveCount(0);
    await expect(page.getByRole("menu", { name: "Move to" })).toBeVisible();
});

test("a click outside, Tab and another menu close it", async ({ page }) => {
    await openPage(page, ACTIONS + `
<oo-menu id="other"><button type="button" class="oo-btn">Insert</button><menu><li><button type="button">Citation</button></li></menu></oo-menu>`);
    const button = page.getByRole("button", { name: "Actions" });
    await button.click();
    await page.mouse.click(600, 500);
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(button).toHaveAttribute("aria-expanded", "false");

    await button.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(page.locator("#after")).toBeFocused();

    await button.click();
    await page.getByRole("button", { name: "Insert" }).click();
    await expect(page.getByRole("menu", { name: "Insert" })).toBeVisible();
    await expect(page.getByRole("menu", { name: "Actions" })).toHaveCount(0);
});

test("a submenu stands next to its item, its first item level with it; on the left in RTL and at the window's edge", async ({ page }) => {
    for (const [dir, side] of [["ltr", "right"], ["rtl", "left"]]) {
        await openPage(page, ACTIONS, { dir: dir });
        await page.getByRole("button", { name: "Actions" }).click();
        await item(page, "Move to").hover();
        const parent = await item(page, "Move to").boundingBox();
        const first = await item(page, "Articles").boundingBox();
        const panel = await page.getByRole("menu", { name: "Move to" }).boundingBox();
        expect(Math.abs(first.y - parent.y), dir).toBeLessThanOrEqual(1);
        // Over the last pixel of the item, as .dropdown-submenu's margin of -1px.
        if (side === "right")
            expect(Math.abs(panel.x - (parent.x + parent.width - 1)), dir).toBeLessThanOrEqual(0.5);
        else
            expect(Math.abs(panel.x + panel.width - (parent.x + 1)), dir).toBeLessThanOrEqual(0.5);
    }

    // No room on the right: the submenu goes to the left.
    await openPage(page, `<div style="text-align: right">${ACTIONS}</div>`);
    await page.getByRole("button", { name: "Actions" }).click();
    await item(page, "Move to").hover();
    const parent = await item(page, "Move to").boundingBox();
    const panel = await page.getByRole("menu", { name: "Move to" }).boundingBox();
    expect(panel.x + panel.width).toBeLessThanOrEqual(parent.x + 1);
    expect(panel.x).toBeGreaterThanOrEqual(0);
});

test("in a panel too narrow for the two a submenu goes below its item or above it, whole and off the item", async ({ page }) => {
    const cases = [
        // [width, height, the menu's place, the side]
        [300, 600, "text-align: right", "below"],
        [300, 600, "text-align: left", "below"],
        [260, 600, "text-align: right", "below"],
        [300, 600, "position: fixed; bottom: 4px; right: 4px", "above"],
        // More room above, and too little on both sides: there it scrolls.
        [300, 180, "text-align: right", "above"],
        [300, 150, "text-align: right", "above"]
    ];
    for (const dir of ["ltr", "rtl"]) {
        for (const [width, height, style, side] of cases) {
            const name = [dir, width, height, style].join(", ");
            await page.setViewportSize({ width, height });
            await openPage(page, `<div style="${style}">${ACTIONS}</div>`, { dir: dir });
            await page.getByRole("button", { name: "Actions" }).click();
            await item(page, "Move to").hover();
            const parent = await item(page, "Move to").boundingBox();
            const panel = await page.getByRole("menu", { name: "Move to" }).boundingBox();
            expect(panel.x, name).toBeGreaterThanOrEqual(4);
            expect(panel.x + panel.width, name).toBeLessThanOrEqual(width - 4);
            expect(panel.y, name).toBeGreaterThanOrEqual(4);
            expect(panel.y + panel.height, name).toBeLessThanOrEqual(height - 4);
            // Over one pixel of the item: a click where the mouse is does not hit the submenu.
            if (side === "below")
                expect(Math.abs(panel.y - (parent.y + parent.height - 1)), name).toBeLessThanOrEqual(0.5);
            else
                expect(Math.abs(panel.y + panel.height - (parent.y + 1)), name).toBeLessThanOrEqual(0.5);
            // From the item the mouse goes into the submenu, and its item acts.
            await countClicks(page);
            await item(page, "Books").click();
            expect(await page.evaluate(() => window.clicks), name).toEqual(["books"]);
        }
    }
});

test("items line up after the icon column; the editor's sizes and colors", async ({ page }) => {
    await openPage(page, ACTIONS);
    await page.getByRole("button", { name: "Actions" }).click();
    const look = (id) => page.locator("#" + id).evaluate((button) => {
        const range = document.createRange();
        const text = Array.from(button.childNodes).find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
        range.selectNodeContents(text);
        const box = button.getBoundingClientRect();
        const icon = button.querySelector("svg");
        return {
            height: box.height,
            textX: range.getBoundingClientRect().left - box.left,
            iconX: icon ? icon.getBoundingClientRect().left - box.left : null,
            iconSize: icon ? icon.getBoundingClientRect().width : null
        };
    });
    const rename = await look("rename");
    const copy = await look("copy");
    expect(rename).toEqual({ height: 26, textX: 28, iconX: 4, iconSize: 20 });
    expect(copy.textX).toBe(28);
    // The submenu has no icons: its text starts at the editor's 20px.
    await item(page, "Move to").hover();
    expect((await look("articles")).textX).toBe(20);

    await item(page, "Copy").hover();
    await expect(item(page, "Copy")).toHaveCSS("background-color", await cssRgb(page, "var(--highlight-button-hover)"));
    await expect(item(page, "Delete")).toHaveCSS("opacity", "0.4");
    await expect(page.locator("li[role=separator]")).toHaveCSS("background-color", await cssRgb(page, "var(--border-divider)"));
    await expect(page.locator("#rename svg")).toHaveCSS("color", await cssRgb(page, "var(--icon-normal)"));
    await expect(page.getByRole("menu", { name: "Actions" })).toHaveCSS("min-width", "160px");

    // The Modern themes: 24px icons, the radius of their menus.
    await page.evaluate(() => window.OOUI.applyTheme({ name: "theme-white", type: "light" }));
    await expect(page.locator("#rename svg")).toHaveCSS("width", "24px");
    expect((await look("rename")).textX).toBe(32);
    expect((await look("rename")).height).toBe(26);
    await expect(page.getByRole("menu", { name: "Actions" })).toHaveCSS("border-top-left-radius", "8px");
});

/** A CSS color as rgb(), as getComputedStyle gives it. */
function cssRgb(page, value) {
    return page.evaluate((value) => {
        const probe = document.createElement("span");
        probe.style.color = value;
        document.body.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
    }, value);
}

test("a pressed item takes the pressed colors, its icon too", async ({ page }) => {
    await openPage(page, ACTIONS);
    await page.getByRole("button", { name: "Actions" }).click();
    const box = await item(page, "Rename").boundingBox();
    await page.mouse.move(box.x + 60, box.y + box.height / 2);
    await page.mouse.down();
    await expect(item(page, "Rename")).toHaveCSS("background-color", await cssRgb(page, "var(--highlight-button-pressed)"));
    await expect(item(page, "Rename")).toHaveCSS("color", await cssRgb(page, "var(--text-normal-pressed)"));
    await expect(page.locator("#rename svg")).toHaveCSS("color", await cssRgb(page, "var(--text-normal-pressed)"));
    await page.mouse.up();
});

test("items added later get their roles when the menu opens", async ({ page }) => {
    await openPage(page, ACTIONS);
    await page.evaluate(() => {
        const li = document.createElement("li");
        li.innerHTML = `<button type="button">Share</button><menu><li><button type="button">By mail</button></li></menu>`;
        document.querySelector("#actions > menu").append(li);
    });
    await page.getByRole("button", { name: "Actions" }).click();
    await expect(item(page, "Share")).toHaveAttribute("aria-haspopup", "menu");
    await item(page, "Share").hover();
    await expect(item(page, "By mail")).toBeVisible();
});

test("a link item follows its link, also with Space", async ({ page }) => {
    await openPage(page, `<oo-menu><button type="button" class="oo-btn">Open</button><menu>
        <li><a href="#site">On the website</a></li><li><button type="button">Here</button></li></menu></oo-menu>`);
    await page.getByRole("button", { name: "Open" }).focus();
    await page.keyboard.press("Enter");
    await expect(item(page, "On the website")).toBeFocused();
    await page.keyboard.press("Space");
    await expect(page).toHaveURL(/#site$/);
    await expect(page.getByRole("menu")).toHaveCount(0);
});

test("without the module the menu is a list of the buttons under the button", async ({ page }) => {
    await openPage(page, ACTIONS, { modules: [] });
    await expect(page.locator("#rename")).toBeVisible();
    await expect(page.locator("#intro")).toBeVisible();
    const rename = await page.locator("#rename").boundingBox();
    const button = await page.locator("#actions > button").boundingBox();
    expect(rename.y).toBeGreaterThan(button.y + button.height);
    // A submenu is a step in.
    const articles = await page.locator("#articles").boundingBox();
    expect(articles.x - rename.x).toBeGreaterThanOrEqual(16);
    await expect(page.locator("#actions > menu")).not.toHaveAttribute("role", "menu");
});

test("in forced colors the focused item is outlined and a pressed one is Highlight", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await openPage(page, ACTIONS);
    await page.getByRole("button", { name: "Actions" }).focus();
    await page.keyboard.press("Enter");
    await expect(item(page, "Rename")).toHaveCSS("outline-style", "solid");
    await expect(item(page, "Rename")).toHaveCSS("outline-color", await cssRgb(page, "CanvasText"));
    await expect(page.locator("li[role=separator]")).toHaveCSS("background-color", await cssRgb(page, "CanvasText"));
    await expect(item(page, "Delete")).toHaveCSS("color", await cssRgb(page, "GrayText"));
    const box = await item(page, "Copy").boundingBox();
    await page.mouse.move(box.x + 60, box.y + box.height / 2);
    await page.mouse.down();
    await expect(item(page, "Copy")).toHaveCSS("background-color", await cssRgb(page, "Highlight"));
    await expect(item(page, "Copy")).toHaveCSS("color", await cssRgb(page, "HighlightText"));
    await page.mouse.up();
});

test.describe("split button", () => {
    const SPLIT = `
<button id="before">Before</button>
<oo-menu class="oo-split" id="split">
    <button type="button" class="oo-btn" id="main">Insert citation</button>
    <button type="button" class="oo-btn" aria-label="More ways to insert"></button>
    <menu>
        <li><button type="button" id="footnote">As a footnote</button></li>
        <li><button type="button">Without the author</button></li>
    </menu>
</oo-menu>
<button id="after">After</button>`;

    test("the action and the button that opens the menu: two stops for Tab, each with its click", async ({ page }) => {
        await openPage(page, SPLIT);
        await countClicks(page);
        await page.evaluate(() => document.getElementById("main").addEventListener("click", () => window.clicks.push("main")));
        const toggle = page.getByRole("button", { name: "More ways to insert" });
        await expect(page.locator("#main")).not.toHaveAttribute("aria-haspopup", /.*/);
        await expect(toggle).toHaveAttribute("aria-haspopup", "menu");
        await expect(page.getByRole("menu", { name: "More ways to insert" })).toHaveCount(0);

        await page.locator("#before").focus();
        await page.keyboard.press("Tab");
        await expect(page.locator("#main")).toBeFocused();
        await page.keyboard.press("Enter");
        expect(await page.evaluate(() => window.clicks)).toEqual(["main"]);
        await expect(page.getByRole("menu")).toHaveCount(0);

        await page.keyboard.press("Tab");
        await expect(toggle).toBeFocused();
        await page.keyboard.press("ArrowDown");
        await expect(item(page, "As a footnote")).toBeFocused();
        await page.keyboard.press("Enter");
        expect(await page.evaluate(() => window.clicks)).toEqual(["main", "footnote"]);
        await expect(toggle).toBeFocused();

        // A click on the action while the menu is open closes it and acts.
        await toggle.click();
        await expect(page.getByRole("menu")).toBeVisible();
        await page.locator("#main").click();
        await expect(page.getByRole("menu")).toHaveCount(0);
        expect(await page.evaluate(() => window.clicks)).toEqual(["main", "footnote", "main"]);
    });

    test("the menu opens under the whole of it, from its start; in RTL from the right", async ({ page }) => {
        for (const dir of ["ltr", "rtl"]) {
            await openPage(page, `<div style="padding: 40px">${SPLIT}</div>`, { dir: dir });
            await page.getByRole("button", { name: "More ways to insert" }).click();
            const split = await page.locator("#split").boundingBox();
            const menu = await page.getByRole("menu").boundingBox();
            expect(menu.y, dir).toBe(split.y + split.height + 2);
            if (dir === "ltr")
                expect(menu.x, dir).toBe(split.x);
            else
                expect(menu.x + menu.width, dir).toBe(split.x + split.width);
        }
    });

    test("the editor's sizes: one border between the two, a narrow caret button; 18px in the Modern themes", async ({ page }) => {
        await openPage(page, SPLIT);
        const main = await page.locator("#main").boundingBox();
        const toggle = page.getByRole("button", { name: "More ways to insert" });
        const box = await toggle.boundingBox();
        expect(box.x).toBe(main.x + main.width);
        expect(box.width).toBe(14);
        expect(box.height).toBe(main.height);
        await expect(page.locator("#main")).toHaveCSS("border-right-width", "0px");
        await expect(page.locator("#main")).toHaveCSS("border-top-right-radius", "0px");
        await expect(toggle).toHaveCSS("border-top-left-radius", "0px");
        await expect(toggle).toHaveCSS("border-left-width", "1px");
        // The caret: a 4px corner turned down, in the color for icons.
        const caret = () => toggle.evaluate((b) => {
            const after = getComputedStyle(b, "::after");
            return { width: after.width, height: after.height, color: after.borderTopColor, transform: after.transform };
        });
        const down = await caret();
        expect(down.width).toBe("4px");
        expect(down.color).toBe(await cssRgb(page, "var(--icon-normal)"));
        expect(down.transform).not.toBe("none");

        await page.evaluate(() => window.OOUI.applyTheme({ name: "theme-white", type: "light" }));
        expect((await toggle.boundingBox()).width).toBe(18);
    });

    test("while the menu is open both have the focus border and the caret button is pressed, its caret up", async ({ page }) => {
        await openPage(page, SPLIT);
        const toggle = page.getByRole("button", { name: "More ways to insert" });
        const down = await toggle.evaluate((b) => getComputedStyle(b, "::after").transform);
        await toggle.click();
        await page.mouse.move(0, 0);
        await expect(page.locator("#main")).toHaveCSS("border-top-color", await cssRgb(page, "var(--border-control-focus)"));
        await expect(toggle).toHaveCSS("border-top-color", await cssRgb(page, "var(--border-control-focus)"));
        await expect(toggle).toHaveCSS("background-color", await cssRgb(page, "var(--highlight-button-pressed)"));
        await expect(page.locator("#main")).toHaveCSS("background-color", await cssRgb(page, "var(--background-normal)"));
        await expect.poll(() => toggle.evaluate((b) => getComputedStyle(b, "::after").transform)).not.toBe(down);
        expect(await toggle.evaluate((b) => getComputedStyle(b, "::after").borderTopColor)).toBe(await cssRgb(page, "var(--icon-normal-pressed)"));

        await page.keyboard.press("Escape");
        await expect(page.locator("#main")).toHaveCSS("border-top-color", await cssRgb(page, "var(--border-regular-control)"));
        await expect(toggle).toHaveCSS("background-color", await cssRgb(page, "var(--background-normal)"));
    });

    test("in forced colors the open caret button is Highlight with its caret in HighlightText", async ({ page }) => {
        await page.emulateMedia({ forcedColors: "active" });
        await openPage(page, SPLIT);
        const toggle = page.getByRole("button", { name: "More ways to insert" });
        await toggle.click();
        await page.mouse.move(0, 0);
        await expect(toggle).toHaveCSS("background-color", await cssRgb(page, "Highlight"));
        expect(await toggle.evaluate((b) => getComputedStyle(b, "::after").borderTopColor)).toBe(await cssRgb(page, "HighlightText"));
    });

    test("without the module the menu is a list under the two buttons", async ({ page }) => {
        await openPage(page, SPLIT, { modules: [] });
        const main = await page.locator("#main").boundingBox();
        const toggle = await page.getByRole("button", { name: "More ways to insert" }).boundingBox();
        const first = await page.locator("#footnote").boundingBox();
        expect(toggle.y).toBe(main.y);
        expect(first.y).toBeGreaterThan(main.y + main.height);
        expect(Math.abs(first.x - main.x)).toBeLessThanOrEqual(1);
    });
});

test("a button with an icon before its text: the icon 4px from the text, in the text's color", async ({ page }) => {
    await openPage(page, `<button type="button" class="oo-btn oo-btn--auto" id="save"><svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect width="16" height="16"/></svg>Save</button>`);
    const button = page.locator("#save");
    const gap = await button.evaluate((b) => {
        const range = document.createRange();
        range.selectNodeContents(b.lastChild);
        const icon = b.querySelector("svg").getBoundingClientRect();
        const box = b.getBoundingClientRect();
        return { gap: range.getBoundingClientRect().left - icon.right, middle: Math.abs((icon.top + icon.height / 2) - (box.top + box.height / 2)) };
    });
    expect(gap.gap).toBe(4);
    expect(gap.middle).toBeLessThanOrEqual(0.5);
    await expect(button.locator("svg")).toHaveCSS("display", "block");
    await expect(button.locator("svg")).toHaveCSS("color", await cssRgb(page, "var(--text-normal)"));
});
