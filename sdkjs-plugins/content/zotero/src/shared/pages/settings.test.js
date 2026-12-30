// The settings page, as each plugin lays it out in its index.html, with the
// settings a plugin adds to it.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

const CONTENT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

const KEYS = { styleKey: "testStyleId", styleCopyKey: "testStyleCopy", linkCitationsKey: "testLinkCitations" };

/**
 * Lays the plugin out and loads the page then: the loader finds its
 * elements when it is loaded.
 * @param {string} plugin
 */
async function loadPage(plugin) {
    const html = readFileSync(resolve(CONTENT, plugin, "index.html"), "utf8");
    document.body.innerHTML = html.slice(html.indexOf("<body"), html.lastIndexOf("</body>"));
    vi.resetModules();
    return (await import("./settings.js")).SettingsPage;
}

/** A section of a single setting, saved as `saved`. */
function fakeSection() {
    const section = {
        saved: false,
        shown: false,
        value: false,
        /** @type {Array<() => void>} */
        listeners: [],
        show() {
            section.shown = true;
            section.value = section.saved;
        },
        isChanged() {
            return section.value !== section.saved;
        },
        save() {
            section.saved = section.value;
        },
        /** @param {() => void} callback */
        subscribe(callback) {
            section.listeners.push(callback);
        },
        toggle() {
            section.value = !section.value;
            section.listeners.forEach((cb) => cb());
        },
    };
    return section;
}

function fakeRouter() {
    return { openMain: vi.fn(), openSettings: vi.fn() };
}

/** Answers with the files of the plugin, and with no list of styles. */
function serveResources() {
    vi.stubGlobal("fetch", async (/** @type {string} */ url) => {
        const name = String(url).split("/").pop() || "";
        if (name === "styles.json") return new Response("[]");
        if (/^locales-/.test(name)) return new Response(readResource("locales/" + name));
        if (/abbreviations/.test(name)) return new Response(readResource("abbreviations/" + name));
        return new Response(readResource("styles/" + name.replace(/\.csl$/, "") + ".csl"));
    });
}

/** @param {string} path */
function readResource(path) {
    return readFileSync(resolve(CONTENT, "zotero/resources/csl", path), "utf8");
}

/** @param {string} id */
function button(id) {
    return /** @type {HTMLElement} */ (document.getElementById(id));
}

describe.each(["zotero", "mendeley"])("SettingsPage in the %s layout", (plugin) => {
    it("shows the settings of the plugin with its own", async () => {
        const SettingsPage = await loadPage(plugin);
        const section = fakeSection();
        const router = fakeRouter();
        const page = new SettingsPage(router, "display-none", { ...KEYS, sections: [section] });

        page.show();

        expect(section.shown).toBe(true);
        expect(router.openSettings).toHaveBeenCalled();
        expect(button("saveSettingsBtn").hasAttribute("disabled")).toBe(true);
    });

    it("saves a setting of the plugin changed on the page", async () => {
        const SettingsPage = await loadPage(plugin);
        const section = fakeSection();
        const router = fakeRouter();
        const page = new SettingsPage(router, "display-none", { ...KEYS, sections: [section] });
        page._addEventListeners();
        page._languageSelect.addItems([["en-US", "English (US)"]], "en-US");
        page.show();

        section.toggle();
        expect(button("saveSettingsBtn").hasAttribute("disabled")).toBe(false);
        button("saveSettingsBtn").click();

        await vi.waitFor(() => expect(router.openMain).toHaveBeenCalled());
        expect(section.saved).toBe(true);
    });

    it("closes by itself only with nothing changed since it was opened", async () => {
        const SettingsPage = await loadPage(plugin);
        const section = fakeSection();
        const router = fakeRouter();
        const page = new SettingsPage(router, "display-none", { ...KEYS, sections: [section] });
        page._addEventListeners();
        page.show();

        section.toggle();
        page.closeIfUnchanged();
        expect(router.openMain).not.toHaveBeenCalled();

        page.show();
        page.closeIfUnchanged();
        expect(router.openMain).toHaveBeenCalledTimes(1);
    });

    it("does not save while it is locked", async () => {
        const SettingsPage = await loadPage(plugin);
        const section = fakeSection();
        const page = new SettingsPage(fakeRouter(), "display-none", { ...KEYS, sections: [section] });
        page._addEventListeners();
        const isDoneOff = () => button("saveSettingsBtn").hasAttribute("disabled");
        page.show();

        page.lock();
        section.toggle();
        page._hideLoader();
        expect(isDoneOff()).toBe(true);
        page.unlock();
        expect(isDoneOff()).toBe(false);

        page.show();
        page.lock();
        page.unlock();
        expect(isDoneOff()).toBe(true);
    });

    it("links the citations only once the user turns it on", async () => {
        localStorage.removeItem("testLinkCitations");
        const SettingsPage = await loadPage(plugin);
        const page = new SettingsPage(fakeRouter(), "display-none", KEYS);
        const onChange = vi.fn();
        page.onChangeState(onChange);
        page._addEventListeners();
        page._languageSelect.addItems([["en-US", "English (US)"]], "en-US");
        const toggle = () => /** @type {HTMLElement} */ (button("linkCitations").closest(".checkbox-container")).click();
        expect(page.shouldLinkCitations()).toBe(false);

        page.show();
        toggle();
        expect(page.shouldLinkCitations()).toBe(false);
        button("saveSettingsBtn").click();
        await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
        expect(page.shouldLinkCitations()).toBe(true);
        expect(onChange.mock.calls[0].map((/** @type {any} */ state) => state.linkCitations)).toEqual([true, false]);

        page.show();
        toggle();
        button("saveSettingsBtn").click();
        await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
        expect(page.shouldLinkCitations()).toBe(false);
    });

    it("keeps the style it is given a key for", async () => {
        const SettingsPage = await loadPage(plugin);
        localStorage.setItem("testStyleId", "apa");
        const page = new SettingsPage(fakeRouter(), "display-none", KEYS);

        expect(page.getLastUsedStyleId()).toBe("apa");
    });
});

