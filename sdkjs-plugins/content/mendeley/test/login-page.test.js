// The redirect URL the sign-in page shows and sends to Mendeley.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginPage } from "../src/app/pages/login.js";

beforeEach(() => {
    const html = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../index.html"), "utf8");
    document.body.innerHTML = html.slice(html.indexOf("<body"), html.lastIndexOf("</body>"));
});

/** @param {string} pageUrl */
function redirectUrlAt(pageUrl) {
    window.happyDOM.setURL(pageUrl);
    const router = { openMain() {}, openLogin() {} };
    const page = new LoginPage(/** @type {any} */ (router), false);
    page.init();
    return /** @type {HTMLInputElement} */ (document.getElementById("redirectConfig")).value;
}

describe("LoginPage redirect URL", () => {
    it("points next to index.html", () => {
        expect(redirectUrlAt("https://example.com/plugins/mendeley/index.html?lang=en"))
            .toBe("https://example.com/plugins/mendeley/oauth.html");
    });

    it("points into the folder when the host dropped index.html", () => {
        // Cloudflare Pages redirects …/mendeley/index.html to …/mendeley/.
        expect(redirectUrlAt("https://example.pages.dev/sdkjs-plugins/content/mendeley/"))
            .toBe("https://example.pages.dev/sdkjs-plugins/content/mendeley/oauth.html");
    });
});

describe("LoginPage copy button", () => {
    /** @type {Array<[string, string]>} */
    let commands;
    /** @type {string[]} */
    let opened;

    beforeEach(() => {
        commands = [];
        document.execCommand = (name) => {
            const input = /** @type {HTMLInputElement} */ (document.getElementById("redirectConfig"));
            commands.push([name, input.value.slice(input.selectionStart || 0, input.selectionEnd || 0)]);
            return true;
        };
        opened = [];
        window.open = (url) => { opened.push(String(url)); return null; };
    });

    /** @param {Clipboard | undefined} clipboard */
    function useClipboard(clipboard) {
        Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
    }

    function clickCopy() {
        /** @type {HTMLElement} */ (document.getElementById("redirectUrlCopy")).click();
    }

    it("copies the redirect URL with the Clipboard API", async () => {
        /** @type {string[]} */
        const written = [];
        useClipboard(/** @type {any} */ ({ writeText: async (/** @type {string} */ text) => { written.push(text); } }));
        const url = redirectUrlAt("https://example.com/plugins/mendeley/index.html");

        clickCopy();

        await vi.waitFor(() => expect(opened).toEqual(["https://dev.mendeley.com/myapps.html"]));
        expect(written).toEqual([url]);
        expect(commands).toEqual([]);
    });

    it("copies by selecting the field where the Clipboard API is blocked", async () => {
        useClipboard(/** @type {any} */ ({
            writeText: () => Promise.reject(new DOMException("blocked", "NotAllowedError")),
        }));
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const url = redirectUrlAt("https://example.com/plugins/mendeley/index.html");

        clickCopy();

        await vi.waitFor(() => expect(opened).toEqual(["https://dev.mendeley.com/myapps.html"]));
        expect(commands).toEqual([["copy", url]]);
        expect(String(warn.mock.calls[0][0])).toContain("clipboard-write");
        warn.mockRestore();
    });
});

/**
 * Stubs window.open and the token request; returns what they saw.
 */
function stubSignIn(opensWindow = true) {
    const seen = {
        /** @type {string[]} */ opened: [],
        /** @type {any} the window window.open returned */ window: null,
        /** @type {Array<{url: string, body: string}>} */ tokenRequests: [],
    };
    window.open = (url, target, features) => {
        seen.opened.push(String(url) + " | " + target + " | " + features);
        seen.window = opensWindow ? { closed: false } : null;
        return seen.window;
    };
    globalThis.fetch = /** @type {any} */ (async (url, init) => {
        seen.tokenRequests.push({ url: String(url), body: String(init.body) });
        return { ok: true, json: async () => ({ access_token: "A", refresh_token: "R", expires_in: 3600 }) };
    });
    return seen;
}

/**
 * Fills the login form and presses Login.
 * @param {string} pluginUrl
 * @param {boolean} isDesktop
 * @param {string} secret
 */
function pressLogin(pluginUrl, isDesktop, secret) {
    window.happyDOM.setURL(pluginUrl);
    const page = new LoginPage(/** @type {any} */ ({ openMain() {}, openLogin() {} }), isDesktop);
    page.init();
    /** @type {HTMLInputElement} */ (document.getElementById("appIdField")).value = "123";
    /** @type {HTMLInputElement} */ (document.getElementById("appSecretField")).value = secret;
    /** @type {HTMLElement} */ (document.getElementById("loginBtn")).click();
    return page;
}

