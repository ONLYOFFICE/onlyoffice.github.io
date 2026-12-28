// Options that come page by page: <oo-list>'s loadMore (oo-listbox.js).
import { test, expect, openPage, activeDescendantText } from "./helpers.mjs";

const PAGE = 25;

/**
 * An <oo-list> of 6 rows with the first options "Result 0" …, and a loadMore
 * whose calls wait for the test: finishPage(more, count) adds the next
 * options and ends the call with more, failPage() makes it throw.
 */
async function openPagedList(page, { first = PAGE, size = 6 } = {}) {
    let options = "";
    for (let i = 0; i < first; i++)
        options += `<option value="r${i}">Result ${i}</option>`;
    await openPage(page, `<label for="results">Results</label>
<oo-list><select id="results" size="${size}">${options}</select></oo-list>
<button id="after">After</button>`);
    await page.locator("oo-list[data-oo-ready]").waitFor();
    await page.evaluate((pageSize) => {
        const list = document.querySelector("oo-list");
        window.calls = 0;
        window.pending = [];
        window.pagedLoadMore = () => {
            window.calls++;
            return new Promise((resolve, reject) => window.pending.push({ resolve, reject }));
        };
        window.finishPage = (more, count = pageSize) => {
            const select = list.nativeSelect;
            const start = select.length;
            for (let i = start; i < start + count; i++)
                select.add(new Option("Result " + i, "r" + i));
            window.pending.shift().resolve(more);
        };
        window.failPage = () => window.pending.shift().reject(new Error("offline"));
        list.loadMore = window.pagedLoadMore;
    }, PAGE);
    const more = page.locator(".oo-listbox__more");
    return {
        list: page.getByRole("listbox"),
        native: page.locator("#results"),
        more: more,
        spinner: more.locator(".oo-loader__spinner")
    };
}

function calls(page) {
    return page.evaluate(() => window.calls);
}

/** Scrolls the list down by the wheel, as the user does. */
async function wheel(page, list, deltaY) {
    await list.hover();
    await page.mouse.wheel(0, deltaY);
}

/** Lets a few frames pass: what was to happen by itself has happened. */
function settle(page) {
    return page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 100)))));
}

/** Whether the element is inside the view of the list. */
function isInView(locator) {
    return locator.evaluate((element) => {
        const view = element.closest("[role=listbox]").getBoundingClientRect();
        const rect = element.getBoundingClientRect();
        return rect.top >= view.top - 0.5 && rect.bottom <= view.bottom + 0.5;
    });
}

test("scrolling near the end loads the next page once, with a spinner at the end meanwhile", async ({ page }) => {
    const { list, more, spinner } = await openPagedList(page);
    await expect(more).toHaveAttribute("aria-hidden", "true");
    await expect(spinner).toBeHidden();
    await settle(page);
    expect(await calls(page), "not called by itself").toBe(0);

    // 25 rows of 20px and a view of 6: more than a view is left below.
    await wheel(page, list, 100);
    await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(50);
    await settle(page);
    expect(await calls(page)).toBe(0);

    await wheel(page, list, 1000);
    await expect.poll(() => calls(page)).toBe(1);
    await expect(list).toHaveAttribute("aria-busy", "true");
    await expect(spinner).toBeVisible();
    // The end of the list is the row with the spinner.
    await expect.poll(() => isInView(more)).toBe(true);

    // One call at a time.
    await wheel(page, list, 300);
    await settle(page);
    expect(await calls(page)).toBe(1);

    const scrollTop = await list.evaluate((element) => element.scrollTop);
    await page.evaluate(() => window.finishPage(true));
    await expect(list.getByRole("option")).toHaveCount(2 * PAGE);
    await expect(list).not.toHaveAttribute("aria-busy");
    await expect(spinner).toBeHidden();
    expect(await list.evaluate((element) => element.scrollTop), "the view stays where it was").toBe(scrollTop);
    await settle(page);
    expect(await calls(page)).toBe(1);

    await wheel(page, list, 2000);
    await expect.poll(() => calls(page)).toBe(2);
    await page.evaluate(() => window.finishPage(false));
    await expect(list.getByRole("option")).toHaveCount(3 * PAGE);
    // The paging has ended: no row for more.
    await expect(more).toHaveCount(0);
    await wheel(page, list, 2000);
    await settle(page);
    expect(await calls(page)).toBe(2);
});

