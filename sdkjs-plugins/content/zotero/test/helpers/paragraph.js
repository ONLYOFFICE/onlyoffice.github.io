// A paragraph as an editor command sees it, for the commands that change its
// runs. As the editor does, it removes its empty runs with any change; the
// characters of a field are in runs that have no text and are not empty.

/** @typedef {{text: string, isField?: boolean, format?: Object<string, any>}} RunContent */

class Run {
    /** @param {RunContent} content */
    constructor({ text, isField, format }) {
        this.text = text;
        this.isField = !!isField;
        /** What is set for the run itself, by the names of the setters. */
        this.format = Object.assign({}, format);
        /** @type {Paragraph | null} */
        this.paragraph = null;
    }
    GetClassType() { return "run"; }
    GetText() { return this.text; }
    GetTextPr() {
        const { format } = this;
        return {
            SetStyle: () => {},
            GetStyle: () => null,
            GetVertAlign: () => format.VertAlign,
            GetSmallCaps: () => format.SmallCaps,
            GetUnderline: () => format.Underline,
            GetBold: () => format.Bold,
            GetItalic: () => format.Italic,
        };
    }
    SetTextPr() {}
    Copy() { return new Run(this); }
    /** @param {number} start @param {number} end */
    GetRange(start, end) {
        const paragraph = this.paragraph;
        if (paragraph && paragraph.isRemoved) throw new Error("Run must be attached to document before getting its range");
        return new Range({ run: this, at: start }, { run: this, at: end });
    }
}

class Hyperlink {
    /** @param {Array<Run>} runs @param {string} tip @param {string} bookmark */
    constructor(runs, tip, bookmark) {
        this.runs = runs;
        this.tip = tip;
        this.bookmark = bookmark;
    }
    GetClassType() { return "hyperlink"; }
    GetDisplayedText() { return this.runs.map((run) => run.text).join(""); }
    GetScreenTipText() { return this.tip; }
    GetElementsCount() { return this.runs.length; }
    /** @param {number} index */
    GetElement(index) { return this.runs[index]; }
    ToJSON() { return JSON.stringify({ anchor: this.bookmark }); }
}

class Range {
    /** @param {{run: Run, at: number}} from @param {{run: Run, at: number}} to */
    constructor(from, to) {
        this.from = from;
        this.to = to;
    }
    /** @param {Range} range */
    ExpandTo(range) { return new Range(this.from, range.to); }
    GetText() { return ""; }
    /** @returns {number} counted as the editor does, with one more between two runs */
    GetStartPos() { return /** @type {Paragraph} */ (this.from.run.paragraph).positionOf(this.from); }
    GetEndPos() { return /** @type {Paragraph} */ (this.to.run.paragraph).positionOf(this.to); }
    GetAllParagraphs() { return [this.from.run.paragraph]; }
    /** @param {any} value */
    SetVertAlign(value) { this.format("VertAlign", value); }
    /** @param {any} value */
    SetSmallCaps(value) { this.format("SmallCaps", value); }
    /** @param {any} value */
    SetUnderline(value) { this.format("Underline", value); }
    /** @param {any} value */
    SetBold(value) { this.format("Bold", value); }
    /** @param {any} value */
    SetItalic(value) { this.format("Italic", value); }
    /**
     * A run formatted in part is divided: it keeps the text before the part.
     * @param {string} name @param {any} value - null unsets it
     */
    format(name, value) {
        const paragraph = /** @type {Paragraph} */ (this.from.run.paragraph);
        const first = paragraph.elements.indexOf(this.from.run);
        const last = paragraph.elements.indexOf(this.to.run);
        const runs = /** @type {Array<Run>} */ (paragraph.elements.slice(first, last + 1));
        runs.forEach((run) => {
            const start = run === this.from.run ? this.from.at : 0;
            const end = Math.min(run === this.to.run ? this.to.at : run.text.length, run.text.length);
            if (start >= end) return;
            let part = run;
            const after = run.text.slice(end);
            const text = run.text.slice(start, end);
            if (start > 0) {
                part = new Run({ text: text, format: run.format });
                run.text = run.text.slice(0, start);
                paragraph.AddElement(part, paragraph.elements.indexOf(run) + 1);
            } else {
                run.text = text;
            }
            if (after) {
                paragraph.AddElement(new Run({ text: after, format: run.format }), paragraph.elements.indexOf(part) + 1);
            }
            if (value === null) delete part.format[name];
            else part.format[name] = value;
            // The range goes on being the same text.
            if (run === this.to.run) this.to = { run: part, at: end - start };
            if (run === this.from.run) this.from = { run: part, at: 0 };
        });
    }
    /** @param {string} _url @param {string} tip @param {string} bookmark */
    AddHyperlink(_url, tip, bookmark) {
        const paragraph = /** @type {Paragraph} */ (this.from.run.paragraph);
        const first = paragraph.elements.indexOf(this.from.run);
        const last = paragraph.elements.indexOf(this.to.run);
        const runs = /** @type {Array<Run>} */ (paragraph.elements.slice(first, last + 1)).map((run) => run.Copy());
        const after = new Run({ text: this.to.run.text.slice(this.to.at) });
        const before = new Run({ text: this.from.run.text.slice(0, this.from.at) });
        runs[runs.length - 1].text = runs[runs.length - 1].text.slice(0, this.to.at);
        runs[0].text = runs[0].text.slice(this.from.at);
        const link = new Hyperlink(runs, tip, bookmark);
        paragraph.elements.splice(first, last - first + 1, before, link, after);
        paragraph.clean();
        return link;
    }
}

