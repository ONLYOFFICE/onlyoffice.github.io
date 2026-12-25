/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * This program is a free software product. You can redistribute it and/or
 * modify it under the terms of the GNU Affero General Public License (AGPL)
 * version 3 as published by the Free Software Foundation. In accordance with
 * Section 7(a) of the GNU AGPL its Section 15 shall be amended to the effect
 * that Ascensio System SIA expressly excludes the warranty of non-infringement
 * of any third-party rights.
 *
 * This program is distributed WITHOUT ANY WARRANTY; without even the implied
 * warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR  PURPOSE. For
 * details, see the GNU AGPL at: http://www.gnu.org/licenses/agpl-3.0.html
 *
 * You can contact Ascensio System SIA at 20A-6 Ernesta Birznieka-Upish
 * street, Riga, Latvia, EU, LV-1050.
 *
 * The  interactive user interfaces in modified source and object code versions
 * of the Program must display Appropriate Legal Notices, as required under
 * Section 5 of the GNU AGPL version 3.
 *
 * Pursuant to Section 7(b) of the License you must retain the original Product
 * logo when distributing the program. Pursuant to Section 7(e) we decline to
 * grant you any rights under trademark law for use of our trademarks.
 *
 * All the Product's GUI elements, including illustrations and icon sets, as
 * well as technical writing content are licensed under the terms of the
 * Creative Commons Attribution-ShareAlike 4.0 International. See the License
 * terms at http://creativecommons.org/licenses/by-sa/4.0/legalcode
 *
 */

// @ts-check

/// <reference path="./types.js" />

