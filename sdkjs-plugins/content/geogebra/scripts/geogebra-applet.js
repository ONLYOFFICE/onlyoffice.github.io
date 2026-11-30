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

(function (window) {
  "use strict";

  /** GeoGebra's apps API loader; the apps themselves come from geogebra.org too. */
  const DEPLOY_SCRIPT_URL = "https://www.geogebra.org/apps/deployggb.js";
  /** The construction image is rendered at this multiple of its on-screen size. */
  const IMAGE_SCALE = 2;

  let deployScript = null;

  /** @returns {Promise<void>} resolves once `window.GGBApplet` exists */
  function loadDeployScript() {
    if (!deployScript) {
      deployScript = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = DEPLOY_SCRIPT_URL;
        script.onload = () => (window.GGBApplet ? resolve() : reject(new Error("GGBApplet is missing")));
        script.onerror = () => {
          deployScript = null;
          script.remove();
          reject(new Error("Could not load " + DEPLOY_SCRIPT_URL));
        };
        document.head.appendChild(script);
      });
    }
    return deployScript;
  }

  /**
   * One GeoGebra app shown in a page element, through GeoGebra's apps API.
   */
  class GeoGebraApplet {
    /** @param {HTMLElement} container - the element the app fills */
    constructor(container) {
      this.container = container;
      this.api = null;
    }

    /**
     * Shows `app` in the container, replacing whatever app was there.
     * @param {string} app - a GeoGebra `appName`
     * @param {string} ggbBase64 - a construction to open, "" for an empty one
     * @param {string} language - a GeoGebra language code such as "en"
     * @returns {Promise<void>} resolves once the app can be used
     */
    async show(app, ggbBase64, language) {
      await loadDeployScript();
      this.api = null;
      this.container.innerHTML = "";
      const target = document.createElement("div");
      target.id = "ggb-applet-" + Date.now();
      this.container.appendChild(target);

      await new Promise((resolve) => {
        const parameters = {
          appName: app,
          width: this.container.clientWidth,
          height: this.container.clientHeight,
          language: language,
          showToolBar: true,
          showAlgebraInput: true,
          showMenuBar: true,
          enableRightClick: true,
          enableShiftDragZoom: true,
          showResetIcon: false,
          // A construction comes from the document, which may come from anyone. Scripts in a
          // .ggb file would run in this frame with the plugin API, so none of them may run:
          // disableJavaScript stops them (6.0+); useBrowserForJS also ignores the file's
          // ggbOnInit and object scripts on builds that predate it.
          disableJavaScript: true,
          useBrowserForJS: true,
          appletOnLoad: (api) => {
            this.api = api;
            resolve();
          },
        };
        if (ggbBase64) parameters.ggbBase64 = ggbBase64;
        new window.GGBApplet(parameters, true).inject(target.id);
      });
    }

    /** Fits the app to its container after the container changed size. */
    fitToContainer() {
      if (this.api) this.api.setSize(this.container.clientWidth, this.container.clientHeight);
    }

    /** @returns {Promise<string>} the construction as GeoGebra's base64 file */
    getFile() {
      return new Promise((resolve) => this.api.getBase64(resolve));
    }

    /**
     * Renders the graphics view.
     * @returns {Promise<{ dataUrl: string, width: number, height: number, scale: number }>}
     *   a PNG data URL, its size in pixels, and how many image pixels make one screen pixel
     */
    getImage() {
      const base64 = this.api.getPNGBase64(IMAGE_SCALE, false, 192);
      const dataUrl = "data:image/png;base64," + base64;
      return new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve({ dataUrl: dataUrl, width: image.naturalWidth, height: image.naturalHeight, scale: IMAGE_SCALE });
        image.onerror = () => reject(new Error("GeoGebra returned no image"));
        image.src = dataUrl;
      });
    }
  }

  window.GeoGebraApplet = GeoGebraApplet;
})(window);
