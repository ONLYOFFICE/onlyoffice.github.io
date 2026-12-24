#!/usr/bin/env node
/**
 * Self-test for validate-plugin.mjs: writes a known-good plugin folder and one broken variant per
 * rule into a temporary directory, runs the validator over each, and asserts the exit code and the
 * finding codes that matter. Also checks the icon-template expansion. No network. Exit code 1 when
 * any expectation fails.
 */

import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { expandIconTemplate } from "./validate-plugin.mjs";

const VALIDATOR = path.join(path.dirname(fileURLToPath(import.meta.url)), "validate-plugin.mjs");
const RUNTIME = "https://onlyoffice.github.io/sdkjs-plugins/v1/plugins.js";

const SCALE_FILES = { "100%": "icon.png", "125%": "icon@1.25x.png", "150%": "icon@1.5x.png", "175%": "icon@1.75x.png", "200%": "icon@2x.png" };

const ICONS2 = ["light", "dark"].map((style) => ({
  style,
  ...Object.fromEntries(Object.entries(SCALE_FILES).map(([scale, file]) => [scale, { normal: `resources/${style}/${file}` }])),
}));

/** Every icon file the good config names, as empty files - the validator checks existence only. */
const ICON_FILES = Object.fromEntries(
  ["resources/light", "resources/dark", "resources/store/icons"].flatMap((folder) => Object.values(SCALE_FILES).map((file) => [`${folder}/${file}`, ""])),
);

function goodConfig() {
  return {
    name: "Signature block",
    guid: "asc.{2F1C3B8E-6D0A-4C59-9E2B-7A1D5F3C8B40}",
    version: "1.0.0",
    minVersion: "8.1.0",
    offered: "Example Ltd",
    variations: [
      {
        description: "Adds our signature block from the context menu.",
        url: "index.html",
        icons: ["resources/light/icon.png", "resources/light/icon@2x.png"],
        icons2: structuredClone(ICONS2), // a fresh copy: cases edit it
        EditorsSupport: ["word"],
        type: "background",
        isVisual: false,
        isModal: false,
        isInsideMode: false,
        initDataType: "none",
        events: ["onContextMenuShow", "onContextMenuClick"],
        store: {
          background: { light: "#F5F5F5", dark: "#444444" },
          icons: { light: "resources/store/icons", dark: "resources/store/icons" },
          screenshots: ["resources/store/screenshots/screen_1.png"],
        },
      },
    ],
  };
}

const GOOD_HTML = `<!DOCTYPE html><html><head><script src="${RUNTIME}"></script><script src="scripts/code.js"></script></head><body></body></html>`;

const GOOD_CODE = `
window.Asc.plugin.attachEvent("onContextMenuShow", function (options) {
  const items = options.type === "Selection" ? [{ id: "sign", text: "Insert signature" }] : [];
  window.Asc.plugin.executeMethod("AddContextMenuItem", [{ guid: window.Asc.plugin.info.guid, items: items }]);
});
window.Asc.plugin.attachContextMenuClickEvent("sign", function () {});
`;

/** Writes a plugin folder; `change` edits its name, the config, the page or the code before writing. */
function plugin(change = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), change.folder ?? "docs-plugin-"));
  const config = goodConfig();
  change.config?.(config);
  const files = {
    "config.json": JSON.stringify(config, null, 2),
    "index.html": change.html ?? GOOD_HTML,
    "scripts/code.js": change.code ?? GOOD_CODE,
    "translations/langs.json": '["de-DE"]',
    "README.md": "# Signature block\n",
    "CHANGELOG.md": "# Change Log\n",
    ...ICON_FILES,
    "resources/store/screenshots/screen_1.png": "",
    ...(change.files ?? {}),
  };
  for (const [rel, text] of Object.entries(files)) {
    if (text === null) continue;
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    writeFileSync(path.join(dir, rel), text);
  }
  return dir;
}

function run(dir) {
  const r = spawnSync(process.execPath, [VALIDATOR, dir, "--json"], { encoding: "utf8" });
  let findings = [];
  try {
    findings = JSON.parse(r.stdout);
  } catch {
    findings = [{ level: "error", code: "unparsable-output", where: "", message: `${r.stdout}${r.stderr}` }];
  }
  return { code: r.status, findings };
}

