import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadFirst, githubUrls, JSDELIVR_MAX_SIZE, STALL_SECONDS } from "../scripts/download.js";

describe("githubUrls", () => {
    it("adds jsDelivr after GitHub for a mirrored repository", () => {
        expect(githubUrls("LibreOffice/dictionaries", "abc", "ru_RU/th_ru_RU_v2.dat", true, 1000)).toEqual([
            "https://raw.githubusercontent.com/LibreOffice/dictionaries/abc/ru_RU/th_ru_RU_v2.dat",
            "https://cdn.jsdelivr.net/gh/LibreOffice/dictionaries@abc/ru_RU/th_ru_RU_v2.dat",
        ]);
    });

    it("keeps GitHub only for a repository or a file jsDelivr does not serve", () => {
        expect(githubUrls("omwn/omw-data", "abc", "wns/x.tab", false, 1000)).toHaveLength(1);
        expect(githubUrls("LibreOffice/dictionaries", "abc", "de/th.dat", true, JSDELIVR_MAX_SIZE + 1)).toHaveLength(1);
    });
});

describe("downloadFirst", () => {
    const original = globalThis.XMLHttpRequest;
    afterEach(() => {
        globalThis.XMLHttpRequest = original;
        vi.useRealTimers();
    });

    /** @param {Record<string, number|"hang">} statuses - the answer of each address; none is a network error */
    function serve(statuses) {
        const asked = [];
        globalThis.XMLHttpRequest = class {
            open(method, url) {
                this.url = url;
            }
            abort() {
                this.aborted = true;
            }
            send() {
                asked.push(this.url);
                const status = statuses[this.url];
                if (status === "hang") return;
                setTimeout(() => {
                    if (status === undefined) return this.onerror();
                    this.status = status;
                    this.response = new Uint8Array([1, 2]).buffer;
                    this.onload();
                });
            }
        };
        return asked;
    }

    it("takes the second address when the first fails", async () => {
        const asked = serve({ a: 403, b: 200 });
        expect(Array.from(await downloadFirst(["a", "b"]))).toEqual([1, 2]);
        expect(asked).toEqual(["a", "b"]);
    });

    it("stops at the first address that answers", async () => {
        const asked = serve({ a: 200, b: 200 });
        await downloadFirst(["a", "b"]);
        expect(asked).toEqual(["a"]);
    });

    it("fails with the last error when none answers", async () => {
        serve({ a: 500 });
        await expect(downloadFirst(["a", "b"])).rejects.toThrow("Network error: b");
    });

    it("gives up an address that sends nothing and takes the next", async () => {
        vi.useFakeTimers();
        const asked = serve({ a: "hang", b: 200 });
        const result = downloadFirst(["a", "b"]);
        await vi.advanceTimersByTimeAsync(STALL_SECONDS * 1000);
        await vi.advanceTimersByTimeAsync(1);
        expect(Array.from(await result)).toEqual([1, 2]);
        expect(asked).toEqual(["a", "b"]);
    });
});
