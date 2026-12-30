// @ts-check

/// <reference path="../types-global.js" />
/// <reference types="@onlyoffice/doceditor-plugin-types" />

import { CslHtmlParser } from "../services/csl-html-parser";

/** @typedef {import("@onlyoffice/doceditor-plugin-types").PluginWindow} PluginWindow */
/** @typedef {import("@onlyoffice/doceditor-plugin-types").VariationConfig} VariationConfig */

class AdditionalWindow {
    /** @type {PluginWindow | null} */
    #window;
    /** Answers whoever waits for the window as its close button does. */
    #answerAsClosed = () => {};
    #defaultButtonFn;
    #defaultThemeChangedFn;
    #defaultTranslateFn;
    /** The window title: the name of the plugin. */
    #name;

    /** @param {string} name */
    constructor(name) {
        this.#name = name;
        this.#window = null;
        this.#defaultButtonFn = window.Asc.plugin.button;
        this.#defaultThemeChangedFn = Asc.plugin.onThemeChanged;
        this.#defaultTranslateFn = Asc.plugin.onTranslate;
    }

    /**
     * @param {string} description
     * @param {string} text
     */
    show(description, text) {
        if (this.#window) {
            this.#hide();
        }
        this.#window = new window.Asc.PluginWindow();
        /** @type {VariationConfig} */
        const variation = {
            name: this.#name,
            url: "info-window.html",
            description: window.Asc.plugin.tr(description),
            isVisual: true,
            buttons: [
                {
                    text: window.Asc.plugin.tr("Yes"),
                    primary: true,
                    isViewer: false,
                },
                { text: window.Asc.plugin.tr("No"), primary: false },
            ],
            isModal: false,
            EditorsSupport: ["word"],
            size: [380, 240],
            isViewer: true,
            isDisplayedInViewer: false,
            isInsideMode: false,
        };

        this.#onShow(variation, text, "default");
        this.#window.show(variation);

        return new Promise((resolve, reject) => {
            this.#answerAsClosed = () => resolve(false);
            window.Asc.plugin.button = (buttonId, windowId) => {
                if (buttonId === 0) {
                    resolve(true);
                } else {
                    resolve(false);
                }

                this.#hide();
            };
        });
    }    
    /**
     * @param {CitationData} content
     * @returns {Promise<{saved: boolean, data: CitationData | null}>} whether it was saved,
     *  with the edited data, null when nothing was edited
     */
    showEditWindow(content) {
        if (this.#window) {
            this.#hide();
        }
        /**
         * @type {{min: [number, number], max: [number, number]}}
         */
        const EDIT_WINDOW_SIZE_LIMITS = {
            min: [380, 200],
            max: [600, 1000],
        };
        this.#window = new window.Asc.PluginWindow();
        /** @type {VariationConfig} */
        const variation = {
            name: this.#name,
            url: "edit-window.html",
            description: window.Asc.plugin.tr("Edit citation"),
            isVisual: true,
            buttons: [
                {
                    text: window.Asc.plugin.tr("Save"),
                    primary: true,
                    isViewer: false,
                },
                { text: window.Asc.plugin.tr("Cancel"), primary: false },
            ],
            isModal: false,
            EditorsSupport: ["word"],
            size: [380, 150],
			fixedSize : false,
            isViewer: true,
            isDisplayedInViewer: false,
            isInsideMode: false,
        };

        // The editor leaves the focus in the document, and what the user types
        // would go into the citation there.
        this.#window.attachEvent("onFieldsReady", () => {
            this.#focus(() => this.#window?.command("onWindowActivated"));
        });
        this.#closeOnCancel();
        this.#onShow(variation, content, "default", EDIT_WINDOW_SIZE_LIMITS);
        this.#window.show(variation);

        return new Promise((resolve, reject) => {
            this.#answerAsClosed = () => resolve({ saved: false, data: null });
            window.Asc.plugin.button = async (buttonId, windowId) => {
                const element = await new Promise(resolve => {
                    if (!this.#window) {
                        resolve(null);
                        return;
                    }
                    this.#window.attachEvent("onSaveFields", resolve);
                    this.#window.command('onClickSave');
                });
                resolve({ saved: buttonId === 0, data: buttonId === 0 ? element : null });

                this.#hide();
            };
        });
    }
    
    /**
     * @param {string} description
     * @param {string} text
     * @param {"default" | "warning" | "success"} [type]
     */
    showInfoWindow(description, text, type) {
        if (this.#window) {
            this.#hide();
        }
        if (typeof type !== "string") {
            type = "warning";
        }
        this.#window = new window.Asc.PluginWindow();
        /** @type {VariationConfig} */
        const variation = {
            name: this.#name,
            url: "info-window.html",
            description: window.Asc.plugin.tr(description),
            isVisual: true,
            buttons: [
                {
                    text: window.Asc.plugin.tr("OK"),
                    primary: true,
                    isViewer: false,
                },
            ],
            isModal: false,
            EditorsSupport: ["word"],
            size: [350, 76],
            isViewer: true,
            isDisplayedInViewer: false,
            isInsideMode: false,
        };

        this.#closeOnCancel();
        this.#onShow(variation, window.Asc.plugin.tr(text), type);
        this.#window.show(variation);

        return new Promise((resolve, reject) => {
            this.#answerAsClosed = () => resolve(false);
            window.Asc.plugin.button = (buttonId, windowId) => {
                if (buttonId === 0) {
                    resolve(true);
                } else {
                    resolve(false);
                }

                this.#hide();
            };
        });
    }  

    /**
     * @param {VariationConfig} variation
     * @param {any} content
     * @param {"default" | "warning" | "success"} type
     * @param {{min: [number, number], max: [number, number]}} [sizeLimits]
     */
    #onShow(variation, content, type, sizeLimits) {
        if (!this.#window) return;
        this.#defaultButtonFn = window.Asc.plugin.button;
        this.#defaultThemeChangedFn = Asc.plugin.onThemeChanged;
        this.#defaultTranslateFn = Asc.plugin.onTranslate;
        window.Asc.plugin.onThemeChanged = (theme) => {
            this.#window?.command("onThemeChanged", theme);
            this.#defaultThemeChangedFn(theme);
        };
        window.Asc.plugin.onTranslate = () => {
            this.#window?.command("onTranslate");
            this.#defaultTranslateFn();
        };

        this.#window.attachEvent("onWindowReady", () => {
            if (type === "warning") {
                this.#window?.command("onWarning", content);
            } else if (type === "success") {
                this.#window?.command("onSuccess", content);
            } else {
                this.#window?.command("onAttachedContent", content);
            }
            // The focus would stay on the button of the panel that led to the
            // message, and Enter would press it again.
            if (type !== "default") this.#focus();
        });

        this.#window.attachEvent(
            "onUpdateHeight",
            (/** @type {number} */ height) => {
                const args = [this.#window?.id, [variation.size[0] - 2, height]];
                if (sizeLimits) {
                    args.push(sizeLimits.min);
                    args.push(sizeLimits.max);
                }
                Asc.plugin.executeMethod("ResizeWindow", args, () => {});
            }
        );
    }

    /**
     * Moves the focus to the window. A browser does not let a frame of
     * another origin take the focus itself, so the editor gives it.
     * @param {() => void} [callback]
     */
    #focus(callback) {
        // @ts-ignore missing from the types
        window.Asc.plugin.executeMethod("ActivateWindow", [this.#window?.id, true], callback);
    }

    /**
     * Lets a key pressed in the window close it as its close button does. The
     * focus would be lost with the window, so it goes back to the document.
     */
    #closeOnCancel() {
        this.#window?.attachEvent("onCancel", () => {
            // @ts-ignore missing from the types
            window.Asc.plugin.executeMethod("FocusEditor", []);
            window.Asc.plugin.button(-1, this.#window?.id || "");
        });
    }

    #hide() {
        if (this.#window) {
            this.#window.close();
            this.#window = null;
        }
        // Another window may take the place of one not answered yet.
        this.#answerAsClosed();
        window.Asc.plugin.button = this.#defaultButtonFn;
        window.Asc.plugin.onThemeChanged = this.#defaultThemeChangedFn;
    }
}

export { AdditionalWindow };
