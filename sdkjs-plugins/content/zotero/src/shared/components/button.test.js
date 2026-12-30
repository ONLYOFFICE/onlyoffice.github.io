// What the button makes of the element it is given.
import { beforeEach, describe, expect, it } from "vitest";
import { Button } from "./button.js";

/** @type {HTMLButtonElement} */
let element;

/** What the pages do once the translations are there. */
const translatePage = (/** @type {string} */ text) => {
    Array.from(document.getElementsByClassName("i18n")).forEach((el) => {
        if (/** @type {HTMLElement} */ (el).innerText.trim()) /** @type {HTMLElement} */ (el).innerText = text;
    });
};

beforeEach(() => {
    document.body.innerHTML = "<div><button id='button' class='i18n'>Insert</button></div>";
    element = /** @type {HTMLButtonElement} */ (document.getElementById("button"));
});

describe("Button", () => {
    it("shows the text that is set after the page was translated", () => {
        const button = new Button("button", {});
        translatePage("Einfügen");
        expect(element.textContent).toBe("Einfügen");

        button.setText("2 Zitate einfügen");
        expect(element.textContent).toBe("2 Zitate einfügen");
    });

    it("leaves the hint of a button without a text to the page", () => {
        element.textContent = "";
        element.title = "Refresh";
        new Button("button", {});
        expect(element.classList.contains("i18n")).toBe(true);
    });
});
