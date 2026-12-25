// What the plugin's Sdk asks the Mendeley SDK for, and the pages it gives back.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Sdk } from "../src/app/sdk/sdk.js";

/**
 * A page of Mendeley documents whose next() gives the one after it.
 * @param {number} page
 * @param {number} last
 */
function mendeleyPage(page, last) {
    return {
        items: [{ id: "doc" + page, type: "journal", title: "Title " + page, authors: [{ first_name: "A", last_name: "B" }], year: 2020 }],
        next: page < last ? () => Promise.resolve(mendeleyPage(page + 1, last)) : undefined,
    };
}

describe("Sdk", () => {
    /** @type {Array<[string, any]>} */
    let calls;

    beforeEach(() => {
        calls = [];
        /** @param {string} name */
        const record = (name) => (/** @type {any} */ params) => {
            calls.push([name, params]);
            return Promise.resolve(mendeleyPage(1, 3));
        };
        // @ts-ignore
        globalThis.MendeleySDK = () => ({
            documents: { search: record("documents.search"), list: record("documents.list") },
            search: { catalog: record("search.catalog") },
            folders: { list: record("folders.list") },
        });
    });

    afterEach(() => {
        // @ts-ignore
        delete globalThis.MendeleySDK;
    });

    it("turns the pages after the first into CSL items too", async () => {
        const sdk = new Sdk({ authFlow: {} });
        const first = await sdk.getItems("climate");
        const second = await /** @type {Function} */ (first.next)();
        const third = await /** @type {Function} */ (second.next)();

        for (const page of [first, second, third]) {
            expect(page.items[0].title).toMatch(/^Title \d$/);
            expect(page.items[0].author).toEqual([{ given: "A", family: "B" }]);
        }
        expect(third.next).toBeUndefined();
    });

    it("searches the public catalog only when signed in to it", async () => {
        const sdk = new Sdk({ authFlow: {} });
        sdk.setCatalogOnly(true);

        await sdk.getItems("climate");
        const start = await sdk.getItems(null);
        const groups = await sdk.getUserGroups();

        expect(calls).toEqual([["search.catalog", { query: "climate", limit: 20, view: "bib" }]]);
        expect(start.items).toEqual([]);
        expect(groups).toEqual([]);
    });

    it("searches the library otherwise", async () => {
        const sdk = new Sdk({ authFlow: {} });

        await sdk.getItems("climate");

        expect(calls.map((call) => call[0])).toEqual(["documents.search"]);
    });
});
