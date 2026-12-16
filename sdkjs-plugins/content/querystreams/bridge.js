/*
 * Query Streams: the bridge between the editor and the Query Streams panel.
 *
 * This page is the plugin. It shows one frame, the Query Streams panel, served from the Query
 * Streams service's own address (PANEL in editor.js), and it is the only part that talks to the
 * editor. The panel reaches the editor through this page with data only:
 *
 *   hello    -> this bridge's part number, its operation names, and the editor's language,
 *               editor type, document title and view-only state
 *   ops      a list of operations, each { op: <name>, ...data }, plus the flags soft, usLocale,
 *            recalc -> the answer of COMMAND (editor.js), run in the document through callCommand
 *   ping     -> the answer of ANYONE_THERE (editor.js): does the editor answer at all?
 *   version  -> the editor's version (GetVersion)
 *   close    closes the panel
 *
 * The two functions that run in the document, and the list of operation names, are in editor.js.
 * A message is taken only when it comes from the panel's frame and from the panel's origin, is a
 * plain object of the expected shape with nothing but data in it, and names only operations on the
 * list. No field of a message is ever used as a method name, a function, a property path or code.
 * Anything else is dropped; a well-formed request naming an operation this bridge does not have
 * is answered as a failure that names it.
 */
(function (window, document) {
  'use strict';

  var EDITOR = window.QS_EDITOR;
  var OPERATIONS = {};
  for (var n = 0; n < EDITOR.operations.length; n++) OPERATIONS[EDITOR.operations[n]] = true;

  /** The fields each message type may carry, and what each must be. */
  var SHAPES = {
    hello: {},
    ops: { ops: 'ops', soft: 'boolean', usLocale: 'boolean', recalc: 'boolean' },
    ping: {},
    version: {},
    close: {}
  };
  var MAX_DEPTH = 8;

  /** Why messages were refused, by reason (for a look in the console; nothing acts on it). */
  var refused = {};

  function isPlainObject(value) {
    if (value === null || typeof value !== 'object' || Object.prototype.toString.call(value) !== '[object Object]') return false;
    var proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  }

  /** Text, a finite number, true or false, null, or arrays and plain objects of those. */
  function isData(value, depth) {
    if (value === null) return true;
    var type = typeof value;
    if (type === 'string' || type === 'boolean') return true;
    if (type === 'number') return isFinite(value);
    if (type !== 'object' || depth > MAX_DEPTH) return false;
    var i;
    if (Array.isArray(value)) {
      for (i = 0; i < value.length; i++) if (!isData(value[i], depth + 1)) return false;
      return true;
    }
    if (!isPlainObject(value)) return false;
    var keys = Object.keys(value);
    for (i = 0; i < keys.length; i++) if (!isData(value[keys[i]], depth + 1)) return false;
    return true;
  }

  /**
   * Checks one message event, in this order: the panel's origin, the panel's own frame, a plain
   * object of a known type with a whole-number id, only the fields of its type, data only, and
   * every operation name on the list.
   * @returns {{ok: true, message: object}|{ok: false, reason: string, id?: number, index?: number, op?: string}}
   */
  function check(event, frameWindow) {
    if (event.origin !== EDITOR.portal) return { ok: false, reason: 'origin' };
    if (!frameWindow || event.source !== frameWindow) return { ok: false, reason: 'source' };
    var data = event.data;
    if (!isPlainObject(data)) return { ok: false, reason: 'not-an-object' };
    if (typeof data.type !== 'string' || !Object.prototype.hasOwnProperty.call(SHAPES, data.type)) return { ok: false, reason: 'type' };
    if (typeof data.id !== 'number' || Math.floor(data.id) !== data.id || data.id < 1) return { ok: false, reason: 'id' };
    var shape = SHAPES[data.type];
    var keys = Object.keys(data);
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      if (key === 'type' || key === 'id') continue;
      if (!Object.prototype.hasOwnProperty.call(shape, key)) return { ok: false, reason: 'extra-field', field: key };
      var want = shape[key];
      if (want === 'boolean' && typeof data[key] !== 'boolean') return { ok: false, reason: 'not-data', field: key };
      if (want === 'ops') {
        if (!Array.isArray(data.ops)) return { ok: false, reason: 'not-data', field: key };
        for (var i = 0; i < data.ops.length; i++) {
          var o = data.ops[i];
          if (!isPlainObject(o) || typeof o.op !== 'string' || !isData(o, 1)) return { ok: false, reason: 'not-data', field: key, index: i };
        }
      }
    }
    if (data.type === 'ops' && !Array.isArray(data.ops)) return { ok: false, reason: 'not-data', field: 'ops' };
    if (data.type === 'ops') {
      for (var j = 0; j < data.ops.length; j++) {
        if (!Object.prototype.hasOwnProperty.call(OPERATIONS, data.ops[j].op)) {
          return { ok: false, reason: 'unknown-operation', id: data.id, index: j, op: data.ops[j].op };
        }
      }
    }
    return { ok: true, message: data };
  }

  // ---------------------------------------------------------------- the editor's side

  var frame = null;
  var connected = false;
  var helloWaiting = [];
  var queue = [];
  var out = false;

  function plugin() { return window.Asc && window.Asc.plugin; }

  /** The panel's frame: the page's one frame (index.html). */
  function panelWindow() {
    if (!frame) frame = document.getElementById('panel');
    return frame && frame.contentWindow;
  }

  function answer(id, value) {
    var target = panelWindow();
    if (target) target.postMessage({ type: 'answer', id: id, answer: value }, EDITOR.portal);
  }

  function sayHello(id) {
    var info = plugin().info || {};
    var told = {};
    if (typeof info.lang === 'string') told.lang = info.lang;
    if (typeof info.editorType === 'string') told.editorType = info.editorType;
    if (typeof info.documentTitle === 'string') told.documentTitle = info.documentTitle;
    if (typeof info.isViewMode === 'boolean') told.isViewMode = info.isViewMode;
    panelWindow().postMessage({ type: 'hello', id: id, part: EDITOR.part, operations: EDITOR.operations.slice(), info: told }, EDITOR.portal);
  }

  /** One call into the document at a time: the editor answers through one callback. */
  function next() {
    if (out || !queue.length) return;
    var job = queue.shift();
    out = true;
    var scope = {};
    if (job.ops) {
      scope.ops = job.ops;
      if (job.soft) scope.soft = true;
      if (job.usLocale) scope.usLocale = true;
    }
    window.Asc.scope = scope;
    plugin().callCommand(job.ops ? EDITOR.command : EDITOR.anyoneThere, false, !!job.recalc, function (value) {
      out = false;
      answer(job.id, value === undefined ? null : value);
      next();
    });
  }

  function take(message) {
    switch (message.type) {
      case 'hello':
        if (connected) sayHello(message.id); else helloWaiting.push(message.id);
        break;
      case 'ops':
        queue.push({ id: message.id, ops: message.ops, soft: message.soft === true, usLocale: message.usLocale === true, recalc: message.recalc === true });
        next();
        break;
      case 'ping':
        queue.push({ id: message.id, ops: null });
        next();
        break;
      case 'version':
        plugin().executeMethod('GetVersion', [], function (version) { answer(message.id, typeof version === 'string' ? version : null); });
        break;
      case 'close':
        plugin().executeCommand('close', '');
        break;
    }
  }

  function onMessage(event) {
    var result = check(event, panelWindow());
    if (result.ok) {
      if (connected || result.message.type === 'hello') take(result.message);
      return;
    }
    refused[result.reason] = (refused[result.reason] || 0) + 1;
    // A request from the panel that names an operation this bridge does not have gets a named
    // failure (an older bridge than the panel expects); the panel shows it like an editor's.
    if (result.reason === 'unknown-operation') {
      answer(result.id, { ok: false, index: result.index, code: 'ApiNotFound', message: 'ApiNotFound: this page has no operation ' + result.op, results: [] });
    }
  }

  window.QS_BRIDGE = { check: check, isData: isData, refused: refused };

  window.addEventListener('message', onMessage);

  var p = plugin();
  if (!p) return;
  p.init = function () {
    connected = true;
    var waiting = helloWaiting;
    helloWaiting = [];
    for (var i = 0; i < waiting.length; i++) sayHello(waiting[i]);
  };
  // The editor's close button: the plugin closes itself.
  p.button = function () { p.executeCommand('close', ''); };
  // The panel keeps its own appearance; the editor's theme is not applied to this page either.
  p.onThemeChanged = function () {};
  p.onThemeChangedBase = function () {};
})(window, document);
