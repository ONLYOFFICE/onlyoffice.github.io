// The components that oo-ui.css draws alone: the icon button, the busy
// button, the link, the segmented buttons, the slider, the progress bar,
// the section that opens and the table. What an icon button, a busy button, a slider and a
// progress bar draw is read from the screen.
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

test.describe("icon button", () => {
    // A square icon, so that its middle has the icon's color on the screen.
    const ICON = `<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><rect width="14" height="14"/></svg>`;
    const BUTTONS = `
        <button type="button" class="oo-btn oo-btn--icon" id="settings" aria-label="Settings">${ICON}</button>
        <button type="button" class="oo-btn oo-btn--icon" id="pin" aria-label="Pin" aria-pressed="true">${ICON}</button>
        <button type="button" class="oo-btn oo-btn--icon" id="off" aria-label="Off" disabled>${ICON}</button>`;
    // Colors that differ from each other, to tell which one is used.
    const COLORS = {
        name: "theme-test",
        type: "light",
        "icon-normal": "#112233",
        "text-normal-pressed": "#aa0011",
        "highlight-button-hover": "#00aa22",
        "highlight-button-pressed": "#2200aa",
        "border-control-focus": "#ff8800"
    };
    const TRANSPARENT = "rgba(0, 0, 0, 0)";

    /** The button's size, corner and colors, and on the screen the color of the icon's middle and of the button's corner. */
    async function look(page, selector) {
        const button = page.locator(selector);
        const style = await button.evaluate((element) => {
            const style = getComputedStyle(element);
            return { width: element.offsetWidth, height: element.offsetHeight, radius: style.borderTopLeftRadius, background: style.backgroundColor, border: style.borderTopColor };
        });
        const [icon, corner] = await colorsAt(button, [[style.width / 2, style.height / 2], [2, 2]]);
        return { ...style, icon, corner };
    }

    test("the editor's toolbar button: 20px, 24px in the Modern themes, no border or background, the icon in the color for icons", async ({ page }) => {
        await openPage(page, BUTTONS);
        const panel = (await colorsAt(page.locator("body"), [[1, 1]]))[0];
        expect(await look(page, "#settings")).toEqual({
            width: 20, height: 20, radius: "1px", background: TRANSPARENT, border: TRANSPARENT,
            icon: await cssColor(page, "var(--icon-normal)"), corner: panel
        });

        await page.evaluate((theme) => OOUI.applyTheme(theme), WHITE);
        expect(await look(page, "#settings")).toMatchObject({ width: 24, height: 24, radius: "4px", background: TRANSPARENT, border: TRANSPARENT, icon: WHITE["icon-normal"] });

        await expect(page.getByRole("button", { name: "Settings" })).toBeVisible();
        await expect(page.locator("#off")).toHaveCSS("opacity", "0.4");
    });

    test("hovered and pressed it has the editor's backgrounds, a pressed icon the pressed color, the focus from the keyboard a ring", async ({ page }) => {
        await openPage(page, BUTTONS);
        await page.evaluate((theme) => OOUI.applyTheme(theme), COLORS);

        await page.locator("#settings").hover();
        expect(await look(page, "#settings")).toMatchObject({ icon: COLORS["icon-normal"], corner: COLORS["highlight-button-hover"] });

        await page.mouse.move(0, 0);
        expect(await look(page, "#pin")).toMatchObject({ icon: COLORS["text-normal-pressed"], corner: COLORS["highlight-button-pressed"] });

        await page.keyboard.press("Tab");
        await expect(page.locator("#settings")).toBeFocused();
        await expect(page.locator("#settings")).toHaveCSS("border-top-color", "rgb(255, 136, 0)");
        expect(await page.locator("#settings").evaluate((button) => getComputedStyle(button).boxShadow)).toContain("rgb(255, 136, 0)");
    });
});

