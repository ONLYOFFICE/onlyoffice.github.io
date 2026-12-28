# Query Streams

Live results of your saved database queries, streamed into the spreadsheet.

Query Streams connects your spreadsheet to your organisation's databases. In this panel you sign in to Query Streams, choose one of your saved queries, fill in its parameters if it has any, and stream its results into a sheet.

## What you need

- A Query Streams account. Free is a plan, not a trial, and it never expires: [get the free plan here](https://my.querystreams.com/?entry=onlyoffice-addin).
- Your organisation's databases connected to Query Streams through its Network Agent, which you set up in the Query Streams Portal.
- The editor at version 10.0 or later.

## What is loaded from where, and why

This folder holds the settings file, the icons and four small files: `index.html`, `bridge.js`, `bridge.css` and `editor.js`. `index.html` is the plugin's page. It loads the editors' plugin library from `https://onlyoffice.github.io/sdkjs-plugins/v1/plugins.js`, as every plugin does, and shows one frame: the Query Streams panel, loaded from `https://my.querystreams.com/spreadsheet-addon/onlyoffice/framed.html`. The panel loads its scripts, styles, pictures and texts from `https://my.querystreams.com/spreadsheet-addon/onlyoffice/`, calls the Query Streams service at `https://my.querystreams.com/api/v1/` (sign-in, your saved queries, the start of a run) and receives the results over `wss://agent.querystreams.com`.

The panel never talks to the editor itself. It asks `bridge.js`, on this page, with data only:

- a list of operations from a fixed set of 29 (`guard`, `sheets`, `find`, `add`, `rename`, `activate`, `used`, `peek`, `clear`, `write`, `header`, `widths`, `freeze`, `filter`, `table`, `tableAt`, `tableGrow`, `tableShrink`, `rowHeight`, `pivots`, `bind`, `binds`, `bindings`, `unbind`, `propGet`, `propSet`, `title`, `probe`, `check`), which `bridge.js` runs in the document through the editor's `callCommand` with the function in `editor.js`;
- whether the editor answers at all, the editor's version, and closing the panel.

`bridge.js` takes a message only from the panel's frame and from `https://my.querystreams.com`, only as plain data of the expected shape, and only with operation names on its list; it drops anything else. No part of a message is ever used as a method name, a function or code. `editor.js` is generated from the panel's own source, so what runs in the document is in this folder for review.

Why: the panel is the screen of a service. Loading it from the service keeps it in step with the service, so a fix reaches every installed copy the next time the panel opens, with no new version of this folder. A new version here is needed only when the settings file, the icons, the bridge or its operations change.

If the panel has not answered within 15 seconds (the Query Streams service cannot be reached, or the panel does not open on the address this page is served from), the page shows a short text with a link to the set-up guide (https://my.querystreams.com/spreadsheets?tab=guides&editor=onlyoffice) in place of the frame; nothing else runs. If the panel answers later, the frame comes back. The text is in `index.html` in English, and in the editor's language where `translations/` has it.

## Light and dark

The editor tells the plugin whether its theme is light or dark. `bridge.js` reads only that (`theme-type` on this page's address, and the theme the editor hands the plugin at the start and at every switch), uses it to choose this page's own light or dark colours (`bridge.css`), adds it to the panel's address (`theme=light` or `theme=dark`) and passes a later switch to the panel with one message (`{ type: 'theme', theme: 'light' | 'dark' }`). The panel uses it only to choose which of its own light or dark looks it shows while you have not chosen one in its menu; your own choice always wins. No colour of the editor's is applied.

## Signing in

Press Sign in. The panel shows a short code and opens the Query Streams sign-in page in a new browser tab: sign in there and enter the code. The panel keeps its session in this browser's storage for the Query Streams address (`https://my.querystreams.com`), not for this page's address, and you stay signed in. The session never passes through `bridge.js`. Sign out in the panel ends the session and removes it.

## Languages

The panel follows the editor's language: Chinese, Dutch, English, French, German, Indonesian, Italian, Japanese, Korean, Polish, Portuguese, Spanish.

## Terms and privacy

- Terms of service: https://querystreams.com/terms-service/
- Privacy policy: https://querystreams.com/privacy-policy/

## Licence

The files in this folder are licensed under the Apache License 2.0 (see `LICENSE`). The Query Streams service, and the panel it serves, are not part of this folder: they are covered by the terms of service above.
