// The page where the user signs in to Zotero with an API key.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginPage } from "../../src/app/pages/login.js";
import { ZoteroApiChecker } from "../../src/app/zotero";

/** @param {string} id */
const get = (id) => /** @type {HTMLInputElement} */ (document.getElementById(id));

describe("LoginPage logout", () => {
    beforeEach(() => {
        const html = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../index.html"), "utf8");
        document.body.innerHTML = html.slice(html.indexOf("<body"), html.lastIndexOf("</body>"));
        vi.spyOn(ZoteroApiChecker, "runApisChecker").mockReturnValue(/** @type {any} */ ({ subscribe() {} }));
        vi.spyOn(ZoteroApiChecker, "successfullyLoggedInUsingApiKey").mockImplementation(() => {});
    });

    it("leaves no API key in the field", async () => {
        const router = { openMain: vi.fn(), openLogin: vi.fn() };
        const sdk = { setApiKey: vi.fn(async () => {}), setIsOnlineAvailable() {}, clearSettings: vi.fn() };
        new LoginPage(/** @type {any} */ (router), /** @type {any} */ (sdk)).init();
        get("apiKeyField").value = "KEY";
        get("apiKeyField").dispatchEvent(new Event("input"));
        get("saveApiKeyBtn").click();
        await vi.waitFor(() => expect(router.openMain).toHaveBeenCalled());

        get("logoutLink").click();

        expect(sdk.clearSettings).toHaveBeenCalled();
        expect(get("apiKeyField").value).toBe("");
        expect(get("saveApiKeyBtn").disabled).toBe(true);
    });
});
