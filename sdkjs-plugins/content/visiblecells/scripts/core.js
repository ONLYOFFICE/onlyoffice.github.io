/*
 * Visible cells: the pure logic (no editor, no DOM), shared by the plugin and its tests.
 *
 * Rows and columns are 1-based, as in the sheet ("A1" is row 1, column 1).
 * An area is {r1, c1, r2, c2} with r1 <= r2 and c1 <= c2.
 */
(function (root, factory) {
    var api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        root.VisibleCells = api;
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    var MAX_ROWS = 1048576;
    var MAX_COLS = 16384;

    /** "A" -> 1, "Z" -> 26, "AA" -> 27, "XFD" -> 16384. */
    function columnNumber(letters) {
        var n = 0;
        var s = String(letters).toUpperCase();
        for (var i = 0; i < s.length; i++) {
            var code = s.charCodeAt(i);
            if (code < 65 || code > 90) {
                return NaN;
            }
            n = n * 26 + (code - 64);
        }
        return n;
    }

    /** 1 -> "A", 27 -> "AA". */
    function columnLetters(n) {
        var s = '';
        while (n > 0) {
            var m = (n - 1) % 26;
            s = String.fromCharCode(65 + m) + s;
            n = Math.floor((n - 1) / 26);
        }
        return s;
    }

    var CELL = /^\$?([A-Za-z]{1,3})\$?(\d+)$/;
    var COLS = /^\$?([A-Za-z]{1,3})$/;
    var ROWS = /^\$?(\d+)$/;

    /** One part of an address ("B3", "C", "7") -> {r, c} with null for an open side. */
    function parsePart(part) {
        var m = CELL.exec(part);
        if (m) {
            return { r: parseInt(m[2], 10), c: columnNumber(m[1]) };
        }
        m = COLS.exec(part);
        if (m) {
            return { r: null, c: columnNumber(m[1]) };
        }
        m = ROWS.exec(part);
        if (m) {
            return { r: parseInt(m[1], 10), c: null };
        }
        return null;
    }

    /**
     * "A2:C10", "$B$3", "A:C", "4:9", "'My sheet'!A1:B2" -> {r1, c1, r2, c2}, or null.
     * A whole column runs over every row, a whole row over every column.
     */
    function parseArea(address) {
        var text = String(address).trim();
        var bang = text.lastIndexOf('!');
        if (bang >= 0) {
            text = text.slice(bang + 1);
        }
        var parts = text.split(':');
        if (parts.length > 2) {
            return null;
        }
        var a = parsePart(parts[0]);
        var b = parts.length === 2 ? parsePart(parts[1]) : a;
        if (!a || !b || (a.r === null) !== (b.r === null) || (a.c === null) !== (b.c === null)) {
            return null;
        }
        var r1 = a.r === null ? 1 : a.r;
        var r2 = b.r === null ? MAX_ROWS : b.r;
        var c1 = a.c === null ? 1 : a.c;
        var c2 = b.c === null ? MAX_COLS : b.c;
        if ([r1, r2, c1, c2].some(function (v) { return !(v >= 1); })) {
            return null;
        }
        return {
            r1: Math.min(r1, r2), r2: Math.max(r1, r2),
            c1: Math.min(c1, c2), c2: Math.max(c1, c2)
        };
    }

    /** {r1, c1, r2, c2} -> "A2:C10" (or "B3" for one cell). */
    function areaAddress(area) {
        var first = columnLetters(area.c1) + area.r1;
        if (area.r1 === area.r2 && area.c1 === area.c2) {
            return first;
        }
        return first + ':' + columnLetters(area.c2) + area.r2;
    }

    /** The runs of consecutive numbers from..to that are not hidden: [[from, to], ...]. */
    function visibleRuns(from, to, hidden) {
        var runs = [];
        var start = null;
        for (var i = from; i <= to; i++) {
            if (hidden[i]) {
                if (start !== null) {
                    runs.push([start, i - 1]);
                    start = null;
                }
            } else if (start === null) {
                start = i;
            }
        }
        if (start !== null) {
            runs.push([start, to]);
        }
        return runs;
    }

    /** Turn a list of numbers into a lookup table {n: true}. */
    function lookup(list) {
        var table = {};
        (list || []).forEach(function (n) { table[n] = true; });
        return table;
    }

    /**
     * The visible blocks of the selected areas: every area is cut into the rectangles that hold no hidden row and no
     * hidden column. `limit` ({lastRow, lastCol}) keeps a whole-column or whole-row selection to the used part of the
     * sheet. Returns {blocks: [area...], hiddenSkipped: number of hidden rows and columns that were left out}.
     */
    function visibleBlocks(areas, hiddenRows, hiddenCols, limit) {
        var rows = lookup(hiddenRows);
        var cols = lookup(hiddenCols);
        var blocks = [];
        var skipped = {};
        areas.forEach(function (area) {
            var r2 = limit ? Math.min(area.r2, Math.max(limit.lastRow, area.r1)) : area.r2;
            var c2 = limit ? Math.min(area.c2, Math.max(limit.lastCol, area.c1)) : area.c2;
            var rowRuns = visibleRuns(area.r1, r2, rows);
            var colRuns = visibleRuns(area.c1, c2, cols);
            for (var r = area.r1; r <= r2; r++) {
                if (rows[r]) { skipped['r' + r] = true; }
            }
            for (var c = area.c1; c <= c2; c++) {
                if (cols[c]) { skipped['c' + c] = true; }
            }
            rowRuns.forEach(function (rr) {
                colRuns.forEach(function (cc) {
                    blocks.push({ r1: rr[0], r2: rr[1], c1: cc[0], c2: cc[1] });
                });
            });
        });
        return { blocks: blocks, hiddenSkipped: Object.keys(skipped).length };
    }

    /** The visible rows of a list of blocks, in order, without repeats. */
    function rowsOf(blocks) {
        var seen = {};
        var rows = [];
        blocks.forEach(function (b) {
            for (var r = b.r1; r <= b.r2; r++) {
                if (!seen[r]) {
                    seen[r] = true;
                    rows.push(r);
                }
            }
        });
        return rows.sort(function (a, b) { return a - b; });
    }

    /** The visible columns of a list of blocks, in order, without repeats. */
    function colsOf(blocks) {
        var seen = {};
        var cols = [];
        blocks.forEach(function (b) {
            for (var c = b.c1; c <= b.c2; c++) {
                if (!seen[c]) {
                    seen[c] = true;
                    cols.push(c);
                }
            }
        });
        return cols.sort(function (a, b) { return a - b; });
    }

    /**
     * Move the relative references of a formula by dRow rows and dCol columns, as a fill or a paste does:
     * "=B2*$C$1" moved one row down is "=B3*$C$1". Text in quotes, quoted sheet names and function names are left
     * alone. A reference moved off the sheet becomes #REF!.
     */
    function shiftFormula(formula, dRow, dCol) {
        if (typeof formula !== 'string' || formula.charAt(0) !== '=' || (!dRow && !dCol)) {
            return formula;
        }
        function col(sign, letters) {
            var n = columnNumber(letters) + (sign ? 0 : dCol);
            return n >= 1 && n <= MAX_COLS ? sign + columnLetters(n) : null;
        }
        function row(sign, digits) {
            var n = parseInt(digits, 10) + (sign ? 0 : dRow);
            return n >= 1 && n <= MAX_ROWS ? sign + n : null;
        }
        var CELL_REF = /^(\$?)([A-Za-z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(!.])/;
        var COL_RANGE = /^(\$?)([A-Za-z]{1,3}):(\$?)([A-Za-z]{1,3})(?![A-Za-z0-9_(!.])/;
        var ROW_RANGE = /^(\$?)(\d+):(\$?)(\d+)(?![A-Za-z0-9_(!.])/;
        var out = '';
        var i = 0;
        var n = formula.length;
        while (i < n) {
            var ch = formula.charAt(i);
            if (ch === '"' || ch === '\'') {
                // a text constant or a quoted sheet name: copy up to the matching quote ("" or '' is an escaped quote)
                var j = i + 1;
                while (j < n) {
                    if (formula.charAt(j) === ch) {
                        if (formula.charAt(j + 1) === ch) {
                            j += 2;
                            continue;
                        }
                        break;
                    }
                    j++;
                }
                out += formula.slice(i, j + 1);
                i = j + 1;
                continue;
            }
            var prev = i > 0 ? formula.charAt(i - 1) : '';
            if (!/[A-Za-z0-9_.\]$]/.test(prev)) {
                var rest = formula.slice(i);
                var m = CELL_REF.exec(rest);
                var moved = null;
                if (m && columnNumber(m[2]) <= MAX_COLS) {
                    var a = col(m[1], m[2]);
                    var b = row(m[3], m[4]);
                    moved = a && b ? a + b : '#REF!';
                } else if ((m = COL_RANGE.exec(rest)) && columnNumber(m[2]) <= MAX_COLS && columnNumber(m[4]) <= MAX_COLS) {
                    var c1 = col(m[1], m[2]);
                    var c2 = col(m[3], m[4]);
                    moved = c1 && c2 ? c1 + ':' + c2 : '#REF!';
                } else if ((m = ROW_RANGE.exec(rest))) {
                    var r1 = row(m[1], m[2]);
                    var r2 = row(m[3], m[4]);
                    moved = r1 && r2 ? r1 + ':' + r2 : '#REF!';
                } else {
                    m = null;
                }
                if (m) {
                    out += moved;
                    i += m[0].length;
                    continue;
                }
            }
            out += ch;
            i++;
        }
        return out;
    }

    /**
     * Text from the clipboard (tab between cells, a line break between rows, Excel's quoting) -> rows of cells.
     * The final line break is not an extra row.
     */
    function parseTable(text) {
        var rows = [];
        var row = [];
        var cell = '';
        var i = 0;
        var s = String(text).replace(/\r\n?/g, '\n');
        var atCellStart = true;
        while (i < s.length) {
            var ch = s.charAt(i);
            if (atCellStart && ch === '"') {
                // a quoted cell may hold tabs, line breaks and doubled quotes
                var j = i + 1;
                var value = '';
                var closed = false;
                while (j < s.length) {
                    var cj = s.charAt(j);
                    if (cj === '"') {
                        if (s.charAt(j + 1) === '"') {
                            value += '"';
                            j += 2;
                            continue;
                        }
                        closed = true;
                        j++;
                        break;
                    }
                    value += cj;
                    j++;
                }
                var next = s.charAt(j);
                if (closed && (j >= s.length || next === '\t' || next === '\n')) {
                    cell = value;
                    i = j;
                    atCellStart = false;
                    continue;
                }
                // not a quoted cell after all: read it as plain text
            }
            if (ch === '\t') {
                row.push(cell);
                cell = '';
                atCellStart = true;
            } else if (ch === '\n') {
                row.push(cell);
                rows.push(row);
                row = [];
                cell = '';
                atCellStart = true;
            } else {
                cell += ch;
                atCellStart = false;
            }
            i++;
        }
        if (cell !== '' || row.length) {
            row.push(cell);
            rows.push(row);
        }
        return rows;
    }

    /** Rows of cells -> clipboard text, quoting cells that hold a tab, a line break or a quote. */
    function formatTable(rows) {
        return rows.map(function (row) {
            return row.map(function (value) {
                var text = value === null || value === undefined ? '' : String(value);
                if (/[\t\n"]/.test(text)) {
                    return '"' + text.replace(/"/g, '""') + '"';
                }
                return text;
            }).join('\t');
        }).join('\r\n') + '\r\n';
    }

    /**
     * Where each value of a pasted table goes: its first row into the first visible row at or below the start, the
     * next into the next visible row, and so on; columns likewise skip hidden columns. Hidden rows and columns are
     * never written. Returns {cells: [{r, c, value}], rows: [the rows written]} or {error} when the sheet ends first.
     */
    function planPaste(table, start, hiddenRows, hiddenCols, maxRow, maxCol) {
        var rows = lookup(hiddenRows);
        var cols = lookup(hiddenCols);
        var lastRow = maxRow || MAX_ROWS;
        var lastCol = maxCol || MAX_COLS;
        var targetRows = [];
        for (var r = start.r; targetRows.length < table.length; r++) {
            if (r > lastRow) {
                return { error: 'not-enough-rows' };
            }
            if (!rows[r]) {
                targetRows.push(r);
            }
        }
        var width = table.reduce(function (w, row) { return Math.max(w, row.length); }, 0);
        var targetCols = [];
        for (var c = start.c; targetCols.length < width; c++) {
            if (c > lastCol) {
                return { error: 'not-enough-columns' };
            }
            if (!cols[c]) {
                targetCols.push(c);
            }
        }
        var cells = [];
        table.forEach(function (row, i) {
            row.forEach(function (value, j) {
                cells.push({ r: targetRows[i], c: targetCols[j], value: value });
            });
        });
        return { cells: cells, rows: targetRows, cols: targetCols };
    }

    /**
     * Fill down: the first visible row's cells go to every other visible row, formulas moved by the row distance.
     * `source` is [{c, value}] (value is the formula when the cell has one). Returns [{r, c, value}].
     */
    function planFill(source, sourceRow, targetRows) {
        var cells = [];
        targetRows.forEach(function (r) {
            if (r === sourceRow) {
                return;
            }
            source.forEach(function (cell) {
                cells.push({ r: r, c: cell.c, value: shiftFormula(cell.value, r - sourceRow, 0) });
            });
        });
        return cells;
    }

    return {
        MAX_ROWS: MAX_ROWS,
        MAX_COLS: MAX_COLS,
        columnNumber: columnNumber,
        columnLetters: columnLetters,
        parseArea: parseArea,
        areaAddress: areaAddress,
        visibleRuns: visibleRuns,
        visibleBlocks: visibleBlocks,
        rowsOf: rowsOf,
        colsOf: colsOf,
        shiftFormula: shiftFormula,
        parseTable: parseTable,
        formatTable: formatTable,
        planPaste: planPaste,
        planFill: planFill
    };
}));
