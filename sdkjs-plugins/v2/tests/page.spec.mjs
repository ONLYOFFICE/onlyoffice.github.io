// The theme and how the components start: the page without the modules,
// with oo-ui.js, with one component's module, while the page is read, and
// with v2 loaded twice from two addresses.
import { test, expect, openPage } from "./helpers.mjs";

const DARK = {
    name: "theme-dark",
    type: "dark",
    "background-normal": "rgb(51, 51, 51)",
    "background-toolbar": "rgb(64, 64, 64)",
    "text-normal": "rgba(255, 255, 255, 0.8)",
    "border-divider": "rgb(80, 80, 80)"
};

const EVERYTHING = `
<label for="style">Style</label>
<oo-select><select id="style"><option>APA</option><option>MLA</option></select></oo-select>
<oo-list><select aria-label="Fields" size="3"><option>Title</option><option>Author</option></select></oo-list>
<oo-tree aria-label="Folders" style="height: 80px"><ul><li data-id="a">Articles<ul><li>2024</li></ul></li></ul></oo-tree>
<oo-tabs aria-label="Settings">
    <h3 class="oo-tabs__tab">General</h3><div class="oo-tabs__panel">General panel</div>
    <h3 class="oo-tabs__tab">About</h3><div class="oo-tabs__panel">About panel</div>
</oo-tabs>
<oo-tooltip><button type="button" class="oo-help" aria-label="Help" title="Help text"></button></oo-tooltip>`;

function cssValue(page, name) {
    return page.evaluate((property) => getComputedStyle(document.documentElement).getPropertyValue(property).trim(), name);
}

test.describe("theme", () => {
    test("applyTheme() puts the colors on <html> and tells the page", async ({ page }) => {
        await openPage(page, `<p>Text</p>`);
        await page.evaluate(() => {
            window.themeEvents = [];
            document.addEventListener("oo-themechange", (e) => window.themeEvents.push(e.detail.name));
        });
        expect(await page.evaluate((theme) => OOUI.applyTheme(theme), DARK)).toBe(true);
        expect(await cssValue(page, "--background-normal")).toBe("rgb(51, 51, 51)");
        expect(await cssValue(page, "--border-divider")).toBe("rgb(80, 80, 80)");
        await expect(page.locator("html")).toHaveAttribute("data-oo-theme", "theme-dark");
        await expect(page.locator("html")).toHaveAttribute("data-oo-theme-type", "dark");
        // The panel has the editor's toolbar background.
        await expect(page.locator("body")).toHaveCSS("background-color", "rgb(64, 64, 64)");
        await expect(page.locator("body")).toHaveCSS("color", "rgba(255, 255, 255, 0.8)");

        expect(await page.evaluate((theme) => OOUI.applyTheme(theme), DARK)).toBe(false);
        expect(await page.evaluate(() => OOUI.applyTheme(null))).toBe(false);
        expect(await page.evaluate(() => window.themeEvents)).toEqual(["theme-dark"]);

        await page.evaluate(() => OOUI.applyTheme({ type: "light", "background-normal": "rgb(255, 255, 255)" }));
        await expect(page.locator("html")).toHaveAttribute("data-oo-theme-type", "light");
        await expect(page.locator("html")).not.toHaveAttribute("data-oo-theme");
    });

    test("a theme message from the editor is applied, one for another plugin is not", async ({ page }) => {
        await openPage(page, `<p>Text</p>`, {
            head: `<script>window.Asc = { plugin: { guid: "asc.{mine}" } };</script>`
        });
        await page.evaluate((theme) => new Promise((resolve) => {
            // Messages come in the order they are sent: once the second one
            // is here, the first one has been handled.
            window.addEventListener("message", function onDone(event) {
                if (event.data !== "done")
                    return;
                window.removeEventListener("message", onDone);
                resolve();
            });
            window.postMessage(JSON.stringify({ type: "onThemeChanged", guid: "asc.{other}", theme: theme }), "*");
            window.postMessage("done", "*");
        }), DARK);
        await expect(page.locator("html")).not.toHaveAttribute("data-oo-theme");

        await page.evaluate((theme) => {
            window.postMessage(JSON.stringify({ type: "onThemeChanged", guid: "asc.{mine}", theme: theme }), "*");
        }, DARK);
        await expect(page.locator("html")).toHaveAttribute("data-oo-theme", "theme-dark");
        expect(await cssValue(page, "--background-normal")).toBe("rgb(51, 51, 51)");
    });

    test("a theme already in Asc.plugin is applied at start", async ({ page }) => {
        await openPage(page, `<p>Text</p>`, {
            head: `<script>window.Asc = { plugin: { theme: ${JSON.stringify(DARK)} } };</script>`
        });
        await expect(page.locator("html")).toHaveAttribute("data-oo-theme-type", "dark");
    });

    test("before the theme arrives the colors follow the system", async ({ page }) => {
        await openPage(page, `<p>Text</p>`, { modules: [] });
        const light = await page.locator("body").evaluate((b) => getComputedStyle(b).backgroundColor);
        await page.emulateMedia({ colorScheme: "dark" });
        const dark = await page.locator("body").evaluate((b) => getComputedStyle(b).backgroundColor);
        expect(dark).not.toBe(light);
    });
});

