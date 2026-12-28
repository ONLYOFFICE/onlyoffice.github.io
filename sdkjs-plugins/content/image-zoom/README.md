# Image Zoom

Right-click an image and choose **Preview image** to see it enlarged over the document, similar to macOS Quick Look. Works in **Document**, **Spreadsheet**, and **Presentation** editors.

## Features

| Action | How |
| --- | --- |
| Open preview | Right-click an image and choose **Preview image** |
| Open with the keyboard | `Space`, with a single image selected (Spreadsheet and Presentation editors only) |
| Close preview | Press `Space`, `Esc`, click `×`, or click outside the image |
| Zoom | Mouse wheel, trackpad pinch, `+` / `-`, or the bottom control bar |
| Scroll direction | Follows system preference (natural or standard scrolling) |
| Fit / Actual size | `0` / `1`, or double-click to toggle zoom |
| Pan zoomed image | Drag with the mouse or use arrow keys |

## Compatibility

- ONLYOFFICE Docs / Desktop Editors **9.3.0+**
- Supported editors: Document (`word`), Spreadsheet (`cell`), Presentation (`slide`)

## Installation

### Desktop Editors

1. Open **Plugins → Plugin Manager**.
2. Click **Install plugin manually** and select `image-zoom-1.1.0.plugin`.
3. Reopen the document. The plugin starts automatically in the background (can be toggled under **Plugins → Background plugins**).

### Document Server

Copy the contents of this folder to `sdkjs-plugins/{09F4B4D4-C01C-46F2-9677-2566A9924C60}`.

## How It Works

- `scripts/plugin.js`: adds **Preview image** to the context menu of images, retrieves the selected image, and opens a transparent modal viewer window. The `Space` shortcut is not used in the Document Editor, because there the editor itself also types a space and a plugin cannot cancel the key.
- `viewer.html`, `styles/viewer.css`, `scripts/viewer.js`: transparent viewer window with smooth open/close animations, zoom, and panning.

## License

Licensed under the [GNU General Public License v3.0](LICENSE).
