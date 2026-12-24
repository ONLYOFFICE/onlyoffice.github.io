#!/usr/bin/env node
// Validates an ONLYOFFICE Docs editor plugin folder: config.json, the files it names, how its pages
// load the plugin runtime, whether the events its scripts listen for can reach them, and its
// security leads: input turned into code or markup, editor commands built from strings, code it
// loads from other hosts or from addresses it cannot read, and libraries with known vulnerabilities.
//
//   node validate-plugin.mjs <plugin-dir> [--json]
//
// Levels: `error` - the editor will not load or show the plugin as written, or a listener never
// fires; `warning` - works, probably not as meant; `marketplace` - runs, but a marketplace listing
// needs it. Exit code 1 when there is an error. Node only, no dependencies, no network.

import { readFileSync, existsSync, statSync, readdirSync, openSync, readSync, closeSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const EDITORS = new Set(["word", "cell", "slide", "pdf"]);
const KINDS = new Set(["window", "panel", "panelRight", "background", "system", "invisible", "unvisible"]);
const KINDS_FROM_8_1 = new Set(["panelRight", "background"]);
const RUNTIME_URL = "https://onlyoffice.github.io/sdkjs-plugins/v1/plugins.js";
const RUNTIME_FILE = /(^|\/)plugins\.js(\?|$)/;
// Fields something reads: the config.json schema of @onlyoffice/doceditor-plugin-types, sdkjs
// common/apiCommon.js (CPlugin and CPluginVariation deserialize) and web-apps' Plugins controller.
// Anything else is ignored by the editor - usually a typo or an invented field.
const KNOWN_ROOT = new Set([
  "$schema", "baseUrl", "group", "groupName", "groupRank", "guid", "help", "isConnector", "loader",
  "mediaAccess", "minVersion", "name", "nameLocale", "offered", "onlyofficeScheme", "variations", "version",
]);
const KNOWN_VARIATION = new Set([
  "autostart", "buttons", "cryptoDisabledForExternalCloud", "cryptoDisabledForInternalCloud", "cryptoDisabledOnStart",
  "cryptoMode", "description", "descriptionLocale", "disableReasons", "dockedPlace", "EditorsSupport", "events",
  "fixedSize", "help", "hiddenHeaderButtons", "icons", "icons2", "index", "initData", "initDataType",
  "initOnSelectionChanged", "isActivated", "isCanDocked", "isCustomWindow", "isDisplayedInViewer", "isInsideMode",
  "isModal", "isSystem", "isTargeted", "isUpdateOleOnResize", "isViewer", "isVisual", "menu", "methods", "name",
  "nameLocale", "positionX", "positionY", "screens", "size", "store", "transparent", "type", "url",
]);
const SCALES = ["100%", "125%", "150%", "175%", "200%"];
// What "mediaAccess" may list: the features web-apps delegates to the plugin's frames (its "allow"
// attribute). Nothing else is delegated, whatever the config lists.
const MEDIA_FEATURES = ["camera", "microphone", "display-capture"];
// A frame the plugin nests and lets use a feature: setAttribute("allow", "..."), .allow = "...",
// or an <iframe allow="..."> in markup the script writes.
const FRAME_ALLOW = /setAttribute\s*\(\s*["']allow["']\s*,\s*["'`]([^"'`]*)|\.\s*allow\s*=\s*["'`]([^"'`]*)|<iframe\b[^>]*\ballow\s*=\s*\\?["']([^"'\\]*)/gi;

// Events the editor itself sends, which reach a handler stored by attachEvent only when declared in
// "events". From the plugin-window events and the per-editor events of @onlyoffice/doceditor-plugin-types.
const EDITOR_EVENTS = new Set([
  "onContextMenuShow", "onContextMenuClick", "onToolbarMenuClick", "onWindowHeaderMenuClick",
  "onTargetPositionChanged", "onDocumentContentReady", "onClick", "onChangeRestrictions",
  "onFloatActionButtonClick", "onChangeToolbarDisableReasons", "onInputHelperInput", "onInputHelperClear",
  "onAddComment", "onChangeCommentData", "onRemoveComment", "onChangeCurrentPage", "onChangeCurrentSheet",
  "onChangeCurrentSlide", "onFocusContentControl", "onBlurContentControl", "onChangeContentControl",
  "onShowContentControlTrack", "onHideContentControlTrack", "onInsertOleObjects", "onSubmitForm",
  "onParagraphText", "onFocusAnnotation", "onBlurAnnotation", "onClickAnnotation",
  "onSlideShowBegin", "onSlideShowEnd", "onSlideShowNextSlide", "onSlideShowSlideChanged",
  "onSelectionEnd", "onSelectionCancel",
]);
// Events only one editor sends - PluginEventMap in @onlyoffice/doceditor-plugin-types
// (src/plugin/events.d.ts, "Word only" / "Cell only" / "Slide only" / "Pdf only").
const EVENT_EDITOR = Object.fromEntries([
  ...["onAddComment", "onChangeCommentData", "onChangeCurrentPage", "onRemoveComment", "onSubmitForm",
    "onFocusContentControl", "onBlurContentControl", "onChangeContentControl", "onHideContentControlTrack",
    "onShowContentControlTrack", "onInsertOleObjects", "onBlurAnnotation", "onFocusAnnotation",
    "onClickAnnotation", "onParagraphText"].map((e) => [e, "word"]),
  ["onChangeCurrentSheet", "cell"],
  ...["onChangeCurrentSlide", "onSlideShowBegin", "onSlideShowEnd", "onSlideShowNextSlide", "onSlideShowSlideChanged"].map((e) => [e, "slide"]),
  ...["onSelectionEnd", "onSelectionCancel"].map((e) => [e, "pdf"]),
]);
// What waits for the runtime's click router: per-item handlers, and the Asc.Button* helpers, whose
// attachOnClick registers one (sdkjs-plugins/v1/plugins.js).
const ROUTED_CLICKS = {
  onContextMenuClick: /\battachContextMenuClickEvent\s*\(|\bButtonContextMenu\b/,
  onToolbarMenuClick: /\battachToolbarMenuClickEvent\s*\(|\bButtonToolbar\b/,
};
// Code that leaves the plugin API: the frames around the plugin's iframe, read through a global or
// through an alias a bundler gave `window` (`r.parent.Asc`); and the editor's internals. postMessage
// is left out: it works across origins, and a page nested in the plugin's own iframe uses it to talk
// to the plugin.
const FRAME_ACCESS = /(?<![\w$])(?:(?:window|self|globalThis)\s*\.\s*(?:parent|top|opener|frameElement)\b(?!\s*\.\s*postMessage\b)|(?:[\w$]+\s*\.\s*)?(?:parent|top|opener)\s*\.\s*(?:Asc|editor|document|frames|window|location)\b)/g;
const EDITOR_INTERNALS = /\bAsc\s*\.\s*editor\b|\.\s*asc_[A-Za-z]\w*\b/g;
// Places where a string becomes code or markup. The validator cannot follow data, so a sink is
// reported when its value is not a plain literal; the reader confirms whether document data reaches it.
const CODE_SINK = /(?<![\w$.])(?:eval\s*\(|new\s+Function\s*\()/g;
const HTML_SINK = /\.\s*(?:innerHTML|outerHTML|srcdoc)\s*\+?=(?!=)|\.\s*insertAdjacentHTML\s*\(\s*[^,]+,|\.\s*setAttribute\s*\(\s*["']srcdoc["']\s*,|\bdocument\s*\.\s*write(?:ln)?\s*\(/g;
// jQuery (and d3's .html) parse a string as HTML; jQuery and createContextualFragment, unlike
// innerHTML, also run the <script> in it. DOM's own append/prepend/after/before take nodes and text.
const JQUERY_INSERT = /\.\s*(html|append|prepend|after|before|replaceWith)\s*\(/g;
const RANGE_FRAGMENT = /\.\s*createContextualFragment\s*\(/g;
// A string first argument of a timer is eval.
const TIMER = /(?<![\w$.])(?:window\s*\.\s*)?(setTimeout|setInterval)\s*\(/g;
// A javascript: URL glued to a value runs the value.
const JS_URL = /(["'])javascript:(?:\\.|(?!\1)[^\\\n])*\1\s*\+|`javascript:[^`]*\$\{/gi;
// Code loaded from an address held in a variable, or built from a string.
const DYNAMIC_LOAD = /(?<![\w$.])(import|importScripts|new\s+(?:Shared)?Worker|(?:\$|jQuery)\s*\.\s*getScript)\s*\(/g;
const SCRIPT_ELEMENT = /([\w$]+)\s*=\s*(?:window\s*\.\s*)?document\s*\.\s*createElement\s*\(\s*["'`]script["'`]\s*\)/g;
const FROM_STRING = /createObjectURL\s*\(|\bnew\s+Blob\b|["'`]data:/;
// The editor runs a command as source text: callCommand sends func.toString(), so a string is taken
// as is; executeCommand("command" | "close", code) sends the string; callModule(url) downloads a
// script and runs it (sdkjs common/plugins/plugin_base_api.js; loadModule only reads text).
const COMMAND_CALL = /\.\s*(callCommand|callCommandAsync)\s*\(|\.\s*executeCommand\s*\(\s*["'](?:command|close)["']\s*,|\.\s*(callModule)\s*\(/g;
const STRING_LITERAL = /(["'])(?:\\.|(?!\1)[^\\\n])*\1|`(?:\\.|[^`\\$]|\$(?!\{))*`/g;
// The plugin's own translation of a literal is the plugin's own text, not input.
const OWN_TRANSLATION = /(?:(?:window\s*\.\s*)?Asc\s*\.\s*plugin\s*\.\s*)?\btr\s*\(\s*""\s*\)/g;
// A value passed through an HTML escape is text, whatever it holds.
const ESCAPED = /(?<![\w$])(?:[\w$]+\s*\.\s*)?(?:escape(?:Html|HTML|Xml|XML)?|htmlEscape)\s*\([^()]*\)/g;
/** A value built only from string literals, tr("literal") and escaped values, joined by "+". */
const isOwnText = (value) => value.replace(STRING_LITERAL, '""').replace(OWN_TRANSLATION, '""').replace(ESCAPED, '""').replace(/""/g, "").replace(/[\s+()]/g, "") === "";
const LIBRARY_PATH =/(^|\/)(vendor|vendors|lib|libs|third[-_]?party|node_modules|dist)\/|\.min\.js$|(^|\/)v1\/plugins(-ui)?\.js$/i;
// Code loaded from another host runs whatever that host serves today, not what was reviewed.
// onlyoffice.github.io/sdkjs-plugins/ is the marketplace itself: the packer makes it local for Desktop.
const OWN_HOST = /^(https?:)?\/\/onlyoffice\.github\.io\/sdkjs-plugins\//i;
const SCRIPT_TAG = /<script\b[^>]*\bsrc\s*=[^>]*>/gi;
// An address whose file changes under it: "latest", a major or major.minor tag, an npm CDN path with no version.
const FLOATING_VERSION = /\blatest\b|@\d+(?:\.\d+)?(?=[/?#]|$)|\/\/(?:cdn\.jsdelivr\.net\/npm|unpkg\.com)\/(?:@[\w.-]+\/)?[\w.-]+(?=[/?#]|$)/i;
const REMOTE_FETCH = /\bfetch\s*\(\s*["'`](https?:\/\/[^"'`]+?\.(?:wasm|m?js)(?:[?#][^"'`]*)?)["'`]\s*(\)|,[^)]*\))/g;
const REMOTE_UNPINNABLE = /(?<![\w$.])(new\s+(?:Shared)?Worker|importScripts|import|(?:\$|jQuery)\s*\.\s*getScript)\s*\(\s*["'`](https?:\/\/[^"'`]+)["'`]/g;
const REMOTE_SCRIPT_SRC = /\.src\s*=\s*["'`](https?:\/\/[^"'`]+?\.m?js(?:[?#][^"'`]*)?)["'`]/g;
const SHIP_IT = "ship the file in the plugin's folder (a build is enough, the sources are not required)";
// Libraries with published vulnerabilities a plugin reaches through its ordinary use: the version is
// read from the file's address (jquery-3.4.1.js, /jquery/2.2.2/, jquery@3.4.1) or its license header.
// `below` is the first version with no open XSS or code-execution advisory, `update` what to tell
// the author when that differs (a line that gets no fixes). Read from OSV (GitHub Advisory Database)
// on 2026-12-05; advisories keep coming, so refresh them as scripts/README.md says.
const VULNERABLE_LIBRARIES = [
  { name: "jQuery", address: /\bjquery[-.@/]v?(\d+\.\d+\.\d+)/i, header: /\bjQuery (?:JavaScript Library )?v(\d+\.\d+\.\d+)/,
    below: "3.5.0", why: "HTML given to .html(), .append() and the like runs script even after it was sanitized (CVE-2020-11022, CVE-2020-11023; older versions more)" },
  { name: "jQuery UI", address: /\bjquery[-.]?ui[-.@/]v?(\d+\.\d+\.\d+)/i, header: /\bjQuery UI - v(\d+\.\d+\.\d+)/,
    below: "1.13.2", why: "widget options and labels run script (CVE-2021-41182, CVE-2021-41183, CVE-2021-41184 before 1.13.0; CVE-2022-31160 before 1.13.2)" },
  { name: "Bootstrap", address: /\bbootstrap[-.@/]v?(\d+\.\d+\.\d+)/i, header: /\bBootstrap v(\d+\.\d+\.\d+)/,
    below: "4.3.1", update: "4.3.1 or later - Bootstrap 3 gets no fixes", why: "tooltip, popover and data-* attributes run script (CVE-2019-8331 before 4.3.1; every 3.x: CVE-2024-6485, CVE-2025-1647)" },
  { name: "Lodash", address: /\blodash[-.@/]v?(\d+\.\d+\.\d+)/i, header: /\bLodash\b[\s\S]{0,2000}?\bVERSION\s*=\s*['"](\d+\.\d+\.\d+)/,
    below: "4.18.1", why: "_.template runs code from its options and imports (CVE-2021-23337, CVE-2026-4800), and path functions pollute Object.prototype (CVE-2020-8203, CVE-2025-13465, CVE-2026-2950)" },
  { name: "Handlebars", address: /\bhandlebars[-.@/]v?(\d+\.\d+\.\d+)/i, header: /\bhandlebars v(\d+\.\d+\.\d+)/i,
    below: "4.7.10", why: "a template compiled from input runs code (CVE-2021-23369, CVE-2026-33937, CVE-2026-106446) or pollutes prototypes (CVE-2021-23383)" },
  { name: "DOMPurify", address: /\bdompurify[-.@/]v?(\d+\.\d+\.\d+)/i, header: /\bDOMPurify (\d+\.\d+\.\d+)/,
    below: "3.5.0", update: "3.5.0 or later - the 2.x line gets no fixes", why: "crafted markup passes the sanitizer (CVE-2024-45801, CVE-2024-47875, CVE-2025-26791, CVE-2026-144292 and others)" },
];
/** The first `bytes` of a file: where a library keeps its license header. */
function fileHead(file, bytes = 4096) {
  const fd = openSync(file, "r");
  try {
    const buffer = Buffer.alloc(bytes);
    return buffer.toString("utf8", 0, readSync(fd, buffer, 0, bytes, 0));
  } finally {
    closeSync(fd);
  }
}

/**
 * @typedef {{ level: "error" | "warning" | "marketplace", code: string, where: string, message: string }} Finding
 * @param {string} dir
 * @returns {Finding[]}
 */
export function validatePlugin(dir) {
  /** @type {Finding[]} */
  const out = [];
  const add = (level, code, where, message) => out.push({ level, code, where, message });

  const configPath = path.join(dir, "config.json");
  if (!existsSync(configPath)) {
    add("error", "no-config", "config.json", "missing - a plugin folder needs config.json at its root");
    return out;
  }
  let config;
  try {
    config = JSON.parse(readFileSync(configPath, "utf8").replace(/^﻿/, ""));
  } catch (e) {
    add("error", "bad-json", "config.json", `not valid JSON: ${e.message}`);
    return out;
  }

  // Root fields.
  for (const field of ["name", "guid"]) {
    if (typeof config[field] !== "string" || !config[field]) add("error", "missing-field", "config.json", `missing "${field}"`);
  }
  if (typeof config.guid === "string" && !/^asc\.\{[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}\}$/i.test(config.guid)) {
    add("warning", "guid-format", "guid", "expected asc.{XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX}");
  }
  for (const field of ["version", "minVersion", "offered"]) {
    if (config[field] === undefined) add("marketplace", "listing-field", "config.json", `missing "${field}" - the editor runs without it, a marketplace listing needs it`);
  }
  for (const field of ["version", "minVersion"]) {
    if (typeof config[field] === "string" && !/^\d+\.\d+\.\d+$/.test(config[field])) add("warning", "version-format", field, 'expected three numbers, e.g. "1.0.0"');
  }
  for (const key of Object.keys(config)) {
    if (!KNOWN_ROOT.has(key)) add("warning", "unknown-field", "config.json", `"${key}" is not a field the editor reads; it is ignored${hint(key, KNOWN_ROOT)}`);
  }
  if (config.mediaAccess !== undefined && !Array.isArray(config.mediaAccess)) {
    add("warning", "media-access", "mediaAccess", 'must be an array such as ["microphone"]; the editor ignores anything else, and the plugin gets no camera, microphone or screen');
  }
  for (const feature of Array.isArray(config.mediaAccess) ? config.mediaAccess : []) {
    if (!MEDIA_FEATURES.includes(feature)) add("warning", "media-access", "mediaAccess", `${JSON.stringify(feature)} is not one of ${MEDIA_FEATURES.join(", ")}; the editor delegates nothing else to the plugin's frame`);
  }
  const media = new Set(Array.isArray(config.mediaAccess) ? config.mediaAccess : []);

  if (/onlyoffice/i.test(path.basename(path.resolve(dir)))) {
    add("marketplace", "folder-name", path.basename(path.resolve(dir)), 'the folder name contains "onlyoffice", so the plugin passes for an official one; rename the folder, and its "name" in store/config.json');
  }

  // What the plugin manager shows besides config.json.
  const langsPath = path.join(dir, "translations", "langs.json");
  if (!existsSync(langsPath)) {
    add("marketplace", "no-langs", "translations/langs.json", 'missing - the plugin manager reads the languages from it; [] when the plugin ships English only (English is always listed, "en-EN" need not be)');
  } else {
    try {
      if (!Array.isArray(JSON.parse(readFileSync(langsPath, "utf8").replace(/^﻿/, "")))) throw new Error("not an array");
    } catch (e) {
      add("marketplace", "bad-langs", "translations/langs.json", `must be a JSON array of codes such as "de-DE" (${e.message})`);
    }
  }
  if (!existsSync(path.join(dir, "README.md"))) add("marketplace", "no-readme", "README.md", "missing - the plugin manager shows it to users deciding whether to install");
  if (!existsSync(path.join(dir, "CHANGELOG.md"))) add("marketplace", "no-changelog", "CHANGELOG.md", "missing - the plugin manager shows what changed before an update");

  const variations = Array.isArray(config.variations) ? config.variations : [];
  if (!variations.length) {
    add("error", "no-variations", "variations", "missing or empty - the plugin has nothing to start");
    return out;
  }
  const withStore = variations.filter((v) => v && typeof v === "object" && v.store);
  if (withStore.length !== 1) add("marketplace", "store-count", "variations", `${withStore.length} variations carry "store"; a marketplace listing reads exactly one`);

  const events = new Set(variations.flatMap((v) => (Array.isArray(v?.events) ? v.events : [])));
  const editorsSupported = new Set(variations.flatMap((v) => (Array.isArray(v?.EditorsSupport) ? v.EditorsSupport : [])));
  const minVersion = typeof config.minVersion === "string" ? config.minVersion : null;

  variations.forEach((v, i) => {
    const at = `variations[${i}]`;
    if (!v || typeof v !== "object") return add("error", "bad-variation", at, "must be an object");
    for (const key of Object.keys(v)) {
      if (!KNOWN_VARIATION.has(key)) add("warning", "unknown-field", at, `"${key}" is not a field the editor reads; it is ignored${hint(key, KNOWN_VARIATION)}`);
    }
    for (const field of ["description", "url"]) if (typeof v[field] !== "string") add("error", "missing-field", at, `missing "${field}"`);
    if (!Array.isArray(v.EditorsSupport) || !v.EditorsSupport.length) {
      add("error", "missing-field", at, 'missing "EditorsSupport" - the editors the button exists in');
    } else {
      for (const e of v.EditorsSupport) if (!EDITORS.has(e)) add("error", "unknown-editor", `${at}.EditorsSupport`, `"${e}" is not one of word, cell, slide, pdf`);
    }

    // Kind: "type" from 7.5.0 ("panelRight" and "background" from 8.1.0), the flags before.
    if (v.type !== undefined && !KINDS.has(v.type)) add("error", "unknown-type", `${at}.type`, `"${v.type}" is not a plugin type`);
    if (v.type === undefined && v.isVisual === undefined && v.isSystem !== true) {
      add("error", "invisible", at, 'neither "type" nor "isVisual" is set, so the editor starts it as an invisible plugin with no window');
    }
    if (KINDS_FROM_8_1.has(v.type) && (!minVersion || compareVersions(minVersion, "8.1.0") < 0)) {
      add("warning", "type-needs-8.1", `${at}.type`, `"${v.type}" is read from 8.1.0; older editors place the plugin by its isVisual/isInsideMode flags. Set minVersion to "8.1.0" or later`);
    }
    if (i > 0 && v.type === "background") {
      add("warning", "background-not-first", `${at}.type`, `a "background" variation after variation 0 is never started - it is only an entry in the Plugins-tab button's dropdown. Make it variation 0 (the plugin then has no Plugins-tab button; add one with AddToolbarMenuItem, tab id "plugins") and open other kinds from it with Asc.PluginWindow`);
    }
    if (v.initDataType === "ole") {
      if (i > 0) add("warning", "ole-not-first", `${at}.initDataType`, `a double-click on the plugin's object always starts variation 0, never this one; make the "ole" variation variation 0`);
      if (Array.isArray(v.EditorsSupport) && v.EditorsSupport.includes("pdf")) add("warning", "ole-in-pdf", `${at}.EditorsSupport`, `AddOleObject/EditOleObject do nothing in the PDF editor; leave "pdf" out of the variation that inserts objects`);
    }
    // sdkjs CPluginVariation.deserialize reads "panel"/"window"/"system" from 7.5.0, "panelRight" from 8.1.0.
    const typeSince = v.type === "panelRight" ? "8.1.0" : "7.5.0";
    if (["panel", "window", "panelRight"].includes(v.type) && v.isVisual === undefined && (!minVersion || compareVersions(minVersion, typeSince) < 0)) {
      add("warning", "type-without-flags", at, `"${v.type}" alone is ignored before ${typeSince}, where this plugin then runs invisible; also set isVisual/isInsideMode/isModal`);
    }

    // Files the variation names.
    const iconLevel = i === 0 ? "error" : "warning";
    const missing = (where, rel, what, level = "error") => {
      if (typeof rel !== "string" || /^(https?:)?\/\//.test(rel)) return;
      if (!existsSync(path.join(dir, filePart(rel)))) add(level, "missing-file", where, `${what} "${rel}" does not exist`);
    };
    missing(`${at}.url`, v.url, "page");
    for (const [where, rel] of iconPaths(v.icons, `${at}.icons`)) missing(where, rel, "icon", iconLevel);
    for (const [where, rel] of iconPaths(v.icons2, `${at}.icons2`)) missing(where, rel, "icon", iconLevel);
    if (i === 0) {
      const coverage = iconCoverage(v);
      for (const theme of ["light", "dark"]) {
        const have = coverage.get(theme);
        if (!have || !have.size) {
          add("marketplace", "icon-coverage", `${at}.icons2`, `no ${theme}-theme toolbar icons - the button needs both themes at every scale (${SCALES.join(", ")})`);
          continue;
        }
        const absent = SCALES.filter((s) => !have.has(s));
        if (absent.length) add("marketplace", "icon-coverage", `${at}.icons2`, `${theme}-theme toolbar icons lack ${absent.join(", ")}`);
      }
    }
    if (v.store && typeof v.store === "object") {
      for (const field of ["background", "icons", "screenshots"]) {
        if (v.store[field] === undefined) add("marketplace", "listing-field", `${at}.store`, `missing "${field}"`);
      }
      for (const theme of ["light", "dark"]) {
        const folder = v.store.icons?.[theme];
        missing(`${at}.store.icons.${theme}`, folder, "store icon folder", "marketplace");
        if (typeof folder === "string" && existsSync(path.join(dir, folder))) {
          const absent = SCALES.map(scaleFile).filter((f) => !existsSync(path.join(dir, folder, f)));
          if (absent.length) add("marketplace", "store-icon-scales", `${at}.store.icons.${theme}`, `"${folder}" lacks ${absent.join(", ")} - the plugin manager card needs every scale`);
        }
      }
      (Array.isArray(v.store.screenshots) ? v.store.screenshots : []).forEach((s, n) => missing(`${at}.store.screenshots[${n}]`, s, "screenshot", "marketplace"));
    }

    // Whether the page loads the runtime; from where is checked on every page below.
    if (typeof v.url === "string" && !/^(https?:)?\/\//.test(v.url) && existsSync(path.join(dir, filePart(v.url)))) {
      const sources = scriptSources(readFileSync(path.join(dir, filePart(v.url)), "utf8"));
      if (!sources.some((s) => RUNTIME_FILE.test(s))) add("error", "no-runtime", `${at}.url`, `the page does not load plugins.js, so window.Asc.plugin never exists; load ${RUNTIME_URL}`);
    }
  });

  // The runtime and the scripts from other hosts, on every page: a window the plugin opens with
  // Asc.PluginWindow is named in no variation. Stylesheets are left out: they hold no plugin API.
  for (const page of walk(dir).filter((f) => f.endsWith(".html"))) {
    const html = readFileSync(path.join(dir, page), "utf8");
    const line = (index) => html.slice(0, index).split("\n").length;
    for (const m of html.matchAll(SCRIPT_TAG)) {
      const tag = m[0];
      const url = tag.match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1];
      if (!url || OWN_HOST.test(url)) continue;
      const where = `${page}:${line(m.index)}`;
      if (!/^(https?:)?\/\//i.test(url)) {
        if (RUNTIME_FILE.test(url)) add("error", "relative-runtime", where, `loads plugins.js from "${url}", which resolves either in the web marketplace or in an installed editor, never both - the plugin's folder is one level deeper in the marketplace; load ${RUNTIME_URL} (the marketplace packer makes it relative for Desktop)`);
        continue;
      }
      if (FLOATING_VERSION.test(url)) {
        add("warning", "remote-code-floating", where, `"${url}" names no exact version: the file behind it changes without review, and no integrity hash can pin it. Ship the file in the plugin's folder (a build is enough, the sources are not required), or use an exact version with integrity`);
      } else if (!/\bintegrity\s*=/i.test(tag)) {
        add("warning", "remote-code-integrity", where, `"${url}" runs whatever its host serves today, not the code that was reviewed. Ship the file in the plugin's folder (a build is enough, the sources are not required); if it must stay on that host, pin it with integrity="sha384-..." and crossorigin="anonymous"`);
      } else if (!/\bcrossorigin\b/i.test(tag)) {
        add("warning", "integrity-crossorigin", where, `"${url}" has integrity but no crossorigin="anonymous": a file from another host is then fetched without CORS, its hash cannot be checked, and the browser blocks it`);
      }
    }
  }

  // Libraries with published vulnerabilities: every script file in the folder (libraries included,
  // read by address and license header) and every script a page loads from another host.
  const vulnerable = (where, text, pattern) => {
    for (const lib of VULNERABLE_LIBRARIES) {
      const version = text.match(lib[pattern])?.[1];
      if (!version || compareVersions(version, lib.below) >= 0) continue;
      add("warning", "vulnerable-library", where, `${lib.name} ${version} has published vulnerabilities: ${lib.why}. Update to ${lib.update ?? `${lib.below} or later`}`);
      return;
    }
  };
  const files = walk(dir);
  for (const file of files.filter((f) => /\.m?js$/i.test(f))) {
    const before = out.length;
    vulnerable(file, file, "address");
    if (out.length === before) vulnerable(file, fileHead(path.join(dir, file)), "header");
  }
  for (const page of files.filter((f) => f.endsWith(".html"))) {
    const html = readFileSync(path.join(dir, page), "utf8");
    for (const m of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']((?:https?:)?\/\/[^"']+)["']/gi)) {
      vulnerable(`${page}:${html.slice(0, m.index).split("\n").length}`, m[1], "address");
    }
  }

  // What the plugin's own scripts listen for. A page a variation names is the plugin; any other page
  // is a window the plugin opens, whose Asc.plugin.attachEvent hears the plugin, not the editor.
  const mainPages = new Set(variations.map((v) => v?.url).filter((u) => typeof u === "string").map((u) => path.posix.normalize(filePart(u))));
  const scripts = pluginScripts(dir, mainPages).map((s) => ({ ...s, code: readFileSync(path.join(dir, s.file), "utf8") }));
  for (const { file, main, code } of scripts) {
    const line = (index) => code.slice(0, index).split("\n").length;
    const at = (index) => `${file}:${line(index)}`;

    // An event of an editor the plugin does not run in attaches without an error and never fires.
    const reported = new Set();
    for (const m of code.matchAll(/\b(?:attachEditorEvent|attachEvent)\s*\(\s*["'](\w+)["']|\bevent_(\w+)\s*=(?!=)/g)) {
      const name = m[1] ?? m[2];
      const editor = EVENT_EDITOR[name];
      if (!editor || editorsSupported.has(editor) || reported.has(name)) continue;
      reported.add(name);
      add("warning", "event-other-editor", at(m.index), `"${name}" is sent only by the ${editor} editor, and no variation lists "${editor}" in EditorsSupport: the handler never runs (PluginEventMap in the types marks it "${editor[0].toUpperCase() + editor.slice(1)} only")`);
    }
    // attachEditorEvent sends Asc.plugin.guid, which is empty until plugins.js has read config.json
    // in window.onload: called while the script loads, the registration is dropped.
    const deferred = deferredRanges(code);
    for (const m of code.matchAll(/\battachEditorEvent\s*\(\s*["'](\w+)["']/g)) {
      if (deferred(m.index)) continue;
      add("warning", "event-at-load", at(m.index), `attachEditorEvent("${m[1]}") runs while the script loads, before plugins.js has read config.json: it goes out with an empty Asc.plugin.guid and the editor drops it, so the event never arrives. Call it in Asc.plugin.init`);
    }
    // A plugin that reads the clicked id itself loses nothing with the router.
    for (const m of code.matchAll(/attachEditorEvent\(\s*["'](onContextMenuClick|onToolbarMenuClick)["']/g)) {
      if (!scripts.some((s) => ROUTED_CLICKS[m[1]].test(s.code))) continue;
      add("error", "router-replaced", at(m.index), `attachEditorEvent("${m[1]}") replaces the runtime's click router; per-item handlers never run again. List "${m[1]}" in "events" and use attach${m[1] === "onContextMenuClick" ? "ContextMenu" : "ToolbarMenu"}ClickEvent only`);
    }
    for (const [method, event] of [["attachContextMenuClickEvent", "onContextMenuClick"], ["attachToolbarMenuClickEvent", "onToolbarMenuClick"]]) {
      const m = code.match(new RegExp(`${method}\\s*\\(`));
      if (m && !events.has(event)) add("error", "click-event-undeclared", at(m.index), `${method} is used, but "${event}" is not in any variation's "events" - the editor never sends the click`);
    }
    // Only the plugin's own attachEvent: a PluginWindow's attachEvent ("onWindowReady", ...) is the
    // message channel with a window the plugin opened, not an editor event.
    // Any other name is the plugin's own message from a window it opened (sendToPlugin), which
    // needs no declaration.
    for (const m of main ? code.matchAll(/Asc\.plugin\.attachEvent\(\s*["'](on\w+)["']/g) : []) {
      if (!EDITOR_EVENTS.has(m[1])) continue;
      if (!events.has(m[1]) && !new RegExp(`attachEditorEvent\\(\\s*["']${m[1]}["']`).test(code)) {
        add("warning", "event-undeclared", at(m.index), `attachEvent("${m[1]}") registers nothing with the editor; list "${m[1]}" in "events" or use attachEditorEvent`);
      }
    }
    for (const m of code.matchAll(/executeMethod\(\s*["']((?:Add|Update)(?:ContextMenu|ToolbarMenu)Item)["']\s*,\s*\[\s*\[/g)) {
      add("error", "menu-array", at(m.index), `${m[1]} takes one object ({ guid, ${m[1].includes("Toolbar") ? "tabs" : "items"} }) inside the argument array, not an array of them`);
    }
    // One finding per line: `window.parent.Asc.editor.asc_X()` is one way out, not three.
    const outside = new Map();
    for (const m of code.matchAll(FRAME_ACCESS)) {
      if (!outside.has(line(m.index))) outside.set(line(m.index), `"${m[0]}" reaches outside the plugin's iframe: anything read through it throws once the plugin is served from another origin than the editor, as a marketplace install is`);
    }
    for (const m of code.matchAll(EDITOR_INTERNALS)) {
      if (!outside.has(line(m.index))) outside.set(line(m.index), `"${m[0].replace(/^\.\s*/, "")}" is an editor internal, not plugin API: undocumented and changed between versions without notice`);
    }
    for (const [n, message] of outside) {
      add("warning", "outside-api", `${file}:${n}`, `${message}. Use callCommand with the Office JavaScript API or executeMethod`);
    }

    // Untrusted input turned into code: document data must never reach these unescaped.
    const sinks = new Map();
    const inComment = (index) => /^\s*(\/\/|\/?\*)/.test(code.slice(code.lastIndexOf("\n", index) + 1, index));
    for (const m of code.matchAll(CODE_SINK)) {
      if (!inComment(m.index)) sinks.set(line(m.index), `${m[0].replace(/\s*\($/, "")}() turns a string into code`);
    }
    for (const m of code.matchAll(HTML_SINK)) {
      const value = statementValue(code, m.index + m[0].length);
      // The page's theme stylesheet (`styleTheme.innerHTML = rule`) is CSS from the editor's theme.
      const target = code.slice(Math.max(0, m.index - 40), m.index).match(/([\w$]+)\s*$/)?.[1] ?? "";
      if (inComment(m.index) || /^style/i.test(target) || isOwnText(value) || sinks.has(line(m.index))) continue;
      sinks.set(line(m.index), `"${m[0].replace(/\s+/g, "").replace(/[,(]$/, "")}" renders a value that is not a literal as HTML`);
    }
    // A value that is an element, not markup: `$("<li>")`, `document.createElement(...)`, and by
    // the jQuery naming habit `$item`, `this.$button`.
    const isElement = (arg) => /^(?:\$|jQuery)\s*\(|^(?:window\s*\.\s*)?document\s*\.\s*create(?:Element|TextNode|DocumentFragment)\b|^(?:[\w$]+\s*\.\s*)*\$[\w$]*$/.test(arg);
    for (const m of code.matchAll(JQUERY_INSERT)) {
      if (inComment(m.index) || sinks.has(line(m.index))) continue;
      const arg = firstArgument(code, m.index + m[0].length);
      if (!arg || isOwnText(arg) || isElement(arg)) continue;
      // append/prepend/after/before/replaceWith exist on DOM nodes too: only a jQuery receiver parses HTML.
      const before = code.slice(code.lastIndexOf("\n", m.index) + 1, m.index);
      if (m[1] !== "html" && !/(?<![\w$])(?:\$|jQuery)\s*\(|(?<![\w$])\$[\w$]*\s*$/.test(before)) continue;
      sinks.set(line(m.index), `.${m[1]}() parses a value that is not a literal as HTML, and jQuery runs the <script> in it`);
    }
    for (const m of code.matchAll(RANGE_FRAGMENT)) {
      const arg = firstArgument(code, m.index + m[0].length);
      if (inComment(m.index) || !arg || isOwnText(arg) || sinks.has(line(m.index))) continue;
      sinks.set(line(m.index), `createContextualFragment() parses a value that is not a literal as HTML and runs the <script> in it`);
    }
    for (const m of code.matchAll(TIMER)) {
      const arg = firstArgument(code, m.index + m[0].length);
      if (inComment(m.index) || !/^["'`]/.test(arg) || isOwnText(arg) || sinks.has(line(m.index))) continue;
      sinks.set(line(m.index), `${m[1]}() with a string runs it as code, as eval does`);
    }
    for (const m of code.matchAll(JS_URL)) {
      if (inComment(m.index) || sinks.has(line(m.index))) continue;
      sinks.set(line(m.index), `a javascript: URL built from a value runs that value as code`);
    }

    // Code loaded from an address the validator cannot read, or built from a string. A literal
    // address is the plugin's own file or a remote-code-* finding above.
    const dynamic = new Map();
    const fromString = (arg) => FROM_STRING.test(arg)
      || /^[\w$.]+$/.test(arg) && new RegExp(`(?<![\\w$.])${arg.replace(/[$.]/g, "\\$&")}\\s*=\\s*(?:window\\s*\\.\\s*)?URL\\s*\\.\\s*createObjectURL\\s*\\(`).test(code);
    const loaded = (what, arg) => fromString(arg)
      ? `${what} runs code built from a string (a blob: or data: URL) - eval in another form; ship that code as a file and confirm nothing from the document or the network goes into it`
      : `${what} loads code from "${arg.length > 40 ? arg.slice(0, 37) + "..." : arg}", an address the validator cannot read; confirm it is a file in the plugin's folder - another host must be shipped or pinned, and an address from the document or the network runs foreign code with the plugin API`;
    for (const m of code.matchAll(DYNAMIC_LOAD)) {
      const arg = firstArgument(code, m.index + m[0].length);
      if (inComment(m.index) || !arg || isOwnText(arg)) continue;
      dynamic.set(line(m.index), loaded(`${m[1].replace(/\s+/g, " ")}()`, arg));
    }
    for (const s of code.matchAll(SCRIPT_ELEMENT)) {
      const name = s[1].replace(/\$/g, "\\$");
      for (const p of code.matchAll(new RegExp(`(?<![\\w$.])${name}\\s*\\.\\s*(src|text|textContent|innerText|innerHTML)\\s*=(?!=)`, "g"))) {
        const value = statementValue(code, p.index + p[0].length).trim();
        if (inComment(p.index) || !value || isOwnText(value)) continue;
        sinks.delete(line(p.index));
        dynamic.set(line(p.index), p[1] === "src"
          ? loaded("a script element's src", value)
          : `a script element's ${p[1]} set from a value runs it as code - eval in another form`);
      }
    }
    // A command built from a string runs in the editor with the whole document; data goes in through Asc.scope.
    for (const m of code.matchAll(COMMAND_CALL)) {
      if (inComment(m.index)) continue;
      const arg = firstArgument(code, m.index + m[0].length);
      if (m[2]) {
        // A file of the plugin's own folder, named by a literal, is code the review reads.
        if (isOwnText(arg) && !/^["'`](?:https?:)?\/\//.test(arg)) continue;
        add("warning", "command-string", at(m.index), `callModule(${arg.length > 40 ? arg.slice(0, 37) + "..." : arg}) downloads a script and runs it in the editor with the whole document; ship it in the plugin's folder, or pass a function to callCommand`);
        continue;
      }
      // A function, or a name that holds one, is code the reviewer can read; a string is assembled at run time.
      const isFunction = /^(?:async\s+)?function\b|^(?:async\s*)?(?:\([^()]*\)|[\w$]+)\s*=>/.test(arg);
      const isString = /^["'`]/.test(arg) || /["'`]\s*\+|\+\s*["'`]/.test(arg) || m[0].includes("executeCommand");
      if (!arg || isFunction || !isString || isOwnText(arg)) continue;
      add("warning", "command-string", at(m.index), `${m[1] ?? "executeCommand"}() runs a command built from a string in the editor; anything from the document or the network in it runs with the whole document. Pass a function and the data through Asc.scope`);
    }
    for (const [n, message] of sinks) {
      add("warning", "unsafe-sink", `${file}:${n}`, `${message}; confirm nothing from the document (OLE data, selected text or HTML, comments, fields, opened files) or the network reaches it unescaped - script there holds the plugin API`);
    }
    for (const [n, message] of dynamic) {
      add("warning", "dynamic-code", `${file}:${n}`, message);
    }
    // Code the script itself fetches from another host: the same gap as a remote <script>.
    for (const m of code.matchAll(REMOTE_FETCH)) {
      if (OWN_HOST.test(m[1]) || /\bintegrity\s*:/.test(m[2])) continue;
      add("warning", "remote-code-integrity", at(m.index), `fetch("${m[1]}") runs code its host can change without review; ${SHIP_IT}, or pass { integrity: "sha384-..." } to fetch`);
    }
    if (!/\.integrity\s*=/.test(code)) {
      for (const m of code.matchAll(REMOTE_SCRIPT_SRC)) {
        if (OWN_HOST.test(m[1])) continue;
        add("warning", "remote-code-integrity", at(m.index), `a script element loads "${m[1]}" with no integrity; ${SHIP_IT}, or set its integrity and crossorigin = "anonymous" before src`);
      }
    }
    for (const m of code.matchAll(REMOTE_UNPINNABLE)) {
      if (OWN_HOST.test(m[2])) continue;
      add("warning", "remote-code-unpinnable", at(m.index), `${m[1].replace(/\s+/g, " ")}("${m[2]}") takes no integrity hash, so code from that host can change without review; ${SHIP_IT}`);
    }
    // Camera, microphone and screen: an editor that reads "mediaAccess" delegates to the plugin's
    // frames only the features it lists, and a frame the plugin nests gets at most what its own has.
    const mediaReported = new Set();
    const needMedia = (index, what, wanted, either = false) => {
      const absent = wanted.filter((f) => !media.has(f));
      if (!absent.length || (either && absent.length < wanted.length) || inComment(index) || mediaReported.has(what)) return;
      mediaReported.add(what);
      add("warning", "media-undeclared", at(index), `${what} needs ${absent.map((f) => `"${f}"`).join(either ? " or " : " and ")} in config.json "mediaAccess": an editor that reads the field gives the plugin's frame only the features listed there, so the browser refuses with NotAllowedError`);
    };
    for (const m of code.matchAll(/\.\s*getUserMedia\s*\(/g)) needMedia(m.index, "getUserMedia()", ["camera", "microphone"], true);
    for (const m of code.matchAll(/\.\s*getDisplayMedia\s*\(/g)) needMedia(m.index, "getDisplayMedia()", ["display-capture"]);
    for (const m of code.matchAll(/\bnew\s+(?:window\s*\.\s*)?(?:webkit)?SpeechRecognition\s*\(/g)) needMedia(m.index, "SpeechRecognition", ["microphone"]);
    for (const m of code.matchAll(FRAME_ALLOW)) {
      const features = (m[1] ?? m[2] ?? m[3]).split(/[;,]/).map((f) => f.trim().split(/\s+/)[0]).filter((f) => MEDIA_FEATURES.includes(f));
      if (features.length) needMedia(m.index, `a nested frame allowed ${features.map((f) => `"${f}"`).join(", ")}`, features);
    }
    // GeoGebra runs a .ggb file's JavaScript unless told not to; useBrowserForJS: false says "run it".
    for (const m of code.matchAll(/\bnew\s+(?:window\s*\.\s*)?GGBApplet\s*\(/g)) {
      if (/\bdisableJavaScript\s*:\s*true\b/.test(code) && !/\buseBrowserForJS\s*:\s*false\b/.test(code)) continue;
      add("warning", "engine-scripts", at(m.index), `GeoGebra applet without disableJavaScript: true${/\buseBrowserForJS\s*:\s*false\b/.test(code) ? " (and useBrowserForJS: false runs the file's ggbOnInit and object scripts)" : ""} - a construction from the document runs its JavaScript in the plugin's frame`);
    }
  }

  return out;
}

/** `code` with every string literal's contents blanked, so brackets and ";" inside them are not read. */
const blankStrings = (code) => code.replace(STRING_LITERAL, (s) => s[0] + " ".repeat(s.length - 2) + s[0]);

/**
 * The value of the statement that starts at `start`: up to a ";" or a line end outside a string
 * literal, or across lines while it ends in "+" or an open call (`tr(\n "..."\n)`).
 */
function statementValue(code, start) {
  const rest = code.slice(start);
  const blanked = blankStrings(rest);
  let end = 0, depth = 0;
  for (; end < blanked.length; end++) {
    const ch = blanked[end];
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === ";" && depth <= 0) break;
    else if (ch === "\n" && depth <= 0 && !/\+\s*$/.test(blanked.slice(0, end))) break;
  }
  return rest.slice(0, end);
}

/** The first argument of the call whose "(" ends just before `start`, trimmed. */
function firstArgument(code, start) {
  const rest = code.slice(start);
  const blanked = blankStrings(rest);
  let end = 0, depth = 0;
  for (; end < blanked.length; end++) {
    const ch = blanked[end];
    if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) { if (depth === 0) break; depth--; }
    else if (ch === "," && depth === 0) break;
  }
  return rest.slice(0, end).trim();
}

/**
 * Whether an index of `code` runs later than the script's load: inside a function body that is not
 * invoked on the spot (an IIFE wrapper runs at load), or after an arrow on the same statement.
 * A heuristic over the source with strings and comments blanked; regex literals are not parsed.
 * @returns {(index: number) => boolean}
 */
function deferredRanges(code) {
  const blank = (s) => s.replace(/[^\n]/g, " ");
  const text = code
    .replace(STRING_LITERAL, (s) => s[0] + " ".repeat(Math.max(0, s.length - 2)) + s[s.length - 1])
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/\/\/[^\n]*/g, blank);
  const ranges = [];
  const stack = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "{") {
      const before = text.slice(0, i).trimEnd();
      let fn = before.endsWith("=>");
      if (!fn && before.endsWith(")")) {
        let depth = 0, j = before.length - 1;
        for (; j >= 0; j--) {
          if (before[j] === ")") depth++;
          else if (before[j] === "(" && --depth === 0) break;
        }
        fn = !/\b(if|for|while|switch|catch|with)\s*$/.test(before.slice(0, Math.max(0, j)));
      }
      stack.push({ start: i, fn });
    } else if (text[i] === "}" && stack.length) {
      const { start, fn } = stack.pop();
      const iife = /^\s*(\)\s*)?(\(|\.\s*(call|apply)\s*\()/.test(text.slice(i + 1, i + 40));
      if (fn && !iife) ranges.push([start, i]);
    }
  }
  return (index) => {
    if (ranges.some(([a, b]) => a < index && index < b)) return true;
    const statement = text.slice(0, index).split(/[;{}]/).pop();
    return statement.includes("=>");
  };
}

// A page or icon path as the editor fetches it: a cache-busting ?query or #hash names no file.
const filePart = (rel) => rel.replace(/[?#].*$/, "");

/**
 * Local scripts the plugin's pages load, minus libraries; `main` when a page a variation names loads it.
 * @returns {{ file: string, main: boolean }[]}
 */
function pluginScripts(dir, mainPages) {
  const found = new Map();
  for (const page of walk(dir).filter((f) => f.endsWith(".html"))) {
    for (const src of scriptSources(readFileSync(path.join(dir, page), "utf8"))) {
      if (/^(https?:)?\/\//.test(src) || src.startsWith("data:")) continue;
      const rel = path.posix.normalize(path.posix.join(path.posix.dirname(page), src.split(/[?#]/)[0]));
      if (rel.startsWith("..") || LIBRARY_PATH.test(rel) || !/\.m?js$/.test(rel)) continue;
      const abs = path.join(dir, rel);
      if (existsSync(abs) && statSync(abs).size <= 300 * 1024) found.set(rel, found.get(rel) || mainPages.has(page));
    }
  }
  return [...found].sort(([a], [b]) => a.localeCompare(b)).map(([file, main]) => ({ file, main }));
}

function scriptSources(html) {
  return [...html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1].replace(/\\\//g, "/"));
}

function walk(dir, prefix = "") {
  const out = [];
  for (const entry of readdirSync(path.join(dir, prefix), { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walk(dir, rel));
    else out.push(rel);
  }
  return out;
}

/** Every icon path in `icons`/`icons2`; string templates expanded the way the editor expands them. */
function iconPaths(value, where) {
  const out = [];
  const visit = (node, at) => {
    if (typeof node === "string") for (const file of expandIconTemplate(node)) out.push([at, file]);
    else if (Array.isArray(node)) node.forEach((item, i) => visit(item, `${at}[${i}]`));
    else if (node && typeof node === "object") {
      for (const [key, item] of Object.entries(node)) if (key !== "style" && key !== "theme") visit(item, /^\w+$/.test(key) ? `${at}.${key}` : `${at}["${key}"]`);
    }
  };
  visit(value, where);
  return out;
}

/**
 * `resources/%theme-type%(light|dark)/icon%scale%(default).%extension%(png)` -> the files it stands
 * for: each `%name%(a|b)` takes every value, `default` scales are 100-200%, 100% adds nothing and
 * the others `@1.25x`..., the `normal` state adds nothing and the others `_hover`. A `*` scale names
 * no single file.
 */
export function expandIconTemplate(template) {
  if (!template.includes("%")) return [template];
  const param = (name, fallback) => {
    const m = new RegExp(`%${name}%\\(([^)]*)\\)`).exec(template);
    return m ? { token: m[0], at: m.index, values: m[1].split("|") } : { token: "", at: -1, values: fallback };
  };
  const themeName = param("theme-name", [""]);
  const themeType = param("theme-type", [""]);
  const state = param("state", ["normal"]);
  const scale = param("scale", ["100"]);
  const extension = param("extension", []);
  const scales = scale.values.flatMap((v) => (v === "default" ? ["100", "125", "150", "175", "200"] : [v.replace(/%$/, "")]));
  const raster = extension.values.filter((v) => v !== "svg");
  const ext = raster.length ? raster[raster.length - 1] : extension.values.includes("svg") ? "svg" : "";
  const scaleBase = scale.at > 0 && template[scale.at - 1] === "/" ? "icon" : "";
  const out = [];
  for (const name of themeName.values) {
    for (const type of themeType.values) {
      for (const s of scales) {
        if (s === "*" || s === "") continue;
        const n = Number.parseInt(s, 10);
        const suffix = n === 100 ? "" : `@${String(n / 100).replace(/0+$/, "").replace(/\.$/, "")}x`;
        let url = template;
        if (themeName.token) url = url.split(themeName.token).join(name);
        if (themeType.token) url = url.split(themeType.token).join(type);
        if (scale.token) url = url.split(scale.token).join(scaleBase + suffix);
        if (extension.token) url = url.split(extension.token).join(ext);
        for (const st of state.values) {
          if (!state.token) out.push(url);
          else if (st === "normal") out.push(url.replace(state.token, "").replace("//", "/"));
          else out.push(url.replace(state.token, `_${st}`));
        }
      }
    }
  }
  return [...new Set(out)];
}

/**
 * Which theme has toolbar icons at which scale, from `icons2` (objects or templates) and an `icons`
 * template. A plain `icons` array is the legacy light set and counts for nothing here.
 * @returns {Map<string, Set<string>>}
 */
function iconCoverage(v) {
  const coverage = new Map([["light", new Set()], ["dark", new Set()]]);
  const addScales = (themes, scales) => {
    for (const t of themes) for (const s of scales) coverage.get(t)?.add(s);
  };
  // A vector icon serves every scale, so an SVG counts for all of them.
  const isSvg = (p) => typeof p === "string" && /\.svg$|%extension%\([^)]*\bsvg\b/i.test(p);
  const fromTemplate = (template) => {
    const values = (name) => new RegExp(`%${name}%\\(([^)]*)\\)`).exec(template)?.[1].split("|");
    const themes = values("theme-type") ?? ["light", "dark"];
    const raw = values("scale") ?? (isSvg(template) ? ["*"] : ["100"]);
    const scales = raw.flatMap((s) => (s === "default" || s === "*" || isSvg(template) ? SCALES : [`${s.replace(/%$/, "")}%`]));
    addScales(themes, scales);
  };
  if (typeof v.icons === "string") fromTemplate(v.icons);
  for (const entry of Array.isArray(v.icons2) ? v.icons2 : []) {
    if (typeof entry === "string") fromTemplate(entry);
    else if (entry && typeof entry === "object") {
      const themes = entry.style ? [entry.style] : ["light", "dark"];
      const sets = Object.entries(entry).filter(([k, val]) => (k === "default" || SCALES.includes(k)) && val?.normal);
      const scales = sets.some(([k, val]) => k === "default" || isSvg(val.normal)) ? SCALES : sets.map(([k]) => k);
      addScales(themes, scales);
    }
  }
  return coverage;
}

/** The file name a scale uses: icon.png at 100%, icon@1.25x.png and so on. */
function scaleFile(scale) {
  const n = Number.parseInt(scale, 10);
  return n === 100 ? "icon.png" : `icon@${String(n / 100).replace(/0+$/, "").replace(/\.$/, "")}x.png`;
}

/** "; did you mean X?" for a known name that differs only in case. */
function hint(key, known) {
  const match = [...known].find((k) => k.toLowerCase() === key.toLowerCase());
  return match ? `; did you mean "${match}"?` : "";
}

function compareVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir || dir.startsWith("--")) {
    console.error("usage: node validate-plugin.mjs <plugin-dir> [--json]");
    process.exit(2);
  }
  const findings = validatePlugin(path.resolve(dir));
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(findings, null, 2));
  } else if (!findings.length) {
    console.log("ok: no findings");
  } else {
    const order = { error: 0, warning: 1, marketplace: 2 };
    for (const f of findings.sort((a, b) => order[a.level] - order[b.level])) console.log(`${f.level.padEnd(11)} ${f.where}: ${f.message}`);
  }
  process.exit(findings.some((f) => f.level === "error") ? 1 : 0);
}
