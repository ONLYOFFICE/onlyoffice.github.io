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

/**
 * @typedef {import('@shared/router').Router} Router
 */

import { InputField, Button, Message } from "@shared/components";
import { translate } from "../services";
import { AuthCodeFlow, ClientCredentialsFlow } from "../sdk";

/**
 * In Desktop Editors the sign-in runs in the system browser: Mendeley's bot
 * check does not let the editors' own windows through. It returns to the
 * published oauth.html, the web version's address too, which hands the code
 * to Desktop Editors with an oo-office: link. They open it in a tab,
 * and the page goes on to the plugin's own oauth.html, whose address the
 * sign-in state carries (_getLoginState). Loaded from DESKTOP_PAGE_SCHEME
 * (config.json "onlyofficeScheme"), that page has the plugin's origin and
 * sends it the code over AUTH_CHANNEL_NAME.
 */
const DESKTOP_REDIRECT_URL =
    "https://onlyoffice.github.io/sdkjs-plugins/content/mendeley/oauth.html";
const DESKTOP_PAGE_SCHEME = "onlyoffice://plugin/";
const AUTH_CHANNEL_NAME = "mendeley-auth";
/** Set while the sign-in is to the public catalog only (ClientCredentialsFlow). */
const CATALOG_ONLY_KEY = "mendCatalogOnly";

class LoginPage {
    /**
     * @param {Router} router
     * @param {boolean} isDesktop
     */
    constructor(router, isDesktop) {
        this._router = router;
        this._isDesktop = isDesktop;
        this._redirectConfigField = new InputField("redirectConfig", {
            readonly: true,
            showClear: false
        });
        this._redirectUrlCopyBtn = new Button("redirectUrlCopy", {
            variant: "secondary",
        });
        this._appIdField = new InputField("appIdField", {
            autofocus: true,
            autocomplete: "on",
        });

        this._appSecretField = new InputField("appSecretField", {
            type: "password",
            autocomplete: "off",
        });

        this._loginBtn = new Button("loginBtn", {
            variant: "primary",
        });
        this._catalogLoginBtn = new Button("catalogLoginBtn", {
            variant: "secondary",
        });

        this._authCodeField = new InputField("authCodeField", {
            autocomplete: "off",
        });
        this._authCodeBtn = new Button("authCodeBtn", {
            variant: "primary",
        });

        const appSecretWrapper = document.getElementById("appSecretWrapper");
        const authCodeWrapper = document.getElementById("authCodeWrapper");
        if (!appSecretWrapper || !authCodeWrapper) {
            throw new Error("appSecretWrapper or authCodeWrapper not found");
        }
        this._appSecretWrapper = appSecretWrapper;
        this._authCodeWrapper = authCodeWrapper;

        this._loginMessage = new Message("loginMessage", {
            type: "error",
        });

        this._logoutLink = document.getElementById("logoutLink");
        if (!this._logoutLink) {
            throw new Error("logoutLink not found");
        }

        this._loginStateHash = "";
        this._waitsForCode = false;
        this._ownOAuthPage = "";
        /** @type {BroadcastChannel | null} */
        this._authChannel = null;
        this._mendAppId = "";
        this._mendAppSecret = "";

        this._onAuthorized = function () {};
        this._onOpen = function () {};
    }

