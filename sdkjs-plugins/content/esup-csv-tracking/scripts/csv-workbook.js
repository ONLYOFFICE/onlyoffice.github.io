// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Université de Rouen Normandie and ESUP-Portail.

"use strict";

function parseCsv(csv, separator) {
    const rows = [];
    let row = [];
    let value = "";
    let quoted = false;
    let closedQuote = false;
    const input = csv.replace(/^\uFEFF/, "");

    for (let i = 0; i < input.length; i++) {
        const character = input[i];
        if (quoted) {
            if (character !== '"') {
                value += character;
            } else if (input[i + 1] === '"') {
                value += '"';
                i++;
            } else {
                quoted = false;
                closedQuote = true;
            }
        } else if (character === separator || character === "\n" || character === "\r") {
            // Only skip physical blank lines. Quoted empty fields and separators are data.
            const blank = character !== separator && !row.length && !closedQuote && !value.trim();
            row.push(value);
            value = "";
            closedQuote = false;
            if (character !== separator) {
                if (!blank) rows.push(row);
                row = [];
                if (character === "\r" && input[i + 1] === "\n") i++;
            }
        } else if (character === '"' && !value && !closedQuote) {
            quoted = true;
        } else {
            if (closedQuote || character === '"') throw new Error("The CSV contains an incorrectly quoted field.");
            value += character;
        }
    }
    if (quoted) throw new Error("The CSV ends inside a quoted field.");
    if (row.length || closedQuote || value.trim()) rows.push([...row, value]);

    return rows;
}

function csvHeaders(rows) {
    const headers = rows[0];
    if (!headers?.length || headers.some(name => !name.trim() || /^[\s\x00-\x1f]*[=+@-]/u.test(name)) || new Set(headers).size !== headers.length) {
        throw new Error("Column headers must be nonempty, unique, and must not start with a formula operator.");
    }
    return headers;
}

function readCsvRows(rows, config) {
    const headers = csvHeaders(rows);
    const positions = config.columns.map(({ name }) => headers.indexOf(name));
    if (positions.includes(-1)) throw new Error("A configured column is missing from the CSV.");
    if (rows.length > 1048576) throw new Error("The export exceeds the capacity of the worksheet.");
    const keys = new Set();
    const keyIndex = headers.indexOf(config.key);
    return rows.slice(1).map(row => {
        const key = row[keyIndex];
        if (row.length !== headers.length || !key?.trim() || keys.has(key)) {
            throw new Error("The CSV contains an incomplete row, an empty key, or a duplicate key.");
        }
        keys.add(key);
        return positions.map((position, index) => {
            const value = row[position];
            if (value && config.columns[index].type === "number") {
                if (!/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(value)) {
                    const error = new Error('Invalid numeric value in "{column}".');
                    error.values = { column: headers[position] };
                    throw error;
                }
                const number = Number(value.replace(",", "."));
                if (!Number.isFinite(number) || Math.abs(number) > Number.MAX_SAFE_INTEGER) {
                    throw new Error("A value exceeds spreadsheet precision.");
                }
                return number;
            }
            if (/^[\s\x00-\x1f]*[=+@-]/u.test(value)) {
                throw new Error("The CSV contains an unsafe text value.");
            }
            return value;
        });
    });
}

// ONLYOFFICE serializes these commands and runs them in the workbook context.
// Read the configuration stored in the workbook.
function readWorkbookSource() {
    const settings = Api.GetSheet("Configuration suivi CSV");
    if (settings?.GetRange("A1").GetValue() === "Configuration suivi CSV v1") {
        return JSON.parse(settings.GetRange("A2").GetValue());
    }
    return null;
}

