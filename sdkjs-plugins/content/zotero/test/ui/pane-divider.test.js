// The dots between two parts of the panel: what dragging them and the arrow
// keys set, and what is remembered.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PaneDivider } from "../../src/app/ui/pane-divider.js";

const KEY = "test-";
/** What the styles give the pane while the user has set nothing, and at least. */
const DEFAULT_LIMIT = 180;
const LEAST_LIMIT = 80;

/** @type {HTMLElement} */
let pane;
/** @type {PaneDivider} */
let paneDivider;
/** How high the pane would be with all that is in it shown. */
let content = 0;
/** What the styles tell of the least height, if they do. */
let toldLeast = "";
/** @type {() => void} */
let onResize = () => {};

const asked = () => pane.style.getPropertyValue("--pane-height");
const saved = () => localStorage.getItem(KEY + "height");
const limit = () => Math.max(LEAST_LIMIT, parseFloat(asked() || String(DEFAULT_LIMIT)));
const height = () => Math.min(content, limit());

/** @param {"before"|"after"} side @returns {HTMLElement} the divider */
function makeDivider(side) {
    document.body.innerHTML = "<div><div id='pane'></div></div>";
    pane = /** @type {HTMLElement} */ (document.getElementById("pane"));
    Object.defineProperty(pane, "offsetHeight", { get: height });
    paneDivider = new PaneDivider(pane, KEY, side);
    const sibling = side === "after" ? pane.nextElementSibling : pane.previousElementSibling;
    const divider = /** @type {HTMLElement} */ (sibling);
    let isCaptured = false;
    divider.setPointerCapture = () => { isCaptured = true; };
    divider.hasPointerCapture = () => isCaptured;
    return divider;
}

/** @param {HTMLElement} divider @param {string} type @param {number} position */
const point = (divider, type, position) =>
    divider.dispatchEvent(
        new PointerEvent(type, { pointerId: 1, button: 0, clientX: position, clientY: position }),
    );

/** @param {HTMLElement} divider @param {number} shift */
const drag = (divider, shift) => {
    point(divider, "pointerdown", 500);
    point(divider, "pointermove", 500 + shift);
    point(divider, "lostpointercapture", 500 + shift);
};

/** @param {HTMLElement} divider @param {string} key */
const press = (divider, key) => divider.dispatchEvent(new KeyboardEvent("keydown", { key }));

beforeEach(() => {
    localStorage.clear();
    content = 1000;
    toldLeast = "";
    vi.stubGlobal("ResizeObserver", class {
        /** @param {() => void} callback */
        constructor(callback) { onResize = callback; }
        observe() {}
    });
    vi.spyOn(window, "getComputedStyle").mockImplementation(
        (element) => /** @type {any} */ ({
            flexDirection: /** @type {HTMLElement} */ (element).style.flexDirection,
            maxHeight: limit() + "px",
            getPropertyValue: () => toldLeast,
        }),
    );
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe("PaneDivider", () => {
    it("makes the pane above it higher when moved down", () => {
        const divider = makeDivider("after");
        drag(divider, 30);
        expect(height()).toBe(210);
        press(divider, "ArrowUp");
        expect(height()).toBe(200);
    });

    it("makes the pane below it higher when moved up", () => {
        const divider = makeDivider("before");
        drag(divider, -30);
        expect(height()).toBe(210);
        press(divider, "ArrowDown");
        expect(height()).toBe(200);
    });

    it("remembers what was set", () => {
        drag(makeDivider("before"), -30);
        expect(saved()).toBe("210px");

        makeDivider("before");
        expect(height()).toBe(210);
    });

    it("leaves the size to the styles when only clicked or put back", () => {
        const divider = makeDivider("before");
        drag(divider, 0);
        point(divider, "pointerdown", 500);
        point(divider, "pointermove", 530);
        point(divider, "pointermove", 500);
        point(divider, "lostpointercapture", 500);
        expect(asked()).toBe("");
        expect(saved()).toBe(null);
    });

    it("asks for no size below zero, which the styles do not know", () => {
        drag(makeDivider("after"), -400);
        expect(asked()).toBe("0px");
    });

    describe("of a pane with little in it", () => {
        it("does not lower the limit by making the pane higher", () => {
            const divider = makeDivider("after");
            content = 100;
            drag(divider, 30);
            press(divider, "ArrowDown");
            expect(limit()).toBe(DEFAULT_LIMIT);

            drag(divider, 150);
            expect(limit()).toBe(250);
            expect(height()).toBe(100);
        });

        it("does not lower the limit when the pane has no more to give", () => {
            const divider = makeDivider("after");
            content = 60;
            drag(divider, -10);
            press(divider, "ArrowUp");
            expect(limit()).toBe(DEFAULT_LIMIT);

            content = 100;
            drag(divider, -10);
            expect(limit()).toBe(90);
        });
    });

    it("is not shown while the pane is lower than the least that can be set", () => {
        const divider = makeDivider("before");
        const isShownWith = (/** @type {number} */ height) => {
            content = height;
            onResize();
            return divider.style.visibility !== "hidden";
        };
        toldLeast = LEAST_LIMIT + "px";
        expect(isShownWith(LEAST_LIMIT - 1)).toBe(false);
        expect(isShownWith(LEAST_LIMIT)).toBe(true);
        expect(isShownWith(20)).toBe(false);

        // The dots of this one hide it, whatever is in it.
        toldLeast = "";
        expect(isShownWith(20)).toBe(true);
    });

    describe("let go of below the least height", () => {
        const collapse = vi.fn();
        /** What to move by from the default height to get to the size. */
        const shiftTo = (/** @type {number} */ size) => size - DEFAULT_LIMIT;

        beforeEach(() => collapse.mockClear());

        it("hides the pane when less than half of it is left, and keeps its height", () => {
            const divider = makeDivider("after");
            paneDivider.onCollapse(collapse);
            drag(divider, 30);
            drag(divider, shiftTo(LEAST_LIMIT / 2 - 1) - 30);
            expect(collapse).toHaveBeenCalledTimes(1);
            expect(height()).toBe(210);
            expect(saved()).toBe("210px");
        });

        it("leaves the least height otherwise", () => {
            const divider = makeDivider("after");
            paneDivider.onCollapse(collapse);
            drag(divider, shiftTo(LEAST_LIMIT / 2));
            expect(collapse).not.toHaveBeenCalled();
            expect(height()).toBe(LEAST_LIMIT);
        });

        it("leaves the least height to a pane that cannot be hidden", () => {
            drag(makeDivider("after"), shiftTo(0));
            expect(height()).toBe(LEAST_LIMIT);
        });

        it("does not hide a pane beside its neighbour", () => {
            const divider = makeDivider("after");
            paneDivider.onCollapse(collapse);
            /** @type {HTMLElement} */ (pane.parentElement).style.flexDirection = "row";
            const width = () => Math.max(140, parseFloat(pane.style.getPropertyValue("--pane-width") || "210"));
            Object.defineProperty(pane, "offsetWidth", { get: width });
            drag(divider, -200);
            expect(collapse).not.toHaveBeenCalled();
            expect(width()).toBe(140);
            expect(asked()).toBe("");
        });
    });
});
