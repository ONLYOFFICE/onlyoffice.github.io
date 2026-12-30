import { describe, expect, it, vi } from "vitest";
import { MendeleyDocumentPreferences } from "../src/app/document/mendeley-document-preferences.js";

/**
 * @param {string} saved - what the document has, "" for nothing
 * @param {Array<string>} [unavailable] - the styles that cannot be had
 */
function openDocument(saved, unavailable) {
    const document = { saved: saved, writes: 0 };
    const settings = { styleId: "ieee", format: "numeric", notesStyle: "footnotes", locale: "en-US" };
    const styleManager = /** @type {any} */ ({
        getStyle: async (/** @type {string} */ id) => {
            if (unavailable && unavailable.includes(id)) throw new Error("no style " + id);
            settings.styleId = id;
            return { content: "<style/>" };
        },
        getLastUsedStyleId: () => settings.styleId,
        getLastUsedFormat: () => settings.format,
        getLastUsedNotesStyle: () => settings.notesStyle,
        saveLastUsedNotesStyle: (/** @type {string} */ notesStyle) => (settings.notesStyle = notesStyle),
        setDocumentStyle: () => {},
        getStyleToEmbed: () => null,
    });
    const preferences = new MendeleyDocumentPreferences(
        /** @type {any} */ ({ saveLastUsedLanguage: (/** @type {string} */ locale) => (settings.locale = locale) }),
        /** @type {any} */ ({
            read: async () => document.saved,
            write: async (/** @type {string} */ text) => {
                document.saved = text;
                document.writes++;
            },
        }),
        /** @type {any} */ ({ load: async () => null, loadVersion: async () => null }),
    );
    return { document, settings, styleManager, preferences };
}

const SAVED = '{"styleId":"chicago-notes-bibliography","locale":"de-DE","notesStyle":"endnotes"}';

describe("MendeleyDocumentPreferences", () => {
    it("takes up the settings of the document", async () => {
        const { settings, styleManager, preferences } = openDocument(SAVED);

        expect(await preferences.load(styleManager)).toEqual({ unavailableStyle: false });

        expect(settings).toMatchObject({ styleId: "chicago-notes-bibliography", locale: "de-DE", notesStyle: "endnotes" });
        expect(preferences.areInUse).toBe(true);
    });

    it("keeps the settings of the user in a document without any", async () => {
        const { settings, styleManager, preferences } = openDocument("");

        await preferences.load(styleManager);

        expect(settings).toMatchObject({ styleId: "ieee", locale: "en-US", notesStyle: "footnotes" });
        expect(preferences.areInUse).toBe(false);
    });

    it("does not follow a document whose style cannot be had", async () => {
        const { settings, styleManager, preferences } = openDocument(SAVED, ["chicago-notes-bibliography"]);

        expect(await preferences.load(styleManager)).toEqual({ unavailableStyle: true });

        expect(settings.styleId).toBe("ieee");
        expect(preferences.areInUse).toBe(false);
    });

    it("does not follow what it cannot read", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        const { settings, styleManager, preferences } = openDocument("{broken");

        await preferences.load(styleManager);

        expect(settings.styleId).toBe("ieee");
        expect(preferences.areInUse).toBe(false);
    });

    it("writes the settings in use, and only those that changed", async () => {
        const { document, settings, styleManager, preferences } = openDocument("");
        settings.format = "note";
        settings.styleId = "chicago-notes-bibliography";
        settings.notesStyle = "endnotes";

        await preferences.save(styleManager, "de-DE");
        await preferences.save(styleManager, "de-DE");

        expect(document).toEqual({ saved: SAVED, writes: 1 });
        expect(preferences.areInUse).toBe(true);
        expect(await preferences.haveChanged()).toBe(false);
    });

    it("sees them taken back by Undo", async () => {
        const { document, styleManager, preferences } = openDocument("");
        await preferences.save(styleManager, "en-US");

        document.saved = "";

        expect(await preferences.haveChanged()).toBe(true);
        await preferences.load(styleManager);
        expect(preferences.areInUse).toBe(false);
    });
});
