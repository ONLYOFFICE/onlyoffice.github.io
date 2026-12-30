// Pasting HTML in the font of the place it goes to.
import { describe, expect, it } from "vitest";
import { pasteHtml, applyFontToHtml, applyFormatToHtml, readTextFormat } from "./paste-html.js";

/**
 * Runs callCommand's function against a fake document API.
 * @param {{selection?: string, paragraph?: string, style?: string, defaults?: string}} fonts
 */
function useDocument(fonts) {
    /** @param {string | undefined} font */
    const textPr = (font) => ({ GetFontFamily: () => font });
    /** @param {string | undefined} font */
    const range = (font) => (font === undefined ? null : { GetTextPr: () => textPr(font) });
    globalThis.Api = {
        CreateRun: () => {},
        GetDocument: () => ({
            GetRangeBySelect: () => range(fonts.selection),
            GetCurrentParagraph: () => ({
                GetRange: () => range(fonts.paragraph),
                GetStyle: () => (fonts.style === undefined ? null : { GetTextPr: () => textPr(fonts.style) }),
            }),
            GetDefaultTextPr: () => textPr(fonts.defaults),
        }),
    };
    window.Asc.plugin.callCommand = (fn, isClose, isCalc, callback) => callback(fn());
    /** @type {Array<Array<any>>} */
    const pasted = [];
    window.Asc.plugin.executeMethod = (name, args, callback) => {
        pasted.push([name, ...args]);
        callback();
    };
    return pasted;
}

/**
 * The top-level nodes of the HTML as [tag, font, text].
 * @param {string} html
 */
function nodes(html) {
    const container = document.createElement("div");
    container.innerHTML = html;
    return Array.from(container.childNodes).map((node) => [
        node.nodeName,
        node instanceof HTMLElement ? node.style.fontFamily.replace(/["']/g, "") : "",
        node.textContent,
    ]);
}

describe("applyFontToHtml", () => {
    it("sets the font on paragraphs and wraps bare text", () => {
        expect(nodes(applyFontToHtml("<p>One</p>\n<p>Two</p>", "Calibri"))).toEqual([
            ["P", "Calibri", "One"],
            ["#text", "", "\n"],
            ["P", "Calibri", "Two"],
        ]);
        expect(nodes(applyFontToHtml("(Smith, <i>2020</i>)", "PT Serif"))).toEqual([
            ["SPAN", "PT Serif", "(Smith, "],
            ["I", "PT Serif", "2020"],
            ["SPAN", "PT Serif", ")"],
        ]);
    });

    it("leaves the HTML as it is without a font", () => {
        expect(applyFontToHtml("<p>One</p>", null)).toBe("<p>One</p>");
    });
});

describe("pasteHtml", () => {
    it("pastes in the font of the selection", async () => {
        const pasted = useDocument({ selection: "Georgia", paragraph: "Arial", defaults: "Calibri" });
        await pasteHtml("<p>Entry</p>", { MergeLast: true });
        expect(pasted.length).toBe(1);
        expect(pasted[0][0]).toBe("PasteHtml");
        expect(nodes(pasted[0][1])).toEqual([["P", "Georgia", "Entry"]]);
        expect(pasted[0][2]).toEqual({ MergeLast: true });
    });

    it("falls back to the paragraph, its style and the document default", async () => {
        let pasted = useDocument({ paragraph: "Arial", style: "Cambria", defaults: "Calibri" });
        await pasteHtml("x");
        expect(pasted[0][1]).toContain("Arial");

        pasted = useDocument({ paragraph: "", style: "Cambria", defaults: "Calibri" });
        await pasteHtml("x");
        expect(pasted[0][1]).toContain("Cambria");

        pasted = useDocument({ defaults: "Calibri" });
        await pasteHtml("x");
        expect(pasted[0][1]).toContain("Calibri");
    });

    it("pastes superscript and subscript without the tags that a browser shows smaller", async () => {
        const pasted = useDocument({});
        await pasteHtml("H<sub>2</sub>O<sup><i>1</i>,2</sup>");
        expect(pasted[0][1]).toBe(
            'H<span style="vertical-align: sub;">2</span>O<span style="vertical-align: super;"><i>1</i>,2</span>',
        );
    });

    it("pastes the HTML unchanged when no font is found", async () => {
        const pasted = useDocument({});
        await pasteHtml("<p>Entry</p>");
        expect(pasted).toEqual([["PasteHtml", "<p>Entry</p>"]]);
    });
});

describe("the format of the text at the cursor", () => {
    /** @param {Object | null} textPr - as the editor gives it */
    function useTextPr(textPr) {
        globalThis.Api = {
            GetDocument: () => ({ GetRangeBySelect: () => (textPr ? { GetTextPr: () => textPr } : null) }),
        };
        window.Asc.plugin.callCommand = (fn, isClose, isCalc, callback) => callback(fn());
    }

    it("is put on the HTML", async () => {
        useTextPr({
            GetFontFamily: () => "PT Serif",
            GetFontSize: () => 28,
            GetBold: () => true,
            GetItalic: () => false,
            ToJSON: () => '{"color":{"auto":false,"r":15,"g":71,"b":97}}',
        });

        const container = document.createElement("div");
        container.innerHTML = applyFormatToHtml("(Smith, <i>2020</i>)", await readTextFormat());

        const span = /** @type {HTMLElement} */ (container.firstChild);
        expect(container.childNodes.length).toBe(1);
        expect(span.innerHTML).toBe("(Smith, <i>2020</i>)");
        expect(span.style.fontFamily.replace(/["']/g, "")).toBe("PT Serif");
        expect(span.style.fontSize).toBe("14pt");
        expect(span.style.fontWeight).toBe("bold");
        expect(span.style.fontStyle).toBe("normal");
        expect(span.style.color).toBe("rgb(15, 71, 97)");
    });

    it("leaves out what the editor does not tell", async () => {
        useTextPr({
            GetFontFamily: () => undefined,
            GetFontSize: () => undefined,
            GetBold: () => undefined,
            GetItalic: () => null,
            ToJSON: () => "{}",
        });
        expect(applyFormatToHtml("x", await readTextFormat())).toBe("<span>x</span>");

        useTextPr(null);
        expect(applyFormatToHtml("x", await readTextFormat())).toBe("<span>x</span>");
    });
});
