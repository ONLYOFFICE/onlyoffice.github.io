// The note numbers citeproc gets as noteIndex. 1.1.0 counted citations
// instead, so a note with two citations or none shifted "supra n." and
// "Ibid." for the citations after it.
import { describe, expect, it } from "vitest";
import { mayBeInNotes, numberAsInNotes } from "./note-numbers.js";

describe("mayBeInNotes", () => {
    const notes = [" Alpha,  2020 user words Ibid.\n", " first para\nsecond Beta, Study\n"];

    it("rules out a field whose text no note has", () => {
        expect(mayBeInNotes(["(Inline one)", "Ibid.", "Beta, Study"], notes)).toEqual([false, true, true]);
    });

    it("matches text whatever its spacing", () => {
        expect(mayBeInNotes(["Alpha, 2020", "para\r\nsecond"], notes)).toEqual([true, true]);
    });

    it("does not rule out a field without text, unless there are no notes", () => {
        expect(mayBeInNotes([""], notes)).toEqual([true]);
        expect(mayBeInNotes(["", "(A)"], [])).toEqual([false, false]);
    });
});

describe("numberAsInNotes", () => {
    it("numbers the citations in the text as the notes they will get", () => {
        // In the text, note 1, in the text, note 2 twice.
        expect(numberAsInNotes([0, 1, 0, 2, 2])).toEqual([1, 2, 3, 4, 4]);
    });

    it("keeps the numbers of a document all in notes", () => {
        expect(numberAsInNotes([1, 1, 2, 3])).toEqual([1, 1, 2, 3]);
    });
});
