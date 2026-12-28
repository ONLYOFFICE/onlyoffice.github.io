(function (window) {
  "use strict";

  var plugin = window.Asc.plugin;
  var ESC = 27;
  var MENU_ITEM = "previewImage";
  var MENU_ICONS = "resources/%theme-type%(light|dark)/menu%scale%(default).%extension%(png)";

  var viewer = null;      // currently open viewer window
  var opening = false;    // the selected image is being read

  function method(name, args) {
    return new Promise(function (resolve) { plugin.executeMethod(name, args || [], resolve); });
  }

  function openViewer(image) {
    var win = new window.Asc.PluginWindow();
    viewer = win;
    win.attachEvent("onViewerReady", function () {
      win.command("onShowImage", { src: image.src, width: image.width });
      // In the web editor the browser ignores window.focus() from the plugin's own frame:
      // the editor has to move the keyboard focus to the viewer.
      plugin.executeMethod("ActivateWindow", [win.id, true]);
    });
    win.attachEvent("onViewerClosed", function () { closeViewer(win); });
    win.show({
      url: "viewer.html",
      description: "Image Zoom",
      type: "window",
      isVisual: true,
      isModal: true,
      isCustomWindow: true,   // no header or footer
      transparent: true,      // keep the document visible around the preview
      isViewer: true,
      EditorsSupport: ["word", "cell", "slide"],
      size: [10000, 10000],   // the editor clamps this to the available viewport
      buttons: []
    });
  }

  async function openSelected() {
    if (viewer || opening) return;
    opening = true;
    try {
      var data = await method("GetImageDataFromSelection");
      if (data && data.src) openViewer(data);
    } finally {
      opening = false;
    }
  }

  async function closeViewer(win) {
    if (viewer !== win) return;
    win.close();
    await method("FocusEditor");
    viewer = null;
  }

  // The editor waits for every subscribed plugin before completing the menu: always answer,
  // even with no items.
  plugin.attachEvent("onContextMenuShow", function (options) {
    var isImage = !!options && options.type === "Image";
    plugin.executeMethod("AddContextMenuItem", [{
      guid: plugin.guid,
      items: isImage ? [{ id: MENU_ITEM, text: plugin.tr("Preview image"), icons: MENU_ICONS }] : []
    }]);
  });
  plugin.attachContextMenuClickEvent(MENU_ITEM, openSelected);

  // The viewer handles its own keys: this covers Esc when the focus is still in the editor.
  // No key opens the preview, because a plugin cannot stop the editor from also handling it.
  plugin.event_onKeyDown = function (e) {
    if (viewer && e && e.keyCode === ESC) viewer.command("onCloseRequest");
  };

  plugin.init = function () {};

  plugin.button = function (id, windowId) {
    if (viewer && windowId === viewer.id) viewer.command("onCloseRequest");
    else if (id === -1 && !windowId) plugin.executeCommand("close", "");
  };
})(window);
