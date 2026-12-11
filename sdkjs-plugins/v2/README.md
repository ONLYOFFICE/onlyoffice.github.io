# Plugin UI v2

Ready-made components that look like the editor's own panels and follow its theme. Optional: a plugin may use its own UI instead.

Supported: Chromium 109 and newer (Desktop Editors 8.0+) and the web editors. ES modules and CSS, no build step.

## Connecting

```html
<script src="https://onlyoffice.github.io/sdkjs-plugins/v1/plugins.js"></script>
<link rel="stylesheet" href="https://onlyoffice.github.io/sdkjs-plugins/v2/oo-ui.css">
<script type="module" src="https://onlyoffice.github.io/sdkjs-plugins/v2/oo-ui.js"></script>
```

`oo-ui.js` applies the editor's theme and defines every component. `plugins.js` stays a plain script before it. Do not load `v1/plugins.css` or `v1/plugins-ui.js` on the same page. `oo-ui.css` holds the styles of every component, so the page looks right before and without the modules.

Put `class="oo-ui"` on `<body>` for the panel background, text color and font.

The editor puts a plugin's window into an iframe with `scrolling="no"`: the window does not scroll, neither with the wheel nor with a scrollbar. A page taller than the window scrolls a container of its own, for example `<body>`:

```css
html { height: 100%; overflow: hidden; }
body { box-sizing: border-box; height: 100%; overflow: auto; }
```

### From the plugin's code

The plugin's own code is a module too, and imports what it needs. An import map gives v2 a short name:

```html
<script type="importmap">
{ "imports": { "oo-ui/": "https://onlyoffice.github.io/sdkjs-plugins/v2/" } }
</script>
<script type="module" src="scripts/code.js"></script>
```

```js
// scripts/code.js
import { createMessage } from "oo-ui/oo-ui.js";

window.Asc.plugin.init = function () {
    document.body.prepend(createMessage({ kind: "info", text: "Connected." }));
};
```

The import map goes before every module of the page. Without it, the full address works the same: `import { createMessage } from "https://onlyoffice.github.io/sdkjs-plugins/v2/oo-ui.js"`.

A module runs once the page is read, before `DOMContentLoaded`. `plugins.js` starts the plugin later, on `load`, so `Asc.plugin.init` set in a module is in time.

A plain script that cannot be a module finds the same exports on `window.OOUI`, such as `OOUI.createMessage()`. They are there once `oo-ui.js` has run: in `Asc.plugin.init` and after `DOMContentLoaded`.

### Only some components

Each component is a module of its own that loads what it needs, so `oo-select.js` alone gives a working `<oo-select>`. A page with one or two kinds of components may load their modules instead of `oo-ui.js`:

| Module | What it gives |
| :--- | :--- |
| `oo-select.js` | `<oo-select>`, with a list or a tree |
| `oo-list.js` | `<oo-list>` |
| `oo-tree.js` | `<oo-tree>`, and `Tree`, the same tree on any element |
| `oo-tabs.js` | `<oo-tabs>` |
| `oo-tooltip.js` | `<oo-tooltip>` |
| `oo-number.js` | `<oo-number>` |
| `oo-message.js` | closing of messages, `createMessage()`, `closeMessage()` |
| `oo-theme.js` | the theme, `applyTheme()`; every module above loads it |
| `oo-popup.js` | `Popup`: a panel next to a control, closed by a click outside, Escape and Tab |
| `oo-listbox.js` | `Listbox`: a list of options with the keyboard |
| `oo-check-tree.js` | `CheckTree`: the marks of a tree of checkboxes, without DOM |
| `oo-placement.js` | `computePlacement()`, `onLayoutChange()`: where to put a panel next to a control |

Button, input, checkbox, radio, toggle, search field and loader are CSS only and need no module. `oo-ui.js` exports everything in the table; the custom elements' classes are exported as `SelectElement`, `ListElement`, `TreeElement`, `TabsElement`, `TooltipElement` and `NumberElement`.

### In the plugin's archive