    init() {
        const self = this;
        // Relative to the page, so it works whether the address ends in
        // index.html or, as some hosts redirect it, in the folder.
        const ownOAuthPage = new URL("oauth.html", document.location.href).href;
        // Prefixed where the editor did not load the plugin from the scheme.
        this._ownOAuthPage = ownOAuthPage.startsWith(DESKTOP_PAGE_SCHEME)
            ? ownOAuthPage
            : DESKTOP_PAGE_SCHEME + ownOAuthPage;
        this._redirectConfigField.setValue(
            this._isDesktop ? DESKTOP_REDIRECT_URL : ownOAuthPage,
        );

        this._addEventListeners();

        this._mendAppId = localStorage.getItem("mendAppId") || "";
        // Desktop Editors need the secret. On the web it is up to the user:
        // without it the sign-in returns a token for an hour, as it always
        // did; with it, a code the plugin exchanges for tokens it renews.
        this._appSecretWrapper.classList.remove("hidden");
        if (!this._isDesktop) {
            const label = this._appSecretWrapper.querySelector("span");
            if (label) label.textContent = "Secret (optional)";
        }
        this._mendAppSecret = localStorage.getItem("mendAppSecret") || "";
        this._appSecretField.setValue(this._mendAppSecret);

        const triggers = {
            /**
             * @param {function(): void} callbackFn
             */
            onOpen: function (callbackFn) {
                self._onOpen = callbackFn;
                return triggers;
            },
            /**
             * @param {function(): void} callbackFn
             */
            onAuthorized: function (callbackFn) {
                self._onAuthorized = callbackFn;
                return triggers;
            },
        };

        if (this._mendAppId) {
            this._appIdField.setValue(this._mendAppId);
            const token = this._getToken();
            if (token) {
                self._hide();
                Promise.resolve().then(() => {
                    self._onAuthorized();
                });
                return triggers;
            }
            if (this._canRenewToken()) {
                this._renewToken()
                    .then(function () {
                        self._hide();
                        self._onAuthorized();
                    })
                    .catch(function (error) {
                        console.error(error);
                        self._show();
                        self._onOpen();
                    });
                return triggers;
            }
        }

        self._show();
        Promise.resolve().then(() => {
            self._onOpen();
        });

        return triggers;
    }

    /**
     * Whether the sign-in is to the public catalog only, with no library.
     * @returns {boolean}
     */
    isCatalogOnly() {
        return localStorage.getItem(CATALOG_ONLY_KEY) === "true";
    }

    /**
     * What the web sign-in window hands back: an error without the state,
     * or else what this sign-in waits for, a token (signed in without the
     * secret) or a code to exchange (with it).
     * @param {string} answer
     * @param {string} [state]
     */
    onAuthCallback(answer, state) {
        if (!state) {
            this._loginMessage.show(translate(answer));
            return false;
        }
        const stamp = this._waitsForCode ? state.split("_")[0] : state;
        if (stamp != this._loginStateHash) {
            this._loginMessage.show(
                translate("State validation failed. Possible CSRF attack."),
            );
            return false;
        }
        if (this._waitsForCode) {
            this._signInWithCode(answer, state);
            return true;
        }
        this._saveToken(answer);
        localStorage.removeItem(CATALOG_ONLY_KEY);
        this._onAuthorized();
        this._hideLoader();
        this._hide();
        return true;
    }

    getAuthFlow() {
        const self = this;
        return {
            authenticate: () => {
                this._show();
                this._authenticate();
            },
            getToken: function () {
                return self._getToken();
            },
            refreshToken: function () {
                if (self._canRenewToken()) {
                    return self._renewToken();
                }
                return false;
            },
        };
    }

