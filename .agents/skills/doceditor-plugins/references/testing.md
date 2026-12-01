# Running the plugin

The validator reads files; it does not show that a button appears or that a click arrives. To see that, run the plugin in an editor. Official pages: [Developing plugins](https://api.onlyoffice.com/docs/plugins/development-workflow/developing-plugins.md), [Debugging plugins](https://api.onlyoffice.com/docs/plugins/development-workflow/debugging-plugins.md), [Desktop Editors debugging](https://api.onlyoffice.com/docs/desktop-editors/usage-api/debugging.md).

Where the code runs, in either editor:

- The plugin's page runs in an iframe of its own; read its console there. The docs' `iframe_<guid>` is that frame's `id`; a background plugin's frame also has it as its name, while in Desktop 10.0 a panel or window plugin's frame is named `pluginFrameEditor`. Find the frame by its URL (the plugin's folder), which holds for all of them.
- A command sent with `callCommand`/`Editor.RunMacro` runs in `frameEditor`. A breakpoint in the plugin's own file is not hit inside it; put `debugger` in the command's function and open the devtools first.

## Desktop Editors

**Install it as a link.** Then an edit in the plugin folder reaches the editor without copying.

1. In the user's plugin folder, link a folder named after the plugin's `guid` without the `asc.` prefix (`{91EAC419-EF8B-440C-A960-B451C7DF3A37}`) to the plugin's folder. If the plugin was installed before, remove its folder first.

   | OS | User's plugin folder |
   | :--- | :--- |
   | Windows | `%LOCALAPPDATA%\ONLYOFFICE\DesktopEditors\data\sdkjs-plugins\` |
   | macOS | `~/Library/Application Support/asc.onlyoffice.ONLYOFFICE/data/sdkjs-plugins/` |
   | Linux | `~/.local/share/onlyoffice/desktopeditors/data/sdkjs-plugins/` |

   The folder is the user data folder plus `data/sdkjs-plugins` on every system (desktop-sdk `CAscApplicationSettings::SetUserDataPath`). The Linux path on the Developing plugins page lacks `data/`. The Mac App Store build keeps its data inside the app's sandbox container instead. Snap and Flatpak installs were not checked.

   - On Windows: `mklink /D "<folder>\{GUID}" "C:\path\to\plugin"` (needs an administrator), or a junction, `mklink /J`, which does not.
   - On macOS/Linux: `ln -s /path/to/plugin "<folder>/{GUID}"`.
2. Open a new document, or reopen one; a running Desktop needs no restart. `--new:word` sent to a running Desktop opens one more new document. Opening a file that is already open only switches to its tab - the plugin is not there until that tab is closed and the file opened again (`performance.timeOrigin` in its page tells how old it is).

After a change: a `config.json` change needs the document reopened. A panel or window reloads its scripts when it is closed and opened again; a background plugin when it is switched off and on under **Plugins > Background plugins**.

**Not there.** The program's own `editors/sdkjs-plugins` folder holds the bundled plugins: changing it needs an administrator, and a plugin placed there cannot be removed from the Plugin Manager.

**Debug mode.** Start the program with `--ascdesktop-support-debug-info`:

- Windows: `"%ProgramFiles%\ONLYOFFICE\DesktopEditors\DesktopEditors" --ascdesktop-support-debug-info`
- macOS: `"/Applications/ONLYOFFICE.app/Contents/MacOS/ONLYOFFICE" --ascdesktop-support-debug-info`
- Linux: `"/opt/onlyoffice/desktopeditors/DesktopEditors" --ascdesktop-support-debug-info`

`--ascdesktop-support-debug-info-keep=1` keeps debug mode for later starts; `=0` or `=default` turns it off. In debug mode the user opens the devtools with F1 in the document, or with Inspect Element on a toolbar field.

**For the agent: the DevTools endpoint.** In debug mode, from either key, Desktop adds `--remote-debugging-port=8080` to its own Chromium command line. This is shared code for all three systems (desktop-sdk `cefwrapper/client_app.h`). So it answers the Chrome DevTools Protocol on `127.0.0.1:8080`:

- `http://127.0.0.1:8080/json/version` names `AscDesktopEditor` in its `User-Agent`.
- `/json/list` lists the open windows: the start page and one page per document.
- A `--remote-debugging-port` of your own does not change it; the port is 8080, so serve anything else on another port.

