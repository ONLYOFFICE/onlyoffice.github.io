// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Université de Rouen Normandie and ESUP-Portail.

"use strict";

const form = document.getElementById("export-form");
const refresh = document.getElementById("refresh");
const status = document.getElementById("status");
const urlField = document.getElementById("export-url");
const tokenField = document.getElementById("export-token");
const confirmSource = document.getElementById("confirm-source");
const confirmUrlField = document.getElementById("confirm-export-url");
const remember = document.getElementById("remember-token");
const forget = document.getElementById("forget-token");
const storagePrefix = "csv-tracking:bearer:";
let initialized = false;
let workbookId = "";
let binding;
let preview;
const settingsPanel = document.getElementById("csv-settings");
const separatorField = document.getElementById("separator");
const columnsPanel = document.getElementById("csv-columns");

function text(message, values = {}) {
    const translated = Asc.plugin.tr?.(message) || message;
    return translated.replace(/\{(\w+)\}/g, (placeholder, key) =>
        Object.hasOwn(values, key) ? String(values[key]) : placeholder);
}

Asc.plugin.onTranslate = function () {
    const title = text("CSV Tracking");
    document.documentElement.lang = title === "CSV Tracking" ? "en" : "fr";
    document.title = title;
    for (const element of document.querySelectorAll("[data-translate]")) {
        element.textContent = text(element.dataset.translate);
    }
    updatePanel();
};

Asc.plugin.onThemeChanged = function (theme) {
    Asc.plugin.onThemeChangedBase(theme);
    document.documentElement.classList.toggle("dark-theme", theme.type.endsWith("dark"));
};

function updatePanel() {
    settingsPanel.hidden = Boolean(binding);
    updateSourceConfirmation();
    refresh.textContent = binding ? text("Refresh CSV")
        : preview ? text("Save and import") : text("Analyze CSV");
    document.getElementById("sheet-help").textContent =
        text("Add your annotations to the right of the imported columns in the tracking worksheet.");
}

function updateSourceConfirmation() {
    const show = Boolean(binding && tokenField.value.trim());
    confirmSource.hidden = !show;
    confirmUrlField.disabled = !show;
    if (!show) confirmUrlField.value = "";
}

function resetPreview() {
    preview = null;
    columnsPanel.replaceChildren();
    document.getElementById("csv-preview").textContent = "";
    updatePanel();
}

function validToken(token) {
    return /^[A-Za-z0-9._~+/-]+=*$/.test(token);
}

function selectedSeparator() {
    return separatorField.value === "tab" ? "\t" : separatorField.value;
}

function analyzeCsv(csv) {
    const selected = selectedSeparator();
    const candidates = selected === "auto" ? [";", ",", "\t"] : [selected];
    const valid = [];
    for (const separator of candidates) {
        try {
            const rows = parseCsv(csv, separator);
            const headers = csvHeaders(rows);
            if (rows.every(row => row.length === headers.length)) valid.push({ separator, rows, headers });
        } catch (error) {
            if (selected !== "auto") throw error;
        }
    }
    const multiColumn = valid.filter(result => result.headers.length > 1);
    if (multiColumn.length === 1) return multiColumn[0];
    if (valid.length && (selected !== "auto" || !multiColumn.length &&
        valid.every(result => JSON.stringify(result.rows) === JSON.stringify(valid[0].rows)))) return valid[0];
    throw new Error("Could not detect the delimiter. Select it from the list.");
}

