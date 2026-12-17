/*!
 * 思图 · 大纲视图 outline.js
 * 「思维导图 / 大纲视图」两种视图模式：大纲视图以层级结构列出当前导图全部节点，
 * 支持折叠展开、单击选中、双击（或 F2）直接编辑文字、Enter 同级 / Tab 子节点 / Delete 删除，
 * 表格节点内联展示只读小表格，批注/附件/图片/内链/标记以角标提示。
 */
var OutlineView = (function () {
  'use strict';

  function map() { return Store.currentMap(); }

  function marksOf(n) {
    var marks = [];
    if (n.table) marks.push('▦');
    if (n.linkMapId) marks.push('↘');
    if (n.linkNodeId) marks.push('↪');
    if (n.image) marks.push('🖼');
    if (n.comments && n.comments.length) marks.push('💬' + (n.comments.length > 1 ? n.comments.length : ''));
    if (n.attachments && n.attachments.length) marks.push('📎' + (n.attachments.length > 1 ? n.attachments.length : ''));
    if (n.note && String(n.note).trim()) marks.push('📝');
    if (n.markers && n.markers.length) {
      n.markers.forEach(function (mid) { if (Core.MARKER_MAP[mid]) marks.push(Core.MARKER_MAP[mid].icon); });
    }
    return marks;
  }

  function buildTablePreview(m, nodeId, t) {
    if (typeof ViewCommon !== 'undefined' && ViewCommon.buildEditableTable) {
      return ViewCommon.buildEditableTable(m, nodeId, t, { wrapClass: 'ov-table-wrap', tableClass: 'ov-table', thClass: 'ov-th' });
    }
    /* 降级（理论上不会走到） */
    var wrap = document.createElement('div');
    wrap.className = 'ov-table-wrap';
    var tb = document.createElement('table');
    tb.className = 'ov-table';
    for (var r = 0; r < t.rows; r++) {
      var tr = document.createElement('tr');
      for (var c = 0; c < t.cols; c++) {
        var cell = t.cells[r] && t.cells[r][c];
        if (!cell || typeof cell !== 'object') continue;
        var td = document.createElement('td');
        if (cell.rs > 1) td.rowSpan = cell.rs;
        if (cell.cs > 1) td.colSpan = cell.cs;
        td.textContent = cell.text != null ? String(cell.text) : '';
        tr.appendChild(td);
      }
      tb.appendChild(tr);
    }
    wrap.appendChild(tb);
    return wrap;
  }

  function fallbackLabel(n) {
    if (!n) return '（空节点）';
    if (n.table) return '▦ 表格（' + n.table.rows + '×' + n.table.cols + '）';
    var bits = [];
    if (n.image) bits.push('图片');
    if (n.attachments && n.attachments.length) bits.push('附件 ' + n.attachments.length);
    if (n.comments && n.comments.length) bits.push('批注 ' + n.comments.length);
    if (n.note && String(n.note).trim()) bits.push('备注');
    if (n.hyperlink) bits.push('超链接');
    if (n.linkNodeId) bits.push('节点内链');
    if (n.markers && n.markers.length) bits.push('标记');
    return bits.length ? '（无文字：' + bits.join(' / ') + '）' : '（空节点）';
  }

  function render() {
    var list = document.getElementById('outline-list');
    if (!list) return;
    var m = map();
    UI.clear(list);
    var titleEl = document.getElementById('ov-map-title');
    if (titleEl) titleEl.textContent = m ? ('《' + (m.title || '未命名导图') + '》') : '';
    var cnt = document.getElementById('outline-count');
    var ui = App.ui;
    if (!ui.outlineCollapsed) ui.outlineCollapsed = {};
    if (!m) { if (cnt) cnt.textContent = ''; return; }
    if (typeof ViewCommon !== 'undefined' && ViewCommon.headerUpButton) ViewCommon.headerUpButton('ol-up', m);
    var idx = Core.nodeIndex(m);
    if (cnt) cnt.textContent = '共 ' + idx.order.length + ' 个节点';

    function walk(id, depth) {
      var n = m.nodes[id];
      if (!n) return;
      var kids = (n.children || []).filter(function (k) { return !!m.nodes[k]; });
      var hasKids = kids.length > 0;
      var collapsed = !!ui.outlineCollapsed[id];
      var marks = marksOf(n);
      var caret;
      if (hasKids) {
        caret = UI.el('button', { class: 'tree-caret' + (collapsed ? ' collapsed' : ''), type: 'button', title: collapsed ? '展开下级节点' : '折叠下级节点', html: UI.icon('chevDown', 12) });
        caret.addEventListener('click', function (ev) {
          ev.stopPropagation();
          ui.outlineCollapsed[id] = !ui.outlineCollapsed[id];
          App.refresh();
        });
      } else caret = UI.el('span', { class: 'tree-caret-space' });
      var raw = n.text == null ? '' : String(n.text);
      var shown = raw || fallbackLabel(n);
      var sel = ui.selection && ui.selection.indexOf(id) >= 0;
      var badgesEl = null;
      if (typeof ViewCommon !== 'undefined' && ViewCommon.nodeBadges) {
        badgesEl = ViewCommon.nodeBadges(m, n);
        if (badgesEl) badgesEl.classList.add('ol-mark');
      }
      if (!badgesEl && marks.length) badgesEl = UI.el('span', { class: 'ol-mark', text: marks.join(' ') });
      var item = UI.el('div', {
        class: 'ol-item' + (sel ? ' active' : '') + (n.table ? ' ol-table-item' : ''),
        style: { paddingLeft: (8 + depth * 20) + 'px' },
        'data-id': id, 'data-depth': depth,
        title: '单击选中 · 双击编辑文字'
      }, [
        caret,
        UI.el('span', { class: 'ol-bullet' + (depth === 0 ? ' root' : ''), text: n.table ? '▦' : (depth === 0 ? '◉' : '•') }),
        UI.el('span', { class: 'ol-text' + (raw ? '' : ' ol-fallback') + (n.textHtml ? ' ol-rich' : ''), text: shown }),
        badgesEl
      ]);
      if (n.textHtml) {
        var txtEl = item.querySelector('.ol-text');
        txtEl.textContent = '';
        txtEl.innerHTML = Core.sanitizeRich(n.textHtml);
        if (!raw) txtEl.classList.add('ol-fallback');
      }
      item.addEventListener('click', function (ev) {
        if (ev.target && ev.target.closest && ev.target.closest('.tree-caret, .vb-badge')) return;
        if (App.ui.editing && App.ui.editing.type === 'outline' && App.ui.editing.id === id) return;
        if (App.ui.selection.length === 1 && App.ui.selection[0] === id) return;
        App.ui.selection = [id]; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
        App.refresh();
      });
      item.addEventListener('dblclick', function (ev) {
        if (ev.target && ev.target.closest && ev.target.closest('.tree-caret, .vb-badge, .view-badges')) return;
        ev.preventDefault(); ev.stopPropagation();
        startEdit(id);
      });
      list.appendChild(item);
      if (n.table && !collapsed) {
        var wrap = buildTablePreview(m, id, n.table);
        wrap.style.marginLeft = (8 + depth * 20 + 40) + 'px';
        list.appendChild(wrap);
      }
      if (hasKids && !collapsed) kids.forEach(function (k) { walk(k, depth + 1); });
    }
    walk(m.rootId, 0);

    /* 若选中项不在可视区域，滚动到可见 */
    if (ui.selection && ui.selection.length === 1 && !ui.editing) {
      var cur = itemEl(ui.selection[0]);
      if (cur) {
        try {
          var lr = list.getBoundingClientRect(), ir = cur.getBoundingClientRect();
          if (ir.top < lr.top || ir.bottom > lr.bottom) cur.scrollIntoView({ block: 'nearest' });
        } catch (e) { /* ignore */ }
      }
    }
  }

  function itemEl(id) {
    var list = document.getElementById('outline-list');
    return list ? list.querySelector('.ol-item[data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : String(id).replace(/"/g, '\\"')) + '"]') : null;
  }

  function startEdit(id) {
    var m = map();
    var node = m && m.nodes[id];
    if (!node) return;
    if (App.ui.viewMode !== 'outline') return;
    if (App.ui.editing) App.commitActiveEdit();
    App.ui.selection = [id]; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
    App.refresh();
    var item = itemEl(id);
    var host = item && item.querySelector('.ol-text');
    if (!host) { App.ui.editing = null; return; }
    /* 富文本节点：编辑时显示纯文本原文，便于整体修改 */
    host.textContent = node.text || '';
    host.classList.remove('ol-rich');
    host.setAttribute('contenteditable', 'true');
    host.spellcheck = false;
    try { host.focus(); } catch (e) { /* ignore */ }
    try {
      var range = document.createRange();
      range.selectNodeContents(host);
      range.collapse(false);
      var sl = window.getSelection(); sl.removeAllRanges(); sl.addRange(range);
    } catch (e) { /* ignore */ }
    var finished = false;
    function commit(save) {
      if (finished) return;
      finished = true;
      if (App.ui.editing && App.ui.editing.host === host) App.ui.editing = null;
      host.removeAttribute('contenteditable');
      var val = (host.innerText != null ? host.innerText : host.textContent).replace(/\r/g, '').replace(/\n+$/, '');
      if (save) {
        var cur = Store.currentMap();
        var cn = cur && cur.nodes[id];
        if (cn && val !== (cn.text || '')) {
          Store.updateNode(cur.id, id, { text: val, textHtml: null }, '修改文字');
        }
      }
      App.refresh();
    }
    App.ui.editing = { type: 'outline', id: id, host: host, commit: commit };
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
    if (!App.ui.outlineCollapsed) App.ui.outlineCollapsed = {};
    App.ui.outlineCollapsed[id] = !App.ui.outlineCollapsed[id];
    App.refresh();
  }

  function init() {
    var bExp = document.getElementById('ol-expand');
    if (bExp) bExp.addEventListener('click', function () { App.ui.outlineCollapsed = {}; App.refresh(); });
    var bCol = document.getElementById('ol-collapse');
    if (bCol) bCol.addEventListener('click', function () {
      var m = map(); if (!m) return;
      var c = {};
      Object.keys(m.nodes).forEach(function (id) { var n = m.nodes[id]; if (n.children && n.children.length) c[id] = true; });
      App.ui.outlineCollapsed = c;
      App.refresh();
    });
    var bAdd = document.getElementById('ov-add-child');
    if (bAdd) bAdd.addEventListener('click', function () { App.addChildFlow(); });
    var bUp = document.getElementById('ol-up');
    if (bUp) bUp.addEventListener('click', function () { App.drillUp(); });
  }

  return { render: render, startEdit: startEdit, toggleCollapse: toggleCollapse, itemEl: itemEl, init: init, marksOf: marksOf };
})();
if (typeof window !== 'undefined') { window.OutlineView = OutlineView; }
