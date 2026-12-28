import { test, expect, openPage } from "./helpers.mjs";

const CONTROLS = `
<button id="before">Before</button>
<oo-tooltip id="link-tip">
    <button type="button" id="link" class="oo-btn" title="Insert the citation as a link">Link</button>
</oo-tooltip>
<oo-tooltip id="help-tip">
    <button type="button" id="help" class="oo-help" aria-label="Help" title="The key is on the account page."></button>
</oo-tooltip>
<p id="away" style="margin-top: 200px">Away</p>`;

function tipOf(page, id) {
    return page.locator(`#${id} > [role=tooltip]`);
}

test("the control's title becomes its description", async ({ page }) => {
    await openPage(page, CONTROLS);
    const link = page.locator("#link");
    const tip = tipOf(page, "link-tip");
    await expect(link).not.toHaveAttribute("title");
    await expect(link).toHaveAttribute("aria-describedby", await tip.getAttribute("id"));
    await expect(link).toHaveAccessibleDescription("Insert the citation as a link");
    await expect(tip).toBeHidden();
    await expect(tip).toHaveText("Insert the citation as a link");
});

test("the mouse shows it after a rest and hides it on leaving", async ({ page }) => {
    await openPage(page, CONTROLS);
    const tip = tipOf(page, "link-tip");
    await page.locator("#link").hover();
    const shownAt = Date.now();
    await expect(tip).toBeHidden();
    await expect(tip).toBeVisible();
    expect(Date.now() - shownAt).toBeGreaterThanOrEqual(300);
    await expect(tip).toHaveAttribute("data-placement", "bottom-start");
    const button = await page.locator("#link").boundingBox();
    const box = await tip.boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(button.y + button.height);

    await page.locator("#away").hover();
    await expect(tip).toBeHidden();
});

test("a click on the control hides it", async ({ page }) => {
    await openPage(page, CONTROLS);
    const tip = tipOf(page, "link-tip");
    await page.locator("#link").hover();
    await expect(tip).toBeVisible();
    await page.locator("#link").click();
    await expect(tip).toBeHidden();
});

test("the keyboard focus shows it at once; Escape and blur hide it", async ({ page }) => {
    await openPage(page, CONTROLS);
    await page.evaluate(() => {
        window.escapes = 0;
        document.addEventListener("keydown", (e) => { if (e.key === "Escape") window.escapes++; });
    });
    const tip = tipOf(page, "link-tip");
    await page.locator("#before").focus();
    await page.keyboard.press("Tab");
    await expect(page.locator("#link")).toBeFocused();
    await expect(tip).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(tip).toBeHidden();
    await expect(page.locator("#link")).toBeFocused();
    expect(await page.evaluate(() => window.escapes)).toBe(0);
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => window.escapes)).toBe(1);

    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(tip).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(tip).toBeHidden();
    await expect(tipOf(page, "help-tip")).toBeVisible();
});

test("a help button opens and closes its tooltip on a click", async ({ page }) => {
    await openPage(page, CONTROLS);
    const help = page.getByRole("button", { name: "Help" });
    const tip = tipOf(page, "help-tip");
    await expect(help).toHaveAccessibleDescription("The key is on the account page.");

    await help.click();
    await expect(tip).toBeVisible();
    await expect(help).toHaveClass(/oo-help--active/);
    await page.locator("#away").hover();
    await expect(tip).toBeVisible();

    await help.click();
    await expect(tip).toBeHidden();
    await expect(help).not.toHaveClass(/oo-help--active/);

    await help.click();
    await expect(tip).toBeVisible();
    await page.locator("#away").click();
    await expect(tip).toBeHidden();
    await expect(help).not.toHaveClass(/oo-help--active/);
});

