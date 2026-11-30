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
