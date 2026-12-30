// The translations of the plugin whose tests are run.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

/** @param {string} name */
const read = (name) => JSON.parse(readFileSync("translations/" + name + ".json", "utf8"));

const languages = /** @type {Array<string>} */ (read("langs"));

it.each(languages)("%s has the texts the other languages have", (language) => {
    const texts = Object.keys(read(language));
    const allTexts = new Set(languages.flatMap((other) => Object.keys(read(other))));

    expect([...allTexts].filter((text) => !texts.includes(text))).toEqual([]);
});
