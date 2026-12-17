/*!
 * 思图 · 导航大纲 navoutline.js
 * 浮动「导航大纲」面板：在思维导图、横向视图、嵌套横向、大纲视图中都可打开；
 * 点击条目即跳转到对应节点（思维导图居中选中、列表视图滚动定位并选中），支持折叠/搜索过滤。
 */
var NavOutline = (function () {
  'use strict';
  var els = {};
  var collapsed = {};
  var visible = false;
  var query = '';

  function ensure() {
    if (els.root) return;
    var root = UI.el('div', { id: 'nav-panel', class: 'nav-panel', hidden: '1' });
    var head = UI.el('div', { class: 'nav-head' });
    head.appendChild(UI.el('span', { class: 'nav-title', html: UI.icon('nav', 15) + '<b>导航大纲</b>' }));
    var bClose = UI.el('button', { type: 'button', class: 'nav-x', title: '关闭导航大纲', html: UI.icon('x', 15) });
    bClose.addEventListener('click', function () { close(); });
    head.appendChild(bClose);
    root.appendChild(head);
    var sub = UI.el('div', { class: 'nav-sub', id: 'nav-map-title' });
    root.appendChild(sub);
    var sBox = UI.el('div', { class: 'nav-search' });
    var sInp = UI.el('input', { class: 'inp nav-input', id: 'nav-search-input', type: 'text', placeholder: '筛选节点文字…', autocomplete: 'off' });
    sInp.addEventListener('input', function () { query = sInp.value; renderList(); });
    sInp.addEventListener('keydown', function (ev) { ev.stopPropagation(); });
    sBox.appendChild(sInp);
    root.appendChild(sBox);
    var list = UI.el('div', { class: 'nav-list', id: 'nav-list' });
    root.appendChild(list);
    document.body.appendChild(root);
    els = { root: root, title: sub, list: list, input: sInp };
  }

  function nodeLabel(m, n) {
    var t = String(n.text == null ? '' : n.text).replace(/\s+/g, ' ').trim();
    if (t) return t;
    if (n.table) return '▦ 表格（' + n.table.rows + '×' + n.table.cols + '）';
    var bits = [];
    if (n.image) bits.push('图片');
    if (n.attachments && n.attachments.length) bits.push('附件');
    if (n.comments && n.comments.length) bits.push('批注');
    return bits.length ? '（' + bits.join('/') + '）' : '（空节点）';
  }
  function marksOf(n) {
    var ms = [];
    if (n.table) ms.push('▦');
    if (n.linkMapId) ms.push('↘');
    if (n.linkNodeId) ms.push('↪');
    if (n.image) ms.push('🖼');
    if (n.comments && n.comments.length) ms.push('💬');
    if (n.attachments && n.attachments.length) ms.push('📎');
    if (n.note && String(n.note).trim()) ms.push('📝');
    return ms;
  }

  function goNode(id) {
    var m = Store.currentMap();
    if (!m || !m.nodes[id]) return;
    /* 展开被折叠的上级（直接改状态，不产生新的撤销记录） */
    var cur = Store.parentOf(m, id), changed = false;
    while (cur) { if (cur.collapsed) { cur.collapsed = false; changed = true; } cur = Store.parentOf(m, cur.id); }
    if (changed) Store.persist();
    if (App.ui.editing) App.commitActiveEdit();
    App.ui.selection = [id]; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
    if (App.ui.viewMode === 'map') {
      App.refresh();
      var pz = App.ui.zoom;
      if (!Renderer.focusNode(id, { zoom: (pz >= 0.55 && pz <= 1.25) ? pz : 0.9 })) Renderer.centerOnNode(id);
      App.positionQuickBars();
      if (typeof App.flashNode === 'function') App.flashNode(id);
    } else {
      App.refresh();
      var it = null;
      if (App.ui.viewMode === 'outline' && typeof OutlineView !== 'undefined') it = OutlineView.itemEl(id);
      else if (App.ui.viewMode === 'horiz' && typeof HorizView !== 'undefined') it = HorizView.itemEl(id);
      else if (App.ui.viewMode === 'nested' && typeof NestedView !== 'undefined') it = NestedView.itemEl(id);
      if (it && it.scrollIntoView) { try { it.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { it.scrollIntoView(); } }
      if (typeof App.flashNode === 'function') App.flashNode(id);
    }
    render();
  }

  function renderList() {
    if (!els.list) return;
    var m = Store.currentMap();
    UI.clear(els.list);
    if (!m) return;
    var q = String(query || '').trim().toLowerCase();
    var sel = App.ui && App.ui.selection || [];
    var idx = Core.nodeIndex(m);
    function matches(id) {
      if (!q) return true;
      var stack = [id];
      while (stack.length) {
        var x = stack.pop(), n = m.nodes[x];
        if (!n) continue;
        if (nodeLabel(m, n).toLowerCase().indexOf(q) >= 0) return true;
        (n.children || []).forEach(function (k) { stack.push(k); });
      }
      return false;
    }
    function walk(id, depth) {
      var n = m.nodes[id];
      if (!n) return;
      if (!matches(id)) return;
      var kids = (n.children || []).filter(function (k) { return m.nodes[k] && matches(k); });
      var hasKids = kids.length > 0;
      var isCol = !!collapsed[id] && !q;
      var row = UI.el('div', { class: 'nav-item' + (sel.indexOf(id) >= 0 ? ' active' : '') + (depth === 0 ? ' root' : ''), style: { paddingLeft: (6 + depth * 13) + 'px' }, title: nodeLabel(m, n), 'data-node': id });
      var caret;
      if (hasKids) {
        caret = UI.el('button', { type: 'button', class: 'nav-caret' + (isCol ? ' collapsed' : ''), html: UI.icon('chevDown', 11), title: isCol ? '展开' : '折叠' });
        caret.addEventListener('click', function (ev) { ev.stopPropagation(); collapsed[id] = !collapsed[id]; renderList(); });
      } else caret = UI.el('span', { class: 'nav-caret-space' });
      row.appendChild(caret);
      row.appendChild(UI.el('span', { class: 'nav-text', text: nodeLabel(m, n) }));
      var mk = marksOf(n);
      if (mk.length) row.appendChild(UI.el('span', { class: 'nav-marks', text: mk.join(' ') }));
      row.addEventListener('click', function () { goNode(id); });
      els.list.appendChild(row);
      if (hasKids && !isCol) kids.forEach(function (k) { walk(k, depth + 1); });
    }
    walk(m.rootId, 0);
    if (!els.list.children.length) els.list.appendChild(UI.el('div', { class: 'nav-empty', text: '没有匹配的节点' }));
  }

  function render() {
    if (!els.root || !visible) return;
    var m = Store.currentMap();
    if (els.title) els.title.textContent = m ? ('当前导图：《' + (m.title || '未命名导图') + '》 · ' + Object.keys(m.nodes || {}).length + ' 个节点') : '';
    renderList();
  }
  function open() {
    ensure();
    visible = true;
    els.root.hidden = false;
    render();
  }
  function close() { visible = false; if (els.root) els.root.hidden = true; }
  function toggle() { if (visible) close(); else open(); }

  function init() {
    ensure();
    var btn = document.getElementById('btn-nav');
    if (btn) btn.addEventListener('click', function (ev) { ev.stopPropagation(); toggle(); });
  }
  return { init: init, render: render, open: open, close: close, toggle: toggle, goNode: goNode, isOpen: function () { return visible; } };
})();
if (typeof window !== 'undefined') window.NavOutline = NavOutline;