    _addEventListeners() {
        const self = this;
        this._appIdField.subscribe(function (event) {
            if (event.type !== "inputfield:submit") {
                // self._tryToApplyKey();
            }
            if (event.type === "inputfield:input") {
                if (self._appIdField.getValue()) {
                    self._loginBtn.enable();
                    self._catalogLoginBtn.enable();
                } else {
                    self._loginBtn.disable();
                    self._catalogLoginBtn.disable();
                }
            }
        });
        this._redirectUrlCopyBtn.subscribe(function (event) {
            if (event.type !== "button:click") {
                return;
            }
            // Opened after copying: the new tab takes the focus the
            // fallback copy needs.
            self._copyRedirectUrl().then(function () {
                window.open("https://dev.mendeley.com/myapps.html", "_blank");
            });
        });

        this._loginBtn.subscribe(function (event) {
            if (event.type !== "button:click") {
                return;
            }
            self._authenticate();
        });
        this._catalogLoginBtn.subscribe(function (event) {
            if (event.type !== "button:click") {
                return;
            }
            self._signInToCatalog();
        });
        this._authCodeField.subscribe(function (event) {
            if (event.type === "inputfield:submit") {
                self._confirmAuthCode();
            }
        });
        this._authCodeBtn.subscribe(function (event) {
            if (event.type !== "button:click") {
                return;
            }
            self._confirmAuthCode();
        });
        if (typeof BroadcastChannel !== "undefined") {
            this._authChannel = new BroadcastChannel(AUTH_CHANNEL_NAME);
            this._authChannel.onmessage = function (event) {
                self._onAuthCodeMessage(event.data);
            };
        }
        this._logoutLink.onclick = function (e) {
            document.cookie = "mendToken=; max-age=0";
            localStorage.removeItem("mendToken");
            localStorage.removeItem("mendRefreshToken");
            localStorage.removeItem(CATALOG_ONLY_KEY);
            self._show();
            return true;
        };
    }

    /**
     * Copies with the Clipboard API, and where the editor's frame does not
     * allow it, selects the field's text and copies it the old way, which
     * needs no permission.
     * @returns {Promise<void>}
     */
    _copyRedirectUrl() {
        const self = this;
        const text = this._redirectConfigField.getValue();
        return new Promise(function (resolve, reject) {
            if (!navigator.clipboard || !navigator.clipboard.writeText) {
                reject(new Error("The Clipboard API is not available."));
                return;
            }
            navigator.clipboard.writeText(text).then(resolve, reject);
        }).catch(function (error) {
            console.warn(
                "Mendeley: could not copy the redirect URL with the Clipboard API, " +
                    "probably because the editor frame lacks the clipboard-write " +
                    "permission. Copying it by selecting the field instead.",
                error,
            );
            self._copyBySelection();
        });
    }

    _copyBySelection() {
        const input = /** @type {HTMLInputElement | null} */ (
            document.getElementById("redirectConfig")
        );
        if (!input) return;
        input.select();
        let copied = false;
        try {
            copied = document.execCommand("copy");
        } catch (error) {
            console.error(error);
        }
        if (!copied) {
            console.error(
                "Mendeley: could not copy the redirect URL. It is selected " +
                    "in the field, copy it by hand.",
            );
        }
    }

    _authenticate() {
        var appid = this._appIdField.getValue();
        if (!appid) {
            this._loginMessage.show(translate("Application ID is empty"));
            return;
        }
        this._mendAppId = appid;
        localStorage.setItem("mendAppId", appid);


        if (!this._mendAppId) {
            this._loginMessage.show(
                translate("Please enter your Mendeley App ID"),
            );
            return;
        }

        if (this._isDesktop || this._appSecretField.getValue()) {
            this._authenticateWithCode();
            return;
        }
        // signing in without the secret again: what it left would renew a
        // sign-in the user no longer wants
        this._mendAppSecret = "";
        localStorage.removeItem("mendAppSecret");
        localStorage.removeItem("mendRefreshToken");

        this._loginStateHash = this._createLoginStamp();
        this._waitsForCode = false;

        const link =
            "https://api.mendeley.com/oauth/authorize?client_id=" +
            this._mendAppId +
            "&redirect_uri=" +
            encodeURI(this._redirectConfigField.getValue()) +
            "&response_type=token&scope=all&state=" +
            this._loginStateHash;

        this._openSignInWindow(link);
    }

