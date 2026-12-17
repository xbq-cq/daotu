/*!
 * 思图 · 表格单元格操作 table.js
 * 纯函数式操作，直接修改传入的 table 对象：{ rows, cols, cells[][], headerRow }
 * cells[r][c] 为 null（被合并覆盖）或单元格对象：
 *   { text, rs, cs, h:'left'|'center'|'right', v:'top'|'middle'|'bottom', bold, italic, bg, color }
 * rs / cs 缺省即 1。
 */
var TableOps = (function () {
  'use strict';
  var COL_MIN = 30, COL_MAX = 2000, ROW_MIN = 24, ROW_MAX = 1600;

  function isCell(c) { return c && typeof c === 'object'; }
  function cloneCell(c) { return c ? JSON.parse(JSON.stringify(c)) : null; }
  function spanR(cell) { var v = parseInt(cell && cell.rs, 10); return v > 1 ? v : 1; }
  function spanC(cell) { var v = parseInt(cell && cell.cs, 10); return v > 1 ? v : 1; }

  function eachAnchor(cells, fn) {
    if (!cells) return;
    for (var r = 0; r < cells.length; r++) {
      var row = cells[r];
      if (!row) continue;
      for (var c = 0; c < row.length; c++) {
        if (isCell(row[c])) fn(row[c], r, c);
      }
    }
  }

  function normDimArray(arr, len, min, max) {
    if (!Array.isArray(arr)) return null;
    var out = [];
    for (var i = 0; i < len; i++) {
      var v = Number(arr[i]);
      out.push(isFinite(v) && v >= min && v <= max ? Math.round(v) : null);
    }
    while (out.length && out[out.length - 1] == null) out.pop();
    return out.length ? out : null;
  }
  function normPxArray(arr, len, min, max) {
    if (!Array.isArray(arr)) return null;
    var out = [];
    for (var i = 0; i < len; i++) {
      var raw = arr[i];
      if (raw == null || raw === '') { out.push(null); continue; }
      var v = Number(raw);
      out.push(isFinite(v) && v >= min && v <= max ? Math.round(v) : null);
    }
    while (out.length && out[out.length - 1] == null) out.pop();
    return out.length ? out : null;
  }

  /* 规范表格结构，修复越界跨度 */
  function normalize(t) {
    if (!t || !Array.isArray(t.cells)) return null;
    t.rows = t.cells.length;
    t.cols = 0;
    t.cells.forEach(function (row) { if (Array.isArray(row) && row.length > t.cols) t.cols = row.length; });
    if (!t.rows || !t.cols) { t.rows = Math.max(t.rows, 1); t.cols = Math.max(t.cols, 1); }
    for (var r = 0; r < t.rows; r++) {
      if (!Array.isArray(t.cells[r])) t.cells[r] = [];
      for (var c = 0; c < t.cols; c++) {
        var cell = t.cells[r][c];
        if (cell == null) { t.cells[r][c] = null; continue; }
        if (typeof cell === 'string') { cell = { text: cell }; t.cells[r][c] = cell; }
        if (typeof cell !== 'object') { t.cells[r][c] = null; continue; }
        cell.text = cell.text == null ? '' : String(cell.text);
        if (cell.html != null && typeof cell.html !== 'string') delete cell.html;
        if (cell.html === '') delete cell.html;
        if (cell.attachments && !Array.isArray(cell.attachments)) delete cell.attachments;
        if (Array.isArray(cell.attachments)) {
          cell.attachments = cell.attachments.filter(function (a) { return a && typeof a === 'object' && a.dataUrl; });
          if (!cell.attachments.length) delete cell.attachments;
        }
        if (cell.italic != null) cell.italic = !!cell.italic;
        if (cell.underline != null) { cell.underline = !!cell.underline; if (!cell.underline) delete cell.underline; }
        if (cell.fontSize != null) { var fsN = Number(cell.fontSize); if (fsN >= 6 && fsN <= 96) cell.fontSize = fsN; else delete cell.fontSize; }
        if (cell.fontFamily != null && (typeof cell.fontFamily !== 'string' || !cell.fontFamily)) delete cell.fontFamily;
        if (cell.md != null) { if (cell.md) cell.md = true; else delete cell.md; }
        var rs = parseInt(cell.rs, 10), cs = parseInt(cell.cs, 10);
        rs = Math.max(1, Math.min(rs > 1 ? rs : 1, t.rows - r));
        cs = Math.max(1, Math.min(cs > 1 ? cs : 1, t.cols - c));
        if (rs > 1) cell.rs = rs; else delete cell.rs;
        if (cs > 1) cell.cs = cs; else delete cell.cs;
      }
    }
    /* 清理超出边界的覆盖与非法重叠（行优先，先到先得） */
    for (var rr = 0; rr < t.rows; rr++) {
      for (var cc = 0; cc < t.cols; cc++) {
        var a = t.cells[rr][cc];
        if (!isCell(a)) { t.cells[rr][cc] = null; continue; }
        var rspan = spanR(a), cspan = spanC(a);
        for (var i = rr; i < rr + rspan; i++) {
          for (var j = cc; j < cc + cspan; j++) {
            if (i === rr && j === cc) continue;
            t.cells[i][j] = null;
          }
        }
      }
    }
    t.headerRow = t.headerRow !== false;
    /* 手动调整的列宽 / 行高（px，可为稀疏数组；尾部未设置项省略） */
    var cw = normPxArray(t.colWidths, t.cols, COL_MIN, COL_MAX);
    if (cw) t.colWidths = cw; else delete t.colWidths;
    var rh = normPxArray(t.rowHeights, t.rows, ROW_MIN, ROW_MAX);
    if (rh) t.rowHeights = rh; else delete t.rowHeights;
    return t;
  }

  /* 找到覆盖 (r,c) 的锚点单元格 {r,c,cell} */
  function anchorAt(t, r, c) {
    if (!t || r < 0 || c < 0 || r >= t.rows || c >= t.cols) return null;
    for (var rr = r; rr >= 0; rr--) {
      for (var cc = c; cc >= 0; cc--) {
        var cell = t.cells[rr] && t.cells[rr][cc];
        if (isCell(cell) && rr + spanR(cell) > r && cc + spanC(cell) > c) return { r: rr, c: cc, cell: cell };
      }
    }
    return null;
  }

  function normRange(t, sel) {
    var r1 = Math.min(sel.r1, sel.r2), r2 = Math.max(sel.r1, sel.r2);
    var c1 = Math.min(sel.c1, sel.c2), c2 = Math.max(sel.c1, sel.c2);
    r1 = Math.max(0, Math.min(r1, t.rows - 1)); r2 = Math.max(0, Math.min(r2, t.rows - 1));
    c1 = Math.max(0, Math.min(c1, t.cols - 1)); c2 = Math.max(0, Math.min(c2, t.cols - 1));
    return { r1: r1, r2: r2, c1: c1, c2: c2 };
  }

  function anchorsIn(t, sel) {
    var rg = normRange(t, sel), seen = {}, out = [];
    for (var r = rg.r1; r <= rg.r2; r++) {
      for (var c = rg.c1; c <= rg.c2; c++) {
        var a = anchorAt(t, r, c);
        if (!a) continue;
        var key = a.r + ',' + a.c;
        if (!seen[key]) { seen[key] = 1; out.push(a); }
      }
    }
    out.sort(function (x, y) { return x.r - y.r || x.c - y.c; });
    return out;
  }

  function rangeSize(sel) {
    var r1 = Math.min(sel.r1, sel.r2), r2 = Math.max(sel.r1, sel.r2);
    var c1 = Math.min(sel.c1, sel.c2), c2 = Math.max(sel.c1, sel.c2);
    return { rows: r2 - r1 + 1, cols: c2 - c1 + 1, r1: r1, r2: r2, c1: c1, c2: c2 };
  }

  function canMerge(t, sel) {
    var sz = rangeSize(sel);
    if (sz.rows === 1 && sz.cols === 1) return false;
    var anchors = anchorsIn(t, sel);
    if (!anchors.length) return false;
    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i], cell = a.cell;
      if (a.r < sz.r1 || a.r + spanR(cell) - 1 > sz.r2 || a.c < sz.c1 || a.c + spanC(cell) - 1 > sz.c2) return false;
    }
    return true;
  }

  /* 合并：保留左上角单元格样式；所有单元格的文字按行优先换行合并，不丢内容 */
  function merge(t, sel) {
    if (!canMerge(t, sel)) return false;
    var sz = rangeSize(sel);
    var anchors = anchorsIn(t, sel);
    var texts = [], htmls = [], atts = [], anyHtml = false, seenAtt = {};
    anchors.forEach(function (a) {
      var txt = (a.cell.text || '').replace(/\s+$/, '');
      if (txt !== '') { texts.push(txt); }
      if (a.cell.html) {
        anyHtml = true;
        var raw = String(a.cell.html).replace(/(\s*<br\s*\/?>)+$/i, '');
        if (raw) htmls.push(raw);
      } else if (txt !== '') htmls.push(txt.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>'));
      (a.cell.attachments || []).forEach(function (att) {
        if (att && !seenAtt[att.id]) { seenAtt[att.id] = 1; atts.push(att); }
      });
    });
    var topLeft = anchorAt(t, sz.r1, sz.c1);
    var base = cloneCell(topLeft ? topLeft.cell : anchors[0].cell) || { text: '' };
    base.text = texts.join('\n');
    if (anyHtml) base.html = htmls.join('<br>'); else delete base.html;
    if (atts.length) base.attachments = atts; else delete base.attachments;
    var rows = sz.rows, cols = sz.cols;
    if (rows > 1) base.rs = rows; else delete base.rs;
    if (cols > 1) base.cs = cols; else delete base.cs;
    for (var r = sz.r1; r <= sz.r2; r++) {
      for (var c = sz.c1; c <= sz.c2; c++) t.cells[r][c] = null;
    }
    t.cells[sz.r1][sz.c1] = base;
    return true;
  }

  function canSplit(t, sel) {
    var a = anchorAt(t, sel.r1, sel.c1) || anchorAt(t, sel.r2, sel.c2);
    return !!(a && (spanR(a.cell) > 1 || spanC(a.cell) > 1));
  }

  /* 拆分：恢复锚点范围内的普通单元格，文字保留在左上角 */
  function split(t, sel) {
    var a = anchorAt(t, sel.r1, sel.c1) || anchorAt(t, sel.r2, sel.c2);
    if (!a || (spanR(a.cell) === 1 && spanC(a.cell) === 1)) return false;
    var rs = spanR(a.cell), cs = spanC(a.cell);
    var base = cloneCell(a.cell);
    delete base.rs; delete base.cs;
    for (var r = a.r; r < a.r + rs; r++) {
      for (var c = a.c; c < a.c + cs; c++) {
        t.cells[r][c] = (r === a.r && c === a.c) ? base : { text: '' };
      }
    }
    return true;
  }

  /* 在 line 行之前插入一行（line = 0..rows） */
  function insertRow(t, line) {
    line = Math.max(0, Math.min(line, t.rows));
    var newRow = [];
    for (var c = 0; c < t.cols; c++) newRow.push({ text: '' });
    eachAnchor(t.cells, function (cell, r, cc) {
      var rs = spanR(cell), cs = spanC(cell);
      if (r < line && r + rs > line) {
        cell.rs = rs + 1;
        for (var k = cc; k < cc + cs; k++) newRow[k] = null;
      }
    });
    t.cells.splice(line, 0, newRow);
    t.rows += 1;
    if (Array.isArray(t.rowHeights)) {
      var rh = t.rowHeights.slice();
      while (rh.length < line) rh.push(null);
      rh.splice(Math.min(line, rh.length), 0, null);
      t.rowHeights = rh;
      t.rowHeights = normPxArray(t.rowHeights, t.rows, ROW_MIN, ROW_MAX) || [];
    }
    return true;
  }

  /* 在 line 列之前插入一列（line = 0..cols） */
  function insertCol(t, line) {
    line = Math.max(0, Math.min(line, t.cols));
    var cross = [];
    eachAnchor(t.cells, function (cell, r, c) {
      var cs = spanC(cell), rs = spanR(cell);
      if (c < line && c + cs > line) {
        cell.cs = cs + 1;
        cross.push({ r: r, r2: r + rs });
      }
    });
    for (var r = 0; r < t.rows; r++) {
      var covered = false;
      for (var i = 0; i < cross.length; i++) if (r >= cross[i].r && r < cross[i].r2) { covered = true; break; }
      t.cells[r].splice(line, 0, covered ? null : { text: '' });
    }
    t.cols += 1;
    if (Array.isArray(t.colWidths)) {
      var cw = t.colWidths.slice();
      while (cw.length < line) cw.push(null);
      cw.splice(Math.min(line, cw.length), 0, null);
      t.colWidths = normPxArray(cw, t.cols, COL_MIN, COL_MAX) || [];
    }
    return true;
  }

  function deleteRow(t, idx) {
    if (t.rows <= 1 || idx < 0 || idx >= t.rows) return false;
    var acts = [];
    eachAnchor(t.cells, function (cell, r, c) {
      var rs = spanR(cell);
      if (r < idx && r + rs > idx) {
        if (rs - 1 > 1) cell.rs = rs - 1; else delete cell.rs;
      } else if (r === idx && rs > 1) {
        acts.push({ cell: cell, c: c });
      }
    });
    acts.forEach(function (a) {
      var next = t.cells[idx + 1];
      if (!next) return;
      var cs = spanC(a.cell);
      for (var k = a.c; k < a.c + cs; k++) next[k] = null;
      next[a.c] = a.cell;
      var rs = spanR(a.cell);
      if (rs - 1 > 1) a.cell.rs = rs - 1; else delete a.cell.rs;
    });
    t.cells.splice(idx, 1);
    t.rows -= 1;
    if (Array.isArray(t.rowHeights)) {
      var rh = t.rowHeights.slice();
      rh.splice(idx, 1);
      t.rowHeights = normPxArray(rh, t.rows, ROW_MIN, ROW_MAX) || [];
    }
    return true;
  }

  function deleteCol(t, idx) {
    if (t.cols <= 1 || idx < 0 || idx >= t.cols) return false;
    var acts = [];
    eachAnchor(t.cells, function (cell, r, c) {
      var cs = spanC(cell), rs = spanR(cell);
      if (c < idx && c + cs > idx) {
        if (cs - 1 > 1) cell.cs = cs - 1; else delete cell.cs;
      } else if (c === idx && cs > 1) {
        acts.push({ cell: cell, r: r, rs: rs });
      }
    });
    acts.forEach(function (a) {
      for (var rr = a.r; rr < a.r + a.rs; rr++) {
        if (!t.cells[rr]) continue;
        t.cells[rr][idx + 1] = (rr === a.r) ? a.cell : null;
      }
      var cs = spanC(a.cell);
      if (cs - 1 > 1) a.cell.cs = cs - 1; else delete a.cell.cs;
    });
    for (var r = 0; r < t.rows; r++) t.cells[r].splice(idx, 1);
    t.cols -= 1;
    if (Array.isArray(t.colWidths)) {
      var cw = t.colWidths.slice();
      cw.splice(idx, 1);
      t.colWidths = normPxArray(cw, t.cols, COL_MIN, COL_MAX) || [];
    }
    return true;
  }

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  /* 手动设置整组列宽 / 行高（px 数组；null/0 清除）；返回是否写入 */
  function setColWidths(t, arr) {
    var cw = normPxArray(arr, t.cols, COL_MIN, COL_MAX);
    if (cw) t.colWidths = cw; else delete t.colWidths;
    return true;
  }
  function setRowHeights(t, arr) {
    var rh = normPxArray(arr, t.rows, ROW_MIN, ROW_MAX);
    if (rh) t.rowHeights = rh; else delete t.rowHeights;
    return true;
  }
  /* 单元格项目符号 / 编号列表：kind='ul'|'ol'|null（null 清除列表，恢复多行文本）
     关键：切换列表/取消列表时保留单元格里已有的富文本格式（颜色、字号、加粗、字体等 span） */
  function cellListKind(cell) {
    if (!cell || !cell.html) return null;
    var m = /^\s*<(ul|ol)[\s>]/i.exec(String(cell.html));
    return m ? m[1].toLowerCase() : null;
  }
  /* 把单元格现有内容拆成多行「行内 HTML」（保留 span/b/i/u 等标签）；空行用 '' 表示 */
  function cellRichLines(cell) {
    var html = cell && cell.html ? String(cell.html).replace(/\r/g, '') : '';
    if (!html) {
      var txt = String(cell && cell.text != null ? cell.text : '').replace(/\r/g, '');
      var ls = txt.split('\n');
      while (ls.length > 1 && ls[ls.length - 1] === '') ls.pop();
      return ls.map(escHtml);
    }
    if (typeof document === 'undefined') {
      /* Node 环境后备：仅处理简单的 <br> 分行，并保留原标签 */
      var m = /^\s*<(ul|ol)[^>]*>([\s\S]*)<\/\1>\s*$/i.exec(html);
      if (m) {
        var items = [], re = /<li[^>]*>([\s\S]*?)<\/li>/gi, mm;
        while ((mm = re.exec(m[2]))) items.push(mm[1]);
        return items.length ? items : [''];
      }
      var parts = html.split(/<br\s*\/?>/i);
      while (parts.length > 1 && String(parts[parts.length - 1]).trim() === '') parts.pop();
      return parts;
    }
    var host = document.createElement('div');
    host.innerHTML = html;
    var els = Array.prototype.slice.call(host.childNodes).filter(function (n) { return n.nodeType === 1 || (n.nodeType === 3 && n.nodeValue.trim() !== ''); });
    if (els.length === 1 && els[0].nodeType === 1 && /^(UL|OL)$/i.test(els[0].tagName)) {
      var items2 = [];
      Array.prototype.forEach.call(els[0].children, function (li) {
        if (li.tagName && li.tagName.toUpperCase() === 'LI') items2.push(li.innerHTML || '');
      });
      if (!items2.length) items2.push('');
      return items2;
    }
    var lines = [document.createDocumentFragment()];
    function curFrag() { return lines[lines.length - 1]; }
    function newLine() { lines.push(document.createDocumentFragment()); }
    function walk(node) {
      Array.prototype.forEach.call(node.childNodes, function (n) {
        if (n.nodeType === 3) {
          var parts2 = String(n.nodeValue).split('\n');
          parts2.forEach(function (part, i) {
            if (i) newLine();
            if (part) curFrag().appendChild(document.createTextNode(part));
          });
        } else if (n.nodeType === 1) {
          var tag = n.tagName.toUpperCase();
          if (tag === 'BR') newLine();
          else if (tag === 'DIV' || tag === 'P') {
            if (curFrag().childNodes.length) newLine();
            walk(n);
            if (curFrag().childNodes.length) newLine();
          } else if (tag === 'UL' || tag === 'OL') {
            if (curFrag().childNodes.length) newLine();
            Array.prototype.forEach.call(n.children, function (li2) {
              if (li2.tagName && li2.tagName.toUpperCase() === 'LI') {
                if (curFrag().childNodes.length) newLine();
                walk(li2);
                newLine();
              }
            });
          } else {
            curFrag().appendChild(n.cloneNode(true));
          }
        }
      });
    }
    walk(host);
    var out = lines.map(function (f) { var d = document.createElement('div'); d.appendChild(f); return d.innerHTML; });
    while (out.length > 1 && out[out.length - 1] === '') out.pop();
    return out;
  }
  function sanitizeLineHtml(html) {
    if (!html) return '';
    /* Node 环境没有 DOM：sanitizeRich 会退化为去标签，这里直接保留行内标签（浏览器中再统一清洗） */
    if (typeof document === 'undefined') return html;
    if (typeof Core !== 'undefined' && Core && typeof Core.sanitizeRich === 'function') {
      try { return Core.sanitizeRich(html); } catch (e) { /* ignore */ }
    }
    return html;
  }
  function hasInlineMarkup(html) { return /<(span|b|strong|i|em|u|font|sup|sub|code)\b[^>]*>/i.test(String(html || '')); }
  function setCellList(t, sel, kind) {
    var anchors = anchorsIn(t, sel);
    anchors.forEach(function (a) {
      var cell = a.cell;
      var curKind = cellListKind(cell);
      if (!kind) {
        /* 清除列表：只有当前确实是列表才拆开；保留每项的行内富文本格式 */
        if (!curKind) return;
        var itemsOff = cellRichLines(cell).map(sanitizeLineHtml);
        var joined = itemsOff.join('<br>');
        if (hasInlineMarkup(joined)) cell.html = joined; else delete cell.html;
        return;
      }
      var k = kind === 'ol' ? 'ol' : 'ul';
      var items = cellRichLines(cell).map(function (line) {
        line = sanitizeLineHtml(line);
        return '<li>' + (String(line).trim() === '' ? '&nbsp;' : line) + '</li>';
      });
      if (!items.length) items = ['<li>&nbsp;</li>'];
      cell.html = '<' + k + '>' + items.join('') + '</' + k + '>';
    });
    return anchors.length > 0;
  }
  function setCellText(t, r, c, text, html) {
    var a = anchorAt(t, r, c);
    if (!a) return false;
    a.cell.text = String(text == null ? '' : text);
    if (html) a.cell.html = String(html); else delete a.cell.html;
    return true;
  }

  /* 单元格附加图片 / 附件（不影响单元格尺寸，渲染为角标） */
  function addAttachment(t, r, c, att) {
    var a = anchorAt(t, r, c);
    if (!a || !att) return false;
    if (!Array.isArray(a.cell.attachments)) a.cell.attachments = [];
    a.cell.attachments.push(att);
    return true;
  }
  function removeAttachment(t, r, c, attId) {
    var a = anchorAt(t, r, c);
    if (!a || !Array.isArray(a.cell.attachments)) return false;
    var len = a.cell.attachments.length;
    a.cell.attachments = a.cell.attachments.filter(function (x) { return x.id !== attId; });
    if (!a.cell.attachments.length) delete a.cell.attachments;
    return a.cell.attachments ? a.cell.attachments.length !== len : len > 0;
  }

  /* prop: h | v | bold | italic | bg | color ；value 为 null 或空串时清除 */
  function setProp(t, sel, prop, value) {
    var anchors = anchorsIn(t, sel);
    anchors.forEach(function (a) {
      if (value == null || value === '') delete a.cell[prop];
      else a.cell[prop] = value;
    });
    return anchors.length > 0;
  }

  /* 读取选区统一属性：全部相同则返回该值，否则 undefined；空选区返回 null */
  function getCommonProp(t, sel, prop) {
    var anchors = anchorsIn(t, sel);
    if (!anchors.length) return null;
    var v = anchors[0].cell[prop];
    for (var i = 1; i < anchors.length; i++) {
      if (anchors[i].cell[prop] !== v) return undefined;
    }
    return v;
  }

  function clone(t) { return t ? JSON.parse(JSON.stringify(t)) : null; }

  function textGrid(t) {
    var rowsOut = [];
    for (var r = 0; r < t.rows; r++) {
      var line = [];
      for (var c = 0; c < t.cols; c++) {
        var cell = t.cells[r][c];
        line.push(isCell(cell) ? (cell.text || '').replace(/\n/g, ' ') : '');
      }
      rowsOut.push(line.join(' | '));
    }
    return rowsOut;
  }

  return {
    spanR: spanR, spanC: spanC,
    normalize: normalize, anchorAt: anchorAt, normRange: normRange, anchorsIn: anchorsIn, rangeSize: rangeSize,
    addAttachment: addAttachment, removeAttachment: removeAttachment,
    canMerge: canMerge, merge: merge, canSplit: canSplit, split: split,
    insertRow: insertRow, insertCol: insertCol, deleteRow: deleteRow, deleteCol: deleteCol,
    COL_MIN: COL_MIN, COL_MAX: COL_MAX, ROW_MIN: ROW_MIN, ROW_MAX: ROW_MAX,
    setColWidths: setColWidths, setRowHeights: setRowHeights,
    cellListKind: cellListKind, setCellList: setCellList,
    setCellText: setCellText, setProp: setProp, getCommonProp: getCommonProp, clone: clone, textGrid: textGrid
  };
})();
if (typeof window !== 'undefined') { window.TableOps = TableOps; }
if (typeof module !== 'undefined' && module.exports) { module.exports = TableOps; }
