// The components that oo-ui.css draws alone: the slider, the progress bar,
// the section that opens and the table. What a slider and a progress bar
// draw is read from the screen.
import { test, expect, openPage, colorsAt, cssColor } from "./helpers.mjs";

// The colors of the Modern Light theme that the editor sends.
const WHITE = {
    name: "theme-white",
    type: "light",
    "background-normal": "#ffffff",
    "background-toolbar": "#ffffff",
    "background-accent-button": "#306ad9",
    "border-regular-control": "#e1e1e1",
    "border-divider": "#e1e1e1",
    "border-control-focus": "#306ad9",
    "text-normal": "#383838",
    "text-secondary": "#686868",
    "text-tertiary": "#767676",
    "icon-normal": "#383838"
};
// What Modern Light has of its own palette, in oo-ui.css.
const MODERN_FILL = "#1b55c1";
const MODERN_THUMB_BORDER = "#ffffff";

const WIDTH = 300;

/** Colors along the middle of a slider or a progress bar, at fractions of its width. */
async function colorsAlong(locator, fractions, dy = 0) {
    const box = await locator.boundingBox();
    return colorsAt(locator, fractions.map((f) => [f * box.width, box.height / 2 + dy]));
}

test.describe("slider", () => {
    const SLIDERS = `
        <div style="width: ${WIDTH}px">
            <input type="range" class="oo-range" id="size" value="30" aria-label="Size">
        </div>
        <div style="width: ${WIDTH}px" dir="rtl">
            <input type="range" class="oo-range" id="rtl" value="30" aria-label="Size, RTL">
        </div>
        <input type="range" class="oo-range" id="off" value="30" disabled aria-label="Off">`;

    test("the line up to the value has the fill's color, also for a value set from code", async ({ page }) => {
        await openPage(page, SLIDERS);
        await page.evaluate((theme) => OOUI.applyTheme(theme), WHITE);
        const line = WHITE["border-regular-control"];
        const slider = page.locator("#size");
        // From the very start to the thumb, then to the very end.
        expect(await colorsAlong(slider, [0.005, 0.1, 0.5, 0.995])).toEqual([MODERN_FILL, MODERN_FILL, line, line]);
        // The line is 4px high: above it is the panel.
        expect(await colorsAlong(slider, [0.1, 0.5], -4)).toEqual([WHITE["background-toolbar"], WHITE["background-toolbar"]]);

        // No event comes with a value set from code: nothing else updates the line.
        await slider.evaluate((input) => { input.value = "80"; });
        expect(await colorsAlong(slider, [0.7, 0.9])).toEqual([MODERN_FILL, line]);

        // In RTL the value grows from the right.
        expect(await colorsAlong(page.locator("#rtl"), [0.005, 0.5, 0.9, 0.995])).toEqual([line, line, MODERN_FILL, MODERN_FILL]);
    });

    test("the thumb of the Modern themes has a white ring, the Classic one a thin border", async ({ page }) => {
        await openPage(page, SLIDERS);
        const slider = page.locator("#size");
        await slider.evaluate((input) => { input.value = "0"; });
        const box = await slider.boundingBox();
        const y = box.height / 2;

        // Classic: 12px, the panel's color inside a 1px border.
        const classic = await colorsAt(slider, [[6, y], [0.5, y]]);
        expect(classic[0]).toBe(await cssColor(page, "var(--background-normal)"));
        expect(classic[1]).not.toBe(classic[0]);

        // Modern: 18px, blue inside a 3px white ring.
        await page.evaluate((theme) => OOUI.applyTheme(theme), WHITE);
        expect(await colorsAt(slider, [[9, y], [1.5, y], [16.5, y]])).toEqual([MODERN_FILL, MODERN_THUMB_BORDER, MODERN_THUMB_BORDER]);
    });

    test("the Classic themes draw the whole line in one color, as the editor", async ({ page }) => {
        await openPage(page, SLIDERS);
        const line = await cssColor(page, "var(--border-regular-control)");
        expect(await colorsAlong(page.locator("#size"), [0.1, 0.8])).toEqual([line, line]);
    });

    test("the mouse and the keys set the value, as on the browser's own slider", async ({ page }) => {
        await openPage(page, SLIDERS);
        const slider = page.locator("#size");
        await slider.evaluate((input) => {
            window.events = [];
            input.addEventListener("input", () => window.events.push("input " + input.value));
            input.addEventListener("change", () => window.events.push("change " + input.value));
        });
        const box = await slider.boundingBox();
        await page.mouse.click(box.x + box.width * 0.75, box.y + box.height / 2);
        const clicked = Number(await slider.inputValue());
        expect(Math.abs(clicked - 75)).toBeLessThanOrEqual(2);

        await page.keyboard.press("End");
        await expect(slider).toHaveValue("100");
        await page.keyboard.press("ArrowLeft");
        await expect(slider).toHaveValue("99");
        await page.keyboard.press("Home");
        await expect(slider).toHaveValue("0");
        expect(await page.evaluate(() => window.events)).toEqual([
            "input " + clicked, "change " + clicked, "input 100", "change 100", "input 99", "change 99", "input 0", "change 0"
        ]);

        // The focus from the keyboard has a ring around the slider.
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Tab");
        await expect(slider).toBeFocused();
        expect(await slider.evaluate((input) => getComputedStyle(input).boxShadow)).not.toBe("none");
    });

    test("a disabled slider is faded and does not move", async ({ page }) => {
        await openPage(page, SLIDERS);
        const slider = page.locator("#off");
        await expect(slider).toHaveCSS("opacity", "0.4");
        const box = await slider.boundingBox();
        await page.mouse.click(box.x + box.width * 0.9, box.y + box.height / 2);
        await expect(slider).toHaveValue("30");
    });
});