describe("LoginPage web sign-in", () => {
    const PAGE = "https://onlyoffice.github.io/sdkjs-plugins/content/mendeley/";
    /** @type {ReturnType<typeof stubSignIn>} */
    let seen;
    beforeEach(() => {
        localStorage.clear();
        seen = stubSignIn();
    });

    it("signs in for a token, as before, without a secret", () => {
        pressLogin(PAGE + "index.html", false, "");
        const url = new URL(seen.opened[0].split(" | ")[0]);
        expect(url.searchParams.get("response_type")).toBe("token");
        expect(url.searchParams.get("state")).toMatch(/^[0-9a-f]{32}$/);
        expect(seen.opened[0]).toContain(" | width=500,height=700");
    });

    it("signs in for a code with a secret, and keeps a refresh token", async () => {
        const page = pressLogin(PAGE + "index.html", false, "secret");
        const url = new URL(seen.opened[0].split(" | ")[0]);
        expect(url.searchParams.get("response_type")).toBe("code");
        expect(url.searchParams.get("redirect_uri")).toBe(PAGE + "oauth.html");
        const state = url.searchParams.get("state");
        expect(state).toMatch(/^[0-9a-f]{32}$/);

        page.onAuthCallback("WEBCODE", /** @type {string} */ (state));

        await vi.waitFor(() => expect(seen.tokenRequests.length).toBe(1));
        expect(seen.tokenRequests[0].body).toContain("code=WEBCODE");
        await vi.waitFor(() => expect(localStorage.getItem("mendRefreshToken")).toBe("R"));
    });

    it("signs in with the code the sign-in window hands its opener", async () => {
        const page = pressLogin(PAGE + "index.html", false, "secret");
        const state = /** @type {string} */ (new URL(seen.opened[0].split(" | ")[0]).searchParams.get("state"));

        expect(page.onAuthCallback("OPENERCODE", "wrong")).toBe(false);
        expect(page.onAuthCallback("OPENERCODE", state)).toBe(true);

        await vi.waitFor(() => expect(seen.tokenRequests.length).toBe(1));
        expect(seen.tokenRequests[0].body).toContain("code=OPENERCODE");
    });

    it("takes a token, not a code, from a sign-in without the secret", () => {
        const page = pressLogin(PAGE + "index.html", false, "");
        const state = /** @type {string} */ (new URL(seen.opened[0].split(" | ")[0]).searchParams.get("state"));

        expect(page.onAuthCallback("TOKEN", state)).toBe(true);

        expect(localStorage.getItem("mendToken")).toBe("TOKEN");
        expect(seen.tokenRequests).toEqual([]);
    });

    it("drops the secret and refresh token when signing in without the secret again", () => {
        localStorage.setItem("mendAppSecret", "old");
        localStorage.setItem("mendRefreshToken", "R");
        pressLogin(PAGE + "index.html", false, "");
        expect(localStorage.getItem("mendAppSecret")).toBe(null);
        expect(localStorage.getItem("mendRefreshToken")).toBe(null);
    });

    it("marks the secret optional", () => {
        pressLogin(PAGE + "index.html", false, "");
        expect(/** @type {HTMLElement} */ (document.querySelector("#appSecretWrapper span")).textContent).toBe("Secret (optional)");
    });
});

