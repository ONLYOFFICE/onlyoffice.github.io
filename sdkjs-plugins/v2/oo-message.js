/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * ONLYOFFICE plugin UI, v2: closing of messages, and messages made from JS.
 *
 * In the page:
 *   <div class="oo-message oo-message--error" role="alert">
 *       <div class="oo-message__body">
 *           <div class="oo-message__title">Could not connect</div>
 *           <div class="oo-message__text">Check the API key.</div>
 *       </div>
 *       <button type="button" class="oo-message__close" aria-label="Close"></button>
 *   </div>
 *
 * With this module the close button is shown, and a click on it hides the
 * message and sends it a "close" event, which does not bubble. Call
 * event.preventDefault() in a listener to keep the message.
 *
 * From JS:
 *   import { createMessage, closeMessage } from "./oo-message.js";
 *   const message = createMessage({
 *       kind: "warning",          // info, success, warning or error
 *       title: "Offline",
 *       text: "Changes are kept on this computer.",
 *       closeLabel: "Close"       // without it there is no close button
 *   });
 *   container.prepend(message);
 *   closeMessage(message);        // hides it, as the button does
 */
import "./oo-theme.js";

const KINDS = new Set(["info", "success", "warning", "error"]);

/**
 * Hides a message. Returns false if a "close" listener kept it.
 * @param {HTMLElement} message
 * @returns {boolean}
 */
export function closeMessage(message) {
    if (!message.dispatchEvent(new Event("close", { cancelable: true })))
        return false;
    message.hidden = true;
    return true;
}

/**
 * @param {{kind?: string, title?: string, text?: string, closeLabel?: string}} [options]
 * @returns {HTMLElement} the message, not yet in the page
 */
export function createMessage(options = {}) {
    const kind = KINDS.has(options.kind) ? options.kind : "info";

    const message = document.createElement("div");
    message.className = "oo-message oo-message--" + kind;
    message.setAttribute("role", kind === "error" ? "alert" : "status");

    const body = document.createElement("div");
    body.className = "oo-message__body";
    if (options.title) {
        const title = document.createElement("div");
        title.className = "oo-message__title";
        title.textContent = options.title;
        body.appendChild(title);
    }
    if (options.text) {
        const text = document.createElement("div");
        text.className = "oo-message__text";
        text.textContent = options.text;
        body.appendChild(text);
    }
    message.appendChild(body);

    if (options.closeLabel) {
        const close = document.createElement("button");
        close.type = "button";
        close.className = "oo-message__close";
        close.setAttribute("aria-label", options.closeLabel);
        close.title = options.closeLabel;
        message.appendChild(close);
    }
    return message;
}

// One listener for the module, even if it is loaded twice from two addresses.
if (!document.documentElement.hasAttribute("data-oo-message-ready")) {
    document.documentElement.setAttribute("data-oo-message-ready", "");
    document.addEventListener("click", (event) => {
        const button = event.target instanceof Element ? event.target.closest(".oo-message__close") : null;
        const message = button && button.closest(".oo-message");
        if (!message)
            return;
        // The focus was on the button, which is going away with the message.
        const hadFocus = message.contains(document.activeElement);
        if (closeMessage(message) && hadFocus && document.activeElement)
            document.activeElement.blur();
    });
}
