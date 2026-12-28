// The showcase (content/ui-showcase) opened by its address, as on
// onlyoffice.github.io: the editor's themes to choose from, the code of each
// section from the README, the fonts the editor comes with. In a frame, as
// in the editor, none of that. The files are served from disk.
import { test, expect } from "./helpers.mjs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SDKJS_PLUGINS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
// https: the clipboard is only there in a secure context.
const SITE = "https://site.test";
const SHOWCASE = SITE + "/sdkjs-plugins/content/ui-showcase/index.html";
const PLUGINS_JS = "https://onlyoffice.github.io/sdkjs-plugins/v1/**";
const README_ON_GITHUB = "https://github.com/ONLYOFFICE/onlyoffice.github.io/blob/master/sdkjs-plugins/v2/README.md";

const TYPES = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json", ".md": "text/markdown", ".svg": "image/svg+xml", ".png": "image/png" };

const THEME_NAMES = ["Modern Light", "Modern Dark", "Light", "Classic Light", "Dark", "Contrast Dark", "Gray"];

/** Serves this repository's sdkjs-plugins under SITE, and v1 from it instead of the network. */
async function serve(page) {
    async function fulfill(route, file) {
        if (!file.startsWith(SDKJS_PLUGINS + path.sep)) {
            await route.fulfill({ status: 404 });
            return;
        }
        try {
            await route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: await readFile(file) });
        } catch (err) {
            await route.fulfill({ status: 404 });
        }
    }
    await page.route(PLUGINS_JS, (route) => {
        const url = new URL(route.request().url());
        return fulfill(route, path.join(SDKJS_PLUGINS, decodeURIComponent(url.pathname.replace(/^\/sdkjs-plugins\//, ""))));
    });
    await page.route(SITE + "/**", (route) => {
        const url = new URL(route.request().url());
        if (url.pathname === "/frame.html")
            return route.fulfill({ contentType: "text/html", body: `<!DOCTYPE html><iframe src="${SHOWCASE}" style="width: 700px; height: 560px"></iframe>` });
        return fulfill(route, path.join(SDKJS_PLUGINS, decodeURIComponent(url.pathname.replace(/^\/sdkjs-plugins\//, ""))));
    });
}

/** The code blocks under a heading of the README: up to the next heading. */
async function readmeBlocks(title) {
    const lines = (await readFile(path.join(SDKJS_PLUGINS, "v2", "README.md"), "utf8")).split(/\r?\n/);
    const start = lines.findIndex((line) => new RegExp("^#+ " + title + "$").test(line));
    expect(start, "the README's heading " + title).toBeGreaterThan(-1);
    const blocks = [];
    let block = null;
    for (const line of lines.slice(start + 1)) {
        if (block) {
            if (line === "```") {
                blocks.push(block.join("\n"));
                block = null;
            } else {
                block.push(line);
            }
        } else if (line.startsWith("```")) {
            block = [];
        } else if (/^#/.test(line)) {
            break;
        }
    }
    return blocks;
}

/** The custom properties of the editor's colors that oo-ui.css uses. */
async function colorsOfV2() {
    const css = await readFile(path.join(SDKJS_PLUGINS, "v2", "oo-ui.css"), "utf8");
    return [...new Set([...css.matchAll(/var\(--([a-z0-9-]+)/g)].map((m) => m[1]).filter((name) => !name.startsWith("oo-")))];
}

/** The text of the code blocks in a section's code, as it is. */
function codeOf(details) {
    return details.locator("code").evaluateAll((list) => list.map((code) => code.textContent));
}

// v1's plugins.js sets window.onunload, which Chrome refuses on more and
// more pages and says so in the console. That is v1's, not the showcase's.
test.afterEach(({ page }) => {
    const errors = page.ooErrors.filter((text) => text !== "Permissions policy violation: unload is not allowed in this document.");
    page.ooErrors.splice(0, page.ooErrors.length, ...errors);
});

async function openShowcase(page, query = "") {
    await serve(page);
    await page.goto(SHOWCASE + query);
    await expect(page.locator("details.sc-code").first()).toBeAttached();
}

test.describe("showcase without the editor", () => {
    test("the editor's themes to choose from; a choice goes to the address", async ({ page }) => {
        await openShowcase(page);
        const html = page.locator("html");
        const box = page.locator("#sc-theme-box");
        await expect(box).toBeVisible();
        await expect(page.locator("#theme-callback")).toBeHidden();
        await expect(page.locator("#sc-intro")).toBeVisible();
        await expect(box.locator("select option")).toHaveText(THEME_NAMES);

        // A light system gets the editor's default theme.
        await expect(html).toHaveAttribute("data-oo-theme", "theme-white");
        await expect(html).toHaveAttribute("data-oo-theme-type", "light");
        await expect(page.locator("#theme-name")).toHaveText("theme-white");

        await box.locator(".oo-select__combobox").click();
        await page.getByRole("option", { name: "Modern Dark" }).click();
        await expect(html).toHaveAttribute("data-oo-theme", "theme-night");
        await expect(html).toHaveAttribute("data-oo-theme-type", "dark");
        expect(new URL(page.url()).searchParams.get("theme")).toBe("theme-night");
        // The switcher is not one of the selects the page logs.
        await expect(page.locator("#select-log")).toHaveText("Change a select to see its change event here.");

        // Every color the editor sends is on <html>, as the editor's theme puts it there.
        const missing = await page.evaluate(async () => {
            const { THEMES } = await import("./scripts/themes.js");
            const night = THEMES.find((theme) => theme.id === "theme-night");
            const style = getComputedStyle(document.documentElement);
            return Object.keys(night.colors).filter((name) => style.getPropertyValue("--" + name).trim() !== night.colors[name]);
        });
        expect(missing).toEqual([]);
        // The Modern themes' sizes come with the theme.
        await expect(page.getByRole("button", { name: "Actions" })).toHaveCSS("width", "24px");
    });

    test("?theme= opens the page in that theme; a dark system gets Modern Dark", async ({ page }) => {
        await openShowcase(page, "?theme=theme-contrast-dark");
        await expect(page.locator("html")).toHaveAttribute("data-oo-theme", "theme-contrast-dark");
        await expect(page.locator("#sc-theme")).toHaveValue("theme-contrast-dark");

        await page.emulateMedia({ colorScheme: "dark" });
        await page.goto(SHOWCASE + "?theme=theme-unknown");
        await expect(page.locator("html")).toHaveAttribute("data-oo-theme", "theme-night");
        await expect(page.locator("#sc-theme")).toHaveValue("theme-night");
    });

    test("each theme has every color the components use", async ({ page }) => {
        await openShowcase(page);
        const used = await colorsOfV2();
        expect(used.length).toBeGreaterThan(10);
        const problems = await page.evaluate(async (used) => {
            const { THEMES } = await import("./scripts/themes.js");
            const out = [];
            const keys = Object.keys(THEMES[0].colors).join();
            for (const theme of THEMES) {
                for (const name of used) {
                    if (!(name in theme.colors))
                        out.push(theme.id + " has no " + name);
                }
                for (const [name, value] of Object.entries(theme.colors)) {
                    if (!CSS.supports("color", value))
                        out.push(theme.id + ": " + name + " is not a color: " + value);
                }
                if (Object.keys(theme.colors).join() !== keys)
                    out.push(theme.id + " has other colors than " + THEMES[0].id);
            }
            return out;
        }, used);
        expect(problems).toEqual([]);
    });

    test("each section has its code from the README", async ({ page }) => {
        await openShowcase(page);
        const sections = page.locator("section[data-readme]");
        await expect(page.locator("details.sc-code")).toHaveCount(await sections.count());
        // A section without code is one the README has no heading for.
        const without = await page.locator(".sc-main > section:not([data-readme])").evaluateAll((list) => list.map((section) => section.getAttribute("aria-labelledby")));
        expect(without).toEqual(["h-form"]);

        const button = page.locator("section[aria-labelledby=h-button] details.sc-code");
        await expect(button.locator("code").first()).toBeHidden();
        await button.locator("summary").click();
        await expect(button.locator("code").first()).toBeVisible();
        expect(await codeOf(button)).toEqual(await readmeBlocks("Button"));
        await expect(button.getByRole("link", { name: "Button" })).toHaveAttribute("href", README_ON_GITHUB + "#button");

        // Three headings, each with its link and blocks.
        const check = page.locator("section[aria-labelledby=h-check] details.sc-code");
        await check.locator("summary").click();
        await expect(check.getByRole("link")).toHaveText(["Checkbox, radio", "Toggle", "Segmented buttons"]);
        expect(await codeOf(check)).toEqual([...await readmeBlocks("Checkbox, radio"), ...await readmeBlocks("Toggle"), ...await readmeBlocks("Segmented buttons")]);
        // Closed, with a heading of a lower level.
        await expect(page.locator("section[aria-labelledby=h-list] .sc-code__source a")).toHaveText(["List", "Page by page"]);
        await expect(page.locator("section[aria-labelledby=h-list] .sc-code__source a").last()).toHaveAttribute("href", README_ON_GITHUB + "#page-by-page");
    });

    test("Copy puts the code on the clipboard", async ({ page, context }) => {
        await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: SITE });
        await openShowcase(page);
        const details = page.locator("section[aria-labelledby=h-button] details.sc-code");
        await details.locator("summary").click();
        const copy = details.locator(".sc-code__copy").first();
        await expect(copy).toHaveText("Copy");
        await copy.click();
        await expect(copy).toHaveText("Copied");
        // Windows gives the clipboard's text back with its own line ends.
        const copied = await page.evaluate(() => navigator.clipboard.readText());
        expect(copied.replace(/\r\n/g, "\n")).toBe((await readmeBlocks("Button"))[0]);
        await expect(copy).toHaveText("Copy", { timeout: 3000 });
    });

    test("without the clipboard the code is selected for Ctrl+C", async ({ page }) => {
        // As on an http address: no navigator.clipboard at all.
        await page.addInitScript(() => {
            Object.defineProperty(Navigator.prototype, "clipboard", { get: () => undefined });
        });
        await openShowcase(page);
        const details = page.locator("section[aria-labelledby=h-button] details.sc-code");
        await details.locator("summary").click();
        const copy = details.locator(".sc-code__copy").first();
        await copy.click();
        await expect(copy).toHaveText("Press Ctrl+C");
        expect(await page.evaluate(() => String(window.getSelection()))).toBe((await readmeBlocks("Button"))[0]);
    });

    test("the font field gets the fonts the editor comes with", async ({ page }) => {
        await openShowcase(page);
        const fonts = page.locator("#s-font option");
        await expect(fonts).toHaveCount(119);
        await expect(fonts.filter({ hasText: /^Open Sans$/ })).toHaveCount(1);
        await expect(page.locator("label[for=s-font]")).toHaveText(/in the editor, all of its fonts/);
    });
});

test("in a frame, as in the editor, the showcase follows the editor only", async ({ page }) => {
    const asked = [];
    page.on("request", (request) => asked.push(new URL(request.url()).pathname));
    await serve(page);
    await page.goto(SITE + "/frame.html");
    const frame = page.frameLocator("iframe");
    // The modules have run once the select has its field.
    await expect(frame.locator("#s-lang").locator("xpath=..").locator(".oo-select__combobox")).toBeAttached();
    await expect(frame.locator("#theme-callback")).toBeVisible();
    await expect(frame.locator("#sc-theme-box")).toBeHidden();
    await expect(frame.locator("#sc-intro")).toBeHidden();
    await expect(frame.locator("details.sc-code")).toHaveCount(0);
    await expect(frame.locator("#s-font option")).toHaveCount(0);
    expect(asked.filter((name) => /README|themes\.js|standalone\.js|snippets\.js/.test(name))).toEqual([]);
    // The symbols of the icons take no room on the page.
    const sprite = await frame.locator("svg.sc-sprite").boundingBox();
    expect([sprite.width, sprite.height]).toEqual([0, 0]);
});
