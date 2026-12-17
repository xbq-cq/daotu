/*!
 * 思图 · 左侧栏 sidebar.js（导图列表 / 工作区名 / 导图树折叠与拖拽排序）
 * 子导图的显示顺序与其父导图中关联节点的同级顺序保持一致：
 * 在画布拖拽节点调整顺序，或在导图列表中拖拽 / 上移下移导图，两处顺序同步保存。
 */
var Sidebar = (function () {
  'use strict';

  /* 构造导图树：子导图顺序按父导图节点树（先序遍历）中 linkMapId 的先后排序 */
  function treeData(ws) {
    var byId = {}, childrenOf = {};
    ws.maps.forEach(function (m) { byId[m.id] = m; });
    ws.maps.forEach(function (pm) {
      var order = {};
      var idx = Core.nodeIndex(pm);
      idx.order.forEach(function (nid, i) {
        var n = pm.nodes[nid];
        if (n && n.linkMapId && byId[n.linkMapId] && byId[n.linkMapId].parentMapId === pm.id && order[n.linkMapId] == null) order[n.linkMapId] = i;
      });
      var ch = ws.maps.filter(function (m) { return m.parentMapId === pm.id && m.id !== pm.id; });
      ch.sort(function (a, b) {
        var ia = order[a.id] == null ? 1e9 : order[a.id], ib = order[b.id] == null ? 1e9 : order[b.id];
        if (ia !== ib) return ia - ib;
        return ws.maps.indexOf(a) - ws.maps.indexOf(b);
      });
      if (ch.length) childrenOf[pm.id] = ch;
    });
    var roots = ws.maps.filter(function (m) { return !m.parentMapId || !byId[m.parentMapId] || m.parentMapId === m.id; });
    return { byId: byId, childrenOf: childrenOf, roots: roots };
  }
  function orderedSiblings(ws, mapId) {
    var td = treeData(ws), m = td.byId[mapId];
    if (!m) return [];
    if (m.parentMapId && td.byId[m.parentMapId]) return td.childrenOf[m.parentMapId] || [];
    return td.roots;
  }

  function finishRename(id, value) {
    var ui = App.ui;
    if (ui.renamingMapId !== id) return;
    ui.renamingMapId = null;
    var v = String(value == null ? '' : value).trim();
    if (v) Store.renameMap(id, v);
    App.refresh();
  }

  function moveMapBy(id, delta) {
    if (Store.reorderMapBy(id, delta)) {
      App.refresh();
      UI.toast('已' + (delta < 0 ? '上移' : '下移') + '导图，顺序已保存', 'success', 1400);
    }
  }

  function showMapMenu(id, x, y) {
    var ws = Store.workspace, map = Store.mapById(id);
    if (!map) return;
    var kids = ws.maps.filter(function (m) { return m.parentMapId === id; }).length;
    var sibs = orderedSiblings(ws, id);
    var si = sibs.indexOf(map);
    UI.showMenu(x, y, [
      { label: '打开导图', icon: 'folder', action: function () { if (Store.currentMapId() !== id) App.openMap(id); } },
      { label: '重命名（同步根节点文字）', icon: 'edit', action: function () { App.ui.renamingMapId = id; Sidebar.render(); } },
      { divider: true },
      { label: '上移', icon: 'arrowUp', disabled: si <= 0, action: function () { moveMapBy(id, -1); } },
      { label: '下移', icon: 'arrowDown', disabled: si < 0 || si >= sibs.length - 1, action: function () { moveMapBy(id, 1); } },
      { divider: true },
      { label: '复制副本', icon: 'copy', action: function () {
          var nid = Store.duplicateMap(id);
          if (nid) { App.resetViewState(); App.refresh(); UI.toast('已复制导图《' + Store.mapById(nid).title + '》（不含下钻关联）', 'success'); }
        } },
      { divider: true },
      { label: '删除导图', icon: 'trash', danger: true, disabled: ws.maps.length <= 1, hint: ws.maps.length <= 1 ? '至少保留一张' : '', action: function () {
          var msg = '确定删除导图「' + map.title + '」吗？';
          if (kids) msg += '\n\n它包含的 ' + kids + ' 张子导图将变为独立导图保留。';
          if (map.parentMapId) msg += '\n\n上级导图中对应节点的「下钻」关联会被解除。';
          msg += '\n\n删除后可用 Ctrl+Z 撤销。';
          UI.confirm({ title: '删除导图', message: msg, okText: '删除', danger: true }).then(function (yes) {
            if (!yes) return;
            if (Store.deleteMap(id)) { App.resetViewState(); App.refresh(); UI.toast('已删除导图，可用 Ctrl+Z 撤销'); }
            else UI.toast('删除失败：至少保留一张导图', 'warn');
          });
        } }
    ]);
  }

  var suppressClickUntil = 0;

  function renderMapList() {
    var list = document.getElementById('map-list');
    if (!list) return;
    UI.clear(list);
    var ws = Store.workspace, curId = ws.activeMapId;
    var ui = App.ui;
    if (!ui.collapsedMapIds) ui.collapsedMapIds = {};
    var td = treeData(ws);
    var childrenOf = td.childrenOf;

    function addRow(m, depth) {
      var kids = childrenOf[m.id] || [];
      var hasKids = kids.length > 0;
      var collapsed = !!ui.collapsedMapIds[m.id];
      var padLeft = 4 + depth * 14;
      if (ui.renamingMapId === m.id) {
        var inp = UI.el('input', { class: 'mi-rename', type: 'text', value: m.title, 'data-autofocus': '1' });
        var rItem = UI.el('div', { class: 'map-item' + (depth ? ' child' : ''), style: { paddingLeft: padLeft + 'px' } }, [
          UI.el('span', { class: 'tree-caret-space' }),
          UI.el('span', { class: 'mi-ic', html: UI.icon(m.parentMapId ? 'doc' : 'map', 16) }),
          inp
        ]);
        inp.addEventListener('click', function (ev) { ev.stopPropagation(); });
        inp.addEventListener('keydown', function (ev) {
          ev.stopPropagation();
          if (ev.key === 'Enter') finishRename(m.id, inp.value);
          else if (ev.key === 'Escape') { App.ui.renamingMapId = null; Sidebar.render(); }
        });
        inp.addEventListener('blur', function () { finishRename(m.id, inp.value); });
        list.appendChild(rItem);
        setTimeout(function () { try { inp.focus(); inp.select(); } catch (e) { /* ignore */ } }, 0);
        return;
      }
      var caret;
      if (hasKids) {
        caret = UI.el('button', { class: 'tree-caret' + (collapsed ? ' collapsed' : ''), type: 'button', title: collapsed ? '展开子导图（' + kids.length + ' 张）' : '折叠子导图（' + kids.length + ' 张）', html: UI.icon('chevDown', 12) });
        caret.addEventListener('click', function (ev) {
          ev.stopPropagation();
          ui.collapsedMapIds[m.id] = !ui.collapsedMapIds[m.id];
          Sidebar.render();
        });
      } else caret = UI.el('span', { class: 'tree-caret-space' });
      var active = m.id === curId;
      var item = UI.el('div', {
        class: 'map-item' + (active ? ' active' : '') + (depth ? ' child' : '') + (kids.length ? ' has-kids' : ''),
        style: { paddingLeft: padLeft + 'px' },
        title: m.title + (m.parentMapId ? '（子导图，由上级节点下钻关联）' : '') + ' · 双击重命名 · 按住拖动可调整顺序',
        'data-map': m.id,
        'data-parent': m.parentMapId || '',
        draggable: 'false'
      }, [
        caret,
        UI.el('span', { class: 'mi-ic', html: UI.icon(m.parentMapId ? 'doc' : 'map', 16) }),
        UI.el('span', { class: 'mi-title', text: m.title || '未命名导图' }),
        kids.length ? UI.el('span', { class: 'mi-count', text: kids.length + ' 子图', title: '包含 ' + kids.length + ' 张子导图' }) : null,
        UI.el('button', { class: 'mi-more', type: 'button', title: '更多操作', html: UI.icon('more', 15) })
      ]);
      item.addEventListener('click', function (ev) {
        if (Date.now() < suppressClickUntil) return;
        var more = ev.target.closest ? ev.target.closest('.mi-more') : null;
        if (more) { ev.stopPropagation(); var r = more.getBoundingClientRect(); showMapMenu(m.id, r.left, r.bottom + 4); return; }
        if (m.id !== Store.currentMapId()) App.openMap(m.id);
      });
      item.addEventListener('dblclick', function (ev) {
        if (ev.target.closest && (ev.target.closest('.mi-more') || ev.target.closest('.tree-caret'))) return;
        App.ui.renamingMapId = m.id;
        Sidebar.render();
      });
      /* 鼠标拖动排序：仅允许在同级导图（同一父导图 / 同为顶层）之间调整顺序 */
      item.addEventListener('mousedown', function (ev) {
        if (ev.button !== 0) return;
        if (ev.target.closest && ev.target.closest('.mi-more, .tree-caret, input, button')) return;
        var sx = ev.clientX, sy = ev.clientY, started = false, dropTarget = null, dropAfter = false;
        function clean() {
          item.classList.remove('mi-dragging');
          Array.prototype.forEach.call(list.querySelectorAll('.mi-drop-before, .mi-drop-after'), function (x) { x.classList.remove('mi-drop-before', 'mi-drop-after'); });
        }
        function onMove(e) {
          if (!started) {
            if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) < 6) return;
            started = true;
            item.classList.add('mi-dragging');
            document.body.classList.add('mi-dragging-body');
          }
          dropTarget = null;
          var rows = Array.prototype.slice.call(list.querySelectorAll('.map-item[data-map]'));
          for (var i = 0; i < rows.length; i++) {
            var row = rows[i];
            if (row === item) continue;
            var rr = row.getBoundingClientRect();
            if (e.clientX >= rr.left - 12 && e.clientX <= rr.right + 12 && e.clientY >= rr.top && e.clientY <= rr.bottom) {
              if ((row.dataset.parent || '') !== (m.parentMapId || '')) continue;
              dropTarget = row.dataset.map;
              dropAfter = e.clientY > rr.top + rr.height / 2;
              break;
            }
          }
          Array.prototype.forEach.call(rows, function (x) { x.classList.remove('mi-drop-before', 'mi-drop-after'); });
          if (dropTarget) {
            var tEl = list.querySelector('.map-item[data-map="' + dropTarget + '"]');
            if (tEl) tEl.classList.add(dropAfter ? 'mi-drop-after' : 'mi-drop-before');
          }
        }
        function onUp() {
          document.removeEventListener('mousemove', onMove, true);
          document.removeEventListener('mouseup', onUp, true);
          document.body.classList.remove('mi-dragging-body');
          var moved = false;
          if (started && dropTarget && dropTarget !== m.id) {
            var beforeId = null;
            if (!dropAfter) beforeId = dropTarget;
            else {
              var sibs = orderedSiblings(ws, m.id);
              var ti = sibs.findIndex(function (x) { return x.id === dropTarget; });
              beforeId = (ti >= 0 && ti + 1 < sibs.length) ? sibs[ti + 1].id : null;
            }
            if (beforeId === m.id) moved = false;
            else moved = Store.moveMap(m.id, beforeId);
          }
          clean();
          if (started) {
            suppressClickUntil = Date.now() + 220;
            if (moved) {
              App.refresh();
              UI.toast('已调整导图顺序，并同步到父导图中的节点顺序', 'success', 2000);
            }
          }
        }
        document.addEventListener('mousemove', onMove, true);
        document.addEventListener('mouseup', onUp, true);
      });
      list.appendChild(item);
    }
    function walk(m, depth) {
      addRow(m, depth);
      if (!ui.collapsedMapIds[m.id]) (childrenOf[m.id] || []).forEach(function (c) { walk(c, depth + 1); });
    }
    td.roots.forEach(function (r) { walk(r, 0); });
  }

  function renderWsName() {
    var host = document.getElementById('ws-name');
    if (!host) return;
    var ws = Store.workspace;
    UI.clear(host);
    if (App.ui.renamingWs) {
      var inp = UI.el('input', { class: 'ws-rename', type: 'text', value: ws.name });
      host.appendChild(inp);
      var finish = function (save) {
        if (!App.ui.renamingWs) return;
        App.ui.renamingWs = false;
        if (save) Store.setWorkspaceName(inp.value);
        Sidebar.render();
      };
      inp.addEventListener('keydown', function (ev) {
        ev.stopPropagation();
        if (ev.key === 'Enter') finish(true);
        else if (ev.key === 'Escape') finish(false);
      });
      inp.addEventListener('blur', function () { finish(true); });
      setTimeout(function () { try { inp.focus(); inp.select(); } catch (e) { /* ignore */ } }, 0);
    } else {
      host.textContent = ws.name;
      host.title = ws.name + '（双击重命名工作区）';
    }
  }

  function renderFoot() {
    var foot = document.getElementById('side-foot');
    if (!foot) return;
    var ws = Store.workspace;
    var total = 0;
    ws.maps.forEach(function (m) { total += Object.keys(m.nodes).length; });
    UI.clear(foot);
    foot.innerHTML = UI.icon('layers', 13) + '<span>' + (Store.isUsingIdb() ? 'IndexedDB 本地存储' : 'localStorage 本地存储') + ' · ' + ws.maps.length + ' 张导图 · ' + total + ' 个节点</span>';
  }

  function render() {
    if (!Store.workspace) return;
    renderWsName();
    renderMapList();
    renderFoot();
  }

  function init() {
    var wsName = document.getElementById('ws-name');
    if (wsName) {
      wsName.addEventListener('dblclick', function () {
        if (App.ui.renamingWs) return;
        App.ui.renamingWs = true;
        Sidebar.render();
      });
    }
    var btnNew = document.getElementById('btn-new-map');
    if (btnNew) btnNew.addEventListener('click', function () { App.newMapFlow(); });
  }

  return { init: init, render: render, renderMapList: renderMapList, treeData: treeData, orderedSiblings: orderedSiblings };
})();
if (typeof window !== 'undefined') { window.Sidebar = Sidebar; }
