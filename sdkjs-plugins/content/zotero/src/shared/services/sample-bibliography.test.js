// The sample bibliography of a style, with real citeproc and real styles.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AbbreviationsManager } from "../csl/abbreviations";
import { SampleBibliography } from "./sample-bibliography.js";

const RESOURCES = resolve(dirname(fileURLToPath(import.meta.url)), "../../../resources/csl");

/** @param {string} path */
const read = (path) => readFileSync(resolve(RESOURCES, path), "utf8");

const locales = /** @type {Object<string, string>} */ ({
    "en-US": read("locales/locales-en-US.xml"),
    "de-DE": read("locales/locales-de-DE.xml"),
});

/** @param {boolean} [hasAbbreviations] */
function makeSample(hasAbbreviations = true) {
    const abbreviations = new AbbreviationsManager();
    if (hasAbbreviations) {
        abbreviations._map = { "journal of computational biology": "J Comput Biol" };
    }
    const localesManager = { getLocale: (/** @type {string} */ id) => locales[id] || null };
    return new SampleBibliography(/** @type {any} */ (localesManager), abbreviations);
}

const OPTIONS = [
    { includeUrls: true, abbreviateJournalTitles: false },
    { includeUrls: false, abbreviateJournalTitles: false },
    { includeUrls: false, abbreviateJournalTitles: true },
    { includeUrls: true, abbreviateJournalTitles: true },
];

describe("SampleBibliography", () => {
    afterEach(() => vi.restoreAllMocks());

    it.each(["nature", "american-anthropological-association", "american-medical-association"])(
        "keeps nothing of the options used before, in %s",
        (style) => {
            const content = read("styles/" + style + ".csl");
            const sample = makeSample();
            // Each of the options after each of the others.
            const order = [0, 1, 2, 3, 2, 1, 3, 0, 2, 0, 3, 1, 0];

            order.forEach((index) => {
                expect(sample.format(content, "en-US", OPTIONS[index])).toEqual(
                    makeSample().format(content, "en-US", OPTIONS[index]),
                );
            });
        },
    );

    it("builds the engine anew only for another style or language", () => {
        const engine = vi.spyOn(/** @type {any} */ (globalThis).CSL, "Engine");
        const sample = makeSample();
        const nature = read("styles/nature.csl");
        const ieee = read("styles/ieee.csl");

        OPTIONS.forEach((options) => sample.format(nature, "en-US", options));
        expect(engine).toHaveBeenCalledTimes(1);

        const german = sample.format(nature, "de-DE", OPTIONS[0]);
        expect(engine).toHaveBeenCalledTimes(2);
        expect(german).toEqual(makeSample().format(nature, "de-DE", OPTIONS[0]));

        expect(sample.format(ieee, "de-DE", OPTIONS[0])).toEqual(
            makeSample().format(ieee, "de-DE", OPTIONS[0]),
        );
    });

    it("leaves the journal titles as they are until the abbreviations are loaded", () => {
        const [, entries] = makeSample(false).format(read("styles/nature.csl"), "en-US", OPTIONS[2]);

        expect(entries.join("")).toContain("Journal of Computational Biology");
    });

    it("formats a style after a broken one", () => {
        const sample = makeSample();
        const nature = read("styles/nature.csl");
        const before = sample.format(nature, "en-US", OPTIONS[0]);

        expect(() => sample.format("<style/>", "en-US", OPTIONS[0])).toThrow();
        expect(sample.format(nature, "en-US", OPTIONS[0])).toEqual(before);
    });
});
