import { test, expect, openPage } from "./helpers.mjs";

const SETTINGS = `
<button id="before">Before</button>
<oo-tabs aria-label="Settings">
    <h3 class="oo-tabs__tab">General</h3>
    <div class="oo-tabs__panel">General panel</div>
    <h3 class="oo-tabs__tab" data-disabled>Sync</h3>
    <div class="oo-tabs__panel">Sync panel</div>
    <h3 class="oo-tabs__tab">About</h3>
    <div class="oo-tabs__panel">About panel</div>
    <h3 class="oo-tabs__tab">Keys</h3>
    <div class="oo-tabs__panel">Keys panel</div>
</oo-tabs>`;

function tab(page, name) {
    return page.getByRole("tab", { name: name });
}

async function countChanges(page) {
    await page.evaluate(() => {
        window.changes = 0;
        document.addEventListener("change", () => window.changes++);
    });
}

test("headings become tabs that name their panels", async ({ page }) => {
    await openPage(page, SETTINGS);
    await expect(page.getByRole("tablist", { name: "Settings" })).toBeVisible();
    await expect(page.getByRole("tab")).toHaveText(["General", "Sync", "About", "Keys"]);
    await expect(page.locator(".oo-tabs__tab").first()).toBeHidden();
    await expect(page.locator(".oo-tabs__tab").first()).toHaveAttribute("aria-hidden", "true");

    await expect(tab(page, "General")).toHaveAttribute("aria-selected", "true");
    await expect(tab(page, "General")).toHaveAttribute("tabindex", "0");
    await expect(tab(page, "About")).toHaveAttribute("aria-selected", "false");
    await expect(tab(page, "About")).toHaveAttribute("tabindex", "-1");
    await expect(tab(page, "Sync")).toBeDisabled();

    const panel = page.getByRole("tabpanel", { name: "General" });
    await expect(panel).toHaveText("General panel");
    await expect(panel).toHaveAttribute("tabindex", "0");
    await expect(tab(page, "General")).toHaveAttribute("aria-controls", await panel.getAttribute("id"));
    await expect(page.getByText("Sync panel")).toBeHidden();
    await expect(page.getByText("About panel")).toBeHidden();
});

test("← → skip a disabled tab and go round, Home and End go to the ends", async ({ page }) => {
    await openPage(page, SETTINGS);
    await countChanges(page);
    await page.locator("#before").focus();
    await page.keyboard.press("Tab");
    await expect(tab(page, "General")).toBeFocused();

    await page.keyboard.press("ArrowRight");
    await expect(tab(page, "About")).toBeFocused();
    await expect(tab(page, "About")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("About panel")).toBeVisible();
    await expect(page.getByText("General panel")).toBeHidden();

    await page.keyboard.press("ArrowRight");
    await expect(tab(page, "Keys")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(tab(page, "General")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(tab(page, "Keys")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(tab(page, "About")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(tab(page, "General")).toBeFocused();
    await page.keyboard.press("End");
    await expect(tab(page, "Keys")).toBeFocused();
    await page.keyboard.press("Home");
    await expect(tab(page, "General")).toBeFocused();
    await page.keyboard.press("End");
    expect(await page.evaluate(() => window.changes)).toBe(9);
    expect(await page.locator("oo-tabs").evaluate((el) => el.selectedIndex)).toBe(3);

    await page.keyboard.press("Tab");
    await expect(page.getByRole("tabpanel", { name: "Keys" })).toBeFocused();
});

test("a click chooses a tab; a disabled one is not chosen", async ({ page }) => {
    await openPage(page, SETTINGS);
    await countChanges(page);
    await tab(page, "Sync").click({ force: true });
    await expect(tab(page, "General")).toHaveAttribute("aria-selected", "true");
    await tab(page, "About").click();
    await expect(page.getByText("About panel")).toBeVisible();
    await tab(page, "About").click();
    expect(await page.evaluate(() => window.changes)).toBe(1);
});

test("data-selected and selectedIndex choose a tab without a change event", async ({ page }) => {
    await openPage(page, SETTINGS.replace('<h3 class="oo-tabs__tab">About</h3>', '<h3 class="oo-tabs__tab" data-selected>About</h3>'));
    await countChanges(page);
    const tabs = page.locator("oo-tabs");
    await expect(tab(page, "About")).toHaveAttribute("aria-selected", "true");
    await tabs.evaluate((el) => { el.selectedIndex = 0; });
    await expect(page.getByText("General panel")).toBeVisible();
    await tabs.evaluate((el) => { el.selectedIndex = 1; });
    expect(await tabs.evaluate((el) => el.selectedIndex)).toBe(0);
    expect(await page.evaluate(() => window.changes)).toBe(0);
});

test("a disabled first tab passes the choice to the next one", async ({ page }) => {
    await openPage(page, `
        <oo-tabs aria-label="Account">
            <h3 class="oo-tabs__tab" data-disabled>Plan</h3><div class="oo-tabs__panel">Plan panel</div>
            <h3 class="oo-tabs__tab">Keys</h3><div class="oo-tabs__panel">Keys panel</div>
        </oo-tabs>`);
    await expect(tab(page, "Keys")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("Keys panel")).toBeVisible();
});

test("in a right-to-left page ← goes to the next tab", async ({ page }) => {
    await openPage(page, SETTINGS, { dir: "rtl" });
    await tab(page, "General").focus();
    await page.keyboard.press("ArrowLeft");
    await expect(tab(page, "About")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(tab(page, "Keys")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(tab(page, "About")).toBeFocused();
});
