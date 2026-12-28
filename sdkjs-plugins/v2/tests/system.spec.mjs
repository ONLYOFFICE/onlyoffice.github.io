// The system's settings that change how the components are drawn: high
// contrast (forced colors) and less motion.
import { test, expect, openPage, colorsAt, cssColor } from "./helpers.mjs";

const CONTROLS = `
<label class="oo-check"><input type="checkbox" class="oo-checkbox" checked><span class="oo-check__text">Checked</span></label>
<label class="oo-check"><input type="radio" class="oo-radio" checked><span class="oo-check__text">Radio</span></label>
<label class="oo-check"><input type="checkbox" role="switch" class="oo-toggle" checked><span class="oo-check__text">Toggle</span></label>
<button class="oo-btn" id="plain">Plain</button>
<button class="oo-btn" aria-pressed="true" id="pressed">Pressed</button>
<button class="oo-btn oo-btn--primary" id="primary">OK</button>
<button class="oo-btn oo-btn--icon" aria-pressed="true" id="icon-pressed" aria-label="Pin"><svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><rect width="14" height="14"/></svg></button>
<input class="oo-input" aria-invalid="true" id="error" value="Wrong">
<div class="oo-loader" role="status"><span class="oo-loader__spinner"></span><span class="oo-loader__text">Loading…</span></div>
<oo-select><select aria-label="Style"><option>APA</option><option>MLA</option></select></oo-select>
<input type="range" class="oo-range" value="30" aria-label="Size" style="width: 300px">
<progress class="oo-progress" value="40" max="100" aria-label="Upload" style="width: 300px"></progress>
<progress class="oo-progress" aria-label="Loading"></progress>
<details class="oo-details"><summary>Options</summary>Text</details>`;

/** Computed styles of the element, or of its pseudo-element. */
function styleOf(page, selector, pseudo) {
    return page.locator(selector).first().evaluate((element, pseudo) => {
        const style = getComputedStyle(element, pseudo);
        return {
            backgroundColor: style.backgroundColor,
            borderStyle: style.borderTopStyle,
            boxShadow: style.boxShadow,
            color: style.color,
            outline: style.outlineStyle + " " + style.outlineWidth,
            transitionDuration: style.transitionDuration,
            animationDuration: style.animationDuration
        };
    }, pseudo || null);
}

/** The system colors the browser uses now. */
function systemColors(page) {
    return page.evaluate(() => {
        const probe = document.createElement("span");
        document.body.append(probe);
        const colors = {};
        for (const name of ["Canvas", "CanvasText", "Highlight", "HighlightText"]) {
            probe.style.color = name;
            colors[name] = getComputedStyle(probe).color;
        }
        probe.remove();
        return colors;
    });
}