The editors ship v1 but not v2. So `packer/pack.py` handles v2 itself when it builds the `.plugin` archive for a release.

What the packer does:
- puts a copy of v2 into the archive's `oo-ui-v2/` folder, without `tests/` and `README.md`;
- rewrites the links in the plugin's pages and modules to point at that copy;
- this way the installed plugin works without the network.

What the packer rewrites:
- `https://onlyoffice.github.io/sdkjs-plugins/v2/…` anywhere in an `.html` file: in `src` and `href`, in an import map, in an inline module;
- the same address in the imports of the plugin's `.js` and `.mjs` files: `import … from`, `export … from`, `import "…"` and `import("…")`;
- a relative path into this repository's `sdkjs-plugins/v2`, in `src` and `href` and in those imports.

The new links start with `./` or `../`, as modules and import maps need. The address in other places of a script, such as `fetch()`, is left as it is.

A plugin is not packed when:
- it names a file or a folder that v2 does not have;
- it has its own `oo-ui-v2` folder.

## Theme

`oo-theme.js`, which every module of v2 loads, copies every color of `Asc.plugin.theme` onto `<html>` as a custom property named like the editor's color: `--background-normal`, `--background-toolbar`, `--text-normal`, `--text-secondary`, `--border-regular-control`, `--border-control-focus`, `--highlight-button-hover`, `--highlight-button-pressed` and the rest. It does this at start and on every theme change, also when the plugin sets its own `Asc.plugin.onThemeChanged`.

`<html>` also gets `data-oo-theme` (the theme id, such as `theme-dark`) and `data-oo-theme-type` (`light` or `dark`). After each change the document receives an `oo-themechange` event with the theme object in `detail`.

Use the same properties in the plugin's own CSS:

```css
.my-list { border: 1px solid var(--border-divider); color: var(--text-secondary); }
```

Until the theme arrives, `oo-ui.css` uses the editor's Light colors, or Dark ones when the system is dark.

Sizes are not sent to plugins. They are `--oo-*` properties with the values of the classic themes; the Modern themes (`theme-white`, `theme-night`) get their own sizes, radii and font. A custom theme gets the classic sizes.

## High contrast, less motion

In a Windows high contrast theme (`forced-colors: active`) the color properties above become the system colors (`Canvas`, `CanvasText`, `Highlight`, `HighlightText`, `GrayText`), so the plugin's own CSS that uses them follows too. What the browser drops in that mode is drawn again: the boxes and marks of checkboxes and radios, the toggle, the slider, the progress bar, the chosen rows, the icons and the spinner. The value of a slider and of a progress bar is `Highlight`. A pressed button and the main action are `Highlight`. The cursor in a list or a tree is outlined, a focused control gets an outline, and a field with an error a dashed border.

When the system asks for less motion (`prefers-reduced-motion: reduce`), carets, toggles and progress bars change without moving, and the spinners and a progress bar without a value go slower.

## Components

All classes go on native elements, so the page works before and without the modules.

### Button

```html
<button type="button" class="oo-btn">Cancel</button>
<button type="button" class="oo-btn" aria-pressed="true">Bold</button>

<!-- dialog footer -->
<button type="button" class="oo-btn oo-btn--dialog oo-btn--primary">OK</button>
<button type="button" class="oo-btn oo-btn--dialog">Cancel</button>
```

| Class | What it changes |
| :--- | :--- |
| `oo-btn` | normal button, 75px minimum width |
| `oo-btn--primary` | the dialog's main action |
| `oo-btn--dialog` | a button in a dialog's footer (OK, Cancel, Apply): bold, 86px minimum width, as in the editor's dialogs. Buttons inside a panel stay without it |
| `oo-btn--small`, `oo-btn--large` | height |
| `oo-btn--auto` | width follows the text |

States: `:hover`, `:focus-visible`, `:active`, `aria-pressed="true"`, `disabled` or `aria-disabled="true"`.

### Input, textarea