test.describe("progress", () => {
    const BARS = `
        <div style="width: ${WIDTH}px">
            <progress class="oo-progress" id="upload" value="40" max="100" aria-label="Upload"></progress>
            <progress class="oo-progress" id="running" aria-label="Loading"></progress>
        </div>`;

    test("the bar shows the value in the accent color on the divider's, also for a value set from code", async ({ page }) => {
        await openPage(page, BARS);
        await page.evaluate((theme) => OOUI.applyTheme(theme), WHITE);
        const bar = page.locator("#upload");
        await expect(bar).toHaveCSS("height", "4px");
        const accent = WHITE["background-accent-button"];
        const rest = WHITE["border-divider"];
        expect(await colorsAlong(bar, [0.02, 0.3, 0.6, 0.98])).toEqual([accent, accent, rest, rest]);

        await bar.evaluate((progress) => { progress.value = 90; });
        // the bar slides to the new value in 150 ms
        await expect.poll(async () => (await colorsAlong(bar, [0.85]))[0]).toBe(accent);
        await expect(page.getByRole("progressbar", { name: "Upload" })).toBeVisible();
    });

    test("without a value a piece of the bar runs along it", async ({ page }) => {
        await openPage(page, BARS);
        const running = page.locator("#running");
        expect(await running.evaluate((progress) => progress.matches(":indeterminate"))).toBe(true);
        await expect(running).toHaveCSS("animation-name", "oo-progress-run");
        await expect(page.locator("#upload")).toHaveCSS("animation-name", "none");
    });
});

