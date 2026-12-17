/*!
 * 思图 · 应用主控 app.js
 * 全局状态 App.ui、选择/编辑/拖拽/表格框选/平移缩放/搜索/右键菜单/快捷键/文件导入导出/工具栏联动。
 */
var Core = createMMCore();
window.Core = Core;

App.ui = {
  selection: [], primaryIndex: 0,
  summaryId: null, relId: null,
  editing: null,          // { type:'node'|'cell'|'label', ..., host, commit }
  tableSel: null,         // { nodeId, r1, c1, r2, c2 }
  search: { query: '', open: false, results: [], matches: [], current: null, active: -1 },
  pendingRelFrom: null, pendingNodeLinkFrom: null, pendingMoveNodes: null,
  outlineCollapsed: {}, horizCollapsed: {}, collapsedMapIds: {}, cellFileTarget: null,
  pan: { x: 0, y: 0 }, zoom: 1,
  sidebarTab: 'maps', inspectorTab: 'map',
  viewMode: 'map',
  renamingMapId: null, renamingWs: false,
  clipboard: null,
  attachTarget: null, imageTarget: null
};
App._drop = null;
App._draggingNode = false;

/* ============================== 通用刷新 / 视图状态 ============================== */
App.resetViewState = function () {
  var ui = App.ui;
  ui.selection = []; ui.summaryId = null; ui.relId = null; ui.editing = null; ui.tableSel = null;
  ui.search = { query: '', open: false, results: [], matches: [], current: null, active: -1 };
  ui.pendingRelFrom = null; ui.pendingNodeLinkFrom = null; ui.pendingMoveNodes = null; ui.cellFileTarget = null; ui.renamingMapId = null; ui.inspectorTab = 'map';
  ui.outlineCollapsed = {}; ui.horizCollapsed = {};
  App.cancelPendingRel();
  var si = document.getElementById('search-input'); if (si && si.value) si.value = '';
};

App.isListView = function () { return App.ui.viewMode === 'outline' || App.ui.viewMode === 'horiz' || App.ui.viewMode === 'nested'; };
App.renderListView = function () {
  if (App.ui.viewMode === 'outline' && typeof OutlineView !== 'undefined') OutlineView.render();
  else if (App.ui.viewMode === 'horiz' && typeof HorizView !== 'undefined') HorizView.render();
  else if (App.ui.viewMode === 'nested' && typeof NestedView !== 'undefined') NestedView.render();
};
App.refresh = function () {
  if (!Store.workspace) return;
  if (App.isListView()) {
    App.renderListView();
    Sidebar.render();
    Inspector.render();
    App.syncToolbar();
    App.updateStatusBar();
    App.positionQuickBars();
    App.renderSearchPanel();
    if (typeof NavOutline !== 'undefined') NavOutline.render();
    return;
  }
  Renderer.render();
  Sidebar.render();
  Inspector.render();
  App.syncToolbar();
  App.updateStatusBar();
  TableBar.render();
  if (typeof FmtBar !== 'undefined') FmtBar.render();
  App.renderSearchPanel();
  if (typeof NavOutline !== 'undefined') NavOutline.render();
};

App.afterRender = function () {
  App.positionQuickBars();
};

/* 切换「思维导图 / 大纲」两种视图模式 */
App.setViewMode = function (mode) {
  var m = (mode === 'outline' || mode === 'horiz' || mode === 'nested') ? mode : 'map';
  if (App.ui.editing) App.commitActiveEdit();
  if (App.ui.viewMode === m) { App.syncViewSwitch(); return; }
  App.ui.viewMode = m;
  App.ui.tableSel = null;
  App.cancelPendingRel();
  UI.hideMenu();
  document.body.classList.toggle('view-outline', m === 'outline');
  document.body.classList.toggle('view-horiz', m === 'horiz');
  document.body.classList.toggle('view-nested', m === 'nested');
  App.refresh();
  if (m === 'map') { try { Renderer.fitView(); } catch (e) { /* ignore */ } }
  App.syncViewSwitch();
};
App.syncViewSwitch = function () {
  var m = App.ui.viewMode === 'outline' ? 'outline' : (App.ui.viewMode === 'horiz' ? 'horiz' : (App.ui.viewMode === 'nested' ? 'nested' : 'map'));
  UI.$all('#view-switch button').forEach(function (b) {
    b.classList.toggle('active', b.dataset.mode === m);
  });
};

/* 只刷新周边面板（不重绘画布）：用于导出/导入/建图等已手动重绘画布的场景 */
App.refreshChrome = function () {
  if (App.isListView()) {
    App.renderListView();
    Sidebar.render();
    Inspector.render();
    App.syncToolbar();
    App.updateStatusBar();
    App.renderSearchPanel();
    if (typeof NavOutline !== 'undefined') NavOutline.render();
    return;
  }
  Sidebar.render();
  Inspector.render();
  App.syncToolbar();
  App.updateStatusBar();
  TableBar.render();
  if (typeof FmtBar !== 'undefined') FmtBar.render();
  App.renderSearchPanel();
  if (typeof NavOutline !== 'undefined') NavOutline.render();
};

App.onViewChanged = function () {
  App.positionQuickBars();
  var info = document.getElementById('stat-info');
  var map = Store.currentMap();
  if (info && map) {
    var total = Object.keys(map.nodes).length;
    var visible = Renderer.L ? Renderer.L.visibleCount : 0;
    info.textContent = '节点 ' + total + (visible !== total ? '（当前显示 ' + visible + '）' : '') + ' · 缩放 ' + Math.round(App.ui.zoom * 100) + '%';
  }
};

App.primaryId = function () {
  var s = App.ui.selection;
  return s.length ? s[s.length - 1] : null;
};

/* ============================== 选择 ============================== */
/* 轻量选择：只更新状态与类名，不重建画布 DOM（保证双击编辑不被打断、交互更流畅） */
App.syncCanvasSelection = function () {
  if (Renderer.L) {
    Object.keys(Renderer.L.positions).forEach(function (id) {
      var el = Renderer.nodeEl(id);
      if (el) el.classList.toggle('mm-selected', App.ui.selection.indexOf(id) >= 0);
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll('#overlay-layer .mm-selected'), function (x) { x.classList.remove('mm-selected'); });
};

App.afterSelectionChange = function () {
  App.syncCanvasSelection();
  Inspector.render();
  App.syncToolbar();
  App.updateStatusBar();
  TableBar.render();
  if (typeof FmtBar !== 'undefined') FmtBar.render();
  App.renderSearchPanel();
  App.positionQuickBars();
  if (typeof NavOutline !== 'undefined') NavOutline.render();
};

App.setSelection = function (ids, opts) {
  opts = opts || {};
  var map = Store.currentMap();
  ids = (ids || []).filter(function (id) { return map && map.nodes[id]; });
  var ui = App.ui;
  var prevTableSel = ui.tableSel;
  if (opts.add) {
    ids.forEach(function (id) { var i = ui.selection.indexOf(id); if (i >= 0) ui.selection.splice(i, 1); else ui.selection.push(id); });
  } else {
    ui.selection = ids.slice();
  }
  ui.summaryId = null; ui.relId = null;
  if (ui.tableSel && (ui.tableSel.nodeId !== App.primaryId() || opts.keepTableSel !== true)) ui.tableSel = null;
  if (!opts.keepTab) ui.inspectorTab = ui.selection.length ? 'node' : 'map';
  if (prevTableSel && ui.tableSel !== prevTableSel) App.updateTableSelClasses(prevTableSel.nodeId, null);
  App.afterSelectionChange();
};

App.toggleSelect = function (id) { App.setSelection([id], { add: true }); };

App.selectAllNodes = function () {
  var map = Store.currentMap();
  if (!map) return;
  var ids = Object.keys(map.nodes).filter(function (id) { return id !== map.rootId; });
  if (!ids.length) { UI.toast('当前导图没有可选择的节点', 'warn'); return; }
  App.ui.selection = ids; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
  App.refresh();
  UI.toast('已全选 ' + ids.length + ' 个节点：可批量移动、删除、复制（Esc 取消）', 'success', 2200);
};

/* 批量移动所选节点到某个节点下作为子节点（点击画布目标节点） */
App.startMoveNodesFlow = function (ids) {
  if (App.ui.editing) App.commitActiveEdit();
  var map = Store.currentMap();
  if (!map) return;
  ids = (ids || App.ui.selection || []).filter(function (id, i, a) { return id !== map.rootId && map.nodes[id] && a.indexOf(id) === i; });
  if (!ids.length) { UI.toast('请先选中要移动的节点（根节点不可移动）', 'warn', 2400); return; }
  App.cancelPendingRel();
  App.ui.pendingMoveNodes = ids;
  App.ui.selection = ids; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
  App.refresh();
  var vp = document.getElementById('viewport');
  if (vp) vp.classList.add('link-mode');
  var hint = document.getElementById('rel-hint');
  if (hint) {
    hint.hidden = false; UI.clear(hint);
    hint.appendChild(UI.el('span', { text: '批量移动：把所选 ' + ids.length + ' 个节点移动到目标节点下，请点击画布上的目标节点（表格节点也可作为目标）' }));
    var cbtn = UI.el('button', { type: 'button', text: '取消 (Esc)' });
    cbtn.addEventListener('click', function () { App.cancelPendingRel(); App.refresh(); });
    hint.appendChild(cbtn);
  }
};

App.completeMoveNodes = function (targetId) {
  var map = Store.currentMap();
  var ids = App.ui.pendingMoveNodes;
  if (!map || !ids || !ids.length) return;
  var res = Store.moveNodes(map.id, ids, targetId);
  App.cancelPendingRel();
  if (!res || !res.ok) {
    UI.toast((res && res.reason) || '移动失败', 'warn', 3000);
    App.refresh();
    return;
  }
  var cur = Store.currentMap();
  var tgt = cur && cur.nodes[targetId];
  App.ui.selection = []; App.ui.tableSel = null; App.ui.inspectorTab = 'map';
  App.refresh();
  var extra = res.skipped ? '（跳过 ' + res.skipped + ' 个不可移动项）' : '';
  UI.toast('已把 ' + res.moved + ' 个节点移动到「' + Core.truncate((tgt && tgt.text) || '目标节点', 16) + '」下作为子节点' + extra + '（Ctrl+Z 可撤销）', 'success', 3200);
};

App.showBatchNodeMenu = function (x, y) {
  var ids = (App.ui.selection || []).slice();
  if (!ids.length) return;
  var items = [
    { head: '已选中 ' + ids.length + ' 个节点' },
    { label: '移动到节点…（点击画布目标）', icon: 'drillDown', hint: '批量变成子节点', action: function () { App.startMoveNodesFlow(ids); } },
    { divider: true },
    { label: '复制所选节点', icon: 'copy', hint: 'Ctrl+C', action: function () { App.copySelection(false); } },
    { label: '剪切所选节点', icon: 'copy', hint: 'Ctrl+X', action: function () { App.copySelection(true); } },
    { label: '创建副本', icon: 'copy', hint: 'Ctrl+D', action: function () { App.duplicateSelection(); } },
    { divider: true },
    { label: '删除所选 ' + ids.length + ' 个节点', icon: 'trash', hint: 'Delete', danger: true, action: function () { App.deleteSelection(); } },
    { label: '清空选择', icon: 'x', hint: 'Esc', action: function () { App.setSelection([]); } }
  ];
  UI.showMenu(x, y, items);
};

/* Shift + 在画布空白处拖动：框选矩形内的节点 */
App.startMarquee = function (ev) {
  var main = document.getElementById('main');
  if (!main) return;
  ev.preventDefault();
  var sx = ev.clientX, sy = ev.clientY, mr = main.getBoundingClientRect();
  var box = document.createElement('div');
  box.className = 'mm-marquee';
  main.appendChild(box);
  function draw(x, y) {
    box.style.left = Math.round(Math.min(sx, x) - mr.left) + 'px';
    box.style.top = Math.round(Math.min(sy, y) - mr.top) + 'px';
    box.style.width = Math.round(Math.abs(x - sx)) + 'px';
    box.style.height = Math.round(Math.abs(y - sy)) + 'px';
  }
  draw(sx, sy);
  var moved = false;
  function onMove(e) {
    if (!moved && Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) < 4) return;
    moved = true;
    draw(e.clientX, e.clientY);
  }
  function onUp(e) {
    document.removeEventListener('mousemove', onMove, true);
    document.removeEventListener('mouseup', onUp, true);
    if (box.parentNode) box.parentNode.removeChild(box);
    if (!moved) return;
    var l = Math.min(sx, e.clientX), top = Math.min(sy, e.clientY), r = Math.max(sx, e.clientX), b = Math.max(sy, e.clientY);
    var map = Store.currentMap();
    if (!map || !Renderer.L) return;
    var ids = [];
    Object.keys(Renderer.L.positions).forEach(function (id) {
      if (id === map.rootId) return;
      var r0 = Renderer.nodeScreenRect(id);
      if (!r0) return;
      if (r0.left < r && r0.left + r0.width > l && r0.top < b && r0.top + r0.height > top) ids.push(id);
    });
    if (!ids.length) { UI.toast('框选区域内没有节点', 'warn', 1600); return; }
    App.ui.selection = ids; App.ui.tableSel = null; App.ui.summaryId = null; App.ui.relId = null; App.ui.inspectorTab = 'node';
    App.refresh();
    UI.toast('已框选 ' + ids.length + ' 个节点：右键或右侧面板可批量移动 / 删除 / 复制', 'success', 2200);
  }
  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('mouseup', onUp, true);
};

App.selectAndReveal = function (id) {
  var map = Store.currentMap();
  if (!map || !map.nodes[id]) return;
  var need = false, cur = Store.parentOf(map, id), guard = 0;
  while (cur && guard++ < 500) { if (cur.collapsed) need = true; cur = Store.parentOf(map, cur.id); }
  if (need) Store.expandAncestors(map.id, id);
  App.ui.selection = [id]; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
  App.refresh();
  Renderer.centerOnNode(id);
  App.positionQuickBars();
};

/* ============================== 导图切换 / 下钻上钻 ============================== */
App.openMap = function (mapId, opts) {
  opts = opts || {};
  var map = Store.mapById(mapId);
  if (!map) return false;
  if (App.ui.editing) App.commitActiveEdit();
  Store.setActiveMap(mapId);
  App.resetViewState();
  if (opts.selectNode && map.nodes[opts.selectNode]) {
    if (map.nodes[opts.selectNode].collapsed) map.nodes[opts.selectNode].collapsed = false;
    Store.expandAncestors(mapId, opts.selectNode);
    App.ui.selection = [opts.selectNode];
    App.ui.inspectorTab = 'node';
  }
  if (App.ui.viewMode === 'map') { Renderer.render(); Renderer.fitView(); }
  App.refreshChrome();
  return true;
};

App.drillDown = function (nodeIdOrMapId, isMapId) {
  var map = Store.currentMap();
  if (!map) return;
  var target = null, node = null;
  if (isMapId) { target = Store.mapById(nodeIdOrMapId); }
  else {
    node = map.nodes[nodeIdOrMapId || App.primaryId()];
    if (!node) { UI.toast('请先选中一个节点', 'warn'); return; }
    if (!node.linkMapId) { UI.toast('该节点还没有关联子导图：可在右侧「下钻关联」中绑定已有导图或新建子导图', 'warn', 2600); return; }
    target = Store.mapById(node.linkMapId);
  }
  if (!target) { UI.toast('关联的子导图不存在', 'error'); return; }
  App.openMap(target.id);
  UI.toast('已下钻到《' + target.title + '》', 'success', 1500);
};

App.drillUp = function () {
  var map = Store.currentMap();
  if (!map) return;
  if (!map.parentMapId) { UI.toast('当前已是顶层导图，没有上级导图', 'warn', 1600); return; }
  var parent = Store.mapById(map.parentMapId);
  if (!parent) { UI.toast('上级导图不存在', 'error'); return; }
  var pNodeId = (map.parentNodeId && parent.nodes[map.parentNodeId]) ? map.parentNodeId : null;
  App.openMap(parent.id, { selectNode: pNodeId });
  if (pNodeId) { Renderer.centerOnNode(pNodeId); App.positionQuickBars(); }
  UI.toast('已上钻返回《' + parent.title + '》', 'success', 1500);
};

App.newMapFlow = function () {
  if (App.ui.editing) App.commitActiveEdit();
  var id = Store.newMap('中心主题');
  if (!id) return;
  var map = Store.mapById(id);
  App.resetViewState();
  App.ui.selection = [map.rootId];
  App.ui.inspectorTab = 'node';
  if (App.ui.viewMode === 'map') { Renderer.render(); Renderer.fitView(); }
  App.refreshChrome();
  App.startEditNode(map.rootId);
};

/* ============================== 编辑：节点文字 / 单元格 / 标签 ============================== */
App.commitActiveEdit = function () {
  var ed = App.ui.editing;
  if (!ed) return;
  if (typeof ed.commit === 'function') {
    try { ed.commit(true); } catch (e) { console.warn('[commit edit]', e); App.ui.editing = null; }
  } else App.ui.editing = null;
};

function normalizeEditablePlain(text) {
  return String(text == null ? '' : text).replace(/\r/g, '').replace(/\u00a0/g, ' ').replace(/\n+$/, '');
}
function readEditableRich(host) {
  var rawHtml = host.innerHTML || '';
  var plain = normalizeEditablePlain(host.innerText != null ? host.innerText : host.textContent);
  var clean = Core.sanitizeRich(rawHtml).replace(/(?:<br\s*\/?>)+$/i, '').trim();
  var hasMarkup = /<(span|b|strong|i|em|u|ul|ol|li)\b/i.test(clean);
  if (!hasMarkup) clean = '';
  return { plain: plain, html: clean };
}

function closestListChild(node, host) {
  var cur = node;
  while (cur && cur !== host) {
    if (cur.nodeType === 1 && cur.tagName && /^(UL|OL)$/i.test(cur.tagName) && cur.parentNode === host) return cur;
    cur = cur.parentNode;
  }
  return null;
}
/* 编辑开始时把光标放到内容末尾：若末尾块是列表，则放到最后一个列表项内，保证继续输入/Shift+Enter 仍属于列表 */
App.placeCaretAtEnd = function (host) {
  if (!host) return false;
  var lastList = null;
  for (var i = host.children.length - 1; i >= 0; i--) {
    var ch = host.children[i];
    if (!ch || ch.nodeType !== 1) continue;
    var tg = ch.tagName ? ch.tagName.toUpperCase() : '';
    if (tg === 'UL' || tg === 'OL') { lastList = ch; break; }
    if (tg === 'BR') continue;
    if ((ch.textContent || '').trim() !== '') break;
  }
  var target = null, atEnd = true;
  if (lastList) {
    var lis = lastList.children;
    if (lis.length) target = lis[lis.length - 1];
  }
  if (!target) return false;
  try {
    var r = document.createRange();
    r.selectNodeContents(target); r.collapse(false);
    var sel = window.getSelection();
    sel.removeAllRanges(); sel.addRange(r);
    return true;
  } catch (e) { return false; }
};

/* 列表内 Shift+Enter：自动新建同列表的下一项（编号自动递增 / 项目符号自动延续）。
   返回 true 表示已处理；否则由调用方按普通换行处理。 */
App.listAwareLineBreak = function (host) {
  if (!host) return false;
  var sel = window.getSelection();
  if (!sel || !sel.rangeCount) return false;
  var r = sel.getRangeAt(0);
  if (!host.contains(r.commonAncestorContainer)) return false;
  function closestLi(node) {
    var cur = node;
    while (cur && cur !== host) {
      if (cur.nodeType === 1 && cur.tagName && cur.tagName.toUpperCase() === 'LI') return cur;
      cur = cur.parentNode;
    }
    return null;
  }
  var li = closestLi(r.startContainer);
  /* 光标停在编辑区根级（列表之前/之后）时：归入相邻列表的首/尾列表项 */
  if (!li && (r.startContainer === host || r.startContainer.nodeType === 1)) {
    var container = r.startContainer === host ? host : null;
    if (container) {
      var prev = r.startOffset > 0 ? container.childNodes[r.startOffset - 1] : null;
      var next = r.startOffset < container.childNodes.length ? container.childNodes[r.startOffset] : null;
      var llist = null, atEnd2 = true;
      if (prev && prev.nodeType === 1 && /^(UL|OL)$/i.test(prev.tagName)) llist = prev;
      else if (next && next.nodeType === 1 && /^(UL|OL)$/i.test(next.tagName)) { llist = next; atEnd2 = false; }
      if (llist && llist.children.length) {
        var tgtLi = atEnd2 ? llist.children[llist.children.length - 1] : llist.children[0];
        r = document.createRange();
        if (atEnd2) { r.selectNodeContents(tgtLi); r.collapse(false); }
        else { r.setStart(tgtLi, 0); r.collapse(true); }
        li = tgtLi;
      }
    }
  }
  if (!li || !li.parentNode || !/^(UL|OL)$/i.test(li.parentNode.tagName)) return false;
  var endLi = closestLi(r.endContainer);
  if (endLi && endLi !== li) {
    /* 跨列表项选区：先收敛到起点所在项的末尾，避免破坏多个列表项 */
    r.collapse(true);
  }
  if (!r.collapsed) r.deleteContents();
  var after = document.createRange();
  after.setStart(r.endContainer, r.endOffset);
  if (!li.contains(after.startContainer)) return false;
  after.setEnd(li, li.childNodes.length);
  var frag = after.extractContents();
  /* 去掉从行尾继承来的多余 <br> */
  while (frag.firstChild && frag.firstChild.nodeType === 1 && frag.firstChild.tagName && frag.firstChild.tagName.toUpperCase() === 'BR') frag.removeChild(frag.firstChild);
  var newLi = document.createElement('li');
  if (frag.childNodes.length) newLi.appendChild(frag);
  if (!newLi.childNodes.length) newLi.appendChild(document.createElement('br'));
  /* 原项若被拆空，保留一个 <br> 让编号/项目符号仍显示（不塌陷） */
  var hasContent = false;
  for (var n = li.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === 1 && n.tagName && n.tagName.toUpperCase() === 'BR') continue;
    if (n.nodeType === 3 && n.nodeValue === '') continue;
    hasContent = true; break;
  }
  if (!hasContent) {
    while (li.firstChild) li.removeChild(li.firstChild);
    li.appendChild(document.createElement('br'));
  }
  li.parentNode.insertBefore(newLi, li.nextSibling);
  try {
    var nr = document.createRange();
    nr.setStart(newLi, 0);
    nr.collapse(true);
    sel.removeAllRanges();
    sel.addRange(nr);
  } catch (e) { /* ignore */ }
  return true;
};

App.startEditNode = function (id, opts) {
  var map = Store.currentMap();
  var node = map && map.nodes[id];
  if (!node) return;
  if (App.ui.editing && App.ui.editing.id !== id) App.commitActiveEdit();
  if (App.ui.viewMode === 'outline' && typeof OutlineView !== 'undefined') { OutlineView.startEdit(id); return; }
  if (App.ui.viewMode === 'horiz' && typeof HorizView !== 'undefined') { HorizView.startEdit(id); return; }
  if (App.ui.viewMode === 'nested' && typeof NestedView !== 'undefined') { NestedView.startEdit(id); return; }
  var ui = App.ui;
  ui.selection = [id]; ui.summaryId = null; ui.relId = null; ui.tableSel = null;
  ui.editing = { type: 'node', id: id };
  ui.inspectorTab = 'node';
  App.refresh();
  var el = Renderer.nodeEl(id);
  if (!el) { ui.editing = null; return; }
  var host = node.table ? el.querySelector('.mm-node-caption') : el.querySelector('.mm-node-text');
  if (!host && node.table) {
    host = document.createElement('div');
    host.className = 'mm-node-caption';
    host.style.textAlign = 'left';
    el.insertBefore(host, el.firstChild);
  }
  if (!host) { ui.editing = null; return; }
  if (node.md) { host.classList.remove('mm-md'); host.textContent = node.text || ''; }
  host.setAttribute('contenteditable', 'true');
  host.spellcheck = false;
  try { host.focus(); } catch (e) { /* ignore */ }
  try {
    if (!App.placeCaretAtEnd(host)) {
      var range = document.createRange();
      range.selectNodeContents(host); range.collapse(false);
      var sl = window.getSelection(); sl.removeAllRanges(); sl.addRange(range);
    }
  } catch (e) { /* ignore */ }
  var finished = false;
  function commit(save) {
    if (finished) return;
    finished = true;
    if (App.ui.editing && App.ui.editing.host === host) App.ui.editing = null;
    var rich = readEditableRich(host);
    var val = rich.plain;
    if (save) {
      var cur = Store.currentMap();
      var curNode = cur && cur.nodes[id];
      if (curNode && (val !== (curNode.text || '') || rich.html !== (curNode.textHtml || ''))) {
        Store.updateNode(cur.id, id, { text: val, textHtml: rich.html || null }, '修改文字');
        if (id === cur.rootId && (!cur.title || cur.title === '未命名导图') && val.trim()) Store.renameMap(cur.id, val.trim());
      }
    }
    App.refresh();
  }
  App.ui.editing.host = host;
  App.ui.editing.commit = commit;
  if (typeof FmtBar !== 'undefined') FmtBar.render();
  host.addEventListener('keydown', function (ev) {
    ev.stopPropagation();
    if (ev.key === 'Escape') { ev.preventDefault(); commit(false); }
    else if (ev.key === 'Enter' && ev.shiftKey && !ev.isComposing) {
      if (App.listAwareLineBreak(host)) ev.preventDefault();
    }
    else if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); commit(true); }
  });
  host.addEventListener('blur', function (ev) {
    var rt = ev && ev.relatedTarget;
    if (rt && rt.closest && (rt.closest('#fmt-bar') || rt.closest('.ui-color-pop'))) return;
    if (typeof FmtBar !== 'undefined' && FmtBar.isInteracting && FmtBar.isInteracting()) return;
    commit(true);
  });
  host.addEventListener('paste', function (ev) {
    ev.preventDefault();
    var text = (ev.clipboardData || window.clipboardData).getData('text/plain') || '';
    try { document.execCommand('insertText', false, text); } catch (e) { host.textContent += text; }
  });
};

