import { describe, expect, it } from "vitest";
import { Message } from "./message.js";

describe("Message", () => {
    it("keeps its own type when another message is made", () => {
        document.body.innerHTML = '<div id="first"></div><div id="second"></div>';
        const first = new Message("first", { type: "warning" });
        new Message("second", { type: "error" });

        first.show("Text");

        expect(document.querySelector("#first .message-title")?.textContent).toBe("Warning");
    });

    it("shows a tag in the text as text", () => {
        document.body.innerHTML = '<div id="first"></div>';
        const text = "<img src=x onerror=alert(1)>";

        new Message("first", { type: "error" }).show(text);

        expect(document.querySelector("#first .message-text")?.textContent).toBe(text);
        expect(document.querySelector("#first img")).toBe(null);
    });
});
