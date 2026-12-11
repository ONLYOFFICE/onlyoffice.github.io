// Keyboard and aria of the v2 components. The pages are made by helpers.mjs
// and the files of v2 are served from disk: no server, no network.
//
//   npm install
//   npx playwright test                 the installed Chrome or Edge (OO_BROWSER=chrome|edge to choose)
//   OO_BROWSER_PATH=...\chrome.exe      any other Chromium build
//   npx playwright install chromium     then OO_BROWSER=chromium for Playwright's own
import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
import path from "node:path";

const programFiles = [
    process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)",
    process.env.ProgramFiles || "C:\\Program Files",
    process.env.LOCALAPPDATA
].filter(Boolean);
const installed = {
    chrome: programFiles.map((dir) => path.join(dir, "Google", "Chrome", "Application", "chrome.exe")),
    edge: programFiles.map((dir) => path.join(dir, "Microsoft", "Edge", "Application", "msedge.exe"))
};
const channels = { chrome: "chrome", edge: "msedge" };

/** OO_BROWSER if given, else the first of Chrome and Edge found in Windows. */
const browser = process.env.OO_BROWSER
    || Object.keys(installed).find((name) => installed[name].some((file) => existsSync(file)))
    || "chrome";
const executablePath = process.env.OO_BROWSER_PATH || (installed[browser] || []).find((file) => existsSync(file));
const channel = executablePath ? undefined : channels[browser];

export default defineConfig({
    testDir: ".",
    testMatch: "*.spec.mjs",
    fullyParallel: true,
    reporter: process.env.CI ? "github" : "list",
    use: {
        browserName: "chromium",
        channel: channel,
        launchOptions: executablePath ? { executablePath: executablePath } : {},
        viewport: { width: 720, height: 600 },
        trace: "retain-on-failure"
    }
});