test.describe("busy button", () => {
    const BUSY = `
<button type="button" class="oo-btn" id="sync">Synchronize all the citations</button>
<button type="button" class="oo-btn oo-btn--icon" id="icon" aria-label="Settings"><svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><rect width="14" height="14"/></svg></button>`;

    /** The screen's colors along the middle of the button, left of the spinner. */
    async function textLine(page) {
        const box = await page.locator("#sync").boundingBox();
        const points = [];
        for (let x = 6; x < box.width / 2 - 10; x += 1)
            points.push([x, box.height / 2]);
        return colorsAt(page.locator("#sync"), points);
    }

    test("a spinner instead of the text, at the same width and with the same name; the mouse cannot press it", async ({ page }) => {
        await openPage(page, BUSY);
        const sync = page.locator("#sync");
        const width = (await sync.boundingBox()).width;
        const background = await cssColor(page, "var(--background-normal)");
        expect((await textLine(page)).some((color) => color !== background), "the text before").toBe(true);

        await page.evaluate(() => document.querySelectorAll("button").forEach((b) => b.setAttribute("aria-busy", "true")));
        expect((await sync.boundingBox()).width).toBe(width);
        expect(await textLine(page), "no text while busy").toEqual((await textLine(page)).map(() => background));
        await expect(page.getByRole("button", { name: "Synchronize all the citations" })).toBeVisible();
        const spinner = await sync.evaluate((b) => {
            const after = getComputedStyle(b, "::after");
            return { width: after.width, height: after.height, color: after.backgroundColor, animation: after.animationName };
        });
        expect(spinner).toEqual({ width: "16px", height: "16px", color: await sync.evaluate((b) => getComputedStyle(b).color), animation: "oo-rotation" });
        await expect(page.locator("#icon svg")).toHaveCSS("visibility", "hidden");

        await page.evaluate(() => {
            window.clicks = 0;
            document.getElementById("sync").addEventListener("click", () => window.clicks++);
        });
        await sync.click({ force: true });
        expect(await page.evaluate(() => window.clicks), "a click of the mouse").toBe(0);
    });

    test("in forced colors the text is gone too and the spinner is drawn", async ({ page }) => {
        await page.emulateMedia({ forcedColors: "active" });
        await openPage(page, BUSY);
        await page.locator("#sync").evaluate((b) => b.setAttribute("aria-busy", "true"));
        const canvas = await cssColor(page, "Canvas");
        expect(await textLine(page)).toEqual((await textLine(page)).map(() => canvas));
        // The browser would bring the text back; the tokens give the system colors.
        await expect(page.locator("#sync")).toHaveCSS("forced-color-adjust", "none");
        await expect(page.locator("#sync")).toHaveCSS("color", await cssRgb(page, "CanvasText"));
        await expect(page.locator("#sync")).toHaveCSS("border-top-color", await cssRgb(page, "CanvasText"));
    });
});

test.describe("link", () => {
    const LINK = `<p>Text <button type="button" class="oo-link" id="more">Show advanced settings</button> <button type="button" class="oo-link" id="off" disabled>Reset</button></p>`;

    test("the text in the panel's color with a dotted line under it, as the editor's links; paler under the mouse", async ({ page }) => {
        await openPage(page, LINK);
        const more = page.locator("#more");
        await expect(more).toHaveCSS("color", await cssRgb(page, "var(--text-normal)"));
        await expect(more).toHaveCSS("border-bottom-style", "dotted");
        await expect(more).toHaveCSS("border-bottom-width", "1px");
        await expect(more).toHaveCSS("border-bottom-color", await cssRgb(page, "var(--text-secondary)"));
        await expect(more).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
        await expect(more).toHaveCSS("padding-left", "0px");
        await expect(more).toHaveCSS("font-size", await page.locator("p").evaluate((p) => getComputedStyle(p).fontSize));
        // Figma's hover: the text takes the line's color.
        await more.hover();
        await expect(more).toHaveCSS("color", await cssRgb(page, "var(--text-secondary)"));
        await expect(more).toHaveCSS("border-bottom-color", await cssRgb(page, "var(--text-secondary)"));
        await expect(page.locator("#off")).toHaveCSS("opacity", "0.4");
        await expect(page.getByRole("button", { name: "Show advanced settings" })).toBeVisible();
    });

    test("the focus from the keyboard has a ring, Highlight in forced colors", async ({ page }) => {
        await openPage(page, LINK);
        await page.keyboard.press("Tab");
        await expect(page.locator("#more")).toBeFocused();
        await expect(page.locator("#more")).toHaveCSS("outline-style", "solid");
        await expect(page.locator("#more")).toHaveCSS("outline-color", await cssRgb(page, "var(--border-control-focus)"));
        await page.emulateMedia({ forcedColors: "active" });
        await expect(page.locator("#more")).toHaveCSS("outline-color", await cssRgb(page, "Highlight"));
        await expect(page.locator("#more")).toHaveCSS("outline-width", "2px");
    });
});

