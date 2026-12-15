# Visible cells

A plugin for the ONLYOFFICE spreadsheet editor: **paste or fill into the visible rows only**, so that rows hidden by
a filter (or hidden by hand) stay unchanged.

## How to use

1. Filter the list.
2. Select the cells to paste or fill into (a block, whole columns or the whole sheet).
3. Right-click and choose:
   - **Paste into visible rows**: a small window opens; paste the copied cells into it, then **Paste**. The first
     copied row goes into the first visible row, the next into the next visible one, and so on. A single copied row
     or value goes into every visible row of the selection.
   - **Fill down into visible rows**: the first visible row is copied into the other visible rows; relative
     references in formulas follow their row.
4. **Ctrl+Z** undoes a paste or a fill in one step.

ONLYOFFICE itself already skips rows hidden by a filter for copy, Delete, Ctrl+D and the fill handle. Its paste
writes into hidden rows too; this plugin adds a paste and a fill that leave every hidden row alone.

## What it needs

- ONLYOFFICE Docs 10.0 or later, spreadsheet editor. Tested with 10.0.0 build 169 (Community Edition).
- Nothing is sent anywhere; the plugin only reads and writes the open sheet through the Office JavaScript API.

## Install on a document server

Copy this folder to `/var/www/onlyoffice/documentserver/sdkjs-plugins/visiblecells` (or mount it there read-only).
The editor lists every folder there; open a spreadsheet again to load it. No restart is needed. To remove it,
delete the folder; it can also be switched off per person under **Plugins > Background plugins**.

## How it works, and its limits

- The selection is read with the Office JavaScript API (`GetSelection`, `GetAreas`, `GetRange("5:5").GetHidden()`)
  and limited to the used part of the sheet.
- A cell whose pasted value is empty is cleared with `ClearContents()`: its formatting, comments, data validation and
  conditional formatting stay.
- A paste writes text and numbers as values: the clipboard carries a copied formula as its result. Use **Fill down
  into visible rows** to copy a formula down.
- A filtered list of 5,000 rows takes about a quarter of a second.

## Licence

GNU Affero General Public License v3.0 or later, as the repository it comes from. Developed with AI assistance
(Claude Code); the authors review and test every change and are responsible for it.
