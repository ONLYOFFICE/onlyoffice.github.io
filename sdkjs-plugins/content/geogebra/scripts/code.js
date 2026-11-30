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

  const plugin = window.Asc.plugin;
  const BUTTON_OK = 0;
  const MM_PER_SCREEN_PIXEL = 25.4 / 96;
  /** A new construction is inserted no wider than this, to fit a page's text column. */
  const MAX_NEW_WIDTH_MM = 160;

  const applet = new window.GeoGebraApplet(document.getElementById("ggb-element"));
  const appSelect = document.getElementById("app-select");
  const message = document.getElementById("message");

  let busy = false;

  function showMessage(text) {
    message.textContent = text;
    message.classList.toggle("hidden", !text);
  }

  /** @returns {string} GeoGebra's code for the editor's interface language */
  function geogebraLanguage() {
    const lang = (plugin.info && plugin.info.lang) || "en";
    return lang.split(/[-_]/)[0];
  }

  async function showApp(app, ggbBase64) {
    showMessage(plugin.tr("Loading GeoGebra..."));
    appSelect.disabled = true;
    try {
      await applet.show(app, ggbBase64, geogebraLanguage());
      showMessage("");
    } catch (e) {
      console.error(e);
      showMessage(plugin.tr("GeoGebra could not be loaded. It needs a connection to geogebra.org."));
    } finally {
      appSelect.disabled = false;
    }
  }

  /**
   * Whether the plugin was opened on an inserted construction. A new insertion has
   * no `objectId`: undefined in the document editor, null in the presentation and spreadsheet editors.
   */
  function isEditing() {
    return plugin.info.objectId !== undefined && plugin.info.objectId !== null && plugin.info.objectId !== "";
  }

  /**
   * The object's size in millimeters: an edited object keeps its width,
   * a new one takes the construction's on-screen size up to MAX_NEW_WIDTH_MM.
   */
  function objectSize(image) {
    const ratio = image.height / image.width;
    const width = isEditing() && plugin.info.width
      ? plugin.info.width
      : Math.min(MAX_NEW_WIDTH_MM, (image.width / image.scale) * MM_PER_SCREEN_PIXEL);
    return { width: width, height: width * ratio };
  }

  /** Inserts the construction, or replaces the one that was opened for editing. */
  async function putIntoDocument() {
    const file = await applet.getFile();
    const image = await applet.getImage();
    const size = objectSize(image);
    const properties = {
      data: new window.GeoGebraObject(appSelect.value, file).serialize(),
      imgSrc: image.dataUrl,
      width: size.width,
      height: size.height,
      widthPix: image.width,
      heightPix: image.height,
    };
    const editing = isEditing();
    if (editing) {
      properties.objectId = plugin.info.objectId;
    } else {
      properties.guid = plugin.info.guid;
    }
    await new Promise((resolve) => plugin.executeMethod(editing ? "EditOleObject" : "AddOleObject", [properties], resolve));
  }

  function close() {
    plugin.executeCommand("close", "");
  }

  plugin.init = function (data) {
    const object = window.GeoGebraObject.parse(data);
    appSelect.value = object.app;
    showApp(object.app, object.ggbBase64);
  };

  plugin.button = function (id) {
    if (id !== BUTTON_OK) {
      close();
      return;
    }
    if (busy) return;
    if (!applet.api) {
      close();
      return;
    }
    busy = true;
    putIntoDocument()
      .catch((e) => console.error(e))
      .then(close);
  };

  plugin.onTranslate = function () {
    document.getElementById("app-label").textContent = plugin.tr("App");
    const names = { graphing: "Graphing", geometry: "Geometry", "3d": "3D Calculator", classic: "Classic" };
    Array.from(appSelect.options).forEach((option) => {
      option.textContent = plugin.tr(names[option.value]);
    });
  };

  appSelect.addEventListener("change", async () => {
    // The construction moves to the other app; each app opens every other app's file.
    const file = applet.api ? await applet.getFile() : "";
    showApp(appSelect.value, file);
  });

  window.addEventListener("resize", () => applet.fitToContainer());
})(window);
