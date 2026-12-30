import { beforeEach, describe, expect, it, vi } from "vitest";
import { LongDocumentProperty } from "./long-document-property.js";

describe("LongDocumentProperty", () => {
    /** @type {Map<string, string>} the custom properties of the document */
    let properties;

    beforeEach(() => {
        properties = new Map();
        vi.stubGlobal("Api", {
            GetDocument: () => ({
                GetCustomProperties: () => ({
                    Get: (/** @type {string} */ name) => (properties.has(name) ? properties.get(name) : null),
                    Add: (/** @type {string} */ name, /** @type {string} */ value) => properties.set(name, value),
                }),
            }),
        });
        window.Asc.plugin.callCommand = (fn, isClose, isCalc, callback) => callback(fn());
        return () => vi.unstubAllGlobals();
    });

    it("reads nothing where there is none", async () => {
        expect(await new LongDocumentProperty("PREF_").read()).toBe("");
    });

    it("keeps a text longer than a property can be", async () => {
        const property = new LongDocumentProperty("PREF_");
        const text = "0123456789".repeat(60);

        await property.write(text);

        expect([...properties.keys()]).toEqual(["PREF_1", "PREF_2", "PREF_3"]);
        expect(properties.get("PREF_1")).toHaveLength(255);
        expect(await property.read()).toBe(text);
    });

    it("leaves nothing of a longer text", async () => {
        const property = new LongDocumentProperty("PREF_");
        await property.write("x".repeat(600));

        await property.write("short");

        expect(await property.read()).toBe("short");
    });
});