function updateWorkbook() {
    const { headers, importedRows, config } = Asc.scope.csvRefresh;
    function columnName(number) {
        return number <= 26 ? String.fromCharCode(64 + number)
            : columnName(Math.floor((number - 1) / 26)) + columnName((number - 1) % 26 + 1);
    }
    const settingsName = "Configuration suivi CSV";
    const settings = Api.GetSheet(settingsName);
    // Older editors cannot change a pivot source on a sheet with spaces in its name.
    const sheetName = settings && !Api.GetSheet("CSV_Tracking") && Api.GetSheet("Suivi CSV")
        ? "Suivi CSV" : "CSV_Tracking";
    const keyIndex = headers.indexOf(config.key);
    const keyColumn = columnName(keyIndex + 1);
    const lastColumn = columnName(headers.length);
    let trackingSheet = Api.GetSheet(sheetName);
    const serialized = JSON.stringify(config);
    if (settings ? settings.GetRange("A1").GetValue() !== "Configuration suivi CSV v1"
        || settings.GetRange("A2").GetValue() !== serialized : Boolean(trackingSheet)) {
        return { error: "The tracking worksheet is already in use or its configuration has changed." };
    }

    const usedRows = trackingSheet ? trackingSheet.GetUsedRange().GetRowsCount() : 1;
    const existing = usedRows > 1 ? trackingSheet.GetRange(keyColumn + "2:" + keyColumn + usedRows).GetValue() : [];
    const slots = (Array.isArray(existing) ? existing.flat() : [existing]).map(id => id ?? "");
    while (slots.length && slots[slots.length - 1] === "") slots.pop();
    const pending = new Map(importedRows.map(row => [row[keyIndex], row]));
    const previousData = config?.keepMissing && slots.length
        ? trackingSheet.GetRange("A2:" + lastColumn + (slots.length + 1)).GetValue()
        : null;
    const seen = new Set();
    const data = [];
    for (const id of slots) {
        if (id !== "" && (typeof id !== "string" || seen.has(id))) {
            return { error: "The worksheet contains a duplicate key or a key stored as a number." };
        }
        seen.add(id);
        // Missing rows retain their keys and annotations.
        const previousRow = Array.isArray(previousData) ? previousData[data.length] : previousData;
        data.push(pending.get(id) || (previousData !== null
            ? [previousRow].flat()
            : headers.map((_, index) => index === keyIndex ? id : "")));
        pending.delete(id);
    }
    const added = pending.size;
    for (const row of pending.values()) data.push(row);
    const lastRow = data.length + 1;
    if (lastRow > 1048576) return { error: "The tracking worksheet has reached its row limit." };

    // Older editors create the sheet without returning an ApiWorksheet.
    if (!trackingSheet) {
        Api.AddSheet(sheetName);
        trackingSheet = Api.GetSheet(sheetName);
        if (!trackingSheet) return { error: "ONLYOFFICE could not write the data. Check your editing permissions." };
    }
    if (!settings) {
        Api.AddSheet(settingsName);
        const sheet = Api.GetSheet(settingsName);
        if (!sheet || sheet.GetRange("A1:A2").SetValue([["Configuration suivi CSV v1"], [serialized]]) === false) {
            return { error: "Could not save the workbook configuration." };
        }
    }
    const headerRange = trackingSheet.GetRange("A1:" + lastColumn + "1");
    headerRange.SetNumberFormat("@");
    headerRange.SetValue([headers]);
    if (data.length) {
        for (let index = 0; index < headers.length; index++) {
            const column = columnName(index + 1);
            const format = config.columns[index].type === "number" ? "General" : "@";
            trackingSheet.GetRange(column + "2:" + column + lastRow).SetNumberFormat(format);
        }
        if (trackingSheet.GetRange("A2:" + lastColumn + lastRow).SetValue(data) === false) {
            return { error: "ONLYOFFICE could not write the data. Check your editing permissions." };
        }
    }
    let formulaErrors = 0;
    if (added && slots.length) {
        const previousRow = slots.length + 1;
        const columnCount = trackingSheet.GetUsedRange().GetColumnsCount();
        const columns = Array.from({ length: Math.max(0, columnCount - headers.length) },
            (_, index) => columnName(headers.length + index + 1));
        for (const column of columns) {
            if (!trackingSheet.GetRange(column + "1").GetValue()) continue;
            const template = trackingSheet.GetRange(column + previousRow);
            const formula = template.GetFormula();
            if (typeof formula !== "string" || !formula.startsWith("=") || formula === template.GetValue()) continue;
            try {
                for (let row = previousRow + 1; row <= lastRow; row++) {
                    const destination = trackingSheet.GetRange(column + row);
                    if (destination.GetValue() === "" && !destination.GetFormula()) template.Copy(destination);
                }
            } catch {
                formulaErrors++;
            }
        }
    }
    let pivots = 0;
    let pivotErrors = 0;
    let pivotsWithoutHeaders = 0;
    // Keep one row below the headers so an empty CSV does not remove pivot fields.
    const pivotLastRow = Math.max(2, lastRow);
    const pivotTables = Api.GetAllPivotTables();
    if (pivotTables.length) {
        // Recalculate formulas before rebuilding the pivot cache.
        if (typeof Api.Calculate === "function") Api.Calculate();
        else Api.RecalculateAllFormulas?.();
    }
    for (const pivot of pivotTables) {
        try {
            const current = pivot.GetSource();
            if (!current || current.GetWorksheet().GetName() !== sheetName) continue;
            const address = current.GetAddress(true, true, "xlA1", false).replace(/\$/g, "");
            const bounds = /^([A-Z]+)(\d+):([A-Z]+)\d+$/i.exec(address);
            if (bounds) {
                const [, firstColumn, headerRow, lastColumn] = bounds;
                const labels = trackingSheet.GetRange(firstColumn + headerRow + ":" + lastColumn + headerRow).GetValue();
                if ([labels].flat(2).some(label => label == null || String(label).trim() === "")) {
                    pivotsWithoutHeaders++;
                    continue;
                }
            }
            const data = /^A1:([A-Z]+)(\d+)$/i.exec(address);
            const includesImportedColumns = data && (data[1].length > lastColumn.length
                || (data[1].length === lastColumn.length && data[1] >= lastColumn));
            if (includesImportedColumns && Number(data[2]) !== pivotLastRow) {
                const newAddress = "A1:" + data[1] + pivotLastRow;
                pivot.SetSource(trackingSheet.GetRange(newAddress));
                if (pivot.GetSource().GetAddress(true, true, "xlA1", false).replace(/\$/g, "") !== newAddress) {
                    pivotErrors++;
                    continue;
                }
                // Older editors update the range but leave the pivot cache stale.
                if (typeof Api.Calculate !== "function") pivot.RefreshTable();
            } else {
                pivot.RefreshTable();
            }
            pivots++;
        } catch {
            pivotErrors++;
        }
    }
    return { imported: importedRows.length, added, pivots, pivotErrors, pivotsWithoutHeaders, formulaErrors };
}
