/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * ONLYOFFICE plugin UI, v2: where to put a panel or a tooltip next to the
 * control it belongs to, and when to put it there again.
 *
 *   import { computePlacement, onLayoutChange } from "./oo-placement.js";
 *   const stop = onLayoutChange(anchor, panel, () => {
 *       const { x, y } = computePlacement(anchor, panel, { placement: "bottom-start", offset: 2, padding: 4 });
 *       panel.style.left = x + "px";
 *       panel.style.top = y + "px";
 *   });
 */

const OPPOSITE_SIDES = { top: "bottom", bottom: "top", left: "right", right: "left" };

/**
 * Where to put a position: fixed element next to a reference element.
 * Measures both and changes nothing.
 *
 * The element goes on the side of the placement; when it does not fit
 * there it goes to the opposite side if it fits better there, and when
 * it sticks out past its alignment edge it is aligned to the other
 * edge. Then it is moved along the side to stay inside the window.
 * An element that fits neither on the left nor on the right, as in a
 * narrow panel, goes below or above, as far to its side as the window
 * lets it: it never covers the reference.
 *
 * @param {Element} reference
 * @param {HTMLElement} floating
 * @param {{placement?: string, offset?: number, padding?: number, flip?: boolean}} [options]
 *   placement: side and alignment, "bottom-start" by default: top, bottom,
 *     left or right, with -start or -end or neither; start and end
 *     follow the direction of the text of the page;
 *   offset: gap between the two, px, 0 by default;
 *   padding: space kept to the window edges, px, 0 by default;
 *   flip: false keeps the placement as given.
 * @returns {{x: number, y: number, placement: string, availableHeight: number, availableWidth: number}}
 *   x and y for left and top; the placement used; the room on its side, px.
 */
export function computePlacement(reference, floating, options = {}) {
    const parts = (options.placement || "bottom-start").split("-");
    let side = OPPOSITE_SIDES[parts[0]] ? parts[0] : "bottom";
    let alignment = parts[1] === "start" || parts[1] === "end" ? parts[1] : "";
    const offset = options.offset || 0;
    const padding = options.padding || 0;
    const canFlip = options.flip !== false;

    const r = reference.getBoundingClientRect();
    const { width, height } = floating.getBoundingClientRect();
    const root = document.documentElement;
    const viewWidth = root.clientWidth;
    const viewHeight = root.clientHeight;
    const isRtl = getComputedStyle(floating).direction === "rtl";

    const roomOn = (s) => {
        if (s === "top")
            return r.top - offset - padding;
        if (s === "bottom")
            return viewHeight - padding - r.bottom - offset;
        if (s === "left")
            return r.left - offset - padding;
        return viewWidth - padding - r.right - offset;
    };

    let isVertical = side === "top" || side === "bottom";
    if (canFlip) {
        const need = isVertical ? height : width;
        const opposite = OPPOSITE_SIDES[side];
        if (roomOn(side) < need && roomOn(opposite) > roomOn(side))
            side = opposite;
    }

    const insideX = (left) => Math.max(padding, Math.min(left, viewWidth - padding - width));
    let x, y;
    if (canFlip && !isVertical && roomOn(side) < width) {
        // No room on the opposite side either.
        x = insideX(side === "right" ? r.right + offset : r.left - offset - width);
        side = roomOn("bottom") >= height || roomOn("bottom") >= roomOn("top") ? "bottom" : "top";
        y = side === "bottom" ? r.bottom + offset : r.top - offset - height;
        alignment = "";
        isVertical = true;
    } else if (isVertical) {
        y = side === "bottom" ? r.bottom + offset : r.top - offset - height;
        // For top and bottom, start is the left edge in a left-to-right page.
        const xFor = (a) => {
            if (!a)
                return r.left + (r.width - width) / 2;
            return (a === "start") !== isRtl ? r.left : r.right - width;
        };
        x = xFor(alignment);
        if (canFlip && alignment) {
            const otherAlignment = alignment === "start" ? "end" : "start";
            const overflow = (left) => Math.max(0, padding - left) + Math.max(0, left + width - (viewWidth - padding));
            const otherX = xFor(otherAlignment);
            if (overflow(x) > 0 && overflow(otherX) < overflow(x)) {
                alignment = otherAlignment;
                x = otherX;
            }
        }
        x = insideX(x);
    } else {
        x = side === "right" ? r.right + offset : r.left - offset - width;
        if (!alignment)
            y = r.top + (r.height - height) / 2;
        else
            y = alignment === "start" ? r.top : r.bottom - height;
        y = Math.max(padding, Math.min(y, viewHeight - padding - height));
    }

    return {
        x: x,
        y: y,
        placement: side + (alignment ? "-" + alignment : ""),
        availableHeight: isVertical ? roomOn(side) : viewHeight - 2 * padding,
        availableWidth: isVertical ? viewWidth - 2 * padding : roomOn(side)
    };
}

/**
 * Calls update now and whenever the two elements may have moved or
 * changed size: on scrolling anywhere in the page, on a resize of the
 * window, of the page or of either element.
 * @param {Element} reference
 * @param {Element} floating
 * @param {function(): void} update
 * @returns {function(): void} stops the calls
 */
export function onLayoutChange(reference, floating, update) {
    let frame = 0;
    // A size change is handled in the next frame: update itself may
    // change the size of the floating element.
    const resizeObserver = new ResizeObserver(() => {
        if (!frame) {
            frame = requestAnimationFrame(() => {
                frame = 0;
                update();
            });
        }
    });
    resizeObserver.observe(reference);
    resizeObserver.observe(floating);
    resizeObserver.observe(document.documentElement);
    window.addEventListener("scroll", update, { capture: true, passive: true });
    window.addEventListener("resize", update);
    update();
    return () => {
        resizeObserver.disconnect();
        cancelAnimationFrame(frame);
        window.removeEventListener("scroll", update, { capture: true, passive: true });
        window.removeEventListener("resize", update);
    };
}
