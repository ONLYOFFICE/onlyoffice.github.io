# config.json

Every field is described on [Configuration](https://api.onlyoffice.com/docs/plugins/configuration.md) and typed by the schema [`config.schema.json`](https://raw.githubusercontent.com/ONLYOFFICE/doceditor-plugin-types/master/schemas/config.schema.json). This page is what those leave implicit: which fields decide where the plugin appears, from which editor version, and what the marketplace adds on top.

Point the file at the schema so the editor completes and checks it while it is written:

```json
{
  "$schema": "https://raw.githubusercontent.com/ONLYOFFICE/doceditor-plugin-types/master/schemas/config.schema.json",
  "name": "Signature block"
}
```

The editor reads `config.json` field by field and ignores `$schema`.

## Where the plugin appears: the kind

A variation's kind is `"type"` ([Types](https://api.onlyoffice.com/docs/plugins/configuration/types.md)): read from 7.5.0 for `"panel"`, `"window"` and `"system"`, from 8.1.0 for `"panelRight"` and `"background"`. Older editors ignore `"type"` and derive the kind from three flags, so write both:

| Kind | `"type"` | `isVisual` | `isInsideMode` | `isModal` | Lowest editor |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Left side panel | `"panel"` | `true` | `true` | `false` | any |
| Modal window with buttons | `"window"` | `true` | `false` | `true` | any |
| Right side panel | `"panelRight"` | `true` | `true` | `false` | **8.1.0** |
| No UI, runs alongside the editor | `"background"` | `false` | `false` | `false` | **8.1.0** |

Without `"type"`, an editor reads `isSystem: true` as a system plugin, `isVisual: true` as a panel or window (by `isInsideMode`), and anything else as an invisible plugin - so a background plugin on 8.0 silently becomes "invisible", and a right panel becomes a left one. Set `minVersion` to `"8.1.0"` or later for the two kinds that need it.

A variation with neither `"type"` nor `isVisual` is started as an invisible plugin with no window: that is the usual reason a plugin "installs but shows nothing".

## Several kinds in one plugin

Variations are not separate plugins; variation `0` decides how the plugin starts (seen in Desktop 10.0):

- **Variation `0` is a panel or window:** the plugin gets a Plugins-tab button that opens it. Every later variation becomes an entry in that button's dropdown, started only when the user picks it - a later `background` variation never starts by itself and is not listed under **Plugins > Background plugins**.
- **Variation `0` is `background`:** the editor starts it with the document and lists it under **Background plugins**, and the plugin gets no Plugins-tab button at all.

So "a panel, also opened from a context-menu item" - an item must exist before the user opens anything ([menus.md](menus.md)) - is one `background` variation that:

1. adds its own button to the Plugins tab: `AddToolbarMenuItem` with the tab `id: "plugins"` puts items on the editor's own Plugins tab ([menus.md](menus.md#toolbar));
2. answers `onContextMenuShow` with its item;
3. opens the panel from either click as a window of type `"panel"`:

```js
const panel = new window.Asc.PluginWindow();
panel.show({
  url: "index.html", description: "Our panel", type: "panel",
  isVisual: true, isInsideMode: true, isModal: false,
  EditorsSupport: ["word"], icons: "resources/%theme-type%(light|dark)/icon%scale%(default).%extension%(png)", buttons: []
});
```

with `"events": ["onContextMenuShow", "onContextMenuClick", "onToolbarMenuClick"]` in the variation. The panel is then a window of the background plugin, which changes how it gets commands, events and the theme: [runtime.md](runtime.md#windows-panels-and-buttons). If the user switches the background plugin off, its button and item go with it - say so in the README.

## Fields that change behaviour quietly

- **`EditorsSupport`** decides in which editors the button exists at all; `"pdf"` is its own value, separate from `"word"`.
- **`initDataType`** (`"text"`, `"html"`, `"ole"`, `"none"`, ...) decides what `init` receives. The `"ole"` variation must be the first one: a double-click on the plugin's object always runs variation `0` ([runtime.md](runtime.md#objects-the-user-edits-again)). With `initOnSelectionChanged: true`, `init` runs again whenever the user finishes a selection - not when the selection is cleared.
- **`events`** lists the events the editor sends to a plugin that registers its handlers with `attachEvent`, `event_<name>` or `attachContextMenuClickEvent`. See [menus.md](menus.md) and [runtime.md](runtime.md).
- **`buttons`** of a `"window"` variation are numbered by position: `Asc.plugin.button(id)` receives `0`, `1`, ... A panel has no buttons; closing it calls `button(-1, windowId)`. Closing the window itself calls nothing from 9.5.0 - see [runtime.md](runtime.md#windows-panels-and-buttons).
- **`isViewer: true`** offers the variation in read-only documents; it is opt-in. The same name on a button (`buttons[].isViewer`) is opt-out.
- **`size`** is the window's initial size; there are no minimum or maximum fields - those go through `ResizeWindow`.
- **`mediaAccess`** (root level) lists what the plugin's frames may use: `"camera"`, `"microphone"`, `"display-capture"` (screen sharing), for example `"mediaAccess": ["microphone"]`. An editor that reads the field delegates only these to the plugin's iframe and its windows, so without it `getUserMedia`, `getDisplayMedia` and speech recognition fail with `NotAllowedError`, and a frame the plugin nests (a video-call service) gets nothing either. List only what the plugin uses: the browser's prompt names the editor's site, not the plugin, and an earlier grant to that site reaches the plugin without a prompt. An editor that does not know the field ignores it. The editor that reads it also sandboxes the plugin's frame: [runtime.md](runtime.md#the-plugins-frame).

## Icons

`icons` and `icons2` name files relative to the plugin folder; every file they name must exist, in every scale and for both themes listed. `icons2` entries are per theme (`"style": "light"` / `"dark"`), per scale (`"100%"` ... `"200%"`, files usually `icon.png`, `icon@1.25x.png` ... `icon@2x.png`). A toolbar icon is 28×28 at `100%` (35, 42, 49, 56 px at the larger scales), as in the marketplace's plugins. A single string such as `resources/%theme-type%(light|dark)/icon%scale%(default).%extension%(png)` is a template the editor expands into that set - the expanded files must exist too. Requirements: [Icons](https://api.onlyoffice.com/docs/plugins/configuration/icons-and-branding.md).

## The page

`url` is the plugin's page, relative to the folder. It must load the plugin runtime from its absolute address, and so must every page the plugin opens with `Asc.PluginWindow`:

```html
<script type="text/javascript" src="https://onlyoffice.github.io/sdkjs-plugins/v1/plugins.js"></script>
<script type="text/javascript" src="https://onlyoffice.github.io/sdkjs-plugins/v1/plugins-ui.js"></script>
<link rel="stylesheet" href="https://onlyoffice.github.io/sdkjs-plugins/v1/plugins.css">
```

Do not write a relative path: the plugin's folder is one level deeper in the marketplace repository (`sdkjs-plugins/content/<name>/`) than in an installed editor (`sdkjs-plugins/<name>/`), so `../v1/plugins.js` works only installed and `../../v1/plugins.js` only in the marketplace. The marketplace's packer (`packer/pack.py`) rewrites the absolute address to `../v1/` when it builds the `.plugin` archives, which is how Desktop gets the runtime without a network.

## Code from other hosts

Everything the plugin executes ships in its folder: its own scripts, libraries, WebAssembly, workers. An author who keeps the sources private ships the build - minified, bundled - and the review reads that build. Code fetched from the author's site or a CDN at run time changes without review, and Desktop without a network does not load it.

When a file must stay on its host - too large for the repository, or its license forbids redistributing it - pin it to the bytes that were reviewed:

```html
<script src="https://cdn.example.com/lib/2.4.1/lib.min.js"
        integrity="sha384-..." crossorigin="anonymous"></script>
```

```js
const wasm = await WebAssembly.instantiateStreaming(
  fetch("https://example.github.io/solver/1.3.0/main.wasm", { integrity: "sha384-..." }), imports);
```

- **An exact version in the address.** `latest`, `@3` or `@3.2`, or an npm CDN path with no version, serves a different file after a release, and its hash then fails.
- **`crossorigin="anonymous"` beside `integrity`.** Without it a file from another host is fetched without CORS, its hash cannot be checked, and the browser refuses it. The host must send `Access-Control-Allow-Origin` (GitHub Pages and the large CDNs do).
- **The hash of the exact file:** `openssl dgst -sha384 -binary lib.min.js | openssl base64 -A`, prefixed with `sha384-`. Every update of that file is then a pull request with a new hash - the same work as shipping it.
- **What takes no hash ships:** `new Worker(url)`, `importScripts`, `import()`, jQuery's `$.getScript` and a script element created in code without `.integrity` set before `src`.
- **A service's loader is not pinned.** YouTube's `iframe_api`, a translation widget or a video-call SDK is the service itself and changes with it. Keep it, name the service and what it receives in the README (below), and expect the review to ask about it.

Stylesheets and fonts from another host are outside this rule: they hold no plugin API. Network requests for data - an API the plugin calls - are not code either.

## What the marketplace adds

What the editor runs without but a marketplace listing needs - see [Submit to marketplace](https://api.onlyoffice.com/docs/plugins/development-workflow/publishing/submit-to-marketplace.md).

In `config.json`:

- `version` (`x.y.z`), `minVersion`, `offered` (the author or organization - the plugin manager shows it as the publisher);
- exactly one variation carries `store` with `background` (`light`/`dark`), `icons` (`light`/`dark` folders) and `screenshots`;
- `guid` in the form `asc.{XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX}`, new for every plugin - a copied guid makes two plugins one in the editor;
- no field the editor does not read - an invented or misspelled one (`isviewer`, a root-level `description`) is silently ignored.

Next to it, files the plugin manager shows:

- **`translations/langs.json`** - the languages the plugin is translated into, for example `["de-DE", "fr-FR"]`, and `[]` for English only. The plugin manager always lists English itself and adds these, so `"en-EN"` need not be in the list; a missing or malformed file leaves the card at English.
- **`README.md`** - written for someone deciding whether to install: what it does, what it needs set up.
- **`CHANGELOG.md`** - what changed in each version, shown before an update.
- **Icons for both themes at every scale** - toolbar icons (`icons2`, light and dark, `100%` to `200%`, or one SVG per theme) and the store icons in the `store.icons` folders (`icon.png` ... `icon@2x.png`, 120×60 at `100%` up to 240×120 at `200%`). Missing dark-theme icons are among the most common review findings; the plugin's page must follow the dark theme as well (SKILL.md, core rules), checked as in [testing.md](testing.md#what-to-check).
- **A third-party service the plugin embeds or calls** (a hosted app, an API) - its terms in the README: who may use it free, what attribution it requires, and that the user's data goes to it. Keep any attribution it requires visible in the plugin.
- **Third-party code** - for every bundled library, its license text (`licenses/<Package>.license`) and a `3rd-Party.txt` listing name, purpose, homepage and license; a plugin's own license must not conflict with the repository's AGPLv3.

The plugin's folder name does not contain `onlyoffice`: it would pass for an official plugin.

In the marketplace repository itself, a new plugin also gets a line in `store/config.json`, under its folder name: that list is what the Plugin Manager shows, and a plugin folder missing from it is never offered. The validator does not read that file.

The editor also runs in the desktop app: a browser-only API (a service worker, some storage and clipboard paths) can work on the web and fail in desktop.