test.describe("section that opens", () => {
    const SECTIONS = `
        <details class="oo-details" id="options">
            <summary>Search options</summary>
            <label class="oo-check"><input type="checkbox" class="oo-checkbox"><span class="oo-check__text">Case sensitive</span></label>
        </details>
        <div dir="rtl"><details class="oo-details" id="rtl"><summary>Options, RTL</summary>Text</details></div>`;

    /** The caret's turn, in degrees, and its shift up. */
    function caretOf(locator) {
        return locator.locator("summary").evaluate((summary) => {
            const matrix = new DOMMatrix(getComputedStyle(summary, "::before").transform);
            return { turn: Math.round(Math.atan2(matrix.b, matrix.a) * 180 / Math.PI), up: 0 - matrix.f };
        });
    }

    test("the caret points to the title while closed and down while open; the browser's marker is gone", async ({ page }) => {
        await openPage(page, SECTIONS);
        const section = page.locator("#options");
        const summary = section.locator("summary");
        await expect(summary).toHaveCSS("display", "flex");
        // The caret is a corner of two borders: at 45° it points right.
        expect(await caretOf(section)).toEqual({ turn: 45, up: 0 });
        expect(await caretOf(page.locator("#rtl"))).toEqual({ turn: -135, up: 0 });

        await summary.click();
        await expect(section).toHaveAttribute("open", "");
        // it turns in 0.15 s
        await expect.poll(() => caretOf(section)).toEqual({ turn: 135, up: 1 });
        await expect(page.getByRole("checkbox", { name: "Case sensitive" })).toBeVisible();
    });

    test("the keys open and close it, and the focus from the keyboard has a ring", async ({ page }) => {
        await openPage(page, SECTIONS);
        const section = page.locator("#options");
        await page.keyboard.press("Tab");
        await expect(section.locator("summary")).toBeFocused();
        expect(await section.locator("summary").evaluate((summary) => getComputedStyle(summary).boxShadow)).not.toBe("none");
        await page.keyboard.press("Enter");
        await expect(section).toHaveAttribute("open", "");
        await page.keyboard.press("Space");
        await expect(section).not.toHaveAttribute("open", "");
    });
});

test("the table has the box of a list and the header of the editor's lists", async ({ page }) => {
    await openPage(page, `
        <table class="oo-table" id="files">
            <caption>Files</caption>
            <thead><tr><th scope="col">Name</th><th scope="col">Size</th></tr></thead>
            <tbody><tr><td>Report.docx</td><td>12 KB</td></tr></tbody>
        </table>
        <table class="oo-table" dir="rtl" id="info">
            <tbody><tr><th scope="row">Author</th><td>Jane</td></tr></tbody>
        </table>`);
    await page.evaluate((theme) => OOUI.applyTheme(theme), WHITE);
    const color = (selector) => page.locator(selector).first().evaluate((element) => getComputedStyle(element).color);
    const rgb = (hex) => `rgb(${hex.match(/\w\w/g).map((c) => parseInt(c, 16)).join(", ")})`;

    await expect(page.locator("#files")).toHaveCSS("border-top-color", rgb(WHITE["border-regular-control"]));
    await expect(page.locator("#files")).toHaveCSS("border-radius", "4px");
    expect(await color("#files thead th")).toBe(rgb(WHITE["text-tertiary"]));
    await expect(page.locator("#files thead th").first()).toHaveCSS("font-weight", "400");
    await expect(page.locator("#files thead th").first()).toHaveCSS("border-bottom-color", rgb(WHITE["border-regular-control"]));
    expect(await color("#files td")).toBe(rgb(WHITE["text-normal"]));
    expect(await color("#files caption")).toBe(rgb(WHITE["text-secondary"]));
    expect(await color("#info th")).toBe(rgb(WHITE["text-secondary"]));

    // The text starts at the start of the line, in RTL too.
    const info = page.locator("#info");
    const cell = await info.locator("th").boundingBox();
    const table = await info.boundingBox();
    const text = await info.locator("th").evaluate((th) => {
        const range = document.createRange();
        range.selectNodeContents(th);
        return range.getBoundingClientRect();
    });
    expect(cell.x + cell.width - (text.x + text.width)).toBeLessThan(8);
    expect(cell.x + cell.width).toBeGreaterThan(table.x + table.width - 4);
});
