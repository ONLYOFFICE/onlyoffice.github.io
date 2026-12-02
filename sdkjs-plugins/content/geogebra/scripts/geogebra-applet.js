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
