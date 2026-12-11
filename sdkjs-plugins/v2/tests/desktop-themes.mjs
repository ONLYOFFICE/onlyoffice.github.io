// Screenshots of content/ui-showcase in every interface theme of the
// Desktop Editors, for a person to look through.
//
// Playwright cannot connect to Desktop's CEF, so this talks the Chrome
// DevTools Protocol itself over the endpoint Desktop opens in debug mode
// (see .agents/skills/doceditor-plugins/references/testing.md). Needs
// Node 22 or later (fetch and WebSocket built in), nothing to install.
//
//   1. Link the showcase and v2 into Desktop (content/ui-showcase/README.md).
//   2. Start Desktop with --ascdesktop-support-debug-info --new:word
//   3. node desktop-themes.mjs [--themes theme-dark,theme-night] [--out dir]
//
// For each theme it takes the whole page in parts, then the page again with
// hover, focus and pressed forced on the elements marked data-state, an
// open <oo-select> with search, an open tree in <oo-select> and a tooltip.
// It fails when a theme does not reach the page or the page logs an error.
// The user's theme is put back at the end.
//
// The theme is switched with web-apps' Common.UI.Themes.setTheme(), the
// call behind View > Interface theme. That is the editor's internals: if
// it is gone in a later version, switch the theme in the menu by hand.

import { readFileSync, readdirSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENDPOINT = "http://127.0.0.1:8080";
const SHOWCASE = path.resolve(HERE, "../../content/ui-showcase");
const GUID = JSON.parse(readFileSync(path.join(SHOWCASE, "config.json"), "utf8")).guid.replace(/^asc\.\{|\}$/g, "");

const args = process.argv.slice(2);
function option(name) {
    const i = args.indexOf(name);
    return i === -1 ? null : args[i + 1];
}
const OUT = path.resolve(option("--out") || path.join(HERE, "desktop-shots"));
const ONLY = option("--themes") ? option("--themes").split(",") : null;

/** Stops with a message for the person running the script, without a stack. */
function fail(message) {
    console.error(message);
    process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---- CDP ------------------------------------------------------------

async function findDocument() {
    let version;
    try {
        version = await (await fetch(ENDPOINT + "/json/version")).json();
    } catch (e) {
        return null;
    }
    if (!/AscDesktopEditor/.test(version["User-Agent"] || ""))
        fail(ENDPOINT + " is not the Desktop Editors: " + version["User-Agent"]);
    const pages = await (await fetch(ENDPOINT + "/json/list")).json();
    const docs = pages.filter((p) => p.type === "page" && /[?&]doctype=/.test(p.url));
    return docs.find((p) => p.url.includes("doctype=word")) || docs[0] || null;
}

async function connect(target) {
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    let lastId = 0;
    const pending = new Map();
    const contexts = new Map();
    const listeners = [];
    ws.onmessage = (message) => {
        const msg = JSON.parse(message.data);
        if (msg.id && pending.has(msg.id)) {
            const { resolve, reject } = pending.get(msg.id);
            pending.delete(msg.id);
            if (msg.error)
                reject(new Error(msg.error.message));
            else
                resolve(msg.result);
            return;
        }
        if (msg.method === "Runtime.executionContextCreated")
            contexts.set(msg.params.context.id, msg.params.context);
        else if (msg.method === "Runtime.executionContextDestroyed")
            contexts.delete(msg.params.executionContextId);
        else if (msg.method === "Runtime.executionContextsCleared")
            contexts.clear();
        listeners.forEach((listener) => listener(msg));
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
        const id = ++lastId;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
    });
    await send("Page.enable");
    await send("Runtime.enable");
    await send("DOM.enable");
    await send("CSS.enable");

    async function frames() {
        const out = [];
        (function walk(node) {
            out.push(node.frame);
            (node.childFrames || []).forEach(walk);
        })((await send("Page.getFrameTree")).frameTree);
        return out;
    }

    return {
        send,
        frames,
        onEvent: (listener) => listeners.push(listener),
        /** The main world of the first frame that matches. */
        async context(match) {
            const frame = (await frames()).find(match);
            if (!frame)
                return null;
            for (const c of contexts.values()) {
                if (c.auxData && c.auxData.frameId === frame.id && c.auxData.isDefault)
                    return { id: c.id, frameId: frame.id };
            }
            return null;
        },
        async evaluate(context, expression) {
            const r = await send("Runtime.evaluate", { expression, contextId: context.id, returnByValue: true, awaitPromise: true });
            if (r.exceptionDetails)
                throw new Error(r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text);
            return r.result.value;
        },
        close: () => ws.close()
    };
}

// ---- The run --------------------------------------------------------

const target = await findDocument();
if (!target) {
    console.error([
        "Nothing answers on " + ENDPOINT + ", or no document is open.",
        "Start the Desktop Editors in debug mode with a new document:",
        "  \"%ProgramFiles%\\ONLYOFFICE\\DesktopEditors\\DesktopEditors.exe\" --ascdesktop-support-debug-info --new:word",
        "and link the showcase and v2 as content/ui-showcase/README.md says."
    ].join("\n"));
    process.exit(2);
}

const cdp = await connect(target);
const isShowcase = (f) => f.url.includes(GUID);
const top = await cdp.context((f) => !f.parentId);
const editor = await cdp.context((f) => f.name === "frameEditor");
if (!editor)
    fail("No frameEditor in " + target.url);

const mouse = (type, [x, y]) => cdp.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: 1 });
async function click(point) {
    await mouse("mouseMoved", point);
    await mouse("mousePressed", point);
    await mouse("mouseReleased", point);
}
async function key(name, code) {
    for (const type of ["keyDown", "keyUp"])
        await cdp.send("Input.dispatchKeyEvent", { type, key: name, code: name, windowsVirtualKeyCode: code });
}

