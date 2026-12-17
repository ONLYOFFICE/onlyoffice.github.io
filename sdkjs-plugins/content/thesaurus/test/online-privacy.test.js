import { beforeEach, describe, expect, it, vi } from "vitest";

/** A localStorage for each test: the module keeps what it allowed in it. */
function freshStorage() {
    const data = new Map();
    globalThis.localStorage = {
        getItem: (k) => (data.has(k) ? data.get(k) : null),
        setItem: (k, v) => data.set(k, String(v)),
        removeItem: (k) => data.delete(k),
    };
    return data;
}

describe("isPlainWord", async () => {
    const { isPlainWord, MAX_PLAIN_WORD } = await import("../scripts/online-privacy.js");

    it("takes one word, with an apostrophe or a hyphen inside", () => {
        for (const w of ["happy", "été", "aujourd'hui", "don’t", "état-major", "счастливый", "高兴", "  word "]) {
            expect(isPlainWord(w), w).toBe(true);
        }
    });

    it("does not take several words, digits, addresses or signs", () => {
        const texts = [
            "",
            "a b",
            "ИП Иванов",
            "12345",
            "C3PO",
            "P@ssw0rd",
            "john@example.com",
            "https://x",
            "x.y",
            "=SUM(A1)",
            "«мир»",
            "a—b",
            "-x",
            "x'",
            "a b",
        ];
        for (const t of texts) expect(isPlainWord(t), t).toBe(false);
    });

    it("does not take a long run of letters or ideographs", () => {
        expect(isPlainWord("a".repeat(MAX_PLAIN_WORD))).toBe(true);
        expect(isPlainWord("a".repeat(MAX_PLAIN_WORD + 1))).toBe(false);
        expect(isPlainWord("一目了然地看着他们")).toBe(false);
    });
});

describe("allow", () => {
    beforeEach(() => {
        vi.resetModules();
    });

    it("is kept for each receiver", async () => {
        const data = freshStorage();
        const { allow, isAllowed } = await import("../scripts/online-privacy.js");
        expect(isAllowed("wikimedia")).toBe(false);
        allow("wikimedia");
        expect(isAllowed("wikimedia")).toBe(true);
        expect(isAllowed("bht")).toBe(false);
        expect(JSON.parse(data.get("Thesaurus_OnlineAllowed"))).toEqual(["wikimedia"]);
    });

    it("lasts the session where the browser keeps nothing", async () => {
        globalThis.localStorage = {
            getItem: () => {
                throw new Error("blocked");
            },
            setItem: () => {
                throw new Error("blocked");
            },
        };
        const { allow, isAllowed } = await import("../scripts/online-privacy.js");
        allow("jdm");
        expect(isAllowed("jdm")).toBe(true);
    });

    it("ignores what is not a list", async () => {
        const data = freshStorage();
        data.set("Thesaurus_OnlineAllowed", '{"bht": true}');
        const { isAllowed } = await import("../scripts/online-privacy.js");
        expect(isAllowed("bht")).toBe(false);
    });
});
