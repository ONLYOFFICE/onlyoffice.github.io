# Visible cells

A plugin for the ONLYOFFICE spreadsheet editor: **select only the visible cells** of a filtered range with
**Alt+;**, as in Excel, and **paste or fill into the visible rows only**, so that rows hidden by a filter (or hidden
by hand) stay unchanged.

## How to use

Filter → select → **Alt+;** → **Ctrl+C** / **Ctrl+V** (or **Ctrl+D**, **Delete**).

1. Filter the list.
2. Select the cells to work on (a block, whole columns or the whole sheet).
3. Press **Alt+;**. The selection now holds only the visible cells.
4. Then:
   - **Ctrl+C** copies only the visible rows; paste them anywhere with Ctrl+V.
   - **Ctrl+V** pastes into the visible rows: the first copied row goes into the first visible row, the next into the
     next visible one, and so on. A single copied row or value goes into every visible row of the selection.
   - **Ctrl+D** copies the first visible row into the other visible rows; relative references in formulas follow
     their row.
   - **Delete** clears only the visible cells.
   - **Ctrl+Z** undoes a paste or a fill in one step.

The same actions are in the cell menu (right-click): **Select visible cells (Alt+;)**, **Paste into visible rows** (a
small window: paste the copied cells into it, then **Paste**) and **Fill down into visible rows**.

## What it needs

- ONLYOFFICE Docs 10.0 or later, spreadsheet editor. Tested with 10.0.0 build 169 (Community Edition).
- **The keyboard shortcuts work when the plugin is installed on the document server** (in its `sdkjs-plugins`
  folder), because the plugin then shares the editor's address and can see its keys. Installed from the plugin
  marketplace, the plugin runs from another address: the cell-menu items work, the shortcuts do not.
- Nothing is sent anywhere; the plugin only reads and writes the open sheet.

## Install on a document server

Copy this folder to `/var/www/onlyoffice/documentserver/sdkjs-plugins/visiblecells` (or mount it there read-only).
The editor lists every folder there; open a spreadsheet again to load it. No restart is needed. To remove it,
delete the folder; it can also be switched off per person under **Plugins > Background plugins**.

## How it works, and its limits

- The selection is read with the Office JavaScript API (`GetSelection`, `GetAreas`, `GetRange("5:5").GetHidden()`)
  and limited to the used part of the sheet.
- The API reads a selection of several areas but has no documented call that makes one; the plugin gives the first
  range the others as its areas and calls `Select()`. If a later editor version changes this, Alt+; does nothing
  (the console says "unsupported"); paste and fill from the cell menu still work.
- A paste writes text and numbers as values: the clipboard carries a copied formula as its result. Use Ctrl+D to
  copy a formula down.
- At most 5,000 separate areas in one selection; a filtered list of 5,000 rows takes about a quarter of a second.
- ONLYOFFICE itself already skips rows hidden by a filter for copy, Delete, Ctrl+D and the fill handle; its paste
  does not, and it has no "select visible cells". This plugin adds those two.

## Licence

GNU Affero General Public License v3.0 or later, as the repository it comes from. Developed with AI assistance
(Claude Code); the authors review and test every change and are responsible for it.
