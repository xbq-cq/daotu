/*!
 * 思图 · 横向视图 horizview.js
 * 「横向查看模式」：嵌套表格 / 合并单元格
 *   - 第一列 = 一级节点（root 的直接子节点），用 rowspan 跨多行；
 *   - 第二列 = 二级节点（可以有多个单元格，各占自己的行 / 合并行）；
 *   - 第三列及以后 = 三级、四级… 节点，同理逐列展开；
 *   - 每一行最终对应一个叶子节点；折叠某个节点时该单元格收缩为 1 行。
 * 单击选中、双击/F2 编辑文字、右键节点菜单；表格节点在单元格内联只读小表格。
 */
var HorizView = (function () {
  'use strict';

  function map() { return Store.currentMap(); }
  function collapsedMap() {
    var ui = App.ui;
    if (!ui.horizCollapsed) ui.horizCollapsed = {};
    return ui.horizCollapsed;
  }
  function marksOf(n) {
    if (typeof OutlineView !== 'undefined' && OutlineView.marksOf) return OutlineView.marksOf(n);
    var m = [];
    if (n.table) m.push('▦');
    if (n.linkNodeId) m.push('↪');
    if (n.image) m.push('🖼');
    if (n.comments && n.comments.length) m.push('💬' + (n.comments.length > 1 ? n.comments.length : ''));
    if (n.attachments && n.attachments.length) m.push('📎' + (n.attachments.length > 1 ? n.attachments.length : ''));
    return m;
  }
  function safeColor(v, fb) {
    if (typeof v === 'string') {
      var s = v.trim();
      if (/^(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,\s%]+\)|[a-zA-Z]{3,20})$/.test(s)) return s;
    }
    return fb;
  }

  function buildMiniTable(m, nodeId, t) {
    if (typeof ViewCommon !== 'undefined' && ViewCommon.buildEditableTable) {
      var wrap = ViewCommon.buildEditableTable(m, nodeId, t, { wrapClass: 'hv-table-wrap', tableClass: 'hv-mini-table', thClass: 'hv-th' });
      return wrap;
    }
    var wrap2 = document.createElement('div');
    wrap2.className = 'hv-table-wrap';
    return wrap2;
  }

  function selectNode(id) {
    var ui = App.ui;
    if (ui.editing && ui.editing.type === 'horiz' && ui.editing.id === id) return;
    if (ui.selection.length === 1 && ui.selection[0] === id && ui.inspectorTab === 'node') return;
    ui.selection = [id]; ui.summaryId = null; ui.relId = null; ui.tableSel = null; ui.inspectorTab = 'node';
    App.refresh();
  }

  /* 当前节点可见的子节点（折叠时为空） */
  function visibleKids(m, id) {
    var n = m.nodes[id];
    if (!n) return [];
    var all = (n.children || []).filter(function (k) { return !!m.nodes[k]; });
    if (!all.length) return [];
    if (collapsedMap()[id]) return [];
    return all;
  }
  function rawKids(m, id) {
    var n = m.nodes[id];
    if (!n) return [];
    return (n.children || []).filter(function (k) { return !!m.nodes[k]; });
  }
  function maxDepthOf(m, id, depth) {
    var ks = visibleKids(m, id);
    if (!ks.length) return depth;
    var mx = depth;
    ks.forEach(function (k) { var d = maxDepthOf(m, k, depth + 1); if (d > mx) mx = d; });
    return mx;
  }
  function rowSpanOf(m, id) {
    var ks = visibleKids(m, id);
    if (!ks.length) return 1;
    var s = 0;
    ks.forEach(function (k) { s += rowSpanOf(m, k); });
    return s;
  }

  function buildCell(m, id, depth, span, maxDepth) {
    var n = m.nodes[id];
    var col = collapsedMap();
    var allKids = rawKids(m, id);
    var kids = visibleKids(m, id);
    var collapsed = !!col[id] && allKids.length > 0;
    var td = document.createElement('td');
    td.className = 'hv-cell hv-d' + Math.min(depth, 4) + (depth === 0 ? ' hv-cell-l1' : '') + (depth === 1 ? ' hv-cell-l2' : '') + (n.table ? ' hv-has-table' : '');
    td.rowSpan = span;
    td.dataset.id = id;
    var inner = UI.el('div', { class: 'hv-cell-in', title: '单击选中 · 双击编辑文字 · 右键更多' });
    if (allKids.length) {
      var caret = UI.el('button', { type: 'button', class: 'hv-caret' + (collapsed ? ' collapsed' : ''), title: collapsed ? '展开下级（' + allKids.length + ' 个）' : '折叠下级', html: UI.icon('chevDown', 11) });
      caret.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); col[id] = !col[id]; App.refresh(); });
      inner.appendChild(caret);
    }
    var raw = n.text == null ? '' : String(n.text);
    var text = UI.el('span', { class: 'hv-text' + (raw || n.textHtml ? '' : ' empty') });
    if (n.textHtml) text.innerHTML = Core.sanitizeRich(n.textHtml);
    else text.textContent = raw || (n.table ? '▦ 表格' : '（空节点）');
    inner.appendChild(text);
    var marksEl = null;
    if (typeof ViewCommon !== 'undefined' && ViewCommon.nodeBadges) {
      marksEl = ViewCommon.nodeBadges(m, n);
      if (marksEl) marksEl.classList.add('hv-marks');
    }
    if (!marksEl) {
      var marks = marksOf(n);
      if (marks.length) marksEl = UI.el('span', { class: 'hv-marks', text: marks.join(' ') });
    }
    if (marksEl) inner.appendChild(marksEl);
    if (collapsed) inner.appendChild(UI.el('span', { class: 'hv-collapsed-tag', text: '＋' + allKids.length }));
    inner.addEventListener('click', function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest('.hv-caret, .vb-badge, .view-badges')) return;
      selectNode(id);
    });
    inner.addEventListener('dblclick', function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest('.hv-caret, .vb-badge, .view-badges')) return;
      ev.preventDefault(); ev.stopPropagation();
      startEdit(id);
    });
    inner.addEventListener('contextmenu', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      App.ui.selection = [id]; App.ui.inspectorTab = 'node'; App.refresh();
      App.showNodeMenu(ev.clientX, ev.clientY, id);
    });
    td.appendChild(inner);
    if (n.table) {
      var tw = buildMiniTable(m, id, n.table);
      tw.style.marginLeft = '0';
      td.appendChild(tw);
    }
    /* 叶子行：右侧补空白单元格，保持表格列线完整 */
    if (!kids.length && depth + 1 < maxDepth) {
      td.dataset.leaf = '1';
    }
    return td;
  }

  function render() {
    var host = document.getElementById('horiz-body');
    if (!host) return;
    var m = map();
    UI.clear(host);
    var titleEl = document.getElementById('hv-map-title');
    var cntEl = document.getElementById('hv-count');
    if (!m) { if (titleEl) titleEl.textContent = ''; if (cntEl) cntEl.textContent = ''; return; }
    if (titleEl) titleEl.textContent = '《' + (m.title || '未命名导图') + '》';
    var idx = Core.nodeIndex(m);
    if (cntEl) cntEl.textContent = '共 ' + idx.order.length + ' 个节点';
    if (typeof ViewCommon !== 'undefined' && ViewCommon.headerUpButton) ViewCommon.headerUpButton('hv-up', m);

    var root = m.nodes[m.rootId];
    if (!root) return;
    var sheet = UI.el('div', { class: 'hv-sheet' });
    /* 页首：根节点 */
    var head = UI.el('div', { class: 'hv-root', 'data-id': m.rootId });
    var headTx = UI.el('span', { class: 'hv-root-text' });
    if (root.textHtml) headTx.innerHTML = Core.sanitizeRich(root.textHtml); else headTx.textContent = root.text || m.title || '中心主题';
    head.appendChild(headTx);
    var rBadges = (typeof ViewCommon !== 'undefined' && ViewCommon.nodeBadges) ? ViewCommon.nodeBadges(m, root) : null;
    if (rBadges) { rBadges.classList.add('hv-marks'); head.appendChild(rBadges); }
    else {
      var rmarks = marksOf(root);
      if (rmarks.length) head.appendChild(UI.el('span', { class: 'hv-marks', text: rmarks.join(' ') }));
    }
    head.addEventListener('click', function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest('.vb-badge, .view-badges')) return;
      selectNode(m.rootId);
    });
    head.addEventListener('dblclick', function (ev) { if (ev.target && ev.target.closest && ev.target.closest('.vb-badge, .view-badges')) return; ev.preventDefault(); startEdit(m.rootId); });
    head.addEventListener('contextmenu', function (ev) { ev.preventDefault(); App.ui.selection = [m.rootId]; App.refresh(); App.showNodeMenu(ev.clientX, ev.clientY, m.rootId); });
    sheet.appendChild(head);

    var sections = rawKids(m, m.rootId);
    if (!sections.length) {
      sheet.appendChild(UI.el('div', { class: 'hv-empty', text: '当前导图根节点下还没有分支。切回「思维导图」视图添加子节点后，这里会按分支生成嵌套表格。' }));
      host.appendChild(sheet);
      return;
    }
    /* 计算可见层级列数：一级节点为第 0 列 */
    var maxDepth = 0;
    sections.forEach(function (sid) { var d = maxDepthOf(m, sid, 0); if (d > maxDepth) maxDepth = d; });
    var cols = maxDepth + 1;

    var tb = document.createElement('table');
    tb.className = 'hv-grid';
    /* 列多时保持列宽并出现横向滚动条（第一列 156px，其余列至少 190px） */
    tb.style.width = (156 + Math.max(0, cols - 1) * 190) + 'px';
    tb.style.minWidth = '100%';
    var cg = document.createElement('colgroup');
    for (var ci = 0; ci < cols; ci++) {
      var cEl = document.createElement('col');
      cEl.className = ci === 0 ? 'hv-col-first' : 'hv-col-rest';
      cg.appendChild(cEl);
    }
    tb.appendChild(cg);
    var tbody = document.createElement('tbody');
    tbody.className = 'hv-tbody';
    tb.appendChild(tbody);

    var curTr = null;
    function newRow() {
      curTr = document.createElement('tr');
      tbody.appendChild(curTr);
      return curTr;
    }
    function padEmpty(fromDepth) {
      for (var d = fromDepth; d < cols; d++) {
        var empty = document.createElement('td');
        empty.className = 'hv-cell hv-cell-empty';
        curTr.appendChild(empty);
      }
    }
    /* 递归发射单元格：单元格使用 rowSpan 覆盖其所有叶子行 */
    function emit(id, depth) {
      var span = rowSpanOf(m, id);
      var kids = visibleKids(m, id);
      var td = buildCell(m, id, depth, span, cols);
      curTr.appendChild(td);
      if (!kids.length) {
        padEmpty(depth + 1);
        return;
      }
      kids.forEach(function (kid, i) {
        if (i > 0) newRow();
        emit(kid, depth + 1);
      });
    }
    sections.forEach(function (sid, i) {
      newRow();
      emit(sid, 0);
    });
    sheet.appendChild(tb);
    host.appendChild(sheet);
  }

  function itemEl(id) {
    var host = document.getElementById('horiz-body');
    if (!host) return null;
    var list = host.querySelectorAll('td.hv-cell[data-id]');
    for (var i = 0; i < list.length; i++) if (list[i].dataset.id === id) return list[i];
    return null;
  }

  function startEdit(id) {
    var m = map();
    var node = m && m.nodes[id];
    if (!node) return;
    if (App.ui.viewMode !== 'horiz') return;
    if (App.ui.editing) App.commitActiveEdit();
    App.ui.selection = [id]; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
    App.refresh();
    var cell = itemEl(id);
    var host = cell && cell.querySelector('.hv-text');
    if (!host) { App.ui.editing = null; return; }
    host.textContent = node.text || '';
    host.setAttribute('contenteditable', 'true');
    host.spellcheck = false;
    host.classList.add('hv-editing');
    try { host.focus(); } catch (e) { /* ignore */ }
    try {
      var range = document.createRange();
      range.selectNodeContents(host); range.collapse(false);
      var sl = window.getSelection(); sl.removeAllRanges(); sl.addRange(range);
    } catch (e) { /* ignore */ }
    var finished = false;
    function commit(save) {
      if (finished) return;
      finished = true;
      if (App.ui.editing && App.ui.editing.host === host) App.ui.editing = null;
      host.removeAttribute('contenteditable');
      host.classList.remove('hv-editing');
      var val = (host.innerText != null ? host.innerText : host.textContent).replace(/\r/g, '').replace(/\n+$/, '');
      if (save) {
        var cur = Store.currentMap();
        var cn = cur && cur.nodes[id];
        if (cn && val !== (cn.text || '')) Store.updateNode(cur.id, id, { text: val, textHtml: null }, '修改文字');
      }
      App.refresh();
    }
    App.ui.editing = { type: 'horiz', id: id, host: host, commit: commit };
    host.addEventListener('keydown', function (ev) {
      ev.stopPropagation();
      if (ev.key === 'Escape') { ev.preventDefault(); commit(false); }
      else if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); commit(true); }
    });
    host.addEventListener('blur', function () { commit(true); });
    host.addEventListener('paste', function (ev) {
      ev.preventDefault();
      var text = (ev.clipboardData || window.clipboardData).getData('text/plain') || '';
      try { document.execCommand('insertText', false, text.replace(/\r?\n/g, ' ')); } catch (e) { host.textContent += text; }
    });
  }

  function toggleCollapse(id) {
    var m = map();
    if (!m || !m.nodes[id]) return;
    var n = m.nodes[id];
    if (!(n.children && n.children.length)) return;
    var col = collapsedMap();
    col[id] = !col[id];
    App.refresh();
  }

  function init() {
    var bExp = document.getElementById('hv-expand');
    if (bExp) bExp.addEventListener('click', function () { App.ui.horizCollapsed = {}; App.refresh(); });
    var bCol = document.getElementById('hv-collapse');
    if (bCol) bCol.addEventListener('click', function () {
      var m = map(); if (!m) return;
      var c = {};
      Object.keys(m.nodes).forEach(function (id) { var n = m.nodes[id]; if (n.children && n.children.length) c[id] = true; });
      App.ui.horizCollapsed = c;
      App.refresh();
    });
    var bEdit = document.getElementById('hv-edit');
    if (bEdit) bEdit.addEventListener('click', function () { var id = App.primaryId(); if (id) startEdit(id); else UI.toast('请先单击选中一个节点', 'warn'); });
    var bAdd = document.getElementById('hv-add-child');
    if (bAdd) bAdd.addEventListener('click', function () { App.addChildFlow(); });
    var bUp = document.getElementById('hv-up');
    if (bUp) bUp.addEventListener('click', function () { App.drillUp(); });
  }

  return { render: render, startEdit: startEdit, toggleCollapse: toggleCollapse, itemEl: itemEl, init: init };
})();
if (typeof window !== 'undefined') { window.HorizView = HorizView; }