describe("the preview and the options of the style", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        localStorage.clear();
    });

    /** @param {string} id */
    const isShown = (id) => !button(id).classList.contains("display-none") && !button(id).classList.contains("hidden");

    /** @param {string} style */
    async function startWith(style) {
        serveResources();
        localStorage.setItem("testStyleId", style);
        const SettingsPage = await loadPage("zotero");
        const engine = vi.spyOn(/** @type {any} */ (globalThis).CSL, "Engine");
        const page = new SettingsPage(fakeRouter(), "hidden", KEYS);
        await page.init();
        return { page, engine };
    }

    it("are not worked out until the page is opened", async () => {
        // Seconds for a large style, with the editor standing still.
        const { page, engine } = await startWith("nature");
        await page.loadSavedSettings();
        expect(engine).not.toHaveBeenCalled();

        page.show();
        expect(engine).toHaveBeenCalledTimes(1);
        expect(button("previewWrapper").textContent).toContain("Giannis");
        expect(isShown("previewWrapper")).toBe(true);
        expect(isShown("abbreviateJournalTitlesWrapper")).toBe(true);
        expect(isShown("includeUrlWrapper")).toBe(false);
    });

    it("follow the style chosen on the page", async () => {
        const { page, engine } = await startWith("nature");
        page.show();

        await page._onStyleChange("american-anthropological-association", true);

        expect(engine).toHaveBeenCalledTimes(2);
        expect(isShown("abbreviateJournalTitlesWrapper")).toBe(false);
        expect(isShown("includeUrlWrapper")).toBe(true);
    });

    it("are of the style in use when the page is opened again", async () => {
        const { page } = await startWith("nature");
        page.show();
        const preview = button("previewWrapper").innerHTML;
        localStorage.setItem("testStyleId", "ieee");
        page.getStyleManager()._loadSettings();
        await page.loadSavedSettings();

        page.show();

        expect(button("previewWrapper").textContent).toContain("Giannis");
        expect(button("previewWrapper").innerHTML).not.toBe(preview);
    });
});

describe("isReformattingNeeded", () => {
    const settings = {
        language: "en-US",
        style: "apa",
        notesStyle: "footnotes",
        styleFormat: "author-date",
        includeUrlForPaperArticles: false,
        abbreviateJournalTitles: false,
        linkCitations: false,
    };

    it.each([
        ["language", "de-DE", true],
        ["style", "ieee", true],
        ["notesStyle", "endnotes", true],
        ["styleFormat", "note", true],
        ["includeUrlForPaperArticles", true, true],
        ["abbreviateJournalTitles", true, true],
        ["linkCitations", true, false],
    ])("%s", async (name, value, expected) => {
        await loadPage("zotero");
        const { isReformattingNeeded } = await import("./settings.js");

        expect(isReformattingNeeded({ ...settings, [name]: value }, settings)).toBe(expected);
        expect(isReformattingNeeded({ ...settings }, settings)).toBe(false);
    });
});
