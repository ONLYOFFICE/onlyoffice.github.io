// The scrollbars of .oo-ui and what is in it: the editor's panel scrollbars,
// read from the screen.
import { test, expect, openPage, colorsAt } from "./helpers.mjs";
import config from "./playwright.config.mjs";

// Playwright hides the scrollbars of a headless browser; these tests need them.
test.use({ launchOptions: { ...config.use.launchOptions, ignoreDefaultArgs: ["--hide-scrollbars"] } });

const BOX = `<div id="box" style="width: 200px; height: 100px; overflow: auto; background: #fff"><div style="width: 400px; height: 400px"></div></div>`;

/** The thumb of the vertical scrollbar at the top: its columns at y, from the box's right edge. */
function column(x0, y) {
    return Array.from({ length: 11 }, (_, i) => [x0 + i, y]);
}

test("a 9px thumb 1px from the edge, with a border and a grip of seven lines, no arrows", async ({ page }) => {
    await openPage(page, BOX);
    const box = page.locator("#box");
    expect(await box.evaluate((b) => [b.offsetWidth - b.clientWidth, b.offsetHeight - b.clientHeight])).toEqual([11, 11]);

    // Across the thumb below its rounded top: the gap, the border, the inside, the border, the gap.
    const across = await colorsAt(box, column(189, 5));
    expect(across).toEqual(["#ffffff", "#949494", "#f7f7f7", "#f7f7f7", "#f7f7f7", "#f7f7f7", "#f7f7f7", "#f7f7f7", "#f7f7f7", "#949494", "#ffffff"]);
    // The thumb starts 1px below the top: no arrow above it.
    expect(await colorsAt(box, [[194, 0], [194, 1]])).toEqual(["#ffffff", "#949494"]);

    // The grip: seven lines of 3px in the middle, 1px apart.
    const down = await colorsAt(box, Array.from({ length: 19 }, (_, y) => [194, y]));
    const lines = down.map((color, y) => color === "#adadad" ? y : null).filter((y) => y !== null);
    expect(lines).toHaveLength(7);
    expect(lines.every((y, i) => i === 0 || y - lines[i - 1] === 2)).toBe(true);
    expect(await colorsAt(box, [[192, lines[0]], [193, lines[0]], [195, lines[0]], [196, lines[0]]])).toEqual(["#f7f7f7", "#adadad", "#adadad", "#f7f7f7"]);

    // The horizontal one is the same, turned.
    expect(await colorsAt(box, Array.from({ length: 11 }, (_, i) => [5, 89 + i]))).toEqual(["#ffffff", "#949494", "#f7f7f7", "#f7f7f7", "#f7f7f7", "#f7f7f7", "#f7f7f7", "#f7f7f7", "#f7f7f7", "#949494", "#ffffff"]);
});

test("under the mouse the rail and the thumb darken, as the editor's", async ({ page }) => {
    await openPage(page, BOX);
    const box = page.locator("#box");
    const at = await box.boundingBox();
    await page.mouse.move(at.x + 194, at.y + 60);
    // The rail inside its 1px gap.
    expect(await colorsAt(box, [[189, 60], [190, 60], [194, 60], [198, 60], [199, 60]])).toEqual(["#ffffff", "#efefef", "#efefef", "#efefef", "#ffffff"]);

    await page.mouse.move(at.x + 194, at.y + 5);
    const thumb = await colorsAt(box, Array.from({ length: 19 }, (_, y) => [194, y]));
    expect(thumb).toContain("#c0c0c0");
    expect(thumb).toContain("#f7f7f7");
    expect(thumb).not.toContain("#adadad");
});

test("the theme's colors: Modern Dark", async ({ page }) => {
    await openPage(page, BOX.replace("#fff", "#333"));
    await page.evaluate(() => window.OOUI.applyTheme({
        name: "theme-night",
        type: "dark",
        "background-pane": "#222222",
        "border-regular-control": "#686868",
        "canvas-scroll-arrow": "#949494"
    }));
    const box = page.locator("#box");
    expect(await colorsAt(box, column(189, 5))).toEqual(["#333333", "#686868", "#222222", "#222222", "#222222", "#222222", "#222222", "#222222", "#222222", "#686868", "#333333"]);
    const down = await colorsAt(box, Array.from({ length: 19 }, (_, y) => [194, y]));
    expect(down.filter((color) => color === "#949494")).toHaveLength(7);
});

test("only in .oo-ui; the tab list hides its scrollbar; forced colors keep the system's", async ({ page }) => {
    await openPage(page, BOX + `
<div class="oo-tabs__list" id="tabs" style="width: 100px"><div style="flex: none; width: 400px; height: 20px"></div></div>`);
    await page.evaluate(() => document.body.classList.remove("oo-ui"));
    const system = await page.locator("#box").evaluate((b) => b.offsetWidth - b.clientWidth);
    expect(system).not.toBe(11);
    await page.evaluate(() => document.body.classList.add("oo-ui"));
    expect(await page.locator("#box").evaluate((b) => b.offsetWidth - b.clientWidth)).toBe(11);
    // Its height is its line's and nothing more.
    expect(await page.locator("#tabs").evaluate((b) => b.offsetHeight - b.clientHeight - parseFloat(getComputedStyle(b).borderBottomWidth))).toBe(0);
    expect(await page.locator("#tabs").evaluate((b) => b.scrollWidth > b.clientWidth)).toBe(true);

    await page.emulateMedia({ forcedColors: "active" });
    expect(await page.locator("#box").evaluate((b) => b.offsetWidth - b.clientWidth)).toBe(system);
});
