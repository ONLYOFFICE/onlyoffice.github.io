# CSV Tracking

Refresh an authenticated CSV in ONLYOFFICE Spreadsheet Editor 9.1 or later. CSV Tracking matches records by a stable key, keeps annotations with each record, extends formulas to new rows and refreshes pivot tables.

## Getting started

1. Get the HTTPS export URL and a personal token from your application. Paste both into the panel and select **Analyze CSV**.
2. Check the delimiter and preview. Choose a unique, permanent key and set the column types. Select **Save and import**.
3. Add notes or formulas to the right of the imported columns. Select **Refresh CSV** to retrieve changes. For incremental exports, keep **Keep data for rows missing from the next CSV** selected.

## Workbook sheets and privacy

- `CSV_Tracking` holds the imported data and your annotations. Leave the key column intact.
- `Configuration suivi CSV` stores the export URL, delimiter, key and column settings. Keep both sheet names and leave the configuration unchanged.

Sharing the workbook shares its data and settings. The token stays out of the workbook. Each reader supplies their own token and confirms the URL from the source application. **Remember** saves the token in that browser for automatic refresh.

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

For cross-origin requests, the browser first sends an unauthenticated `OPTIONS` preflight. Respond with these headers, for example:

```http
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: *
Access-Control-Allow-Methods: GET
Access-Control-Allow-Headers: Authorization
```

Name `Authorization` explicitly. A wildcard in `Access-Control-Allow-Headers` does not cover it. The authenticated `GET` must return the CSV body directly, for example:

```http
HTTP/1.1 200 OK
Access-Control-Allow-Origin: *
Content-Type: text/csv; charset=utf-8
Cache-Control: no-store
```

You may restrict `Access-Control-Allow-Origin` to the actual plugin panel origin on both responses. Include the origin header on errors such as `401 Unauthorized` too.

## Resources

[Sample exports](https://github.com/EsupPortail/onlyoffice-esup-csv-tracking/tree/main/docs/examples) · [Server setup and curl checks](https://github.com/EsupPortail/onlyoffice-esup-csv-tracking#make-your-web-application-compatible) · [Troubleshooting](https://github.com/EsupPortail/onlyoffice-esup-csv-tracking#troubleshooting) · [Video tutorial](https://github.com/EsupPortail/onlyoffice-esup-csv-tracking#video-tutorial)

## License

The [ESUP-Portail consortium](https://github.com/EsupPortail/onlyoffice-esup-csv-tracking) maintains CSV Tracking under [AGPL-3.0-only](LICENSE).