test("one tooltip at a time", async ({ page }) => {
    await openPage(page, CONTROLS);
    await page.locator("#link-tip").evaluate((el) => el.show());
    await expect(tipOf(page, "link-tip")).toBeVisible();
    await page.locator("#help-tip").evaluate((el) => el.show());
    await expect(tipOf(page, "help-tip")).toBeVisible();
    await expect(tipOf(page, "link-tip")).toBeHidden();
    await page.locator("#help-tip").evaluate((el) => el.hide());
    await expect(tipOf(page, "help-tip")).toBeHidden();
});

test("a new title or text changes it; an empty text hides it", async ({ page }) => {
    await openPage(page, CONTROLS);
    const element = page.locator("#link-tip");
    const tip = tipOf(page, "link-tip");
    await page.locator("#link").evaluate((b) => { b.title = "Insert as plain text"; });
    await expect(tip).toHaveText("Insert as plain text");
    await expect(page.locator("#link")).not.toHaveAttribute("title");
    expect(await element.evaluate((el) => el.text)).toBe("Insert as plain text");

    await element.evaluate((el) => el.show());
    await expect(tip).toBeVisible();
    await element.evaluate((el) => { el.text = ""; });
    await expect(tip).toBeHidden();
    await element.evaluate((el) => el.show());
    await expect(tip).toBeHidden();
});

test("placement puts it on another side", async ({ page }) => {
    await openPage(page, `<div style="padding: 100px 200px">
        <oo-tooltip placement="top"><button type="button" id="up" class="oo-btn" title="Above">Up</button></oo-tooltip>
    </div>`);
    await page.locator("oo-tooltip").evaluate((el) => el.show());
    const tip = page.getByRole("tooltip");
    await expect(tip).toHaveAttribute("data-placement", "top");
    const button = await page.locator("#up").boundingBox();
    const box = await tip.boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(button.y);
});

test("in a panel too narrow for it on either side it goes below, whole and off the control", async ({ page }) => {
    await page.setViewportSize({ width: 300, height: 200 });
    for (const placement of ["left", "right", "left-start", "right-end"]) {
        await openPage(page, `<div style="text-align: center">
            <oo-tooltip placement="${placement}"><button type="button" id="wide" class="oo-btn" title="Insert the citation as a link into the document">Link</button></oo-tooltip>
        </div>`);
        await page.locator("oo-tooltip").evaluate((el) => el.show());
        const tip = page.getByRole("tooltip");
        await expect(tip, placement).toHaveAttribute("data-placement", "bottom");
        const button = await page.locator("#wide").boundingBox();
        const box = await tip.boundingBox();
        expect(box.x, placement).toBeGreaterThanOrEqual(4);
        expect(box.x + box.width, placement).toBeLessThanOrEqual(296);
        expect(box.y, placement).toBeGreaterThanOrEqual(button.y + button.height);
    }
});

test("near the right edge it is aligned to the control's right edge", async ({ page }) => {
    await openPage(page, `<div style="display: flex; justify-content: flex-end; padding: 20px 8px">
        <oo-tooltip><button type="button" id="edge" class="oo-btn" title="A tooltip that is much wider than its button">X</button></oo-tooltip>
    </div>`);
    await page.locator("oo-tooltip").evaluate((el) => el.show());
    const tip = page.getByRole("tooltip");
    await expect(tip).toHaveAttribute("data-placement", "bottom-end");
    const button = await page.locator("#edge").boundingBox();
    const box = await tip.boundingBox();
    expect(Math.abs(box.x + box.width - (button.x + button.width))).toBeLessThan(1);
});

test("in a right-to-left page start is the right edge", async ({ page }) => {
    await openPage(page, `<div style="padding: 20px 200px">
        <oo-tooltip><button type="button" id="rtl" class="oo-btn" title="Right to left">Button</button></oo-tooltip>
    </div>`, { dir: "rtl" });
    await page.locator("oo-tooltip").evaluate((el) => el.show());
    const tip = page.getByRole("tooltip");
    await expect(tip).toHaveAttribute("data-placement", "bottom-start");
    const button = await page.locator("#rtl").boundingBox();
    const box = await tip.boundingBox();
    expect(Math.abs(box.x + box.width - (button.x + button.width))).toBeLessThan(1);
});
