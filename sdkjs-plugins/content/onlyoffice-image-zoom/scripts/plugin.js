(function (window) {
  "use strict";

  var plugin = window.Asc.plugin;
  var SPACE = 32, ESC = 27;
  var MODIFIERS = [16, 17, 18, 20, 91, 92, 93, 224];

  var ready = false;
  var selected = null;    // { src, width, index } of the selected image, or null
  var probeId = 0;        // discards stale probes
  var probeTimer = 0;
  var viewer = null;      // currently open viewer window

  function method(name, args) {
    return new Promise(function (resolve) { plugin.executeMethod(name, args || [], resolve); });
  }

  // Only one command callback can run at a time in the editor: commands are queued.
  var commands = Promise.resolve();
  function command(scope, fn) {
    commands = commands.then(function () {
      return new Promise(function (resolve) {
        window.Asc.scope = scope;
        plugin.callCommand(fn, false, false, resolve);
      });
    });
    return commands;
  }

  // Runs in the editor. Reports whether a single image is selected and, in Word, its index.
  function findSelectedImage() {
    var type = Asc.scope.editor, picked, all = [];
    if (type === "word") {
      picked = Api.GetDocument().GetSelectedDrawings();
      all = Api.GetDocument().GetAllDrawingObjects();
    } else if (type === "cell") {
      picked = Api.GetActiveSheet().GetSelectedDrawings();
    } else {
      picked = Api.GetSelection().GetShapes();
    }
    if (!picked || picked.length !== 1 || picked[0].GetClassType() !== "image") return { image: false };

    // Each call creates new wrappers; they refer to the same drawing if they share underlying objects.
    var a = picked[0], keys = Object.keys(a).filter(function (k) { return a[k] && typeof a[k] === "object"; });
    for (var i = 0; i < all.length; i++) {
      var b = all[i];
      if (keys.length && keys.every(function (k) { return a[k] === b[k]; })) return { image: true, index: i };
    }
    return { image: true, index: -1 };
  }

  // Runs in the editor (Word only).
  function selectImage() {
    var target = Api.GetDocument().GetAllDrawingObjects()[Asc.scope.index];
    if (target && target.GetClassType() === "image") target.Select(true);
    return true;
  }

  function editorType() { return plugin.info.editorType; }

  // In Word, the editor clears the image selection on Space before notifying the plugin, so the
  // image is cached when selected. In spreadsheets and presentations the selection remains (and
  // spreadsheets don't notify on selection changes): there we query on Space without caching.
  function usesCache() { return editorType() === "word"; }

  async function probe() {
    var id = ++probeId;
    var type = await method("GetSelectionType");
    if (id !== probeId) return;
    if (type !== "drawing") { selected = null; return; }

    var found = await command({ editor: editorType() }, findSelectedImage);
    if (id !== probeId) return;
    if (!found || !found.image) { selected = null; return; }

    var data = await method("GetImageDataFromSelection");
    if (id !== probeId) return;
    selected = data && data.src ? { src: data.src, width: data.width, index: found.index } : null;
  }

  function scheduleProbe(delay) {
    if (viewer || !usesCache()) return;
    clearTimeout(probeTimer);
    probeTimer = setTimeout(probe, delay);
  }

  function restoreSelection(image) {
    if (!usesCache() || image.index < 0) return Promise.resolve();
    return command({ index: image.index }, selectImage);
  }

  function openViewer(image) {
    clearTimeout(probeTimer);
    probeId++;

    var win = new window.Asc.PluginWindow();
    viewer = win;
    win.attachEvent("onViewerReady", function () {
      win.command("onShowImage", { src: image.src, width: image.width });
    });
    win.attachEvent("onViewerClosed", function () { closeViewer(win, image); });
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

    // Immediately: prevents a second Space before the window receives focus from typing into the document.
    restoreSelection(image);
  }

  function openSelected() {
    var image = selected;
    selected = null;
    if (image && !viewer) openViewer(image);
  }

  async function closeViewer(win, image) {
    if (viewer !== win) return;
    win.close();
    await restoreSelection(image);
    await method("FocusEditor");
    viewer = null;
    scheduleProbe(0);
  }

  function onKeyDown(e) {
    if (!e) return;
    var plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;

    if (viewer) {
      if (e.keyCode === ESC) viewer.command("onCloseRequest");
      return;
    }
    if (e.keyCode === SPACE && plain && (selected || !usesCache())) {
      if (usesCache()) openSelected();
      else probe().then(openSelected);
      return;
    }
    if (MODIFIERS.indexOf(e.keyCode) !== -1) return;
    // Any other key may change the selection.
    selected = null;
    probeId++;
    scheduleProbe(120);
  }

  plugin.init = function () {
    if (ready) return;
    ready = true;
    scheduleProbe(0);
  };

  plugin.event_onKeyDown = onKeyDown;
  plugin.event_onClick = function () { scheduleProbe(0); };
  plugin.event_onTargetPositionChanged = function () { scheduleProbe(120); };

  plugin.button = function (id, windowId) {
    if (viewer && windowId === viewer.id) viewer.command("onCloseRequest");
    else if (id === -1 && !windowId) plugin.executeCommand("close", "");
  };
})(window);