const CASES = [
  // --- should pass --------------------------------------------------------------------------
  { name: "a complete background plugin has no findings", change: {}, exit: 0, codes: [] },
  {
    name: "attachEditorEvent registers onContextMenuShow without \"events\"",
    change: {
      config: (c) => { c.variations[0].events = ["onContextMenuClick"]; },
      code: `window.Asc.plugin.init = function () {${GOOD_CODE.replace('attachEvent("onContextMenuShow"', 'attachEditorEvent("onContextMenuShow"')}};`,
    },
    exit: 0,
    codes: [],
  },
  {
    name: "an icon template expands to files that exist",
    change: { config: (c) => { c.variations[0].icons = "resources/%theme-type%(light|dark)/icon%scale%(100|200).%extension%(png)"; } },
    exit: 0,
    codes: [],
  },
  // --- config.json ----------------------------------------------------------------------------
  { name: "invalid JSON", change: { files: { "config.json": "{ \"name\": " } }, exit: 1, codes: ["bad-json"] },
  { name: "no type and no isVisual runs invisible", change: { config: (c) => { delete c.variations[0].type; delete c.variations[0].isVisual; } }, exit: 1, codes: ["invisible"] },
  { name: "unknown editor", change: { config: (c) => { c.variations[0].EditorsSupport = ["docx"]; } }, exit: 1, codes: ["unknown-editor"] },
  { name: "background below 8.1.0 warns", change: { config: (c) => { c.minVersion = "7.4.0"; } }, exit: 0, codes: ["type-needs-8.1"] },
  {
    name: "a panel with \"type\" only warns on old editors",
    change: { config: (c) => { const v = c.variations[0]; c.minVersion = "7.0.0"; v.type = "panel"; delete v.isVisual; delete v.isModal; delete v.isInsideMode; } },
    exit: 0,
    codes: ["type-without-flags"],
  },
  {
    name: "a panel with \"type\" only is fine from 7.5.0",
    change: { config: (c) => { const v = c.variations[0]; c.minVersion = "7.5.0"; v.type = "panel"; delete v.isVisual; delete v.isModal; delete v.isInsideMode; } },
    exit: 0,
    codes: [],
  },
  {
    name: "a right panel with \"type\" only warns below 8.1.0",
    change: { config: (c) => { const v = c.variations[0]; c.minVersion = "7.5.0"; v.type = "panelRight"; delete v.isVisual; delete v.isModal; delete v.isInsideMode; } },
    exit: 0,
    codes: ["type-needs-8.1", "type-without-flags"],
  },
  {
    name: "a background variation after a panel is never started",
    change: { config: (c) => { const bg = structuredClone(c.variations[0]); delete bg.store; const panel = c.variations[0]; Object.assign(panel, { type: "panel", isVisual: true, isInsideMode: true, isModal: false }); c.variations.push(bg); } },
    exit: 0,
    codes: ["background-not-first"],
  },
  {
    name: "an \"ole\" variation after variation 0, with pdf, warns twice",
    change: { config: (c) => { const ole = structuredClone(c.variations[0]); delete ole.store; Object.assign(ole, { type: "window", isVisual: true, isModal: true, initDataType: "ole", EditorsSupport: ["word", "pdf"] }); c.variations.push(ole); } },
    exit: 0,
    codes: ["ole-not-first", "ole-in-pdf"],
  },
  { name: "malformed guid warns", change: { config: (c) => { c.guid = "my-plugin"; } }, exit: 0, codes: ["guid-format"] },
  { name: "missing listing fields are marketplace findings", change: { config: (c) => { delete c.offered; delete c.version; } }, exit: 0, codes: ["listing-field"] },
  { name: "an unknown field warns and names the field it likely meant", change: { config: (c) => { c.variations[0].isviewer = true; c.author = "x"; } }, exit: 0, codes: ["unknown-field"] },
  { name: "fields the editor reads but the schema lacks are known", change: { config: (c) => { c.variations[0].autostart = true; c.variations[0].hiddenHeaderButtons = []; c.groupName = "x"; } }, exit: 0, codes: [] },
  {
    name: "media the code uses and \"mediaAccess\" lists is clean",
    change: {
      config: (c) => { c.mediaAccess = ["camera", "microphone"]; },
      code: `${GOOD_CODE}\nconst Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;\nconst r = new Recognition();\nnew webkitSpeechRecognition();\nnavigator.mediaDevices.getUserMedia({ video: true });\nconst f = document.createElement("iframe");\nf.setAttribute("allow", "camera https://meet.example.com; microphone https://meet.example.com");`,
    },
    exit: 0,
    codes: [],
  },
  { name: "\"mediaAccess\" that is not an array warns", change: { config: (c) => { c.mediaAccess = "microphone"; } }, exit: 0, codes: ["media-access"] },
  { name: "a feature the editor never delegates warns", change: { config: (c) => { c.mediaAccess = ["microphone", "geolocation"]; } }, exit: 0, codes: ["media-access"] },
  {
    name: "media the code uses without \"mediaAccess\" warns",
    change: { code: `${GOOD_CODE}\nnavigator.mediaDevices.getUserMedia({ audio: true });\nnavigator.mediaDevices.getDisplayMedia();\nconst r = new window.webkitSpeechRecognition();` },
    exit: 0,
    codes: ["media-undeclared"],
  },
  {
    name: "a nested frame allowed more than \"mediaAccess\" lists warns",
    change: {
      config: (c) => { c.mediaAccess = ["microphone"]; },
      code: `${GOOD_CODE}\ndocument.body.innerHTML = '<iframe src="https://meet.example.com" allow="camera; microphone"></iframe>';`,
    },
    exit: 0,
    codes: ["media-undeclared"],
  },
  // --- what the plugin manager shows ----------------------------------------------------------
  { name: "missing langs.json", change: { files: { "translations/langs.json": null } }, exit: 0, codes: ["no-langs"] },
  { name: "langs.json without en-EN is fine - English is always listed", change: { files: { "translations/langs.json": "[]" } }, exit: 0, codes: [] },
  { name: "langs.json that is not an array", change: { files: { "translations/langs.json": "{}" } }, exit: 0, codes: ["bad-langs"] },
  { name: "missing README.md and CHANGELOG.md", change: { files: { "README.md": null, "CHANGELOG.md": null } }, exit: 0, codes: ["no-readme", "no-changelog"] },
  {
    name: "no dark-theme toolbar icons",
    change: { config: (c) => { c.variations[0].icons2 = c.variations[0].icons2.filter((s) => s.style === "light"); } },
    exit: 0,
    codes: ["icon-coverage"],
  },
  {
    name: "toolbar icons missing a scale",
    change: { config: (c) => { for (const s of c.variations[0].icons2) delete s["175%"]; } },
    exit: 0,
    codes: ["icon-coverage"],
  },
  {
    name: "one SVG per theme covers every scale",
    change: {
      config: (c) => { const v = c.variations[0]; v.icons = "resources/%theme-type%(light|dark)/icon.svg"; delete v.icons2; },
      files: { "resources/light/icon.svg": "", "resources/dark/icon.svg": "" },
    },
    exit: 0,
    codes: [],
  },
  { name: "store icons missing a scale", change: { files: { "resources/store/icons/icon@1.75x.png": null } }, exit: 0, codes: ["store-icon-scales"] },
  // --- files ------------------------------------------------------------------------------------
  { name: "missing toolbar icon of the first variation", change: { files: { "resources/dark/icon@2x.png": null } }, exit: 1, codes: ["missing-file"] },
  { name: "missing page", change: { files: { "index.html": null } }, exit: 1, codes: ["missing-file"] },
  // --- the page ---------------------------------------------------------------------------------
  {
    name: "a page url with a ?query names the file before it",
    change: { config: (c) => { c.variations[0].url = "index.html?v=1.0.0"; } },
    exit: 0,
    codes: [],
  },
  { name: "a folder named after onlyoffice", change: { folder: "OnlyOffice-signature-" }, exit: 0, codes: ["folder-name"] },
  { name: "relative plugins.js", change: { html: GOOD_HTML.replace(RUNTIME, "../v1/plugins.js") }, exit: 1, codes: ["relative-runtime"] },
  { name: "relative plugins.js in a window the plugin opens", change: { files: { "viewer.html": '<script src="../v1/plugins.js"></script>' } }, exit: 1, codes: ["relative-runtime"] },
  { name: "a window page with the absolute plugins.js is fine", change: { files: { "viewer.html": `<script src="${RUNTIME}"></script>` } }, exit: 0, codes: [] },
  { name: "no plugins.js at all", change: { html: '<html><head><script src="scripts/code.js"></script></head></html>' }, exit: 1, codes: ["no-runtime"] },
  // --- the scripts ------------------------------------------------------------------------------
  { name: "click handler without onContextMenuClick in events", change: { config: (c) => { c.variations[0].events = ["onContextMenuShow"]; } }, exit: 1, codes: ["click-event-undeclared"] },
  {
    name: "attachEditorEvent replaces the click router",
    change: { code: `${GOOD_CODE}\nwindow.Asc.plugin.init = function () {\n  window.Asc.plugin.attachEditorEvent("onContextMenuClick", function (id) {});\n};` },
    exit: 1,
    codes: ["router-replaced"],
  },
  {
    name: "attachEditorEvent on the click router is fine with no per-item handler",
    change: { code: `${GOOD_CODE.replace(/window\.Asc\.plugin\.attachContextMenuClickEvent.*/, "")}\nwindow.Asc.plugin.init = function () {\n  window.Asc.plugin.attachEditorEvent("onContextMenuClick", function (id) {});\n};` },
    exit: 0,
    codes: [],
  },
  {
    name: "attachEditorEvent replaces the router a button in another script needs",
    change: {
      html: GOOD_HTML.replace("</head>", '<script src="scripts/button.js"></script></head>'),
      code: 'window.Asc.plugin.init = function () {\n  window.Asc.plugin.attachEditorEvent("onToolbarMenuClick", function (id) {});\n};',
      files: { "scripts/button.js": "function addButton(onClick) {\n  const button = new Asc.ButtonToolbar(null);\n  button.attachOnClick(onClick);\n}" },
    },
    exit: 1,
    codes: ["router-replaced"],
  },
  { name: "attachEvent for an undeclared event warns", change: { config: (c) => { c.variations[0].events = ["onContextMenuClick"]; } }, exit: 0, codes: ["event-undeclared"] },
  {
    name: "a message from the plugin's own window needs no declaration",
    change: { code: `${GOOD_CODE}\nwindow.Asc.plugin.attachEvent("onApiKey", function (key) {});` },
    exit: 0,
    codes: [],
  },
  {
    name: "a plugin window's attachEvent is not an editor event",
    change: { code: `${GOOD_CODE}\nconst win = new window.Asc.PluginWindow();\nwin.attachEvent("onWindowReady", function () {});` },
    exit: 0,
    codes: [],
  },
  {
    name: "toolbar items wrapped in an extra array",
    change: { code: `${GOOD_CODE}\nwindow.Asc.plugin.executeMethod("AddToolbarMenuItem", [[{ guid: "x", tabs: [] }]]);` },
    exit: 1,
    codes: ["menu-array"],
  },
  {
    name: "reaching the editor through window.parent warns",
    change: { code: `${GOOD_CODE}\nwindow.parent.Asc.editor.asc_AddMath("x");` },
    exit: 0,
    codes: ["outside-api"],
  },
  {
    name: "a bundler's alias for window still reaches the editor's internals",
    change: { code: `${GOOD_CODE}\nvar e = window, r = e.parent;\nr.Asc.editor.asc_AddMath("x");` },
    exit: 0,
    codes: ["outside-api"],
  },
  {
    name: "postMessage to the parent works across origins",
    change: { code: `${GOOD_CODE}\nwindow.parent.postMessage({ type: "ready" }, "*");` },
    exit: 0,
    codes: [],
  },
  {
    name: "jQuery's parent() and a rectangle's top are not frames",
    change: { code: `${GOOD_CODE}\n$(el).parent().addClass("x");\nconst y = rect.top + node.parentNode.offsetTop;` },
    exit: 0,
    codes: [],
  },
  {
    name: "eval of a string warns",
    change: { code: `${GOOD_CODE}\nconst result = eval(data);` },
    exit: 0,
    codes: ["unsafe-sink"],
  },
  {
    name: "a variable rendered as HTML warns",
    change: { code: `${GOOD_CODE}\nwindow.Asc.plugin.init = function (text) { document.getElementById("out").innerHTML = text; };` },
    exit: 0,
    codes: ["unsafe-sink"],
  },
  {
    name: "insertAdjacentHTML with a template that interpolates warns",
    change: { code: `${GOOD_CODE}\nlist.insertAdjacentHTML("beforeend", \`<li>\${item.title}</li>\`);` },
    exit: 0,
    codes: ["unsafe-sink"],
  },
  {
    name: "literals, the plugin's own translations, comments and the theme stylesheet are not sinks",
    change: {
      code: `${GOOD_CODE}
btn.innerHTML = window.Asc.plugin.tr("Insert");
label.innerHTML = "<b>" + tr("Name") + "</b>";
hint.innerHTML = tr(
  "Select a range"
);
icon.innerHTML = '&#x1F504;'
styleTheme.innerHTML = rule;
// const chunks = eval(result);
el.textContent = text;`,
    },
    exit: 0,
    codes: [],
  },
  {
    name: "a GeoGebra applet without disableJavaScript warns",
    change: { code: `${GOOD_CODE}\nnew GGBApplet({ appName: "graphing", ggbBase64: data }, true).inject("ggb");` },
    exit: 0,
    codes: ["engine-scripts"],
  },
  {
    name: "useBrowserForJS: false runs the file's scripts even next to disableJavaScript",
    change: { code: `${GOOD_CODE}\nnew window.GGBApplet({ disableJavaScript: true, useBrowserForJS: false }, true);` },
    exit: 0,
    codes: ["engine-scripts"],
  },
  {
    name: "a pdf-only event in a word plugin warns",
    change: { code: `${GOOD_CODE}\nwindow.Asc.plugin.init = function () {\n  window.Asc.plugin.attachEditorEvent("onSelectionEnd", function () {});\n};` },
    exit: 0,
    codes: ["event-other-editor"],
  },
  {
    name: "a pdf-only event is fine when the plugin runs in pdf",
    change: {
      config: (c) => { c.variations[0].EditorsSupport = ["word", "pdf"]; },
      code: `${GOOD_CODE}\nwindow.Asc.plugin.init = function () {\n  window.Asc.plugin.attachEditorEvent("onSelectionEnd", function () {});\n};`,
    },
    exit: 0,
    codes: [],
  },
  {
    name: "attachEditorEvent at script load warns",
    change: { code: `${GOOD_CODE}\nwindow.Asc.plugin.attachEditorEvent("onTargetPositionChanged", function () {});` },
    exit: 0,
    codes: ["event-at-load"],
  },
  {
    name: "attachEditorEvent inside an IIFE wrapper still runs at load",
    change: { code: `${GOOD_CODE}\n(function (window) {\n  window.Asc.plugin.attachEditorEvent("onAddComment", function () {});\n})(window);` },
    exit: 0,
    codes: ["event-at-load"],
  },
  {
    name: "attachEditorEvent in init or an arrow is fine",
    change: { code: `${GOOD_CODE}\n(function (window) {\n  window.Asc.plugin.init = function () {\n    if (true) { window.Asc.plugin.attachEditorEvent("onAddComment", function () {}); }\n  };\n  const later = () => window.Asc.plugin.attachEditorEvent("onTargetPositionChanged", () => {});\n})(window);` },
    exit: 0,
    codes: [],
  },
  {
    name: "a GeoGebra applet with disableJavaScript: true is fine",
    change: { code: `${GOOD_CODE}\nnew GGBApplet({ appName: "graphing", disableJavaScript: true, useBrowserForJS: true }, true);` },
    exit: 0,
    codes: [],
  },
  {
    name: "a script from another host without integrity warns",
    change: { html: GOOD_HTML.replace("</head>", '<script src="https://example.com/app/1.2.3/app.js"></script></head>') },
    exit: 0,
    codes: ["remote-code-integrity"],
  },
  {
    name: "a remote script pinned with integrity and crossorigin is fine",
    change: { html: GOOD_HTML.replace("</head>", '<script src="https://example.com/app/1.2.3/app.js" integrity="sha384-abc" crossorigin="anonymous"></script><link rel="stylesheet" href="https://onlyoffice.github.io/sdkjs-plugins/v1/plugins.css"></head>') },
    exit: 0,
    codes: [],
  },
  {
    name: "integrity without crossorigin warns",
    change: { html: GOOD_HTML.replace("</head>", '<script src="https://example.com/app/1.2.3/app.js" integrity="sha384-abc"></script><link rel="stylesheet" href="https://fonts.googleapis.com/icon?family=Material+Icons"></head>') },
    exit: 0,
    codes: ["integrity-crossorigin"],
  },
  {
    name: "a floating version warns even with integrity",
    change: { html: GOOD_HTML.replace("</head>", '<script src="https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-mml-chtml.js" integrity="sha384-abc" crossorigin="anonymous"></script><script src="https://cdn.jsdelivr.net/npm/@simonwep/pickr"></script><link rel="icon" href="https://example.com/favicon.ico"></head>') },
    exit: 0,
    codes: ["remote-code-floating"],
  },
  {
    name: "remote code fetched or started from a script warns",
    change: {
      code: `${GOOD_CODE}\nWebAssembly.instantiateStreaming(fetch("https://example.github.io/solver/main.wasm"), {});\nfetch("https://example.github.io/solver/pinned.wasm", { integrity: "sha384-abc" });\nfetch("https://api.example.com/v1/translate");\nnew Worker("https://example.github.io/solver/worker.js");\nconst s = document.createElement("script"); s.src = "https://example.github.io/solver/extra.js";`,
    },
    exit: 0,
    codes: ["remote-code-integrity", "remote-code-unpinnable"],
  },
  {
    name: "jQuery insertion, createContextualFragment, a string timer, srcdoc and a javascript: URL from values warn",
    change: {
      code: `${GOOD_CODE}\n$("#out").html(text);\n$("#list").append("<li>" + item.title + "</li>");\nconst frag = range.createContextualFragment(html);\nsetTimeout("update(" + id + ")", 10);\nframe.srcdoc = page;\nlink.href = "javascript:" + action;`,
    },
    exit: 0,
    codes: ["unsafe-sink"],
  },
  {
    name: "jQuery elements, escaped values, literals, DOM append and function timers are not sinks",
    change: {
      code: `${GOOD_CODE}\n$header.append($title);\nthis.$wrap.prepend(item.$el);\n$("#list").append($("<li>").text(name));\n$("#log").append("<pre>" + escapeHtml(result) + "</pre>");\n$("#hint").html(tr("Select a range"));\nconst t = $("#out").html();\nlist.append(node);\nsetTimeout(() => update(id), 10);\nsetTimeout(update, 10);\nlink.href = "javascript:void(0)";`,
    },
    exit: 0,
    codes: [],
  },
  {
    name: "code loaded from a variable or built from a string warns",
    change: {
      code: `${GOOD_CODE}\nconst m = await import(MODULE_URL);\nconst w = new Worker(URL.createObjectURL(new Blob([src])));\nconst u = URL.createObjectURL(blob);\nconst v = new Worker(u);\n$.getScript(address);\nconst s = document.createElement("script");\ns.src = base + "/extra.js";\ns.textContent = code;`,
    },
    exit: 0,
    codes: ["dynamic-code"],
  },
  {
    name: "code loaded from the plugin's own files is fine",
    change: {
      code: `${GOOD_CODE}\nconst m = await import("./module.js");\nconst w = new Worker("scripts/worker.js");\nimportScripts("helpers.js");\nconst s = document.createElement("script");\ns.src = "scripts/extra.js";`,
    },
    exit: 0,
    codes: [],
  },
  {
    name: "a command built from a string, executeCommand with a variable and a remote callModule warn",
    change: {
      code: `${GOOD_CODE}\nwindow.Asc.plugin.callCommand("Api.GetDocument().InsertContent([" + text + "])");\nwindow.Asc.plugin.executeCommand("command", sScript);\nwindow.Asc.plugin.callModule("https://example.com/insert.js");`,
    },
    exit: 0,
    codes: ["command-string"],
  },
  {
    name: "commands as functions, a literal command and a local callModule are fine",
    change: {
      code: `${GOOD_CODE}\nwindow.Asc.plugin.callCommand(function () { Api.GetDocument().AddElement(0, Api.CreateParagraph()); });\nAsc.plugin.callCommand(() => { const s = "a" + Asc.scope.text; });\nwindow.Asc.plugin.callCommand(insertParagraph);\nwindow.Asc.plugin.executeCommand("close", "");\nwindow.Asc.plugin.callModule("./scripts/insert.js");\nwindow.Asc.plugin.loadModule(address, show);`,
    },
    exit: 0,
    codes: [],
  },
  {
    name: "an old jQuery, by file name, by license header or from a CDN, warns",
    change: {
      html: GOOD_HTML.replace("</head>", '<script src="https://ajax.googleapis.com/ajax/libs/jquery/2.2.2/jquery.min.js"></script></head>'),
      files: {
        "vendor/jquery-3.4.1.min.js": "/*! jQuery v3.4.1 | (c) JS Foundation */",
        "vendor/lib.js": "/*!\n * jQuery JavaScript Library v1.12.4\n */",
        "vendor/bootstrap/bootstrap.min.js": "/*!\n * Bootstrap v3.4.1 (https://getbootstrap.com/)\n */",
        "vendor/purify.min.js": "/*! @license DOMPurify 2.5.4 */",
      },
    },
    exit: 0,
    codes: ["remote-code-integrity", "vulnerable-library"],
  },
  {
    name: "current libraries and unrelated names are fine",
    change: {
      files: {
        "vendor/jquery/jquery-3.7.1.min.js": "/*! jQuery v3.7.1 | (c) OpenJS Foundation */",
        "vendor/jquery-ui-1.13.2.js": "/*! jQuery UI - v1.13.2 */",
        "vendor/bootstrap-colorpicker.js": "/* Bootstrap Colorpicker v2.5.1 */",
        "vendor/purify.js": "/*! @license DOMPurify 3.5.0 */",
        "vendor/bootstrap.bundle.js": "/*!\n * Bootstrap v5.3.3 (https://getbootstrap.com/)\n */",
      },
    },
    exit: 0,
    codes: [],
  },
  {
    name: "toolbar click handler without onToolbarMenuClick in events",
    change: { code: `${GOOD_CODE}\nwindow.Asc.plugin.attachToolbarMenuClickEvent("footer", function () {});` },
    exit: 1,
    codes: ["click-event-undeclared"],
  },
];

