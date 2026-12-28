// What v2 says in the console about markup that cannot work: a component
// without the child it needs, and elements and classes that v2 does not have.
import { test, expect, openPage } from "./helpers.mjs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const V2 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHOWCASE = path.resolve(V2, "../content/ui-showcase/index.html");

/** Waits for the messages in the console and takes them, so that the test does not fail on them. */
async function expectSaid(page, messages) {
    await expect.poll(() => page.ooErrors).toEqual(messages);
    page.ooErrors.length = 0;
}

test("a component without what it needs says what to put inside", async ({ page }) => {
    const cases = [
        [`<oo-select><option>APA</option></oo-select>`, "<oo-select>: put a <select> or an <oo-tree> inside"],
        [`<oo-list><ul><li>APA</li></ul></oo-list>`, "<oo-list>: put a <select> inside"],
        [`<oo-number><input class="oo-input"></oo-number>`, "<oo-number>: put an <input type=\"number\"> inside"],
        [`<oo-menu><button type="button">More</button><ul><li>Rename</li></ul></oo-menu>`, "<oo-menu>: put a <button> and right after it a <menu> inside"],
        [`<oo-menu><button type="button">More</button><span></span><menu></menu></oo-menu>`, "<oo-menu>: put a <button> and right after it a <menu> inside"],
        [`<oo-tabs><div>General</div></oo-tabs>`, "<oo-tabs>: put headings with class=\"oo-tabs__tab\", each before its class=\"oo-tabs__panel\", inside"],
        [`<oo-tooltip>Help</oo-tooltip>`, "<oo-tooltip>: put the control the tooltip is for inside"]
    ];
    for (const [html, message] of cases) {
        await openPage(page, html);
        await expectSaid(page, [message]);
    }
    // The same from the component's own module, without oo-ui.js.
    await openPage(page, cases[1][0], { modules: ["oo-list.js"] });
    await expectSaid(page, [cases[1][1]]);
});

test("children that a script adds right after the element are in time", async ({ page }) => {
    await openPage(page, `<div id="host"></div>`);
    await page.evaluate(() => {
        // As Angular does: the element goes into the page first.
        const add = (parent, tag, properties = {}) => parent.appendChild(Object.assign(document.createElement(tag), properties));
        const host = document.getElementById("host");
        const list = add(host, "oo-list");
        add(add(list, "select", { size: 3, ariaLabel: "Fields" }), "option", { textContent: "Author" });
        add(add(host, "oo-number"), "input", { type: "number", className: "oo-input" });
        const menu = add(host, "oo-menu");
        add(menu, "button", { type: "button", className: "oo-btn", textContent: "More" });
        add(add(add(menu, "menu"), "li"), "button", { type: "button", textContent: "Rename" });
        const tabs = add(host, "oo-tabs");
        add(tabs, "h3", { className: "oo-tabs__tab", textContent: "General" });
        add(tabs, "div", { className: "oo-tabs__panel", textContent: "General panel" });
        add(add(host, "oo-tooltip"), "button", { type: "button", className: "oo-btn", title: "Help text", textContent: "Tip" });
        // An empty <oo-select> may get its <select> much later.
        add(host, "oo-select");
    });
    await expect(page.getByRole("listbox", { name: "Fields" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "General" })).toBeVisible();
    await expect(page.locator(".oo-number__buttons")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Tip" })).toHaveAccessibleDescription("Help text");
    await page.getByRole("button", { name: "More" }).click();
    await expect(page.getByRole("menuitem", { name: "Rename" })).toBeVisible();
});

test("an element taken away before its children came says nothing", async ({ page }) => {
    await openPage(page, "");
    await page.evaluate(() => {
        const list = document.body.appendChild(document.createElement("oo-list"));
        list.remove();
        return new Promise((resolve) => setTimeout(resolve, 50));
    });
});

test("elements and classes that v2 does not have are named once the page has loaded", async ({ page }) => {
    await openPage(page, `
        <button type="button" class="oo-btn oo-btn--primry" id="ok">OK</button>
        <button type="button" class="oo-btn oo-btn--primry">Again</button>
        <button type="button" class="oo-btn--primary">Alone</button>
        <div class="oo-select"></div>
        <oo-dropdown></oo-dropdown>
        <my-panel class="my-oo-panel foo-btn"></my-panel>`);
    await expectSaid(page, [
        "Plugin UI v2: unknown element <oo-dropdown>, v2 has <oo-list>, <oo-menu>, <oo-number>, <oo-select>, <oo-tabs>, <oo-tooltip>, <oo-tree>",
        "Plugin UI v2: unknown class \"oo-btn--primry\" on <button id=\"ok\">",
        "Plugin UI v2: class \"oo-btn--primary\" without \"oo-btn\" on <button>",
        "Plugin UI v2: unknown class \"oo-select\" on <div>, it is an element: <oo-select>"
    ]);
});

test("oo-ui.css that is not there is named too", async ({ page }) => {
    await openPage(page, `<button type="button" class="oo-btn">OK</button>`, { head: `<script>document.querySelector("link").remove();</script>` });
    await expectSaid(page, ["Plugin UI v2: oo-ui.css is not on the page"]);
});

test("findMarkupProblems() looks through what came later", async ({ page }) => {
    await openPage(page, `<button type="button" class="oo-btn" id="ok">OK</button><div id="later"></div>`);
    expect(await page.evaluate(() => window.OOUI.findMarkupProblems())).toEqual([]);
    expect(await page.evaluate(() => {
        document.getElementById("ok").classList.add("oo-wide");
        const later = document.getElementById("later");
        later.innerHTML = `<p class="oo-hint">Note</p>`;
        return [window.OOUI.findMarkupProblems(later), window.OOUI.findMarkupProblems().length];
    })).toEqual([["unknown class \"oo-hint\" on <p>"], 2]);
});

test("the module knows every class of the styles, the modules, the README and the showcase, and no other", async () => {
    const source = await readFile(path.join(V2, "oo-markup-problems.js"), "utf8");
    const known = new Set(source.match(/new Set\(`([^`]+)`/)[1].trim().split(/\s+/));
    const css = (await readFile(path.join(V2, "oo-ui.css"), "utf8")).replace(/\/\*[\s\S]*?\*\//g, "");
    const inCss = new Set(Array.from(css.matchAll(/\.(oo-[a-z0-9_-]+)/g), (m) => m[1]));
    const pages = await readFile(path.join(V2, "README.md"), "utf8") + await readFile(SHOWCASE, "utf8");
    const inPages = Array.from(pages.matchAll(/class="([^"]*)"/g), (m) => m[1].split(/\s+/)).flat().filter((name) => name.startsWith("oo-"));
    const files = (await readdir(V2)).filter((name) => name.endsWith(".js") && name !== "oo-markup-problems.js");
    const modules = (await Promise.all(files.map((name) => readFile(path.join(V2, name), "utf8")))).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
    // The parts and modifiers of components; the other oo- strings of the modules are elements, events and ids.
    const inModules = Array.from(modules.matchAll(/\boo-[a-z-]+__[a-z]+(?:-[a-z]+)*(?:--[a-z-]+)?|\boo-[a-z]+--[a-z-]+/g), (m) => m[0]);

    expect(new Set([...inCss, ...inPages, ...inModules].filter((name) => !known.has(name))), "not known").toEqual(new Set());
    expect(Array.from(known).filter((name) => !inCss.has(name) && !inModules.includes(name)), "known for nothing").toEqual([]);
});
