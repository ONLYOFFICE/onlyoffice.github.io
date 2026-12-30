// The queue of requests to the Zotero web API: two at a time, the requests
// of an action the user waits on before those of a search.
import { afterEach, describe, expect, it, vi } from "vitest";
import { RateLimitedFetcher } from "../../src/app/zotero/zotero-api-fetcher.js";

const headers = { "Zotero-API-Version": "3", "Zotero-API-Key": "" };

/** Answers each request when told, recording the order they were sent in. */
function fakeServer() {
    /** @type {Array<string>} */
    const sent = [];
    /** @type {Array<() => void>} */
    const answers = [];
    vi.stubGlobal("fetch", (/** @type {URL} */ url) => {
        sent.push(url.pathname);
        return new Promise((resolve) => {
            answers.push(() => resolve(new Response("[]", { status: 200 })));
        });
    });
    return {
        sent,
        /** Answers the request being sent, once it is. */
        async answer() {
            await vi.waitFor(() => expect(answers.length).toBeGreaterThan(0));
            /** @type {() => void} */ (answers.shift())();
        },
    };
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe("RateLimitedFetcher", () => {
    it("sends two requests at a time, in the order they came", async () => {
        const server = fakeServer();
        const fetcher = new RateLimitedFetcher({ minInterval: 0 });
        const signal = new AbortController().signal;

        const requests = ["search1", "search2", "search3"].map((name) =>
            fetcher.fetchWithRetry(new URL("https://api/" + name), headers, signal),
        );
        await vi.waitFor(() => expect(server.sent).toHaveLength(2));
        expect(server.sent).toEqual(["/search1", "/search2"]);

        await server.answer();
        await vi.waitFor(() => expect(server.sent).toHaveLength(3));
        await server.answer();
        await server.answer();
        await Promise.all(requests);
    });

    it("keeps the interval between the two", async () => {
        vi.useFakeTimers();
        const server = fakeServer();
        const fetcher = new RateLimitedFetcher({ minInterval: 300 });
        fetcher.fetchWithRetry(new URL("https://api/one"), headers);
        fetcher.fetchWithRetry(new URL("https://api/two"), headers);

        await vi.advanceTimersByTimeAsync(290);
        expect(server.sent).toEqual(["/one"]);
        await vi.advanceTimersByTimeAsync(20);
        expect(server.sent).toEqual(["/one", "/two"]);
    });

    it("sends nothing until the time an overloaded server names", async () => {
        vi.useFakeTimers();
        vi.spyOn(console, "log").mockImplementation(() => {});
        /** @type {Array<string>} */
        const sent = [];
        vi.stubGlobal("fetch", async (/** @type {URL} */ url) => {
            sent.push(url.pathname);
            return sent.length === 1
                ? new Response("", { status: 429, headers: { "Retry-After": "10" } })
                : new Response("[]", { status: 200 });
        });
        const fetcher = new RateLimitedFetcher({ minInterval: 300 });
        const requests = ["one", "two", "three"].map((name) =>
            fetcher.fetchWithRetry(new URL("https://api/" + name), headers),
        );

        await vi.advanceTimersByTimeAsync(9900);
        expect(sent).toEqual(["/one"]);
        await vi.advanceTimersByTimeAsync(2000);
        const answers = await Promise.all(requests);
        expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200]);
        expect(sent.slice().sort()).toEqual(["/one", "/one", "/three", "/two"]);
    });

    it("sends the request of an action before the searches waiting", async () => {
        const server = fakeServer();
        const fetcher = new RateLimitedFetcher({ minInterval: 0 });
        const signal = new AbortController().signal;

        const requests = [
            fetcher.fetchWithRetry(new URL("https://api/search1"), headers, signal),
            fetcher.fetchWithRetry(new URL("https://api/search2"), headers, signal),
            fetcher.fetchWithRetry(new URL("https://api/search3"), headers, signal),
        ];
        await vi.waitFor(() => expect(server.sent).toHaveLength(2));
        requests.push(fetcher.fetchWithRetry(new URL("https://api/insert"), headers));
        for (let i = 0; i < requests.length; i++) {
            await server.answer();
        }
        await Promise.all(requests);

        // The searches being sent are not interrupted.
        expect(server.sent).toEqual(["/search1", "/search2", "/insert", "/search3"]);
    });
});