let failed = 0;
const created = [];
for (const c of CASES) {
  const dir = plugin(c.change);
  created.push(dir);
  const { code, findings } = run(dir);
  const got = [...new Set(findings.map((f) => f.code))].sort();
  const want = [...new Set(c.codes)].sort();
  const ok = code === c.exit && JSON.stringify(got) === JSON.stringify(want);
  if (!ok) {
    failed++;
    console.log(`FAIL ${c.name}\n     exit ${code} (want ${c.exit}), codes ${JSON.stringify(got)} (want ${JSON.stringify(want)})`);
    for (const f of findings) console.log(`     ${f.level} ${f.where}: ${f.message}`);
  } else {
    console.log(`ok   ${c.name}`);
  }
}
for (const dir of created) rmSync(dir, { recursive: true, force: true });

const EXPANSIONS = [
  ["resources/%theme-type%(light|dark)/icon%scale%(100|150).%extension%(png)", ["resources/light/icon.png", "resources/light/icon@1.5x.png", "resources/dark/icon.png", "resources/dark/icon@1.5x.png"]],
  ["img/%scale%(100|200).%extension%(png)", ["img/icon.png", "img/icon@2x.png"]],
  ["icon%state%(normal|hover).png", ["icon.png", "icon_hover.png"]],
  ["plain/path.png", ["plain/path.png"]],
];
for (const [template, want] of EXPANSIONS) {
  const got = expandIconTemplate(template);
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log(`FAIL expand ${template}\n     got ${JSON.stringify(got)}`);
  } else {
    console.log(`ok   expand ${template}`);
  }
}

console.log(failed ? `\n${failed} failed` : `\nall ${CASES.length + EXPANSIONS.length} passed`);
process.exit(failed ? 1 : 0);