App.startEditCell = function (nodeId, r, c, opts) {
  if (App.ui.editing && !(App.ui.editing.type === 'cell' && App.ui.editing.nodeId === nodeId)) App.commitActiveEdit();
  var map = Store.currentMap();
  var node = map && map.nodes[nodeId];
  if (!node || !node.table) return;
  var anchor = TableOps.anchorAt(node.table, r, c);
  if (!anchor) return;
  r = anchor.r; c = anchor.c;
  var ui = App.ui;
  ui.selection = [nodeId]; ui.summaryId = null; ui.relId = null;
  ui.tableSel = { nodeId: nodeId, r1: r, c1: c, r2: r, c2: c };
  ui.editing = { type: 'cell', nodeId: nodeId, r: r, c: c };
  ui.inspectorTab = 'node';
  App.refresh();
  var el = Renderer.nodeEl(nodeId);
  var host = el && el.querySelector('.mm-cell-text[data-r="' + r + '"][data-c="' + c + '"]');
  if (!host) { ui.editing = null; return; }
  var cell0 = anchor && anchor.cell;
  if (cell0 && cell0.md) { host.classList.remove('mm-md'); host.textContent = cell0.text || ''; }
  host.setAttribute('contenteditable', 'true');
  host.spellcheck = false;
  /* 直接键入字符进入编辑：用首字符替换原内容 */
  if (opts && typeof opts.initialText === 'string' && opts.initialText !== '') host.textContent = opts.initialText;
  try { host.focus(); } catch (e) { /* ignore */ }
  try {
    if (!App.placeCaretAtEnd(host)) {
      var range = document.createRange();
      range.selectNodeContents(host); range.collapse(false);
      var sl = window.getSelection(); sl.removeAllRanges(); sl.addRange(range);
    }
  } catch (e) { /* ignore */ }
  var finished = false;
  function commit(save, nav) {
    if (finished) return;
    finished = true;
    if (App.ui.editing && App.ui.editing.host === host) App.ui.editing = null;
    var rich = readEditableRich(host);
    var val = rich.plain;
    if (save) {
      var cur = Store.currentMap();
      var curNode = cur && cur.nodes[nodeId];
      var a2 = curNode && curNode.table && TableOps.anchorAt(curNode.table, r, c);
      if (a2 && (val !== (a2.cell.text || '') || rich.html !== (a2.cell.html || ''))) {
        Store.tableMutate(cur.id, nodeId, '编辑单元格', function (tt) { return TableOps.setCellText(tt, r, c, val, rich.html || ''); });
      }
    }
    App.refresh();
    if (save && nav && (nav.dr || nav.dc)) {
      App.moveTableCellSelection(nav.dr || 0, nav.dc || 0, false, !!nav.wrap);
    }
  }
  App.ui.editing.host = host;
  App.ui.editing.commit = commit;
  if (typeof FmtBar !== 'undefined') FmtBar.render();
  host.addEventListener('keydown', function (ev) {
    ev.stopPropagation();
    if (ev.key === 'Escape') { ev.preventDefault(); commit(false); }
    else if (ev.key === 'Enter' && !ev.isComposing) {
      if (ev.shiftKey) {
        /* Shift+Enter：单元格内强制换行（不提交、不切换单元格）；在编号/项目符号列表内自动新建下一项 */
        ev.preventDefault();
        if (App.listAwareLineBreak(host)) return;
        try { document.execCommand('insertLineBreak', false, null); }
        catch (e) {
          try { document.execCommand('insertText', false, '\n'); } catch (e2) { /* ignore */ }
        }
        return;
      }
      ev.preventDefault(); commit(true, { dr: 1, dc: 0, wrap: true });
    }
    else if (ev.key === 'Tab') { ev.preventDefault(); commit(true, { dr: 0, dc: ev.shiftKey ? -1 : 1, wrap: true }); }
  });
  host.addEventListener('blur', function (ev) {
    var rt = ev && ev.relatedTarget;
    if (rt && rt.closest && (rt.closest('#fmt-bar') || rt.closest('.ui-color-pop'))) return;
    if (typeof FmtBar !== 'undefined' && FmtBar.isInteracting && FmtBar.isInteracting()) return;
    commit(true);
  });
  host.addEventListener('paste', function (ev) {
    ev.preventDefault();
    var text = (ev.clipboardData || window.clipboardData).getData('text/plain') || '';
    try { document.execCommand('insertText', false, text); } catch (e) { host.textContent += text; }
  });
};

App.startEditLabel = function (kind, id) {
  var map = Store.currentMap();
  if (!map) return;
  var host = document.querySelector('#overlay-layer [data-kind="' + kind + '"][data-id="' + id + '"]');
  if (!host) return;
  host.setAttribute('contenteditable', 'true');
  host.spellcheck = false;
  host.focus();
  try {
    var range = document.createRange();
    range.selectNodeContents(host);
    var sl = window.getSelection(); sl.removeAllRanges(); sl.addRange(range);
  } catch (e) { /* ignore */ }
  var finished = false;
  function commit(save) {
    if (finished) return;
    finished = true;
    if (App.ui.editing && App.ui.editing.id === id) App.ui.editing = null;
    var val = (host.innerText != null ? host.innerText : host.textContent).replace(/\s+/g, ' ').trim();
    var mm = Store.currentMap();
    if (save && mm) {
      if (kind === 'summary') {
        var s2 = (mm.summaries || []).filter(function (x) { return x.id === id; })[0];
        if (s2 && val && val !== (s2.text || '')) Store.updateSummary(mm.id, id, { text: val });
      } else if (kind === 'rel') {
        var r2 = (mm.relationships || []).filter(function (x) { return x.id === id; })[0];
        if (r2 && val && val !== (r2.text || '')) Store.updateRelationship(mm.id, id, { text: val });
      } else if (kind === 'bound') {
        var b2 = (mm.boundaries || []).filter(function (x) { return x.id === id; })[0];
        if (b2 && val !== (b2.text || '')) Store.updateBoundary(mm.id, id, { text: val });
      }
    }
    App.refresh();
  }
  App.ui.editing = { type: 'label', kind: kind, id: id, host: host, commit: commit };
  host.addEventListener('keydown', function (ev) {
    ev.stopPropagation();
    if (ev.key === 'Escape') { ev.preventDefault(); commit(false); }
    else if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); commit(true); }
  });
  host.addEventListener('blur', function (ev) {
    var rt = ev && ev.relatedTarget;
    if (rt && rt.closest && (rt.closest('#fmt-bar') || rt.closest('.ui-color-pop'))) return;
    if (typeof FmtBar !== 'undefined' && FmtBar.isInteracting && FmtBar.isInteracting()) return;
    commit(true);
  });
};

/* ============================== 节点增删移 ============================== */
App.expandForSelection = function () {
  var map = Store.currentMap();
  var id = App.primaryId();
  if (!map || !id) return;
  var need = false, cur = Store.parentOf(map, id), guard = 0;
  while (cur && guard++ < 500) { if (cur.collapsed) need = true; cur = Store.parentOf(map, cur.id); }
  if (need) Store.expandAncestors(map.id, id);
};

App.addChildFlow = function () {
  if (App.ui.editing) App.commitActiveEdit();
  var map = Store.currentMap();
  if (!map) return;
  var parentId = App.primaryId() || map.rootId;
  var id = Store.addChild(map.id, parentId, '');
  if (!id) return;
  App.ui.selection = [id]; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
  App.refresh();
  Renderer.centerOnNode(id);
  App.startEditNode(id);
};

App.addSiblingFlow = function () {
  if (App.ui.editing) App.commitActiveEdit();
  var map = Store.currentMap();
  if (!map) return;
  var cur = App.primaryId();
  if (!cur || cur === map.rootId) { App.addChildFlow(); return; }
  var id = Store.addSibling(map.id, cur, '');
  if (!id) return;
  App.ui.selection = [id]; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
  App.refresh();
  Renderer.centerOnNode(id);
  App.startEditNode(id);
};

App.deleteSelection = function () {
  if (App.ui.editing) App.commitActiveEdit();
  var map = Store.currentMap();
  if (!map) return;
  var ui = App.ui;
  if (ui.summaryId) { Store.deleteSummary(map.id, ui.summaryId); ui.summaryId = null; App.refresh(); UI.toast('已删除概要'); return; }
  if (ui.relId) { Store.deleteRelationship(map.id, ui.relId); ui.relId = null; App.refresh(); UI.toast('已删除联系线'); return; }
  var ids = (ui.selection || []).filter(function (id) { return id !== map.rootId && map.nodes[id]; });
  if (!ids.length) {
    if (ui.selection.indexOf(map.rootId) >= 0) UI.toast('根节点不可删除', 'warn');
    return;
  }
  var linked = ids.filter(function (id) { return map.nodes[id] && map.nodes[id].linkMapId; });
  function doDelete() {
    var removed = Store.deleteNodes(map.id, ids);
    if (!removed) return;
    ui.selection = []; ui.tableSel = null; ui.inspectorTab = 'map';
    App.refresh();
    UI.toast('已删除 ' + removed + ' 个节点（Ctrl+Z 可撤销）');
  }
  if (linked.length) {
    UI.confirm({
      title: '删除节点',
      message: '所选节点中有 ' + linked.length + ' 个关联了子导图。\n删除后这些子导图会保留为独立导图（仍在左侧导图列表中）。\n\n确定继续吗？',
      okText: '删除', danger: true
    }).then(function (yes) { if (yes) doDelete(); });
  } else doDelete();
};

/* ============================== 剪贴板 / 副本 ============================== */
App.makeClipboard = function (map, roots) {
  var clip = { nodes: {}, roots: [] };
  roots.forEach(function (rid) {
    if (!map.nodes[rid]) return;
    Core.subtreeIds(map, rid).forEach(function (x) { clip.nodes[x] = Core.deepClone(map.nodes[x]); });
    clip.roots.push(rid);
  });
  return clip;
};
App.insertClipboard = function (mm, clip, parentId, index) {
  var parent = mm.nodes[parentId];
  if (!parent) return [];
  var out = [];
  var idx = (index == null) ? parent.children.length : index;
  clip.roots.forEach(function (rid) {
    var collect = [];
    (function walk(old) { var n = clip.nodes[old]; if (!n) return; collect.push(old); (n.children || []).forEach(walk); })(rid);
    var idMap = {};
    collect.forEach(function (old) { idMap[old] = Core.uid('n'); });
    collect.forEach(function (old) {
      var src = clip.nodes[old];
      var cp = Core.deepClone(src);
      cp.id = idMap[old];
      cp.children = (src.children || []).map(function (k) { return idMap[k]; }).filter(Boolean);
      delete cp.linkMapId;
      if (cp.linkNodeId) { if (idMap[cp.linkNodeId]) cp.linkNodeId = idMap[cp.linkNodeId]; else delete cp.linkNodeId; }
      if (cp.comments) cp.comments.forEach(function (c) { c.id = Core.uid('c'); });
      if (cp.attachments) cp.attachments.forEach(function (a) { a.id = Core.uid('a'); });
      mm.nodes[cp.id] = cp;
    });
    var nrid = idMap[rid];
    var pos = Math.min(idx, parent.children.length);
    parent.children.splice(pos, 0, nrid);
    if (index != null) idx++;
    out.push(nrid);
  });
  parent.collapsed = false;
  out.forEach(function (id) { Core.subtreeIds(mm, id).forEach(function (x) { if (mm.nodes[x]) mm.nodes[x].collapsed = false; }); });
  return out;
};
function topLevelIds(map, ids) {
  return ids.filter(function (id) {
    return !ids.some(function (o) { return o !== id && Core.isDescendant(map, o, id); });
  });
}
App.copySelection = function (cut) {
  var map = Store.currentMap();
  if (!map) return;
  var ids = (App.ui.selection || []).filter(function (id) { return id !== map.rootId && map.nodes[id]; });
  if (!ids.length) { UI.toast('请先选中要' + (cut ? '剪切' : '复制') + '的节点（根节点除外）', 'warn'); return; }
  var roots = topLevelIds(map, ids);
  App.ui.clipboard = App.makeClipboard(map, roots);
  if (cut) {
    Store.deleteNodes(map.id, roots);
    App.ui.selection = []; App.ui.tableSel = null; App.ui.inspectorTab = 'map';
    App.refresh();
  }
  UI.toast((cut ? '已剪切 ' : '已复制 ') + roots.length + ' 个节点', 'success', 1400);
};
App.pasteClipboard = function () {
  if (App.ui.editing) App.commitActiveEdit();
  var map = Store.currentMap();
  var clip = App.ui.clipboard;
  if (!map || !clip || !clip.roots.length) { UI.toast('剪贴板为空：先选中节点并复制（Ctrl+C）', 'warn'); return; }
  var parentId = App.primaryId() || map.rootId;
  var newRoots = [];
  var ok = Store.mutate('粘贴节点', function (ws) {
    var mm = Store.mapById(map.id);
    if (!mm || !mm.nodes[parentId]) return false;
    newRoots = App.insertClipboard(mm, clip, parentId, null);
    mm.updatedAt = Date.now();
    return newRoots.length > 0;
  });
  if (ok && newRoots.length) {
    App.ui.selection = newRoots; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
    App.expandForSelection();
    App.refresh();
    UI.toast('已粘贴 ' + newRoots.length + ' 个节点', 'success', 1400);
  }
};
/* ============================== 粘贴：外部表格（Excel / Word / Markdown）转为表格节点 ============================== */
App.requestPaste = function () {
  App._pasteHandled = false;
  setTimeout(function () {
    if (App._pasteHandled) return;
    if (App.ui.clipboard && App.ui.clipboard.roots && App.ui.clipboard.roots.length) {
      App.pasteClipboard();
    } else {
      UI.toast('剪贴板中没有识别到表格或已复制的节点：可从 Excel / Word 复制表格后直接 Ctrl+V', 'warn', 3000);
    }
  }, 140);
};

