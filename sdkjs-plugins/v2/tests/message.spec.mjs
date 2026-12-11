import { test, expect, openPage } from "./helpers.mjs";

const MESSAGE = `
<div id="m" class="oo-message oo-message--error" role="alert">
    <div class="oo-message__body">
        <div class="oo-message__title">Could not connect</div>
        <div class="oo-message__text">Check the API key.</div>
    </div>
    <button type="button" class="oo-message__close" aria-label="Close"></button>
</div>
<div id="stack"></div>`;

test("the close button hides the message and sends it close", async ({ page }) => {
    await openPage(page, MESSAGE);
    await expect(page.locator("html")).toHaveAttribute("data-oo-message-ready", "");
    await page.evaluate(() => {
        window.closes = 0;
        document.getElementById("m").addEventListener("close", () => window.closes++);
    });
    const message = page.getByRole("alert");
    const close = message.getByRole("button", { name: "Close" });
    await close.focus();
    await close.click();
    await expect(message).toBeHidden();
    expect(await page.evaluate(() => window.closes)).toBe(1);
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
});

test("preventDefault() on close keeps the message", async ({ page }) => {
    await openPage(page, MESSAGE);
    await page.evaluate(() => {
        document.getElementById("m").addEventListener("close", (e) => e.preventDefault());
    });
    await page.getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    expect(await page.evaluate(() => OOUI.closeMessage(document.getElementById("m")))).toBe(false);
});

test("createMessage() builds a message with the role of its kind", async ({ page }) => {
    await openPage(page, MESSAGE);
    await page.evaluate(() => {
        const stack = document.getElementById("stack");
        stack.append(
            OOUI.createMessage({ kind: "warning", title: "Offline", text: "Changes are kept here.", closeLabel: "Dismiss" }),
            OOUI.createMessage({ kind: "error", text: "Failed" }),
            OOUI.createMessage({ kind: "unknown", title: "Note" })
        );
    });
    const [warning, error, info] = [0, 1, 2].map((i) => page.locator("#stack > .oo-message").nth(i));
    await expect(warning).toHaveAttribute("role", "status");
    await expect(warning).toHaveClass(/oo-message--warning/);
    await expect(warning.locator(".oo-message__title")).toHaveText("Offline");
    await expect(warning.locator(".oo-message__text")).toHaveText("Changes are kept here.");
    await expect(warning.getByRole("button", { name: "Dismiss" })).toHaveAttribute("title", "Dismiss");
    await expect(error).toHaveAttribute("role", "alert");
    await expect(error.locator("button")).toHaveCount(0);
    await expect(error.locator(".oo-message__title")).toHaveCount(0);
    await expect(info).toHaveClass(/oo-message--info/);
    await expect(info).toHaveAttribute("role", "status");

    await warning.getByRole("button", { name: "Dismiss" }).click();
    await expect(warning).toBeHidden();
    expect(await page.evaluate(() => OOUI.closeMessage(document.querySelector("#stack > .oo-message--error")))).toBe(true);
    await expect(error).toBeHidden();
});

test("without oo-message.js the close button is not shown", async ({ page }) => {
    await openPage(page, MESSAGE, { modules: [] });
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.locator(".oo-message__close")).toBeHidden();
});
