import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import * as store from "../scripts/store.js";

describe("store", () => {
    it("keeps entries per language and removes one language whole", async () => {
        await store.putEntries("es", [{ key: "casa", word: "casa", senses: ["-|hogar"] }]);
        await store.putEntries("pt-PT", [{ key: "casa", word: "casa", senses: ["-|lar"] }]);
        await store.putFile("es.aff", new Uint8Array([1, 2]));
        await store.setInstalled({ lang: "es", commit: "c", entries: 1, installed: 0 });

        expect((await store.getEntry("es", "casa"))?.senses).toEqual(["-|hogar"]);
        expect((await store.listInstalled()).map((d) => d.lang)).toEqual(["es"]);

        await store.removeLanguage("es");
        expect(await store.getEntry("es", "casa")).toBeUndefined();
        expect(await store.getFile("es.aff")).toBeUndefined();
        expect(await store.getInstalled("es")).toBeUndefined();
        expect((await store.getEntry("pt-PT", "casa"))?.senses).toEqual(["-|lar"]);
    });
});
