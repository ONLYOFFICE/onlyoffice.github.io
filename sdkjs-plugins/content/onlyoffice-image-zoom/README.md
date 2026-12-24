# Image Zoom

Preview selected images enlarged over the document by pressing **Space**, similar to macOS Quick Look. Works in **Document**, **Spreadsheet**, and **Presentation** editors.

## Features

| Action | How |
| --- | --- |
| Open preview | Press `Space` with a single image selected |
| Close preview | Press `Space`, `Esc`, click `×`, or click outside the image |
| Zoom | Mouse wheel, trackpad pinch, `+` / `-`, or the bottom control bar |
| Scroll direction | Follows system preference (natural or standard scrolling) |
| Fit / Actual size | `0` / `1`, or double-click to toggle zoom |
| Pan zoomed image | Drag with the mouse or use arrow keys |

## Compatibility

- ONLYOFFICE Docs / Desktop Editors **8.2.0+**
- Supported editors: Document (`word`), Spreadsheet (`cell`), Presentation (`slide`)

## Installation

### Desktop Editors

1. Open **Plugins → Plugin Manager**.
2. Click **Install plugin manually** and select `image-zoom-1.0.1.plugin`.
3. Reopen the document. The plugin starts automatically in the background (can be toggled under **Plugins → Background plugins**).

### Document Server

Copy the contents of this folder to `sdkjs-plugins/{09F4B4D4-C01C-46F2-9677-2566A9924C60}`.

## How It Works

- `scripts/plugin.js`: listens to editor events (`onKeyDown`, `onClick`, `onTargetPositionChanged`), retrieves the selected image, and opens a transparent modal viewer window. In Document Editor, it caches and restores the image selection because pressing `Space` clears it before the plugin event fires.
- `viewer.html`, `styles/viewer.css`, `scripts/viewer.js`: transparent viewer window with smooth open/close animations, zoom, and panning.

## License

Licensed under the [GNU General Public License v3.0](LICENSE).