/** Offset of frameEditor in the document's page. */
const editorOffset = () => cdp.evaluate(top, `(() => { const r = document.querySelector("iframe[name=frameEditor]").getBoundingClientRect(); return [r.left, r.top]; })()`);

/** Center of an element of frameEditor, in the page's CSS pixels. */
async function editorPoint(selector) {
    const [x, y] = await editorOffset();
    const r = await cdp.evaluate(editor, `(() => { const e = ${selector}; if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    return r && [x + r[0], y + r[1]];
}

async function openShowcase() {
    const tab = await editorPoint(`document.querySelector('a[data-tab="plugins"]')`);
    if (!tab)
        fail("No Plugins tab in the editor");
    await click(tab);
    await sleep(500);
    const button = await editorPoint(`document.querySelector('button[data-plugin-guid="asc.{${GUID}}"]')`);
    if (!button)
        fail("The UI showcase is not on the Plugins tab: link it as content/ui-showcase/README.md says, then open a new document");
    await click(button);
    for (let i = 0; i < 50; i++) {
        await sleep(200);
        const page = await cdp.context(isShowcase);
        if (page && await cdp.evaluate(page, "document.readyState === 'complete'"))
            return page;
    }
    fail("The showcase window did not open");
}

const page = (await cdp.context(isShowcase)) || (await openShowcase());

const errors = [];
cdp.onEvent((msg) => {
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.executionContextId === page.id && msg.params.type === "error")
        errors.push(msg.params.args.map((a) => a.value !== undefined ? a.value : a.description).join(" "));
    if (msg.method === "Runtime.exceptionThrown" && msg.params.exceptionDetails.executionContextId === page.id) {
        const d = msg.params.exceptionDetails;
        errors.push(d.exception ? d.exception.description : d.text);
    }
});

/** The showcase's iframe in the page's CSS pixels. */
async function pageRect() {
    const [x, y] = await editorOffset();
    const r = await cdp.evaluate(editor, `(() => { const f = [...document.querySelectorAll("iframe")].find((i) => i.src.includes(${JSON.stringify(GUID)})); const r = f.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
    return { x: x + r[0], y: y + r[1], width: r[2], height: r[3] };
}

async function pagePoint(selector) {
    const rect = await pageRect();
    const r = await cdp.evaluate(page, `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    return [rect.x + r[0], rect.y + r[1]];
}

async function shoot(file) {
    const clip = await pageRect();
    const shot = await cdp.send("Page.captureScreenshot", { format: "png", clip: { ...clip, scale: 1 } });
    writeFileSync(path.join(OUT, file), Buffer.from(shot.data, "base64"));
}

/** The showcase scrolls its <body>, not the window: the editor's plugin iframe has scrolling="no". */
const SCROLLER = "document.body";

async function scrollTo(selector) {
    await cdp.evaluate(page, `(() => { const e = document.querySelector(${JSON.stringify(selector)}); ${SCROLLER}.scrollTop += e.getBoundingClientRect().top - 10; })()`);
    await sleep(150);
}

const FORCED = { hover: ["hover"], focus: ["focus"], "focus-visible": ["focus", "focus-visible"], active: ["active", "hover"] };

async function forceStates(on) {
    const doc = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
    let root = null;
    (function walk(node) {
        if (root)
            return;
        if (node.nodeName === "#document" && node.documentURL && node.documentURL.includes(GUID))
            root = node;
        (node.children || []).forEach(walk);
        if (node.contentDocument)
            walk(node.contentDocument);
    })(doc.root);
    if (!root)
        throw new Error("The showcase's document is not in the DOM tree");
    let count = 0;
    for (const [state, classes] of Object.entries(FORCED)) {
        const { nodeIds } = await cdp.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: `[data-state="${state}"]` });
        for (const nodeId of nodeIds) {
            await cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: on ? classes : [] });
            count++;
        }
    }
    return count;
}

async function applyTheme(theme) {
    await cdp.evaluate(editor, `Common.UI.Themes.setTheme(${JSON.stringify(theme)})`);
    for (let i = 0; i < 40; i++) {
        await sleep(200);
        if (await cdp.evaluate(page, "document.documentElement.getAttribute('data-oo-theme')") === theme) {
            await sleep(400);
            return true;
        }
    }
    return false;
}

const original = await cdp.evaluate(editor, "Common.UI.Themes.currentThemeId()");
const available = await cdp.evaluate(editor, "Object.keys(Common.UI.Themes.map()).filter((id) => id !== 'theme-system')");
const themes = ONLY || available;
const unknown = themes.filter((t) => !available.includes(t));
if (unknown.length)
    fail("Not a theme of this editor: " + unknown.join(", ") + ". Its themes: " + available.join(", "));

// Only the screenshots of an earlier run go: --out may name a folder with other files.
mkdirSync(OUT, { recursive: true });
for (const file of readdirSync(OUT)) {
    if (/^theme-[\w-]+\.png$/.test(file))
        rmSync(path.join(OUT, file));
}

let restored = false;
async function restore() {
    if (restored)
        return;
    restored = true;
    await forceStates(false).catch(() => {});
    await cdp.evaluate(page, `${SCROLLER}.scrollTop = 0`).catch(() => {});
    await cdp.evaluate(editor, `Common.UI.Themes.setTheme(${JSON.stringify(original)})`).catch(() => {});
}
process.on("SIGINT", () => restore().finally(() => process.exit(130)));

const failures = [];
try {
    for (const theme of themes) {
        if (!(await applyTheme(theme))) {
            failures.push(theme + ": the page did not receive the theme");
            continue;
        }
        const info = await cdp.evaluate(page, `({ type: document.documentElement.getAttribute("data-oo-theme-type"), font: getComputedStyle(document.body).fontSize + " " + getComputedStyle(document.body).fontFamily.split(",")[0], height: ${SCROLLER}.scrollHeight, view: ${SCROLLER}.clientHeight })`);
        console.log(`${theme} (${info.type}, ${info.font})`);

        // The page as it is, in parts.
        let part = 0;
        for (let y = 0; ; y += info.view - 40) {
            await cdp.evaluate(page, `${SCROLLER}.scrollTop = ${y}`);
            await sleep(150);
            await shoot(`${theme}-page-${part++}.png`);
            if (y + info.view >= info.height)
                break;
        }

        // Hover, focus and pressed, forced.
        await forceStates(true);
        await cdp.evaluate(page, `${SCROLLER}.scrollTop = 0`);
        await sleep(150);
        await shoot(`${theme}-states-button.png`);
        await scrollTo("#h-check");
        await shoot(`${theme}-states-check.png`);

        // Open lists and a tooltip, with real input.
        await scrollTo("#h-select");
        await click(await pagePoint("oo-select:has(#s-lang) [role=combobox]"));
        await sleep(300);
        await key("ArrowDown", 40);
        await sleep(200);
        await shoot(`${theme}-open-select.png`);
        await key("Escape", 27);

        await scrollTo("#h-tree");
        await click(await pagePoint("oo-select:has(#t-select) [role=combobox]"));
        await sleep(300);
        await shoot(`${theme}-open-tree.png`);
        await key("Escape", 27);

        await scrollTo("#h-search");
        await mouse("mouseMoved", await pagePoint("section[aria-labelledby=h-tooltip] oo-tooltip .oo-btn"));
        await sleep(900);
        await shoot(`${theme}-tooltip.png`);
        await mouse("mouseMoved", [5, 5]);

        await forceStates(false);
    }
} finally {
    await restore();
    cdp.close();
}

if (errors.length)
    failures.push("errors in the showcase's console:\n  " + errors.join("\n  "));
console.log(`Screenshots: ${OUT}`);
console.log(`Theme put back: ${original}`);
if (failures.length) {
    console.error(failures.join("\n"));
    process.exit(1);
}