test.describe("segmented buttons", () => {
    const ALIGN = `
<button id="before">Before</button>
<fieldset class="oo-segmented">
    <legend class="oo-field__label">Align</legend>
    <label><input type="radio" name="align" value="left" checked>Left</label>
    <label><input type="radio" name="align" value="center">Center</label>
    <label><input type="radio" name="align" value="right" disabled>Right</label>
</fieldset>
<fieldset class="oo-segmented" id="off" disabled>
    <legend>Off</legend>
    <label><input type="radio" name="off" value="a" checked>A</label>
    <label><input type="radio" name="off" value="b">B</label>
</fieldset>`;

    const label = (page, name) => page.locator("label", { hasText: name });

    test("a group of radio buttons named by its legend, the browser's keys and value", async ({ page }) => {
        await openPage(page, ALIGN);
        await expect(page.getByRole("group", { name: "Align" })).toBeVisible();
        await expect(page.getByRole("radio", { name: "Left" })).toBeChecked();
        await expect(page.getByRole("radio", { name: "Right" })).toBeDisabled();
        await page.evaluate(() => {
            window.changes = [];
            document.addEventListener("change", (event) => window.changes.push(event.target.value));
        });

        await page.locator("#before").focus();
        await page.keyboard.press("Tab");
        await expect(page.getByRole("radio", { name: "Left" })).toBeFocused();
        await page.keyboard.press("ArrowRight");
        await expect(page.getByRole("radio", { name: "Center" })).toBeChecked();
        // The one that is off is skipped.
        await page.keyboard.press("ArrowRight");
        await expect(page.getByRole("radio", { name: "Left" })).toBeChecked();

        await label(page, "Center").click();
        await expect(page.getByRole("radio", { name: "Center" })).toBeChecked();
        expect(await page.evaluate(() => window.changes)).toEqual(["center", "left", "center"]);
        // The radio button covers its button inside the border, unseen.
        const box = await label(page, "Center").boundingBox();
        const input = await page.getByRole("radio", { name: "Center" }).boundingBox();
        expect(input).toEqual({ x: box.x + 1, y: box.y + 1, width: box.width - 2, height: box.height - 2 });
        await expect(page.getByRole("radio", { name: "Center" })).toHaveCSS("opacity", "0");
    });

    test("joined buttons of the button's size, the chosen one pressed; hover, focus and off", async ({ page }) => {
        await openPage(page, ALIGN);
        const left = await label(page, "Left").boundingBox();
        const center = await label(page, "Center").boundingBox();
        const right = await label(page, "Right").boundingBox();
        const button = await page.evaluate(() => {
            const probe = document.createElement("button");
            probe.className = "oo-btn";
            probe.textContent = "Center";
            document.body.append(probe);
            const box = probe.getBoundingClientRect();
            const radius = getComputedStyle(probe).borderTopLeftRadius;
            probe.remove();
            return { height: box.height, radius: radius };
        });
        expect(left.height).toBe(button.height);
        // One border between two buttons.
        expect(center.x).toBe(left.x + left.width - 1);
        expect(right.x).toBe(center.x + center.width - 1);
        // The button's radius on the outer corners only.
        await expect(label(page, "Left")).toHaveCSS("border-top-left-radius", button.radius);
        await expect(label(page, "Left")).toHaveCSS("border-top-right-radius", "0px");
        await expect(label(page, "Right")).toHaveCSS("border-bottom-right-radius", button.radius);
        await expect(label(page, "Center")).toHaveCSS("border-top-left-radius", "0px");
        // The legend above, as a field's label.
        const legend = await page.locator("legend").first().boundingBox();
        expect(left.y).toBeGreaterThanOrEqual(legend.y + legend.height + 4 - 0.5);

        await expect(label(page, "Left")).toHaveCSS("background-color", await cssRgb(page, "var(--highlight-button-pressed)"));
        await expect(label(page, "Left")).toHaveCSS("color", await cssRgb(page, "var(--text-normal-pressed)"));
        await expect(label(page, "Center")).toHaveCSS("background-color", await cssRgb(page, "var(--background-normal)"));
        await expect(label(page, "Center")).toHaveCSS("border-top-color", await cssRgb(page, "var(--border-regular-control)"));

        await label(page, "Center").hover();
        await expect(label(page, "Center")).toHaveCSS("background-color", await cssRgb(page, "var(--highlight-button-hover)"));
        await label(page, "Left").hover();
        await expect(label(page, "Left")).toHaveCSS("background-color", await cssRgb(page, "var(--highlight-button-pressed-hover)"));

        await page.locator("#before").focus();
        await page.keyboard.press("Tab");
        await expect(label(page, "Left")).toHaveCSS("border-top-color", await cssRgb(page, "var(--border-button-pressed-focus)"));
        await expect(label(page, "Left")).not.toHaveCSS("box-shadow", "none");

        await expect(label(page, "Right")).toHaveCSS("opacity", "0.4");
        await expect(page.locator("#off label").first()).toHaveCSS("opacity", "0.4");
        await expect(page.locator("#off label").first()).toHaveCSS("pointer-events", "none");
    });

    test("in forced colors the chosen one is Highlight and the focus an outline", async ({ page }) => {
        await page.emulateMedia({ forcedColors: "active" });
        await openPage(page, ALIGN);
        await expect(label(page, "Left")).toHaveCSS("background-color", await cssRgb(page, "Highlight"));
        await expect(label(page, "Left")).toHaveCSS("color", await cssRgb(page, "HighlightText"));
        await expect(label(page, "Center")).toHaveCSS("color", await cssRgb(page, "CanvasText"));
        await page.locator("#before").focus();
        await page.keyboard.press("Tab");
        await expect(label(page, "Left")).toHaveCSS("outline-style", "solid");
        await expect(label(page, "Left")).toHaveCSS("outline-color", await cssRgb(page, "Highlight"));
    });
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

test("hidden hides every component; the plugin's own display wins over it", async ({ page }) => {
    const components = [
        `<button type="button" class="oo-btn">a</button>`, `<button type="button" class="oo-btn oo-btn--icon" aria-label="a"></button>`,
        `<button type="button" class="oo-link">a</button>`, `<button type="button" class="oo-help" aria-label="a"></button>`,
        `<div class="oo-field"><label class="oo-field__label">a</label></div>`, `<span class="oo-field__label">a</span>`,
        `<span class="oo-field__hint">a</span>`, `<span class="oo-field__error">a</span>`,
        `<input class="oo-input" aria-label="a">`, `<textarea class="oo-textarea" aria-label="a"></textarea>`,
        `<label class="oo-check"><input type="checkbox" class="oo-checkbox">a</label>`, `<input type="checkbox" class="oo-checkbox" aria-label="a">`,
        `<input type="radio" class="oo-radio" aria-label="a">`, `<input type="checkbox" class="oo-toggle" aria-label="a">`,
        `<fieldset class="oo-check-group oo-check-group--row">a</fieldset>`, `<fieldset class="oo-segmented"><label><input type="radio">a</label></fieldset>`,
        `<input type="range" class="oo-range" aria-label="a">`, `<div class="oo-search"><input type="search" class="oo-input" aria-label="a"></div>`,
        `<div class="oo-loader"><span class="oo-loader__spinner"></span></div>`, `<div class="oo-loadmask"></div>`,
        `<progress class="oo-progress" aria-label="a"></progress>`, `<div class="oo-message oo-message--info">a</div>`,
        `<details class="oo-details"><summary>a</summary></details>`, `<table class="oo-table"><tbody><tr><td>a</td></tr></tbody></table>`,
        `<oo-select><select aria-label="a"><option>a</option></select></oo-select>`, `<oo-list><select size="3" aria-label="a"><option>a</option></select></oo-list>`,
        `<oo-tree aria-label="a"><ul><li>a</li></ul></oo-tree>`, `<oo-tabs aria-label="a"><h3 class="oo-tabs__tab">a</h3><div class="oo-tabs__panel">a</div></oo-tabs>`,
        `<oo-tooltip><button type="button" class="oo-btn" title="b">a</button></oo-tooltip>`, `<oo-number><input type="number" class="oo-input" aria-label="a"></oo-number>`,
        `<oo-menu><button type="button" class="oo-btn">a</button><menu><li><button type="button">b</button></li></menu></oo-menu>`,
        `<oo-menu class="oo-split"><button type="button" class="oo-btn">a</button><button type="button" class="oo-btn" aria-label="b"></button><menu><li><button type="button">b</button></li></menu></oo-menu>`
    ];
    for (const modules of [["oo-ui.js"], []]) {
        await openPage(page, components.map((html) => `<div class="case">${html}</div>`).join("\n"), { modules, head: `<style>.mine { display: block; }</style>` });
        const displays = (hidden) => page.evaluate((hidden) => Array.from(document.querySelectorAll(".case > :first-child"), (element) => {
            element.hidden = hidden;
            return getComputedStyle(element).display === "none" ? "" : element.outerHTML.slice(0, 60);
        }), hidden);
        expect((await displays(true)).filter(Boolean), "still there").toEqual([]);
        expect((await displays(false)).every(Boolean), "shown again").toBe(true);
    }
    await page.locator(".oo-btn").first().evaluate((button) => {
        button.classList.add("mine");
        button.hidden = true;
    });
    await expect(page.locator(".oo-btn").first()).toBeVisible();
});
