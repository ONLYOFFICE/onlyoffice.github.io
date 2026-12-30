import { afterEach, expect, it } from "vitest";
import { CitationDocService } from "../src/app/services/citation-doc-service.js";

afterEach(() => {
    delete (/** @type {any} */ (globalThis).Api);
});

it.each([
    ["the plugin's own", ["MENDELEY_CITATION_1", "other", "MENDELEY_BIBLIOGRAPHY"], true, ["other"]],
    ["none of the plugin's", ["other"], false, ["other"]],
    ["none at all", [], false, []],
])("with content controls that are %s, tells whether any became text", async (_name, tags, isFound, left) => {
    let controls = tags;
    /** @type {any} */ (globalThis).Api = {
        GetDocument: () => ({
            GetAllContentControls: () =>
                controls.map((tag) => ({
                    GetTag: () => tag,
                    Delete: () => (controls = controls.filter((other) => other !== tag)),
                })),
        }),
    };
    window.Asc.plugin.callCommand = /** @type {any} */ (
        (/** @type {Function} */ fn, /** @type {any} */ c, /** @type {any} */ r, /** @type {Function} */ callback) => callback(fn())
    );

    expect(await new CitationDocService("MENDELEY_CITATION", "MENDELEY_BIBLIOGRAPHY").saveAsText()).toBe(isFound);
    expect(controls).toEqual(left);
});
