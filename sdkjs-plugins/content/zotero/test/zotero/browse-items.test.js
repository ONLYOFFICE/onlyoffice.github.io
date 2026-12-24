// The requests for what a library or a collection holds.
import { afterEach, expect, it, vi } from "vitest";
import { ZoteroSdk } from "../../src/app/zotero/zotero.js";

afterEach(() => {
    vi.unstubAllGlobals();
});

/** @param {Array<{items: Array<Object>, next?: string}>} answers */
function zoteroAnswering(answers) {
    /** @type {Array<URL>} */
    const requests = [];
    vi.stubGlobal("fetch", async (/** @type {any} */ input) => {
        requests.push(new URL(String(input.url || input)));
        const answer = answers[requests.length - 1];
        /** @type {Object<string, string>} */
        const headers = { "Content-Type": "application/json" };
        if (answer.next) headers.Link = "<" + answer.next + ">; rel=\"next\"";
        return new Response(JSON.stringify({ items: answer.items }), { status: 200, headers });
    });
    const sdk = new ZoteroSdk();
    sdk._userId = 1;
    sdk._apiKey = "test";
    sdk.setIsOnlineAvailable(true);
    return { sdk, requests };
}

it("lists a collection without a text, sorted by author, its own items only", async () => {
    const { sdk, requests } = zoteroAnswering([{ items: [{ id: "1/AAAA", title: "One" }] }]);

    const page = await sdk.browseItems(null, "COLL", "");

    expect(requests[0].pathname).toBe("/users/1/collections/COLL/items/top");
    expect(requests[0].searchParams.get("sort")).toBe("creator");
    expect(requests[0].searchParams.has("q")).toBe(false);
    expect(page.items).toHaveLength(1);
    expect(page.next).toBeUndefined();
});

it("looks for a text in a whole group, page by page", async () => {
    const { sdk, requests } = zoteroAnswering([
        { items: [{ id: "7/AAAA", title: "One" }], next: "https://api.zotero.org/groups/7/items/top?start=25" },
        { items: [{ id: "7/BBBB", title: "Two" }] },
    ]);

    const first = await sdk.browseItems("7", null, "cell");
    const second = await first.next();

    expect(requests[0].pathname).toBe("/groups/7/items/top");
    expect(requests[0].searchParams.get("q")).toBe("cell");
    expect(requests[1].searchParams.get("start")).toBe("25");
    expect(second.items[0].title).toBe("Two");
    expect(second.next).toBeUndefined();
});