describe("LoginPage desktop sign-in", () => {
    // Desktop Editors load the plugin from onlyoffice://plugin/ (config.json "onlyofficeScheme").
    const PLUGIN_DIR = "onlyoffice://plugin/file:///C:/Users/u/plugins/%7BGUID%7D/";
    /** @type {ReturnType<typeof stubSignIn>} */
    let seen;

    beforeEach(() => {
        localStorage.clear();
        seen = stubSignIn();
    });

    /** @param {string} secret */
    function startSignIn(secret) {
        const page = pressLogin(PLUGIN_DIR + "index.html", true, secret);
        return { page, url: new URL(seen.opened[0].split(" | ")[0]) };
    }

    it("returns to the plugin's own oauth.html, in a window of the editors", () => {
        const { url } = startSignIn("secret");
        expect(/** @type {HTMLInputElement} */ (document.getElementById("redirectConfig")).value).toBe(PLUGIN_DIR + "oauth.html");
        expect(url.searchParams.get("redirect_uri")).toBe(PLUGIN_DIR + "oauth.html");
        expect(url.searchParams.get("state")).toMatch(/^[0-9a-f]{32}$/);
        expect(seen.opened[0]).toContain(" | width=500,height=700");
    });

    it("signs in with the code the window hands back, once", async () => {
        const { page, url } = startSignIn("secret");
        const state = /** @type {string} */ (url.searchParams.get("state"));

        expect(page.onAuthCallback("CODE1", state)).toBe(true);
        expect(page.onAuthCallback("CODE2", state)).toBe(false);

        await vi.waitFor(() => expect(seen.tokenRequests.length).toBe(1));
        expect(seen.tokenRequests[0].body).toContain("code=CODE1");
        expect(seen.tokenRequests[0].body).toContain("redirect_uri=" + encodeURIComponent(PLUGIN_DIR + "oauth.html"));
        await vi.waitFor(() => expect(localStorage.getItem("mendRefreshToken")).toBe("R"));
    });

    it("signs in for a token without the secret, as on the web", () => {
        const { page, url } = startSignIn("");
        expect(url.searchParams.get("response_type")).toBe("token");

        expect(page.onAuthCallback("TOKEN", /** @type {string} */ (url.searchParams.get("state")))).toBe(true);
        expect(localStorage.getItem("mendToken")).toBe("TOKEN");
    });

    it("says the sign-in is not available where no window opens", () => {
        seen = stubSignIn(false);
        startSignIn("secret");
        expect(/** @type {HTMLElement} */ (document.getElementById("loginMessage")).textContent).toContain("cannot open the Mendeley sign-in");
    });

    it("says nothing of Desktop Editors on the web", () => {
        seen = stubSignIn(false);
        pressLogin("https://example.com/plugins/mendeley/index.html", false, "secret");
        expect(/** @type {HTMLElement} */ (document.getElementById("loginMessage")).textContent).not.toContain("Desktop Editors");
    });
});

describe("LoginPage public catalog sign-in", () => {
    /** @type {ReturnType<typeof stubSignIn>} */
    let seen;
    /** @type {number} */
    let authorized;

    beforeEach(() => {
        seen = stubSignIn();
        authorized = 0;
    });

    /**
     * Fills the form and presses "Public catalog only".
     * @param {string} secret
     */
    function pressCatalogLogin(secret) {
        window.happyDOM.setURL("https://example.com/plugins/mendeley/index.html");
        const page = new LoginPage(/** @type {any} */ ({ openMain() {}, openLogin() {} }), false);
        page.init().onAuthorized(() => { authorized++; });
        /** @type {HTMLInputElement} */ (document.getElementById("appIdField")).value = "123";
        /** @type {HTMLInputElement} */ (document.getElementById("appSecretField")).value = secret;
        /** @type {HTMLElement} */ (document.getElementById("catalogLoginBtn")).click();
        return page;
    }

    it("asks for an application token, with no sign-in window", async () => {
        const page = pressCatalogLogin("S");

        await vi.waitFor(() => expect(authorized).toBe(1));
        expect(seen.opened).toEqual([]);
        expect(seen.tokenRequests.length).toBe(1);
        expect(seen.tokenRequests[0].url).toBe("https://api.mendeley.com/oauth/token");
        expect(seen.tokenRequests[0].body).toBe("grant_type=client_credentials&scope=all");
        expect(page.isCatalogOnly()).toBe(true);
        expect(localStorage.getItem("mendToken")).toBe("A");
        expect(localStorage.getItem("mendRefreshToken")).toBe(null);
    });

    it("needs the secret", async () => {
        const page = pressCatalogLogin("");
        await new Promise((r) => setTimeout(r, 20));

        expect(seen.tokenRequests).toEqual([]);
        expect(authorized).toBe(0);
        expect(page.isCatalogOnly()).toBe(false);
    });

    it("asks for a new token when the old one is out of date", async () => {
        localStorage.setItem("mendAppId", "123");
        localStorage.setItem("mendAppSecret", "S");
        localStorage.setItem("mendCatalogOnly", "true");
        localStorage.setItem("mendToken", "OLD");
        localStorage.setItem("mendTokenExpiresAt", String(Date.now() - 1));

        const page = new LoginPage(/** @type {any} */ ({ openMain() {}, openLogin() {} }), false);
        page.init().onAuthorized(() => { authorized++; });

        await vi.waitFor(() => expect(authorized).toBe(1));
        expect(seen.tokenRequests[0].body).toBe("grant_type=client_credentials&scope=all");
        expect(localStorage.getItem("mendToken")).toBe("A");
    });

    it("is over after a library sign-in and after logout", async () => {
        const page = pressCatalogLogin("S");
        await vi.waitFor(() => expect(page.isCatalogOnly()).toBe(true));

        page.onAuthCallback("T", "");
        // without the state it is only an error message: still the catalog
        expect(page.isCatalogOnly()).toBe(true);

        /** @type {HTMLElement} */ (document.getElementById("logoutLink")).click();
        expect(page.isCatalogOnly()).toBe(false);
    });
});
