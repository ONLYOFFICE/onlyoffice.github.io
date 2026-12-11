/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * ONLYOFFICE plugin UI, v2: applies the editor's theme to the page.
 *
 * Every color of Asc.plugin.theme becomes a custom property on <html>
 * (--background-normal, --text-normal, ...), and <html> gets
 *   data-oo-theme="<theme id>"       e.g. theme-dark
 *   data-oo-theme-type="light|dark"
 * This happens at start and on every theme change, including when the
 * plugin assigns its own Asc.plugin.onThemeChanged: the module listens
 * to the editor's messages itself instead of relying on that callback.
 *
 * After each change the document receives an "oo-themechange" event
 * whose detail is the theme object.
 *
 * Every module of v2 with a custom element, and oo-message.js, imports
 * this one, so a page gets the theme from whichever of them it loads.
 */

const NON_COLOR_KEYS = new Set(["type", "name"]);

let appliedThemeJson = "";

function isThemeObject(theme) {
    return !!theme && typeof theme === "object";
}

/**
 * Applies a theme object shaped like Asc.plugin.theme.
 * @param {object} theme
 * @returns {boolean} true if anything changed
 */
export function applyTheme(theme) {
    if (!isThemeObject(theme))
        return false;

    let themeJson = "";
    try {
        themeJson = JSON.stringify(theme);
    } catch (err) {
        themeJson = "";
    }
    if (themeJson && themeJson === appliedThemeJson)
        return false;
    appliedThemeJson = themeJson;

    const root = document.documentElement;
    for (const [key, value] of Object.entries(theme)) {
        if (!NON_COLOR_KEYS.has(key) && typeof value === "string" && value !== "")
            root.style.setProperty("--" + key, value);
    }

    const type = theme.type === "dark" ? "dark" : "light";
    root.setAttribute("data-oo-theme-type", type);
    root.style.colorScheme = type;
    if (typeof theme.name === "string" && theme.name !== "")
        root.setAttribute("data-oo-theme", theme.name);
    else
        root.removeAttribute("data-oo-theme");

    document.dispatchEvent(new CustomEvent("oo-themechange", { detail: theme }));
    return true;
}

function isFromEditor(event) {
    const asc = window.Asc;
    if (asc && asc.supportOrigins)
        return !!asc.supportOrigins[event.origin];
    return event.source === window.parent;
}

function onMessage(event) {
    if (typeof event.data !== "string" || event.data.indexOf("\"theme\"") === -1)
        return;
    if (!isFromEditor(event))
        return;

    let data;
    try {
        data = JSON.parse(event.data);
    } catch (err) {
        return;
    }
    if (!data || !isThemeObject(data.theme))
        return;

    const plugin = window.Asc && window.Asc.plugin;
    if (data.guid && plugin && plugin.guid && data.guid !== plugin.guid)
        return;

    applyTheme(data.theme);
}

window.addEventListener("message", onMessage);

// The theme may already be there: plugins.js runs before any module.
if (window.Asc && window.Asc.plugin && isThemeObject(window.Asc.plugin.theme))
    applyTheme(window.Asc.plugin.theme);
