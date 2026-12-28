import { describe, expect, it } from "vitest";
import { createHash, randomBytes } from "node:crypto";
import { sha256, sha256Js } from "../scripts/sha256.js";

describe("sha256Js", () => {
    it("gives the known digests", () => {
        expect(sha256Js(new Uint8Array())).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
        expect(sha256Js(new TextEncoder().encode("abc"))).toBe(
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        );
    });

    it("agrees with Node at the lengths where the padding changes", () => {
        for (const n of [1, 55, 56, 63, 64, 65, 119, 120, 1000]) {
            const bytes = randomBytes(n);
            expect(sha256Js(new Uint8Array(bytes))).toBe(createHash("sha256").update(bytes).digest("hex"));
        }
    });
});

describe("sha256", () => {
    it("gives the same digest as the one computed here", async () => {
        const bytes = new Uint8Array(randomBytes(300));
        expect(await sha256(bytes)).toBe(sha256Js(bytes));
    });
});