App.parseHtmlTable = function (html) {
  try {
    var src = String(html || '');
    if (!/<table[\s>]/i.test(src)) return null;
    var doc = new DOMParser().parseFromString(src, 'text/html');
    var tbl = doc.querySelector('table');
    if (!tbl) return null;
    function extract(n) {
      if (n.nodeType === 3) return n.nodeValue;
      if (n.nodeType !== 1) return '';
      var tag = n.tagName.toUpperCase();
      if (tag === 'BR') return '\n';
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IMG' || tag === 'SVG' || tag === 'OBJECT') return '';
      if (tag === 'UL' || tag === 'OL') {
        var out = '', idx = 1;
        Array.prototype.forEach.call(n.children, function (li) {
          if (li.tagName && li.tagName.toUpperCase() === 'LI') {
            out += '\n' + (tag === 'OL' ? (idx++ + '. ') : '• ') + extract(li).trim();
          }
        });
        return out;
      }
      if (tag === 'DIV' || tag === 'P') {
        var inner = '';
        for (var i = 0; i < n.childNodes.length; i++) inner += extract(n.childNodes[i]);
        return inner && inner.trim() ? ('\n' + inner.trim()) : '';
      }
      var o = '';
      for (var k = 0; k < n.childNodes.length; k++) o += extract(n.childNodes[k]);
      return o;
    }
    function cleanText(s) {
      return String(s == null ? '' : s).replace(/\u00a0/g, ' ').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    }
    function rgbHex(c) {
      if (!c) return '';
      c = String(c).trim();
      if (/^#[0-9a-fA-F]{6}$/.test(c)) return c.toUpperCase();
      if (/^#[0-9a-fA-F]{3}$/.test(c)) return ('#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3]).toUpperCase();
      var m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(c);
      if (m) {
        function h2(v) { var x = Math.max(0, Math.min(255, Math.round(Number(v)))).toString(16); return x.length < 2 ? '0' + x : x; }
        return ('#' + h2(m[1]) + h2(m[2]) + h2(m[3])).toUpperCase();
      }
      return '';
    }
    var trs = Array.prototype.slice.call(tbl.rows || []);
    if (!trs.length) return null;
    var grid = [], occupied = [], maxC = 0;
    function ensure(r) {
      while (grid.length <= r) { grid.push([]); occupied.push([]); }
    }
    function isOcc(r, c) { return !!(occupied[r] && occupied[r][c]); }
    trs.forEach(function (tr, r) {
      ensure(r);
      var c = 0;
      Array.prototype.forEach.call(tr.cells || [], function (cell) {
        while (isOcc(r, c)) c++;
        var cs = parseInt(cell.getAttribute('colspan') || '1', 10) || 1;
        var rs = parseInt(cell.getAttribute('rowspan') || '1', 10) || 1;
        cs = Math.max(1, Math.min(cs, 20));
        rs = Math.max(1, Math.min(rs, 60));
        var txt = cleanText(extract(cell));
        var obj = { text: txt };
        if (cs > 1) obj.cs = cs;
        if (rs > 1) obj.rs = rs;
        if (cell.tagName === 'TH') obj.bold = true;
        var st = cell.style || {};
        var fw = String(st.fontWeight || '').toLowerCase();
        if (fw === 'bold' || fw === 'bolder' || parseInt(fw, 10) >= 600) obj.bold = true;
        if (cell.tagName === 'STRONG' || cell.tagName === 'B') obj.bold = true;
        var bg = rgbHex(st.backgroundColor || cell.getAttribute('bgcolor'));
        if (bg && bg !== '#FFFFFF') obj.bg = bg;
        var col = rgbHex(st.color);
        if (col) obj.color = col;
        var al = String(st.textAlign || cell.getAttribute('align') || '').toLowerCase();
        if (al === 'left' || al === 'center' || al === 'right') obj.h = al;
        var va = String(st.verticalAlign || cell.getAttribute('valign') || '').toLowerCase();
        if (va === 'top' || va === 'middle' || va === 'bottom') obj.v = va;
        for (var rr = r; rr < r + rs; rr++) {
          ensure(rr);
          for (var cc = c; cc < c + cs; cc++) {
            occupied[rr][cc] = true;
            if (rr === r && cc === c) grid[rr][cc] = obj;
          }
        }
        c += cs;
        if (c > maxC) maxC = c;
      });
    });
    if (!maxC || !grid.length) return null;
    var rows = grid.length;
    for (var r0 = 0; r0 < rows; r0++) {
      ensure(r0);
      for (var c0 = 0; c0 < maxC; c0++) {
        if (grid[r0][c0]) continue;
        grid[r0][c0] = occupied[r0] && occupied[r0][c0] ? null : { text: '' };
      }
      if (grid[r0].length < maxC) while (grid[r0].length < maxC) grid[r0].push({ text: '' });
      grid[r0].length = maxC;
    }
    return { rows: rows, cols: maxC, cells: grid, headerRow: true };
  } catch (e) { return null; }
};

App.parseTextTable = function (text) {
  try {
    var src = String(text == null ? '' : text).replace(/\r/g, '');
    if (!src.trim()) return null;
    var lines = src.split('\n');
    while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
    if (!lines.length) return null;
    /* Markdown 管道表格 */
    if (lines.length >= 2 && lines[0].indexOf('|') >= 0) {
      function mrow(line) {
        var t = line.trim();
        if (t.charAt(0) === '|') t = t.slice(1);
        if (t.charAt(t.length - 1) === '|') t = t.slice(0, -1);
        return t.split('|').map(function (x) { return x.trim(); });
      }
      var sep = mrow(lines[1]);
      var isSep = sep.length > 0 && sep.every(function (x) { return /^:?-{2,}:?$/.test(x); });
      if (isSep) {
        var hdr = mrow(lines[0]);
        var body = lines.slice(2).filter(function (l) { return l.indexOf('|') >= 0; }).map(mrow);
        var colsM = Math.max(hdr.length, body.reduce(function (m, r) { return Math.max(m, r.length); }, 0));
        var rowsM = [hdr].concat(body);
        return {
          rows: rowsM.length, cols: colsM, headerRow: true,
          cells: rowsM.map(function (r) { var row = []; for (var c = 0; c < colsM; c++) row.push({ text: r[c] == null ? '' : r[c] }); return row; })
        };
      }
    }
    /* TSV（Excel / 表格软件复制为纯文本时制表符分隔） */
    if (src.indexOf('\t') >= 0) {
      var rowsT = lines.map(function (l) { return l.split('\t'); });
      var hasMulti = rowsT.some(function (r) { return r.length >= 2; });
      if (!hasMulti) return null;
      var colsT = rowsT.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
      return {
        rows: rowsT.length, cols: colsT, headerRow: true,
        cells: rowsT.map(function (r) { var row = []; for (var c = 0; c < colsT; c++) row.push({ text: r[c] == null ? '' : String(r[c]).trim() }); return row; })
      };
    }
    return null;
  } catch (e) { return null; }
};

App.pasteTableObject = function (tbl) {
  if (!tbl || !tbl.rows || !tbl.cols) { UI.toast('未识别到有效表格内容', 'warn', 2400); return null; }
  var map = Store.currentMap();
  if (!map) return null;
  if (App.ui.editing) App.commitActiveEdit();
  var parentId = App.primaryId() || map.rootId;
  if (!map.nodes[parentId]) parentId = map.rootId;
  var id = Store.addTableNode(map.id, parentId, tbl, '', '粘贴表格');
  if (!id) { UI.toast('粘贴表格失败', 'error', 2400); return null; }
  App.ui.selection = [id]; App.ui.summaryId = null; App.ui.relId = null;
  App.ui.tableSel = { nodeId: id, r1: 0, c1: 0, r2: 0, c2: 0 };
  App.ui.inspectorTab = 'node';
  App.expandForSelection();
  App.refresh();
  Renderer.centerOnNode(id);
  App.positionQuickBars();
  UI.toast('已粘贴为 ' + tbl.rows + '×' + tbl.cols + ' 表格节点（双击单元格可编辑，Ctrl+Z 可撤销）', 'success', 3200);
  return id;
};

App.handlePasteEvent = function (html, text) {
  var tbl = null;
  if (html && /<table[\s>]/i.test(html)) tbl = App.parseHtmlTable(html);
  if (!tbl && text) tbl = App.parseTextTable(text);
  if (tbl) { App._pasteHandled = true; return App.pasteTableObject(tbl); }
  return null;
};

App.duplicateSelection = function () {
  if (App.ui.editing) App.commitActiveEdit();
  var map = Store.currentMap();
  if (!map) return;
  var ui = App.ui;
  var ids = (ui.selection || []).filter(function (id) { return id !== map.rootId && map.nodes[id]; });
  if (!ids.length) { UI.toast('请先选中要创建副本的节点（根节点除外）', 'warn'); return; }
  var roots = topLevelIds(map, ids);
  var clip = App.makeClipboard(map, roots);
  var newRoots = [];
  var ok = Store.mutate('创建副本', function () {
    var mm = Store.mapById(map.id);
    roots.forEach(function (rid) {
      var p = Store.parentOf(mm, rid);
      if (!p) return;
      var idx = p.children.indexOf(rid);
      var made = App.insertClipboard(mm, clip, p.id, idx + 1);
      newRoots = newRoots.concat(made);
    });
    return newRoots.length > 0;
  });
  if (ok) {
    ui.selection = newRoots; ui.summaryId = null; ui.relId = null; ui.tableSel = null; ui.inspectorTab = 'node';
    App.refresh();
    UI.toast('已创建 ' + newRoots.length + ' 个副本', 'success', 1400);
  }
};

/* ============================== 历史 ============================== */
App.afterHistory = function (label, verb) {
  var ui = App.ui;
  ui.editing = null; ui.pendingRelFrom = null; ui.pendingNodeLinkFrom = null; ui.pendingMoveNodes = null;
  App.cancelPendingRel();
  var focus = (typeof Store.lastHistoryFocus === 'function') ? Store.lastHistoryFocus() : null;
  var beforeMapId = Store.currentMapId();
  var map = Store.currentMap();
  if (!map) return;
  var targetId = null;
  if (focus) {
    var fm = focus.mapId ? Store.mapById(focus.mapId) : null;
    if (fm) {
      if (fm.id !== map.id) {
        Store.setActiveMap(fm.id);
        ui.selection = []; ui.summaryId = null; ui.relId = null; ui.tableSel = null; ui.inspectorTab = 'map';
        ui.outlineCollapsed = {}; ui.horizCollapsed = {};
        map = Store.currentMap();
      }
      if (focus.nodeId && map.nodes[focus.nodeId]) targetId = focus.nodeId;
      else if (focus.parentId && map.nodes[focus.parentId]) targetId = focus.parentId;
    } else {
      map = Store.currentMap();
      if (focus.nodeId && map.nodes[focus.nodeId]) targetId = focus.nodeId;
      else if (focus.parentId && map.nodes[focus.parentId]) targetId = focus.parentId;
    }
  }
  /* 定位到目标节点：自动展开其被折叠的上级（直接展开，不产生新的撤销记录） */
  if (targetId) {
    var cur = Store.parentOf(map, targetId), guard = 0, expanded = false;
    while (cur && guard++ < 500) {
      if (cur.collapsed) { cur.collapsed = false; expanded = true; }
      cur = Store.parentOf(map, cur.id);
    }
    if (expanded) Store.persist();
  }
  ui.selection = (ui.selection || []).filter(function (id) { return map.nodes[id]; });
  if (targetId) {
    ui.selection = [targetId]; ui.summaryId = null; ui.relId = null; ui.inspectorTab = 'node';
  }
  if (focus && focus.cell && targetId && map.nodes[targetId] && map.nodes[targetId].table) {
    var ft = map.nodes[targetId].table;
    var fr = Math.max(0, Math.min(Number(focus.cell.r) || 0, ft.rows - 1));
    var fc = Math.max(0, Math.min(Number(focus.cell.c) || 0, ft.cols - 1));
    var anc = TableOps.anchorAt(ft, fr, fc);
    if (anc) { fr = anc.r; fc = anc.c; }
    ui.tableSel = { nodeId: targetId, r1: fr, c1: fc, r2: fr, c2: fc };
    ui.inspectorTab = 'node';
  } else if (!targetId && ui.tableSel) {
    var tn = map.nodes[ui.tableSel.nodeId];
    if (!tn || !tn.table) ui.tableSel = null;
    else {
      var rg = TableOps.normRange(tn.table, ui.tableSel);
      ui.tableSel = { nodeId: ui.tableSel.nodeId, r1: rg.r1, c1: rg.c1, r2: rg.r2, c2: rg.c2 };
    }
  } else if (targetId) {
    ui.tableSel = null;
  }
  if (ui.summaryId && !(map.summaries || []).some(function (x) { return x.id === ui.summaryId; })) ui.summaryId = null;
  if (ui.relId && !(map.relationships || []).some(function (x) { return x.id === ui.relId; })) ui.relId = null;
  if (!ui.selection.length && !ui.summaryId && !ui.relId) ui.inspectorTab = 'map';
  ui.search = { query: '', open: false, results: [], matches: [], current: null, active: -1 };
  var si = document.getElementById('search-input'); if (si) si.value = '';
  App.refresh();
  if (App.isListView()) {
    if (targetId) {
      var it = null;
      if (ui.viewMode === 'outline' && typeof OutlineView !== 'undefined') it = OutlineView.itemEl(targetId);
      else if (ui.viewMode === 'horiz' && typeof HorizView !== 'undefined') it = HorizView.itemEl(targetId);
      else if (ui.viewMode === 'nested' && typeof NestedView !== 'undefined') it = NestedView.itemEl(targetId);
      if (it && it.scrollIntoView) it.scrollIntoView({ block: 'center' });
    }
  } else {
    var prevZoom = (App.ui && App.ui.zoom) ? App.ui.zoom : 1;
    if (targetId) {
      /* 撤销/重做定位到具体节点：切图时不缩小到整图适应（会变成 20% 看不清），
         而按可读比例（沿用 60%~125% 的当前缩放，否则 90%）居中到目标节点 */
      var zf = Renderer.focusNode(targetId, { zoom: (prevZoom >= 0.6 && prevZoom <= 1.25) ? prevZoom : 0.9 });
      if (!zf) Renderer.centerOnNode(targetId);
      App.positionQuickBars();
    } else if (beforeMapId !== map.id) {
      Renderer.fitView();
    }
  }
  if (targetId && typeof App.flashNode === 'function') App.flashNode(targetId);
  if (label) UI.toast(verb + '：' + label, 'success', 1500);
};
App.undo = function () {
  if (App.ui.editing) App.commitActiveEdit();
  var label = Store.undo();
  if (!label) { UI.toast('没有可撤销的操作', 'warn', 1300); return; }
  App.afterHistory(label, '已撤销');
};
App.redo = function () {
  if (App.ui.editing) App.commitActiveEdit();
  var label = Store.redo();
  if (!label) { UI.toast('没有可重做的操作', 'warn', 1300); return; }
  App.afterHistory(label, '已重做');
};

/* ============================== 表格框选 ============================== */
App.updateTableSelClasses = function (nodeId, tsOverride) {
  var el = Renderer.nodeEl(nodeId);
  if (!el) return;
  var ts = (tsOverride === undefined) ? App.ui.tableSel : tsOverride;
  var node = Store.nodeOf(Store.currentMapId(), nodeId);
  if (!node || !node.table) return;
  var rg = (ts && ts.nodeId === nodeId) ? TableOps.normRange(node.table, ts) : null;
  Array.prototype.forEach.call(el.querySelectorAll('.mm-td'), function (td) {
    if (!rg) { td.classList.remove('mm-sel'); return; }
    var r = Number(td.dataset.r), c = Number(td.dataset.c);
    var rs = td.rowSpan || 1, cs = td.colSpan || 1;
    var inter = !(r + rs - 1 < rg.r1 || r > rg.r2 || c + cs - 1 < rg.c1 || c > rg.c2);
    td.classList.toggle('mm-sel', inter);
  });
};

/* 选中表格单元格（轻量：不重绘画布） */
App.selectTableCell = function (nodeId, r, c, shift) {
  var ui = App.ui, map = Store.currentMap();
  var node = map && map.nodes[nodeId];
  if (!node || !node.table) return;
  var prev = ui.tableSel;
  ui.selection = [nodeId]; ui.summaryId = null; ui.relId = null; ui.inspectorTab = 'node';
  if (shift && prev && prev.nodeId === nodeId) {
    ui.tableSel = { nodeId: nodeId, r1: prev.r1, c1: prev.c1, r2: r, c2: c };
  } else {
    ui.tableSel = { nodeId: nodeId, r1: r, c1: c, r2: r, c2: c };
  }
  App.syncCanvasSelection();
  App.updateTableSelClasses(nodeId);
  if (prev && prev.nodeId !== nodeId) App.updateTableSelClasses(prev.nodeId, null);
  Inspector.render();
  App.syncToolbar();
  App.updateStatusBar();
  TableBar.render();
  if (typeof FmtBar !== 'undefined') FmtBar.render();
  App.positionQuickBars();
};

/* ---------- 表格键盘导航 / 清空 / 列宽行高拖拽 ---------- */
App.moveTableCellSelection = function (dr, dc, extend, wrap) {
  var ui = App.ui, ts = ui.tableSel;
  if (!ts) return false;
  var map = Store.currentMap(), node = map && map.nodes[ts.nodeId];
  if (!node || !node.table) return false;
  var t = node.table;
  var start = TableOps.anchorAt(t, ts.r2, ts.c2) || TableOps.anchorAt(t, ts.r1, ts.c1);
  if (!start) return false;
  function step(from, rr, cc) {
    var r = from.r, c = from.c, guard = 0;
    while (guard++ < 2000) {
      r += rr; c += cc;
      if (r < 0 || c < 0 || r >= t.rows || c >= t.cols) return null;
      var a = TableOps.anchorAt(t, r, c);
      if (a && (a.r !== from.r || a.c !== from.c)) return a;
      if (rr === 0 && cc === 0) return null;
    }
    return null;
  }
  var target = step(start, dr, dc);
  if (!target && wrap) {
    var a2, rr2, cc2;
    if (dr > 0) {
      for (var c1 = start.c + 1; c1 < t.cols && !target; c1++)
        for (var r1 = 0; r1 < t.rows; r1++) { a2 = TableOps.anchorAt(t, r1, c1); if (a2 && a2.c === c1) { target = a2; break; } }
    } else if (dr < 0) {
      for (var c2 = start.c - 1; c2 >= 0 && !target; c2--)
        for (var r2 = t.rows - 1; r2 >= 0; r2--) { a2 = TableOps.anchorAt(t, r2, c2); if (a2 && a2.c === c2) { target = a2; break; } }
    } else if (dc > 0) {
      for (var r3 = start.r + 1; r3 < t.rows && !target; r3++)
        for (var c3 = 0; c3 < t.cols; c3++) { a2 = TableOps.anchorAt(t, r3, c3); if (a2 && a2.r === r3) { target = a2; break; } }
    } else if (dc < 0) {
      for (var r4 = start.r - 1; r4 >= 0 && !target; r4--)
        for (var c4 = t.cols - 1; c4 >= 0; c4--) { a2 = TableOps.anchorAt(t, r4, c4); if (a2 && a2.r === r4) { target = a2; break; } }
    }
  }
  if (!target) return false;
  if (extend) {
    ts.r2 = target.r; ts.c2 = target.c;
    App.updateTableSelClasses(ts.nodeId);
    TableBar.render();
    Inspector.render();
    App.updateStatusBar();
    return true;
  }
  App.selectTableCell(ts.nodeId, target.r, target.c, false);
  return true;
};

App.clearTableSelection = function () {
  var ts = App.ui.tableSel;
  if (!ts) return;
  var map = Store.currentMap(), node = map && map.nodes[ts.nodeId];
  if (!node || !node.table) return;
  var changed = false;
  Store.tableMutate(map.id, ts.nodeId, '清空单元格', function (tt) {
    var anchors = TableOps.anchorsIn(tt, ts);
    anchors.forEach(function (a) {
      if ((a.cell.text || '') !== '' || a.cell.html) {
        a.cell.text = ''; delete a.cell.html; changed = true;
      }
    });
    return changed;
  });
  if (changed) { App.refresh(); UI.toast('已清空选中单元格内容（Ctrl+Z 可撤销）', 'success', 1600); }
};

/* ---------- 表格尺寸测量 / 设置 / 拖拽（含最后一列、最后一行、整体宽高与节点同步） ---------- */
App.tableMetrics = function (nodeId) {
  var map = Store.currentMap(), node = map && map.nodes[nodeId];
  if (!node || !node.table) return null;
  var t = node.table;
  var cols = [], rows = [], i;
  var z = (App.ui && App.ui.zoom) ? App.ui.zoom : 1;
  if (!(z > 0.01)) z = 1;
  var domCol = {}, domRow = {};
  var nodeEl = (App.ui.viewMode === 'map' && typeof Renderer !== 'undefined') ? Renderer.nodeEl(nodeId) : null;
  var wrap = nodeEl && nodeEl.querySelector('.mm-table-wrap');
  var tb = wrap && wrap.querySelector('table.mm-table');
  if (tb) {
    Array.prototype.forEach.call(tb.querySelectorAll('td.mm-td'), function (td) {
      var rr = td.getBoundingClientRect();
      if ((td.colSpan || 1) === 1) {
        var c = Number(td.dataset.c);
        if (c >= 0 && c < t.cols) { var w = rr.width / z; if (!domCol[c] || w > domCol[c]) domCol[c] = w; }
      }
      if ((td.rowSpan || 1) === 1) {
        var r = Number(td.dataset.r);
        if (r >= 0 && r < t.rows) { var h = rr.height / z; if (!domRow[r] || h > domRow[r]) domRow[r] = h; }
      }
    });
  }
  var sumW = 0, sumH = 0;
  for (i = 0; i < t.cols; i++) {
    var cw = Array.isArray(t.colWidths) ? Number(t.colWidths[i]) : 0;
    if (!(cw >= 30 && cw <= 2000)) cw = domCol[i] || 132;
    cw = Math.max(30, Math.round(cw));
    cols.push(cw); sumW += cw;
  }
  for (i = 0; i < t.rows; i++) {
    var rh = Array.isArray(t.rowHeights) ? Number(t.rowHeights[i]) : 0;
    if (!(rh >= 24 && rh <= 1600)) rh = domRow[i] || 44;
    rh = Math.max(24, Math.round(rh));
    rows.push(rh); sumH += rh;
  }
  return { cols: cols, rows: rows, totalW: sumW, totalH: sumH };
};

/* 把数组总和调整为 target：增大时优先最后一列/行吸收；减小时先缩最后一列/行，再按比例缩其它，保证总和准确 */
function fitTotalArray(base, target, min, max) {
  var arr = base.map(function (v) { return Math.round(Core.clamp(Number(v) || min, min, max)); });
  var n = arr.length;
  if (!n) return arr;
  var tgt = Math.round(Core.clamp(Number(target) || (min * n), min * n, max * n));
  function sumOf() { var s = 0; for (var i = 0; i < n; i++) s += arr[i]; return s; }
  var sum = sumOf();
  if (tgt > sum) {
    var addNeed = tgt - sum;
    /* 先加最后一列/行，再依次补到前面有空间的列/行 */
    for (var i = n - 1; i >= 0 && addNeed > 0; i--) {
      var room = max - arr[i];
      var give = Math.min(room, addNeed);
      arr[i] += give; addNeed -= give;
    }
  } else if (tgt < sum) {
    var cutNeed = sum - tgt;
    /* 先缩最后一列/行，再按比例缩其余 */
    var takeLast = Math.min(cutNeed, arr[n - 1] - min);
    arr[n - 1] -= takeLast; cutNeed -= takeLast;
    if (cutNeed > 0 && n > 1) {
      var room2 = 0;
      for (var j = 0; j < n - 1; j++) room2 += arr[j] - min;
      var rem = Math.min(cutNeed, room2);
      if (room2 > 0) {
        for (var k = 0; k < n - 1; k++) {
          var can = arr[k] - min;
          if (can <= 0) continue;
          var cut = Math.floor(rem * can / room2);
          cut = Math.min(can, cut);
          arr[k] -= cut;
        }
      }
    }
    /* 处理取整余数：逐列扣减到目标总和 */
    var over = sumOf() - tgt;
    var guard = 0;
    while (over > 0 && guard++ < n * (max + 1)) {
      var moved = false;
      for (var q = n - 1; q >= 0 && over > 0; q--) {
        if (arr[q] > min) { arr[q] -= 1; over -= 1; moved = true; }
      }
      if (!moved) break;
    }
  }
  /* 最终校正（整数总和精确等于目标） */
  var guard2 = 0;
  while (sumOf() !== tgt && guard2++ < n * (max + 1)) {
    var d = tgt - sumOf();
    if (d > 0) {
      var okAdd = false;
      for (var p = n - 1; p >= 0; p--) if (arr[p] < max) { arr[p] += 1; okAdd = true; break; }
      if (!okAdd) break;
    } else {
      var okCut = false;
      for (var r = n - 1; r >= 0; r--) if (arr[r] > min) { arr[r] -= 1; okCut = true; break; }
      if (!okCut) break;
    }
  }
  return arr;
}

/* 统一设置表格尺寸：patch 可含 totalW / lastColW / totalH / lastRowH / colWidths / rowHeights */
App.setTableDims = function (nodeId, patch, label) {
  var map = Store.currentMap(), node = map && map.nodes[nodeId];
  if (!node || !node.table) return false;
  patch = patch || {};
  var tm = App.tableMetrics(nodeId);
  if (!tm) return false;
  var cols = patch.colWidths ? patch.colWidths.slice() : tm.cols.slice();
  var rows = patch.rowHeights ? patch.rowHeights.slice() : tm.rows.slice();
  if (patch.lastColW != null && isFinite(Number(patch.lastColW))) cols[cols.length - 1] = Number(patch.lastColW);
  if (patch.totalW != null && isFinite(Number(patch.totalW))) cols = fitTotalArray(cols, Number(patch.totalW), 30, 2000);
  if (patch.lastRowH != null && isFinite(Number(patch.lastRowH))) rows[rows.length - 1] = Number(patch.lastRowH);
  if (patch.totalH != null && isFinite(Number(patch.totalH))) rows = fitTotalArray(rows, Number(patch.totalH), 24, 1600);
  var ok = Store.tableMutate(map.id, nodeId, label || '调整表格尺寸', function (tt) {
    TableOps.setColWidths(tt, cols);
    TableOps.setRowHeights(tt, rows);
    return true;
  });
  if (ok) App.refresh();
  return ok;
};

App.startTableResize = function (ev, handle) {
  var kind = handle.classList.contains('mm-table-rz-col') ? 'col' : 'row';
  var nodeId = handle.dataset.node;
  var idx = parseInt(kind === 'col' ? handle.dataset.c : handle.dataset.r, 10);
  var map = Store.currentMap(), node = map && map.nodes[nodeId];
  if (!node || !node.table) return;
  var t = node.table;
  var wrap = handle.closest('.mm-table-wrap'), tb = wrap && wrap.querySelector('table.mm-table');
  if (!wrap || !tb) return;
  var wrapRect = wrap.getBoundingClientRect();
  var z = (App.ui && App.ui.zoom) ? App.ui.zoom : 1;
  if (!(z > 0.01)) z = 1;
  var tm = App.tableMetrics(nodeId);
  var base = kind === 'col' ? tm.cols.slice() : tm.rows.slice();
  var isOuter = idx === (kind === 'col' ? t.cols - 1 : t.rows - 1);
  var sx = ev.clientX, sy = ev.clientY;
  var guide = document.createElement('div');
  guide.className = kind === 'col' ? 'mm-rz-guide-v' : 'mm-rz-guide-h';
  var hr = handle.getBoundingClientRect();
  if (kind === 'col') {
    guide.style.left = Math.round(hr.left + hr.width / 2) + 'px';
    guide.style.top = Math.round(wrapRect.top) + 'px';
    guide.style.height = Math.round(wrapRect.height) + 'px';
  } else {
    guide.style.left = Math.round(wrapRect.left) + 'px';
    guide.style.top = Math.round(hr.top + hr.height / 2) + 'px';
    guide.style.width = Math.round(wrapRect.width) + 'px';
  }
  document.body.appendChild(guide);
  function onMove(e) {
    if (kind === 'col') guide.style.left = Math.round(hr.left + hr.width / 2 + (e.clientX - sx)) + 'px';
    else guide.style.top = Math.round(hr.top + hr.height / 2 + (e.clientY - sy)) + 'px';
  }
  function onUp(e) {
    document.removeEventListener('mousemove', onMove, true);
    document.removeEventListener('mouseup', onUp, true);
    if (guide.parentNode) guide.parentNode.removeChild(guide);
    var rawDx = e.clientX - sx, rawDy = e.clientY - sy;
    if (Math.abs(kind === 'col' ? rawDx : rawDy) < 2) return;
    var dx = rawDx / z, dy = rawDy / z;
    var arr = base.slice();
    if (kind === 'col') {
      arr[idx] = Math.round(Core.clamp(base[idx] + dx, 30, 2000));
      Store.tableMutate(map.id, nodeId, isOuter ? '调整表格宽度' : '调整列宽', function (tt) { return TableOps.setColWidths(tt, arr); });
      UI.toast(isOuter ? ('表格整体宽度 / 最后一列宽度调整为 ' + arr[idx] + 'px，节点宽度同步变化（可 Ctrl+Z 撤销）') : ('第 ' + (idx + 1) + ' 列宽度调整为 ' + arr[idx] + 'px（可 Ctrl+Z 撤销）'), 'success', 1900);
    } else {
      arr[idx] = Math.round(Core.clamp(base[idx] + dy, 24, 1600));
      Store.tableMutate(map.id, nodeId, isOuter ? '调整表格高度' : '调整行高', function (tt) { return TableOps.setRowHeights(tt, arr); });
      UI.toast(isOuter ? ('表格整体高度 / 最后一行高度调整为 ' + arr[idx] + 'px，节点高度同步变化（可 Ctrl+Z 撤销）') : ('第 ' + (idx + 1) + ' 行高度调整为 ' + arr[idx] + 'px（可 Ctrl+Z 撤销）'), 'success', 1900);
    }
    App.refresh();
  }
  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('mouseup', onUp, true);
};

/* 节点宽高拖拽：普通节点写入 width/height；表格节点同步调整表格整体宽高（列宽/行高） */
App.startNodeResize = function (ev, handle) {
  var kind = handle.classList.contains('mm-node-rz-w') ? 'w' : 'h';
  var el = handle.closest('.mm-node');
  var nodeId = handle.dataset.node || (el && el.dataset.id);
  var map = Store.currentMap(), node = map && map.nodes[nodeId];
  if (!node || !el) return;
  var wrap = el.querySelector('.mm-table-wrap');
  var baseW = el.offsetWidth, baseH = el.offsetHeight;
  var tm = node.table ? App.tableMetrics(nodeId) : null;
  var z = (App.ui && App.ui.zoom) ? App.ui.zoom : 1;
  if (!(z > 0.01)) z = 1;
  var sx = ev.clientX, sy = ev.clientY;
  var guide = document.createElement('div');
  guide.className = kind === 'w' ? 'mm-rz-guide-v' : 'mm-rz-guide-h';
  var er = el.getBoundingClientRect();
  if (kind === 'w') {
    guide.style.left = Math.round(er.right) + 'px';
    guide.style.top = Math.round(er.top) + 'px';
    guide.style.height = Math.round(er.height) + 'px';
  } else {
    guide.style.left = Math.round(er.left) + 'px';
    guide.style.top = Math.round(er.bottom) + 'px';
    guide.style.width = Math.round(er.width) + 'px';
  }
  document.body.appendChild(guide);
  function onMove(e) {
    if (kind === 'w') guide.style.left = Math.round(er.right + (e.clientX - sx)) + 'px';
    else guide.style.top = Math.round(er.bottom + (e.clientY - sy)) + 'px';
  }
  function onUp(e) {
    document.removeEventListener('mousemove', onMove, true);
    document.removeEventListener('mouseup', onUp, true);
    if (guide.parentNode) guide.parentNode.removeChild(guide);
    var dx = (e.clientX - sx) / z, dy = (e.clientY - sy) / z;
    if (Math.abs(kind === 'w' ? dx : dy) < 2) return;
    if (node.table) {
      var cols = tm.cols.slice(), rows = tm.rows.slice();
      if (kind === 'w') cols = fitTotalArray(cols, tm.totalW + dx, 30, 2000);
      else rows = fitTotalArray(rows, tm.totalH + dy, 24, 1600);
      Store.tableMutate(map.id, nodeId, '调整表格尺寸', function (tt) {
        if (kind === 'w') TableOps.setColWidths(tt, cols); else TableOps.setRowHeights(tt, rows);
        return true;
      });
      UI.toast(kind === 'w' ? ('已同步调整表格宽度为 ' + cols.reduce(function (a, b) { return a + b; }, 0) + 'px') : ('已同步调整表格高度为 ' + rows.reduce(function (a, b) { return a + b; }, 0) + 'px'), 'success', 1800);
    } else {
      var patch = {};
      if (kind === 'w') patch.width = Math.round(Core.clamp(baseW + dx, 40, 2000));
      else patch.height = Math.round(Core.clamp(baseH + dy, 24, 1600));
      Store.updateNode(map.id, nodeId, patch, '调整节点尺寸');
      UI.toast(kind === 'w' ? ('节点宽度调整为 ' + patch.width + 'px') : ('节点高度调整为 ' + patch.height + 'px'), 'success', 1600);
    }
    App.refresh();
  }
  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('mouseup', onUp, true);
};

App.onTableCellMouseDown = function (ev, td) {
  var nodeId = td.dataset.node, r = Number(td.dataset.r), c = Number(td.dataset.c);
  /* 处于「节点内链 / 联系线」点选模式时，点击表格节点任意位置都视为选中该表格节点作为目标 */
  if (App.ui.pendingMoveNodes) { ev.preventDefault(); ev.stopPropagation(); App.completeMoveNodes(nodeId); return; }
  if (App.ui.pendingNodeLinkFrom) { ev.preventDefault(); ev.stopPropagation(); App.completeNodeLink(nodeId); return; }
  if (App.ui.pendingRelFrom) { ev.preventDefault(); ev.stopPropagation(); App.completeRelationship(nodeId); return; }
  var map = Store.currentMap();
  var node = map && map.nodes[nodeId];
  if (!node || !node.table) return;
  ev.preventDefault();
  App.selectTableCell(nodeId, r, c, ev.shiftKey);
  var el = Renderer.nodeEl(nodeId);
  var wrap = el && el.querySelector('.mm-table-wrap');
  if (wrap) wrap.classList.add('mm-dragging-sel');
  var moved = false, lastR = r, lastC = c;
  function cellFromPoint(x, y) {
    var e = document.elementFromPoint(x, y);
    if (!e || !e.closest) return null;
    var cell = e.closest('.mm-td');
    if (!cell || cell.dataset.node !== nodeId) return null;
    return { r: Number(cell.dataset.r), c: Number(cell.dataset.c) };
  }
  function onMove(e) {
    if (!moved && Math.abs(e.clientX - ev.clientX) + Math.abs(e.clientY - ev.clientY) < 3) return;
    var cell = cellFromPoint(e.clientX, e.clientY);
    if (!cell) return;
    if (cell.r === r && cell.c === c && !moved) return;
    if (cell.r === lastR && cell.c === lastC) return;
    moved = true;
    lastR = cell.r; lastC = cell.c;
    var cur = App.ui.tableSel;
    if (!cur || cur.nodeId !== nodeId) return;
    cur.r2 = cell.r; cur.c2 = cell.c;
    App.updateTableSelClasses(nodeId);
    TableBar.render();
    App.updateStatusBar();
  }
  function onUp() {
    document.removeEventListener('mousemove', onMove, true);
    document.removeEventListener('mouseup', onUp, true);
    if (wrap) wrap.classList.remove('mm-dragging-sel');
    if (moved) {
      Inspector.render(); App.syncToolbar(); TableBar.render(); App.updateStatusBar();
    }
  }
  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('mouseup', onUp, true);
};

/* ============================== 节点拖拽改层级 ============================== */
App.onNodeMouseDown = function (ev, el) {
  var id = el.dataset.id;
  var map = Store.currentMap();
  if (!map || !map.nodes[id]) return;
  if (ev.button !== 0) return;
  ev.preventDefault();
  var ui = App.ui;
  if (ui.pendingRelFrom) { App.completeRelationship(id); return; }
  if (ui.pendingNodeLinkFrom) { App.completeNodeLink(id); return; }
  if (ev.ctrlKey || ev.metaKey || ev.shiftKey) { App.toggleSelect(id); return; }
  App.beginNodeDrag(ev, id, true);
};

/* 节点拖拽（普通节点 / 表格节点的拖拽手柄或标题）：支持多选后拖动全部所选节点 */
App.beginNodeDrag = function (ev, id, fromNode) {
  var map = Store.currentMap();
  if (!map || !map.nodes[id]) return;
  var ui = App.ui;
  ev.preventDefault();
  var multi = ui.selection.length > 1 && ui.selection.indexOf(id) >= 0;
  if (multi) {
    var selIds = ui.selection.filter(function (x) { return x !== map.rootId && map.nodes[x]; });
    /* 选中父子同时拖动时只移动顶层节点（子节点随父节点移动） */
    var dragIds = topLevelIds(map, selIds);
    if (!dragIds.length) return;
    ui.tableSel = null;
    App.setSelection(dragIds, { keepTab: true, keepTableSel: true });
    map = Store.currentMap();
    if (!map) return;
  } else {
    if (ui.selection.length !== 1 || ui.selection[0] !== id || ui.tableSel || ui.inspectorTab !== 'node' || ui.summaryId || ui.relId) {
      App.setSelection([id]);
    }
    if (id === map.rootId) return;
  }
  var dragIds = multi ? topLevelIds(map, App.ui.selection).filter(function (x) { return map.nodes[x]; }) : [id];
  if (!dragIds.length) return;
  var startX = ev.clientX, startY = ev.clientY, dragging = false, dragLine = null;
  function setDragClass(on) {
    dragIds.forEach(function (did) {
      var e = Renderer.nodeEl(did);
      if (e) e.classList.toggle('mm-dragging', on);
    });
  }
  function onMove(e) {
    if (!dragging) {
      if (Math.abs(e.clientX - startX) + Math.abs(e.clientY - startY) < 5) return;
      dragging = true;
      App._draggingNode = true;
      setDragClass(true);
      var nb = document.getElementById('node-bar'); if (nb) nb.hidden = true;
      var tb = document.getElementById('table-bar'); if (tb) tb.hidden = true;
      dragLine = document.createElement('div');
      dragLine.className = 'drop-line'; dragLine.hidden = true;
      document.getElementById('overlay-layer').appendChild(dragLine);
      UI.hideMenu();
    }
    var res = App.computeDrop(id, e.clientX, e.clientY, dragIds);
    App._drop = res;
    App.renderDropIndicator(res, id, dragLine, e.clientX, e.clientY, dragIds);
  }
  function onUp() {
    document.removeEventListener('mousemove', onMove, true);
    document.removeEventListener('mouseup', onUp, true);
    var tip = document.getElementById('drop-tip'); if (tip) tip.hidden = true;
    if (dragLine && dragLine.parentNode) dragLine.parentNode.removeChild(dragLine);
    setDragClass(false);
    Array.prototype.forEach.call(document.querySelectorAll('.mm-node.mm-drop-child'), function (x) { x.classList.remove('mm-drop-child'); });
    App._draggingNode = false;
    if (!dragging) { TableBar.render(); App.positionQuickBars(); return; }
    var res = App._drop; App._drop = null;
    if (res) App.applyDrop(id, res, dragIds);
    else { TableBar.render(); App.positionQuickBars(); }
  }
  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('mouseup', onUp, true);
};

App.computeDrop = function (dragId, cx, cy, dragIds) {
  var map = Store.currentMap();
  if (!map || !Renderer.L) return null;
  var ids = (dragIds && dragIds.length) ? dragIds : [dragId];
  var idSet = {};
  ids.forEach(function (x) { idSet[x] = 1; });
  function isBlocked(id) {
    if (idSet[id]) return true;
    for (var i = 0; i < ids.length; i++) if (Core.isDescendant(map, ids[i], id)) return true;
    return false;
  }
  var world = Renderer.screenToWorld(cx, cy);
  var best = null, bestArea = Infinity;
  var pos = Renderer.L.positions;
  Object.keys(pos).forEach(function (id) {
    if (isBlocked(id)) return;
    var p = pos[id];
    if (world.x >= p.x && world.x <= p.x + p.w && world.y >= p.y && world.y <= p.y + p.h) {
      var area = p.w * p.h;
      if (area < bestArea) { bestArea = area; best = id; }
    }
  });
  if (!best) return null;
  var target = map.nodes[best], p = pos[best];
  var drop = { targetId: best, type: 'child', parentId: best, index: null };
  var isTree = map.layout === 'tree-down';
  if (best !== map.rootId) {
    var parent = Store.parentOf(map, best);
    if (parent) {
      var rel = isTree ? (world.x - p.x) / p.w : (world.y - p.y) / p.h;
      var zone = 0.3;
      var type = rel < zone ? 'before' : (rel > 1 - zone ? 'after' : 'child');
      if (type !== 'child') {
        var siblings = parent.children.filter(function (k) { return !idSet[k]; });
        var ti = siblings.indexOf(best);
        drop.type = type;
        drop.parentId = parent.id;
        drop.index = type === 'before' ? ti : ti + 1;
      }
    }
  }
  if (drop.type === 'child') {
    var kids = target.children.filter(function (k) { return !idSet[k]; });
    drop.index = kids.length;
  }
  return drop;
};

App.renderDropIndicator = function (res, dragId, lineEl, cx, cy, dragIds) {
  var tip = document.getElementById('drop-tip');
  Array.prototype.forEach.call(document.querySelectorAll('.mm-node.mm-drop-child'), function (x) { x.classList.remove('mm-drop-child'); });
  if (!res) { if (tip) tip.hidden = true; if (lineEl) lineEl.hidden = true; return; }
  var map = Store.currentMap();
  var p = Renderer.L.positions[res.targetId];
  var count = (dragIds && dragIds.length > 1) ? dragIds.length : 1;
  var prefix = count > 1 ? ('移动 ' + count + ' 个节点：') : '';
  if (res.type === 'child') {
    var nel = Renderer.nodeEl(res.targetId);
    if (nel) nel.classList.add('mm-drop-child');
    if (lineEl) lineEl.hidden = true;
    if (tip) { tip.hidden = false; tip.textContent = prefix + '作为「' + Core.truncate((map.nodes[res.targetId].text || '未命名').replace(/\s+/g, ' '), 14) + '」的子节点'; }
  } else {
    if (tip) { tip.hidden = false; tip.textContent = prefix + (res.type === 'before' ? '移动到前方（成为同级节点）' : '移动到后方（成为同级节点）'); }
    var isTree = map.layout === 'tree-down';
    if (!isTree) {
      var y = res.type === 'before' ? p.y - 6 : p.y + p.h + 3;
      lineEl.style.left = Math.round(p.x - 6) + 'px';
      lineEl.style.top = Math.round(y) + 'px';
      lineEl.style.width = Math.round(p.w + 12) + 'px';
      lineEl.style.height = '3px';
    } else {
      var x = res.type === 'before' ? p.x - 6 : p.x + p.w + 3;
      lineEl.style.left = Math.round(x) + 'px';
      lineEl.style.top = Math.round(p.y - 5) + 'px';
      lineEl.style.width = '3px';
      lineEl.style.height = Math.round(p.h + 10) + 'px';
    }
    if (lineEl) lineEl.hidden = false;
  }
  if (tip) { tip.style.left = cx + 'px'; tip.style.top = cy + 'px'; }
};

App.applyDrop = function (dragId, res, dragIds) {
  var map = Store.currentMap();
  if (!map) return;
  var ids = (dragIds && dragIds.length > 1) ? dragIds.filter(function (x) { return map.nodes[x] && x !== map.rootId; }) : [dragId];
  var ok = false;
  if (ids.length > 1) {
    if (res.type === 'child') {
      var r = Store.moveNodes(map.id, ids, res.targetId);
      ok = !!r.ok;
    } else {
      var r2 = Store.moveNodesToParent(map.id, ids, res.parentId, res.index, res.type === 'before' ? '批量移动到前方' : '批量移动到后方');
      ok = !!r2.ok;
    }
  } else {
    ok = Store.moveNode(map.id, dragId, res.parentId, res.index);
  }
  if (ok) {
    var cur = Store.currentMap();
    var keep = ids.filter(function (x) { return cur && cur.nodes[x]; });
    App.ui.selection = keep.length ? keep : [dragId];
    App.ui.inspectorTab = 'node';
    App.refresh();
    var focusId = keep.length ? keep[0] : dragId;
    if (App.ui.viewMode === 'map') { Renderer.centerOnNode(focusId); App.positionQuickBars(); }
    if (ids.length > 1) UI.toast('已移动 ' + ids.length + ' 个所选节点（Ctrl+Z 可撤销）', 'success', 2200);
  }
};

/* ============================== 标签（概要/联系/边界）点击 ============================== */
App.onLabelMouseDown = function (ev, el) {
  if (ev.button !== 0) return;
  ev.preventDefault();
  ev.stopPropagation();
  var kind = el.dataset.kind, id = el.dataset.id;
  var map = Store.currentMap();
  if (!map) return;
  var ui = App.ui;
  if (kind === 'summary') {
    ui.summaryId = id; ui.relId = null; ui.selection = []; ui.tableSel = null; ui.inspectorTab = 'node';
    ui.inspectorTab = 'node';
    App.refresh();
  } else if (kind === 'rel') {
    ui.relId = id; ui.summaryId = null; ui.selection = []; ui.tableSel = null; ui.inspectorTab = 'node';
    App.refresh();
  } else if (kind === 'bound') {
    var b = (map.boundaries || []).filter(function (x) { return x.id === id; })[0];
    if (!b) return;
    ui.selection = [b.nodeId]; ui.summaryId = null; ui.relId = null; ui.tableSel = null; ui.inspectorTab = 'node';
    App.refresh();
  }
};

/* ============================== 插入：表格 / 概要 / 联系 / 边界 ============================== */
App.insertTableFlow = function () {
  if (App.ui.editing) App.commitActiveEdit();
  var map = Store.currentMap();
  if (!map) return;
  var id = App.primaryId();
  if (!id) { UI.toast('请先选中一个节点，再插入表格', 'warn'); return; }
  var node = map.nodes[id];
  if (!node) return;
  if (node.table) {
    App.ui.tableSel = { nodeId: id, r1: 0, c1: 0, r2: 0, c2: 0 };
    App.refresh();
    UI.toast('该节点已经是表格，可直接编辑单元格');
    return;
  }
  var body = UI.el('div', { class: 'it-dialog' });
  /* 鼠标悬停选择行列数（类似 Office / WPS 的表格网格，最多 8 行 × 10 列；更多行列可在下方输入到 20） */
  var GRID_R = 8, GRID_C = 10;
  var gridLabel = UI.el('div', { class: 'it-grid-label', text: '3行 × 3列 表格' });
  var grid = UI.el('div', { class: 'it-grid', id: 'it-grid', role: 'grid' });
  var gi = null, gj = null;
  function paintGrid(rr, cc) {
    gi = rr; gj = cc;
    gridLabel.textContent = rr + '行 × ' + cc + '列 表格';
    Array.prototype.forEach.call(grid.children, function (b) {
      var r = Number(b.dataset.r), c = Number(b.dataset.c);
      b.classList.toggle('active', r <= rr && c <= cc);
    });
  }
  for (var gr = 1; gr <= GRID_R; gr++) {
    for (var gc = 1; gc <= GRID_C; gc++) {
      (function (r, c) {
        var b = UI.el('button', { type: 'button', class: 'it-gcell', 'data-r': r, 'data-c': c, title: r + ' 行 × ' + c + ' 列' });
        b.addEventListener('mouseenter', function () { paintGrid(r, c); });
        b.addEventListener('focus', function () { paintGrid(r, c); });
        b.addEventListener('click', function (ev) {
          ev.preventDefault();
          if (api) api.close();
          App.doInsertTable(id, r, c);
        });
        grid.appendChild(b);
      })(gr, gc);
    }
  }
  paintGrid(3, 3);
  var moreHint = UI.el('div', { class: 'it-grid-more', text: '更多行列 ↓ 可直接输入 1–20 行、1–20 列' });
  var gridWrap = UI.el('div', { class: 'it-grid-wrap' }, [gridLabel, grid, moreHint]);
  body.appendChild(gridWrap);

  var rowWrap = UI.el('div', { class: 'it-num-row' });
  function numField(label, val) {
    var w = UI.el('label', { style: { flex: '1', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px' } });
    w.appendChild(UI.el('span', { text: label }));
    var inp = UI.el('input', { class: 'inp', type: 'number', min: '1', max: '20', step: '1', value: String(val), style: { width: '84px' } });
    inp.addEventListener('focus', function () {
      var rr = parseInt(fRows.inp.value, 10) || 3, cc = parseInt(fCols.inp.value, 10) || 3;
      if (rr <= GRID_R && cc <= GRID_C) paintGrid(rr, cc);
      else { gi = rr; gj = cc; gridLabel.textContent = rr + '行 × ' + cc + '列 表格'; Array.prototype.forEach.call(grid.children, function (b) { b.classList.remove('active'); }); }
    });
    inp.addEventListener('input', function () {
      var rr = parseInt(fRows.inp.value, 10) || 0, cc = parseInt(fCols.inp.value, 10) || 0;
      if (rr >= 1 && cc >= 1) {
        if (rr <= GRID_R && cc <= GRID_C) paintGrid(rr, cc);
        else {
          gridLabel.textContent = rr + '行 × ' + cc + '列 表格';
          Array.prototype.forEach.call(grid.children, function (b) { b.classList.remove('active'); });
        }
      }
    });
    w.appendChild(inp);
    return { wrap: w, inp: inp };
  }
  var fRows = numField('行数', 3), fCols = numField('列数', 3);
  rowWrap.appendChild(fRows.wrap); rowWrap.appendChild(fCols.wrap);
  body.appendChild(rowWrap);
  body.appendChild(UI.el('div', { class: 'small-note', style: { marginTop: '8px' }, text: '在上方移动鼠标选中行列数并单击即可插入；也可手工输入 1–20 行、1–20 列后点「插入表格」。插入后可直接打字输入、Enter / Tab / 方向键切换单元格，Shift+Enter 单元格内换行；拖动边框可调整列宽 / 行高，拖动最后一行/最后一列边框可调整表格整体宽高。' }));
  var api = UI.modal({
    title: '插入表格', width: 460, body: body, maskClose: false,
    buttons: [
      { text: '取消', onClick: function (a) { a.close(); } },
      { text: '插入表格', kind: 'primary', onClick: function (a) {
          var rr = parseInt(fRows.inp.value, 10), cc = parseInt(fCols.inp.value, 10);
          if (!(rr >= 1 && rr <= 20) || !(cc >= 1 && cc <= 20)) { UI.toast('行数和列数请输入 1–20 之间的整数', 'warn'); return; }
          a.close();
          App.doInsertTable(id, rr, cc);
        } }
    ]
  });
  setTimeout(function () { try { fRows.inp.focus(); fRows.inp.select(); } catch (e) { /* ignore */ } }, 40);
};

App.doInsertTable = function (nodeId, rows, cols) {
  var map = Store.currentMap();
  if (!map || !map.nodes[nodeId]) return;
  var id = map.nodes[nodeId].table ? nodeId : nodeId;
  var targetId = id;
  if (id === map.rootId) {
    targetId = Store.addChild(map.id, id, '表格', null);
    if (!targetId) return;
  }
  if (!Store.convertToTable(map.id, targetId, rows, cols)) return;
  App.ui.selection = [targetId]; App.ui.summaryId = null; App.ui.relId = null; App.ui.inspectorTab = 'node';
  App.ui.tableSel = { nodeId: targetId, r1: 0, c1: 0, r2: 0, c2: 0 };
  App.refresh();
  Renderer.centerOnNode(targetId);
  App.positionQuickBars();
  UI.toast('已插入 ' + rows + '×' + cols + ' 表格：直接打字输入，Enter / Tab / 方向键切换，Shift+Enter 换行，拖动边框调整列宽行高与整体尺寸', 'success', 3400);
};

App.addSummaryFlow = function () {
  if (App.ui.editing) App.commitActiveEdit();
  var map = Store.currentMap();
  if (!map) return;
  var sel = App.ui.selection || [];
  if (!sel.length) { UI.toast('请先选中要归纳的节点（可按住 Ctrl 多选相邻的同级节点）', 'warn', 2400); return; }
  var primary = sel[sel.length - 1];
  if (primary === map.rootId) { UI.toast('根节点不能添加概要：请选中它的子节点', 'warn', 2200); return; }
  var parent = Store.parentOf(map, primary);
  if (!parent) return;
  var idxs = sel.filter(function (id) { return Store.parentOf(map, id) === parent; })
    .map(function (id) { return parent.children.indexOf(id); })
    .filter(function (i) { return i >= 0; });
  idxs = idxs.filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
  if (!idxs.length) return;
  var min = idxs[0], max = idxs[idxs.length - 1];
  if (idxs.length !== max - min + 1) { UI.toast('概要只能归纳同一父节点下连续的若干同级节点，请连续选择', 'warn', 2600); return; }
  var existing = (map.summaries || []).filter(function (s) { return s.parentId === parent.id && !(s.end < min || s.start > max); });
  if (existing.length) { UI.toast('所选子节点上已有概要，请先删除原概要', 'warn'); return; }
  var sid = Store.addSummary(map.id, parent.id, min, max, '概要');
  if (!sid) return;
  App.ui.selection = []; App.ui.summaryId = sid; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
  Inspector.focusSection('summary');
  App.refresh();
  UI.toast('已添加概要：在右侧输入概要文字，或双击概要标签直接修改', 'success', 2400);
};

App.addBoundaryFor = function (nodeId) {
  if (App.ui.editing) App.commitActiveEdit();
  var map = Store.currentMap();
  if (!map || !map.nodes[nodeId]) return;
  var exist = (map.boundaries || []).filter(function (b) { return b.nodeId === nodeId; })[0];
  if (exist) { UI.toast('该节点已有边界：可在右侧「边界」中修改文字与颜色', 'warn', 2200); return; }
  var id = Store.addBoundary(map.id, nodeId, '', null);
  if (!id) return;
  App.refresh();
  UI.toast('已添加边界：在右侧「边界」中填写标签、修改颜色', 'success', 2000);
};

App.startRelationshipFlow = function () {
  if (App.ui.editing) App.commitActiveEdit();
  var map = Store.currentMap();
  if (!map) return;
  var id = App.primaryId();
  if (!id || !map.nodes[id]) { UI.toast('请先选中联系线的起点节点', 'warn'); return; }
  App.cancelPendingRel();
  App.ui.pendingRelFrom = id;
  App.ui.selection = [id]; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null;
  App.refresh();
  var vp = document.getElementById('viewport');
  vp.classList.add('link-mode');
  var hint = document.getElementById('rel-hint');
  hint.hidden = false;
  UI.clear(hint);
  hint.appendChild(UI.el('span', { text: '联系线：从「' + Core.truncate((map.nodes[id].text || '起点').replace(/\s+/g, ' '), 14) + '」出发，点击目标节点' }));
  var cbtn = UI.el('button', { type: 'button', text: '取消 (Esc)' });
  cbtn.addEventListener('click', function () { App.cancelPendingRel(); });
  hint.appendChild(cbtn);
};

App.cancelPendingRel = function () {
  App.ui.pendingRelFrom = null;
  App.ui.pendingNodeLinkFrom = null;
  App.ui.pendingMoveNodes = null;
  var vp = document.getElementById('viewport');
  if (vp) vp.classList.remove('link-mode');
  var h = document.getElementById('rel-hint');
  if (h) { h.hidden = true; UI.clear(h); }
};

App.completeRelationship = function (targetId) {
  var map = Store.currentMap();
  var from = App.ui.pendingRelFrom;
  if (!map || !from) return;
  if (targetId === from) { UI.toast('不能连接节点自身，请点击另一个节点', 'warn'); return; }
  var res = Store.addRelationship(map.id, from, targetId, '联系');
  App.cancelPendingRel();
  if (!res.ok) { UI.toast(res.message || '添加联系失败', 'warn'); App.refresh(); return; }
  App.ui.selection = []; App.ui.relId = res.id; App.ui.summaryId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
  App.refresh();
  UI.toast('已添加联系线：在右侧修改文字与颜色，或双击标签直接编辑', 'success', 2400);
};

/* 打开右侧「节点内链」面板：在跨导图节点下拉里选择目标（含表格节点） */
App.openNodeLinkPanel = function (sourceId) {
  if (App.ui.editing) App.commitActiveEdit();
  var map = Store.currentMap();
  var id = sourceId || App.primaryId();
  if (!map || !id || !map.nodes[id]) { UI.toast('请先选中作为起点的节点，再设置节点内链', 'warn', 2400); return; }
  App.cancelPendingRel();
  App.ui.selection = [id]; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
  document.body.classList.remove('inspector-collapsed');
  Inspector.focusSection('nodelink');
  App.refresh();
  UI.toast('在右侧「节点内链」下拉中选择目标节点：可按导图分组选择其它导图的节点，也支持表格节点', 'success', 3200);
};

/* ---------- 节点内链（超链接到其他节点） ---------- */
App.startNodeLinkFlow = function (sourceId) {
  if (App.ui.editing) App.commitActiveEdit();
  var map = Store.currentMap();
  if (!map) return;
  var id = sourceId || App.primaryId();
  if (!id || !map.nodes[id]) { UI.toast('请先选中内链的起点节点', 'warn'); return; }
  App.cancelPendingRel();
  App.ui.pendingNodeLinkFrom = id;
  App.ui.selection = [id]; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
  App.refresh();
  var vp = document.getElementById('viewport');
  vp.classList.add('link-mode');
  var hint = document.getElementById('rel-hint');
  hint.hidden = false;
  UI.clear(hint);
  hint.appendChild(UI.el('span', { text: '节点内链：从「' + Core.truncate((map.nodes[id].text || '起点').replace(/\s+/g, ' '), 14) + '」出发，点击要跳转到的目标节点' }));
  var cbtn = UI.el('button', { type: 'button', text: '取消 (Esc)' });
  cbtn.addEventListener('click', function () { App.cancelPendingRel(); App.refresh(); });
  hint.appendChild(cbtn);
};

App.completeNodeLink = function (targetId) {
  var map = Store.currentMap();
  var from = App.ui.pendingNodeLinkFrom;
  if (!map || !from) return;
  if (targetId === from) { UI.toast('不能链接到节点自身，请点击另一个节点', 'warn'); return; }
  var res = Store.setNodeLinkNode(map.id, from, targetId);
  App.cancelPendingRel();
  if (!res.ok) { UI.toast(res.message || '设置节点内链失败', 'warn'); App.refresh(); return; }
  App.ui.selection = [from]; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
  App.refresh();
  UI.toast('已设置节点内链：点击节点上的 ↪ 图标即可跳转', 'success', 2400);
};

/* 设置节点方向：手动设置时自动把导图布局切换为「自定义方向」 */
App.setNodeDir = function (nodeId, dir) {
  if (App.ui.editing) App.commitActiveEdit();
  var map = Store.currentMap();
  if (!map || !map.nodes[nodeId]) return;
  var ok = Store.setNodeDir(map.id, nodeId, dir);
  if (!ok) return;
  App.refresh();
  var label = dir ? ({ left: '左', right: '右', up: '上', down: '下' })[dir] : '继承上级';
  var now = Store.currentMap();
  var extra = (dir && now && now.layout === 'custom') ? '（布局已自动切换为「自定义方向」）' : '';
  UI.toast('已设置节点方向：' + label + extra, 'success', 2600);
};

App.jumpToNode = function (targetId, targetMapId) {
  if (App.ui.editing) App.commitActiveEdit();
  var map = Store.currentMap();
  var tm = (targetMapId && map && targetMapId !== map.id) ? Store.mapById(targetMapId) : map;
  if (!map || !tm || !tm.nodes[targetId]) { UI.toast('链接的目标节点不存在', 'warn'); return; }
  if (tm.id !== map.id) {
    App.openMap(tm.id, { selectNode: targetId });
    if (App.ui.viewMode === 'map') { Renderer.centerOnNode(targetId); App.positionQuickBars(); }
    App.flashNode(targetId);
    UI.toast('已跳转到《' + tm.title + '》中的节点', 'success', 1700);
    return;
  }
  var need = false, cur = Store.parentOf(map, targetId), guard = 0;
  while (cur && guard++ < 500) { if (cur.collapsed) need = true; cur = Store.parentOf(map, cur.id); }
  if (need) Store.expandAncestors(map.id, targetId);
  App.ui.selection = [targetId]; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
  App.refresh();
  if (App.ui.viewMode === 'map') { Renderer.centerOnNode(targetId); App.positionQuickBars(); }
  App.flashNode(targetId);
};
App.flashNode = function (targetId) {
  var el = (App.ui.viewMode === 'outline' && typeof OutlineView !== 'undefined') ? OutlineView.itemEl(targetId) : ((App.ui.viewMode === 'horiz' && typeof HorizView !== 'undefined') ? HorizView.itemEl(targetId) : ((App.ui.viewMode === 'nested' && typeof NestedView !== 'undefined') ? NestedView.itemEl(targetId) : Renderer.nodeEl(targetId)));
  if (el) {
    el.classList.remove('mm-flash'); void el.offsetWidth; el.classList.add('mm-flash');
    setTimeout(function () { if (el && el.parentNode) el.classList.remove('mm-flash'); }, 1900);
  }
};

/* 最近使用的字体颜色 */
App.recordRecentColor = function (color) {
  if (typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color)) return;
  Store.addRecentColor(color);
  if (!App.ui.editing) Inspector.render();
};

/* ---------- 批注弹窗（查看 / 新增 / 修改 / 删除 / Markdown 实时预览） ---------- */
App.openCommentsDialog = function (nodeId, mapId, opts) {
  if (App.ui.editing) App.commitActiveEdit();
  var map = mapId ? Store.mapById(mapId) : Store.currentMap();
  var node = map && map.nodes[nodeId];
  if (!node) { UI.toast('节点不存在', 'warn'); return; }
  opts = opts || {};
  var state = { editingId: opts.editId || null };
  var content = UI.el('div', { class: 'cm-dialog-inner' + (state.editingId ? ' editing' : '') });
  var api = UI.modal({
    title: '批注', width: 740, height: Math.max(420, Math.min(760, Math.round(window.innerHeight * 0.82))) + 'px', body: content, maskClose: false, resizable: true,
    buttons: [{ text: '关闭', kind: 'primary', onClick: function (a) { a.close(); } }]
  });
  function render() {
    var curMap = Store.mapById(map.id);
    var curNode = curMap && curMap.nodes[nodeId];
    if (!curNode) { api.close(); return; }
    UI.clear(content);
    content.classList.toggle('editing', !!state.editingId);
    var titleLine = UI.el('div', { class: 'cm-dialog-title-node', style: { marginTop: '0' } });
    titleLine.appendChild(UI.el('b', { text: '节点：' }));
    titleLine.appendChild(document.createTextNode(Core.truncate((curNode.text || '（空节点）').replace(/\s+/g, ' '), 44)));
    content.appendChild(titleLine);
    content.appendChild(UI.el('div', { class: 'small-note', style: { marginBottom: '10px' }, text: '支持 Markdown / 公式 / 代码块预览：**加粗**、*斜体*、`代码`、- 列表、> 引用、### 标题、```代码块```、$公式$（如 $\\frac{a}{b}$）、$$块级公式$$、[链接](https://…)。修改或删除批注后立即生效，可 Ctrl+Z 撤销。' }));

    var comments = curNode.comments || [];
    var listBox = UI.el('div', { class: 'cm-dialog-list' });
    if (!comments.length) {
      listBox.appendChild(UI.el('div', { class: 'cm-dialog-empty', text: '还没有批注。在下方输入内容（支持 Markdown，下方实时预览），点击「添加批注」即可。' }));
    }
    comments.forEach(function (c) {
      var item = UI.el('div', { class: 'comment-item' + (c.resolved ? ' resolved' : '') });
      item.appendChild(UI.el('div', { class: 'cm-head' }, [
        UI.el('span', { class: 'cm-author', text: c.author || '我' }),
        UI.el('span', { text: Core.fmtTime(c.createdAt) + (c.editedAt ? ' · 已修改 ' + Core.fmtTime(c.editedAt) : '') }),
        c.resolved ? UI.el('span', { class: 'cm-badge', text: '已解决' }) : null
      ]));
      if (state.editingId === c.id) {
        var estLines = String(c.text || '').split('\n').reduce(function (n, ln) { return n + Math.max(1, Math.ceil(ln.length / 42)); }, 0);
        var ta = UI.el('textarea', { class: 'inp cm-edit-ta', rows: Math.max(6, Math.min(14, estLines + 1)) });
        ta.value = c.text || '';
        var prevLabel = UI.el('div', { class: 'cm-preview-label', text: 'Markdown 预览（实时）' });
        var prev = UI.el('div', { class: 'md-view' });
        var upd = function () { prev.innerHTML = Core.renderMarkdown(ta.value || ''); };
        ta.addEventListener('input', upd);
        upd();
        item.appendChild(ta); item.appendChild(prevLabel); item.appendChild(prev);
        var acts = UI.el('div', { class: 'cm-edit-acts' });
        var bSave = UI.el('button', { class: 'btn small primary', type: 'button', text: '保存修改' });
        var bCancel = UI.el('button', { class: 'btn small', type: 'button', text: '取消' });
        bSave.addEventListener('click', function () {
          var v = ta.value.trim();
          if (!v) { UI.toast('批注内容不能为空', 'warn'); return; }
          if (v === (c.text || '')) { state.editingId = null; render(); return; }
          var changed = Store.updateComment(map.id, nodeId, c.id, v);
          state.editingId = null;
          App.refresh();
          render();
          UI.toast(changed ? '批注已修改（Ctrl+Z 可撤销）' : '批注未变化');
        });
        bCancel.addEventListener('click', function () { state.editingId = null; render(); });
        ta.addEventListener('keydown', function (ev) {
          ev.stopPropagation();
          if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') { ev.preventDefault(); bSave.click(); }
        });
        acts.appendChild(UI.el('span', { class: 'small-note', text: 'Ctrl+Enter 保存修改' }));
        acts.appendChild(bCancel); acts.appendChild(bSave);
        item.appendChild(acts);
        setTimeout(function () {
          try { ta.focus(); } catch (e) { /* ignore */ }
          try { item.scrollIntoView({ block: 'nearest' }); } catch (e2) { /* ignore */ }
        }, 0);
      } else {
        var md = UI.el('div', { class: 'cm-body md-view' });
        md.innerHTML = Core.renderMarkdown(c.text || '');
        item.appendChild(md);
        var acts2 = UI.el('div', { class: 'cm-acts' });
        var bEdit = UI.el('button', { type: 'button', text: '编辑' });
        var bResolve = UI.el('button', { type: 'button', text: c.resolved ? '重新打开' : '标记已解决' });
        var bDel = UI.el('button', { type: 'button', class: 'danger', text: '删除' });
        bEdit.addEventListener('click', function () { state.editingId = c.id; render(); });
        bResolve.addEventListener('click', function () { Store.setCommentResolved(map.id, nodeId, c.id, !c.resolved); App.refresh(); render(); });
        bDel.addEventListener('click', function () { Store.deleteComment(map.id, nodeId, c.id); App.refresh(); render(); UI.toast('批注已删除（Ctrl+Z 可撤销）'); });
        acts2.appendChild(bEdit); acts2.appendChild(bResolve); acts2.appendChild(bDel);
        item.appendChild(acts2);
      }
      listBox.appendChild(item);
    });
    content.appendChild(listBox);

    /* 新增批注（带实时预览） */
    var addBox = UI.el('div', { class: 'cm-add-box' });
    var ta2 = UI.el('textarea', { class: 'inp', placeholder: '写下批注，支持 Markdown（**加粗**、- 列表、`代码`、$公式$、```代码块```、### 标题…），Ctrl+Enter 快速添加' });
    var pLabel = UI.el('div', { class: 'cm-preview-label', text: 'Markdown 预览（实时）' });
    var pBox = UI.el('div', { class: 'md-view' });
    function updPreview() {
      var v = ta2.value;
      if (v.trim()) { pLabel.hidden = false; pBox.hidden = false; pBox.innerHTML = Core.renderMarkdown(v); }
      else { pLabel.hidden = true; pBox.hidden = true; pBox.innerHTML = ''; }
    }
    ta2.addEventListener('input', updPreview);
    var bAdd = UI.el('button', { class: 'btn small primary cm-add-btn', type: 'button', id: 'cm-add-btn', text: '添加批注' });
    bAdd.addEventListener('click', function () {
      var v = ta2.value.trim();
      if (!v) { try { ta2.focus(); } catch (e) { /* ignore */ } return; }
      var cid = Store.addComment(map.id, nodeId, v);
      if (cid) { ta2.value = ''; updPreview(); App.refresh(); render(); UI.toast('已添加批注', 'success'); }
    });
    ta2.addEventListener('keydown', function (ev) {
      ev.stopPropagation();
      if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') { ev.preventDefault(); bAdd.click(); }
    });
    var foot = UI.el('div', { class: 'cm-add-foot' });
    foot.appendChild(bAdd);
    foot.appendChild(UI.el('span', { class: 'md-hint', text: 'Ctrl+Enter 也可添加 · 批注随工程保存；点击节点上的 💬 角标可再次打开本窗口。' }));
    /* 顺序：输入框 → 添加批注按钮（紧跟输入框，粘贴长 Markdown 后也始终可见）→ Markdown 预览（限高滚动） */
    addBox.appendChild(ta2); addBox.appendChild(foot); addBox.appendChild(pLabel); addBox.appendChild(pBox);
    updPreview();
    content.appendChild(addBox);
  }
  render();
};

/* ---------- 图片预览（节点图片 / 单元格图片共用；支持放大缩小 / 拖动平移） ---------- */
App.previewImage = function (img) {
  if (!img || !img.dataUrl) { UI.toast('图片不存在', 'warn'); return; }
  if (App.ui.editing) App.commitActiveEdit();
  var st = { s: 1, tx: 0, ty: 0, nw: 0, nh: 0 };
  var wrap = UI.el('div', { class: 'img-view-modal' });
  var bar = UI.el('div', { class: 'img-zoom-bar' });
  var bOut = UI.el('button', { class: 'img-zoom-btn', type: 'button', title: '缩小 (-)', text: '−' });
  var pct = UI.el('span', { class: 'img-zoom-pct', text: '100%' });
  var bIn = UI.el('button', { class: 'img-zoom-btn', type: 'button', title: '放大 (+)', text: '+' });
  var bFit = UI.el('button', { class: 'img-zoom-btn wide', type: 'button', title: '适应窗口', text: '适应' });
  var bOne = UI.el('button', { class: 'img-zoom-btn wide', type: 'button', title: '原始尺寸 100%', text: '1:1' });
  var hint = UI.el('span', { class: 'img-zoom-hint', text: '滚轮缩放 · 按住拖动平移 · 双击切换适应/1:1' });
  bar.appendChild(bOut); bar.appendChild(pct); bar.appendChild(bIn); bar.appendChild(bFit); bar.appendChild(bOne); bar.appendChild(hint);
  var imgWrap = UI.el('div', { class: 'img-view-wrap' });
  var im = UI.el('img', { src: img.dataUrl, alt: img.name || '图片', draggable: 'false' });
  imgWrap.appendChild(im);
  wrap.appendChild(bar); wrap.appendChild(imgWrap);
  var meta = UI.el('div', { class: 'img-view-meta' });
  meta.appendChild(UI.el('span', { class: 'grow', text: '文件名：' + (img.name || '图片') + (img.size ? ' · ' + Core.fmtSize(img.size) : '') }));
  meta.appendChild(UI.el('span', { text: '清晰原图显示，可放大查看细节' }));
  wrap.appendChild(meta);
  UI.modal({
    title: '图片预览', width: 800, body: wrap, maskClose: true, resizable: true, className: 'img-preview-modal',
    buttons: [
      { text: '关闭', onClick: function (a) { a.close(); } },
      { text: '下载原图', kind: 'primary', onClick: function () {
          App.downloadAttachment({ dataUrl: img.dataUrl, name: img.name || '图片.png' });
          UI.toast('已下载「' + (img.name || '图片') + '」', 'success', 2400);
        } }
    ]
  });
  function apply() {
    im.style.transform = 'translate(' + Math.round(st.tx) + 'px,' + Math.round(st.ty) + 'px) scale(' + (Math.round(st.s * 1000) / 1000) + ')';
    pct.textContent = Math.round(st.s * 100) + '%';
  }
  function clampS(v) { return Core.clamp(v, 0.05, 12); }
  function fit() {
    var cw = Math.max(80, imgWrap.clientWidth - 24), ch = Math.max(80, imgWrap.clientHeight - 24);
    if (!st.nw || !st.nh) return;
    var s = Math.min(1, cw / st.nw, ch / st.nh);
    st.s = clampS(s);
    st.tx = (imgWrap.clientWidth - st.nw * st.s) / 2;
    st.ty = (imgWrap.clientHeight - st.nh * st.s) / 2;
    apply();
  }
  function zoomAt(cx, cy, factor) {
    var ns = clampS(st.s * factor);
    if (Math.abs(ns - st.s) < 1e-5) return;
    var k = ns / st.s;
    st.tx = cx - (cx - st.tx) * k;
    st.ty = cy - (cy - st.ty) * k;
    st.s = ns;
    apply();
  }
  function initSize() {
    st.nw = im.naturalWidth || 600; st.nh = im.naturalHeight || 400;
    im.style.width = st.nw + 'px'; im.style.height = st.nh + 'px';
    fit();
  }
  if (im.complete && im.naturalWidth) setTimeout(initSize, 20);
  im.addEventListener('load', function () { setTimeout(initSize, 0); });
  im.addEventListener('error', function () { UI.toast('图片加载失败', 'warn'); });
  bIn.addEventListener('click', function () { zoomAt(imgWrap.clientWidth / 2, imgWrap.clientHeight / 2, 1.25); });
  bOut.addEventListener('click', function () { zoomAt(imgWrap.clientWidth / 2, imgWrap.clientHeight / 2, 1 / 1.25); });
  bFit.addEventListener('click', fit);
  bOne.addEventListener('click', function () {
    var cx = imgWrap.clientWidth / 2, cy = imgWrap.clientHeight / 2;
    zoomAt(cx, cy, 1 / st.s);
    st.tx = (imgWrap.clientWidth - st.nw) / 2;
    st.ty = (imgWrap.clientHeight - st.nh) / 2;
    apply();
  });
  imgWrap.addEventListener('wheel', function (ev) {
    ev.preventDefault();
    var rect = imgWrap.getBoundingClientRect();
    var f = Math.exp(-ev.deltaY * 0.0016);
    f = Core.clamp(f, 0.6, 1.6);
    zoomAt(ev.clientX - rect.left, ev.clientY - rect.top, f);
  }, { passive: false });
  imgWrap.addEventListener('dblclick', function () {
    if (st.s < 0.999 || st.s > 1.001) { st.s = 1; st.tx = (imgWrap.clientWidth - st.nw) / 2; st.ty = (imgWrap.clientHeight - st.nh) / 2; apply(); }
    else fit();
  });
  var drag = null;
  imgWrap.addEventListener('mousedown', function (ev) {
    if (ev.button !== 0) return;
    ev.preventDefault();
    drag = { x: ev.clientX, y: ev.clientY, tx: st.tx, ty: st.ty };
    imgWrap.classList.add('dragging');
    function mv(e) { if (!drag) return; st.tx = drag.tx + (e.clientX - drag.x); st.ty = drag.ty + (e.clientY - drag.y); apply(); }
    function up() { drag = null; imgWrap.classList.remove('dragging'); document.removeEventListener('mousemove', mv, true); document.removeEventListener('mouseup', up, true); }
    document.addEventListener('mousemove', mv, true);
    document.addEventListener('mouseup', up, true);
  });
};

/* ---------- 表格单元格图片 / 附件 ---------- */
App.pickCellFiles = function (kind) {
  if (App.ui.editing) App.commitActiveEdit();
  var ctx = TableBar.ctx();
  if (!ctx || !App.ui.tableSel) { UI.toast('请先在表格中选中一个单元格', 'warn'); return; }
  var rg = TableOps.normRange(ctx.t, App.ui.tableSel);
  App.ui.cellFileTarget = { nodeId: ctx.node.id, r: rg.r1, c: rg.c1, kind: kind === 'image' ? 'image' : 'file' };
  var inp = document.getElementById(kind === 'image' ? 'file-cell-image' : 'file-cell-attach');
  inp.value = '';
  inp.click();
};

App.handleCellFiles = function (files, kind) {
  var list = Array.prototype.slice.call(files || []);
  var target = App.ui.cellFileTarget;
  if (!list.length || !target) return;
  var map = Store.currentMap();
  if (!map) return;
  var node = map.nodes[target.nodeId];
  if (!node || !node.table) { UI.toast('目标表格节点不存在', 'warn'); return; }
  var added = 0, skipped = 0;
  var chain = Promise.resolve();
  list.forEach(function (f) {
    chain = chain.then(function () {
      if (kind === 'image' && !/^image\//.test(f.type || '')) { skipped++; return; }
      if (f.size > (kind === 'image' ? 5 : 20) * 1024 * 1024) {
        skipped++;
        UI.toast('「' + f.name + '」过大（' + (kind === 'image' ? '图片上限 5MB' : '附件上限 20MB') + '），已跳过', 'warn', 2400);
        return;
      }
      return readFileAsDataURL(f).then(function (dataUrl) {
        var att = { id: Core.uid('ca'), name: f.name, size: f.size, type: f.type || '', dataUrl: dataUrl, addedAt: Date.now(), kind: kind === 'image' ? 'image' : 'file' };
        var ok = Store.tableMutate(map.id, target.nodeId, kind === 'image' ? '单元格插入图片' : '单元格添加附件', function (tt) {
          return TableOps.addAttachment(tt, target.r, target.c, att);
        });
        if (ok) added++; else skipped++;
      }).catch(function () { skipped++; });
    });
  });
  chain.then(function () {
    if (added) {
      App.refresh();
      UI.toast('已向单元格添加 ' + added + ' 个' + (kind === 'image' ? '图片' : '附件') + (skipped ? '（' + skipped + ' 个跳过）' : '') + '；点击单元格右上角角标可打开', 'success', 2800);
    } else if (skipped) UI.toast('没有添加任何文件（已跳过 ' + skipped + ' 个）', 'warn', 2200);
  });
};

App.openCellAttachment = function (btn) {
  if (App.ui.editing) App.commitActiveEdit();
  var map = Store.currentMap();
  var node = map && map.nodes[btn.dataset.node];
  if (!node || !node.table) return;
  var r = +btn.dataset.r, c = +btn.dataset.c;
  var cell = node.table.cells[r] && node.table.cells[r][c];
  var atts = cell && cell.attachments;
  if (!atts || !atts.length) return;
  function openAtt(a) { App.openAttachment(a); }
  if (btn.dataset.more === '1') {
    var rr = btn.getBoundingClientRect();
    var menuItems = atts.map(function (a) {
      return { label: (a.kind === 'image' ? '🖼 ' : '📎 ') + (a.name || '未命名') + '（' + Core.fmtSize(a.size || 0) + '）· 打开', action: function () { openAtt(a); } };
    });
    menuItems.push({ divider: true });
    atts.forEach(function (a) {
      menuItems.push({ label: '移除：' + (a.name || '未命名'), icon: 'trash', danger: true, action: function () {
        Store.tableMutate(map.id, nodeId, '移除单元格' + (a.kind === 'image' ? '图片' : '附件'), function (tt) { return TableOps.removeAttachment(tt, r, c, a.id); });
        App.refresh();
      } });
    });
    UI.showMenu(rr.left, rr.bottom + 4, menuItems);
    return;
  }
  var att = null;
  for (var i = 0; i < atts.length; i++) {
    if (atts[i].id != null && String(atts[i].id) === btn.dataset.att) { att = atts[i]; break; }
  }
  if (!att) return;
  openAtt(att);
};

/* ============================== 子导图 / 批注 / 附件 / 图片 / 文件 ============================== */
App.createChildMapFlow = function (nodeId) {
  var map = Store.currentMap();
  var node = map && map.nodes[nodeId];
  if (!node) return;
  var def = (node.text || '').replace(/\s+/g, ' ').trim() || '子导图';
  UI.prompt({
    title: '新建子导图', label: '子导图标题（与父导图关联节点文字保持一致）', value: def, okText: '创建并进入',
    hint: '新导图会创建并关联到节点「' + Core.truncate((node.text || '').replace(/\s+/g, ' '), 18) + '」，创建后直接下钻进入。之后点击该节点的「下钻」标签即可随时进入。'
  }).then(function (title) {
    if (title == null) return;
    var id = Store.createChildMap(map.id, nodeId, title || def);
    if (!id) { UI.toast('创建子导图失败', 'error'); return; }
    App.openMap(id);
    UI.toast('已创建并下钻到子导图《' + Store.mapById(id).title + '》', 'success');
  });
};

App.openNodeSection = function (sec) {
  var id = App.primaryId();
  if (!id) return;
  App.ui.selection = [id]; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
  if (sec === 'comments') { App.refresh(); App.openCommentsDialog(id, Store.currentMapId()); return; }
  Inspector.focusSection(sec);
  App.refresh();
};

App.onBadgeClick = function (bdg) {
  if (App.ui.editing) App.commitActiveEdit();
  var nel = bdg.closest('.mm-node');
  var id = nel && nel.dataset.id;
  var map = Store.currentMap();
  var node = map && map.nodes[id];
  if (!node) return;
  var kind = bdg.dataset.badge;
  if (kind === 'link') {
    if (node.hyperlink) window.open(node.hyperlink, '_blank', 'noopener');
    return;
  }
  if (kind === 'nodeLink') {
    var li = Store.resolveNodeLink(map, node);
    if (li) App.jumpToNode(li.nodeId, li.mapId);
    else UI.toast('该内链指向的节点已不存在', 'warn');
    return;
  }
  App.ui.selection = [id]; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
  if (kind === 'image') {
    if (node.image) { App.refresh(); App.previewImage(node.image); }
    return;
  }
  if (kind === 'comments') {
    App.refresh();
    App.openCommentsDialog(id, map.id);
    return;
  }
  Inspector.focusSection(kind === 'note' ? 'note' : kind);
  App.refresh();
};

function readFileAsDataURL(file) {
  return new Promise(function (resolve, reject) {
    var fr = new FileReader();
    fr.onload = function () { resolve(fr.result); };
    fr.onerror = function () { reject(fr.error || new Error('读取失败')); };
    fr.readAsDataURL(file);
  });
}

App.pickImage = function () {
  var id = App.primaryId();
  if (!id) { UI.toast('请先选中一个节点', 'warn'); return; }
  App.ui.imageTarget = id;
  var inp = document.getElementById('file-image');
  inp.value = '';
  inp.click();
};

App.pickAttachments = function () {
  var id = App.primaryId();
  if (!id) { UI.toast('请先选中一个节点', 'warn'); return; }
  App.ui.attachTarget = id;
  var inp = document.getElementById('file-attach');
  inp.value = '';
  inp.click();
};

App.downloadAttachment = function (att) {
  try {
    var a = document.createElement('a');
    a.href = att.dataUrl;
    a.download = att.name || '附件';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 500);
  } catch (e) {
    UI.toast('下载失败：' + e.message, 'error');
  }
};
App.dataUrlToBlob = function (dataUrl) {
  var s = String(dataUrl || '');
  var m = /^data:([^,]*),([\s\S]*)$/.exec(s);
  if (!m) return null;
  var meta = m[1] || '', body = m[2] || '';
  var mime = (meta.split(';')[0] || 'application/octet-stream').trim() || 'application/octet-stream';
  var isB64 = /;base64/i.test(meta);
  try {
    if (isB64) {
      var bin = atob(body), arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return new Blob([arr], { type: mime });
    }
    return new Blob([decodeURIComponent(body)], { type: mime });
  } catch (e) { return null; }
};
App.attMime = function (att) {
  if (!att) return '';
  if (att.type) return String(att.type).toLowerCase();
  var m = /^data:([^;,]+)/i.exec(att.dataUrl || '');
  if (m) return m[1].toLowerCase();
  var n = String(att.name || '').toLowerCase();
  if (/\.(png|jpe?g|gif|webp|bmp|svg)$/.test(n)) return 'image/*';
  if (/\.pdf$/.test(n)) return 'application/pdf';
  if (/\.(txt|md|csv|json|xml|html?|log)$/.test(n)) return 'text/plain';
  return '';
};
/* 浏览器可直接预览的格式；Office 等格式受浏览器安全限制无法直接唤起本机程序，只能下载后打开
   注意：不能用 /xml/ 直接匹配 MIME，否则 application/vnd.openxmlformats-... 会被误判 */
App.isViewableAttachment = function (att) {
  var t = App.attMime(att);
  if (/^(image|audio|video)\//.test(t) || /^text\//.test(t)) return true;
  return t === 'application/pdf' || t === 'application/json' || t === 'application/xml' || t === 'application/javascript' || t === 'application/xhtml+xml';
};
/* 附件文本解码：优先 UTF-8，失败时回退 GBK（避免 .md / .txt 在浏览器里乱码） */
App.attachmentBytes = function (dataUrl) {
  var s = String(dataUrl || '');
  var m = /^data:([^,]*),([\s\S]*)$/.exec(s);
  if (!m) return null;
  var meta = m[1] || '', body = m[2] || '';
  try {
    if (/;base64/i.test(meta)) {
      var bin = atob(body), arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return arr;
    }
    var str = decodeURIComponent(body), out = new Uint8Array(str.length);
    for (var k = 0; k < str.length; k++) out[k] = str.charCodeAt(k) & 255;
    return out;
  } catch (e) { return null; }
};
App.attachmentText = function (att) {
  var bytes = App.attachmentBytes(att && att.dataUrl);
  if (!bytes) return '';
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { /* not UTF-8 */ }
  try { return new TextDecoder('gbk').decode(bytes); } catch (e2) { /* ignore */ }
  try { return new TextDecoder('utf-8').decode(bytes); } catch (e3) { return ''; }
};
App.isMarkdownAttachment = function (att) {
  var n = String(att && att.name || '').toLowerCase(), t = App.attMime(att);
  return /\.(md|markdown|mdown)$/.test(n) || /markdown/.test(t);
};
App.isPlainTextAttachment = function (att) {
  var t = App.attMime(att);
  return /^text\//.test(t) && !/html/.test(t) || /\.(txt|log|json|xml|csv|yaml|yml|ini)$/i.test(att && att.name || '');
};
/* 浏览器内打开附件：文本统一按 UTF-8 输出；Markdown 直接渲染为排版好的网页，避免乱码与源码难读 */
App.openAttachmentInBrowser = function (att) {
  if (!att || !att.dataUrl) { UI.toast('附件内容不存在', 'warn'); return false; }
  var name = att.name || '附件';
  var blob = null;
  if (App.isMarkdownAttachment(att)) {
    var mdText = App.attachmentText(att);
    var safeTitle = Core.esc(name);
    var html = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + safeTitle + '</title>' +
      '<style>body{margin:0;background:#F5F6FA;color:#1F2937;font-family:"Microsoft YaHei","PingFang SC","Segoe UI",Arial,sans-serif;line-height:1.75;}' +
      '.wrap{max-width:900px;margin:0 auto;padding:28px 26px 60px;}' +
      '.bar{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px;font-size:12px;color:#6B7280;}' +
      '.card{background:#fff;border:1px solid #E5E9F2;border-radius:14px;padding:26px 34px;box-shadow:0 6px 24px rgba(15,23,42,.06);}' +
      '.card h1,.card h2,.card h3,.card h4{line-height:1.4;margin:1.2em 0 .5em;}.card h1:first-child,.card h2:first-child{margin-top:0;}' +
      '.card h1{font-size:24px;border-bottom:1px solid #EEF1F6;padding-bottom:8px;}.card h2{font-size:20px;}.card h3{font-size:16.5px;}' +
      '.card p{margin:.55em 0;}.card ul,.card ol{padding-left:1.6em;margin:.5em 0;}.card li{margin:.2em 0;}' +
      '.card code{background:#F1F3F9;border-radius:4px;padding:1px 5px;font-family:Consolas,Menlo,monospace;font-size:.92em;}' +
      '.card pre{background:#0F172A;color:#E5E9F2;border-radius:10px;padding:12px 14px;overflow:auto;line-height:1.55;}' +
      '.card pre code{background:none;padding:0;color:inherit;}' +
      '.card blockquote{margin:.7em 0;padding:6px 14px;border-left:4px solid #A5B4FC;background:#F8FAFF;color:#475569;border-radius:0 8px 8px 0;}' +
      '.card table{border-collapse:collapse;margin:.8em 0;width:100%;}.card th,.card td{border:1px solid #DDE3EE;padding:6px 10px;text-align:left;}' +
      '.card th{background:#EEF2FF;}.card a{color:#4F46E5;}.card hr{border:none;border-top:1px solid #E5E9F2;margin:1.2em 0;}' +
      '</style></head><body><div class="wrap"><div class="bar"><span>📄 ' + safeTitle + ' · Markdown 渲染预览</span><span>原文件内容保持不变</span></div><article class="card">' +
      Core.renderMarkdown(mdText) + '</article></div></body></html>';
    blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  } else if (App.isPlainTextAttachment(att)) {
    var text = App.attachmentText(att);
    blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  } else {
    blob = App.dataUrlToBlob(att.dataUrl);
    if (blob && /^text\//.test(blob.type) && !/charset=/i.test(blob.type)) {
      blob = new Blob([App.attachmentText(att)], { type: blob.type + ';charset=utf-8' });
    }
  }
  if (!blob) return false;
  var url = URL.createObjectURL(blob);
  var w = null;
  try { w = window.open(url, '_blank'); } catch (e) { /* ignore */ }
  if (w) {
    UI.toast('已用浏览器新标签页打开「' + name + '」' + (App.isMarkdownAttachment(att) ? '（Markdown 已渲染为网页，不再乱码）' : ''), 'success', 2800);
    setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }, 120000);
    return true;
  }
  try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
  return false;
};

/* ---------- 本机打开助手（可选）：通过 127.0.0.1:18765 调用系统默认程序 / 打开方式 ---------- */
App.localHelper = (function () {
  var base = 'http://127.0.0.1:18765';
  var cached = null, lastCheck = 0, pending = null;
  function request(path, opts, timeout) {
    opts = opts || {};
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) { /* ignore */ } }, timeout || 1200) : null;
    var headers = { 'X-Situ-Helper': '1' };
    if (opts.body) headers['Content-Type'] = 'application/json';
    var init = { method: opts.method || 'GET', headers: headers, cache: 'no-store' };
    if (ctrl) init.signal = ctrl.signal;
    if (opts.body) init.body = opts.body;
    return fetch(base + path, init).then(function (r) {
      if (timer) clearTimeout(timer);
      return r.json();
    }).catch(function (e) {
      if (timer) clearTimeout(timer);
      throw e;
    });
  }
  function ping(force) {
    if (!force && cached != null && Date.now() - lastCheck < 5000) return Promise.resolve(cached);
    if (pending) return pending;
    pending = request('/ping', { method: 'GET' }, 900).then(function (j) {
      cached = !!(j && j.ok); lastCheck = Date.now(); pending = null; return cached;
    }).catch(function () {
      cached = false; lastCheck = Date.now(); pending = null; return false;
    });
    return pending;
  }
  function base64Of(dataUrl) {
    var m = /^data:[^,]*;base64,([\s\S]*)$/.exec(String(dataUrl || ''));
    if (m) return m[1];
    var bytes = App.attachmentBytes(dataUrl);
    if (!bytes) return '';
    var bin = '';
    for (var i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    return btoa(bin);
  }
  function open(att, action) {
    if (!att || !att.dataUrl) return Promise.resolve({ ok: false, reason: 'nodata' });
    return ping(true).then(function (ok) {
      if (!ok) return { ok: false, reason: 'offline' };
      var payload = { name: att.name || '附件', data: base64Of(att.dataUrl), action: action || 'default' };
      return request('/open', { method: 'POST', body: JSON.stringify(payload) }, 20000).then(function (j) {
        return j && typeof j === 'object' ? j : { ok: false, reason: 'badresp' };
      }).catch(function (e) { return { ok: false, reason: 'error', message: e && e.message ? e.message : '请求失败' }; });
    });
  }
  return { ping: ping, open: open, base: base, invalidate: function () { cached = null; lastCheck = 0; pending = null; } };
})();

App.openAttachmentWithHelper = function (att, action) {
  return App.localHelper.open(att, action).then(function (res) {
    if (res && res.ok) {
      UI.toast(action === 'choose' ? '已打开 Windows「打开方式」窗口，请选择要用哪个程序打开' : '已用电脑默认软件打开「' + (att.name || '附件') + '」', 'success', 3000);
    } else if (res && res.reason === 'offline') {
      UI.toast('本机打开助手未运行：请先双击软件目录中的「启动本机助手.cmd」，再重试', 'warn', 3600);
    } else if (res && res.reason === 'nodata') {
      UI.toast('附件内容不存在', 'warn');
    } else {
      UI.toast('调用本机程序失败：' + ((res && res.message) || '请检查本机助手窗口'), 'error', 3400);
    }
    return res;
  });
};

/* 打开附件对话框：浏览器预览 / 默认软件打开 / 选择打开方式 / 下载 */
App.openAttachmentDialog = function (att) {
  if (!att || !att.dataUrl) { UI.toast('附件内容不存在', 'warn'); return; }
  if (App.ui.editing) App.commitActiveEdit();
  var name = att.name || '附件';
  var t = App.attMime(att);
  var isImg = /^image\//.test(t) || att.kind === 'image';
  var isMd = App.isMarkdownAttachment(att);
  var viewable = isImg || App.isViewableAttachment(att);
  var body = UI.el('div', { class: 'att-open-dialog' });
  var info = UI.el('div', { class: 'att-open-info' });
  info.appendChild(UI.el('div', { class: 'att-open-ic', text: isImg ? '🖼️' : (isMd ? '📝' : (/pdf/.test(t) ? '📕' : (/word|doc/.test(t) ? '📘' : (/sheet|excel/.test(t) ? '📗' : '📎')))) }));
  var meta = UI.el('div', { class: 'att-open-meta' });
  meta.appendChild(UI.el('b', { text: name }));
  meta.appendChild(UI.el('span', { text: (att.size ? Core.fmtSize(att.size) + ' · ' : '') + (isMd ? 'Markdown 文档' : (t || '未知类型')) }));
  info.appendChild(meta);
  body.appendChild(info);

  var helperBox = UI.el('div', { class: 'att-helper-box' });
  var helperDot = UI.el('span', { class: 'att-helper-dot' });
  var helperText = UI.el('span', { class: 'att-helper-text', text: '正在检测本机打开助手…' });
  var bRecheck = UI.el('button', { type: 'button', class: 'link-btn', text: '重新检测' });
  helperBox.appendChild(helperDot); helperBox.appendChild(helperText); helperBox.appendChild(bRecheck);
  body.appendChild(helperBox);

  var options = UI.el('div', { class: 'att-open-opts' });
  function opt(iconText, title, desc, cls, disabled, fn) {
    var b = UI.el('button', { type: 'button', class: 'att-open-opt' + (cls ? ' ' + cls : ''), disabled: !!disabled });
    b.appendChild(UI.el('span', { class: 'att-open-opt-ic', text: iconText }));
    var tx = UI.el('span', { class: 'att-open-opt-tx' });
    tx.appendChild(UI.el('b', { text: title }));
    tx.appendChild(UI.el('span', { text: desc }));
    b.appendChild(tx);
    b.addEventListener('click', function () { if (!b.disabled) fn(); });
    options.appendChild(b);
    return b;
  }
  var bBrowser = viewable ? opt(isImg ? '🖼️' : (isMd ? '📝' : '🌐'),
    isMd ? '在浏览器中预览（Markdown 渲染）' : (isImg ? '预览图片' : '在浏览器新标签中查看'),
    isMd ? '自动识别 UTF-8 / GBK 编码，把 Markdown 渲染成排版好的网页，不会再乱码' : '用浏览器直接打开，支持图片、PDF、文本、音视频等',
    'browser', false, function () { api.close(); if (isImg) App.previewImage(att); else App.openAttachmentInBrowser(att); }) : null;
  var bDefault = opt('🚀', '用电脑默认软件打开', '直接调用系统默认程序打开原文件（需要本机打开助手在运行）', '', false, function () { App.openAttachmentWithHelper(att, 'default').then(function (r) { if (r && r.ok) api.close(); else refreshHelper(true); }); });
  var bChoose = opt('🧰', '选择打开方式…', '弹出 Windows「打开方式」窗口，由你选择用哪个软件打开', '', false, function () { App.openAttachmentWithHelper(att, 'choose').then(function (r) { if (r && r.ok) api.close(); else refreshHelper(true); }); });
  var bDownload = opt('⬇️', '下载文件', '把原文件保存到电脑（浏览器下载目录），随后可双击打开', '', false, function () { App.downloadAttachment(att); UI.toast('已下载「' + name + '」', 'success', 2000); });
  body.appendChild(options);

  var guide = UI.el('div', { class: 'att-helper-guide' });
  guide.innerHTML = '💡 浏览器出于安全限制，网页本身不能直接启动本机程序。要使用「默认软件打开 / 选择打开方式」，请先双击软件目录里的 <b>启动本机助手.cmd</b>（保持弹出的窗口开启），再点上面的「重新检测」。不启动助手也可以正常预览或下载附件。';
  body.appendChild(guide);

  function refreshHelper(force) {
    if (force) App.localHelper.invalidate();
    helperText.textContent = '正在检测本机打开助手…';
    helperBox.classList.remove('on', 'off');
    App.localHelper.ping(!!force).then(function (ok) {
      helperBox.classList.toggle('on', ok);
      helperBox.classList.toggle('off', !ok);
      helperText.textContent = ok ? '本机打开助手：已连接，可直接调用电脑默认软件 / 选择打开方式' : '本机打开助手：未运行（浏览器预览、下载仍可使用）';
      bDefault.disabled = !ok; bChoose.disabled = !ok;
      guide.style.display = ok ? 'none' : 'block';
    });
  }
  bRecheck.addEventListener('click', function () { refreshHelper(true); });

  var api = UI.modal({
    title: '打开附件', width: 560, body: body, maskClose: true, resizable: true,
    buttons: [{ text: '关闭', onClick: function (a) { a.close(); } }]
  });
  refreshHelper(false);
};

App.openAttachment = function (att) {
  if (!att || !att.dataUrl) { UI.toast('附件内容不存在', 'warn'); return; }
  var t = App.attMime(att);
  if (/^image\//.test(t) || att.kind === 'image') { App.previewImage(att); return; }
  App.openAttachmentDialog(att);
};

App.safeFilename = function (s) {
  var v = String(s == null ? '思维导图' : s).replace(/[\\/:*?"<>|\r\n\t]+/g, '_').replace(/\s+/g, ' ').trim();
  return (v || '思维导图').slice(0, 60);
};

App.downloadBlob = function (blob, filename) {
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); URL.revokeObjectURL(url); }, 800);
};

App.exportProjectFile = function () {
  if (App.ui.editing) App.commitActiveEdit();
  var ws = Store.workspace;
  var data = Store.exportData();
  App.downloadBlob(new Blob([data], { type: 'application/json;charset=utf-8' }), App.safeFilename(ws.name) + '.mmap');
  UI.toast('已导出工程文件（.mmap），可通过「文件 → 导入工程文件」恢复', 'success', 2600);
};

function importProjectFromText(text) {
  var obj;
  try { obj = JSON.parse(text); } catch (e) { UI.toast('导入失败：文件不是有效的 JSON 工程文件', 'error', 2600); return; }
  if (!obj || !Array.isArray(obj.maps) || !obj.maps.length) { UI.toast('导入失败：文件中没有导图数据', 'error', 2600); return; }
  var mapCount = obj.maps.length, nodeCount = 0;
  obj.maps.forEach(function (m) { if (m && m.nodes) nodeCount += Object.keys(m.nodes).length; });
  UI.confirm({
    title: '导入工程文件',
    message: '将导入 ' + mapCount + ' 张导图、' + nodeCount + ' 个节点，并替换当前工作区。\n\n当前工作区会被覆盖（可用 Ctrl+Z 撤销，建议先导出备份）。\n\n确定导入吗？',
    okText: '导入并替换', danger: true
  }).then(function (yes) {
    if (!yes) return;
    try {
      Store.importData(obj);
      App.resetViewState();
      Renderer.render(); Renderer.fitView();
      App.refreshChrome();
      UI.toast('导入成功：' + mapCount + ' 张导图', 'success');
    } catch (e) {
      UI.toast('导入失败：' + e.message, 'error', 3000);
    }
  });
}

/* ============================== 搜索（跨导图 + 结果列表） ============================== */
App.clearSearch = function (keepFocus) {
  var ui = App.ui;
  ui.search = { query: '', open: false, results: [], matches: [], current: null, active: -1, seq: (ui.search.seq || 0) + 1, ocrError: '' };
  var si = document.getElementById('search-input');
  if (si && !keepFocus) si.value = '';
  App.refresh();
};

/* 搜索范围：当前导图 + 其全部下级子导图（按 parentMapId 链递归） */
App.searchMapsFor = function (cur) {
  var ws = Store.workspace, maps = [cur], seen = {};
  seen[cur.id] = 1;
  var queue = [cur.id];
  while (queue.length) {
    var mid = queue.shift();
    ws.maps.forEach(function (m) {
      if (m.parentMapId === mid && !seen[m.id]) { seen[m.id] = 1; maps.push(m); queue.push(m.id); }
    });
  }
  return maps;
};

App.runSearch = function (q, opts) {
  opts = opts || {};
  var cur = Store.currentMap();
  if (!cur) return;
  var ui = App.ui;
  var raw = q == null ? '' : String(q);
  var term = raw.trim();
  var lower = term.toLowerCase();
  function has(v) { return v != null && String(v).toLowerCase().indexOf(lower) >= 0; }
  function oneLine(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
  function clip(v, max) {
    var t = oneLine(v);
    if (t.length <= max) return t;
    var idx = t.toLowerCase().indexOf(lower);
    var start = Math.max(0, idx - Math.floor(max / 3));
    return (start > 0 ? '…' : '') + t.slice(start, start + max) + (start + max < t.length ? '…' : '');
  }
  ui.search.query = raw;
  ui.search.results = []; ui.search.matches = []; ui.search.current = null;
  ui.search.active = (opts.active != null) ? opts.active : -1;
  if (term) {
    var maps = App.searchMapsFor(cur);
    var results = [];
    maps.forEach(function (m) {
      var idx = Core.nodeIndex(m);
      idx.order.forEach(function (nid) {
        var n = m.nodes[nid];
        if (!n) return;
        var tags = [], sub = '';
        if (has(n.text)) tags.push('text');
        if (n.note && has(n.note)) { tags.push('note'); if (!sub) sub = '备注：' + clip(n.note, 48); }
        if (n.comments && n.comments.length) {
          var cm = n.comments.filter(function (c) { return has(c.text); })[0];
          if (cm) { tags.push('comments'); if (!sub) sub = '批注：' + clip(cm.text, 48); }
        }
        if (n.attachments && n.attachments.length) {
          var at = n.attachments.filter(function (a) { return has(a.name); })[0];
          if (at) { tags.push('attachment'); if (!sub) sub = '附件：' + oneLine(at.name); }
        }
        if (n.image && has(n.image.name)) { tags.push('image'); if (!sub) sub = '图片：' + oneLine(n.image.name); }
        if (n.table) {
          var hitCell = null;
          for (var r = 0; r < n.table.rows && hitCell == null; r++) {
            for (var c = 0; c < n.table.cols && hitCell == null; c++) {
              var cell = n.table.cells[r] && n.table.cells[r][c];
              if (cell && typeof cell === 'object') {
                if (has(cell.text)) hitCell = clip(cell.text, 44);
                else if (cell.attachments && cell.attachments.some(function (a) { return has(a.name); })) hitCell = '（单元格图片/附件）' + oneLine((cell.attachments.filter(function (a) { return has(a.name); })[0] || {}).name || '');
              }
            }
          }
          if (hitCell != null) { tags.push('table'); if (!sub) sub = '表格：' + hitCell; }
        }
        if (n.hyperlink && has(n.hyperlink)) { tags.push('link'); if (!sub) sub = '超链接：' + oneLine(n.hyperlink); }
        if (tags.length) {
          var label = oneLine(n.text) || (n.table ? '（表格节点）' : '（空节点）');
          results.push({ mapId: m.id, mapTitle: m.title, nodeId: nid, text: label, tags: tags, sub: sub, field: tags[0] });
        }
      });
    });
    ui.search.results = results;
    ui.search.matches = results.filter(function (r) { return r.mapId === cur.id; }).map(function (r) { return r.nodeId; });
    ui.search.open = (opts.open === false) ? false : true;
  } else {
    ui.search.open = false;
  }
  ui.search.seq = (ui.search.seq || 0) + 1;
  ui.search.ocrError = '';
  App.refresh();
  if (term) App.enrichSearchAsync(term, cur, ui.search.seq);
};

App.appendSearchHighlight = function (host, text, term) {
  text = String(text == null ? '' : text);
  if (!term) { host.appendChild(document.createTextNode(text)); return; }
  var lower = text.toLowerCase(), t = term.toLowerCase(), from = 0, pos;
  while (t && (pos = lower.indexOf(t, from)) >= 0) {
    if (pos > from) host.appendChild(document.createTextNode(text.slice(from, pos)));
    var mk = document.createElement('mark');
    mk.textContent = text.slice(pos, pos + term.length);
    host.appendChild(mk);
    from = pos + term.length;
  }
  if (from < text.length) host.appendChild(document.createTextNode(text.slice(from)));
};

App.renderSearchPanel = function () {
  var panel = document.getElementById('search-panel');
  if (!panel) return;
  var ui = App.ui;
  if (!ui || !ui.search) return;
  var q = ui.search.query || '';
  var term = q.trim();
  if (!term || !ui.search.open) { panel.hidden = true; if (panel.firstChild) UI.clear(panel); return; }
  var results = ui.search.results || [];
  UI.clear(panel);
  var head = UI.el('div', { class: 'sp-head' });
  var headTxt = UI.el('span');
  headTxt.appendChild(document.createTextNode('搜索「'));
  headTxt.appendChild(UI.el('b', { text: Core.truncate(term, 20) }));
  headTxt.appendChild(document.createTextNode('」：共 '));
  headTxt.appendChild(UI.el('b', { text: String(results.length) }));
  headTxt.appendChild(document.createTextNode(' 条'));
  head.appendChild(headTxt);
  head.appendChild(UI.el('span', { class: 'sp-hint', text: '↑↓ 选择 · Enter 打开 · Esc 关闭' }));
  panel.appendChild(head);
  if (!results.length) {
    var em = '没有找到匹配内容。\n搜索范围：当前导图及其全部下级子导图；包括节点文字、备注、批注、表格单元格、附件名、附件内容（txt / md / docx / xlsx / pptx / pdf）' + (typeof ContentParse !== 'undefined' && ContentParse.ocrReady() ? '、图片 OCR 文字' : '') + '、图片名与超链接。';
    panel.appendChild(UI.el('div', { class: 'sp-empty', text: em }));
    if (typeof ContentParse !== 'undefined') panel.appendChild(UI.el('div', { class: 'sp-foot', text: ContentParse.ocrReady() ? '已启用图片 OCR 识别；附件内容与图片文字结果会在识别后自动追加。' : '提示：在「文件 → 设置 → OCR 图片文字识别」配置免费 API Key 后，可搜索图片中的文字。' }));
    panel.hidden = false;
    return;
  }
  var list = UI.el('div', { class: 'sp-list' });
  results.slice(0, 80).forEach(function (r, idx) {
    var row = UI.el('div', { class: 'sp-row' + (idx === ui.search.active ? ' active' : ''), 'data-idx': idx });
    row.appendChild(UI.el('span', { class: 'sp-map', text: r.mapTitle || '导图', title: '所属导图：' + (r.mapTitle || '') }));
    var main = UI.el('div', { class: 'sp-main' });
    var txtEl = UI.el('div', { class: 'sp-text' });
    App.appendSearchHighlight(txtEl, r.text, term);
    main.appendChild(txtEl);
    if (r.sub) {
      var subEl = UI.el('div', { class: 'sp-sub' });
      App.appendSearchHighlight(subEl, r.sub, term);
      main.appendChild(subEl);
    }
    row.appendChild(main);
    var tagsBox = UI.el('div', { class: 'sp-tags' });
    var TAG_LABEL = { text: '文字', note: '备注', comments: '批注', attachment: '附件', attachtext: '附件内容', ocr: '图片文字', image: '图片', table: '表格', link: '链接' };
    r.tags.forEach(function (tg) { tagsBox.appendChild(UI.el('span', { class: 'sp-tag t-' + tg, text: TAG_LABEL[tg] || tg })); });
    row.appendChild(tagsBox);
    row.addEventListener('click', function () { App.openSearchResult(idx); });
    row.addEventListener('mousemove', function () {
      if (ui.search.active === idx) return;
      ui.search.active = idx;
      Array.prototype.forEach.call(list.querySelectorAll('.sp-row'), function (x) { x.classList.toggle('active', +x.dataset.idx === idx); });
    });
    list.appendChild(row);
  });
  panel.appendChild(list);
  if (results.length > 80) panel.appendChild(UI.el('div', { class: 'sp-empty', style: { padding: '8px' }, text: '仅显示前 80 条（共 ' + results.length + ' 条），请输入更精确的关键词。' }));
  if (typeof ContentParse !== 'undefined') {
    var footTxt;
    if (ui.search.ocrError) footTxt = 'OCR 识别失败：' + ui.search.ocrError + '（可在「文件 → 设置 → OCR」检查 API Key 与网络）';
    else if (ContentParse.ocrReady()) footTxt = '已同时搜索附件文字（txt/md/docx/xlsx/pptx/pdf）并启用图片 OCR 识别；识别结果可能稍后追加。';
    else footTxt = '已同时搜索附件文字（txt/md/docx/xlsx/pptx/pdf）；未配置 OCR API 时图片文字不参与搜索（文件 → 设置 → OCR 可配置免费 API）。';
    panel.appendChild(UI.el('div', { class: 'sp-foot', text: footTxt, title: footTxt }));
  }
  panel.hidden = false;
};

App.openSearchResult = function (idx) {
  var ui = App.ui;
  var r = ui.search.results && ui.search.results[idx];
  if (!r) return;
  var q = ui.search.query;
  ui.search.open = false;
  if (r.mapId !== Store.currentMapId()) {
    App.openMap(r.mapId, { selectNode: r.nodeId });
    var si = document.getElementById('search-input');
    if (si) si.value = q;
    App.runSearch(q, { open: false });
    App.ui.search.current = r.nodeId;
    App.refresh();
    Renderer.centerOnNode(r.nodeId);
    App.positionQuickBars();
  } else {
    ui.search.matches = (ui.search.results || []).filter(function (x) { return x.mapId === r.mapId; }).map(function (x) { return x.nodeId; });
    ui.search.current = r.nodeId;
    App.selectAndReveal(r.nodeId);
  }
  UI.toast('已打开' + (r.mapTitle ? '《' + r.mapTitle + '》中的' : '') + '节点', 'success', 1400);
};

/* ============================== 搜索增强：附件内容 / 图片 OCR（异步追加结果） ============================== */
function searchSnippet(text, lowerTerm, max) {
  var flat = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  var idx = flat.toLowerCase().indexOf(lowerTerm);
  if (idx < 0) return flat.slice(0, max);
  var half = Math.floor(max / 3);
  var start = Math.max(0, idx - half);
  return (start > 0 ? '…' : '') + flat.slice(start, start + max) + (start + max < flat.length ? '…' : '');
}
App.enrichSearchAsync = function (term, cur, seq) {
  if (!term || typeof ContentParse === 'undefined') return Promise.resolve();
  var lower = term.toLowerCase();
  var ui = App.ui;
  var wasOpen = !!ui.search.open;
  var maps = App.searchMapsFor(cur);
  var known = {};
  (ui.search.results || []).forEach(function (r) { known[r.mapId + '|' + r.nodeId] = 1; });
  var seenTag = {};
  var added = [];
  var tasks = [];
  var ocrCfg = ContentParse.getOcrConfig();
  var ocrReady = ContentParse.ocrReady(ocrCfg);
  function pushResult(m, nid, tag, sub) {
    var key = m.id + '|' + nid + '|' + tag;
    if (seenTag[key]) return;
    seenTag[key] = 1;
    var n = m.nodes[nid];
    var label = String(n && n.text != null ? n.text : '').replace(/\s+/g, ' ').trim() || (n && n.table ? '（表格节点）' : '（空节点）');
    var r = { mapId: m.id, mapTitle: m.title, nodeId: nid, text: label, tags: [tag], sub: sub, field: tag };
    added.push(r);
    if (ui.search.results) ui.search.results.push(r);
  }
  maps.forEach(function (m) {
    var idx = Core.nodeIndex(m);
    idx.order.forEach(function (nid) {
      var n = m.nodes[nid];
      if (!n) return;
      var atts = [];
      (n.attachments || []).forEach(function (a) { atts.push(a); });
      if (n.image && n.image.dataUrl) atts.push({ id: 'nodeimg_' + nid, name: n.image.name || '节点图片.png', type: n.image.type || 'image/png', dataUrl: n.image.dataUrl, kind: 'image' });
      if (n.table) {
        for (var r = 0; r < n.table.rows; r++) for (var c = 0; c < n.table.cols; c++) {
          var cell = n.table.cells[r] && n.table.cells[r][c];
          if (cell && typeof cell === 'object' && cell.attachments) cell.attachments.forEach(function (a) { atts.push(a); });
        }
      }
      atts.forEach(function (att) {
        if (!att || !att.dataUrl) return;
        if (ContentParse.supportsText(att)) {
          tasks.push(ContentParse.extractText(att).then(function (txt) {
            if (!txt) return;
            var ti = txt.toLowerCase().indexOf(lower);
            if (ti < 0) return;
            pushResult(m, nid, 'attachtext', '附件内容（' + (att.name || '附件') + '）：' + searchSnippet(txt, lower, 48));
          }).catch(function () { /* ignore */ }));
        } else if (ocrReady && ContentParse.supportsOcr(att)) {
          tasks.push(ContentParse.extractImageText(att, ocrCfg).then(function (txt) {
            if (!txt) return;
            if (typeof txt === 'object' && txt.error) {
              if (ui.search.seq === seq) ui.search.ocrError = txt.error;
              return;
            }
            var s = String(txt);
            if (s.toLowerCase().indexOf(lower) < 0) return;
            pushResult(m, nid, 'ocr', '图片文字（' + (att.name || '图片') + '）：' + searchSnippet(s, lower, 48));
          }).catch(function () { /* ignore */ }));
        }
      });
    });
  });
  if (!tasks.length) return Promise.resolve();
  setTimeout(function () { if (ui.search.seq === seq && ui.search.results && !ui.search.results.length) App.renderSearchPanel(); }, 0);
  return Promise.all(tasks).then(function () {
    if (App.ui.search !== ui.search || ui.search.seq !== seq) return;
    if (added.length) {
      ui.search.matches = (ui.search.results || []).filter(function (r) { return r.mapId === cur.id; }).map(function (r) { return r.nodeId; });
      /* 只有搜索面板本来就打开时才保持打开；已点选结果关闭后不重新弹出 */
      ui.search.open = wasOpen;
      App.refresh();
    } else if (ui.search.ocrError) App.renderSearchPanel();
  });
};

/* ============================== 平移 / 视口事件 ============================== */
App.startPan = function (ev) {
  if (ev.button === 2) return;
  var ui = App.ui;
  var vp = document.getElementById('viewport');
  var startX = ev.clientX, startY = ev.clientY, px = ui.pan.x, py = ui.pan.y, moved = false;
  var hadSel = (ui.selection && ui.selection.length) || ui.summaryId || ui.relId || ui.tableSel;
  vp.classList.add('panning');
  ev.preventDefault();
  function onMove(e) {
    var dx = e.clientX - startX, dy = e.clientY - startY;
    if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    moved = true;
    ui.pan.x = px + dx; ui.pan.y = py + dy;
    Renderer.applyView();
  }
  function onUp() {
    document.removeEventListener('mousemove', onMove, true);
    document.removeEventListener('mouseup', onUp, true);
    vp.classList.remove('panning');
    if (!moved && hadSel) App.setSelection([]);
  }
  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('mouseup', onUp, true);
};

App.onViewportMouseDown = function (ev) {
  if (ev.button === 2) return;
  var t = ev.target;
  if (t && t.isContentEditable) return; // 正在编辑的文字：交给浏览器处理光标
  if (UI.hideMenu) UI.hideMenu();
  var vp = document.getElementById('viewport');
  /* 节点内链 / 联系线点选模式：优先于一切节点内部交互（表格单元格、角标、拖拽手柄等），
     保证表格节点也能作为链接 / 联系的目标 */
  if (App.ui.pendingNodeLinkFrom || App.ui.pendingRelFrom || App.ui.pendingMoveNodes) {
    var pendNode = t.closest && t.closest('.mm-node');
    if (pendNode && pendNode.dataset.id) {
      ev.preventDefault(); ev.stopPropagation();
      var pendId = pendNode.dataset.id;
      if (App.ui.pendingMoveNodes) App.completeMoveNodes(pendId);
      else if (App.ui.pendingNodeLinkFrom) App.completeNodeLink(pendId);
      else App.completeRelationship(pendId);
      return;
    }
  }
  /* 节点宽高拖拽手柄（表格节点同步调整表格） */
  var nrz = t.closest && t.closest('.mm-node-rz');
  if (nrz) { ev.preventDefault(); ev.stopPropagation(); App.startNodeResize(ev, nrz); return; }
  /* 表格列宽 / 行高拖拽手柄 */
  var rzH = t.closest && t.closest('.mm-table-rz-col, .mm-table-rz-row');
  if (rzH) { ev.preventDefault(); ev.stopPropagation(); App.startTableResize(ev, rzH); return; }
  /* 折叠按钮 */
  var tgl = t.closest && t.closest('.mm-toggle');
  if (tgl) {
    ev.preventDefault(); ev.stopPropagation();
    var tid = tgl.dataset.toggle;
    if (tid) { Store.toggleCollapse(Store.currentMapId(), tid); App.refresh(); }
    return;
  }
  /* 下钻标签 */
  var chip = t.closest && t.closest('.mm-drill-chip');
  if (chip) { ev.preventDefault(); ev.stopPropagation(); App.drillDown(chip.dataset.drill, true); return; }
  /* 表格节点拖拽手柄 */
  var dgh = t.closest && t.closest('.mm-drag-handle');
  if (dgh) { ev.preventDefault(); ev.stopPropagation(); App.beginNodeDrag(ev, dgh.dataset.dragHandle, false); return; }
  /* 表格标题（节点文字）也可按住拖动表格节点 */
  var cap = t.closest && t.closest('.mm-node-caption');
  if (cap) {
    var capNode = cap.closest('.mm-node');
    if (capNode) { ev.preventDefault(); ev.stopPropagation(); App.beginNodeDrag(ev, capNode.dataset.id, false); return; }
  }
  /* 单元格图片 / 附件角标 */
  var cex = t.closest && t.closest('.mm-cell-extra');
  if (cex) { ev.preventDefault(); ev.stopPropagation(); App.openCellAttachment(cex); return; }
  /* 概要 / 联系 / 边界标签 */
  var lab = t.closest && t.closest('.mm-summary-label, .mm-rel-label, .mm-bound-label');
  if (lab) { App.onLabelMouseDown(ev, lab); return; }
  /* 表格单元格 */
  var td = t.closest && t.closest('.mm-td');
  if (td) { App.onTableCellMouseDown(ev, td); return; }
  /* 角标按钮 */
  var bdg = t.closest && t.closest('.mm-badge');
  if (bdg) { ev.preventDefault(); ev.stopPropagation(); App.onBadgeClick(bdg); return; }
  /* 节点 */
  var nel = t.closest && t.closest('.mm-node');
  if (nel) { App.onNodeMouseDown(ev, nel); return; }
  /* 背景：Shift+拖动框选多个节点；普通拖动平移/清空选择 */
  if (ev.shiftKey && ev.button === 0) { App.startMarquee(ev); return; }
  App.startPan(ev);
};

/* ============================== 右键菜单 ============================== */
App.showNodeMenu = function (x, y, id) {
  var map = Store.currentMap();
  var node = map && map.nodes[id];
  if (!node) return;
  var ui = App.ui;
  var isRoot = id === map.rootId;
  var kids = node.children || [];
  var items = [
    { label: '编辑文字', icon: 'edit', hint: 'F2', action: function () { App.startEditNode(id); } },
    { label: '添加子节点', icon: 'child', hint: 'Tab', action: function () { App.ui.selection = [id]; App.addChildFlow(); } },
    { label: '添加同级节点', icon: 'sibling', hint: 'Enter', action: function () { App.ui.selection = [id]; App.addSiblingFlow(); } },
    { divider: true },
    { label: '添加批注', icon: 'message', action: function () { App.ui.selection = [id]; App.openNodeSection('comments'); } },
    { label: '添加附件', icon: 'clip', action: function () { App.ui.selection = [id]; App.pickAttachments(); } },
    { label: '编辑备注', icon: 'doc', action: function () { App.ui.selection = [id]; App.openNodeSection('note'); } },
    { divider: true }
  ];
  if (node.linkMapId) {
    var lm = Store.mapById(node.linkMapId);
    items.push({ label: '下钻进入《' + (lm ? Core.truncate(lm.title, 12) : '子导图') + '》', icon: 'drillDown', hint: 'Alt+↓', action: function () { App.drillDown(id); } });
  } else {
    items.push({ label: '新建子导图并关联（下钻）', icon: 'drillDown', action: function () { App.ui.selection = [id]; App.createChildMapFlow(id); } });
  }
  if (map.parentMapId) items.push({ label: '上钻返回上级导图', icon: 'drillUp', hint: 'Alt+↑', action: function () { App.drillUp(); } });
  items.push({ divider: true });
  if (node.table) {
    items.push({ label: '选中全部单元格', icon: 'table', action: function () { App.ui.selection = [id]; App.ui.tableSel = { nodeId: id, r1: 0, c1: 0, r2: node.table.rows - 1, c2: node.table.cols - 1 }; App.refresh(); } });
    items.push({ label: '取消表格', icon: 'table', danger: false, action: function () {
      UI.confirm({ title: '取消表格', message: '确定把该表格节点恢复为普通节点吗？表格内容将被移除（可撤销）。', okText: '取消表格', danger: true }).then(function (yes) {
        if (yes) { Store.removeTable(map.id, id); App.ui.tableSel = null; App.refresh(); }
      });
    } });
  } else {
    items.push({ label: isRoot ? '插入子表格' : '转换为表格', icon: 'table', action: function () { App.ui.selection = [id]; App.insertTableFlow(); } });
  }
  if (!isRoot) {
    items.push({ label: '添加概要（归纳该节点）', icon: 'summary', action: function () { App.ui.selection = [id]; App.addSummaryFlow(); } });
    items.push({ label: '添加边界', icon: 'boundary', action: function () { App.addBoundaryFor(id); } });
    items.push({ label: '添加联系线（从此节点出发）', icon: 'relation', action: function () { App.ui.selection = [id]; App.startRelationshipFlow(); } });
    items.push({ label: '超链接 / 链接到节点…', icon: 'link', hint: '网址 · 任意导图节点 · 粘贴节点链接', action: function () { App.ui.selection = [id]; App.openHyperlinkDialog(id); } });
    items.push({ label: '复制节点链接（用于粘贴到其他节点超链接）', icon: 'copy', action: function () { App.copyNodeLink(id, map.id); } });
    if (node.linkNodeId && Store.resolveNodeLink(map, node)) {
      var liMenu = Store.resolveNodeLink(map, node);
      items.push({ label: liMenu.mapId !== map.id ? ('跳转到内链节点（《' + liMenu.mapTitle + '》）') : '跳转到内链节点', icon: 'link', action: function () { App.jumpToNode(liMenu.nodeId, liMenu.mapId); } });
      items.push({ label: '解除节点内链', icon: 'x', action: function () { Store.setNodeLinkNode(map.id, id, null); App.refresh(); } });
    }
  }
  if (kids.length) {
    items.push({ divider: true });
    items.push({ label: node.collapsed ? ('展开子节点（' + kids.length + ' 个直接下级）') : '折叠子节点', icon: node.collapsed ? 'expand' : 'collapse', hint: 'F4', action: function () { Store.toggleCollapse(map.id, id, !node.collapsed); App.refresh(); } });
  }
  items.push({ divider: true });
  items.push({ label: '复制', icon: 'copy', hint: 'Ctrl+C', action: function () { App.ui.selection = [id]; App.copySelection(false); } });
  items.push({ label: '粘贴为子节点', icon: 'clip', hint: 'Ctrl+V', action: function () { App.ui.selection = [id]; App.pasteClipboard(); } });
  if (!isRoot) {
    items.push({ label: '创建副本', icon: 'copy', hint: 'Ctrl+D', action: function () { App.ui.selection = [id]; App.duplicateSelection(); } });
    items.push({ divider: true });
    items.push({ label: '删除节点', icon: 'trash', hint: 'Delete', danger: true, action: function () { App.ui.selection = [id]; App.deleteSelection(); } });
  }
  UI.showMenu(x, y, items);
};

App.showCanvasMenu = function (x, y) {
  var map = Store.currentMap();
  if (!map) return;
  var items = [
    { label: '新建导图', icon: 'plus', action: function () { App.newMapFlow(); } },
    { label: '粘贴到中心主题', icon: 'clip', hint: 'Ctrl+V', disabled: !(App.ui.clipboard && App.ui.clipboard.roots.length), action: function () { App.ui.selection = [map.rootId]; App.pasteClipboard(); } },
    { divider: true },
    { label: '全部展开', icon: 'expand', action: function () { Store.setAllCollapsed(map.id, false); App.refresh(); } },
    { label: '全部折叠', icon: 'collapse', action: function () { Store.setAllCollapsed(map.id, true); App.refresh(); } },
    { label: '适应画布', icon: 'fit', hint: 'Ctrl+0', action: function () { Renderer.fitView(); App.positionQuickBars(); } }
  ];
  if (map.parentMapId) {
    items.push({ divider: true });
    items.push({ label: '上钻返回上级导图', icon: 'drillUp', hint: 'Alt+↑', action: function () { App.drillUp(); } });
  }
  items.push({ divider: true });
  items.push({ label: '导出 Word 文档（.docx）…', icon: 'doc', action: function () { WordExport.exportWordDialog(); } });
  items.push({ label: '导出 PDF 文档（.pdf）…', icon: 'pdf', action: function () { Exporter.exportPDF(); } });
  items.push({ label: '导出网页（HTML）…', icon: 'download', action: function () { Exporter.exportHTMLDialog(); } });
  UI.showMenu(x, y, items);
};

App.onContextMenu = function (ev) {
  ev.preventDefault();
  UI.hideMenu();
  if (App.ui.editing) {
    var ed = App.ui.editing;
    if (!(ed.host && ed.host.contains(ev.target))) App.commitActiveEdit();
  }
  var t = ev.target;
  var sumLab = t.closest && t.closest('.mm-summary-label');
  if (sumLab) {
    var sid = sumLab.dataset.id;
    UI.showMenu(ev.clientX, ev.clientY, [
      { label: '编辑概要文字', icon: 'edit', action: function () { App.startEditLabel('summary', sid); } },
      { label: '删除概要', icon: 'trash', danger: true, action: function () { Store.deleteSummary(Store.currentMapId(), sid); App.ui.summaryId = null; App.refresh(); } }
    ]);
    return;
  }
  var relLab = t.closest && t.closest('.mm-rel-label');
  if (relLab) {
    var rid = relLab.dataset.id;
    UI.showMenu(ev.clientX, ev.clientY, [
      { label: '编辑联系线文字', icon: 'edit', action: function () { App.startEditLabel('rel', rid); } },
      { label: '删除联系线', icon: 'trash', danger: true, action: function () { Store.deleteRelationship(Store.currentMapId(), rid); App.ui.relId = null; App.refresh(); } }
    ]);
    return;
  }
  var td = t.closest && t.closest('.mm-td');
  if (td) {
    var nodeId = td.dataset.node;
    var r = Number(td.dataset.r), c = Number(td.dataset.c);
    if (!(App.ui.tableSel && App.ui.tableSel.nodeId === nodeId && td.classList.contains('mm-sel'))) {
      App.setSelection([nodeId]);
      App.ui.tableSel = { nodeId: nodeId, r1: r, c1: c, r2: r, c2: c };
      App.refresh();
    }
    var canM = TableBar.ctx() ? TableOps.canMerge(TableBar.ctx().t, App.ui.tableSel) : false;
    var cellMenu = [
      { label: '编辑单元格', icon: 'edit', action: function () { App.startEditCell(nodeId, r, c); } },
      { divider: true },
      { label: '在上方插入行', icon: 'rowAdd', action: function () { TableBar.act('rowAbove'); } },
      { label: '在下方插入行', icon: 'rowAdd', action: function () { TableBar.act('rowBelow'); } },
      { label: '在左侧插入列', icon: 'colAdd', action: function () { TableBar.act('colLeft'); } },
      { label: '在右侧插入列', icon: 'colAdd', action: function () { TableBar.act('colRight'); } },
      { label: '删除选中行', icon: 'rowDel', action: function () { TableBar.act('delRow'); } },
      { label: '删除选中列', icon: 'colDel', action: function () { TableBar.act('delCol'); } },
      { divider: true },
      { label: '合并单元格', icon: 'merge', disabled: !canM, action: function () { TableBar.act('merge'); } },
      { label: '拆分单元格', icon: 'split', action: function () { TableBar.act('split'); } },
      { divider: true },
      { label: '水平居中', action: function () { TableBar.act('alignH', 'center'); } },
      { label: '垂直居中', action: function () { TableBar.act('alignV', 'middle'); } },
      { label: '加粗', action: function () { TableBar.act('bold'); } },
      { label: '斜体', action: function () { TableBar.act('italic'); } },
      { label: '下划线', action: function () { TableBar.act('underline'); } },
      { divider: true },
      { label: '向单元格添加图片…', icon: 'image', action: function () { App.pickCellFiles('image'); } },
      { label: '向单元格添加附件…', icon: 'clip', action: function () { App.pickCellFiles('file'); } }
    ];
    (function () {
      var mapC = Store.currentMap();
      var nodeC = mapC && mapC.nodes[nodeId];
      var anchorC = nodeC && nodeC.table && TableOps.anchorAt(nodeC.table, Number(td.dataset.r), Number(td.dataset.c));
      var attsC = (anchorC && anchorC.cell.attachments) || [];
      if (!attsC.length) return;
      cellMenu.push({ divider: true }, { head: '单元格图片 / 附件（点击移除）' });
      attsC.forEach(function (att) {
        cellMenu.push({
          label: '移除：' + (att.name || '未命名'), icon: 'trash', danger: true,
          action: function () {
            Store.tableMutate(mapC.id, nodeId, '移除单元格' + (att.kind === 'image' ? '图片' : '附件'), function (tt) {
              return TableOps.removeAttachment(tt, anchorC.r, anchorC.c, att.id);
            });
            App.refresh();
          }
        });
      });
    })();
    UI.showMenu(ev.clientX, ev.clientY, cellMenu);
    return;
  }
  var nel = t.closest && t.closest('.mm-node');
  if (nel) {
    var nid = nel.dataset.id;
    var map = Store.currentMap();
    if (App.ui.selection.length > 1 && App.ui.selection.indexOf(nid) >= 0) {
      App.showBatchNodeMenu(ev.clientX, ev.clientY);
      return;
    }
    if (!(App.ui.selection.length === 1 && App.ui.selection[0] === nid)) {
      App.setSelection([nid]);
    }
    App.showNodeMenu(ev.clientX, ev.clientY, nid);
    return;
  }
  App.showCanvasMenu(ev.clientX, ev.clientY);
};

/* ============================== 快速操作条 ============================== */
App.positionQuickBars = function () {
  var bar = document.getElementById('node-bar');
  if (!bar) return;
  if (App.ui.viewMode !== 'map') { bar.hidden = true; return; }
  var map = Store.currentMap();
  var ui = App.ui;
  if (!map || ui.editing || ui.pendingRelFrom || ui.pendingNodeLinkFrom || App._draggingNode || ui.tableSel || ui.selection.length !== 1 || ui.summaryId || ui.relId) { bar.hidden = true; return; }
  var id = ui.selection[0];
  var node = map.nodes[id];
  if (!node || node.table) { bar.hidden = true; return; }
  var rect = Renderer.nodeScreenRect(id);
  if (!rect) { bar.hidden = true; return; }
  var mainEl = document.getElementById('main');
  var mr = mainEl.getBoundingClientRect();
  bar.hidden = false;
  var bw = bar.offsetWidth, bh = bar.offsetHeight;
  var left = Core.clamp(rect.cx - mr.left, bw / 2 + 8, mr.width - bw / 2 - 8);
  var top = rect.top - mr.top - 10 - bh;
  if (top < 6) top = rect.bottom - mr.top + 10;
  if (top + bh > mr.height - 40) { bar.hidden = true; return; }
  bar.style.left = Math.round(left) + 'px';
  bar.style.top = Math.round(top) + 'px';
  bar.style.transform = 'translateX(-50%)';
};

/* ============================== 键盘 ============================== */
App.navSelect = function (id) {
  App.ui.selection = [id]; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; App.ui.inspectorTab = 'node';
  App.refresh();
  if (App.isListView()) {
    var it = null;
    if (App.ui.viewMode === 'outline' && typeof OutlineView !== 'undefined') it = OutlineView.itemEl(id);
    else if (App.ui.viewMode === 'horiz' && typeof HorizView !== 'undefined') it = HorizView.itemEl(id);
    else if (App.ui.viewMode === 'nested' && typeof NestedView !== 'undefined') it = NestedView.itemEl(id);
    if (it && it.scrollIntoView) it.scrollIntoView({ block: 'nearest' });
    return;
  }
  var rect = Renderer.nodeScreenRect(id);
  var vr = document.getElementById('viewport').getBoundingClientRect();
  if (!rect || rect.left < vr.left + 10 || rect.top < vr.top + 10 || rect.left + rect.width > vr.right - 10 || rect.top + rect.height > vr.bottom - 10) {
    Renderer.centerOnNode(id);
    App.positionQuickBars();
  }
};

App.onKeyDown = function (ev) {
  var modal = document.getElementById('modal-root');
  if (modal && !modal.hidden) return;
  if (ev.key === 'Escape') {
    var menu = document.getElementById('ctx-menu');
    if (menu && !menu.hidden) { UI.hideMenu(); return; }
    if (App.ui.editing) return;
    if (App.ui.pendingRelFrom || App.ui.pendingMoveNodes) { ev.preventDefault(); App.cancelPendingRel(); return; }
    var si0 = document.getElementById('search-input');
    if (App.ui.search.query) { App.clearSearch(false); return; }
    if (App.ui.summaryId || App.ui.relId) { App.ui.summaryId = null; App.ui.relId = null; App.refresh(); return; }
    if (App.ui.tableSel) { App.ui.tableSel = null; App.refresh(); return; }
    if (App.ui.selection.length) { App.setSelection([]); return; }
    return;
  }
  if (UI.isTyping(ev)) return;
  if (App.ui.editing) return;
  var map = Store.currentMap();
  if (!map) return;
  var mod = ev.ctrlKey || ev.metaKey;
  var key = ev.key;
  var pid = App.primaryId();

  /* 表格单元格选中时的键盘行为（未进入编辑）：方向键 / Tab 切换单元格、Enter/F2 编辑、直接打字进入编辑并输入、Delete 清空 */
  var tsK = App.ui.tableSel;
  var tnK = tsK && map.nodes[tsK.nodeId];
  if (tsK && tnK && tnK.table && App.ui.selection.length === 1 && App.ui.selection[0] === tsK.nodeId) {
    var kbA = TableOps.anchorAt(tnK.table, tsK.r2, tsK.c2) || TableOps.anchorAt(tnK.table, tsK.r1, tsK.c1);
    if (kbA && !mod && !ev.altKey) {
      if (key === 'ArrowUp') { ev.preventDefault(); App.moveTableCellSelection(-1, 0, ev.shiftKey); return; }
      if (key === 'ArrowDown') { ev.preventDefault(); App.moveTableCellSelection(1, 0, ev.shiftKey); return; }
      if (key === 'ArrowLeft') { ev.preventDefault(); App.moveTableCellSelection(0, -1, ev.shiftKey); return; }
      if (key === 'ArrowRight') { ev.preventDefault(); App.moveTableCellSelection(0, 1, ev.shiftKey); return; }
      if (key === 'Tab') { ev.preventDefault(); App.moveTableCellSelection(0, ev.shiftKey ? -1 : 1, false, true); return; }
      if (key === 'Enter' || key === 'F2') { ev.preventDefault(); App.startEditCell(tsK.nodeId, kbA.r, kbA.c); return; }
      if (key === 'Delete' || key === 'Backspace') { ev.preventDefault(); App.clearTableSelection(); return; }
      if (key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.isComposing) {
        ev.preventDefault();
        App.startEditCell(tsK.nodeId, kbA.r, kbA.c, { initialText: key });
        return;
      }
    }
  }
  if (mod && !ev.altKey) {
    if (!ev.shiftKey && (key === 'z' || key === 'Z')) { ev.preventDefault(); App.undo(); return; }
    if ((key === 'y' || key === 'Y') || (ev.shiftKey && (key === 'z' || key === 'Z'))) { ev.preventDefault(); App.redo(); return; }
    if (ev.shiftKey && (key === 'ArrowUp' || key === 'ArrowDown')) {
      ev.preventDefault();
      if (pid && Store.reorderSibling(map.id, pid, key === 'ArrowUp' ? -1 : 1)) { App.refresh(); Renderer.centerOnNode(pid); App.positionQuickBars(); }
      return;
    }
    if (!ev.shiftKey && (key === 'c' || key === 'C')) { ev.preventDefault(); App.copySelection(false); return; }
    if (!ev.shiftKey && (key === 'x' || key === 'X')) { ev.preventDefault(); App.copySelection(true); return; }
    if (!ev.shiftKey && (key === 'v' || key === 'V')) { App.requestPaste(); return; }
    if (!ev.shiftKey && (key === 'd' || key === 'D')) { ev.preventDefault(); App.duplicateSelection(); return; }
    if (!ev.shiftKey && (key === 'a' || key === 'A')) {
      ev.preventDefault();
      if (pid && map.nodes[pid] && map.nodes[pid].table && App.ui.selection.length === 1 && App.ui.selection[0] === pid && App.ui.tableSel) {
        var nn = map.nodes[pid];
        App.ui.tableSel = { nodeId: pid, r1: 0, c1: 0, r2: nn.table.rows - 1, c2: nn.table.cols - 1 };
        App.refresh();
      } else App.selectAllNodes();
      return;
    }
    if (key === 's' || key === 'S') { ev.preventDefault(); App.exportProjectFile(); return; }
    if (key === 'f' || key === 'F') { ev.preventDefault(); var si = document.getElementById('search-input'); if (si) { si.focus(); si.select(); } return; }
    if (key === 'h' || key === 'H') { ev.preventDefault(); App.openReplaceDialog(); return; }
    if (key === '=' || key === '+') { ev.preventDefault(); Renderer.zoomAt(null, null, 1.2); return; }
    if (key === '-') { ev.preventDefault(); Renderer.zoomAt(null, null, 1 / 1.2); return; }
    if (key === '0') { ev.preventDefault(); Renderer.fitView(); return; }
    return;
  }
  if (ev.altKey && !mod) {
    if (key === 'ArrowDown') { ev.preventDefault(); App.drillDown(pid); return; }
    if (key === 'ArrowUp') { ev.preventDefault(); App.drillUp(); return; }
    return;
  }
  if (mod || ev.altKey) return;

  if (key === 'Tab') { ev.preventDefault(); App.addChildFlow(); return; }
  if (key === 'Enter') {
    ev.preventDefault();
    if (App.ui.tableSel && App.ui.tableSel.nodeId === pid && map.nodes[pid] && map.nodes[pid].table) {
      var tsE = App.ui.tableSel;
      var aE = TableOps.anchorAt(map.nodes[pid].table, tsE.r2, tsE.c2);
      if (aE) { App.startEditCell(pid, aE.r, aE.c); return; }
    }
    App.addSiblingFlow(); return;
  }
  if (key === 'F2') {
    ev.preventDefault();
    if (App.ui.tableSel && App.ui.tableSel.nodeId === pid && map.nodes[pid] && map.nodes[pid].table) {
      var tsF = App.ui.tableSel;
      var aF = TableOps.anchorAt(map.nodes[pid].table, tsF.r2, tsF.c2);
      if (aF) { App.startEditCell(pid, aF.r, aF.c); return; }
    }
    if (pid) App.startEditNode(pid);
    return;
  }
  if (key === 'Delete' || key === 'Backspace') { ev.preventDefault(); App.deleteSelection(); return; }
  if (key === 'F4' || key === ' ') {
    ev.preventDefault();
    if (App.ui.viewMode === 'outline' && typeof OutlineView !== 'undefined') { if (pid) OutlineView.toggleCollapse(pid); return; }
    if (App.ui.viewMode === 'horiz' && typeof HorizView !== 'undefined') { if (pid) HorizView.toggleCollapse(pid); return; }
    if (App.ui.viewMode === 'nested') return;
    if (pid) {
      var n = map.nodes[pid];
      if (n && n.children && n.children.length) {
        Store.toggleCollapse(map.id, pid);
        App.refresh();
        if (pid) Renderer.centerOnNode(pid) && App.positionQuickBars();
      }
    }
    return;
  }
  if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown') {
    ev.preventDefault();
    if (!pid) { if (map.rootId) App.navSelect(map.rootId); return; }
    var node = map.nodes[pid];
    if (!node) return;
    var parent = Store.parentOf(map, pid);
    var target = null;
    if (key === 'ArrowLeft' || key === 'ArrowUp') {
      if (key === 'ArrowLeft') { target = parent ? parent.id : null; }
      else if (parent) { var i = parent.children.indexOf(pid); if (i > 0) target = parent.children[i - 1]; }
    } else {
      if (key === 'ArrowRight') {
        if (node.children && node.children.length) {
          if (node.collapsed) { Store.toggleCollapse(map.id, pid, false); }
          target = node.children[0];
        }
      } else if (parent) { var j = parent.children.indexOf(pid); if (j >= 0 && j < parent.children.length - 1) target = parent.children[j + 1]; }
    }
    if (target && map.nodes[target]) App.navSelect(target);
    return;
  }
};

/* ============================== 状态 / 工具栏联动 ============================== */
App.showStorageInfo = function () {
  var mode = Store.isUsingIdb() ? 'IndexedDB（优先）' : 'localStorage（降级）';
  var html = '<div style="line-height:1.85;font-size:13px">' +
    '<p style="margin:0 0 8px"><b>实时保存：是。</b>每次修改（编辑文字、表格、样式、附件、批注、导图设置等）都会在约 0.3 秒内自动保存，底部状态栏显示「已保存 时:分:秒」；关闭/刷新页面时也会立即落盘一次。</p>' +
    '<p style="margin:0 0 8px"><b>保存位置：</b>当前浏览器本机（不联网、不上传云端）。</p>' +
    '<ul style="margin:4px 0 8px;padding-left:1.4em">' +
    '<li>主存储：IndexedDB 数据库 <code>situ-mindmap</code> → 对象仓库 <code>kv</code> → 键 <code>workspace</code>（当前模式：<b>' + mode + '</b>）。</li>' +
    '<li>镜像/降级备份：localStorage 键 <code>situ-mindmap-ws-v1</code>（数据较小时会同时写入；IndexedDB 不可用时全靠它）。</li>' +
    '</ul>' +
    '<p style="margin:0 0 8px"><b>注意：</b>数据只属于当前浏览器与当前电脑的用户配置。清理浏览器站点数据、换浏览器或换电脑后看不到；请在「导出 → 工程文件（.mmap）」（Ctrl+S）做备份，再在目标环境「文件 → 导入工程文件」恢复。</p>' +
    '<p style="margin:0;color:#6B7280">提示：文件菜单中的「导出网页 / Word / SVG / Markdown」也会把内容写入你选择的下载目录。</p></div>';
  UI.modal({ title: '数据实时保存与保存位置', width: 560, body: html, buttons: [{ text: '知道了', kind: 'primary', onClick: function (a) { a.close(); } }] });
};
App.setSaveStatus = function (st, info) {
  var el = document.getElementById('save-status');
  if (!el) return;
  info = info || {};
  el.classList.remove('saving', 'error');
  var txt = el.querySelector('.txt');
  if (st === 'saving') { el.classList.add('saving'); txt.textContent = '保存中…'; }
  else if (st === 'saved') {
    if (info.silent) txt.textContent = '已保存';
    else txt.textContent = '已保存 ' + Core.fmtClock(info.time || Date.now());
    el.title = info.mode === 'local' ? '已保存到浏览器 localStorage（IndexedDB 不可用）' : '已自动保存到浏览器本地 IndexedDB';
  } else if (st === 'error') {
    el.classList.add('error');
    txt.textContent = info.message ? ('保存失败：' + info.message) : '保存失败，请导出工程文件备份';
    el.title = txt.textContent;
  }
};

App.syncToolbar = function () {
  var map = Store.currentMap();
  if (!map) return;
  var ui = App.ui;
  var bu = document.getElementById('btn-undo'), br = document.getElementById('btn-redo');
  if (bu) { bu.disabled = !Store.canUndo(); bu.title = Store.canUndo() ? ('撤销：' + Store.undoLabel() + ' (Ctrl+Z)') : '撤销 (Ctrl+Z)'; }
  if (br) { br.disabled = !Store.canRedo(); br.title = Store.canRedo() ? ('重做：' + Store.redoLabel() + ' (Ctrl+Y)') : '重做 (Ctrl+Y)'; }
  var primary = App.primaryId();
  var node = primary ? map.nodes[primary] : null;
  var del = document.getElementById('btn-delete');
  if (del) del.disabled = !((ui.selection && ui.selection.length) || ui.summaryId || ui.relId);
  var dbtn = document.getElementById('btn-drill');
  if (dbtn) {
    dbtn.disabled = !(node && node.linkMapId);
    var lt = node && node.linkMapId ? Store.mapById(node.linkMapId) : null;
    dbtn.title = lt ? ('下钻进入《' + lt.title + '》(Alt+↓)') : '下钻到子导图 (Alt+↓)：先选中已关联子导图的节点';
  }
  var ubtn = document.getElementById('btn-drill-up');
  var parentMap = map.parentMapId ? Store.mapById(map.parentMapId) : null;
  if (ubtn) {
    ubtn.disabled = !parentMap;
    ubtn.title = parentMap ? ('上钻返回《' + parentMap.title + '》(Alt+↑)') : '上钻返回上级导图 (Alt+↑)';
  }
  /* 面包屑 */
  var bc = document.getElementById('breadcrumb');
  if (bc) {
    UI.clear(bc);
    if (parentMap) {
      var up = UI.el('button', { class: 'bc-up', type: 'button', title: '上钻返回《' + parentMap.title + '》(Alt+↑)' });
      up.innerHTML = UI.icon('arrowUp', 14) + '<span>上钻</span>';
      up.addEventListener('click', function () { App.drillUp(); });
      bc.appendChild(up);
    }
    var chain = [], cur = map, guard = 0;
    while (cur && guard++ < 60) { chain.unshift(cur); cur = cur.parentMapId ? Store.mapById(cur.parentMapId) : null; }
    chain.forEach(function (m, i) {
      if (i) bc.appendChild(UI.el('span', { class: 'bc-sep', html: UI.icon('chevRight', 12) }));
      var isCur = i === chain.length - 1;
      var it = UI.el('span', { class: 'bc-item' + (isCur ? ' current' : ''), text: m.title || '未命名导图', title: m.title || '' });
      if (!isCur) it.addEventListener('click', function () { App.openMap(m.id); });
      bc.appendChild(it);
    });
  }
  /* 搜索计数 */
  var sc = document.getElementById('search-count'), sb = document.getElementById('search-box');
  if (sc && sb) {
    var q = ui.search.query || '';
    sb.classList.toggle('has-value', !!q.trim());
    if (!q.trim()) sc.textContent = '';
    else if (!ui.search.results || !ui.search.results.length) sc.textContent = '无结果';
    else sc.textContent = '共 ' + ui.search.results.length + ' 条';
  }
};

App.updateStatusBar = function () {
  var map = Store.currentMap();
  if (!map) return;
  var ui = App.ui;
  var info = document.getElementById('stat-info');
  if (info) {
    var total = Object.keys(map.nodes).length;
    var visible = Renderer.L ? Renderer.L.visibleCount : 0;
    info.textContent = '节点 ' + total + (visible !== total ? '（当前显示 ' + visible + '）' : '') + ' · 缩放 ' + Math.round(ui.zoom * 100) + '%';
  }
  var th = document.getElementById('table-hint'), sep = document.getElementById('table-hint-sep');
  if (th && sep) {
    var showHint = !!(ui.tableSel && TableBar.isActive());
    th.hidden = !showHint; sep.hidden = !showHint;
    if (showHint) {
      var n = Store.nodeOf(Store.currentMapId(), ui.tableSel.nodeId);
      var t = n && n.table;
      if (t) {
        var rg = TableOps.normRange(t, ui.tableSel);
        th.textContent = '表格选区：' + (rg.r2 - rg.r1 + 1) + ' 行 × ' + (rg.c2 - rg.c1 + 1) + ' 列（拖动框选 · Shift+点击扩展 · 单击输入文字）';
      }
    }
  }
};

/* ============================== 工具栏 / 菜单绑定 ============================== */
function popupBelow(el, items, alignRight) {
  var r = el.getBoundingClientRect();
  var x = alignRight ? r.right - 230 : r.left;
  UI.showMenu(Math.max(8, x), r.bottom + 6, items);
}

App.bindToolbar = function () {
  var $ = function (id) { return document.getElementById(id); };
  $('btn-undo').addEventListener('click', function () { App.undo(); });
  $('btn-redo').addEventListener('click', function () { App.redo(); });
  $('btn-add-child').addEventListener('click', function () { App.addChildFlow(); });
  $('btn-add-sibling').addEventListener('click', function () { App.addSiblingFlow(); });
  $('btn-delete').addEventListener('click', function () { App.deleteSelection(); });
  $('btn-drill').addEventListener('click', function () { App.drillDown(App.primaryId()); });
  $('btn-drill-up').addEventListener('click', function () { App.drillUp(); });

  $('btn-sidebar').addEventListener('click', function () { document.body.classList.toggle('sidebar-collapsed'); });
  $('btn-inspector').addEventListener('click', function () { document.body.classList.toggle('inspector-collapsed'); });
  var bRep = $('btn-replace'); if (bRep) bRep.addEventListener('click', function (ev) { ev.stopPropagation(); App.openReplaceDialog(); });
  var bSet = $('btn-settings'); if (bSet) bSet.addEventListener('click', function (ev) { ev.stopPropagation(); App.openSettingsDialog(); });
  var bAi = $('btn-ai'); if (bAi) bAi.addEventListener('click', function (ev) { ev.stopPropagation(); if (typeof AiPanel !== 'undefined') AiPanel.toggle(); });

  /* 插入菜单 */
  $('btn-insert').addEventListener('click', function (ev) {
    ev.stopPropagation();
    popupBelow(ev.currentTarget, [
      { head: '插入' },
      { label: '表格', icon: 'table', hint: '把选中节点变成表格', action: function () { App.insertTableFlow(); } },
      { label: '概要', icon: 'summary', hint: '归纳连续的若干同级节点', action: function () { App.addSummaryFlow(); } },
      { label: '联系线', icon: 'relation', hint: '两个节点间的虚线箭头', action: function () { App.startRelationshipFlow(); } },
      { label: '边界', icon: 'boundary', hint: '圈住选中节点及其下级', action: function () {
          var id = App.primaryId(); if (!id) { UI.toast('请先选中一个节点', 'warn'); return; }
          App.addBoundaryFor(id);
        } },
      { divider: true },
      { label: '图片', icon: 'image', hint: '以图标显示、点击预览', action: function () { App.pickImage(); } },
      { label: '超链接 / 链接到节点…', icon: 'link', hint: '外部网址 / 搜索任意导图节点 / 粘贴节点链接', action: function () { App.openHyperlinkDialog(); } },
      { label: '复制本节点链接', icon: 'copy', hint: '粘贴到其他节点超链接即可跳转', action: function () { var pid0 = App.primaryId(); if (pid0) App.copyNodeLink(pid0); else UI.toast('请先选中一个节点', 'warn'); } },
      { divider: true },
      { label: '批注', icon: 'message', action: function () { App.openNodeSection('comments'); } },
      { label: '附件', icon: 'clip', hint: '文件随工程保存', action: function () { App.pickAttachments(); } },
      { label: '备注', icon: 'doc', action: function () { App.openNodeSection('note'); } }
    ]);
  });

  /* 布局菜单 */
  $('btn-layout').addEventListener('click', function (ev) {
    ev.stopPropagation();
    var map = Store.currentMap();
    if (!map) return;
    var items = [{ head: '布局' }];
    Core.LAYOUTS.forEach(function (l) {
      items.push({ label: l.name, checked: map.layout === l.id, action: function () {
        Store.setMapProps(map.id, { layout: l.id }, '切换布局：' + l.name); App.refresh();
      } });
    });
    items.push({ divider: true }, { head: '节点间隔' });
    Core.SPACINGS.forEach(function (sp) {
      items.push({ label: sp.name, checked: (map.spacing || 'standard') === sp.id, hint: sp.hint, action: function () {
        Store.setMapProps(map.id, { spacing: sp.id }, sp.id === 'compact' ? '切换为节点紧凑模式' : '切换为标准间隔'); App.refresh();
      } });
    });
    items.push({ divider: true }, { head: '连线' });
    [['curve', '曲线'], ['straight', '直线'], ['elbow', '折线']].forEach(function (it) {
      items.push({ label: it[1], checked: ((map.lineStyle && map.lineStyle.type) || 'curve') === it[0], action: function () {
        Store.setMapProps(map.id, { lineStyle: Object.assign({}, map.lineStyle, { type: it[0] }) }, '修改线条样式'); App.refresh();
      } });
    });
    items.push({ label: '彩虹分支', checked: map.rainbow !== false, action: function () {
      Store.setMapProps(map.id, { rainbow: !(map.rainbow !== false) }, '切换彩虹分支'); App.refresh();
    } });
    items.push({ divider: true }, { label: '更多导图设置…', icon: 'layout', action: function () { App.ui.inspectorTab = 'map'; App.ui.selection = []; App.ui.summaryId = null; App.ui.relId = null; App.ui.tableSel = null; document.body.classList.remove('inspector-collapsed'); App.refresh(); } });
    popupBelow(ev.currentTarget, items);
  });

  /* 主题菜单 */
  $('btn-theme').addEventListener('click', function (ev) {
    ev.stopPropagation();
    var map = Store.currentMap();
    if (!map) return;
    var items = [{ head: '主题' }];
    Core.THEME_ORDER.forEach(function (tid) {
      var t = Core.THEMES[tid];
      items.push({ label: t.name, swatch: t.canvas, checked: map.theme === tid, action: function () {
        Store.setMapProps(map.id, { theme: tid }, '切换主题：' + t.name); App.refresh();
      } });
    });
    popupBelow(ev.currentTarget, items);
  });

  /* 导出菜单：思维导图视图导出当前导图；横向视图 / 嵌套横向 / 大纲视图导出当前视图（SVG / PNG / PDF / 网页） */
  $('btn-export').addEventListener('click', function (ev) {
    ev.stopPropagation();
    var vm = App.ui.viewMode;
    if (vm === 'horiz' || vm === 'nested' || vm === 'outline') {
      var label = vm === 'outline' ? '大纲视图' : (vm === 'horiz' ? '横向视图' : '嵌套横向视图');
      popupBelow(ev.currentTarget, [
        { head: '导出当前视图（' + label + '）' },
        { label: '网页（HTML · 当前视图）', icon: 'download', hint: '独立网页，链接可点击', action: function () { Exporter.exportCurrentViewHTML(); } },
        { label: '图片（PNG · 当前视图）', icon: 'image', hint: '按实际内容大小，任何设备都能看', action: function () { Exporter.exportCurrentViewPNG(); } },
        { label: 'SVG（当前视图）', icon: 'image', hint: '内嵌位图，手机 / 图片查看器 / Office 均可显示', action: function () { Exporter.exportCurrentViewSVG(); } },
        { label: 'PDF（当前视图）', icon: 'pdf', hint: '单页按内容实际尺寸，超链接可点击', action: function () { Exporter.exportPDF(); } },
        { divider: true },
        { label: '工程文件（.mmap）', icon: 'layers', hint: '完整备份 Ctrl+S', action: function () { App.exportProjectFile(); } }
      ], true);
      return;
    }
    popupBelow(ev.currentTarget, [
      { head: '导出' },
      { label: 'Word 文档（.docx）…', icon: 'doc', hint: '大纲层级 · 自动编号缩进 · 表格 · 图片 · 附件 · 批注', action: function () { WordExport.exportWordDialog(); } },
      { label: '网页（HTML）…', icon: 'download', hint: '可折叠展开 · 支持下钻 · 手机适配', action: function () { Exporter.exportHTMLDialog(); } },
      { label: 'PDF 文档（.pdf）…', icon: 'pdf', hint: '按内容实际大小 · 可点击超链接 · 批注便签 · 内嵌附件', action: function () { Exporter.exportPDF(); } },
      { divider: true },
      { label: '图片（PNG）', icon: 'image', hint: '浏览器栅格化位图，任何设备都能看', action: function () { Exporter.exportPNG(); } },
      { label: '静态 SVG（当前状态 · 通用兼容）', icon: 'image', hint: '纯矢量：无脚本、无 HTML，图片查看器 / 手机 / Office 都能正常显示', action: function () { Exporter.exportStaticSVG(); } },
      { label: '交互式 SVG（浏览器打开可折叠/展开节点）', icon: 'image', hint: '内嵌折叠脚本 + HTML，仅 Chrome/Edge 等浏览器可完整显示', action: function () { Exporter.exportSVG(); } },
      { label: 'Markdown 大纲', icon: 'doc', action: function () { Exporter.exportMarkdown(); } },
      { divider: true },
      { label: '工程文件（.mmap）', icon: 'layers', hint: '完整备份 Ctrl+S', action: function () { App.exportProjectFile(); } }
    ], true);
  });

  /* 文件菜单 */
  $('btn-import').addEventListener('click', function (ev) {
    ev.stopPropagation();
    popupBelow(ev.currentTarget, [
      { head: '文件' },
      { label: '导入工程文件（.mmap）…', icon: 'upload', action: function () { var inp = document.getElementById('file-import'); inp.value = ''; inp.click(); } },
      { label: '新建空白工作区…', icon: 'plus', action: function () {
          UI.confirm({ title: '新建空白工作区', message: '将清空当前工作区并新建一个空白导图。\n\n当前内容会被替换（可用 Ctrl+Z 撤销，建议先导出 .mmap 备份）。', okText: '新建', danger: true }).then(function (yes) {
            if (!yes) return;
            Store.newBlankWorkspace();
            App.resetViewState();
            Renderer.render(); Renderer.fitView();
            App.refreshChrome();
            UI.toast('已新建空白工作区', 'success');
          });
        } },
      { label: '重置为示例工作区…', icon: 'layers', action: function () {
          UI.confirm({ title: '重置为示例工作区', message: '将用内置的注会《会计》学习笔记示例替换当前工作区。\n\n当前内容会被替换（可用 Ctrl+Z 撤销，建议先导出 .mmap 备份）。', okText: '重置为示例', danger: true }).then(function (yes) {
            if (!yes) return;
            Store.resetSample();
            App.resetViewState();
            Renderer.render(); Renderer.fitView();
            App.refreshChrome();
            UI.toast('已重置为示例工作区', 'success');
          });
        } },
      { divider: true },
      { label: '查找与替换…', icon: 'replace', hint: 'Ctrl+H', action: function () { App.openReplaceDialog(); } },
      { label: '设置（AI 对话 / OCR 图片文字识别）…', icon: 'settings', action: function () { App.openSettingsDialog(); } },
      { label: 'AI 助手对话…', icon: 'ai', action: function () { AiPanel.open(); } },
      { divider: true },
      { label: '数据保存在哪里？…', icon: 'help', action: function () { App.showStorageInfo(); } },
      { label: '打开使用指南', icon: 'help', action: function () {
          var ws = Store.workspace;
          var g = ws.maps.filter(function (m) { return m.id === 'm_guide' || m.title === '使用指南'; })[0];
          if (g) App.openMap(g.id); else UI.toast('当前工作区没有「使用指南」导图', 'warn');
        } }
    ], true);
  });

  /* 缩放 */
  $('zoom-in').addEventListener('click', function () { Renderer.zoomAt(null, null, 1.2); });
  $('zoom-out').addEventListener('click', function () { Renderer.zoomAt(null, null, 1 / 1.2); });
  $('btn-fit').addEventListener('click', function () { Renderer.fitView(); });
  $('zoom-label').addEventListener('click', function () {
    var ui = App.ui;
    var rect = document.getElementById('viewport').getBoundingClientRect();
    var cx = rect.width / 2, cy = rect.height / 2;
    var z0 = ui.zoom;
    ui.pan.x = cx - (cx - ui.pan.x) * (1 / z0);
    ui.pan.y = cy - (cy - ui.pan.y) * (1 / z0);
    ui.zoom = 1;
    Renderer.applyView();
  });

  /* 搜索：输入即出结果列表（跨当前导图及下级子导图）；↑↓ 选择，Enter 打开，Esc 关闭 */
  var si = $('search-input');
  var searchTimer = null;
  si.addEventListener('input', function () {
    clearTimeout(searchTimer);
    var v = si.value;
    searchTimer = setTimeout(function () { searchTimer = null; App.runSearch(v); }, 180);
  });
  si.addEventListener('focus', function () {
    var ui = App.ui;
    if (ui.search.query && ui.search.query.trim() && ui.search.results && ui.search.results.length) {
      ui.search.open = true;
      App.renderSearchPanel();
    }
  });
  si.addEventListener('keydown', function (ev) {
    ev.stopPropagation();
    var ui = App.ui;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; App.runSearch(si.value); }
      var n = ui.search.results.length;
      if (!n) return;
      ui.search.open = true;
      var step = ev.key === 'ArrowDown' ? 1 : -1;
      var cur = ui.search.active;
      ui.search.active = cur < 0 ? (step > 0 ? 0 : n - 1) : (cur + step + n) % n;
      App.renderSearchPanel();
      var row = document.querySelector('#search-panel .sp-row.active');
      if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; App.runSearch(si.value); }
      if (!ui.search.results.length) return;
      var idx = ui.search.active >= 0 ? ui.search.active : 0;
      App.openSearchResult(idx);
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      si.value = '';
      App.clearSearch(false);
      si.blur();
    }
  });
  /* 点击搜索框外部关闭结果列表 */
  document.addEventListener('mousedown', function (ev) {
    var ui = App.ui;
    if (!ui || !ui.search || !ui.search.open) return;
    if (ev.target && ev.target.closest && ev.target.closest('#search-box')) return;
    ui.search.open = false;
    App.renderSearchPanel();
  }, true);

  /* 文件输入 */
  $('file-import').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (!f) return;
    var fr = new FileReader();
    fr.onload = function () { importProjectFromText(String(fr.result || '')); };
    fr.onerror = function () { UI.toast('读取文件失败', 'error'); };
    fr.readAsText(f);
  });
  $('file-image').addEventListener('change', function () {
    var f = this.files && this.files[0];
    var nodeId = App.ui.imageTarget;
    if (!f || !nodeId) return;
    if (!/^image\//.test(f.type || '')) { UI.toast('请选择图片文件', 'warn'); return; }
    if (f.size > 5 * 1024 * 1024) { UI.toast('图片超过 5MB，嵌入后会使工程文件过大，请压缩后再试', 'warn', 3000); return; }
    readFileAsDataURL(f).then(function (dataUrl) {
      var map = Store.currentMap();
      if (!map || !map.nodes[nodeId]) return;
      Store.updateNode(map.id, nodeId, { image: { dataUrl: dataUrl, name: f.name, size: f.size, type: f.type || '' } }, '插入图片');
      App.refresh();
      UI.toast('已添加图片：以 🖼 图标显示，不改变节点大小；点击图标可预览', 'success', 2600);
    }).catch(function () { UI.toast('读取图片失败', 'error'); });
  });
  $('file-attach').addEventListener('change', function () {
    var files = Array.prototype.slice.call(this.files || []);
    var nodeId = App.ui.attachTarget;
    if (!files.length || !nodeId) return;
    var map = Store.currentMap();
    if (!map || !map.nodes[nodeId]) return;
    var mapId = map.id, okCount = 0, skipped = 0;
    var chain = Promise.resolve();
    files.forEach(function (f) {
      chain = chain.then(function () {
        if (f.size > 20 * 1024 * 1024) { skipped++; UI.toast('「' + f.name + '」超过 20MB，已跳过', 'warn', 2400); return; }
        return readFileAsDataURL(f).then(function (dataUrl) {
          var att = { id: Core.uid('a'), name: f.name, size: f.size, type: f.type || '', dataUrl: dataUrl, addedAt: Date.now() };
          if (Store.addAttachment(mapId, nodeId, att)) okCount++;
        }).catch(function () { skipped++; });
      });
    });
    chain.then(function () {
      if (okCount) { App.ui.selection = [nodeId]; App.ui.inspectorTab = 'node'; Inspector.focusSection('attachments'); App.refresh(); UI.toast('已添加 ' + okCount + ' 个附件' + (skipped ? '（' + skipped + ' 个跳过）' : ''), 'success', 2200); }
    });
  });
  $('file-cell-image').addEventListener('change', function () { App.handleCellFiles(this.files, 'image'); });
  $('file-cell-attach').addEventListener('change', function () { App.handleCellFiles(this.files, 'file'); });
};

