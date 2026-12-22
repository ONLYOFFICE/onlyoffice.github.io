# CSV Tracking

Refresh an authenticated CSV in ONLYOFFICE Spreadsheet Editor 9.1 or later. CSV Tracking matches records by a stable key, keeps annotations with each record, extends formulas to new rows and refreshes pivot tables.

## Getting started

1. Get the HTTPS export URL and a personal token from your application. Paste both into the panel and select **Analyze CSV**.
2. Check the delimiter and preview. Choose a unique, permanent key and set the column types. Select **Save and import**.
3. Add notes or formulas to the right of the imported columns. Select **Refresh CSV** to retrieve changes. For incremental exports, keep **Keep data for rows missing from the next CSV** selected.

## Deployment and security

The ONLYOFFICE Marketplace is a convenient way to install and try CSV Tracking. For production exports containing financial or personal data, we recommend **hosting the panel on a dedicated HTTPS origin controlled by your institution**. This lets administrators review updates, restrict CORS access to that origin and isolate the panel’s browser storage. A local installation in a separate folder alone does not provide that isolation.

See the main README for step-by-step instructions to [host the panel on a dedicated origin](https://github.com/EsupPortail/onlyoffice-esup-csv-tracking#host-the-panel-on-a-dedicated-origin), [install locally on ONLYOFFICE Docs (Linux or Docker)](https://github.com/EsupPortail/onlyoffice-esup-csv-tracking#install-locally-on-onlyoffice-docs) or [install the archive in Desktop Editors](https://github.com/EsupPortail/onlyoffice-esup-csv-tracking#install-the-archive-in-onlyoffice-desktop-editors).

## Workbook sheets and privacy

- `CSV_Tracking` holds the imported data and your annotations. Leave the key column intact.
- `Configuration suivi CSV` stores the export URL, delimiter, key and column settings. Keep both sheet names and leave the configuration unchanged.

Sharing the workbook shares its data and settings. The token stays out of the workbook. Each reader supplies their own token and confirms the URL from the source application.

**Remember** saves the token in this browser’s `localStorage` for the workbook and export URL so the plugin can refresh on open. On a shared origin such as `https://onlyoffice.github.io`, other plugins running in the same storage partition may be able to read it. Different URL paths do not isolate storage. Leave **Remember** unchecked on shared origins and use a revocable, read-only token scoped to the export.

## CSV format

```csv
project_id,name,department,status,hours
0001,Website redesign,Communication,In progress,12.5
0002,Server migration,IT,Planned,8
```

Choose `project_id` as the key and **Number** for `hours`. Keys remain text, including leading zeroes. Never use row positions as IDs.

Use UTF-8 and a comma, semicolon or tab delimiter. Give each column a unique, nonempty header. Keep field counts consistent and keys unique, stable and nonempty. Quote fields containing a delimiter, newline or double quote. Double quotes inside quoted fields must be doubled. Blank lines are ignored. Line breaks inside quoted fields are preserved. Headers and text values must not begin with `=`, `+`, `-` or `@` after leading whitespace or control characters.

## Export endpoint

Serve a direct HTTPS URL without embedded credentials, query parameters, fragments or redirects. The plugin sends `GET` with `Authorization: Bearer <token>` and no cookies. Validate the token and return only records the user may see.

### Marketplace and CORS

Check the CSV request’s `Origin` header in the browser’s Network tab. A Marketplace installation may load the panel from `https://onlyoffice.github.io` even when the editor and export share a domain. Allow the exact panel origin only on the export route. CORS cannot restrict access to a specific plugin path on that origin. Validate the token and export permissions on every `GET`. Replace the example origin in both responses with the actual panel origin.

For cross-origin requests, the browser first sends an unauthenticated `OPTIONS` preflight. Respond with these headers, for example:

```http
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: https://onlyoffice.github.io
Access-Control-Allow-Methods: GET
Access-Control-Allow-Headers: Authorization
```

Name `Authorization` explicitly. A wildcard in `Access-Control-Allow-Headers` does not cover it. The authenticated `GET` must return the CSV body directly, for example:

```http
HTTP/1.1 200 OK
Access-Control-Allow-Origin: https://onlyoffice.github.io
Content-Type: text/csv; charset=utf-8
Cache-Control: no-store
```

Include `Access-Control-Allow-Origin` on errors such as `401 Unauthorized` too. Add `Vary: Origin` when selecting the allowed origin dynamically.

### Local Network Access

If the browser reports “Permission was denied for this request to access the `local` address space”, check which IP address the export hostname resolves to on the user’s device, including over VPN. A public panel connecting to a private address may require [Local Network Access permission](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access) even when CORS is configured correctly.

Check the browser’s site permissions and whether the embedding pages delegate local network access to the plugin iframe. If delegation is unavailable, consider serving the editor, panel and export from the same internal HTTPS origin. Test in the editor even when curl succeeds.

## Resources

[Sample exports](https://github.com/EsupPortail/onlyoffice-esup-csv-tracking/tree/main/docs/examples) · [Server setup and curl checks](https://github.com/EsupPortail/onlyoffice-esup-csv-tracking#make-your-web-application-compatible) · [Troubleshooting](https://github.com/EsupPortail/onlyoffice-esup-csv-tracking#troubleshooting) · [Video tutorial](https://github.com/EsupPortail/onlyoffice-esup-csv-tracking#video-tutorial)

## License

The [ESUP-Portail consortium](https://github.com/EsupPortail/onlyoffice-esup-csv-tracking) maintains CSV Tracking under [AGPL-3.0-only](LICENSE).
