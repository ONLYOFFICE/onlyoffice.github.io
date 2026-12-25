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
});
