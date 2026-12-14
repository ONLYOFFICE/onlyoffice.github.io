/*
 * (c) Copyright Ascensio System SIA 2010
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
(function (window, undefined) {
    var wordpress = null;
    var post = null;
    var urlProxy = 'https://plugins-services.onlyoffice.com/proxy';
    // Desktop Editors load the plugin from onlyoffice://plugin/ (config.json
    // "onlyofficeScheme"). WordPress can't return to that address, so the
    // sign-in there returns to the published oauth.html, which posts the code
    // to the plugin window (Desktop Editors 10.1 and later give it the opener).
    var PUBLISHED_REDIRECT_URL = 'https://onlyoffice.github.io/sdkjs-plugins/content/wordpress/oauth.html';
    var isDesktopScheme = window.location.protocol === 'onlyoffice:';

    OAuthError = function(error, ttt) {
        console.log(arguments);
    };
    var docElements  = {};
    var clientID  = '';
    var clientSecret = '';

    // The sign-in window and the state it was opened with: oauth.html must
    // answer from that window with that state.
    var pendingAuth = null;

    var authFlow = {
        authenticate: function () {
            //showLoader(true);

            var state = crypto.randomUUID();

            var link = "https://public-api.wordpress.com/oauth2/authorize?client_id=" + clientID + "&redirect_uri=" + encodeURIComponent(redirectUrl) + "&response_type=code&state=" + state;
            if (window.Asc.plugin.mendeley && window.Asc.plugin.mendeley.auth) {
                link = window.Asc.plugin.mendeley.auth();
            }

            var wnd = window.open(link, null, "width=500,height=700");
            pendingAuth = wnd ? { window: wnd, state: state } : null;
            var timer = setInterval(function () {
                if (!wnd || wnd.closed) {
                    clearInterval(timer);
                    //showLoader(false);
                }
            }, 500);
        },
        getToken: function () {
            var matches = document.cookie.match(new RegExp("(?:^|; )mendToken=([^;]*)"));
            return matches ? decodeURIComponent(matches[1]) : null;
        },
        refreshToken: function () {
            return false;
        }
    };
    OAuthCallback = async function (sCode) {
        var data = 'code=' + sCode + '&client_id=' + clientID + '&client_secret=' + clientSecret + '&redirect_uri=' + redirectUrl + '&grant_type=authorization_code';
        var oBlogInfo = null;
        jQuery.ajax( {
            method: 'POST',
            contentType: "text/plain",
            data: JSON.stringify({
                "data": data,
                "method": "POST",
                "target": 'https://public-api.wordpress.com/oauth2/token'
            }),
            url: urlProxy,
            success: function( response ) {
                document.cookie = "mendToken=" + response.access_token + "; max-age=43200";
                wordpress = new WordpressHelper(response.access_token);
                localStorage.setItem('wordpress-access-token', response.access_token);
                (async function Temporary() {
                    oBlogInfo = await wordpress.GetWordpressInfo();
                    $(docElements.loginState).hide();
                    updateForm(oBlogInfo);
                }());
            },
            error: function(err) {
                console.log(err);
            }
        });

    };
    // oauth.html posts { type: 'wordpress_auth', code | error, state }.
    window.addEventListener('message', function (event) {
        var data = event.data;
        if (!data || data.type !== 'wordpress_auth') return;
        if (!pendingAuth || event.source !== pendingAuth.window) return;
        if (event.origin !== new URL(redirectUrl).origin) return;
        if (data.state !== pendingAuth.state) return;
        pendingAuth = null;
        if (data.code) {
            OAuthCallback(data.code);
        } else {
            OAuthError(data.error);
        }
    });
    window.Asc.plugin.init = function (html) {
        docElements = {
            configState: document.getElementById("configState"),
            redirectConfigUrl: document.getElementById("redirectConfig"),
            redirectUrlCopy: document.getElementById("redirectUrlCopy"),
            reconfigBtn: document.getElementById("reconfigBtn"),
            appIdField: document.getElementById("appIdField"),
            appSecretField: document.getElementById("appSecretField"),
            saveConfigBtn: document.getElementById("saveConfigBtn"),

            loginState: document.getElementById("loginState"),
            loginBtn: document.getElementById("loginBtn"),
        };
        redirectUrl = isDesktopScheme
            ? PUBLISHED_REDIRECT_URL
            : document.location.protocol + "//" + document.location.host + document.location.pathname.replace("index.html", "oauth.html");
        docElements.redirectConfigUrl.value = redirectUrl;

        $(docElements.redirectConfigUrl).focus(function(){
            if(this.value !== this.defaultValue){
                this.select();
            }
        });
        $(docElements.appIdField).focus(function(){
            if(this.value !== this.defaultValue){
                this.select();
            }
        });
        $(docElements.appSecretField).focus(function(){
            if(this.value !== this.defaultValue){
                this.select();
            }
        });

        $('#publish').on('click', function() {
            if (post == null) {
                showButtons(false);
                post = {
                    title: $('#title')[0].value,
                    status: 1 //publish status code
                };
                window.Asc.plugin.executeMethod("GetFileHTML", []);
            }
        });
        $('#draft').on('click', function () {
            if (post == null) {
                showButtons(false);
                post = {
                    title: $('#title')[0].value,
                    status: 0 //draft status code
                };
                window.Asc.plugin.executeMethod("GetFileHTML", []);
            }
        });
        $('#saveConfigBtn').click(function() {
            if (docElements.appIdField.value.trim() !== '' && docElements.appSecretField.value.trim() !== '') {
                clientID     = docElements.appIdField.value.trim();
                clientSecret = docElements.appSecretField.value.trim();
                localStorage.setItem('wordpress-client-id', clientID);
                localStorage.setItem('wordpress-client-secret', clientSecret);
                $(docElements.configState).hide();
                $(docElements.loginState).show();
            }
        });
        $(docElements.redirectUrlCopy).click(function () {
            docElements.redirectConfigUrl.select();
            document.execCommand("copy");
            window.open("https://developer.wordpress.com/apps/new/", '_blank');
        });
        $(docElements.reconfigBtn).click(function() {
            if (clientID)
                docElements.appIdField.value = clientID;
            if (clientSecret)
                docElements.appSecretField.value = clientSecret;
            $(docElements.configState).show();
            $(docElements.loginState).hide();
        });
        $(docElements.loginBtn).click(function() {
            authFlow.authenticate();
        });
        $('#logout').click(function() {
            $('#publish-form').hide();
            $(docElements.loginState).show();
            $(this).hide();
        });

        getBlogInfo();
        window.Asc.plugin.onTranslate = applyTranslations;
    };
    window.Asc.plugin.onThemeChanged = function(theme)
    {
        window.Asc.plugin.onThemeChangedBase(theme);
        $('#body').css('color', window.Asc.plugin.theme.Color);
        $('#logout_label').css('border-bottom', '1px dashed ' + window.Asc.plugin.theme.Color);
    };
    window.Asc.plugin.onMethodReturn = function (returnValue) {
        var _plugin = window.Asc.plugin;
        if (_plugin.info.methodName == "GetFileHTML") {
            if (post != null) {

                var content = returnValue.replace(/&nbsp;/gi, '');

                content = content.replace(/&apos;/gi, '\'');
                post.content = content;

                sentToWordpress(post);
            }
        }
    };
    window.Asc.plugin.button = function (id) {
        this.executeCommand("close", '');
    };

    function applyTranslations() {
        var elements = document.getElementsByClassName("i18n");

        for (var i = 0; i < elements.length; i++) {
            var el = elements[i];
            if (el.attributes["placeholder"]) el.attributes["placeholder"].value = getMessage(el.attributes["placeholder"].value);
            if (el.innerText) el.innerText = getMessage(el.innerText);
        }
    }

    function getMessage(key) {
        return window.Asc.plugin.tr(key);
    }

    async function sentToWordpress(data) {
        var result = await wordpress.CreateWordpressPost(data.title, data.content, data.status);

        if (!(result instanceof Error)) {
            $('#title')[0].value = "";
            if (post.status == 0)
                alert(getMessage("The current document was successfully saved on the website"));
            else
                alert(getMessage("The current document was successfully published on the website"));
                showButtons(true);
        }
        else {
            alert("Error");
        }
        post = null;
    };

    function getBlogInfo() {
        var access_token = localStorage.getItem('wordpress-access-token');
        clientID         = localStorage.getItem('wordpress-client-id');
        clientSecret     = localStorage.getItem('wordpress-client-secret');
        if (access_token) {
            wordpress     = new WordpressHelper(access_token);
            var oBlogInfo = null;

            (async function Temporary() {
                oBlogInfo = await wordpress.GetWordpressInfo();
                $(docElements.loginState).hide(0, $(docElements.configState).hide(0, updateForm(oBlogInfo)));
                $('#logout').show();
                return true;
            }());
        }

        if (clientID && clientSecret) {
            $(docElements.configState).hide();
            $(docElements.loginState).show();
        }
        $('#main-container').addClass('unauthorized');
        $('#main-container').removeClass('authorized');
    };

    function updateForm(data) {
        if (!(data instanceof Error)) {
            $('#publish-form').show();
            $('#logout').show();
            var info = data;
            var host = new URL(info.URL).host;
            showButtons(true);
            $('#main-container').addClass('authorized');
            $('#main-container').removeClass('unauthorized');
            $('.blog p.blog-url').html(host);
            $('.blog p.username').html("@"+info.username);
        }else{
            $('#main-container').addClass('unauthorized');
            $('#main-container').removeClass('authorized');
        }
    };

    function showButtons(show){
        if(show){
            $('#publish-form .publish button').prop( "disabled", false );
            $('#publish-form .publish button').css('opacity', 1);
        }else{
            $('#publish-form .publish button').prop( "disabled", true );
            $('#publish-form .publish button').css( "opacity", 0.5 );
        }
    }
})(window);