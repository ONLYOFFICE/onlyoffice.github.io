/*
 * Query Streams: what bridge.js runs in the document for the panel, and the names of the
 * operations it takes. GENERATED from the panel's own source; do not edit by hand.
 *
 * command      runs in the document through callCommand; reads Asc.scope.ops (a list of
 *              { op: <name>, ...data }) and the flags soft and usLocale; returns
 *              { ok, results } or { ok: false, index, code, message, results }
 * anyoneThere  runs in the document; reads and changes nothing; answers { ok: true }
 * operations   every name command takes; bridge.js refuses any other
 * portal       the only origin bridge.js takes messages from and answers to
 * panel        the panel's page, which bridge.js puts in the frame (on the portal origin)
 * part         this bridge's part number
 */
window.QS_EDITOR = {
  part: 2,
  portal: "https://my.querystreams.com",
  panel: "https://my.querystreams.com/spreadsheet-addon/onlyoffice/framed.html",
  operations: ["guard", "sheets", "find", "add", "rename", "activate", "used", "peek", "clear", "write", "header", "widths", "freeze", "filter", "table", "tableAt", "tableGrow", "tableShrink", "rowHeight", "pivots", "bind", "binds", "bindings", "unbind", "propGet", "propSet", "title", "probe", "check"],
  anyoneThere: function () { return { ok: true }; },
  command: function EDITOR_COMMAND() {
    var scope = Asc.scope || {};
    var ops = scope.ops || [];
    var out = [];
    var i = 0;
    var savedLocale = null;
    function fail(code, message) { var e = new Error(message); e.qsCode = code; throw e; }
    function col(n) { var s = ''; n = n + 1; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; } return s; }
    function colNum(s) { var n = 0; for (var k = 0; k < s.length; k++) n = n * 26 + (s.charCodeAt(k) - 64); return n - 1; }
    function a1(r, c, rows, cols) { return col(c) + (r + 1) + ':' + col(c + cols - 1) + (r + rows); }
    function quoted(name) { return "'" + String(name).replace(/'/g, "''") + "'"; }
    function allSheets() { return Api.GetSheets() || []; }
    function sheet(name, orNull) {
      var all = allSheets(), want = String(name).toLowerCase();
      for (var k = 0; k < all.length; k++) if (String(all[k].GetName()).toLowerCase() === want) return all[k];
      if (orNull) return null;
      fail('ItemNotFound', "ItemNotFound: The requested resource doesn't exist. (sheet '" + name + "')");
    }
    function defName(name) {
      if (typeof Api.GetDefName !== 'function') return null;
      try { var n = Api.GetDefName(name); return n && typeof n.GetRefersTo === 'function' && n.GetRefersTo() ? n : null; } catch (e) { return null; }
    }
    function tableRef(n) {
      if (!n) return null;
      var m = /^=?(?:'((?:[^']|'')+)'|([^!'=]+))!\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/.exec(String(n.GetRefersTo()));
      if (!m) return null;
      var c1 = colNum(m[3]), r1 = Number(m[4]) - 1;
      return { sheet: (m[1] !== undefined ? m[1].replace(/''/g, "'") : m[2]).toLowerCase(), r1: r1, c1: c1, r2: m[6] ? Number(m[6]) - 1 : r1, c2: m[5] ? colNum(m[5]) : c1 };
    }
    function sheetOfName(name) {
      var n = defName(name);
      if (!n) return null;
      var ref = n.GetRefersTo();
      if (!ref) return null;
      var m = /^=?(?:'((?:[^']|'')+)'|([^!'=]+))!/.exec(String(ref));
      if (!m) return null;
      var name = m[1] !== undefined ? m[1].replace(/''/g, "'") : m[2];
      var s = sheet(name, true);
      return s ? s.GetName() : null;
    }
    function target(o) {
      var s = sheet(o.sheet, true);
      if (!s && o.bind) { var other = sheetOfName(o.bind); if (other) s = sheet(other, true); }
      if (!s) fail('ItemNotFound', "ItemNotFound: The requested resource doesn't exist. (sheet '" + o.sheet + "')");
      return s;
    }
    function extent(s) {
      var u = s.GetUsedRange(), addr = 'A1';
      try { addr = u.GetAddress(false, false, 'xlA1', false); } catch (e) { addr = 'A1'; }
      var m = /^\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/.exec(String(addr).replace(/^.*!/, ''));
      var c1 = 0, r1 = 0;
      if (m) { c1 = m[3] ? colNum(m[3]) : colNum(m[1]); r1 = m[4] ? Number(m[4]) - 1 : Number(m[2]) - 1; }
      var empty = false;
      if (r1 === 0 && c1 === 0) { var v = s.GetRange('A1').GetValue(); empty = (v === '' || v === null || v === undefined); }
      return empty ? { rows: 0, cols: 0, empty: true } : { rows: r1 + 1, cols: c1 + 1, empty: false };
    }
    function has(obj, m) { return !!obj && typeof obj[m] === 'function'; }
    function props() {
      var p = has(Api, 'GetCustomProperties') ? Api.GetCustomProperties() : null;
      return p && has(p, 'Get') && has(p, 'Add') ? p : null;
    }
    try {
      if (scope.usLocale && has(Api, 'GetLocale') && has(Api, 'SetLocale')) {
        var now = Api.GetLocale();
        if (now !== 1033) { savedLocale = now; Api.SetLocale(1033); }
      }
      for (i = 0; i < ops.length; i++) {
        var o = ops[i], r = null, s, g, k, p;
        try {
        switch (o.op) {
          case 'guard': {
            p = props();
            var raw = p ? p.Get(o.key) : null, mark = null;
            try { mark = raw ? JSON.parse(String(raw)) : null; } catch (e) { mark = null; }
            if (mark && mark.by && mark.by !== o.by && typeof mark.at === 'number' && Math.abs(o.now - mark.at) < o.staleMs) fail('SheetBusy', 'SheetBusy: ' + raw);
            r = mark;
            break;
          }
          case 'sheets': {
            var names = [], all = allSheets();
            for (k = 0; k < all.length; k++) names.push(all[k].GetName());
            r = { names: names, active: Api.GetActiveSheet() ? Api.GetActiveSheet().GetName() : null };
            break;
          }
          case 'find': s = sheet(o.sheet, true); r = s ? s.GetName() : null; break;
          case 'add': {
            if (sheet(o.name, true)) fail('ItemAlreadyExists', 'ItemAlreadyExists: A resource with the same name or identifier already exists.');
            var was = Api.GetActiveSheet();
            Api.AddSheet(o.name);
            s = sheet(o.name, true);
            if (!s) { r = { pending: true, was: was ? was.GetName() : null }; break; }
            if (o.keepActive && was && has(was, 'SetActive')) was.SetActive();
            r = s.GetName();
            break;
          }
          case 'rename': {
            s = sheet(o.sheet);
            var clash = sheet(o.to, true);
            if (clash && String(clash.GetName()).toLowerCase() !== String(s.GetName()).toLowerCase()) fail('ItemAlreadyExists', 'ItemAlreadyExists: A resource with the same name or identifier already exists.');
            s.SetName(o.to);
            r = s.GetName();
            if (r !== o.to) fail('InvalidArgument', "InvalidArgument: the sheet could not be named '" + o.to + "'");
            break;
          }
          case 'activate': s = sheet(o.sheet); s.SetActive(); r = true; break;
          case 'used': r = extent(target(o)); break;
          case 'peek': r = target(o).GetRange(a1(o.r, o.c, 1, 1)).GetValue(); break;
          case 'clear': {
            s = target(o);
            if (o.probe && !o.contents && o.r === undefined) {
              var e1 = extent(s), below = e1.empty ? 0 : e1.rows, probeText = 'QS write test';
              var probeCell = s.GetRange(a1(below, 0, 1, 1));
              probeCell.SetValue(probeText);
              if (String(probeCell.GetValue()) !== probeText) fail('WriteRefused', 'WriteRefused: the editor refused the write (sheet ' + s.GetName() + ' is protected)');
              g = s.GetRange(a1(0, 0, below + 1, Math.max(1, e1.cols)));
              try { g.Clear(); } catch (clearError) { try { probeCell.Clear(); } catch (e2) {  } throw clearError; }
              r = true;
              break;
            }
            if (o.r === undefined) { var e0 = extent(s); if (e0.empty) { r = false; break; } g = s.GetRange(a1(0, 0, e0.rows, e0.cols)); }
            else { if (o.rows <= 0 || o.cols <= 0) { r = false; break; } g = s.GetRange(a1(o.r, o.c, o.rows, o.cols)); }
            if (o.contents) g.SetValue(''); else g.Clear();
            r = true;
            break;
          }
          case 'write': {
            s = target(o);
            var rows = o.values.length, cols = rows ? o.values[0].length : 0;
            if (!rows || !cols) { r = 0; break; }
            var runs = o.text || [];
            for (k = 0; k < runs.length; k++) s.GetRange(a1(o.r, o.c + runs[k][0], rows, runs[k][1] - runs[k][0] + 1)).SetNumberFormat('@');
            var dates = o.dates || [];
            for (k = 0; k < dates.length; k++) s.GetRange(a1(o.r, o.c + dates[k][0], rows, 1)).SetNumberFormat(dates[k][1]);
            if (s.GetRange(a1(o.r, o.c, rows, cols)).SetValue(o.values) === false) fail('WriteRefused', 'WriteRefused: the editor refused the write (sheet ' + s.GetName() + ' is protected)');
            if (o.verify) {
              var want = o.values[o.verify[0]][o.verify[1]], got = s.GetRange(a1(o.r + o.verify[0], o.c + o.verify[1], 1, 1)).GetValue();
              var same = o.verify[2] === 'number' ? Number(got) === Number(want) : String(got) === String(want);
              if (!same) fail('WriteRefused', 'WriteRefused: the written block did not arrive (sheet ' + s.GetName() + ' is protected)');
            }
            r = { rows: rows, sheet: s.GetName() };
            if (o.boolCheck) {
              var bw = o.values[o.boolCheck[0]][o.boolCheck[1]];
              var bg = s.GetRange(a1(o.r + o.boolCheck[0], o.c + o.boolCheck[1], 1, 1)).GetValue();
              if (typeof bg !== 'boolean' && String(bg) === String(bw)) {
                var again = [];
                for (var br = 0; br < rows; br++) {
                  var line = o.values[br].slice();
                  for (var bc = 0; bc < cols; bc++) if (typeof line[bc] === 'boolean') line[bc] = line[bc] ? '=TRUE()' : '=FALSE()';
                  again.push(line);
                }
                s.GetRange(a1(o.r, o.c, rows, cols)).SetValue(again);
                r.booleansAsFormulas = true;
              }
            }
            break;
          }
          case 'header': {
            s = target(o);
            g = s.GetRange(a1(0, 0, 1, o.cols));
            if (has(g, 'SetBold')) g.SetBold(true);
            if (has(g, 'SetFillColor') && has(Api, 'CreateColorFromRGB')) g.SetFillColor(Api.CreateColorFromRGB(52, 211, 153));
            if (has(g, 'SetFontColor') && has(Api, 'CreateColorFromRGB')) g.SetFontColor(Api.CreateColorFromRGB(255, 255, 255));
            r = true;
            break;
          }
          case 'widths': {
            s = target(o);
            if (o.rows <= o.fitRows && has(s.GetRange('A1'), 'AutoFit')) { s.GetRange(a1(0, 0, o.rows, o.cols)).AutoFit(false, true); r = 'fit'; break; }
            var sample = s.GetRange(a1(0, 0, Math.min(o.rows, o.fitRows), o.cols)).GetValue();
            if (!Array.isArray(sample)) sample = [[sample]];
            for (var cc = 0; cc < o.cols; cc++) {
              var widest = 0;
              for (var rr = 0; rr < sample.length; rr++) {
                var cell = sample[rr] && sample[rr][cc];
                var len = String(cell === null || cell === undefined ? '' : cell).length + (rr === 0 ? 3 : 0);
                if (len > widest) widest = len;
              }
              s.GetRange(col(cc) + '1').SetColumnWidth(Math.max(6, Math.min(60, widest + 2)));
            }
            r = 'sample';
            break;
          }
          case 'freeze': {
            s = target(o);
            p = has(s, 'GetFreezePanes') ? s.GetFreezePanes() : null;
            if (!p || !has(p, 'FreezeRows')) fail('ApiNotFound', 'ApiNotFound: rows cannot be frozen in this editor');
            p.FreezeRows(1);
            r = true;
            break;
          }
          case 'filter': s = target(o); s.GetRange(a1(0, 0, o.rows, o.cols)).SetAutoFilter(); r = true; break;
          case 'table': {
            s = target(o);
            if (!has(s, 'FormatAsTable')) fail('ApiNotFound', 'ApiNotFound: no tables in this editor');
            var mine = String(s.GetName()).toLowerCase(), touching = null;
            for (k = 1; k <= 200 && !touching; k++) {
              var tn = defName('Table' + k);
              if (!tn) continue;
              var tm = /^=?(?:'((?:[^']|'')+)'|([^!'=]+))!\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/.exec(String(tn.GetRefersTo()));
              if (!tm) continue;
              var tsheet = (tm[1] !== undefined ? tm[1].replace(/''/g, "'") : tm[2]).toLowerCase();
              var tc1 = colNum(tm[3]), tr1 = Number(tm[4]) - 2, tc2 = tm[5] ? colNum(tm[5]) : tc1, tr2 = tm[6] ? Number(tm[6]) - 1 : Number(tm[4]) - 1;
              if (tsheet === mine && tr1 <= o.rows - 1 && tr2 >= 0 && tc1 <= o.cols - 1 && tc2 >= 0) touching = 'Table' + k;
            }
            r = touching ? { kept: touching } : (s.FormatAsTable(a1(0, 0, o.rows, o.cols)) !== false);
            break;
          }
          case 'tableAt': {
            r = null;
            try {
              var mineAt = String(target(o).GetName()).toLowerCase();
              for (k = 1; k <= 200 && !r; k++) {
                var tref = tableRef(defName('Table' + k));
                if (tref && tref.sheet === mineAt && tref.c1 === 0 && tref.r1 === 1 && tref.r2 >= tref.r1) r = { name: 'Table' + k, last: tref.r2, cols: tref.c2 + 1 };
              }
            } catch (e) { r = null; }
            break;
          }
          case 'tableGrow': {
            try {
              s = target(o);
              var grown = 0, room = 1;
              while (grown < o.count) {
                var step = Math.min(room, o.count - grown);
                g = s.GetRange(a1(o.at, o.c, step, o.cols));
                if (!has(g, 'Insert')) fail('ApiNotFound', 'ApiNotFound: cells cannot be inserted in this editor');
                g.Insert('down');
                grown += step;
                room += step;
              }
              r = { grown: grown };
            } catch (e) {
              r = { failed: (e && e.qsCode) || 'GeneralException', message: String((e && e.message) || e), grown: grown };
            }
            break;
          }
          case 'tableShrink': {
            s = target(o);
            g = s.GetRange(a1(o.r, o.c, o.rows, o.cols));
            if (!has(g, 'Delete')) fail('ApiNotFound', 'ApiNotFound: cells cannot be deleted in this editor');
            g.Delete('up');
            r = true;
            break;
          }
          case 'rowHeight': s = target(o); s.GetRange(a1(1, 0, o.rows, o.cols)).SetRowHeight(o.height); r = true; break;
          case 'pivots': {
            var pts = has(Api, 'GetAllPivotTables') ? (Api.GetAllPivotTables() || []) : [];
            if (pts.length && has(Api, 'RefreshAllPivots')) Api.RefreshAllPivots();
            else for (k = 0; k < pts.length; k++) if (has(pts[k], 'RefreshTable')) pts[k].RefreshTable();
            r = pts.length;
            break;
          }
          case 'bind': {
            s = sheet(o.sheet);
            var ref = quoted(s.GetName()) + '!$A$1';
            var existing = null;
            try { existing = has(Api, 'GetDefName') ? Api.GetDefName(o.name) : null; } catch (e) { existing = null; }
            if (existing && has(existing, 'SetRefersTo')) {
              existing.SetRefersTo('=' + ref);
            } else if (!has(Api, 'AddDefName') || Api.AddDefName(o.name, ref, true) === false) {
              fail('ApiNotFound', 'ApiNotFound: names cannot be added in this editor');
            }
            r = s.GetName();
            break;
          }
          case 'binds': { r = {}; for (k = 0; k < o.names.length; k++) r[o.names[k]] = sheetOfName(o.names[k]); break; }
          case 'bindings': {
            p = props();
            var text = p ? p.Get(o.key) : null, table = {};
            try { table = text ? JSON.parse(String(text)) : {}; } catch (e) { table = {}; }
            var at = {};
            for (var id in table) if (Object.prototype.hasOwnProperty.call(table, id)) at[id] = sheetOfName(id);
            r = { table: table, now: at };
            break;
          }
          case 'unbind': { var dn = defName(o.name); if (dn && has(dn, 'Delete')) dn.Delete(); r = true; break; }
          case 'propGet': { p = props(); if (!p) { r = null; break; } var v0 = p.Get(o.key); r = (v0 === null || v0 === undefined) ? null : String(v0); break; }
          case 'propSet': { p = props(); if (!p) fail('ApiNotFound', 'ApiNotFound: custom properties are not offered by this editor'); if (p.Add(o.key, String(o.value)) === false) fail('WriteRefused', 'WriteRefused: the property was not kept'); r = true; break; }
          case 'title': { r = has(Api, 'GetFullName') ? (Api.GetFullName() || null) : null; break; }
          case 'probe': {
            var w = Api.GetActiveSheet();
            r = {
              names: has(Api, 'AddDefName') && has(Api, 'GetDefName'),
              props: !!props(),
              table: has(w, 'FormatAsTable'),
              tableResize: has(w, 'FormatAsTable') && has(w.GetRange('A1'), 'Insert') && has(w.GetRange('A1'), 'Delete'),
              pivots: has(Api, 'GetAllPivotTables'),
              freeze: has(w, 'GetFreezePanes'),
              locale: has(Api, 'GetLocale') && has(Api, 'SetLocale'),
            };
            break;
          }
          case 'check': {
            var before = Api.GetActiveSheet();
            s = sheet(o.name, true);
            if (!s) { Api.AddSheet(o.name); s = sheet(o.name, true); }
            if (!s) { r = { pending: true }; break; }
            var wrote = s.GetRange('A1').SetValue(o.value);
            var back = s.GetRange('A1').GetValue();
            s.Delete();
            if (before && has(before, 'SetActive')) before.SetActive();
            r = { wrote: wrote !== false, back: back === null || back === undefined ? null : String(back) };
            break;
          }
          default: fail('ApiNotFound', 'ApiNotFound: no operation ' + o.op);
        }
        } catch (opError) {
          if (!scope.soft) throw opError;
          r = { failed: (opError && opError.qsCode) || 'GeneralException', message: String((opError && opError.message) || opError) };
        }
        out.push(r === undefined ? null : r);
      }
      return { ok: true, results: out };
    } catch (err) {
      if (err && !err.qsCode && /protected sheet/i.test(String(err.message || err))) err.qsCode = 'WriteRefused';
      return { ok: false, index: i, code: (err && err.qsCode) || 'GeneralException', message: String((err && err.message) || err), results: out };
    } finally {
      if (savedLocale !== null) { try { Api.SetLocale(savedLocale); } catch (e) {  } }
    }
  }
};
