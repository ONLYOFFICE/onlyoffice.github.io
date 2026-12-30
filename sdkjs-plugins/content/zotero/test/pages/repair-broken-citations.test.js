// What the "Repair broken citations" button of the settings tells, in every
// language of the plugin.
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { RepairBrokenCitationsButton } from "../../src/app/pages/repair-broken-citations.js";

const folder = resolve(dirname(fileURLToPath(import.meta.url)), "../../translations");
const languages = readdirSync(folder).filter((file) => /^\w+-.*\.json$/.test(file));

/**
 * The messages after a click on the button.
 * @param {() => Promise<{repaired: number, failed: number}>} repair
 */
async function messagesOf(repair) {
    document.body.innerHTML = "<button id=\"repairBrokenFieldsBtn\">Repair broken citations</button>";
    const messages = /** @type {Array<string>} */ ([]);
    const service = {
        showSuccessMessage: (/** @type {string} */ message) => messages.push("Success: " + message),
        showWarningMessage: (/** @type {string} */ message) => messages.push("Warning: " + message),
    };
    new RepairBrokenCitationsButton(/** @type {any} */ (service), repair);
    /** @type {HTMLElement} */ (document.getElementById("repairBrokenFieldsBtn")).click();
    await new Promise((resolve) => setTimeout(resolve));
    return messages;
}

const answers = [
    async () => ({ repaired: 3, failed: 0 }),
    async () => ({ repaired: 3, failed: 1 }),
    async () => ({ repaired: 0, failed: 2 }),
    async () => ({ repaired: 0, failed: 0 }),
];

it("tells how many citations were repaired and how many were not", async () => {
    const messages = [];
    for (const answer of answers) messages.push(...(await messagesOf(answer)));

    expect(messages).toEqual([
        "Success: Citations repaired: 3.",
        "Success: Citations repaired: 3. Citations that could not be repaired: 1.",
        "Warning: Citations that could not be repaired: 2.",
        "Success: No broken citations were found.",
    ]);
});

it.each(languages)("has every message in %s", async (language) => {
    const texts = JSON.parse(readFileSync(resolve(folder, language), "utf8"));
    const missing = /** @type {Array<string>} */ ([]);
    window.Asc.plugin.tr = (text) => {
        if (!texts[text]) missing.push(text);
        return texts[text] || text;
    };

    for (const answer of answers) await messagesOf(answer);
    await messagesOf(() => Promise.reject(new Error("failed")));

    expect(missing).toEqual([]);
});
