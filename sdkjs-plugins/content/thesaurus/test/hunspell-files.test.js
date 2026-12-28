import { describe, expect, it } from "vitest";
import { hunspellToUtf8 } from "../scripts/hunspell-files.js";

/** @param {string} s */
function latin1Bytes(s) {
    return Uint8Array.from(Array.from(s), (c) => c.charCodeAt(0));
}

const decode = (/** @type {Uint8Array} */ b) => new TextDecoder("utf-8").decode(b);

describe("hunspellToUtf8", () => {
    it("leaves a UTF-8 dictionary as it is", () => {
        const aff = new TextEncoder().encode("SET UTF-8\nSFX A Y 1\n");
        const dic = new TextEncoder().encode("1\nhús/A\n");
        const out = hunspellToUtf8(aff, dic);
        expect(out.aff).toBe(aff);
        expect(out.dic).toBe(dic);
    });

    it("drops a UTF-8 byte order mark from both files", () => {
        const bom = "﻿";
        const aff = new TextEncoder().encode(bom + "SET UTF-8\nFLAG UTF-8\n");
        const dic = new TextEncoder().encode(bom + "1\ncasa/B\n");
        const out = hunspellToUtf8(aff, dic);
        expect(decode(out.aff)).toBe("SET UTF-8\nFLAG UTF-8\n");
        expect(decode(out.dic)).toBe("1\ncasa/B\n");
    });

    it("recodes an ISO 8859-1 dictionary and reads its flags as characters", () => {
        const aff = latin1Bytes("SET ISO8859-1\nTRY esianrtolcdugmphbyfvkwz\nSFX \xe4 Y 1\nSFX \xe4 0 n .\n");
        const dic = latin1Bytes("1\nHaus/\xe4\n");
        const out = hunspellToUtf8(aff, dic);
        const affText = decode(out.aff);
        expect(affText.startsWith("SET UTF-8\nFLAG UTF-8\n")).toBe(true);
        expect(affText).toContain("SFX ä Y 1");
        expect(decode(out.dic)).toBe("1\nHaus/ä\n");
    });

    it("keeps a named flag type", () => {
        const aff = latin1Bytes("SET ISO8859-1\nFLAG long\n");
        const out = hunspellToUtf8(aff, latin1Bytes("1\nx/Aa\n"));
        const affText = decode(out.aff);
        expect(affText).toBe("SET UTF-8\nFLAG long\n");
    });

    it("treats a dictionary without SET as ISO 8859-1", () => {
        const out = hunspellToUtf8(latin1Bytes("TRY \xe9\n"), latin1Bytes("1\ncaf\xe9\n"));
        expect(decode(out.aff)).toBe("SET UTF-8\nFLAG UTF-8\nTRY é\n");
        expect(decode(out.dic)).toBe("1\ncafé\n");
    });
});