function showPreview(csv, source) {
    preview = { ...analyzeCsv(csv), source };
    columnsPanel.replaceChildren();
    const key = document.createElement("select");
    key.id = "csv-key";
    const label = document.createElement("label");
    label.htmlFor = key.id;
    label.dataset.translate = "Column identifying each row";
    label.textContent = text(label.dataset.translate);
    columnsPanel.append(label, key);
    for (const [index, name] of preview.headers.entries()) {
        key.add(new Option(name, name));
        const type = document.createElement("select");
        for (const [label, value] of [["Text", "text"], ["Number", "number"]]) {
            const option = new Option(text(label), value);
            option.dataset.translate = label;
            type.add(option);
        }
        const typeLabel = document.createElement("label");
        type.id = "csv-column-type-" + index;
        typeLabel.htmlFor = type.id;
        typeLabel.textContent = name;
        columnsPanel.append(typeLabel, type);
    }
    const types = [...columnsPanel.querySelectorAll("select[id^=csv-column-type-]")];
    const updateTypes = () => types.forEach((type, index) => {
        type.disabled = index === key.selectedIndex;
        if (type.disabled) type.value = "text";
    });
    key.addEventListener("change", updateTypes);
    updateTypes();
    document.getElementById("csv-preview").textContent = preview.rows.slice(0, 5)
        .map(row => row.join(" | ")).join("\n");
    updatePanel();
}

function genericConfig(source) {
    return {
        version: 1, source, id: workbookId || crypto.randomUUID(),
        separator: preview.separator, key: document.getElementById("csv-key").value,
        columns: [...columnsPanel.querySelectorAll("select[id^=csv-column-type-]")].map((type, index) => ({
            name: preview.headers[index], type: type.value
        })),
        keepMissing: document.getElementById("keep-missing").checked
    };
}

function checkConfig(config) {
    if (config.version !== 1 || ![";", ",", "\t"].includes(config.separator)
        || !Array.isArray(config.columns) || !config.columns.length || config.columns.length > 16384
        || !config.columns.every(column => typeof column?.name === "string" && column.name.trim()
            && ["text", "number"].includes(column.type))
        || new Set(config.columns.map(column => column.name)).size !== config.columns.length
        || !config.columns.some(column => column.name === config.key && column.type === "text")
        || typeof config.keepMissing !== "boolean"
        || JSON.stringify(config).length > 32767) {
        throw new Error("The workbook CSV configuration is invalid.");
    }
}

function runCommand(command, recalculate = false) {
    return new Promise(resolve => Asc.plugin.callCommand(command, false, recalculate, resolve));
}

function exportUrl(value) {
    let url;
    try {
        url = new URL(value.trim());
    } catch {
        throw new Error("Enter an HTTPS export URL without query parameters or credentials.");
    }
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
        throw new Error("Enter an HTTPS export URL without query parameters or credentials.");
    }
    return url.href;
}

function storageKey(source) {
    return storagePrefix + workbookId + ":" + source;
}

function savedToken(source) {
    if (!workbookId) return "";
    try {
        const token = localStorage.getItem(storageKey(source));
        return validToken(token || "") ? token : "";
    } catch {
        return "";
    }
}

Asc.plugin.init = async function () {
    if (initialized) return;
    initialized = true;
    Asc.scope = Asc.scope || {};
    try {
        binding = await runCommand(readWorkbookSource);
        if (!binding?.source) return;
        checkConfig(binding);
        const source = exportUrl(binding.source);
        workbookId = typeof binding.id === "string" && /^[a-f0-9-]{36}$/.test(binding.id) ? binding.id : "";
        urlField.value = source;
        urlField.readOnly = true;
        const token = savedToken(source);
        if (token) {
            remember.checked = true;
            forget.hidden = false;
            await refreshCsv(source, token, binding);
        } else {
            status.textContent = text("Enter your token to refresh this workbook.");
        }
    } catch (error) {
        status.textContent = text(error.message, error.values);
    } finally {
        updatePanel();
        refresh.disabled = false;
    }
};

Asc.plugin.button = function () {
    Asc.plugin.executeCommand("close", "");
};

forget.addEventListener("click", () => {
    try {
        localStorage.removeItem(storageKey(exportUrl(urlField.value)));
        remember.checked = false;
        forget.hidden = true;
        status.textContent = text("The token was removed from this browser.");
    } catch {
        status.textContent = text("Could not remove the token from this browser.");
    }
});

separatorField.addEventListener("change", resetPreview);
urlField.addEventListener("input", resetPreview);
tokenField.addEventListener("input", updateSourceConfirmation);

