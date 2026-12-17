/*!
 * 思图 · 横向嵌套视图 nestedview.js
 * 「横向视图（表格嵌套）」：相邻上下两级组成一个「一行两列」表格：
 *   - 左列 = 上级节点（文字、图标、表格内容均可直接操作）；
 *   - 右列 = 下级节点，下级若还有子节点，则在其单元格中继续嵌套「一行两列」表格；
 *   - 多个下级各自作为一个独立嵌套表格，在上一个表格的右列中自上而下排列；
 *   - 叶子节点为单个单元格；不支持折叠 / 展开（按要求）。
 * 单击节点选中，双击文字编辑；表格节点内嵌可编辑表格（双击单元格编辑，Shift+Enter 换行）。
 */
var NestedView = (function () {
  'use strict';

  function map() { return Store.currentMap(); }

  function render() {
    var host = document.getElementById('nested-body');
    if (!host) return;
    UI.clear(host);
    var m = map();
    var titleEl = document.getElementById('nv-map-title');
    var cntEl = document.getElementById('nv-count');
    if (!m) { if (titleEl) titleEl.textContent = ''; if (cntEl) cntEl.textContent = ''; return; }
    if (titleEl) titleEl.textContent = '《' + (m.title || '未命名导图') + '》';
    var idx = Core.nodeIndex(m);
    if (cntEl) cntEl.textContent = '共 ' + idx.order.length + ' 个节点';
    if (typeof ViewCommon !== 'undefined' && ViewCommon.headerUpButton) ViewCommon.headerUpButton('nv-up', m);

    var sheet = UI.el('div', { class: 'nv-sheet' });
    sheet.appendChild(buildBlock(m, m.rootId, 0));
    host.appendChild(sheet);
  }

  function nodeContent(m, id, depth) {
    var n = m.nodes[id];
    var box = UI.el('div', { class: 'nv-node' + (depth === 0 ? ' nv-root' : ''), 'data-id': id, 'data-depth': depth });
    var line = UI.el('div', { class: 'nv-node-line' });
    var raw = n.text == null ? '' : String(n.text);
    var txt = UI.el('span', { class: 'nv-text' + (raw || n.textHtml ? '' : ' empty'), title: '单击选中 · 双击编辑文字' });
    if (n.textHtml) txt.innerHTML = Core.sanitizeRich(n.textHtml);
    else txt.textContent = raw || (n.table ? '▦ 表格节点' : '（空节点）');
    line.appendChild(txt);
    if (typeof ViewCommon !== 'undefined' && ViewCommon.nodeBadges) {
      var badges = ViewCommon.nodeBadges(m, n, { className: 'nv-badges' });
      if (badges) line.appendChild(badges);
    }
    box.appendChild(line);
    if (n.table) {
      if (typeof ViewCommon !== 'undefined' && ViewCommon.buildEditableTable) {
        var tw = ViewCommon.buildEditableTable(m, id, n.table, { wrapClass: 'hv-table-wrap nv-table-wrap', tableClass: 'hv-mini-table nv-mini-table', thClass: 'hv-th' });
        box.appendChild(tw);
      }
    }
    box.addEventListener('click', function (ev) {
      var t = ev.target;
      if (t && t.closest && (t.closest('.vb-badge, .view-badges, .vcell-text, .view-cell-extra, .nv-table-wrap'))) return;
      if (App.ui.editing && App.ui.editing.type === 'nested' && App.ui.editing.id === id) return;
      if (App.ui.selection.length === 1 && App.ui.selection[0] === id && App.ui.inspectorTab === 'node') return;
      App.ui.selection = [id];
      App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
      App.refresh();
    });
    box.addEventListener('dblclick', function (ev) {
      var t = ev.target;
      if (t && t.closest && (t.closest('.vb-badge, .view-badges, .vcell-text, .view-cell-extra, .nv-table-wrap'))) return;
      ev.preventDefault(); ev.stopPropagation();
      startEdit(id);
    });
    box.addEventListener('contextmenu', function (ev) {
      var t = ev.target;
      if (t && t.closest && (t.closest('.vb-badge, .view-badges, .vcell-text, .view-cell-extra, .nv-table-wrap'))) return;
      ev.preventDefault(); ev.stopPropagation();
      App.ui.selection = [id]; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
      App.refresh();
      App.showNodeMenu(ev.clientX, ev.clientY, id);
    });
    return box;
  }

  /* 节点块：叶子为单格；有子节点为「一行两列」表格（左=本节点，右=各子节点嵌套表格纵向排列） */
  function buildBlock(m, id, depth) {
    var n = m.nodes[id];
    if (!n) return UI.el('div');
    var kids = (n.children || []).filter(function (k) { return !!m.nodes[k]; });
    if (!kids.length) {
      var leaf = UI.el('div', { class: 'nv-leaf nv-depth-' + Math.min(depth, 6) });
      leaf.appendChild(nodeContent(m, id, depth));
      return leaf;
    }
    var tb = document.createElement('table');
    tb.className = 'nv-pair nv-depth-' + Math.min(depth, 6);
    var tbody = document.createElement('tbody');
    var tr = document.createElement('tr');
    var tdNode = document.createElement('td');
    tdNode.className = 'nv-td-node';
    tdNode.appendChild(nodeContent(m, id, depth));
    var tdKids = document.createElement('td');
    tdKids.className = 'nv-td-kids';
    var stack = UI.el('div', { class: 'nv-child-stack' });
    kids.forEach(function (kid) { stack.appendChild(buildBlock(m, kid, depth + 1)); });
    tdKids.appendChild(stack);
    tr.appendChild(tdNode);
    tr.appendChild(tdKids);
    tbody.appendChild(tr);
    tb.appendChild(tbody);
    return tb;
  }

  function itemEl(id) {
    var host = document.getElementById('nested-body');
    if (!host) return null;
    var list = host.querySelectorAll('.nv-node[data-id]');
    for (var i = 0; i < list.length; i++) if (list[i].dataset.id === id) return list[i];
    return null;
  }

  function startEdit(id) {
    var m = map();
    var node = m && m.nodes[id];
    if (!node) return;
    if (App.ui.viewMode !== 'nested') return;
    if (App.ui.editing) App.commitActiveEdit();
    App.ui.selection = [id]; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
    App.refresh();
    var box = itemEl(id);
    var host = box && box.querySelector('.nv-text');
    if (!host) { App.ui.editing = null; return; }
    host.textContent = node.text || '';
    host.classList.remove('empty');
    host.setAttribute('contenteditable', 'true');
    host.spellcheck = false;
    host.classList.add('nv-editing');
    try { host.focus(); } catch (e) { /* ignore */ }
    try {
      var range = document.createRange();
      range.selectNodeContents(host); range.collapse(false);
      var sl = window.getSelection(); sl.removeAllRanges(); sl.addRange(range);
    } catch (e2) { /* ignore */ }
    var finished = false;
    function commit(save) {
      if (finished) return;
      finished = true;
      if (App.ui.editing && App.ui.editing.host === host) App.ui.editing = null;
      host.removeAttribute('contenteditable');
      host.classList.remove('nv-editing');
      var val = (host.innerText != null ? host.innerText : host.textContent).replace(/\r/g, '').replace(/\n+$/, '');
      if (!val.replace(/[\s\u00a0\u200b-\u200d]+/g, '')) val = '';
      if (save) {
        var cur = Store.currentMap();
        var cn = cur && cur.nodes[id];
        if (cn && val !== (cn.text || '')) Store.updateNode(cur.id, id, { text: val, textHtml: null }, '修改文字');
      }
      App.refresh();
    }
    App.ui.editing = { type: 'nested', id: id, host: host, commit: commit };
    host.addEventListener('keydown', function (ev) {
      ev.stopPropagation();
      if (ev.key === 'Escape') { ev.preventDefault(); commit(false); }
      else if (ev.key === 'Enter' && !ev.isShiftKey && !ev.isComposing) { ev.preventDefault(); commit(true); }
    });
    host.addEventListener('blur', function () { commit(true); });
    host.addEventListener('paste', function (ev) {
      ev.preventDefault();
      var text = (ev.clipboardData || window.clipboardData).getData('text/plain') || '';
      try { document.execCommand('insertText', false, text.replace(/\r?\n/g, ' ')); } catch (e) { host.textContent += text; }
    });
  }

  function toggleCollapse() { /* 嵌套横向视图不支持折叠 / 展开 */ }

  function init() {
    var bUp = document.getElementById('nv-up');
    if (bUp) bUp.addEventListener('click', function () { App.drillUp(); });
  }

  return { render: render, startEdit: startEdit, itemEl: itemEl, init: init, toggleCollapse: toggleCollapse };
})();
if (typeof window !== 'undefined') { window.NestedView = NestedView; }
