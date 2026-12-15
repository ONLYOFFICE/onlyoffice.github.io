import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { cachedLookup, clearMemory } from "../scripts/online-cache.js";
import * as store from "../scripts/store.js";

const DAY = 24 * 60 * 60 * 1000;
const RESULT = [{ word: "beau", senses: [{ label: "", synonyms: [{ text: "joli", notes: [] }], antonyms: [] }] }];

describe("cachedLookup", () => {
    it("asks a word once and keeps the answer in the browser", async () => {
        let asked = 0;
        const ask = async () => {
            asked++;
            return RESULT;
        };
        expect(await cachedLookup("fr-jdm", "beau", ask, 100 * DAY)).toEqual(RESULT);
        expect(await cachedLookup("fr-jdm", "beau", ask, 100 * DAY)).toEqual(RESULT);
        expect(asked).toBe(1);

        // A new session of the plugin reads it from the storage.
        clearMemory();
        await new Promise((r) => setTimeout(r, 10));
        expect(await cachedLookup("fr-jdm", "beau", ask, 101 * DAY)).toEqual(RESULT);
        expect(asked).toBe(1);

        // Another source is asked on its own.
        await cachedLookup("fr-wikt", "beau", ask, 101 * DAY);
        expect(asked).toBe(2);
    });

    it("asks again after a month, and keeps no errors", async () => {
        let asked = 0;
        const ask = async () => {
            asked++;
            return [];
        };
        await cachedLookup("fr-jdm", "laid", ask, 0);
        clearMemory();
        await new Promise((r) => setTimeout(r, 10));
        await cachedLookup("fr-jdm", "laid", ask, 31 * DAY);
        expect(asked).toBe(2);

        const fail = async () => {
            throw new Error("down");
        };
        await expect(cachedLookup("fr-jdm", "vilain", fail, 0)).rejects.toThrow("down");
        expect(await cachedLookup("fr-jdm", "vilain", ask, 0)).toEqual([]);
    });

    it("prunes the old answers", async () => {
        await store.putOnline({ source: "fr-jdm", word: "old", time: 1, results: [] });
        await store.putOnline({ source: "fr-jdm", word: "new", time: 50 * DAY, results: [] });
        await store.pruneOnline(10 * DAY);
        expect(await store.getOnline("fr-jdm", "old")).toBeUndefined();
        expect(await store.getOnline("fr-jdm", "new")).toBeDefined();
    });
});
