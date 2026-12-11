// A test page with the v2 files, served from disk under http://oo.test/.
import { test as base, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const V2 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ORIGIN = "http://oo.test";

/** How long /slow.js keeps the parser waiting, ms. */
const SLOW_SCRIPT_MS = 400;

const TYPES = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };

export const test = base.extend({
    page: async ({ page }, use) => {
        const errors = [];
        page.on("pageerror", (err) => errors.push(err.message));
        page.on("console", (message) => {
            if (message.type() === "error")
                errors.push(message.text());
        });
        await page.route(ORIGIN + "/**", async (route) => {
            const url = new URL(route.request().url());
            if (url.pathname === "/index.html") {
                await route.fulfill({ contentType: "text/html", body: page.ooHtml || "" });
                return;
            }
            if (url.pathname === "/slow.js") {
                await new Promise((resolve) => setTimeout(resolve, SLOW_SCRIPT_MS));
                await route.fulfill({ contentType: "text/javascript", body: "" });
                return;
            }
            // /copy/... is v2 again at another address, as a page might get it twice.
            const file = path.join(V2, decodeURIComponent(url.pathname.replace(/^\/copy\//, "/")));
            if (!file.startsWith(V2)) {
                await route.fulfill({ status: 404 });
                return;
            }
            try {
                await route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: await readFile(file) });
            } catch (err) {
                await route.fulfill({ status: 404 });
            }
        });
        page.ooErrors = errors;
        await use(page);
        expect(errors, "errors in the page").toEqual([]);
    }
});

/**
 * Opens a page with the body given.
 * @param {import("@playwright/test").Page} page
 * @param {string} body
 * @param {{modules?: Array<string>, async?: boolean, dir?: string, head?: string}} [options]
 *   modules: v2 modules to load, from <head> (["oo-ui.js"] by default, [] for none);
 *   async: load them with the async attribute, to run while the page is read.
 */
export async function openPage(page, body, options = {}) {
    const modules = (options.modules || ["oo-ui.js"])
        .map((name) => `<script type="module"${options.async ? " async" : ""} src="/${name}"></script>`)
        .join("\n");
    page.ooHtml = `<!DOCTYPE html>
<html lang="en"${options.dir ? ` dir="${options.dir}"` : ""}>
<head>
<meta charset="utf-8">
<link rel="stylesheet" href="/oo-ui.css">
${options.head || ""}
${modules}
</head>
<body class="oo-ui">
${body}
</body>
</html>`;
    await page.goto(ORIGIN + "/index.html");
}

/** The element the focus is on: tag, id, class and role, for messages. */
export function focused(page) {
    return page.evaluate(() => {
        const e = document.activeElement;
        return e ? (e.id || e.className || e.tagName.toLowerCase()) : null;
    });
}

/**
 * The colors on the screen, "#rrggbb", at points of the element given in CSS
 * pixels from its top left corner. For what CSS draws without an element of
 * its own, such as the line of a slider.
 * @param {import("@playwright/test").Locator} locator
 * @param {Array<[number, number]>} points
 */
export async function colorsAt(locator, points) {
    const png = await locator.screenshot({ animations: "disabled" });
    const box = await locator.boundingBox();
    return locator.page().evaluate(async ({ data, points, width }) => {
        const image = new Image();
        image.src = "data:image/png;base64," + data;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        context.drawImage(image, 0, 0);
        const scale = image.naturalWidth / width;
        return points.map(([x, y]) => {
            const [r, g, b] = context.getImageData(Math.floor(x * scale), Math.floor(y * scale), 1, 1).data;
            return "#" + [r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("");
        });
    }, { data: png.toString("base64"), points, width: box.width });
}

/** A CSS color, such as "var(--border-divider)" or "Highlight", as "#rrggbb" in the page. */
export function cssColor(page, value) {
    return page.evaluate((value) => {
        const probe = document.createElement("span");
        probe.style.color = value;
        document.body.append(probe);
        const [r, g, b] = getComputedStyle(probe).color.match(/\d+(\.\d+)?/g).map(Number);
        probe.remove();
        return "#" + [r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("");
    }, value);
}

/** The text of the element aria-activedescendant on the given element points to. */
export function activeDescendantText(locator) {
    return locator.evaluate((element) => {
        const id = element.getAttribute("aria-activedescendant");
        const target = id && document.getElementById(id);
        return target ? target.textContent : null;
    });
}

export { expect };