None of this is documented. It was run on 10.0 under Windows only. Check `/json/version` before relying on it; if nothing answers, ask the user to read the console with F1.

The run that worked:

1. Start with `--ascdesktop-support-debug-info --new:word`; `--new:word` opens a new document.
2. Connect to that document's page with any CDP client: Playwright's `chromium.connectOverCDP("http://127.0.0.1:8080")`, or `Page`/`Runtime` over the page's `webSocketDebuggerUrl`. Its frames are `frameEditor` (the editor) and, once started, the plugin's frame (step 4).
3. Start the plugin as the user would: in `frameEditor`, click the button on the Plugins tab whose text is the plugin's `name`.
4. Find the plugin's frame by its URL. Installed by link, the frame's URL is the user's plugin folder plus `{GUID}`; the name is not reliable, see above. Read its console there, and use it to find where its controls are.
5. Check the document through the plugin API, not the editor's internals: evaluate `Asc.plugin.callCommand(...)` in the plugin's frame and read the result. A plugin that closes itself after inserting (`executeCommand("close", "")`, or `callCommand` with `isClose` set to `true`) leaves no frame to evaluate in: start it again and read from there. For an inserted OLE object see [runtime.md](runtime.md#objects-the-user-edits-again).

**Click as the user does.** `element.click()` from `Runtime.evaluate` runs the handler but moves no focus and is not what a user does. Send real input on the document's page (not the frame) with `Input.dispatchMouseEvent`:

- coordinates in CSS pixels of the page: a screenshot's pixels divided by `devicePixelRatio` (1.5 on a 150% Windows display);
- a `mouseMoved` to the point before `mousePressed`/`mouseReleased`; without it the plugin's iframe did not take focus, and typed text went into the document behind the modal window;
- text with `Input.insertText` for an ordinary field; a canvas or math editor needs `Input.dispatchKeyEvent` per character (`keyDown` with `text`), which `insertText` does not reach;
- keyboard focus stays in the plugin's frame after a click on its controls: click the document before sending keys meant for it;
- a drag that starts inside an existing selection clears it rather than selecting.

`Runtime.enable` replays exceptions logged before the connection; compare their timestamps with the change before reading them as current.

Documents opened for the test are closed by the user: Ctrl+W over CDP does nothing, and the save prompt is a native dialog. Tell the user which ones to close without saving.

## Web editors

Use a Document Server the user named for testing, not production.

1. Serve the plugin folder with CORS: `npx http-server -p 8081 --cors` in the plugin folder.
2. Open a document.
3. In the devtools console, switch the context to `frameEditor` and run:

   ```js
   Asc.editor.installDeveloperPlugin("http://localhost:8081/config.json")
   ```

   `true` means the plugin is on the Plugins tab. `false` means `config.json` could not be fetched or parsed, most often because the server sends no CORS header.

This is a console call made by the developer, not plugin code. The plugin itself still stays inside the plugin API.

The plugin stays installed across reloads in that browser at that editor address. Reload the page after a change.

An integrator who controls the editor's config can list the plugin's `config.json` URL in `editorConfig.plugins.pluginsData` instead.

## What to check

- The button, panel or menu item appears where the variation's kind puts it, on the lowest editor version the plugin claims, where one is at hand.
- The plugin in a light and a dark theme: its button icon, and in its frame the text, borders, inputs and backgrounds - nothing light-on-light or dark-on-dark, no light block left in a dark frame. Switch the theme with the plugin open too; it must follow without a restart. In the editor the switch is **View > Interface theme** (Desktop 10.0 offers Modern Light/Dark, Light, Classic Light, Dark, Contrast Dark, Gray); test at least one dark theme. Over CDP, `Asc.plugin.theme.type` in the plugin's frame tells which one it received. Put the user's theme back afterwards.
- Each click and menu item reaches its handler. A dead click is an undeclared event ([audit.md](audit.md)).
- No error in the console of the plugin's frame, and none in `frameEditor` while a command runs. A warning that is there before the plugin starts is the editor's own.
- The document changes as intended, and an undo reverts it in one step where the command made one change.