test("a page that leaves the view near the end does not ask for the next one by itself", async ({ page }) => {
    const { list } = await openPagedList(page);
    await wheel(page, list, 1000);
    await expect.poll(() => calls(page)).toBe(1);
    await page.evaluate(() => window.finishPage(true, 2));
    await expect(list.getByRole("option")).toHaveCount(PAGE + 2);
    await settle(page);
    expect(await calls(page)).toBe(1);
    // The user's next move down asks.
    await wheel(page, list, 100);
    await expect.poll(() => calls(page)).toBe(2);
});

test("the keys near the end load more, the cursor stays where it was, the size is -1 until the end", async ({ page }) => {
    const { list, native, more } = await openPagedList(page);
    await page.getByText("Results").click();
    await expect(list).toBeFocused();
    const active = list.locator(".oo-listbox__option--active");
    await expect(active).toHaveAttribute("aria-setsize", "-1");

    await page.keyboard.press("PageDown");
    expect(await activeDescendantText(list)).toBe("Result 10");
    await settle(page);
    expect(await calls(page)).toBe(0);

    await page.keyboard.press("End");
    expect(await activeDescendantText(list)).toBe("Result 24");
    await expect.poll(() => calls(page)).toBe(1);
    // The view goes on from the last option to the spinner under it.
    expect(await isInView(more)).toBe(true);
    expect(await isInView(active)).toBe(true);
    await page.evaluate(() => window.finishPage(true));
    await expect(list.getByRole("option")).toHaveCount(2 * PAGE);
    expect(await activeDescendantText(list), "the cursor stays").toBe("Result 24");
    await expect(active).toHaveText("Result 24");
    await page.keyboard.press("ArrowDown");
    expect(await activeDescendantText(list)).toBe("Result 25");

    await page.keyboard.press("End");
    await expect.poll(() => calls(page)).toBe(2);
    await page.evaluate(() => window.finishPage(false));
    await expect(list.getByRole("option")).toHaveCount(3 * PAGE);
    await expect(active).toHaveAttribute("aria-setsize", String(3 * PAGE));
    await expect(active).toHaveAttribute("aria-posinset", "50");

    // A choice from code moves the cursor to it, as in the native list.
    await native.evaluate((select) => { select.value = "r3"; });
    await expect.poll(() => activeDescendantText(list)).toBe("Result 3");
});

test("a list too short to scroll asks for more on the wheel and on the keys", async ({ page }) => {
    const { list } = await openPagedList(page, { first: 3 });
    await wheel(page, list, 100);
    await expect.poll(() => calls(page)).toBe(1);
    await page.evaluate(() => window.finishPage(true, 1));
    await expect(list.getByRole("option")).toHaveCount(4);
    await settle(page);
    expect(await calls(page)).toBe(1);

    // The mouse left over the list has highlighted an option.
    await page.getByText("Results").click();
    await page.keyboard.press("Home");
    await settle(page);
    expect(await calls(page)).toBe(1);
    await page.keyboard.press("ArrowDown");
    expect(await activeDescendantText(list)).toBe("Result 1");
    await expect.poll(() => calls(page)).toBe(2);
    await page.evaluate(() => window.finishPage(true, 1));
    await expect(list.getByRole("option")).toHaveCount(5);
    expect(await activeDescendantText(list)).toBe("Result 1");
});

test("loadMore set before the list has started is kept", async ({ page }) => {
    await openPage(page, `<div id="place"></div>`);
    await page.evaluate(() => {
        window.calls = 0;
        const list = document.createElement("oo-list");
        list.loadMore = async () => {
            window.calls++;
            return false;
        };
        list.innerHTML = `<select aria-label="Results" size="6"><option>Result 0</option><option>Result 1</option></select>`;
        document.getElementById("place").appendChild(list);
    });
    const list = page.getByRole("listbox");
    await expect(list.getByRole("option")).toHaveCount(2);
    await expect(page.locator(".oo-listbox__more")).toHaveCount(1);
    expect(await page.locator("oo-list").evaluate((element) => typeof element.loadMore)).toBe("function");
    await wheel(page, list, 100);
    await expect.poll(() => calls(page)).toBe(1);
    await expect(page.locator(".oo-listbox__more")).toHaveCount(0);
});