App.bindViewport = function () {
  var vp = document.getElementById('viewport');
  vp.addEventListener('mousedown', App.onViewportMouseDown);
  vp.addEventListener('contextmenu', App.onContextMenu);
  vp.addEventListener('wheel', function (ev) {
    ev.preventDefault();
    if (ev.ctrlKey || ev.metaKey) {
      var factor = Math.exp(-ev.deltaY * 0.0018);
      factor = Core.clamp(factor, 0.7, 1.4);
      Renderer.zoomAt(ev.clientX, ev.clientY, factor);
    } else {
      var dx = ev.deltaX, dy = ev.deltaY;
      if (ev.shiftKey && !dx) { dx = dy; dy = 0; }
      App.ui.pan.x -= dx; App.ui.pan.y -= dy;
      Renderer.applyView();
    }
  }, { passive: false });
  /* 双击：标签编辑 */
  document.getElementById('overlay-layer').addEventListener('dblclick', function (ev) {
    var lab = ev.target.closest && ev.target.closest('[data-kind]');
    if (!lab) return;
    ev.preventDefault(); ev.stopPropagation();
    App.startEditLabel(lab.dataset.kind, lab.dataset.id);
  });
  /* 双击：节点编辑文字 / 表格单元格编辑文字（单击只选中） */
  vp.addEventListener('dblclick', function (ev) {
    if (App.ui.editing) return;
    var t = ev.target;
    if (!t || !t.closest) return;
    if (t.closest('.mm-toggle, .mm-badge, .mm-drill-chip, .mm-drag-handle, .mm-cell-extra, .mm-table-rz-col, .mm-table-rz-row, .mm-node-rz')) return;
    var td = t.closest('.mm-td');
    if (td) {
      if (t.closest('.mm-cell-text')) {
        ev.preventDefault(); ev.stopPropagation();
        App.startEditCell(td.dataset.node, Number(td.dataset.r), Number(td.dataset.c));
      }
      return;
    }
    var nel = t.closest('.mm-node');
    if (!nel) return;
    var id = nel.dataset.id;
    var node = Store.nodeOf(Store.currentMapId(), id);
    if (!node) return;
    if (node.table) {
      if (t.closest('.mm-node-caption')) { ev.preventDefault(); ev.stopPropagation(); App.startEditNode(id); }
    } else {
      ev.preventDefault(); ev.stopPropagation();
      App.startEditNode(id);
    }
  });
  /* 双击：空白处适应画布? 不处理；节点/单元格的双击在 mousedown 中处理（单击即编辑） */
};

