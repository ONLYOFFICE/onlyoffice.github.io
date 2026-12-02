(function (window) {
  "use strict";

  /** The GeoGebra apps the plugin offers, by their `appName`. */
  const APPS = ["graphing", "geometry", "3d", "classic"];
  const DEFAULT_APP = "graphing";
  const FORMAT_VERSION = 1;

  /**
   * What an inserted construction keeps in its OLE object's `data` string:
   * the GeoGebra app it was built in and the construction as a base64 `.ggb` file.
   */
  class GeoGebraObject {
    /**
     * @param {string} app - a GeoGebra `appName` from APPS
     * @param {string} ggbBase64 - the construction as GeoGebra's base64 file, "" for a new one
     */
    constructor(app, ggbBase64) {
      this.app = APPS.includes(app) ? app : DEFAULT_APP;
      this.ggbBase64 = ggbBase64 || "";
    }

    /**
     * @param {string} data - the OLE object's data, "" when nothing is being edited
     * @returns {GeoGebraObject}
     */
    static parse(data) {
      if (!data) return new GeoGebraObject(DEFAULT_APP, "");
      try {
        const stored = JSON.parse(data);
        return new GeoGebraObject(stored.app, stored.ggb);
      } catch (e) {
        return new GeoGebraObject(DEFAULT_APP, "");
      }
    }

    /** @returns {string} the OLE object's data */
    serialize() {
      return JSON.stringify({ v: FORMAT_VERSION, app: this.app, ggb: this.ggbBase64 });
    }
  }

  GeoGebraObject.APPS = APPS;
  window.GeoGebraObject = GeoGebraObject;
})(window);
