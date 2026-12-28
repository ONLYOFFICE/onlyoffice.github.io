import { afterEach, describe, expect, it } from "vitest";
import { isAskable, lookupBht } from "../scripts/bht.js";

describe("isAskable", () => {
    it("asks ordinary words and phrases", () => {
        expect(isAskable("hello")).toBe(true);
        expect(isAskable("rock'n'roll")).toBe(true);
        expect(isAskable("and or")).toBe(true);
        expect(isAskable("e.g.")).toBe(true);
    });

    it("does not ask what the service answers without CORS", () => {
        expect(isAskable("and/or")).toBe(false);
        expect(isAskable(" .. ")).toBe(false);
        expect(isAskable(".")).toBe(false);
        expect(isAskable("  ")).toBe(false);
    });
});

describe("lookupBht", () => {
    const original = globalThis.XMLHttpRequest;
    afterEach(() => {
        globalThis.XMLHttpRequest = original;
    });

    it("finds nothing for and/or without a request", async () => {
        let asked = 0;
        globalThis.XMLHttpRequest = class {
            open() {
                asked++;
            }
            send() {}
        };
        expect(await lookupBht("and/or", "key")).toEqual([]);
        expect(asked).toBe(0);
    });
});