App.buildNodeBar = function () {
  var bar = document.getElementById('node-bar');
  UI.clear(bar);
  function b(ic, title, action, cls) {
    var el = UI.el('button', { class: 'fbtn' + (cls ? ' ' + cls : ''), type: 'button', title: title, html: UI.icon(ic, 14) });
    el.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); action(); });
    return el;
  }
  bar.appendChild(b('edit', '编辑文字 (F2)', function () { var id = App.primaryId(); if (id) App.startEditNode(id); }));
  bar.appendChild(b('child', '添加子节点 (Tab)', function () { App.addChildFlow(); }));
  bar.appendChild(b('sibling', '添加同级节点 (Enter)', function () { App.addSiblingFlow(); }));
  bar.appendChild(UI.el('span', { class: 'fsep' }));
  bar.appendChild(b('message', '添加批注', function () { App.openNodeSection('comments'); }));
  bar.appendChild(b('clip', '添加附件', function () { App.pickAttachments(); }));
  bar.appendChild(UI.el('span', { class: 'fsep' }));
  bar.appendChild(b('trash', '删除节点 (Delete)', function () { App.deleteSelection(); }, 'danger'));
};

function hydrateIcons() {
  [['btn-sidebar', 'sidebar'], ['btn-undo', 'undo'], ['btn-redo', 'redo'], ['btn-add-child', 'child'], ['btn-add-sibling', 'sibling'], ['btn-delete', 'trash'],
   ['btn-insert', 'plus'], ['btn-layout', 'layout'], ['btn-theme', 'palette'], ['btn-drill', 'drillDown'], ['btn-drill-up', 'drillUp'],
   ['btn-export', 'download'], ['btn-import', 'upload'], ['btn-inspector', 'panel'],
   ['btn-replace', 'replace'], ['btn-settings', 'settings'], ['btn-ai', 'ai'], ['btn-nav', 'nav'],
   ['zoom-out', 'zoomOut'], ['zoom-in', 'zoomIn'], ['btn-fit', 'fit']].forEach(function (pair) { UI.setIcon(pair[0], pair[1]); });
  var sic = document.querySelector('.search-ic');
  if (sic) sic.innerHTML = UI.icon('search', 15);
}

