import { test, expect, openPage } from "./helpers.mjs";

const FIELD = `
<label for="size">Size</label>
<oo-number><input class="oo-input" type="number" id="size" min="1" max="14" value="12"></oo-number>
<button id="after">After</button>`;

function parts(page) {
    return {
        input: page.locator("#size"),
        up: page.locator(".oo-number__button--up"),
        down: page.locator(".oo-number__button--down")
    };
}

/** Counts the input and change events of #size in window.ooEvents. */
async function countEvents(page) {
    await page.evaluate(() => {
        window.ooEvents = { input: 0, change: 0 };
        const input = document.getElementById("size");
        input.addEventListener("input", () => window.ooEvents.input++);
        input.addEventListener("change", () => window.ooEvents.change++);
    });
}

test("two buttons go into the end of the field, out of the Tab order and the accessibility tree", async ({ page }) => {
    await openPage(page, FIELD);
    const { input, up, down } = parts(page);
    await expect(page.locator("oo-number")).toHaveAttribute("data-oo-ready", "");
    await expect(input).toHaveAccessibleName("Size");
    await expect(page.locator(".oo-number__buttons")).toHaveAttribute("aria-hidden", "true");
    await expect(up).toHaveAttribute("tabindex", "-1");
    await expect(down).toHaveAttribute("tabindex", "-1");

    const field = await input.boundingBox();
    const upBox = await up.boundingBox();
    const downBox = await down.boundingBox();
    expect(upBox.width).toBe(16);
    expect(Math.abs(field.x + field.width - 1 - (upBox.x + upBox.width))).toBeLessThan(0.5);
    expect(Math.abs(upBox.y - (field.y + 1))).toBeLessThan(0.5);
    expect(Math.abs(downBox.y + downBox.height - (field.y + field.height - 1))).toBeLessThan(0.5);

    await input.focus();
    await page.keyboard.press("Tab");
    await expect(page.locator("#after")).toBeFocused();
});

test("a click steps once within min and max, sends input and change, and leaves the focus in the field", async ({ page }) => {
    await openPage(page, FIELD);
    const { input, up, down } = parts(page);
    await countEvents(page);
    await up.click();
    await expect(input).toHaveValue("13");
    await expect(input).toBeFocused();
    expect(await page.evaluate(() => window.ooEvents)).toEqual({ input: 1, change: 1 });

    await up.click();
    await up.click();
    await expect(input).toHaveValue("14");
    expect(await page.evaluate(() => window.ooEvents)).toEqual({ input: 2, change: 2 });

    await down.click();
    await expect(input).toHaveValue("13");
    await page.keyboard.press("ArrowUp");
    await expect(input).toHaveValue("14");
});

test("held down, a button repeats ever faster until it is let go", async ({ page }) => {
    await page.clock.install();
    await openPage(page, `<oo-number><input class="oo-input" type="number" id="size" value="0" aria-label="Size"></oo-number>`);
    const { input, up } = parts(page);
    await countEvents(page);
    // From here on the page's time moves only when the test says so.
    await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000);
    await up.hover();
    await page.mouse.down();
    await expect(input).toHaveValue("1");
    await page.clock.runFor(300);
    await expect(input).toHaveValue("2");
    // then after 200 ms, and every 120 ms
    await page.clock.runFor(600);
    await expect(input).toHaveValue("6");
    await page.mouse.up();
    expect(await page.evaluate(() => window.ooEvents.change)).toBe(1);
    await page.clock.runFor(1000);
    await expect(input).toHaveValue("6");
});

test("a disabled or read-only field does not step", async ({ page }) => {
    await openPage(page, `
        <oo-number><input class="oo-input" type="number" id="off" value="5" disabled aria-label="Off"></oo-number>
        <oo-number><input class="oo-input" type="number" id="ro" value="5" readonly aria-label="Read only"></oo-number>`);
    for (const id of ["off", "ro"]) {
        const number = page.locator(`oo-number:has(#${id})`);
        await number.locator(".oo-number__button--up").click({ force: true });
        await expect(page.locator(`#${id}`)).toHaveValue("5");
        await expect(number.locator(".oo-number__buttons")).toHaveCSS("opacity", "0.4");
    }
});

test("step=any steps by 1", async ({ page }) => {
    await openPage(page, `<oo-number><input class="oo-input" type="number" id="size" step="any" value="1.5" max="2" aria-label="Size"></oo-number>`);
    const { input, up } = parts(page);
    await up.click();
    await expect(input).toHaveValue("2");
});

test("in a right-to-left page the buttons are at the left end", async ({ page }) => {
    await openPage(page, FIELD, { dir: "rtl" });
    const { input, up } = parts(page);
    const field = await input.boundingBox();
    const upBox = await up.boundingBox();
    expect(Math.abs(upBox.x - (field.x + 1))).toBeLessThan(0.5);
});
