// A paragraph as an editor command sees it, for the commands that change its
// runs. As the editor does, it removes its empty runs with any change; the
// characters of a field are in runs that have no text and are not empty.

/** @typedef {{text: string, isField?: boolean}} RunContent */

class Run {
    /** @param {RunContent} content */
    constructor({ text, isField }) {
        this.text = text;
        this.isField = !!isField;
        /** @type {Paragraph | null} */
        this.paragraph = null;
    }
    GetClassType() { return "run"; }
    GetText() { return this.text; }
    GetTextPr() { return { SetStyle: () => {}, GetStyle: () => null }; }
    SetTextPr() {}
    Copy() { return new Run(this); }
    /** @param {number} start @param {number} end */
    GetRange(start, end) { return new Range({ run: this, at: start }, { run: this, at: end }); }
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
    /** @param {Array<string>} contents - of its runs; "<...>" is one with the characters of a field, before a text if any */
    constructor(contents) {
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
    GetInternalId() { return "paragraph"; }
    GetElementsCount() { return this.elements.length; }
    /** @param {number} index */
    GetElement(index) { return this.elements[index] || null; }
    /** @param {Run} element @param {number} index */
    AddElement(element, index) { this.elements.splice(index, 0, element); this.own(); }
    /** @param {number} index */
    RemoveElement(index) { this.elements.splice(index, 1); this.clean(); }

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