class Paragraph {
    /**
     * @param {Array<string>} contents - of its runs; "<...>" is one with the characters of a field, before a text if any
     * @param {string} [id]
     */
    constructor(contents, id = "paragraph") {
        this.id = id;
        this.isRemoved = false;
        /** @type {Array<Run | Hyperlink>} */
        this.elements = contents.map((content) => {
            const [, field, text] = /** @type {RegExpMatchArray} */ (content.match(/^(<.*>)?(.*)$/));
            return new Run({ text: text, isField: !!field });
        });
        this.own();
    }
    own() {
        this.elements.forEach((element) => {
            if (element instanceof Run) element.paragraph = this;
        });
    }
    clean() {
        for (let i = this.elements.length - 2; i > 0; i--) {
            const element = this.elements[i];
            const isEmpty = element instanceof Run && !element.text && !element.isField;
            if (isEmpty && this.elements[i + 1] instanceof Run) this.elements.splice(i, 1);
        }
        this.own();
    }
    GetClassType() { return "paragraph"; }
    GetInternalId() { return this.id; }
    GetText() { return this.elements.map((element) => (element instanceof Run ? element.text : element.GetDisplayedText())).join(""); }
    GetElementsCount() { return this.elements.length; }
    /** @param {number} index */
    GetElement(index) { return this.elements[index] || null; }
    /** @param {Run} element @param {number} index */
    AddElement(element, index) { this.elements.splice(index, 0, element); this.own(); }
    /** @param {number} index */
    RemoveElement(index) { this.elements.splice(index, 1); this.clean(); }

    /** @param {{run: Run, at: number}} place */
    positionOf({ run, at }) {
        const before = this.elements.slice(0, this.elements.indexOf(run));
        return before.reduce((sum, element) => sum + (element instanceof Run ? element.text.length : 0) + 1, 0) + at;
    }

    /** The text with the formatting of each part before it, as "[Italic]". */
    get formatted() {
        let last = "";
        return this.elements
            .map((element) => {
                if (!(element instanceof Run) || !element.text) return "";
                const format = Object.keys(element.format)
                    .sort()
                    .map((name) => (element.format[name] === true ? name : element.format[name]))
                    .join(" ");
                const mark = format === last ? "" : "[" + format + "]";
                last = format;
                return mark + element.text;
            })
            .join("");
    }
    /** The text with each link as {text}. */
    get read() {
        return this.elements
            .map((element) => (element instanceof Hyperlink ? "{" + element.GetDisplayedText() + "}" : element.text))
            .join("");
    }
    get fieldRuns() {
        return this.elements.filter((element) => element instanceof Run && element.isField).length;
    }
}

export { Paragraph };
