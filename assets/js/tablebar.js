/*!
 * 思图 · 表格浮动工具栏 tablebar.js
 * 选中表格节点后显示在画布上方：插入/删除行列、合并/拆分、水平/垂直对齐、加粗/斜体、底色/字色、首行表头、取消表格。
 */
var TableBar = (function () {
  'use strict';

  function ctx() {
    var s = App.ui.tableSel;
    if (!s) return null;
    var map = Store.currentMap();
    var node = map && map.nodes[s.nodeId];
    if (!node || !node.table) return null;
    return { mapId: map.id, node: node, t: node.table, sel: s };
  }
  function isActive() { return !!ctx(); }

  function clampSel() {
    var c = ctx();
    if (!c) { App.ui.tableSel = null; return; }
    var t = c.t, s = App.ui.tableSel;
    s.r1 = Core.clamp(s.r1, 0, t.rows - 1); s.r2 = Core.clamp(s.r2, 0, t.rows - 1);
    s.c1 = Core.clamp(s.c1, 0, t.cols - 1); s.c2 = Core.clamp(s.c2, 0, t.cols - 1);
  }

  /* 执行表格命令；arg 视命令而定 */
  function act(name, arg) {
    var c = ctx();
    if (!c) { UI.toast('请先选中一个表格单元格', 'warn'); return false; }
    var mapId = c.mapId, nodeId = c.node.id, t = c.t;
    var sel = { r1: c.sel.r1, c1: c.sel.c1, r2: c.sel.r2, c2: c.sel.c2 };
    var rg = TableOps.normRange(t, sel);
    var ok = false, msg = '', label = '';

    if (name === 'rowAbove') {
      label = '在上方插入行';
      ok = Store.tableMutate(mapId, nodeId, label, function (tt) { return TableOps.insertRow(tt, rg.r1); });
    } else if (name === 'rowBelow') {
      label = '在下方插入行';
      ok = Store.tableMutate(mapId, nodeId, label, function (tt) { return TableOps.insertRow(tt, rg.r2 + 1); });
    } else if (name === 'colLeft') {
      label = '在左侧插入列';
      ok = Store.tableMutate(mapId, nodeId, label, function (tt) { return TableOps.insertCol(tt, rg.c1); });
    } else if (name === 'colRight') {
      label = '在右侧插入列';
      ok = Store.tableMutate(mapId, nodeId, label, function (tt) { return TableOps.insertCol(tt, rg.c2 + 1); });
    } else if (name === 'delRow') {
      var nRows = rg.r2 - rg.r1 + 1;
      if (t.rows - nRows < 1) msg = '表格至少需要保留一行';
      else {
        label = '删除行';
        ok = Store.tableMutate(mapId, nodeId, label, function (tt) {
          for (var r = rg.r2; r >= rg.r1; r--) TableOps.deleteRow(tt, r);
          return true;
        });
      }
    } else if (name === 'delCol') {
      var nCols = rg.c2 - rg.c1 + 1;
      if (t.cols - nCols < 1) msg = '表格至少需要保留一列';
      else {
        label = '删除列';
        ok = Store.tableMutate(mapId, nodeId, label, function (tt) {
          for (var cc = rg.c2; cc >= rg.c1; cc--) TableOps.deleteCol(tt, cc);
          return true;
        });
      }
    } else if (name === 'merge') {
      if (rg.r1 === rg.r2 && rg.c1 === rg.c2) msg = '请先按住鼠标拖动框选多个单元格（或 Shift+点击），再点击合并';
      else if (!TableOps.canMerge(t, sel)) msg = '所选区域与已有合并单元格部分重叠，无法合并';
      else {
        label = '合并单元格';
        ok = Store.tableMutate(mapId, nodeId, label, function (tt) { return TableOps.merge(tt, sel); });
        if (ok) App.ui.tableSel = { nodeId: nodeId, r1: rg.r1, c1: rg.c1, r2: rg.r1, c2: rg.c1 };
      }
    } else if (name === 'split') {
      if (!TableOps.canSplit(t, sel)) msg = '选区内没有可拆分的合并单元格';
      else {
        label = '拆分单元格';
        ok = Store.tableMutate(mapId, nodeId, label, function (tt) { return TableOps.split(tt, sel); });
      }
    } else if (name === 'alignH' || name === 'alignV') {
      var prop = name === 'alignH' ? 'h' : 'v';
      var common = TableOps.getCommonProp(t, sel, prop);
      var next = common === arg ? null : arg;
      label = prop === 'h' ? '设置水平对齐' : '设置垂直对齐';
      ok = Store.tableMutate(mapId, nodeId, label, function (tt) { return TableOps.setProp(tt, sel, prop, next); });
    } else if (name === 'bold' || name === 'italic') {
      var cm = TableOps.getCommonProp(t, sel, name);
      var disp = selectionRunStyle(c);
      var nv;
      if (name === 'bold') {
        var curBold = (disp && !disp.mixed) ? disp.bold : (cm === true);
        nv = curBold ? false : true; // 明确写入 false，才能覆盖表头默认加粗
      } else {
        var curItalic = (disp && !disp.mixed) ? disp.italic : (cm === true);
        nv = curItalic ? null : true;
      }
      label = name === 'bold' ? '单元格加粗' : '单元格斜体';
      ok = Store.tableMutate(mapId, nodeId, label, function (tt) { return TableOps.setProp(tt, sel, name, nv); });
    } else if (name === 'mdToggle') {
      var mdC = TableOps.getCommonProp(t, sel, 'md');
      var mdN = mdC === true ? null : true;
      label = mdN ? '开启单元格 Markdown 渲染' : '关闭单元格 Markdown 渲染';
      ok = Store.tableMutate(mapId, nodeId, label, function (tt) { return TableOps.setProp(tt, sel, 'md', mdN); });
    } else if (name === 'bg') {
      label = arg ? '设置单元格底色' : '清除单元格底色';
      ok = Store.tableMutate(mapId, nodeId, label, function (tt) { return TableOps.setProp(tt, sel, 'bg', arg || null); });
    } else if (name === 'color') {
      label = arg ? '设置单元格文字颜色' : '清除单元格文字颜色';
      ok = Store.tableMutate(mapId, nodeId, label, function (tt) { return TableOps.setProp(tt, sel, 'color', arg || null); });
    } else if (name === 'fontSize') {
      var fsz = arg == null || arg === '' ? null : Number(arg);
      if (fsz != null && !(fsz >= 6 && fsz <= 96)) fsz = null;
      label = fsz ? '设置单元格字号' : '清除单元格字号';
      ok = Store.tableMutate(mapId, nodeId, label, function (tt) { return TableOps.setProp(tt, sel, 'fontSize', fsz); });
    } else if (name === 'fontFamily') {
      label = arg ? '设置单元格字体' : '清除单元格字体';
      ok = Store.tableMutate(mapId, nodeId, label, function (tt) { return TableOps.setProp(tt, sel, 'fontFamily', arg || null); });
    } else if (name === 'underline') {
      var cu = TableOps.getCommonProp(t, sel, 'underline');
      var nu = cu === true ? null : true;
      label = nu ? '单元格下划线' : '清除单元格下划线';
      ok = Store.tableMutate(mapId, nodeId, label, function (tt) { return TableOps.setProp(tt, sel, 'underline', nu); });
    } else if (name === 'listUl' || name === 'listOl') {
      var lkind = name === 'listUl' ? 'ul' : 'ol';
      var lAnchors = TableOps.anchorsIn(t, sel);
      var lAllSame = lAnchors.length > 0 && lAnchors.every(function (a) { return TableOps.cellListKind(a.cell) === lkind; });
      var lNext = lAllSame ? null : lkind;
      label = lNext ? (lkind === 'ul' ? '设置项目符号列表' : '设置编号列表') : '清除列表格式';
      ok = Store.tableMutate(mapId, nodeId, label, function (tt) { return TableOps.setCellList(tt, sel, lNext); });
    } else if (name === 'clearFormat') {
      label = '清除单元格格式';
      ok = Store.tableMutate(mapId, nodeId, label, function (tt) {
        var anchors = TableOps.anchorsIn(tt, sel);
        anchors.forEach(function (a) {
          ['bold', 'italic', 'underline', 'color', 'bg', 'fontSize', 'fontFamily', 'h', 'v'].forEach(function (k) { delete a.cell[k]; });
        });
        return anchors.length > 0;
      });
    } else if (name === 'header') {
      label = '切换首行表头';
      ok = Store.tableMutate(mapId, nodeId, label, function (tt) { tt.headerRow = tt.headerRow === false; return true; });
    } else if (name === 'removeTable') {
      ok = Store.removeTable(mapId, nodeId);
      if (ok) { App.ui.tableSel = null; App.ui.editing = null; UI.toast('已取消表格，恢复为普通节点'); }
    }
    if (msg) { UI.toast(msg, 'warn'); return false; }
    if (ok) {
      if (name === 'color' && arg && typeof App.recordRecentColor === 'function') App.recordRecentColor(arg);
      clampSel(); App.refresh();
    }
    return ok;
  }

  /* ============================== 渲染 ============================== */
  function sep() { return UI.el('span', { class: 'fsep' }); }
  function btn(iconName, text, title, handler, cls, disabled) {
    var b = UI.el('button', { class: 'fbtn' + (cls ? ' ' + cls : ''), type: 'button', title: title });
    if (iconName) b.innerHTML += UI.icon(iconName, 15);
    if (text) b.appendChild(UI.el('span', { text: text }));
    if (disabled) b.disabled = true;
    b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); handler(ev); });
    return b;
  }
  function menuBtn(iconName, text, title, onOpen) {
    var b = UI.el('button', { class: 'fbtn', type: 'button', title: title });
    b.innerHTML = UI.icon(iconName, 15);
    b.appendChild(UI.el('span', { text: text }));
    b.insertAdjacentHTML('beforeend', '<span class="caret"></span>');
    b.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      var r = b.getBoundingClientRect();
      onOpen(r.left, r.bottom + 6);
    });
    return b;
  }
  function segBtn(text, title, active, handler) {
    var b = UI.el('button', { type: 'button', title: title, text: text });
    if (active) b.className = 'active';
    b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); handler(); });
    return b;
  }
  function colorBtn(labelText, title, value, onChange) {
    var btn = UI.el('button', { type: 'button', class: 'fcolor tcolor-btn', title: title + '（点击打开调色盘，点色块立即生效）', 'data-color-anchor': '1' });
    var sw = UI.el('span', { class: 'fb-swatch', text: labelText });
    sw.style.background = value;
    /* 保留一个隐藏原生取色 input 仅用于兼容脚本调用；界面上不再弹出系统取色器 */
    var inp = UI.el('input', { type: 'color', class: 'sr-color-input', value: value, tabindex: '-1', 'aria-hidden': 'true' });
    inp.addEventListener('change', function () { onChange(inp.value); });
    btn.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      UI.pickColor(btn, {
        value: value, title: title, allowClear: false,
        onPick: function (v) { inp.value = v; sw.style.background = v; onChange(v); }
      });
    });
    btn.appendChild(sw); btn.appendChild(inp);
    return btn;
  }

  /* 计算选中单元格里所有文字的实际统一样式（字号 / 字体 / 颜色 / 加粗 / 斜体 / 下划线）；
     只有选中文字样式全部一致时才返回具体值，否则返回 { mixed: true }，用于浮动工具栏自动切换显示当前设置 */
  function colorHex(c) {
    var m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(String(c || ''));
    if (!m) return null;
    function h(n) { var v = Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16); return v.length < 2 ? '0' + v : v; }
    return '#' + h(m[1]) + h(m[2]) + h(m[3]);
  }
  function fontKeyOf(family) {
    var l = String(family || '').toLowerCase();
    if (/yahei|微软雅黑/.test(l)) return '"Microsoft YaHei","微软雅黑",sans-serif';
    if (/simsun|宋体/.test(l)) return 'SimSun,"宋体",serif';
    if (/simhei|黑体/.test(l)) return 'SimHei,"黑体",sans-serif';
    if (/kaiti|楷体/.test(l)) return 'KaiTi,"楷体",serif';
    if (/fangsong|仿宋/.test(l)) return 'FangSong,"仿宋",serif';
    if (/dengxian|等线/.test(l)) return 'DengXian,"等线",sans-serif';
    if (/consolas|menlo|monospace/.test(l)) return 'Consolas,Menlo,monospace';
    if (/georgia/.test(l)) return 'Georgia,"Times New Roman",serif';
    if (/arial|helvetica/.test(l)) return 'Arial,Helvetica,sans-serif';
    return '';
  }
  function selectionRunStyle(c) {
    try {
      var el = Renderer.nodeEl(c.node.id);
      if (!el) return null;
      var anchors = TableOps.anchorsIn(c.t, c.sel);
      var first = null, mixed = false, count = 0;
      anchors.forEach(function (a) {
        var td = el.querySelector('.mm-td[data-r="' + a.r + '"][data-c="' + a.c + '"] .mm-cell-text');
        if (!td) return;
        var walker = document.createTreeWalker(td, NodeFilter.SHOW_TEXT, null), tn;
        while ((tn = walker.nextNode())) {
          if (!tn.nodeValue || !tn.nodeValue.trim()) continue;
          var pe = tn.parentNode;
          if (!pe || pe.nodeType !== 1) continue;
          var cs = window.getComputedStyle(pe);
          if (!cs) continue;
          var st = {
            size: Math.round(parseFloat(cs.fontSize) || 0),
            fontKey: fontKeyOf(cs.fontFamily || ''),
            fontRaw: String(cs.fontFamily || '').split(',')[0].replace(/["']/g, '').trim(),
            color: colorHex(cs.color) || '#1F2937',
            bold: (parseInt(cs.fontWeight, 10) >= 600) || cs.fontWeight === 'bold',
            italic: cs.fontStyle === 'italic' || cs.fontStyle === 'oblique',
            underline: String(cs.textDecorationLine || cs.textDecoration || '').indexOf('underline') >= 0
          };
          count++;
          if (!first) first = st;
          else if (st.size !== first.size || st.fontKey !== first.fontKey || st.color !== first.color || st.bold !== first.bold || st.italic !== first.italic || st.underline !== first.underline) mixed = true;
        }
      });
      if (!first) return null;
      var out = {};
      Object.keys(first).forEach(function (k) { out[k] = first[k]; });
      out.mixed = mixed; out.count = count;
      return out;
    } catch (e) { return null; }
  }

  function render() {
    var bar = document.getElementById('table-bar');
    var c = ctx();
    /* 正在编辑文字时让位给文字格式条；正在拖拽节点时暂时隐藏 */
    if (!c || (App.ui && App.ui.editing) || (App._draggingNode)) { bar.hidden = true; if (!c) UI.clear(bar); return; }
    var t = c.t, sel = c.sel;
    var common = function (prop) { return TableOps.getCommonProp(t, sel, prop); };
    var uni = selectionRunStyle(c);
    var uniOk = !!(uni && !uni.mixed);
    UI.clear(bar);

    /* 行 / 列 */
    bar.appendChild(menuBtn('rowAdd', '行', '插入行', function (x, y) {
      UI.showMenu(x, y, [
        { label: '在上方插入行', icon: 'rowAdd', action: function () { act('rowAbove'); } },
        { label: '在下方插入行', icon: 'rowAdd', action: function () { act('rowBelow'); } }
      ]);
    }));
    bar.appendChild(menuBtn('colAdd', '列', '插入列', function (x, y) {
      UI.showMenu(x, y, [
        { label: '在左侧插入列', icon: 'colAdd', action: function () { act('colLeft'); } },
        { label: '在右侧插入列', icon: 'colAdd', action: function () { act('colRight'); } }
      ]);
    }));
    bar.appendChild(btn('rowDel', '', '删除选中行', function () { act('delRow'); }, '', t.rows <= 1));
    bar.appendChild(btn('colDel', '', '删除选中列', function () { act('delCol'); }, '', t.cols <= 1));
    bar.appendChild(sep());

    /* 合并 / 拆分 */
    var canM = TableOps.canMerge(t, sel), canS = TableOps.canSplit(t, sel);
    bar.appendChild(btn('merge', '合并', canM ? '合并选中的单元格（保留左上角样式，文字换行并入）' : '先拖动框选多个单元格', function () { act('merge'); }));
    bar.appendChild(btn('split', '拆分', canS ? '拆分选中的合并单元格' : '选区内没有合并单元格', function () { act('split'); }, '', !canS));
    bar.appendChild(sep());

    /* 水平对齐 */
    var g = UI.el('div', { class: 'fgroup' });
    g.appendChild(UI.el('span', { class: 'fsmall-label', text: '水平' }));
    [['left', '左', '左对齐'], ['center', '中', '水平居中'], ['right', '右', '右对齐']].forEach(function (it) {
      g.appendChild(segBtn(it[1], it[2], common('h') === it[0], function () { act('alignH', it[0]); }));
    });
    bar.appendChild(g);

    /* 垂直对齐 */
    g = UI.el('div', { class: 'fgroup' });
    g.appendChild(UI.el('span', { class: 'fsmall-label', text: '垂直' }));
    [['top', '上', '顶端对齐'], ['middle', '中', '垂直居中'], ['bottom', '下', '底端对齐']].forEach(function (it) {
      g.appendChild(segBtn(it[1], it[2], common('v') === it[0], function () { act('alignV', it[0]); }));
    });
    bar.appendChild(g);
    bar.appendChild(sep());

    /* 加粗 / 斜体 */
    g = UI.el('div', { class: 'fgroup' });
    var bB = segBtn('B', '加粗', uniOk ? uni.bold : (common('bold') === true), function () { act('bold'); });
    bB.style.fontWeight = '800';
    var bI = segBtn('I', '斜体', uniOk ? uni.italic : (common('italic') === true), function () { act('italic'); });
    bI.style.fontStyle = 'italic'; bI.style.fontFamily = 'Georgia, serif';
    var bU = segBtn('U', '下划线', uniOk ? uni.underline : (common('underline') === true), function () { act('underline'); });
    bU.style.textDecoration = 'underline';
    g.appendChild(bB); g.appendChild(bI); g.appendChild(bU);
    bar.appendChild(g);
    /* 项目符号 / 编号列表 */
    var listAnchors = TableOps.anchorsIn(t, sel);
    var commonList = null;
    if (listAnchors.length) {
      commonList = TableOps.cellListKind(listAnchors[0].cell);
      for (var li2 = 1; li2 < listAnchors.length; li2++) if (TableOps.cellListKind(listAnchors[li2].cell) !== commonList) { commonList = undefined; break; }
    }
    g = UI.el('div', { class: 'fgroup' });
    var bUl = segBtn('• 列表', commonList === 'ul' ? '取消项目符号列表' : '把选中单元格文字设为项目符号列表', commonList === 'ul', function () { act('listUl'); });
    var bOl = segBtn('1. 编号', commonList === 'ol' ? '取消编号列表' : '把选中单元格文字设为编号列表（每行一项）', commonList === 'ol', function () { act('listOl'); });
    bUl.style.padding = '0 6px'; bOl.style.padding = '0 6px';
    g.appendChild(bUl); g.appendChild(bOl);
    bar.appendChild(g);

    /* 单元格字体 / 字号：若选中文字字体/字号/颜色全部一致，自动切换显示实际设置 */
    var curFont = uniOk ? uni.fontKey : (common('fontFamily') || '');
    var tFontSel = UI.el('select', { class: 'tbar-sel', title: '单元格字体' });
    var fontMatched = false;
    Core.FONTS.forEach(function (f) {
      var op = UI.el('option', { value: f.v, text: f.label === '字体' ? '字体' : f.label });
      if (curFont && f.v === curFont) { op.selected = true; fontMatched = true; }
      tFontSel.appendChild(op);
    });
    if (curFont && !fontMatched) {
      var tf = UI.el('option', { value: curFont, text: uniOk ? (uni.fontRaw || '当前字体') : '当前字体' });
      tf.selected = true; tFontSel.appendChild(tf);
    }
    tFontSel.addEventListener('change', function () { act('fontFamily', tFontSel.value || null); });
    bar.appendChild(tFontSel);
    var tSizeSel = UI.el('select', { class: 'tbar-sel', title: '单元格字号' });
    var curFs = uniOk ? uni.size : common('fontSize');
    tSizeSel.appendChild(UI.el('option', { value: '', text: '字号' }));
    var sizeMatched = false;
    Core.FONT_SIZES.forEach(function (n) {
      var op = UI.el('option', { value: String(n), text: n + 'px' });
      if (curFs === n) { op.selected = true; sizeMatched = true; }
      tSizeSel.appendChild(op);
    });
    if (curFs && !sizeMatched) {
      var sf = UI.el('option', { value: String(curFs), text: curFs + 'px' });
      sf.selected = true; tSizeSel.appendChild(sf);
    }
    tSizeSel.addEventListener('change', function () { act('fontSize', tSizeSel.value || null); });
    bar.appendChild(tSizeSel);

    /* 底色 / 字色 */
    var curBg = common('bg');
    var bgVal = (typeof curBg === 'string' && /^#[0-9a-fA-F]{6}$/.test(curBg)) ? curBg : '#FFF3BF';
    bar.appendChild(colorBtn('底', '单元格底色', bgVal, function (v) { act('bg', v); }));
    if (typeof curBg === 'string' && curBg) bar.appendChild(btn('x', '', '清除单元格底色', function () { act('bg', null); }));
    var curColor = (uniOk && uni.color) ? uni.color : common('color');
    var colVal = (typeof curColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(curColor)) ? curColor : '#1F2937';
    bar.appendChild(colorBtn('字', '单元格文字颜色', colVal, function (v) { act('color', v); }));
    if (typeof curColor === 'string' && curColor) bar.appendChild(btn('x', '', '清除文字颜色', function () { act('color', null); }));
    bar.appendChild(sep());

    /* 首行表头 */
    var chkWrap = UI.el('label', { class: 'fcheck', title: '把第一行作为表头（默认加粗并带浅色底）' });
    var chk = UI.el('input', { type: 'checkbox' });
    chk.checked = t.headerRow !== false;
    chk.addEventListener('change', function () { act('header'); });
    chkWrap.appendChild(chk);
    chkWrap.appendChild(UI.el('span', { text: '表头' }));
    bar.appendChild(chkWrap);

    bar.appendChild(sep());

    /* 单元格图片 / 附件（不撑大单元格，点击角标打开） */
    bar.appendChild(btn('image', '图片', '向选中单元格添加图片（显示为 🖼 角标，不撑大单元格；点击角标预览）', function () { App.pickCellFiles('image'); }));
    bar.appendChild(btn('clip', '附件', '向选中单元格添加附件（显示为 📎 角标，不撑大单元格；点击角标下载后用本机默认软件打开）', function () { App.pickCellFiles('file'); }));

    /* 取消表格 */
    bar.appendChild(btn('table', '取消表格', '把表格节点恢复为普通节点（文字内容保留）', function () {
      UI.confirm({ title: '取消表格', message: '确定把该表格节点恢复为普通节点吗？表格中的内容将被移除（可用 Ctrl+Z 撤销）。', okText: '取消表格', danger: true }).then(function (yes) { if (yes) act('removeTable'); });
    }));

    bar.hidden = false;
  }

  return { isActive: isActive, act: act, render: render, ctx: ctx, selectionRunStyle: selectionRunStyle };
})();