    /**
     * Signs in to the public catalog only: no sign-in window, the
     * application asks for a token with its ID and secret.
     */
    _signInToCatalog() {
        const self = this;
        const appid = this._appIdField.getValue();
        if (!appid) {
            this._loginMessage.show(translate("Application ID is empty"));
            return;
        }
        const secret = this._appSecretField.getValue();
        if (!secret) {
            this._loginMessage.show(translate("Secret is empty"));
            return;
        }
        this._mendAppId = appid;
        localStorage.setItem("mendAppId", appid);
        this._mendAppSecret = secret;
        localStorage.setItem("mendAppSecret", secret);

        this._showLoader();
        this._requestCatalogToken()
            .then(function () {
                self._onAuthorized();
                self._hide();
            })
            .catch(function (error) {
                console.error(error);
                self._loginMessage.show(
                    translate(
                        "Failed to open the public catalog. Check the Application ID and the secret, then try again.",
                    ),
                );
            })
            .finally(function () {
                self._hideLoader();
            });
    }

    /** @returns {Promise<void>} */
    _requestCatalogToken() {
        return new ClientCredentialsFlow(this._mendAppId, this._mendAppSecret)
            .requestToken()
            .then((tokens) => {
                this._saveToken(tokens.accessToken, tokens.expiresIn);
                // a library sign-in left would otherwise renew over the catalog
                localStorage.removeItem("mendRefreshToken");
                localStorage.setItem(CATALOG_ONLY_KEY, "true");
            });
    }

    _authenticateWithCode() {
        const secret = this._appSecretField.getValue();
        if (!secret) {
            this._loginMessage.show(translate("Secret is empty"));
            return;
        }
        this._mendAppSecret = secret;
        localStorage.setItem("mendAppSecret", secret);

        this._loginStateHash = this._createLoginStamp();
        this._waitsForCode = true;
        // On the web the sign-in window hands the code to its opener
        // (window.OAuthCallback, onAuthCallback): Chrome keeps a frame's
        // channel apart from the same origin's top-level pages.
        if (!this._isDesktop) {
            this._openSignInWindow(
                this._getAuthCodeFlow().getAuthorizeUrl(this._loginStateHash),
            );
            return;
        }
        // Without a size Desktop Editors open it in the system browser.
        // Where the code cannot come back, the page shows it to paste by hand.
        window.open(
            this._getAuthCodeFlow().getAuthorizeUrl(this._getLoginState()),
            "_blank",
        );

        this._authCodeField.clear();
        this._authCodeWrapper.classList.remove("hidden");
        this._authCodeField.focus();
    }

    /**
     * Opens the web sign-in in a window of its own, the login controls off
     * until it closes.
     * @param {string} url
     */
    _openSignInWindow(url) {
        this._showLoader();
        const wnd = window.open(url, undefined, "width=500,height=700");
        if (!wnd) {
            this._hideLoader();
            return;
        }
        const timer = setInterval(() => {
            if (wnd.closed) {
                clearInterval(timer);
                this._hideLoader();
            }
        }, 500);
    }

    /**
     * A stamp for a new sign-in that a page cannot guess: the state the
     * sign-in returns must carry it.
     * @returns {string}
     */
    _createLoginStamp() {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        let stamp = "";
        for (let i = 0; i < bytes.length; i++) {
            stamp += ("0" + bytes[i].toString(16)).slice(-2);
        }
        return stamp;
    }

    /**
     * The sign-in's state: its stamp, then, after "_", the address of the
     * plugin's own oauth.html, where the published page sends the code.
     * @returns {string}
     */
    _getLoginState() {
        return this._loginStateHash + "_" + this._ownOAuthPage;
    }

    /**
     * The code the plugin's oauth.html sends over a channel only pages of
     * the plugin's origin reach.
     * @param {any} data
     */
    _onAuthCodeMessage(data) {
        if (!data || data.type !== "mendeley-auth-code") return;
        this._signInWithCode(data.code, data.state);
    }

