# The plugin runtime

`plugins.js` gives the page `window.Asc.plugin`. Three channels reach the editor: commands (code run inside the editor against the `Api` object model), methods (named editor operations), and events (the editor calling the plugin). The pages are [How to call commands](https://api.onlyoffice.com/docs/plugins/interacting-with-editors/overview/how-to-call-commands.md), [How to call methods](https://api.onlyoffice.com/docs/plugins/interacting-with-editors/overview/how-to-call-methods.md) and [How to attach events](https://api.onlyoffice.com/docs/plugins/interacting-with-editors/overview/how-to-attach-events.md); below is how each one fails.

## Commands: `callCommand` and `Editor.RunMacro`

`callCommand(func, isClose, isCalc, callback)` builds a string - `Asc.scope` as JSON, then `(func.toString())()` - and the editor evaluates it in its own context.

- **No closure.** A variable, a helper function or an import from the plugin's file is not defined inside `func`. `ReferenceError` there surfaces in the editor's console, not the plugin's.
- **`Asc.scope` is copied when `callCommand` is called.** Assign it immediately before the call. Changing it afterwards, or in an `await` between, changes nothing the command sees. Functions and class instances do not survive `JSON.stringify`.
- **Return plain data.** The callback receives what `func` returns after serialization: strings, numbers, arrays, plain objects. Returning `paragraph` or `Api.GetDocument()` yields `undefined`.
- **Getters return direct formatting.** `GetFontSize()` and similar return `null` where the value is inherited from a paragraph or table style, and some properties have no getter (table cell margins, `gridSpan`, vertical merge). An object's `ToJSON()` carries them, with the style chain in `styles` - read them there instead of guessing a default. Layout values (`ApiTableRow.GetHeight`) come from the last recalculation: read them in a separate command after the one that changed the document.
- **One in flight.** `callCommand` keeps one callback slot. A second call made before the first callback fires replaces it - the first result is lost or delivered to the second handler. Chain the calls or queue them:

```js
let busy = Promise.resolve();
function runCommand(scope, fn) {
  busy = busy.then(() => new Promise((resolve) => {
    window.Asc.scope = scope;                 // copied right now, by this call
    window.Asc.plugin.callCommand(fn, false, true, resolve);
  }));
  return busy;
}
```

- **The `Api` differs per editor.** `Api.GetDocument()` exists in the document editor, `Api.GetActiveSheet()` in the spreadsheet editor, `Api.GetPresentation()` in presentations. A plugin for several editors branches on `window.Asc.plugin.info.editorType` before calling into `Api`.

On 10.0 and later, `Editor.RunMacro(fn, ...args)` passes `args` to `fn` and returns a Promise of its result - no `Asc.scope`, no callback; an exception inside `fn` rejects the Promise. The rules on closures and plain-data results are the same. **So is the single slot:** `RunMacro` builds a command and sends it through `callCommand`, so two `RunMacro` calls in flight swap or lose results exactly like two `callCommand` calls - `await` each before the next, or put them through the same queue. The slot is the plugin's, shared by every window it opens with `Asc.PluginWindow`: a queue per page does not help, commands sent from a window and from the plugin at once lose their results and the Promises never settle - see [Windows, panels and buttons](#windows-panels-and-buttons). Use it when `minVersion` is `10.0.0` or later; otherwise `callCommand`.

## Methods: `Editor.<Name>` and `executeMethod`

`executeMethod(name, args, callback)` calls a named editor operation (`GetSelectedText`, `PasteHtml`, `AddContextMenuItem`, ...). `args` is always an array - one array argument is `[[...]]` only when the method's single parameter is itself an array. Calls made while one is pending are queued by the runtime. On 10.0 and later the same methods are `Editor.<Name>(...args)`, returning a Promise.

A name that is not a method of that editor does nothing, and its callback still fires - with `undefined`, exactly like a method that returns nothing. No error says the name was wrong: check it against the types or the editor's method list on the docs site.

Text insertion that works in every editor: `PasteText` / `PasteHtml`. The PDF editor blocks `InputText`; `PasteHtml` with the text HTML-escaped keeps the surrounding font (9.0 and later). An object the plugin can open again goes in with `AddOleObject` - next section.

## Objects the user edits again

A plugin that inserts something the user later double-clicks to change - a chart, a drawing, a construction - inserts it as an OLE object: a picture shown in the document plus a data string that only the plugin reads.

- **Insert:** `executeMethod("AddOleObject", [{ guid: Asc.plugin.info.guid, data, imgSrc, width, height, widthPix, heightPix }], callback)`. `width`/`height` are in millimetres, `widthPix`/`heightPix` the picture's pixels; `imgSrc` may be a `data:image/png;base64,...` URL. The callback comes after the picture has loaded.
- **Edit:** `executeMethod("EditOleObject", [{ objectId: Asc.plugin.info.objectId, data, imgSrc, width, height, widthPix, heightPix }], callback)` replaces the object in place. Its callback can come before the new picture shows.
- **The double-click runs the first variation.** The editor starts variation `0` of the plugin whose `guid` is on the object (sdkjs `OleObject.js`, `asc_pluginRun(guid, 0, ...)`), whatever variation inserted it. That variation needs `initDataType: "ole"`; `init(data)` then receives the object's data string, and `Asc.plugin.info.objectId`, `width`, `height` are set.
- **New or edit:** on a new insertion `info.objectId` is missing in the document editor and `null` in the spreadsheet and presentation editors (10.0). Test for both, not only `undefined`.
- **Not in the PDF editor:** `AddOleObject`/`EditOleObject` return without doing anything there (sdkjs `apiBase.js`, `isPdfEditor()`), so leave `"pdf"` out of that variation's `EditorsSupport`.
- `isUpdateOleOnResize: true` in the variation re-runs the plugin without a window, with `info.resize`, every time the object is resized - only for a plugin that can redraw the picture with no user present.
- The data string comes from whoever authored the document: parse it as untrusted input (SKILL.md, core rules).
- **Do not copy the OLE example on the [Asc.plugin](https://api.onlyoffice.com/docs/plugins/interacting-with-editors/overview/asc-plugin.md) page.** It builds `Api.asc_addOleObject(...)`/`asc_editOleObject` into a `callCommand` string - editor internals, not plugin API. Use the two methods above.
- Reading objects back: `GetAllOleObjects` in the document editor returns `Data`, `ApplicationId` (the guid), `InternalId` (the object id), `Width`, `Height` - not the `data`/`guid`/`objectId` names used for inserting. In the other editors, read them in a command: `Api.GetActiveSheet().GetAllOleObjects()`, the slide's `GetAllDrawings()`.

## Events

| Registered with | Handler stored as | The editor sends it when |
| :--- | :--- | :--- |
| `attachEditorEvent(name, fn)` | `event_<name>` | always - this call also tells the editor the plugin listens |
| `attachEvent(name, fn)` | `onEvent` dispatch | only if `name` is in the variation's `"events"` |
| `Asc.plugin.event_<name> = fn` | `event_<name>` | only if `name` is in the variation's `"events"` |

Use `attachEditorEvent` for editor events (`onTargetPositionChanged`, `onAddComment`, `onParagraphText`, ...) unless the event is listed in `"events"` anyway.

**Register in `init`.** `attachEditorEvent` sends the editor `{ guid: Asc.plugin.guid, type: "attachEvent", name }` at the moment it is called. `plugins.js` sets `Asc.plugin.guid` from `config.json`, which it fetches in `window.onload`; called at the top level of a script, or in `DOMContentLoaded`, the call goes out with an empty guid, the editor drops it, and the handler never runs - no error anywhere. Call it in `init`:

```js
window.Asc.plugin.init = function () {
  window.Asc.plugin.attachEditorEvent("onTargetPositionChanged", refresh);
};
``` Context-menu and toolbar clicks have their own routing - [menus.md](menus.md).

All of this is the plugin's own page. A window opened with `Asc.PluginWindow` receives no editor event, `attachEditorEvent` in it included, and no theme switch; the plugin forwards them (next section).

`Asc.plugin.onEnableMouseEvent` is replaced by the runtime before `init`; assign it inside `init` and call the original from it.

## Windows, panels and buttons

- `Asc.plugin.button(id, windowId)` receives the position of the clicked button from the variation's `buttons` (`0`, `1`, ...), or `-1` for a close:
  - **a panel's close** arrives as `button(-1, windowId)`, and the panel stays open until the plugin closes itself;
  - **a window opened with `new Asc.PluginWindow()`** arrives as `button(-1, windowId)` with that window's `id` - close that window, not the plugin. Keep the windows you open by `id` to tell this from the panel's close;
  - **the plugin's own modal window**: from 9.5.0 its close does not reach `button` - the runtime closes the plugin, so cleanup placed under `-1` never runs there. Earlier versions call `button(-1)`.
- The plugin closes when it asks to: `executeCommand("close", "")`, or `callCommand(func, true)`, whose second argument `isClose` sends the command and closes the plugin in one step; with `false` the window stays open for the next command. Close after the command whose result you need has called back, not before. Without a `button` handler, every button and close closes the plugin.
- A window opened from a plugin (`new Asc.PluginWindow()`, then `show(variation)`) is a separate page with its own `plugins.js`, of any visual kind: `type: "window"` for a modal one, `type: "panel"` for a docked panel ([config.md](config.md#several-kinds-in-one-plugin)). In it `Asc.plugin.windowID` is set (its frame URL carries `windowID=`). It talks to the plugin through messages, not shared variables: the window sends with `Asc.plugin.sendToPlugin(name, data)`, the plugin hears it with `panel.attachEvent(name, fn)`; the plugin sends with `panel.command(name, data)`, the window hears it with `Asc.plugin.attachEvent(name, fn)`.
- **What the editor sends reaches the plugin, not the window.** Editor events (`onTargetPositionChanged`, `onAddComment`, ...) and `onThemeChanged` arrive in the plugin's page only; the window starts in the current theme and then misses every switch. Forward them:

```js
// In the plugin that opened the window
plugin.attachEditorEvent("onTargetPositionChanged", () => panel.command("ourCursorMoved", {}));
plugin.onThemeChanged = (theme) => { plugin.onThemeChangedBase(theme); panel.command("ourTheme", theme); };

// In the window
window.Asc.plugin.attachEvent("ourCursorMoved", refresh);
window.Asc.plugin.attachEvent("ourTheme", (theme) => { window.Asc.plugin.theme = theme; window.Asc.plugin.onThemeChanged(theme); });
```

- **Commands from one page only.** The window and the plugin share the plugin's one command slot ([Commands](#commands-callcommand-and-editorrunmacro)); two commands from both pages at once hang. Let the window ask and the plugin run every command through its own queue:

```js
// In the window: request by name, resolve on the answer
window.Asc.plugin.sendToPlugin("ourRun", { id, name: "readTable", args: [] });
window.Asc.plugin.attachEvent("ourResult", (msg) => pending[msg.id](msg.result));

// In the plugin: run it with the same queue its own commands use
panel.attachEvent("ourRun", (msg) => runCommand(commands[msg.name], msg.args)
  .then((result) => panel.command("ourResult", { id: msg.id, result })));
```

  Name the messages yourself (`ourRun`, not `on...`): the window's `Asc.plugin.attachEvent` hears the plugin, and nothing has to be listed in `"events"` for it.
- `executeMethod("ResizeWindow", [windowId, [width, height], [minWidth, minHeight], [maxWidth, maxHeight]])` resizes a modal window opened with `Asc.PluginWindow` (`windowId` is its `id`); with the third and fourth arguments the user can resize it too, `0` in the maximum meaning no limit. The size is the inner size, the limits are the outer size.

## The plugin's frame

The editor that reads `"mediaAccess"` ([config.md](config.md#fields-that-change-behaviour-quietly)) also sandboxes the frame of a panel or window plugin and of each window opened with `Asc.PluginWindow`: `sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads allow-modals"`. A background plugin's frame comes from sdkjs and is not sandboxed; it is not given camera, microphone or screen either (`allow="autoplay"` only). In a sandboxed frame:

- **Whatever the frame opens inherits the sandbox.** There is no `allow-popups-to-escape-sandbox`, so a page from `window.open` or `<a target="_blank">` runs under the same flags, and so does every frame the plugin nests. A sign-in or payment page opened in a popup must work under them: test it in that editor.
- **The editor's tab cannot be navigated.** `top.location = ...` and links with `target="_top"` or `"_parent"` are blocked (no `allow-top-navigation`); the console says the frame is sandboxed. Open a new window instead.
- **`document.requestStorageAccess()` rejects** (no `allow-storage-access-by-user-activation`): a service in a nested frame that needs its own cookies where third-party cookies are blocked cannot ask for them. Sign in through a popup, or pass a token.
- **Pointer lock and the Presentation API fail** (`requestPointerLock` in a 3D viewer or a game).
- Still allowed: scripts, the plugin's own origin and its storage, forms, popups, downloads, `alert`/`confirm`/`prompt` and `print()`.
