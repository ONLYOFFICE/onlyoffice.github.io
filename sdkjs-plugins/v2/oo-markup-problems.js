/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * ONLYOFFICE plugin UI, v2: finds the names in a page that v2 does not
 * have, which the browser passes over in silence.
 *
 *   import { findMarkupProblems } from "./oo-markup-problems.js";
 *   findMarkupProblems(); // ['unknown class "oo-btn--primry" on <button id="ok">']
 *
 * oo-ui.js puts what it finds into the console when the page has loaded.
 * A component without the child it needs says so itself, see
 * startWithChildren() in oo-when-parsed.js.
 */

const ELEMENTS = ["oo-list", "oo-menu", "oo-number", "oo-select", "oo-tabs", "oo-tooltip", "oo-tree"];

/** Every class of oo-ui.css and of the modules: a test compares them. */
const CLASSES = new Set(`
    oo-ui
    oo-btn oo-btn--auto oo-btn--dialog oo-btn--icon oo-btn--large oo-btn--primary oo-btn--small
    oo-check oo-check__text oo-check-group oo-check-group--row oo-checkbox oo-radio oo-toggle
    oo-details
    oo-field oo-field__error oo-field__hint oo-field__label
    oo-help oo-help--active
    oo-input oo-input--error oo-textarea oo-search
    oo-link
    oo-listbox oo-listbox--virtual oo-listbox__check oo-listbox__description oo-listbox__group
    oo-listbox__group-label oo-listbox__lines oo-listbox__more oo-listbox__option
    oo-listbox__option--active oo-listbox__option--described oo-listbox__option--out-of-view
    oo-listbox__space-above oo-listbox__space-below oo-listbox__text
    oo-loader oo-loader--large oo-loader__spinner oo-loader__text oo-loadmask
    oo-menu__end
    oo-message oo-message--error oo-message--info oo-message--inline oo-message--success
    oo-message--warning oo-message__body oo-message__close oo-message__text oo-message__title
    oo-number__button oo-number__button--down oo-number__button--up oo-number__buttons
    oo-popup
    oo-progress
    oo-range
    oo-segmented
    oo-select__caret oo-select__combobox oo-select__combobox--placeholder oo-select__empty
    oo-select__list oo-select__native oo-select__panel oo-select__panel-holder oo-select__search
    oo-select__search-input oo-select__value
    oo-split
    oo-table
    oo-tabs__button oo-tabs__list oo-tabs__panel oo-tabs__tab
    oo-tooltip
    oo-tree oo-tree--box oo-tree__caret oo-tree__check oo-tree__empty oo-tree__item
    oo-tree__item--active oo-tree__text
`.trim().split(/\s+/));

/** The start tag of an element, short: <button id="ok">. */
function tagOf(element) {
    return "<" + element.localName + (element.id ? " id=\"" + element.id + "\"" : "") + ">";
}

/**
 * The elements and classes of the page that start with "oo-" and are not
 * v2's, the classes such as oo-btn--primary without their oo-btn, and
 * oo-ui.css when it is not there. Each is named once, with the first
 * element that has it.
 * @param {Document|Element} [root] - where to look, the whole page by default
 * @returns {Array<string>}
 */
export function findMarkupProblems(root = document) {
    /** @type {Set<string>} the names already told */
    const seen = new Set();
    const problems = [];
    const add = (name, text) => {
        if (!seen.has(name)) {
            seen.add(name);
            problems.push(text);
        }
    };

    if (!getComputedStyle(document.documentElement).getPropertyValue("--oo-font-size"))
        add("oo-ui.css", "oo-ui.css is not on the page");

    for (const element of root.querySelectorAll(":not(:defined)")) {
        const name = element.localName;
        if (name.startsWith("oo-"))
            add("<" + name + ">", "unknown element <" + name + ">, v2 has <" + ELEMENTS.join(">, <") + ">");
    }

    for (const element of root.querySelectorAll("[class*='oo-']")) {
        for (const name of element.classList) {
            if (!name.startsWith("oo-"))
                continue;
            if (!CLASSES.has(name)) {
                const hint = ELEMENTS.includes(name) ? ", it is an element: <" + name + ">" : "";
                add(name, "unknown class \"" + name + "\" on " + tagOf(element) + hint);
                continue;
            }
            const [base, modifier] = name.split("--");
            if (modifier && !element.classList.contains(base) && element.localName !== base)
                add(name, "class \"" + name + "\" without \"" + base + "\" on " + tagOf(element));
        }
    }
    return problems;
}