    /**
     * Signs in with the code the sign-in returned, from oauth.html: over
     * the channel, or on the web through onAuthCallback. Accepted only for
     * the sign-in this page started. Only the stamp is compared: the
     * address after it may come back spelled differently.
     * @param {any} code
     * @param {any} state
     */
    _signInWithCode(code, state) {
        if (typeof code !== "string" || typeof state !== "string") return;
        if (!this._loginStateHash || state.split("_")[0] !== this._loginStateHash) return;

        this._loginStateHash = "";
        this._authCodeField.setValue(code);
        this._confirmAuthCode();
    }

    _confirmAuthCode() {
        const self = this;
        const code = this._authCodeField.getValue().trim();
        if (!code) {
            this._loginMessage.show(translate("Authorization code is empty"));
            return;
        }

        this._showLoader();
        this._authCodeBtn.disable();
        this._getAuthCodeFlow()
            .exchangeCode(code)
            .then(function (tokens) {
                self._saveTokens(tokens);
                self._authCodeField.clear();
                self._authCodeWrapper.classList.add("hidden");
                self._onAuthorized();
                self._hide();
            })
            .catch(function (error) {
                console.error(error);
                self._loginMessage.show(
                    translate(
                        "Failed to sign in. Check the Application ID, the secret and the authorization code, then try again.",
                    ),
                );
            })
            .finally(function () {
                self._hideLoader();
                self._authCodeBtn.enable();
            });
    }

    /** @returns {AuthCodeFlow} */
    _getAuthCodeFlow() {
        return new AuthCodeFlow(
            this._mendAppId,
            this._mendAppSecret,
            this._redirectConfigField.getValue(),
        );
    }

    /**
     * A catalog token is asked for again; a library one is refreshed.
     * @returns {boolean}
     */
    _canRenewToken() {
        if (this.isCatalogOnly()) {
            return !!this._mendAppSecret;
        }
        return this._hasRefreshToken();
    }

    /** @returns {Promise<void>} */
    _renewToken() {
        if (this.isCatalogOnly()) {
            return this._requestCatalogToken();
        }
        return this._refreshToken();
    }

    /** @returns {boolean} */
    _hasRefreshToken() {
        return (
            !!this._mendAppSecret &&
            !!localStorage.getItem("mendRefreshToken")
        );
    }

    /** @returns {Promise<void>} */
    _refreshToken() {
        const self = this;
        const refreshToken = localStorage.getItem("mendRefreshToken") || "";
        return this._getAuthCodeFlow()
            .refresh(refreshToken)
            .then(function (tokens) {
                self._saveTokens(tokens);
            });
    }

    _hideAllMessages() {}

    _hide() {
        this._router.openMain();
        this._logoutLink.classList.remove("hidden");
    }

    _show() {
        this._router.openLogin();
        this._logoutLink.classList.add("hidden");
    }

    _showLoader() {
        this._loginBtn.disable();
        this._catalogLoginBtn.disable();
        this._appIdField.disable();
        //Loader.show();
    }
    _hideLoader() {
        this._loginBtn.enable();
        this._catalogLoginBtn.enable();
        this._appIdField.enable();
        //Loader.hide();
    }

    /** @returns {string | null} */
    _getToken() {
        const token =localStorage.getItem("mendToken");
        const timestamp = localStorage.getItem("mendTokenExpiresAt");
        if (!token || !timestamp || Date.now() > Number(timestamp)) {
            return null;
        }
        return token;
    }
    /**
     * @param {string} token
     * @param {number} [expiresIn] - milliseconds
     */
    _saveToken(token, expiresIn) {
        localStorage.setItem("mendToken", token);
        localStorage.setItem("mendTokenExpiresAt", String(Date.now() + (expiresIn || 60000 * 60))); // 1 hour by default
    }
    /** @param {import("../sdk/auth-code-flow").AuthCodeTokens} tokens */
    _saveTokens(tokens) {
        this._saveToken(tokens.accessToken, tokens.expiresIn);
        localStorage.setItem("mendRefreshToken", tokens.refreshToken);
        localStorage.removeItem(CATALOG_ONLY_KEY);
    }
}

export { LoginPage };
