(function (window) {
  "use strict";

  var plugin = window.Asc.plugin;
  var panel = document.getElementById("panel");
  var image = document.getElementById("image");
  var toolbar = document.getElementById("toolbar");
  var percent = document.getElementById("percent");

  var MARGIN = 40;          // space reserved for the drop shadow
  var TOOLBAR = 60;         // bottom strip reserved for the control bar
  var STEP = 1.25;
  var OPEN = { duration: 280, easing: "cubic-bezier(.2, .9, .3, 1)", fill: "forwards" };
  var CLOSE = { duration: 200, easing: "cubic-bezier(.5, 0, .75, .3)", fill: "forwards" };

  var natural = { w: 1, h: 1 };
  var upscaleLimit = 1;     // how far "Fit" may upscale a small image
  var view = { scale: 1, x: 0, y: 0 };   // x, y: image center relative to panel center
  var fitted = true;
  var state = "loading";    // loading | open | closing
  var zoomFrame = 0;

  // ---- geometry ----

  function area() {
    return {
      w: Math.max(80, window.innerWidth - MARGIN * 2),
      h: Math.max(80, window.innerHeight - MARGIN - TOOLBAR)
    };
  }

  // The panel is centered in the area above the control bar.
  function center() {
    return { x: window.innerWidth / 2, y: MARGIN / 2 + (window.innerHeight - TOOLBAR) / 2 };
  }

  function fitScale() {
    var a = area();
    return Math.min(a.w / natural.w, a.h / natural.h, upscaleLimit);
  }

  function maxScale() { return Math.max(8, fitScale() * 8); }

  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }

  function render() {
    var a = area(), c = center();
    var w = natural.w * view.scale, h = natural.h * view.scale;
    var pw = Math.min(w, a.w), ph = Math.min(h, a.h);
    var mx = (w - pw) / 2, my = (h - ph) / 2;
    view.x = clamp(view.x, -mx, mx);
    view.y = clamp(view.y, -my, my);

    panel.style.width = pw + "px";
    panel.style.height = ph + "px";
    panel.style.left = c.x - pw / 2 + "px";
    panel.style.top = c.y - ph / 2 + "px";
    image.style.transform = "translate(" + (view.x - mx) + "px," + (view.y - my) + "px) scale(" + view.scale + ")";
    panel.classList.toggle("pannable", mx > 0.5 || my > 0.5);
    percent.textContent = Math.round(view.scale * 100) + "%";
  }

  // ---- zoom ----

  // Keeps the image point under (px, py) fixed, relative to the panel center.
  function setScale(scale, px, py) {
    var fit = fitScale();
    scale = clamp(scale, fit, maxScale());
    var k = scale / view.scale;
    view.x = px - (px - view.x) * k;
    view.y = py - (py - view.y) * k;
    view.scale = scale;
    fitted = scale <= fit * 1.001;
    render();
  }

  function animateScale(target, px, py) {
    cancelAnimationFrame(zoomFrame);
    var from = view.scale, start = performance.now();
    target = clamp(target, fitScale(), maxScale());
    (function step(now) {
      var t = clamp((now - start) / 180, 0, 1);
      var eased = 1 - Math.pow(1 - t, 3);
      setScale(from * Math.pow(target / from, eased), px, py);
      if (t < 1) zoomFrame = requestAnimationFrame(step);
    })(start);
  }

  function pointer(e) {
    var c = center();
    return { x: e.clientX - c.x, y: e.clientY - c.y };
  }

  var actions = {
    in: function () { animateScale(view.scale * STEP, 0, 0); },
    out: function () { animateScale(view.scale / STEP, 0, 0); },
    fit: function () { animateScale(fitScale(), 0, 0); },
    actual: function () { animateScale(1, 0, 0); },
    close: close
  };

  // ---- open and close ----

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var small = { opacity: 0, transform: reduced ? "none" : "scale(.15)" };
  var full = { opacity: 1, transform: "none" };

  async function show(data) {
    if (state !== "loading") return;
    image.src = data.src;
    try { await image.decode(); } catch (e) { return finish(); }
    if (state !== "loading") return;

    natural = { w: image.naturalWidth || 1, h: image.naturalHeight || 1 };
    upscaleLimit = Math.max(1, 2 * (data.width || 0) / natural.w);
    view = { scale: fitScale(), x: 0, y: 0 };
    render();
    state = "open";
    panel.animate([small, full], OPEN);
    toolbar.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 120, fill: "forwards" });
  }

  function finish() {
    state = "closing";
    plugin.sendToPlugin("onViewerClosed");
  }

  function close() {
    if (state === "closing") return;
    if (state === "loading") return finish();
    state = "closing";
    cancelAnimationFrame(zoomFrame);
    // Start from the current computed state so closing is smooth even mid-opening.
    var now = getComputedStyle(panel);
    var current = { opacity: now.opacity, transform: now.transform };
    toolbar.animate([{ opacity: getComputedStyle(toolbar).opacity }, { opacity: 0 }], { duration: 100, fill: "forwards" });
    panel.animate([current, small], CLOSE).onfinish = finish;
  }

  // ---- input ----

  window.addEventListener("keydown", function (e) {
    var handled = true;
    if (e.key === "Escape" || e.code === "Space") {
      if (!e.repeat) close();         // holding Space down should not close immediately
    } else if (state !== "open") handled = false;
    else if (e.key === "+" || e.key === "=") actions.in();
    else if (e.key === "-" || e.key === "_") actions.out();
    else if (e.key === "0") actions.fit();
    else if (e.key === "1") actions.actual();
    else if (/^Arrow/.test(e.key)) {
      view.x += e.key === "ArrowLeft" ? 60 : e.key === "ArrowRight" ? -60 : 0;
      view.y += e.key === "ArrowUp" ? 60 : e.key === "ArrowDown" ? -60 : 0;
      render();
    } else handled = false;
    if (handled) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  window.addEventListener("wheel", function (e) {
    e.preventDefault();
    if (state !== "open") return;
    cancelAnimationFrame(zoomFrame);
    var delta = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    var p = pointer(e);
    // deltaY already matches the system scroll preference: with natural scrolling, scrolling up
    // produces a positive value and zooms in; without it, the direction flips automatically.
    // Trackpad pinch arrives with ctrlKey, ignores that setting, and zooms in on negative deltaY.
    var rate = e.ctrlKey ? -0.01 : 0.003;
    setScale(view.scale * Math.exp(clamp(delta, -80, 80) * rate), p.x, p.y);
  }, { passive: false });

  panel.addEventListener("dblclick", function (e) {
    if (state !== "open") return;
    var p = pointer(e), fit = fitScale();
    if (fitted) animateScale(Math.max(1, fit * 2), p.x, p.y);
    else animateScale(fit, 0, 0);
  });

  var drag = null;
  panel.addEventListener("pointerdown", function (e) {
    if (state !== "open" || e.button !== 0) return;
    drag = { x: e.clientX - view.x, y: e.clientY - view.y };
    panel.setPointerCapture(e.pointerId);
    panel.classList.add("dragging");
  });
  panel.addEventListener("pointermove", function (e) {
    if (!drag || state !== "open") return;
    view.x = e.clientX - drag.x;
    view.y = e.clientY - drag.y;
    render();
  });
  ["pointerup", "pointercancel"].forEach(function (name) {
    panel.addEventListener(name, function () { drag = null; panel.classList.remove("dragging"); });
  });

  toolbar.addEventListener("mousedown", function (e) { e.preventDefault(); });   // keep focus on the page
  toolbar.addEventListener("click", function (e) {
    var button = e.target.closest("button");
    if (button && state === "open") actions[button.dataset.action]();
  });

  // Clicking outside the image closes the preview.
  document.addEventListener("click", function (e) {
    if (e.target === document.body || e.target === document.documentElement) close();
  });

  window.addEventListener("resize", function () {
    if (state !== "open") return;
    if (fitted) view.scale = fitScale();
    render();
  });

  // ---- plugin bridge ----

  function applyTranslations() {
    var tr = function (text) {
      return typeof plugin.tr === "function" ? plugin.tr(text) : text;
    };
    var fit = document.getElementById("fit");
    if (fit) fit.textContent = tr("Fit");

    var labels = {
      out: "Zoom out",
      in: "Zoom in",
      actual: "Actual size",
      close: "Close"
    };
    Object.keys(labels).forEach(function (action) {
      var btn = toolbar.querySelector('[data-action="' + action + '"]');
      if (btn) btn.setAttribute("aria-label", tr(labels[action]));
    });
  }

  plugin.onTranslate = applyTranslations;

  plugin.init = function () {
    applyTranslations();
    window.focus();
    plugin.sendToPlugin("onViewerReady");
  };
  plugin.attachEvent("onShowImage", show);
  plugin.attachEvent("onCloseRequest", close);
  plugin.button = close;
})(window);