```html
<div class="oo-field">
  <label class="oo-field__label" for="name">Name</label>
  <input class="oo-input" id="name" aria-describedby="name-msg" aria-invalid="true">
  <span class="oo-field__error" id="name-msg">Enter a name.</span>
</div>
<textarea class="oo-textarea"></textarea>
```

Error: `aria-invalid="true"` (or the `oo-input--error` class). Also `:hover`, `:focus`, `disabled`, `readonly`. `oo-field__hint` is a neutral message under the field.

A number field gets the step buttons of the editor's spinner from `<oo-number>`:

```html
<oo-number>
  <input class="oo-input" type="number" id="size" min="1" max="72" step="1" value="12">
</oo-number>
```

The buttons step the value by `step` within `min` and `max`, as ↑ and ↓ in the field do; held down, they repeat faster and faster. Each step sends `input` from the input, and letting a button go sends `change`. The buttons are out of the Tab order and hidden from screen readers, and they are off while the input is `disabled` or `readonly`. Without the module the browser's own arrows stay. `nativeInput` is the `<input>` inside.

### Checkbox, radio

```html
<label class="oo-check">
  <input type="checkbox" class="oo-checkbox">
  <span class="oo-check__text">Keep formatting</span>
</label>
<fieldset class="oo-check-group oo-check-group--row">
  <legend class="oo-field__label">Insert as</legend>
  <label class="oo-check"><input type="radio" class="oo-radio" name="as" checked><span class="oo-check__text">Text</span></label>
  <label class="oo-check"><input type="radio" class="oo-radio" name="as"><span class="oo-check__text">Link</span></label>
</fieldset>
```

States: `:checked`, `:indeterminate` (set from JS), `:hover`, `:focus-visible`, `:active`, `disabled`, `aria-invalid="true"`.

### Toggle

```html
<label class="oo-check">
  <input type="checkbox" role="switch" class="oo-toggle" checked>
  <span class="oo-check__text">Update citations on opening</span>
</label>
```

The editor's switcher: a checkbox drawn as a switch. States: `:checked`, `:hover`, `:focus-visible`, `disabled`.

### Slider

```html
<label class="oo-field__label" for="opacity">Opacity</label>
<input type="range" class="oo-range" id="opacity" min="0" max="100" value="60">
```

The editor's slider on the browser's own: the mouse, the keys, `input` and `change` stay as they are. In the Modern themes the line up to the value is blue, also for a value set from code, without a script; the Classic ones draw the whole line in one color, as the editor does. The value grows from the right in RTL. States: `:hover` on the thumb, `:focus-visible` (a ring around the slider), `:active`, `disabled`. Put an `<input type="number">` next to it when the exact value matters.

### Search field

```html
<div class="oo-search">
  <input type="search" class="oo-input" placeholder="Search" aria-label="Search">
</div>
```

A magnifier before the text, and the browser's own clear button while there is text: a click on it or Escape empties the field and sends `input`. Without the wrapper, `<input type="search" class="oo-input">` gets only the clear button.

### Loader

```html
<div class="oo-loader" role="status">
  <span class="oo-loader__spinner"></span>
  <span class="oo-loader__text">Loading…</span>
</div>

<!-- over a positioned box, or over the whole panel when it is a child of <body> -->
<div class="oo-loadmask" hidden>
  <div class="oo-loader oo-loader--large" role="status">…</div>
</div>
```

`oo-loader--large` is the editor's 28px spinner. Inside `oo-loadmask` the loader is drawn as the editor's dark loading box. Show and hide it with `hidden`.

### Progress

```html
<label for="upload">Uploading</label>
<progress class="oo-progress" id="upload" max="100" value="40"></progress>
```

The bar of the editor's upload to a portal: 4px, the value in the accent color. Without `value` a piece of the bar runs along it, for work whose length is not known. Set `value` from code; the bar slides to it.

### Message

```html
<div class="oo-message oo-message--error" role="alert">
  <div class="oo-message__body">
    <div class="oo-message__title">Could not connect</div>
    <div class="oo-message__text">Check the API key.</div>
  </div>
  <button type="button" class="oo-message__close" aria-label="Close"></button>
</div>
```

