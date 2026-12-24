// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Desktiny contributors
//
// ONLYOFFICE glue: reads the open document into a plain model, hands it to VnDocChecker
// and prints the findings. All rules live in src/checker.js and are tested in Node.
(function (window) {
  "use strict";

  // Runs inside the editor. It cannot see anything declared outside this function, and a
  // failure must come back as { error } so it never looks like "the document is fine".
  function readDocument() {
    try {
    var doc = Api.GetDocument();
    var model = { sections: [], paragraphs: [] };

    // The margin getters are missing in older editors (not in 8.3.3): leave them undefined
    // and the checker reports that margins could not be checked.
    function twips(section, method) {
      return typeof section[method] === "function" ? section[method]() : undefined;
    }
    var sections = doc.GetSections();
    for (var s = 0; s < sections.length; s++) {
      model.sections.push({
        widthTw: twips(sections[s], "GetPageWidth"),
        heightTw: twips(sections[s], "GetPageHeight"),
        marginLeftTw: twips(sections[s], "GetPageMarginLeft"),
        marginTopTw: twips(sections[s], "GetPageMarginTop"),
        marginRightTw: twips(sections[s], "GetPageMarginRight"),
        marginBottomTw: twips(sections[s], "GetPageMarginBottom")
      });
    }

    function readColor(textPr) {
      // GetColor exists since 8.1, GetRGB since 9.1. Unknown stays null and is not reported.
      try {
        var color = textPr.GetColor();
        if (!color) return null;
        if (color.IsAutoColor && color.IsAutoColor()) return { auto: true };
        if (color.IsThemeColor && color.IsThemeColor()) return null;
        if (color.GetRGB) {
          var rgb = color.GetRGB();
          return { r: rgb.r, g: rgb.g, b: rgb.b };
        }
      } catch (e) { /* older editor */ }
      return null;
    }

    // GetTextPr() on a run gives only its direct formatting, so a size or font set in a
    // style reads as empty (#56). Every getter below may be missing or throw in some editor
    // versions; a missing one simply ends that branch of the lookup.
    function call(object, method, arg) {
      try {
        if (!object || typeof object[method] !== "function") return null;
        var value = arg === undefined ? object[method]() : object[method](arg);
        return value === undefined ? null : value;
      } catch (e) {
        return null;
      }
    }

    function sameStyle(a, b) {
      if (!a || !b) return false;
      if (a === b) return true;
      var name = call(a, "GetName");
      return name !== null && name === call(b, "GetName");
    }

    // Text properties of a style and the styles it is based on, nearest first. `complete` says
    // whether the chain is known to end there, so the next source (paragraph style, document
    // defaults) may fill what it leaves unset. ONLYOFFICE 10 has no ApiStyle.GetBasedOn: then
    // only the default paragraph style is known to have no base; for any other style what its
    // base would add stays unknown, and unknown is skipped rather than guessed (a guess from the
    // document defaults reported a wrong font for a style based on a Times New Roman style).
    function styleChain(style, isDefault) {
      var textPrs = [];
      for (var depth = 0; style && depth < 10; depth++) {
        var textPr = call(style, "GetTextPr");
        if (textPr) textPrs.push(textPr);
        if (typeof style.GetBasedOn !== "function") return { textPrs: textPrs, complete: isDefault === true };
        style = call(style, "GetBasedOn");
        isDefault = false;
      }
      return { textPrs: textPrs, complete: !style };
    }

    // Where a run's formatting can come from after the run itself and its character style:
    // the paragraph's style (or the default paragraph style), then the document defaults.
    function paragraphTextPrs(paragraph) {
      var defaultStyle = call(doc, "GetDefaultStyle", "paragraph");
      var own = call(call(paragraph, "GetParaPr"), "GetStyle");
      var style = own || defaultStyle;
      var chain = styleChain(style, !own || sameStyle(own, defaultStyle));
      var out = chain.textPrs;
      if (chain.complete || !style) {
        var defaults = call(doc, "GetDefaultTextPr");
        if (defaults) out.push(defaults);
      }
      return out;
    }

    function firstSize(textPrs) {
      for (var k = 0; k < textPrs.length; k++) {
        var size = call(textPrs[k], "GetFontSize");
        if (typeof size === "number" && isFinite(size) && size > 0) return size;
      }
      return null;
    }

    function firstFont(textPrs) {
      for (var k = 0; k < textPrs.length; k++) {
        var font = call(textPrs[k], "GetFontFamily");
        if (typeof font === "string" && font !== "") return font;
      }
      return null;
    }

    function readParagraph(paragraph) {
      var runs = [];
      var inherited = paragraphTextPrs(paragraph);
      for (var i = 0; i < paragraph.GetElementsCount(); i++) {
        var element = paragraph.GetElement(i);
        if (!element || element.GetClassType() !== "run") continue;
        var props = element.GetTextPr();
        var runStyle = call(props, "GetStyle") || call(element, "GetStyle");
        var chain = [props];
        if (runStyle) {
          var own = styleChain(runStyle, false);
          chain = chain.concat(own.textPrs);
          if (own.complete) chain = chain.concat(inherited);
        } else {
          chain = chain.concat(inherited);
        }
        runs.push({
          text: element.GetText({}) || "",
          fontFamily: firstFont(chain),
          sizeHp: firstSize(chain),
          bold: props.GetBold() === true,
          color: readColor(props)
        });
      }
      return { text: paragraph.GetText({}) || "", runs: runs };
    }

    for (var i = 0; i < doc.GetElementsCount(); i++) {
      var element = doc.GetElement(i);
      if (element && element.GetClassType() === "paragraph") model.paragraphs.push(readParagraph(element));
    }
    return model;
    } catch (e) {
      return { error: String(e && e.message ? e.message : e) };
    }
  }

  function language() {
    var lang = (window.Asc.plugin.info && window.Asc.plugin.info.lang) || "vi";
    return String(lang).toLowerCase().indexOf("vi") === 0 ? "vi" : "en";
  }

  var LABELS = {
    vi: { unreadable: "Không đọc được tài liệu: ", ok: "Không phát hiện lỗi thể thức.", count: "Lỗi: {e}, cảnh báo: {w}, lưu ý: {i}", at: "Đoạn {n}: ", button: "Kiểm tra lại" },
    en: { unreadable: "Could not read the document: ", ok: "No formatting problems found.", count: "Errors: {e}, warnings: {w}, notes: {i}", at: "Paragraph {n}: ", button: "Check again" }
  };

  function render(findings) {
    var lang = language();
    var labels = LABELS[lang];
    var list = document.getElementById("findings");
    var summary = document.getElementById("summary");
    var recheck = document.getElementById("recheck");
    recheck.textContent = labels.button;
    list.textContent = "";
    var counts = { error: 0, warning: 0, info: 0 };
    findings.forEach(function (item) {
      counts[item.severity] += 1;
      var li = document.createElement("li");
      li.className = item.severity;
      var prefix = item.paragraph === undefined ? "" : labels.at.replace("{n}", item.paragraph + 1);
      li.textContent = prefix + window.VnDocChecker.formatFinding(item, lang);
      list.appendChild(li);
    });
    summary.textContent = findings.length
      ? labels.count.replace("{e}", counts.error).replace("{w}", counts.warning).replace("{i}", counts.info)
      : labels.ok;
  }

  function showError(detail) {
    var labels = LABELS[language()];
    document.getElementById("findings").textContent = "";
    document.getElementById("summary").textContent = labels.unreadable + detail;
    document.getElementById("recheck").textContent = labels.button;
  }

  function run() {
    window.Asc.plugin.callCommand(readDocument, false, false, function (model) {
      if (!model || model.error) showError(model ? model.error : "no result");
      else render(window.VnDocChecker.checkDocument(model));
    });
  }

  window.Asc.plugin.init = function () {
    document.getElementById("recheck").onclick = run;
    run();
  };
  window.Asc.plugin.button = function () {
    this.executeCommand("close", "");
  };
})(window);