test("setting loadMore again starts the paging over; the call before it is not waited for", async ({ page }) => {
    const { list, native, more, spinner } = await openPagedList(page);
    await wheel(page, list, 1000);
    await expect.poll(() => calls(page)).toBe(1);

    // A new search: fewer options, another function.
    await page.evaluate(() => {
        const list = document.querySelector("oo-list");
        list.nativeSelect.replaceChildren(...Array.from({ length: 3 }, (_, i) => new Option("Found " + i, "f" + i)));
        window.searchCalls = 0;
        list.loadMore = async () => {
            window.searchCalls++;
            return false;
        };
    });
    await expect(list).not.toHaveAttribute("aria-busy");
    await expect(spinner).toBeHidden();
    await expect(list.getByRole("option").first()).toHaveText("Found 0");
    // The old search's page comes late: it does not end the new paging.
    await page.evaluate(() => window.pending.shift().resolve(false));
    await settle(page);
    await expect(more).toHaveCount(1);
    // The shorter list took the view up: that is no move of the user's.
    expect(await page.evaluate(() => window.searchCalls)).toBe(0);

    await wheel(page, list, 100);
    await expect.poll(() => page.evaluate(() => window.searchCalls)).toBe(1);
    await expect(more).toHaveCount(0);
    expect(await calls(page)).toBe(1);
    await expect(native).toHaveJSProperty("length", 3);
});

test("loadMore = null ends the paging, a call still running too", async ({ page }) => {
    const { list, more, spinner } = await openPagedList(page);
    await wheel(page, list, 1000);
    await expect.poll(() => calls(page)).toBe(1);
    await page.evaluate(() => { document.querySelector("oo-list").loadMore = null; });
    await expect(more).toHaveCount(0);
    await expect(spinner).toHaveCount(0);
    await expect(list).not.toHaveAttribute("aria-busy");
    await page.evaluate(() => window.pending.shift().resolve(true));
    await settle(page);
    await wheel(page, list, 1000);
    await settle(page);
    await expect(more).toHaveCount(0);
    expect(await calls(page)).toBe(1);
});

test("a failed page ends the paging until loadMore is set again", async ({ page }) => {
    const { list, more } = await openPagedList(page);
    await wheel(page, list, 1000);
    await expect.poll(() => calls(page)).toBe(1);
    await page.evaluate(() => window.failPage());
    await expect(more).toHaveCount(0);
    await expect(list).not.toHaveAttribute("aria-busy");
    await expect.poll(() => page.ooErrors.length).toBe(1);
    expect(page.ooErrors.pop()).toContain("Listbox: loadMore failed");

    await wheel(page, list, 300);
    await settle(page);
    expect(await calls(page)).toBe(1);

    await page.evaluate(() => {
        const list = document.querySelector("oo-list");
        list.loadMore = list.loadMore;
    });
    await expect(more).toHaveCount(1);
    await wheel(page, list, 300);
    await expect.poll(() => calls(page)).toBe(2);
});

test("a page that makes the list a long one keeps the view where it was", async ({ page }) => {
    const { list } = await openPagedList(page, { first: 190 });
    await expect(list).not.toHaveClass(/oo-listbox--virtual/);
    await wheel(page, list, 190 * 20);
    await expect.poll(() => calls(page)).toBe(1);
    await expect.poll(() => list.evaluate((element) => element.scrollHeight - element.scrollTop - element.clientHeight)).toBeLessThan(1);
    const topText = () => list.evaluate((element) => {
        const view = element.getBoundingClientRect();
        return document.elementFromPoint(view.left + 10, view.top + 3).closest("[role=option]").textContent;
    });
    const before = await topText();
    await page.evaluate(() => window.finishPage(true));
    await expect(list).toHaveClass(/oo-listbox--virtual/);
    expect(await topText()).toBe(before);
    expect(await list.locator("[role=option]").count()).toBeLessThan(60);
    // Rows drawn anew keep the row for more at the end.
    const firstDrawn = () => list.evaluate((element) => element.querySelector("[role=option]:not(.oo-listbox__option--out-of-view)").textContent);
    const drawnBefore = await firstDrawn();
    await list.evaluate((element) => { element.scrollTop -= 1000; });
    await expect.poll(firstDrawn).not.toBe(drawnBefore);
    await expect(page.locator(".oo-listbox__more")).toHaveCount(1);
    await expect(page.locator(".oo-listbox__more")).toHaveJSProperty("nextElementSibling", null);

    await wheel(page, list, 2000);
    await expect.poll(() => calls(page)).toBe(2);
    await page.evaluate(() => window.finishPage(false));
    await expect(list.locator("[role=option]").first()).toHaveAttribute("aria-setsize", "240");
});
