/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * ONLYOFFICE plugin UI, v2: reading and watching the native <select> that
 * <oo-select> and <oo-list> stand in for.
 *
 *   import { itemsFromSelect, selectedIndexes, setSelectedIndexes, onSelectionChange } from "./oo-native-select.js";
 *   listbox.setItems(itemsFromSelect(select));
 *   listbox.setSelectedValues(selectedIndexes(select));
 *   setSelectedIndexes(select, listbox.getSelectedValues());
 *   onSelectionChange(select, () => render());
 *
 * option.index counts the options before the option, so these functions
 * count the options themselves: a select with thousands of them is read
 * in one pass.
 *
 * A change of the chosen options from code sets select.value,
 * select.selectedIndex or option.selected, as Angular's ngModel, React's
 * value and Vue's v-model do, or resets the form. None of these is a
 * mutation of the DOM, so a MutationObserver does not see them, and the
 * browser sends no event. onSelectionChange() puts its own setters on
 * that select and its options, which call the browser's ones and then
 * the callback.
 */

/** @type {WeakMap<HTMLSelectElement, function(): void>} */
const callbacks = new WeakMap();
/** @type {WeakSet<HTMLSelectElement>} the selects with a callback due */
const pending = new WeakSet();
/** @type {WeakSet<Element>} the elements whose setters are replaced */
const watchedElements = new WeakSet();

const SELECT_PROPERTIES = ["value", "selectedIndex"];

/**
 * Listbox items from the options of a <select>: the value of each is its
 * index, an option's title is its description. Hidden options are left out.
 * @param {HTMLSelectElement} select
 * @returns {Array<{value: string, text: string, description?: string, disabled?: boolean}|{label: string, items: Array<object>}>}
 */
export function itemsFromSelect(select) {
    const indexes = new Map();
    Array.from(select.options).forEach((option, index) => indexes.set(option, index));
    const toItem = (option, groupDisabled) => ({
        value: String(indexes.get(option)),
        text: option.text,
        description: option.title,
        disabled: option.disabled || groupDisabled
    });
    const items = [];
    for (const child of select.children) {
        if (child instanceof HTMLOptionElement) {
            if (!child.hidden)
                items.push(toItem(child, false));
        } else if (child instanceof HTMLOptGroupElement) {
            const options = Array.from(child.children).filter((option) => option instanceof HTMLOptionElement && !option.hidden);
            items.push({ label: child.label, items: options.map((option) => toItem(option, child.disabled)) });
        }
    }
    return items;
}

/**
 * The indexes of the chosen options, as strings: the values of the items
 * from itemsFromSelect().
 * @param {HTMLSelectElement} select
 * @returns {Array<string>}
 */
export function selectedIndexes(select) {
    if (!select.multiple)
        return Array.from(select.selectedOptions, (option) => String(option.index));
    const indexes = [];
    Array.from(select.options).forEach((option, index) => {
        if (option.selected)
            indexes.push(String(index));
    });
    return indexes;
}

/**
 * Chooses the options at these indexes, and no others.
 * @param {HTMLSelectElement} select
 * @param {Array<string>} indexes - as selectedIndexes() gives them
 */
export function setSelectedIndexes(select, indexes) {
    const chosen = new Set(indexes.map(String));
    Array.from(select.options).forEach((option, index) => {
        const selected = chosen.has(String(index));
        if (option.selected !== selected)
            option.selected = selected;
    });
}

function schedule(select) {
    if (!select || !callbacks.has(select) || pending.has(select))
        return;
    pending.add(select);
    // Once for a whole loop over the options.
    queueMicrotask(() => {
        pending.delete(select);
        const callback = callbacks.get(select);
        if (callback)
            callback();
    });
}

/** Puts a setter on the element that calls the prototype's one, then after(element). */
function wrapSetters(element, prototype, names, after) {
    if (watchedElements.has(element))
        return;
    watchedElements.add(element);
    for (const name of names) {
        const native = Object.getOwnPropertyDescriptor(prototype, name);
        Object.defineProperty(element, name, {
            configurable: true,
            enumerable: native.enumerable,
            get() {
                return native.get.call(this);
            },
            set(value) {
                native.set.call(this, value);
                after(this);
            }
        });
    }
}

function watchOptions(select) {
    for (const option of select.options)
        wrapSetters(option, HTMLOptionElement.prototype, ["selected"], (target) => schedule(target.closest("select")));
}

// reset comes before the form is reset: the callbacks go after it.
document.addEventListener("reset", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement))
        return;
    setTimeout(() => {
        for (const element of form.elements) {
            if (element instanceof HTMLSelectElement)
                schedule(element);
        }
    });
}, true);

/**
 * Calls back after code changes which options of the select are chosen:
 * select.value, select.selectedIndex, option.selected (also of options
 * added later), a reset of the form. Several changes in a row give one
 * call. The user's choice in the native control sends "change" instead.
 * A select has one callback: a second call replaces it.
 * @param {HTMLSelectElement} select
 * @param {function(): void} callback
 */
export function onSelectionChange(select, callback) {
    const isNew = !callbacks.has(select);
    callbacks.set(select, callback);
    if (!isNew)
        return;
    wrapSetters(select, HTMLSelectElement.prototype, SELECT_PROPERTIES, schedule);
    watchOptions(select);
    new MutationObserver(() => watchOptions(select)).observe(select, { childList: true, subtree: true });
}
