import { describe, expect, it } from "vitest";
import { AdditionalWindow } from "./additional-window.js";

describe("a window not answered yet that another takes the place of", () => {
    it("answers as its close button does", async () => {
        const additionalWindow = new AdditionalWindow("Test");

        const question = additionalWindow.show("Question", "First?");
        const edit = additionalWindow.showEditWindow({ citationID: "c1", citationItems: [] });
        const message = additionalWindow.showInfoWindow("Warning!", "Message");

        expect(await question).toBe(false);
        expect(await edit).toEqual({ saved: false, data: null });

        window.Asc.plugin.button(0);
        expect(await message).toBe(true);
    });

    it("keeps the answer it was given", async () => {
        const additionalWindow = new AdditionalWindow("Test");

        const question = additionalWindow.show("Question", "First?");
        window.Asc.plugin.button(0);
        additionalWindow.show("Question", "Second?");

        expect(await question).toBe(true);
    });
});