class Button {
    /** @type {HTMLButtonElement} */
    #button;
    #container = document.createElement("div");
    /** @type {ButtonOptionsType} */
    #options;
    /** @type {HTMLSpanElement | null} */
    #buttonText = null;
    /** @type {HTMLSpanElement | null} */
    #spinner = null;
    /** @type {HTMLSpanElement | null} */
    #badgeElement = null;
    #originalText;
    /** @type {Array<(event: ButtonEventType) => void>} */
    #subscribers = [];
    /** @type {ButtonBoundHandlesType} */
    #boundHandles = {
        click: (e) => this.#handleClick(e),
        mouseenter: () => this.#handleMouseEnter(),
        mouseleave: () => this.#handleMouseLeave(),
        focus: () => this.#handleFocus(),
        blur: () => this.#handleBlur(),
        keydown: (e) => this.#handleKeydown(e),
    };

    isLoading = false;

    /**
     * @param {string | HTMLButtonElement} button
     * @param {ButtonOptionsType} [options]
     */
    constructor(button, options) {
        if (typeof button === "string") {
            const temp = document.getElementById(button);
            if (temp instanceof HTMLButtonElement) {
                button = temp;
            }
        }
        if (button instanceof HTMLButtonElement) {
            this.#button = button;
        } else {
            throw new Error("Invalid button");
        }

        this.#options = options || {};

        this.#options.text = this.#options.text || button.textContent.trim();
        this.#options.type = this.#options.type || "button";
        this.#options.variant = this.#options.variant || "primary";
        this.#options.size = this.#options.size || "medium";
        this.#options.iconPosition = this.#options.iconPosition || "left";

        this.#originalText = this.#options.text;

        this.#createDOM();
        this.#bindEvents();
        this.updateState();
    }

    #createDOM() {
        const parent = this.#button.parentNode;

        const fragment = document.createDocumentFragment();
        fragment.appendChild(this.#container);
        this.#container.className += " custom-button-container";

        this.#button.className += " custom-button";
        this.#button.className += " custom-button-" + this.#options.variant;
        this.#button.className += " custom-button-" + this.#options.size;

        if (this.#options.disabled) {
            this.#button.className += " custom-button-disabled";
        }
        if (this.#options.loading) {
            this.#container.className += " custom-button-loading";
        }
        if (this.#options.type) {
            this.#button.type = this.#options.type;
        }

        if (this.#options.tooltip) {
            this.#button.title = this.#options.tooltip;
        }

        if (this.#options.disabled) {
            this.#button.disabled = true;
        }

        if (this.#options.text) {
            this.#button.textContent = "";
            this.#buttonText = document.createElement("span");
            this.#buttonText.className = "custom-button-text";
            this.#buttonText.textContent = this.#options.text || "";
            // The page writes the translation over all that is in an element
            // with this class.
            if (this.#button.classList.contains("i18n")) {
                this.#button.classList.remove("i18n");
                this.#buttonText.className += " i18n";
            }

            if (this.#options.icon) {
                const iconSpan = document.createElement("span");
                iconSpan.className = "custom-button-icon";

                if (this.#options.iconPosition === "left") {
                    iconSpan.className += " custom-button-icon-left";
                    this.#button.appendChild(iconSpan);
                    this.#button.appendChild(this.#buttonText);
                } else {
                    iconSpan.className += " custom-button-icon-right";
                    this.#button.appendChild(this.#buttonText);
                    this.#button.appendChild(iconSpan);
                }
                iconSpan.innerHTML = this.#options.icon;
            } else {
                this.#button.appendChild(this.#buttonText);
            }
        }

        if (this.#options.loading) {
            this.#spinner = document.createElement("span");
            this.#spinner.className = "custom-button-spinner";
            this.#button.appendChild(this.#spinner);
        }

        if (this.#options.badge) {
            this.#badgeElement = document.createElement("span");
            this.#badgeElement.className = "custom-button-badge";
            this.#badgeElement.textContent = this.#options.badge;
            this.#button.appendChild(this.#badgeElement);
        }

        if (parent) {
            parent.insertBefore(fragment, this.#button);
        }
        this.#container.appendChild(this.#button);
    }

    #bindEvents() {
        this.#button.addEventListener("click", this.#boundHandles.click);

        this.#button.addEventListener(
            "mouseenter",
            this.#boundHandles.mouseenter
        );

        this.#button.addEventListener(
            "mouseleave",
            this.#boundHandles.mouseleave
        );

        this.#button.addEventListener("focus", this.#boundHandles.focus);

        this.#button.addEventListener("blur", this.#boundHandles.blur);

        this.#button.addEventListener("keydown", this.#boundHandles.keydown);
    }

    /**
     * @param {Event} e
     */
    #handleClick(e) {
        if (this.#options.disabled || this.isLoading) {
            e.preventDefault();
            e.stopPropagation();
            return;
        }
        this.triggerClickEvent(e);
    }

    #handleMouseEnter() {
        const classes = this.#button.className.split(" ");
        if (classes.indexOf("custom-button-hover") === -1) {
            this.#button.className += " custom-button-hover";
        }
        this.triggerEvent("mouseenter");
    }

    #handleMouseLeave() {
        this.#button.className = this.#button.className
            .split(" ")
            .filter((cls) => cls !== "custom-button-hover")
            .join(" ");
        this.triggerEvent("mouseleave");
    }

    #handleFocus() {
        const classes = this.#button.className.split(" ");
        if (classes.indexOf("custom-button-focused") === -1) {
            this.#button.className += " custom-button-focused";
        }
        this.triggerEvent("focus");
    }

    #handleBlur() {
        this.#button.className = this.#button.className
            .split(" ")
            .filter((cls) => cls !== "custom-button-focused")
            .join(" ");
        this.triggerEvent("blur");
    }

    /**
     * @param {KeyboardEvent} e
     */
    #handleKeydown(e) {
        const key = e.key || e.keyCode;

        if (key === " " || key === "Enter" || key === 32 || key === 13) {
            if (this.#button.tagName !== "BUTTON") {
                e.preventDefault();
                this.#button.click();
            }
        } else if (key === "Escape" || key === 27) {
            this.#button.blur();
        }

        this.triggerEvent("keydown", { key: key });
    }

    /** @param {(event: ButtonEventType) => void} callback */
    subscribe(callback) {
        this.#subscribers.push(callback);

        return {
            unsubscribe: () => {
                this.#subscribers = this.#subscribers.filter((cb) => cb !== callback);
            },
        };
    }

    /** @param {ButtonOptionsType['text']} text */
    setText(text) {
        if (typeof text === "undefined") return;
        this.#options.text = text;
        if (!this.#buttonText) {
            this.#buttonText = document.createElement("span");
            this.#buttonText.className = "custom-button-text";
            this.#buttonText.textContent = "";
            this.#button.appendChild(this.#buttonText);
        }
        this.#buttonText.textContent = text;
    }

    /**
     * @param {string} icon
     * @param {ButtonOptionsType['iconPosition']} position
     */
    setIcon(icon, position) {
        this.#options.icon = icon;
        this.#options.iconPosition = position || "left";
    }

    /** @param {ButtonOptionsType['badge']} badge */
    setBadge(badge) {
        if (typeof badge === "undefined") return;
        this.#options.badge = badge;
        if (this.#badgeElement) {
            this.#badgeElement.textContent = badge;
            this.#badgeElement.style.display = badge ? "flex" : "none";
        } else if (badge) {
            //  rebuild()
        }
    }

    /** @param {ButtonOptionsType['variant']} variant */
    setVariant(variant) {
        if (typeof variant === "undefined") return;

        const oldClass = "custom-button-" + this.#options.variant;
        const newClass = "custom-button-" + variant;

        this.#button.className =
            this.#button.className
                .split(" ")
                .filter((cls) => cls !== oldClass)
                .join(" ") +
            " " +
            newClass;

        this.#options.variant = variant;
    }

    /** @param {ButtonOptionsType['size']} size */
    setSize(size) {
        if (typeof size === "undefined") return;

        const oldClass = "custom-button-" + this.#options.size;
        const newClass = "custom-button-" + size;

        this.#button.className =
            this.#button.className
                .split(" ")
                .filter((cls) => cls !== oldClass)
                .join(" ") +
            " " +
            newClass;

        this.#options.size = size;
    }

    enable() {
        this.#options.disabled = false;
        this.#button.disabled = false;

        this.#button.className = this.#button.className
            .split(" ")
            .filter((cls) => cls !== "custom-button-disabled")
            .join(" ");
    }

    disable() {
        this.#options.disabled = true;
        this.#button.disabled = true;

        const classes = this.#button.className.split(" ");
        if (classes.indexOf("custom-button-disabled") === -1) {
            this.#button.className += " custom-button-disabled";
        }
    }

    /**
     * Shows the button as one that is on, until told otherwise.
     * @param {boolean} isPressed
     */
    setPressed(isPressed) {
        this.#button.classList.toggle("custom-button-pressed", isPressed);
        this.#button.setAttribute("aria-pressed", String(isPressed));
    }

    startLoading() {
        this.isLoading = true;
        if (typeof this.#options.text !== "undefined")
            this.#originalText = this.#options.text;

        const containerClasses = this.#container.className.split(" ");
        if (containerClasses.indexOf("custom-button-loading") === -1) {
            this.#container.className += " custom-button-loading";
        }

        if (this.#spinner) {
            this.#spinner.style.display = "inline-block";
        }

        if (this.#buttonText) {
            this.#buttonText.textContent = "Loading...";
        }

        this.#button.disabled = true;
    }

    stopLoading() {
        this.isLoading = false;

        this.#container.className = this.#container.className
            .split(" ")
            .filter((cls) => cls !== "custom-button-loading")
            .join(" ");

        if (this.#spinner) {
            this.#spinner.style.display = "none";
        }

        if (this.#buttonText) {
            this.#buttonText.textContent = this.#originalText;
        }

        this.#button.disabled = !!this.#options.disabled;
    }

    /** @param {ButtonOptionsType['tooltip']} tooltip */
    setTooltip(tooltip) {
        if (typeof tooltip === "undefined") return;
        this.#options.tooltip = tooltip;
        this.#button.title = tooltip || "";
    }

    /** @param {Event} e */
    triggerClickEvent(e) {
        const detail = {
            originalEvent: e,
            button: this,
        };

        this.#subscribers.forEach((cb) => {
            cb({
                type: "button:click",
                detail: detail,
            });
        });
    }

    /**
     * @param {"click"|"keydown" | "mouseenter" | "mouseleave" | "focus" | "blur"} eventName
     * @param {any} [detail]
     */
    triggerEvent(eventName, detail) {
        detail = detail || {};
        detail.button = this;

        this.#subscribers.forEach((cb) => {
            cb({
                type: "button:" + eventName,
                detail: detail,
            });
        });
    }

    updateState() {
        if (this.#options.disabled) {
            this.disable();
        } else {
            this.enable();
        }

        if (this.#options.loading) {
            this.startLoading();
        }
    }

    destroy() {
        this.#subscribers = [];

        if (this.#boundHandles) {
            try {
                this.#button.removeEventListener(
                    "click",
                    this.#boundHandles.click
                );
                this.#button.removeEventListener(
                    "mouseenter",
                    this.#boundHandles.mouseenter
                );
                this.#button.removeEventListener(
                    "mouseleave",
                    this.#boundHandles.mouseleave
                );
                this.#button.removeEventListener(
                    "focus",
                    this.#boundHandles.focus
                );
                this.#button.removeEventListener(
                    "blur",
                    this.#boundHandles.blur
                );
                this.#button.removeEventListener(
                    "keydown",
                    this.#boundHandles.keydown
                );
            } catch (error) {
                console.error(error);
            }
        }

        this.#container.textContent = "";

        const containerClasses = this.#container.className
            .split(" ")
            .filter((cls) => cls !== "custom-button-container")
            .join(" ");
        this.#container.className = containerClasses;
    }
}

export { Button };