Kinds: `oo-message--info`, `--success`, `--warning`, `--error`; `oo-message--inline` drops the shadow, for a message inside a form. Use `role="alert"` for errors and `role="status"` for the rest.

The close button needs `oo-message.js`, and is hidden without it. A click hides the message (`hidden`) and sends it a `close` event, which `preventDefault()` cancels. From JS:

```js
import { createMessage, closeMessage } from "oo-ui/oo-ui.js";

const message = createMessage({ kind: "warning", title: "Offline", text: "Changes are kept here.", closeLabel: "Close" });
container.prepend(message);
closeMessage(message);
```

### Tooltip, help button

```html
<oo-tooltip>
  <button type="button" class="oo-btn" title="Insert the citation as a link">Link</button>
</oo-tooltip>

<oo-tooltip>
  <button type="button" class="oo-help" aria-label="Help" title="The key is on the account page."></button>
</oo-tooltip>
```

`<oo-tooltip>` wraps one control and takes its `title`; without the module the browser shows the title. The tooltip appears after the mouse rests on the control for half a second, and at once when the control gets the focus from the keyboard. It goes on Escape, when the mouse leaves and on blur. The control gets `aria-describedby`. A help button (`oo-help`) also opens and closes its tooltip on a click.

`placement` on `<oo-tooltip>` is a side with an optional alignment: `top`, `bottom`, `left` or `right`, alone or with `-start` or `-end`, as `top-start`; `bottom-start` by default. Start and end follow the direction of the page's text. When the tooltip does not fit on its side it goes to the opposite one. Its `text` property changes the text, as does a new `title` on the control; `show()` and `hide()` work from code.

### Tree

```html
<oo-tree checkable aria-label="Collections" style="height: 200px">
  <ul>
    <li data-id="articles">Articles
      <ul><li data-id="a-2024" data-checked>2024</li></ul>
    </li>
    <li data-id="books" data-lazy>Books</li>
  </ul>
</oo-tree>
```

Without the module the nested list is shown. With it the list becomes a tree (roles `tree` and `treeitem`, `aria-expanded`, `aria-checked="mixed"`) in a box like the editor's tree views. On the `<li>`: `data-id`, `data-lazy` (children come from `loadChildren`), `data-checked`, `data-selected`, `data-disabled`.

With `checkable` every item has a checkbox: a branch is checked when all its children are, mixed when some are, and checking it checks the whole branch. Without `checkable` one item is chosen.

The nodes may come from JS instead:

```js
const tree = document.querySelector("oo-tree");
tree.loadChildren = async (node) => fetchCollections(node.id); // [{ id, text, lazy? }]
tree.setNodes([{ id: "articles", text: "Articles", children: [] }, { id: "books", text: "Books", lazy: true }]);
tree.addEventListener("change", () => save(tree.getCheckedIds()));
```

| Property or method of `<oo-tree>` | |
| :--- | :--- |
| `setNodes(nodes)` | replaces the nodes: `{id, text, children?, lazy?, disabled?, data?}` |
| `getNode(id)` | the node: `id`, `text`, `data`, `parent`, `children` (`null` while not loaded); do not change it |
| `getCheckedIds()`, `setCheckedIds(ids)` | a checked branch stands for its subtree, so its children are not listed; `setCheckedIds()` takes the list back |
| `value` | the chosen item's id, without `checkable`; setting it opens the branches around the item |
| `loadChildren` | an async function that gets the node and returns its children; the branch shows a spinner meanwhile |
| `expand(id)`, `collapse(id)` | |
| `filter(query)` | shows the loaded items whose text has every word, with their parents; returns how many matched |

It sends `change` (bubbles) when the user checks or chooses an item. Keys: ↑ ↓ Home End PageUp PageDown move, → opens a branch or goes to its first child, ← closes it or goes to the parent (mirrored in RTL), Space and Enter check or choose, letters jump to the next item starting with them.