test.describe("forced colors", () => {
    test.beforeEach(async ({ page }) => {
        await page.emulateMedia({ forcedColors: "active", colorScheme: "dark" });
    });

    test("marks, icons and the knob keep a color of their own", async ({ page }) => {
        await openPage(page, CONTROLS);
        const colors = await systemColors(page);
        expect(colors.Canvas).not.toBe(colors.CanvasText);
        // Without forced-color-adjust they would be the window's color: not seen.
        expect((await styleOf(page, ".oo-checkbox", "::before")).backgroundColor).toBe(colors.CanvasText);
        expect((await styleOf(page, ".oo-loader__spinner")).backgroundColor).toBe(colors.CanvasText);
        expect((await styleOf(page, ".oo-toggle")).backgroundColor).toBe(colors.Highlight);
        expect((await styleOf(page, ".oo-toggle", "::before")).backgroundColor).toBe(colors.Canvas);
        // The box of a checkbox is a shadow, which forced colors drop.
        expect((await styleOf(page, ".oo-checkbox")).boxShadow).toContain(colors.CanvasText);
        expect((await styleOf(page, ".oo-radio")).boxShadow).toContain(colors.CanvasText);
    });

    test("the slider and the progress bar show the value in Highlight", async ({ page }) => {
        await openPage(page, CONTROLS);
        const highlight = await cssColor(page, "Highlight");
        const canvasText = await cssColor(page, "CanvasText");
        for (const selector of [".oo-range", ".oo-progress"]) {
            const box = await page.locator(selector).first().boundingBox();
            const y = box.height / 2;
            expect(await colorsAt(page.locator(selector).first(), [[box.width * 0.1, y], [box.width * 0.8, y]]), selector).toEqual([highlight, canvasText]);
        }

        // The thumb's ring is a shadow, which forced colors would drop: the
        // thumb would be the window's color on it.
        await page.evaluate(() => OOUI.applyTheme({ name: "theme-white", type: "light" }));
        const slider = page.locator(".oo-range");
        await slider.evaluate((input) => { input.value = "0"; });
        const y = (await slider.boundingBox()).height / 2;
        expect(await colorsAt(slider, [[1.5, y], [9, y]])).toEqual([canvasText, await cssColor(page, "Canvas")]);
    });

    test("the colors are the high contrast theme's, whatever the editor's theme", async ({ page }) => {
        await openPage(page, `<p id="text">Text</p>`);
        // oo-theme.js gives <html> the color-scheme of the editor's theme.
        // In forced colors Chrome takes "light dark" instead, 109 too: the
        // system colors stay the high contrast theme's.
        for (const [type, scheme] of [["light", "dark"], ["dark", "light"]]) {
            await page.emulateMedia({ forcedColors: "active", colorScheme: scheme });
            await page.evaluate((type) => OOUI.applyTheme({ name: "theme-" + type, type: type }), type);
            const canvas = await cssColor(page, "Canvas");
            const canvasText = await cssColor(page, "CanvasText");
            const where = `${type} theme in a ${scheme} high contrast theme`;
            expect(canvas, where).not.toBe(canvasText);
            expect(await cssColor(page, await page.locator("#text").evaluate((p) => getComputedStyle(p).color)), where).toBe(canvasText);
            expect((await colorsAt(page.locator("body"), [[2, 2]]))[0], where).toBe(canvas);
        }
    });

    test("a pressed button and the main action are Highlight, their text and icon are not on a plate", async ({ page }) => {
        await openPage(page, CONTROLS);
        const colors = await systemColors(page);
        for (const selector of ["#pressed", "#primary", "#icon-pressed"]) {
            const style = await styleOf(page, selector);
            expect(style.backgroundColor, selector).toBe(colors.Highlight);
            expect(style.color, selector).toBe(colors.HighlightText);
            expect(await page.locator(selector).evaluate((element) => getComputedStyle(element).forcedColorAdjust), selector).toBe("none");
        }
        // The icon's fill is currentColor: HighlightText on Highlight.
        const icon = page.locator("#icon-pressed");
        const size = (await icon.boundingBox()).width;
        expect(await colorsAt(icon, [[size / 2, size / 2], [2, 2]])).toEqual([await cssColor(page, "HighlightText"), await cssColor(page, "Highlight")]);
    });

    test("the focus is an outline, as its shadow is not drawn", async ({ page }) => {
        await openPage(page, CONTROLS);
        await page.locator("#plain").focus();
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Tab");
        expect((await styleOf(page, "#plain")).outline).toBe("solid 2px");

        const combobox = page.getByRole("combobox", { name: "Style" });
        await combobox.focus();
        expect((await styleOf(page, ".oo-select__combobox")).outline).toBe("solid 2px");

        for (const selector of [".oo-range", ".oo-details > summary"]) {
            await page.locator(selector).focus();
            await page.keyboard.press("Shift+Tab");
            await page.keyboard.press("Tab");
            expect((await styleOf(page, selector)).outline, selector).toBe("solid 2px");
        }

        // The label's outline is there only for the focus.
        expect((await styleOf(page, ".oo-check__text")).outline).toBe("none 1px");
        await page.locator(".oo-checkbox").focus();
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Tab");
        expect((await styleOf(page, ".oo-checkbox:focus-visible + .oo-check__text")).outline).toBe("dotted 1px");
    });

    test("an error is told by more than the border's color", async ({ page }) => {
        await openPage(page, CONTROLS);
        expect((await styleOf(page, "#error")).borderStyle).toBe("dashed");
    });

    test("in a list the cursor is outlined and the chosen option is Highlight", async ({ page }) => {
        await openPage(page, `<oo-select><select aria-label="Style">
            <option>APA</option><option selected>MLA</option><option>IEEE</option>
        </select></oo-select>`);
        const colors = await systemColors(page);
        await page.getByRole("combobox", { name: "Style" }).focus();
        await page.keyboard.press("Alt+ArrowDown");
        await page.keyboard.press("ArrowDown");
        const chosen = page.getByRole("option", { name: "MLA" });
        const cursor = page.getByRole("option", { name: "IEEE" });
        await expect(cursor).toHaveClass(/oo-listbox__option--active/);
        expect(await chosen.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(colors.Highlight);
        expect(await cursor.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe("solid");
    });
});

test("without forced colors nothing of that is drawn", async ({ page }) => {
    await openPage(page, CONTROLS);
    expect((await styleOf(page, "#error")).borderStyle).toBe("solid");
    expect(await page.locator("#pressed").evaluate((element) => getComputedStyle(element).forcedColorAdjust)).toBe("auto");
    expect((await styleOf(page, ".oo-check__text")).outline).toBe("dotted 1px");
});

test.describe("less motion", () => {
    test("nothing turns or slides, and the spinners turn slower", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await openPage(page, CONTROLS);
        expect((await styleOf(page, ".oo-select__caret")).transitionDuration).toBe("0s");
        expect((await styleOf(page, ".oo-toggle")).transitionDuration).toBe("0s");
        expect((await styleOf(page, ".oo-toggle", "::before")).transitionDuration).toBe("0s");
        expect((await styleOf(page, ".oo-details > summary", "::before")).transitionDuration).toBe("0s");
        expect((await styleOf(page, ".oo-loader__spinner")).animationDuration).toBe("2.4s");
        expect((await styleOf(page, ".oo-progress:indeterminate")).animationDuration).toBe("4.5s");
    });

    test("by default they move", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await openPage(page, CONTROLS);
        expect((await styleOf(page, ".oo-toggle")).transitionDuration).not.toBe("0s");
        expect((await styleOf(page, ".oo-loader__spinner")).animationDuration).not.toBe("2.4s");
        expect((await styleOf(page, ".oo-details > summary", "::before")).transitionDuration).not.toBe("0s");
        expect((await styleOf(page, ".oo-progress:indeterminate")).animationDuration).not.toBe("4.5s");
    });
});