/* ============================== 启动 ============================== */
App.boot = function () {
  var style = document.createElement('style');
  style.id = 'core-css';
  style.textContent = Core.CSS;
  document.head.appendChild(style);

  hydrateIcons();
  Store.onStatus = App.setSaveStatus;
  Sidebar.init();
  if (typeof OutlineView !== 'undefined') OutlineView.init();
  if (typeof HorizView !== 'undefined') HorizView.init();
  if (typeof NestedView !== 'undefined') NestedView.init();
  UI.$all('#view-switch button').forEach(function (b) {
    b.addEventListener('click', function () { App.setViewMode(b.dataset.mode); });
  });
  App.syncViewSwitch();
  Inspector.init();
  if (typeof FmtBar !== 'undefined') FmtBar.init();
  if (typeof NavOutline !== 'undefined') NavOutline.init();
  App.buildNodeBar();
  App.bindToolbar();
  App.bindViewport();

  document.addEventListener('keydown', App.onKeyDown);
  /* 外部表格粘贴：识别 Excel / Word / Markdown 等复制来的 <table> 或 TSV，粘贴为表格节点 */
  document.addEventListener('paste', function (ev) {
    if (App.ui.editing) return;
    var modal = document.getElementById('modal-root');
    if (modal && !modal.hidden) return;
    var cd = ev.clipboardData;
    if (!cd) return;
    var html = '', text = '';
    try { html = cd.getData('text/html') || ''; } catch (e) { /* ignore */ }
    try { text = cd.getData('text/plain') || ''; } catch (e) { /* ignore */ }
    var tbl = null;
    if (html && /<table[\s>]/i.test(html)) tbl = App.parseHtmlTable(html);
    if (!tbl && text) tbl = App.parseTextTable(text);
    if (tbl) {
      ev.preventDefault();
      App._pasteHandled = true;
      App.pasteTableObject(tbl);
      return;
    }
    if (App.ui.clipboard && App.ui.clipboard.roots && App.ui.clipboard.roots.length) {
      ev.preventDefault();
      App._pasteHandled = true;
      App.pasteClipboard();
    }
  });
  /* 中文输入法：选中单元格后直接开始拼音输入，自动进入单元格编辑 */
  document.addEventListener('compositionstart', function () {
    if (App.ui.editing || App.ui.viewMode !== 'map') return;
    var ts = App.ui.tableSel;
    if (!ts) return;
    var map = Store.currentMap(), node = map && map.nodes[ts.nodeId];
    if (!node || !node.table) return;
    var a = TableOps.anchorAt(node.table, ts.r2, ts.c2) || TableOps.anchorAt(node.table, ts.r1, ts.c1);
    if (a) App.startEditCell(ts.nodeId, a.r, a.c);
  });
  document.addEventListener('mousedown', function (ev) {
    var ed = App.ui.editing;
    if (!ed || !ed.host || typeof ed.commit !== 'function') return;
    var t = ev.target;
    if (t === ed.host || (ed.host.contains && ed.host.contains(t))) return;
    if (t && t.closest && t.closest('#modal-root, #ctx-menu, #fmt-bar, .ui-color-pop')) return;
    App.commitActiveEdit();
  }, true);
  window.addEventListener('resize', function () { App.positionQuickBars(); });
  window.addEventListener('beforeunload', function () { try { Store.flush(); } catch (e) { /* ignore */ } });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') { try { Store.flush(); } catch (e) { /* ignore */ } } });

  Store.init(function () {
    App.resetViewState();
    Renderer.render();
    Renderer.fitView();
    App.refreshChrome();
    App.positionQuickBars();
  });
};

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', App.boot);
else App.boot();
