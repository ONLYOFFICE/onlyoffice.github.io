# Running the plugin

The validator reads files; it does not show that a button appears or that a click arrives. To see that, run the plugin in an editor. Official pages: [Developing plugins](https://api.onlyoffice.com/docs/plugins/development-workflow/developing-plugins.md), [Debugging plugins](https://api.onlyoffice.com/docs/plugins/development-workflow/debugging-plugins.md), [Desktop Editors debugging](https://api.onlyoffice.com/docs/desktop-editors/usage-api/debugging.md).

Where the code runs, in either editor:

- The plugin's page runs in an iframe of its own; read its console there. The docs call it `iframe_<guid>`, and a background plugin's frame is named so. In Desktop 10.0 a panel plugin's frame was named `pluginFrameEditor`, so find the frame by its URL (the plugin's folder), not by its name.
- A command sent with `callCommand`/`Editor.RunMacro` runs in `frameEditor`. A breakpoint in the plugin's own file is not hit inside it; put `debugger` in the command's function and open the devtools first.

## Desktop Editors

**Install it as a link.** Then an edit in the plugin folder reaches the editor without copying.

1. Close the Desktop Editors.
2. In the user's plugin folder, link a folder named after the plugin's `guid` without the `asc.` prefix (`{91EAC419-EF8B-440C-A960-B451C7DF3A37}`) to the plugin's folder. If the plugin was installed before, remove its folder first.

   | OS | User's plugin folder |
   | :--- | :--- |
   | Windows | `%LOCALAPPDATA%\ONLYOFFICE\DesktopEditors\data\sdkjs-plugins\` |
   | macOS | `~/Library/Application Support/asc.onlyoffice.ONLYOFFICE/data/sdkjs-plugins/` |
   | Linux | `~/.local/share/onlyoffice/desktopeditors/data/sdkjs-plugins/` |

   The folder is the user data folder plus `data/sdkjs-plugins` on every system (desktop-sdk `CAscApplicationSettings::SetUserDataPath`). The Linux path on the Developing plugins page lacks `data/`. The Mac App Store build keeps its data inside the app's sandbox container instead. Snap and Flatpak installs were not checked.

   - On Windows: `mklink /D "<folder>\{GUID}" "C:\path\to\plugin"` (needs an administrator), or a junction, `mklink /J`, which does not.
   - On macOS/Linux: `ln -s /path/to/plugin "<folder>/{GUID}"`.
3. After a change, reopen the document.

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
4. Find the plugin's frame by its URL. Installed by link, the frame's URL is the user's plugin folder plus `{GUID}`; the name is not reliable, see above. Read its console, and click its controls with `Runtime.evaluate` in that frame.
5. Check the document through the plugin API, not the editor's internals: evaluate `Asc.plugin.callCommand(...)` in the plugin's frame and read the result.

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
- Each click and menu item reaches its handler. A dead click is an undeclared event ([audit.md](audit.md)).
- No error in the console of the plugin's frame, and none in `frameEditor` while a command runs. A warning that is there before the plugin starts is the editor's own.
- The document changes as intended, and an undo reverts it in one step where the command made one change.
