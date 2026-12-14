/* The paste window of "Visible cells": the text goes to the plugin, which does the writing. */
(function (window) {
    'use strict';
    var plugin = window.Asc.plugin;
    var area = /** @type {HTMLTextAreaElement} */ (document.getElementById('data'));
    plugin.init = function () {
        area.focus();
    };
    plugin.onThemeChanged = function (theme) {
        plugin.onThemeChangedBase(theme);
    };
    plugin.attachEvent('onThemeChanged', function (theme) {
        plugin.onThemeChanged(theme);
    });
    document.getElementById('paste').onclick = function () {
        plugin.sendToPlugin('visiblecellsPaste', area.value);
    };
    document.getElementById('cancel').onclick = function () {
        plugin.sendToPlugin('visiblecellsCancel', '');
    };
}(window));