form.addEventListener("submit", async event => {
    event.preventDefault();
    if (refresh.disabled) return;
    refresh.disabled = true;

    try {
        const source = exportUrl(urlField.value);
        const enteredToken = tokenField.value.trim().replace(/^Bearer +/i, "");
        const token = enteredToken || savedToken(source);
        if (!validToken(token)) throw new Error("Enter a valid bearer token.");
        if (binding && enteredToken) {
            if (!confirmUrlField.value.trim()) {
                throw new Error("Paste the URL from the export application before sending your token.");
            }
            if (exportUrl(confirmUrlField.value) !== source) {
                throw new Error("The pasted URL does not match the workbook's export URL.");
            }
        }

        if (!binding && !preview) {
            const csv = await downloadCsv(source, token);
            if (source !== exportUrl(urlField.value)) return;
            showPreview(csv, source);
            status.textContent = text("Check the columns and select the key column.");
            return;
        }
        const config = binding || genericConfig(source);
        checkConfig(config);
        if (config.source !== source || (preview && preview.source !== source)) {
            throw new Error("The source URL changed. Reopen the plugin.");
        }
        workbookId = config.id;
        await refreshCsv(source, token, config);
        binding = config;
        urlField.value = source;
        urlField.readOnly = true;
        tokenField.value = "";
        updatePanel();

        try {
            if (remember.checked) localStorage.setItem(storageKey(source), token);
            else if (workbookId) localStorage.removeItem(storageKey(source));
            forget.hidden = !remember.checked;
        } catch {
            status.textContent += " " + text("The browser could not update the stored token.");
        }
    } catch (error) {
        status.textContent = text(error.message, error.values);
    } finally {
        refresh.disabled = false;
    }
});

async function downloadCsv(source, token) {
    status.textContent = text("Loading CSV…");
    let response;
    try {
        response = await fetch(source, {
            headers: { Authorization: "Bearer " + token },
            credentials: "omit",
            cache: "no-store",
            redirect: "error"
        });
    } catch {
        throw new Error("Could not reach the export. Check the URL, proxy, and the plugin's CORS origin.");
    }
    if (response.status === 401) throw new Error("Token rejected. Enter an active token for this source.");
    if (!response.ok) {
        const error = new Error("The export returned HTTP {status}.");
        error.values = { status: response.status };
        throw error;
    }
    if (!/^text\/csv(?:;|$)/i.test(response.headers.get("content-type") || "")) {
        throw new Error("The response is not a CSV file.");
    }
    return response.text();
}

async function refreshCsv(source, token, config) {
    const synchronize = async () => {
        const csv = await downloadCsv(source, token);
        const headers = config.columns.map(column => column.name);
        const rows = parseCsv(csv, config.separator);
        const importedRows = readCsvRows(rows, config);
        status.textContent = text("Updating workbook…");
        Asc.scope.csvRefresh = { headers, importedRows, config };
        let result;
        try {
            result = await runCommand(updateWorkbook, true);
        } finally {
            delete Asc.scope.csvRefresh;
        }
        if (!result || result.error) throw new Error(result?.error || "ONLYOFFICE did not confirm the update.");
        status.textContent = text("Rows refreshed: {imported}. New rows: {added}. Pivot tables refreshed: {pivots}.", result);
        if (rows[0].some(name => !headers.includes(name))) {
            status.textContent += " " + text("New CSV columns were skipped to preserve the worksheet layout.");
        }
        if (result.formulaErrors) {
            status.textContent += " " + text("Some formulas could not be extended.");
        }
        if (result.pivotErrors) {
            status.textContent += " " + text("Pivot tables with errors: {pivotErrors}. Check their source ranges and editing permissions.", result);
        }
        if (result.pivotsWithoutHeaders) {
            status.textContent += " " + text("Pivot tables skipped: {pivotsWithoutHeaders}. Fill in the empty source headers.", result);
        }
    };

    // Embedded panels may be denied access to Web Locks. Only retry if the callback never started.
    let started = false;
    try {
        const locks = navigator.locks;
        if (locks) {
            return await locks.request(storagePrefix + source, () => {
                started = true;
                return synchronize();
            });
        }
    } catch (error) {
        if (started || !["SecurityError", "NotAllowedError"].includes(error?.name)) throw error;
    }
    return synchronize();
}