test("without the modules the native controls and every panel are there", async ({ page }) => {
    await openPage(page, EVERYTHING, { modules: [] });
    await expect(page.locator("oo-select > select")).toBeVisible();
    await expect(page.locator("oo-list > select")).toBeVisible();
    await expect(page.locator("oo-tree ul").first()).toBeVisible();
    await expect(page.getByText("2024")).toBeVisible();
    await expect(page.locator(".oo-tabs__tab")).toHaveCount(2);
    await expect(page.locator(".oo-tabs__tab").first()).toBeVisible();
    await expect(page.getByText("General panel")).toBeVisible();
    await expect(page.getByText("About panel")).toBeVisible();
    await expect(page.locator(".oo-help")).toHaveAttribute("title", "Help text");
    await page.getByText("Style", { exact: true }).click();
    await expect(page.locator("#style")).toBeFocused();
});

async function expectStarted(page) {
    await expect(page.getByRole("combobox", { name: "Style" })).toHaveText("APA");
    await expect(page.getByRole("listbox", { name: "Fields" })).toBeVisible();
    await expect(page.getByRole("tree", { name: "Folders" })).toBeVisible();
    await expect(page.getByRole("treeitem", { name: "Articles" })).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("tablist", { name: "Settings" })).toBeVisible();
    await expect(page.getByText("About panel")).toBeHidden();
    await expect(page.getByRole("button", { name: "Help" })).toHaveAccessibleDescription("Help text");
}

test("oo-ui.js starts every component and puts its exports on window.OOUI", async ({ page }) => {
    await openPage(page, EVERYTHING);
    await expectStarted(page);
    expect(await page.evaluate(async () => {
        const module = await import("/oo-ui.js");
        return Object.keys(module).every((name) => window.OOUI[name] === module[name]) && Object.keys(module).length;
    })).toBeGreaterThan(10);
});

test("one component's module brings what it needs, the theme too", async ({ page }) => {
    await openPage(page, `<label for="style">Style</label>
<oo-select><select id="style"><option>APA</option><option>MLA</option></select></oo-select>`, {
        modules: ["oo-select.js"],
        head: `<script>window.Asc = { plugin: { theme: ${JSON.stringify(DARK)} } };</script>`
    });
    await page.getByRole("combobox", { name: "Style" }).click();
    await expect(page.getByRole("option", { name: "MLA" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-oo-theme-type", "dark");
    expect(await page.evaluate(() => typeof window.OOUI)).toBe("undefined");
});

test("a module that runs while the page is read starts the components once it is read", async ({ page }) => {
    // The parser waits for /slow.js inside <oo-tabs> and <oo-select>, and
    // the async module defines them in the meantime, before their children.
    await openPage(page, `<label for="style">Style</label>
<oo-select><script src="/slow.js"></script><select id="style"><option>APA</option><option>MLA</option></select></oo-select>
<oo-tabs aria-label="Settings">
    <h3 class="oo-tabs__tab">General</h3><script src="/slow.js?2"></script><div class="oo-tabs__panel">General panel</div>
    <h3 class="oo-tabs__tab">About</h3><div class="oo-tabs__panel">About panel</div>
</oo-tabs>`, { async: true, head: `<script>window.definedWhileReading = [];
customElements.whenDefined("oo-select").then(() => window.definedWhileReading.push(document.readyState));</script>` });
    expect(await page.evaluate(() => window.definedWhileReading)).toEqual(["loading"]);
    await expect(page.getByRole("combobox", { name: "Style" })).toHaveText("APA");
    await expect(page.getByRole("tab")).toHaveCount(2);
    await expect(page.getByText("About panel")).toBeHidden();
});

test("v2 loaded twice from two addresses works as once", async ({ page }) => {
    await openPage(page, EVERYTHING + `
<div class="oo-message oo-message--info" role="status"><div class="oo-message__body">Note</div><button type="button" class="oo-message__close" aria-label="Close"></button></div>`, {
        modules: ["oo-ui.js", "copy/oo-ui.js"]
    });
    await expectStarted(page);
    expect(await page.evaluate(async () => (await import("/copy/oo-ui.js")).SelectElement !== window.OOUI.SelectElement)).toBe(true);
    await page.evaluate(() => {
        window.closeEvents = 0;
        document.querySelector(".oo-message").addEventListener("close", () => window.closeEvents++);
    });
    await page.getByRole("button", { name: "Close" }).click();
    await expect(page.locator(".oo-message")).toBeHidden();
    expect(await page.evaluate(() => window.closeEvents)).toBe(1);
});
