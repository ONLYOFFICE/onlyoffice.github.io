// getStyle rejects a style it cannot have, so its callers can tell; the
// style of a document is checked this way before it is taken (see
// test/services/citation-service.test.js).
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CslStylesManager } from "./styles-manager.js";

const STYLES = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../resources/csl/styles");

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("getStyle", () => {
    it("rejects a style the repository does not have", async () => {
        vi.stubGlobal("fetch", async () => new Response("<html>Not Found</html>", { status: 404 }));
        const manager = new CslStylesManager("zoteroStyleId", "zoteroLastStyleCopy");
        manager.setRestApiAvailable(true);

        await expect(manager.getStyle("apa-modified", false)).rejects.toBeTruthy();
    });

    it("takes a bundled style from the plugin when the repository is out of reach", async () => {
        const csl = '<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text"><info><category citation-format="author-date"/></info></style>';
        /** @type {Array<string>} */
        const urls = [];
        vi.stubGlobal("fetch", async (/** @type {string} */ url) => {
            urls.push(url);
            if (url.indexOf("https://") === 0) throw new TypeError("Failed to fetch");
            return new Response(csl, { status: 200 });
        });
        const manager = new CslStylesManager("zoteroStyleId", "zoteroLastStyleCopy");
        manager.setRestApiAvailable(true);

        const style = await manager.getStyle("apa", false);

        expect(style.content).toBe(csl);
        expect(urls).toEqual(["https://www.zotero.org/styles/apa", "./resources/csl/styles/apa.csl"]);
    });

    it("does not look in the plugin for a style it does not ship", async () => {
        /** @type {Array<string>} */
        const urls = [];
        vi.stubGlobal("fetch", async (/** @type {string} */ url) => {
            urls.push(url);
            throw new TypeError("Failed to fetch");
        });
        const manager = new CslStylesManager("zoteroStyleId", "zoteroLastStyleCopy");
        manager.setRestApiAvailable(true);

        await expect(manager.getStyle("apa-modified", false)).rejects.toBeTruthy();
        expect(urls).toEqual(["https://www.zotero.org/styles/apa-modified"]);
    });

    it("rejects a style that is out of reach offline", async () => {
        const manager = new CslStylesManager("zoteroStyleId", "zoteroLastStyleCopy");
        manager.setRestApiAvailable(false);

        await expect(manager.getStyle("apa-modified", false)).rejects.toBeTruthy();
    });
});

describe("the settings of a document", () => {
    /**
     * The manager of a document just opened, with the styles of the plugin.
     * @param {string} [styleKey]
     */
    function openDocument(styleKey) {
        vi.stubGlobal("fetch", async (/** @type {string} */ url) =>
            new Response(readFileSync(resolve(STYLES, url.split("/").pop() || ""), "utf8")),
        );
        return new CslStylesManager(styleKey || "zoteroStyleId", "zoteroLastStyleCopy");
    }

    /** @param {CslStylesManager} manager */
    const settingsOf = (manager) => ({
        style: manager.getLastUsedStyleId(),
        format: manager.getLastUsedFormat(),
        notes: manager.getLastUsedNotesStyle(),
        url: manager.getIncludeUrlForPaperArticles(),
        abbreviate: manager.getAbbreviateJournalTitles(),
    });
    const numeric = { style: "ieee", format: "numeric", notes: "footnotes", url: true, abbreviate: false };
    const notes = { style: "chicago-notes-bibliography", format: "note", notes: "endnotes", url: false, abbreviate: true };

    /** @param {CslStylesManager} manager */
    async function chooseNotes(manager) {
        await manager.getStyle("chicago-notes-bibliography");
        manager.saveLastUsedNotesStyle("endnotes");
        manager.saveIncludeUrlForPaperArticles(false);
        manager.saveAbbreviateJournalTitles(true);
    }

    it("stay when others are chosen in another open document", async () => {
        const first = openDocument();
        await first.getStyle("ieee");
        const second = openDocument();

        await chooseNotes(second);

        expect(settingsOf(first)).toEqual(numeric);
        expect(settingsOf(second)).toEqual(notes);
        expect(first.cached(first.getLastUsedStyleIdOrDefault())).toBeTruthy();
    });

    it("are those chosen last for a document opened later", async () => {
        await chooseNotes(openDocument());

        expect(settingsOf(openDocument())).toEqual(notes);
    });

    it("stay when a style is chosen in the plugin's sibling", async () => {
        // Zotero and Mendeley keep the format of the style under one key.
        const zotero = openDocument("zoteroStyleId");
        await zotero.getStyle("ieee");
        const mendeley = openDocument("mendStyleId");

        await mendeley.getStyle("chicago-notes-bibliography");

        expect(zotero.getLastUsedFormat()).toBe("numeric");
        expect(mendeley.getLastUsedFormat()).toBe("note");
    });
});