Branches that are not loaded are not searched. `CheckTree` from `oo-check-tree.js` holds the marks and works without DOM, also in Node.

### List

```html
<label class="oo-field__label" for="style">Citation style</label>
<oo-list>
  <select id="style" name="style" size="6">
    <option value="apa" selected>APA</option>
    <option value="mla">MLA</option>
  </select>
</oo-list>
```

A list on the page, as the editor's list views. As with `<oo-select>`, the native `<select>` keeps the value and sends `change`; without the module the native list box works. `size` sets how many rows are seen (or set the height of `<oo-list>`), `multiple` gives checkboxes. `value`, `nativeSelect` and `refresh()` work as on `<oo-select>`. Keys: ↑ ↓ Home End PageUp PageDown move, Space and Enter choose, letters jump.

Only text options, with a second line from `title` as in [Select](#select): an item with an icon needs its own markup.

#### Page by page

Search results from a server come a page at a time. The plugin puts the first page in the select, then gives the list `loadMore`: an async function that adds the next options and returns `true` while there may be more.

```js
const list = document.querySelector("oo-list");
let page = await searchItems(query);
addOptions(list.nativeSelect, page.items);
list.loadMore = async () => {
  page = await page.next();
  addOptions(list.nativeSelect, page.items);
  return page.hasNext;
};
```

The list calls it when the user scrolls, turns the wheel or moves with the keys to less than a view from its end; never by itself, as each page may be a request against a rate limit. One call at a time: meanwhile the list has `aria-busy` and a spinner in the row at its end, which is there while more may come. The view and the keyboard's place stay where they are when the options arrive. Until the last page the options have `aria-setsize="-1"`: the size is not known.

The paging ends when the function returns anything but `true`, or throws: the error goes to the console, a message to the user is the plugin's. Setting `loadMore` starts the paging again, also with the same function, as for a new search; a call still running is then not waited for. The function adds the options itself, so a late page of an old search is the plugin's to drop.

`<oo-select>` has no `loadMore`: its search looks through the options it has.

### Tabs

```html
<oo-tabs aria-label="Settings">
  <h3 class="oo-tabs__tab">General</h3>
  <div class="oo-tabs__panel">…</div>
  <h3 class="oo-tabs__tab" data-disabled>Sync</h3>
  <div class="oo-tabs__panel">…</div>
</oo-tabs>
```

Each `oo-tabs__tab` names the `oo-tabs__panel` after it. Without the module every panel is shown under its heading; with it the headings become the editor's tabs (roles `tablist`, `tab`, `tabpanel`) and one panel is shown. `data-selected` on a heading chooses its tab at start, `data-disabled` turns a tab off. `selectedIndex` gets and sets the tab; `change` (bubbles) comes when the user chooses one. Keys: ← → (mirrored in RTL), Home, End.

### Section that opens

```html
<details class="oo-details">
  <summary>Search options</summary>
  …
</details>
```

The search options of the editor's search panel: the tree's caret before the title, pointing to it while closed and down while open. The browser opens and closes it, by a click, Enter or Space; `open` opens it from the start, and `toggle` comes after each change. The content is not moved in: give it the indent it needs.

### Table

```html
<table class="oo-table">
  <thead><tr><th scope="col">Source</th><th scope="col">Pages</th></tr></thead>
  <tbody><tr><td>Smith, 2021</td><td>12-14</td></tr></tbody>
</table>
```

For data to read: the box of the editor's lists and the header of its lists with columns. A `<th scope="row">` in the body is the name of its row, as in a table of properties; a `<caption>` goes above. Rows are not chosen: for that, `<oo-list>`.

### Select

```html
<label class="oo-field__label" for="lang">Language</label>
<oo-select search search-placeholder="Search" empty-text="Nothing found">
  <select id="lang" name="lang">
    <option value="en">English</option>
    <optgroup label="Other">
      <option value="fr">French</option>
    </optgroup>
  </select>
</oo-select>
```

The native `<select>` stays inside and keeps the value. Read `select.value` or `selectedOptions`, listen to its `change` and `input` events (they bubble up to `<oo-select>`), submit it with a form. Without the module the native list works, drawn as a field of the editor.

| Attribute of `<oo-select>` | What it does |
| :--- | :--- |
| `search` | a search field over the list; the options whose text has every typed word stay |
| `search-placeholder` | the search field's placeholder and accessible name; without it the search field has the select's name |
| `empty-text` | shown when the search finds nothing |
| `placeholder` | shown when nothing is chosen (a multiple select, or a single one with no option chosen) |

On the `<select>`: `multiple` gives checkboxes in the list (read when the element starts), `disabled`, `required`, `aria-invalid="true"`, `aria-describedby`, `<label for>` (it names the field and the open list), `<optgroup>`, disabled and `hidden` options. A selected `hidden` option, like `<option value="" hidden selected>Choose a font</option>`, is shown as a placeholder.

An option's `title` becomes a second, quieter line under its text in the list, and its accessible description; the field shows the text alone. Without the module the browser shows the title as a tooltip. The same goes for `<oo-list>`.

```html
<option value="replace" title="Replaces the text with the AI result">Replace</option>
```

| Property or method of `<oo-select>` | |
| :--- | :--- |
| `value` | the select's value; setting it updates the field |
| `nativeSelect` | the `<select>` inside |
| `isOpen`, `open()`, `close()` | the list |
| `refresh()` | shows the select's state again. Rarely needed: the options, the attributes, `select.value`, `selectedIndex`, `option.selected` and a reset of the form are followed without it |

Frameworks bind the `<select>` inside as they would bind it without `<oo-select>`: Angular's `ngModel`, React's `value` and `onChange`, Vue's `v-model`. They set `select.value`, `selectedIndex` or `option.selected`, which the field follows, and they hear the user's choice from the select's `change` and `input`. Angular needs `CUSTOM_ELEMENTS_SCHEMA` for the `oo-*` tags, Vue `compilerOptions.isCustomElement`.

Keys on the field: ↓, ↑, Enter, Space or Alt+↓ open the list. In the list: ↑ ↓ Home End PageUp PageDown move, Enter chooses (toggles in a multiple list), letters jump to the next option starting with them, Escape and Alt+↑ close, Tab closes and moves on. With `search`, the focus goes to the search field and Home and End stay in it.

The list opens under the field, or above it when there is more room there, and is at most 400px high. A click outside, a click in the document and the opening of another list close it.

A long list, such as thousands of citation styles or every font of the editor, opens and scrolls as fast as a short one. Past 200 rows only the rows in view are in the page, and the highlighted one; the list keeps the width of its widest option, and each option tells a screen reader its place (`aria-posinset`, `aria-setsize`). The search finds in all the options. 5 000 options open in about 35 ms in the Desktop Editors. The same goes for `<oo-list>`.

A tree instead of a list:

```html
<span id="col-label">Collections</span>
<oo-select search search-placeholder="Search" empty-text="Nothing found" placeholder="All collections">
  <oo-tree checkable aria-labelledby="col-label"></oo-tree>
</oo-select>
```

The nodes come from the tree's `setNodes()` and `loadChildren`; read them with its `getCheckedIds()` or `value`, listen to its `change`. The field shows the checked items, or the chosen one. A tree with checkboxes stays open while they are checked; a tree without them closes on a choice. The search shows the found items with their parents. In the search field ← and → open and close branches while the field is empty. The `<oo-tree>` gives the field its `aria-label`, `aria-labelledby` and `aria-describedby`; `disabled` goes on `<oo-select>`. The select's `tree` property is the `<oo-tree>`.

`Popup`, `Listbox` and `Tree` can be used on their own; their modules describe them.

## Overriding

The styles sit in the CSS layers `oo.tokens`, `oo.base`, `oo.components`. Any rule of the plugin outside a layer wins over them without `!important`. This also means a plugin's bare `button { … }` changes `.oo-btn`.

## Showcase

`sdkjs-plugins/content/ui-showcase` shows every component and state in the current theme.

## Tests

`CheckTree` in Node, without anything to install:

```sh
node --test sdkjs-plugins/v2/tests/check-tree.test.mjs
```

The keyboard, aria and start-up of every component in a browser, with [Playwright](https://playwright.dev):

```sh
cd sdkjs-plugins/v2/tests
npm install
npx playwright test
```

The tests build their pages themselves and serve the files of v2 from disk: no server and no network. They run in the Chrome or Edge installed in Windows; `OO_BROWSER=chrome` or `edge` chooses one, `OO_BROWSER_PATH` points at any other Chromium build, and `npx playwright install chromium` with `OO_BROWSER=chromium` uses Playwright's own. Playwright cannot drive the Desktop Editors (CEF); `desktop-themes.mjs` covers them below.

| File | What it checks |
| :--- | :--- |
| `select.spec.mjs` | `<oo-select>`: keys, mouse, search, multiple, placeholder, disabled, placement, a choice made from code |
| `tree.spec.mjs` | `<oo-tree>`: levels, marks, keys, lazy loading, filter, RTL; the tree inside `<oo-select>` |
| `list.spec.mjs` | `<oo-list>` |
| `long-list.spec.mjs` | a long `<oo-select>` and `<oo-list>`: only the rows in view in the page, keys, the wheel, search, width, groups |
| `load-more.spec.mjs` | `<oo-list>` page by page: the wheel and the keys ask, one call at a time, the end of the paging, a new search, a failure, a list that grows long |
| `css-components.spec.mjs` | the slider, the progress bar, the section that opens and the table: what they draw, read from the screen, keys and the mouse, RTL |
| `tabs.spec.mjs` | `<oo-tabs>` |
| `number.spec.mjs` | `<oo-number>`: the buttons, holding one down (on Playwright's clock), RTL |
| `tooltip.spec.mjs` | `<oo-tooltip>` and the help button |
| `message.spec.mjs` | closing of messages, `createMessage()` |
| `aria.spec.mjs` | what assistive technology is told: roles, names and states, as ARIA snapshots |
| `system.spec.mjs` | high contrast (forced colors) and less motion |
| `page.spec.mjs` | the theme, the page without modules, `oo-ui.js` and `window.OOUI`, one component's module, a module that runs while the page is read, v2 loaded twice |

A test also fails on any error in the page's console.

### The Desktop Editors' themes

`desktop-themes.mjs` takes screenshots of `content/ui-showcase` in every interface theme of the Desktop Editors, for a person to look through. It needs Node 22 or later and nothing installed.

1. Link the showcase and v2 into Desktop as `content/ui-showcase/README.md` says.
2. Start Desktop in debug mode with a new document:

   ```bat
   "%ProgramFiles%\ONLYOFFICE\DesktopEditors\DesktopEditors.exe" --ascdesktop-support-debug-info --new:word
   ```

3. Run the script:

   ```sh
   cd sdkjs-plugins/v2/tests
   node desktop-themes.mjs
   ```

The script talks to Desktop over the DevTools endpoint of its debug mode, `127.0.0.1:8080`. It opens the showcase if the window is not open yet.

For each theme it takes these screenshots:

- the whole page, in parts;
- the buttons and checkboxes with hover, focus and pressed forced on the elements marked `data-state`;
- an open `<oo-select>` with search;
- an open tree in `<oo-select>`;
- a tooltip.

The screenshots go to `tests/desktop-shots/`; `--out <dir>` sends them elsewhere. `--themes theme-dark,theme-night` limits the run to the themes named.

The run fails when the page does not receive a theme or logs an error. At the end the user's own theme is set again.

To switch themes the script calls web-apps' `Common.UI.Themes.setTheme()`, the same call that **View > Interface theme** makes. This is editor internals: if a later version removes it, switch the theme in that menu by hand.

Close the document without saving when you are done; the save prompt is a native dialog that the script cannot answer.

## Compatibility

Changes inside v2 stay backward compatible: class names, element names, attributes, custom properties and the `oo-themechange` event keep working. An incompatible change goes to v3.

