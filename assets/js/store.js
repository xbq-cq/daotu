/*!
 * 思图 · 数据层 store.js
 * 工作区状态、IndexedDB/localStorage 持久化、撤销重做、导图/节点/批注/附件/下钻关联等全部写操作。
 * 所有修改都通过 Store.mutate(label, fn) 进行：自动记录撤销快照、自动保存。
 */
var Store = (function () {
  'use strict';
  var DB_NAME = 'situ-mindmap', STORE_NAME = 'kv', DB_KEY = 'workspace', LS_KEY = 'situ-mindmap-ws-v1';
  var S = { workspace: null, _undo: [], _redo: [], _timer: null, _db: null, _dbTried: false, _status: 'idle', _lastFocus: null };

  /* ============================== 持久化 ============================== */
  function openDb(cb) {
    var done = false;
    function finish(db) { if (done) return; done = true; cb(db || null); }
    try {
      if (typeof indexedDB === 'undefined') { finish(null); return; }
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () { try { req.result.createObjectStore(STORE_NAME); } catch (e) { /* ignore */ } };
      req.onsuccess = function () { finish(req.result); };
      req.onerror = function () { finish(null); };
      req.onblocked = function () { finish(null); };
      setTimeout(function () { finish(null); }, 1800);
    } catch (e) { finish(null); }
  }
  function idbGet(db, key, cb) {
    try {
      var tx = db.transaction(STORE_NAME, 'readonly');
      var req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = function () { cb(req.result || null); };
      req.onerror = function () { cb(null); };
    } catch (e) { cb(null); }
  }
  function idbPut(db, key, val, cb) {
    try {
      var tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(val, key);
      tx.oncomplete = function () { cb(true); };
      tx.onerror = function () { cb(false); };
      tx.onabort = function () { cb(false); };
    } catch (e) { cb(false); }
  }
  function readLS() {
    try { return localStorage.getItem(LS_KEY); } catch (e) { return null; }
  }
  function writeLS(json) {
    try {
      if (json.length > 2000000) return false;
      localStorage.setItem(LS_KEY, json);
      return true;
    } catch (e) { return false; }
  }
  function persistNow(cb) {
    var json;
    try { json = JSON.stringify(S.workspace); }
    catch (e) { emitStatus('error', { message: '数据序列化失败' }); if (cb) cb(false); return; }
    var finish = function (ok, mode, extra) {
      emitStatus(ok ? 'saved' : 'error', Object.assign({ time: Date.now(), mode: mode || 'idb' }, extra || {}));
      if (cb) cb(ok);
    };
    if (S._db) {
      idbPut(S._db, DB_KEY, json, function (ok) {
        if (ok) { writeLS(json); finish(true, 'idb'); }
        else finish(writeLS(json), 'local', { message: '浏览器数据库写入失败，已降级保存到 localStorage' });
      });
    } else {
      finish(writeLS(json), 'local');
    }
  }
  function emitStatus(st, info) {
    S._status = st;
    if (typeof Store.onStatus === 'function') {
      try { Store.onStatus(st, info || {}); } catch (e) { /* ignore */ }
    }
  }

  /* ============================== 规范化 / 校验 ============================== */
  /* 切换到自定义方向布局前：按当前布局给根节点的子节点预设方向（仅未显式设置 dir 的节点） */
  function seedCustomDirs(map) {
    if (!map || !map.nodes || !map.nodes[map.rootId]) return;
    var root = map.nodes[map.rootId];
    var ks = (root.children || []).filter(function (k) { return map.nodes[k]; });
    var n = ks.length;
    if (!n) return;
    var prev = map.layout || 'mindmap';
    if (prev === 'custom') return;
    var nR = Math.ceil(n / 2);
    ks.forEach(function (kid, i) {
      var kn = map.nodes[kid];
      if (!kn || kn.dir) return;
      if (prev === 'logic-left') kn.dir = 'left';
      else if (prev === 'tree-down') kn.dir = 'down';
      else if (prev === 'mindmap') kn.dir = (i < nR) ? 'right' : 'left';
      else kn.dir = 'right';
    });
  }

  function normalizeMap(m) {
    m.id = m.id || Core.uid('m');
    m.title = m.title == null ? '未命名导图' : String(m.title);
    m.layout = Core.LAYOUT_MAP[m.layout] ? m.layout : 'mindmap';
    m.theme = Core.THEMES[m.theme] ? m.theme : 'fresh';
    m.spacing = m.spacing === 'compact' ? 'compact' : 'standard';
    var theme = Core.THEMES[m.theme];
    m.lineStyle = (m.lineStyle && typeof m.lineStyle === 'object') ? m.lineStyle : {};
    if (['curve', 'straight', 'elbow'].indexOf(m.lineStyle.type) < 0) m.lineStyle.type = 'curve';
    if (!(m.lineStyle.width > 0)) m.lineStyle.width = theme.lineWidth || 2.2;
    m.lineStyle.width = Math.max(1, Math.min(8, Number(m.lineStyle.width) || 2.2));
    m.rainbow = m.rainbow !== false;
    if (typeof m.bgColor !== 'string') delete m.bgColor;
    if (m.pattern != null && ['dots', 'grid', 'none'].indexOf(m.pattern) < 0) delete m.pattern;
    m.nodes = (m.nodes && typeof m.nodes === 'object') ? m.nodes : {};

    Object.keys(m.nodes).forEach(function (id) {
      var n = m.nodes[id];
      if (!n || typeof n !== 'object') { delete m.nodes[id]; return; }
      n.id = id;
      n.text = n.text == null ? '' : String(n.text);
      if (!Array.isArray(n.children)) n.children = [];
      n.collapsed = !!n.collapsed;
      if (n.table) { if (!TableOps.normalize(n.table)) delete n.table; }
      if (n.table) { delete n.width; delete n.height; }
      else {
        if (n.width != null) { var nw = Number(n.width); if (isFinite(nw) && nw >= 40 && nw <= 2000) n.width = Math.round(nw); else delete n.width; }
        if (n.height != null) { var nh = Number(n.height); if (isFinite(nh) && nh >= 24 && nh <= 1600) n.height = Math.round(nh); else delete n.height; }
      }
      if (n.textHtml != null && typeof n.textHtml !== 'string') delete n.textHtml;
      if (n.textHtml === '') delete n.textHtml;
      if (n.md != null) { if (n.md) n.md = true; else delete n.md; }
      if (n.dir != null && ['left', 'right', 'up', 'down'].indexOf(n.dir) < 0) delete n.dir;
      if (n.linkNodeId != null && typeof n.linkNodeId !== 'string') delete n.linkNodeId;
      if (n.linkNodeMapId != null && typeof n.linkNodeMapId !== 'string') delete n.linkNodeMapId;
      if (n.linkNodeMapId === m.id) delete n.linkNodeMapId;
      if (n.markers && !Array.isArray(n.markers)) delete n.markers;
      if (n.comments && !Array.isArray(n.comments)) delete n.comments;
      if (n.attachments && !Array.isArray(n.attachments)) delete n.attachments;
    });

    /* 根节点绝不能出现在任何节点的 children 中（防止环路） */
    Object.keys(m.nodes).forEach(function (id) {
      var ch = m.nodes[id].children;
      var f = ch.filter(function (k) { return k !== m.rootId; });
      if (f.length !== ch.length) m.nodes[id].children = f;
    });
    /* 每个节点只能有一个父节点；children 中仅保留存在的节点 */
    var hasParent = {};
    Object.keys(m.nodes).forEach(function (id) {
      m.nodes[id].children = m.nodes[id].children.filter(function (k) {
        if (k === id || !m.nodes[k] || hasParent[k]) return false;
        hasParent[k] = 1;
        return true;
      });
    });
    if (!m.nodes[m.rootId] || hasParent[m.rootId]) {
      var cand = null;
      Object.keys(m.nodes).some(function (id) { if (!hasParent[id]) { cand = id; return true; } return false; });
      if (!cand) {
        cand = Core.uid('n');
        m.nodes[cand] = { id: cand, text: '中心主题', children: [], collapsed: false };
      }
      m.rootId = cand;
    }
    /* 根节点不能出现在任何 children 里；清理循环 */
    Object.keys(m.nodes).forEach(function (id) {
      if (id === m.rootId) return;
      var ch = m.nodes[id].children, i = ch.indexOf(m.rootId);
      if (i >= 0) ch.splice(i, 1);
    });
    var reach = {};
    (function walk(id) {
      if (reach[id] || !m.nodes[id]) return;
      reach[id] = 1;
      m.nodes[id].children.forEach(walk);
    })(m.rootId);
    Object.keys(m.nodes).forEach(function (id) { if (!reach[id]) delete m.nodes[id]; });
    if (m.nodes[m.rootId]) delete m.nodes[m.rootId].dir;
    Object.keys(m.nodes).forEach(function (id) {
      var n = m.nodes[id];
      if (!n.linkNodeId) { delete n.linkNodeMapId; return; }
      if (n.linkNodeId === id) { delete n.linkNodeId; delete n.linkNodeMapId; return; }
      /* 跨导图内链的目标节点不在本导图，保留到 normalizeWorkspace 统一校验目标导图 */
      if (!n.linkNodeMapId && !m.nodes[n.linkNodeId]) delete n.linkNodeId;
    });

    m.summaries = Array.isArray(m.summaries) ? m.summaries : [];
    m.relationships = Array.isArray(m.relationships) ? m.relationships : [];
    m.boundaries = Array.isArray(m.boundaries) ? m.boundaries : [];
    m.relationships = m.relationships.filter(function (r) { return r && m.nodes[r.from] && m.nodes[r.to] && r.from !== r.to; });
    m.boundaries = m.boundaries.filter(function (b) { return b && m.nodes[b.nodeId]; });
    m.summaries = m.summaries.filter(function (s) {
      if (!s || !m.nodes[s.parentId]) return false;
      var len = m.nodes[s.parentId].children.length;
      if (!len) return false;
      s.start = Math.max(0, Math.min(Number(s.start) || 0, len - 1));
      s.end = Math.max(0, Math.min(Number(s.end) || 0, len - 1));
      if (s.start > s.end) { var t = s.start; s.start = s.end; s.end = t; }
      return true;
    });
    return m;
  }

  function normalizeWorkspace(ws) {
    if (!ws || typeof ws !== 'object') ws = {};
    ws.version = 1;
    ws.id = ws.id || Core.uid('ws');
    ws.name = ws.name ? String(ws.name) : '我的思维导图';
    ws.settings = (ws.settings && typeof ws.settings === 'object') ? ws.settings : {};
    if (!Array.isArray(ws.settings.recentColors)) ws.settings.recentColors = [];
    else ws.settings.recentColors = ws.settings.recentColors.filter(function (c) { return typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c); }).slice(0, 8);
    ws.maps = Array.isArray(ws.maps) ? ws.maps.filter(function (m) { return m && typeof m === 'object'; }) : [];
    ws.maps.forEach(normalizeMap);
    var seen = {};
    ws.maps = ws.maps.filter(function (m) { if (seen[m.id]) return false; seen[m.id] = 1; return true; });
    if (!ws.maps.length) {
      var rid = Core.uid('n');
      ws.maps.push({
        id: Core.uid('m'), title: '我的导图', rootId: rid, parentMapId: null, parentNodeId: null,
        layout: 'mindmap', theme: 'fresh', spacing: 'standard', lineStyle: { type: 'curve', width: 2.2 }, rainbow: true,
        nodes: (function () { var o = {}; o[rid] = { id: rid, text: '中心主题', children: [], collapsed: false }; return o; })(),
        relationships: [], summaries: [], boundaries: [], createdAt: Date.now(), updatedAt: Date.now()
      });
    }
    var byId = {};
    ws.maps.forEach(function (m) { byId[m.id] = m; });
    /* 节点 linkMapId 清理：只能指向存在的其它导图，且同一导图只被一个节点关联 */
    var linked = {};
    ws.maps.forEach(function (m) {
      Object.keys(m.nodes).forEach(function (nid) {
        var n = m.nodes[nid];
        if (!n.linkMapId) return;
        var t = byId[n.linkMapId];
        if (!t || t.id === m.id || linked[n.linkMapId]) { delete n.linkMapId; return; }
        linked[n.linkMapId] = { mapId: m.id, nodeId: nid };
      });
    });
    /* 节点内链（同导图 / 跨导图）清理：目标导图与节点都必须存在，不能链接自身 */
    ws.maps.forEach(function (m) {
      Object.keys(m.nodes).forEach(function (nid) {
        var n = m.nodes[nid];
        if (!n.linkNodeId) { delete n.linkNodeMapId; return; }
        var tm = n.linkNodeMapId ? byId[n.linkNodeMapId] : m;
        if (!tm || !tm.nodes[n.linkNodeId] || (tm === m && n.linkNodeId === nid)) { delete n.linkNodeId; delete n.linkNodeMapId; return; }
        if (tm === m) delete n.linkNodeMapId;
      });
    });
    /* 子导图 parent 指向清理 */
    ws.maps.forEach(function (m) {
      if (!m.parentMapId) { m.parentMapId = null; m.parentNodeId = null; return; }
      var p = byId[m.parentMapId];
      if (!p || p.id === m.id) { m.parentMapId = null; m.parentNodeId = null; return; }
      var pn = p.nodes[m.parentNodeId];
      if (!pn || pn.linkMapId !== m.id) {
        var found = null;
        Object.keys(p.nodes).some(function (nid) { if (p.nodes[nid].linkMapId === m.id) { found = nid; return true; } return false; });
        if (found) m.parentNodeId = found;
        else { m.parentMapId = null; m.parentNodeId = null; }
      }
    });
    /* 父链环检测 */
    ws.maps.forEach(function (m) {
      var cur = m, guard = 0;
      while (cur && cur.parentMapId && guard++ < 200) {
        if (cur.parentMapId === m.id) { m.parentMapId = null; m.parentNodeId = null; break; }
        cur = byId[cur.parentMapId];
      }
    });
    if (!byId[ws.activeMapId]) ws.activeMapId = ws.maps[0].id;
    ws.createdAt = ws.createdAt || Date.now();
    ws.updatedAt = ws.updatedAt || Date.now();
    return ws;
  }

  /* ============================== 内部工具 ============================== */
  function mapOf(ws, mapId) {
    var ms = ws.maps;
    for (var i = 0; i < ms.length; i++) if (ms[i].id === mapId) return ms[i];
    return null;
  }
  function currentMap() {
    var ws = S.workspace;
    if (!ws) return null;
    return mapOf(ws, ws.activeMapId) || ws.maps[0] || null;
  }
  function parentOf(map, nodeId) {
    if (!map || !nodeId) return null;
    var nodes = map.nodes;
    for (var id in nodes) {
      if (nodes[id].children && nodes[id].children.indexOf(nodeId) >= 0) return nodes[id];
    }
    return null;
  }
  function newNode(text) {
    return { id: Core.uid('n'), text: text == null ? '' : String(text), children: [], collapsed: false };
  }
  function fixSummaries(map, parentId) {
    map.summaries = map.summaries.filter(function (s) {
      if (parentId && s.parentId !== parentId) return true;
      var p = map.nodes[s.parentId];
      if (!p) return false;
      var len = p.children.length;
      if (!len) return false;
      s.start = Math.max(0, Math.min(s.start, len - 1));
      s.end = Math.max(0, Math.min(s.end, len - 1));
      if (s.start > s.end) { var t = s.start; s.start = s.end; s.end = t; }
      return true;
    });
  }
  /* 解除节点 n 的下钻关联（保留子导图本身） */
  function unlinkNode(ws, map, n, keepTargetId) {
    if (n.linkMapId && n.linkMapId !== keepTargetId) {
      var old = mapOf(ws, n.linkMapId);
      if (old && old.parentNodeId === n.id) { old.parentMapId = null; old.parentNodeId = null; }
    }
    if (!keepTargetId) delete n.linkMapId;
  }
  /* 解除其它节点对 targetMapId 的关联 */
  function unlinkOthers(ws, targetMapId, exceptNodeId) {
    ws.maps.forEach(function (m) {
      if (m.id === targetMapId) return;
      Object.keys(m.nodes).forEach(function (nid) {
        if (nid === exceptNodeId) return;
        if (m.nodes[nid].linkMapId === targetMapId) delete m.nodes[nid].linkMapId;
      });
    });
  }
  function cleanupNodeRefs(map, removed) {
    map.relationships = map.relationships.filter(function (r) { return !removed[r.from] && !removed[r.to]; });
    map.boundaries = map.boundaries.filter(function (b) { return !removed[b.nodeId]; });
    map.summaries = map.summaries.filter(function (s) { return !removed[s.parentId]; });
  }
  /* 导图标题 ↔ 根节点文字（以及子导图 ↔ 父导图关联节点）同步 */
  function oneLineTitle(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
  function applyMapTitle(ws, map, title) {
    if (!map || !title) return;
    map.title = title;
    var root = map.nodes && map.nodes[map.rootId];
    if (root && root.text !== title) { root.text = title; delete root.textHtml; }
    if (map.parentMapId && map.parentNodeId) {
      var pm = mapOf(ws, map.parentMapId), pn = pm && pm.nodes[map.parentNodeId];
      if (pn && pn.linkMapId === map.id) {
        if (pn.text !== title) { pn.text = title; delete pn.textHtml; }
        pm.updatedAt = Date.now();
      }
    }
  }
  function syncChildMapTitle(ws, node, title) {
    if (!node || !node.linkMapId || !title) return;
    var cm = mapOf(ws, node.linkMapId);
    if (!cm) return;
    if (cm.title !== title) cm.title = title;
    var cr = cm.nodes && cm.nodes[cm.rootId];
    if (cr && cr.text !== title) { cr.text = title; delete cr.textHtml; }
    cm.updatedAt = Date.now();
  }
  /* ============================== 内部链接 URI / 查找替换 ============================== */
  /* 节点链接 URI：mmap://node/<mapId>/<nodeId>（可复制后粘贴到任意节点的超链接输入框，或当作内链分享） */
  function parseNodeLinkUri(str) {
    var v = String(str == null ? '' : str).trim();
    var m = /^(?:mmap|situ):\/\/node\/([^\/\s?#]+)\/([^\/\s?#]+)\/?$/i.exec(v);
    if (!m) return null;
    try { return { mapId: decodeURIComponent(m[1]), nodeId: decodeURIComponent(m[2]) }; } catch (e) { return null; }
  }
  function nodeLinkUri(mapId, nodeId) {
    return 'mmap://node/' + encodeURIComponent(String(mapId)) + '/' + encodeURIComponent(String(nodeId));
  }
  function replaceAllStr(str, find, rep, cs) {
    var src = String(str == null ? '' : str);
    if (!find) return { text: src, count: 0 };
    var hay = cs ? src : src.toLowerCase(), needle = cs ? find : find.toLowerCase();
    var out = '', from = 0, pos, count = 0;
    while ((pos = hay.indexOf(needle, from)) >= 0) {
      out += src.slice(from, pos) + rep;
      from = pos + find.length;
      count++;
      if (count > 200000) break;
    }
    if (!count) return { text: src, count: 0 };
    return { text: out + src.slice(from), count: count };
  }
  function replaceHtmlStr(html, find, rep, cs) {
    var src = String(html == null ? '' : html);
    if (!src || !find) return { text: src, count: 0 };
    var escRep = String(rep == null ? '' : rep).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    var count = 0;
    /* 只替换标签之外的文本节点，保留 span 等格式标签 */
    var out = src.replace(/(^|>)([^<]*)(?=<|$)/g, function (m, pre, txt) {
      if (!txt) return m;
      var rr = replaceAllStr(txt, find, escRep, cs);
      if (rr.count) { count += rr.count; return pre + rr.text; }
      return m;
    });
    if (typeof Core !== 'undefined' && Core && Core.sanitizeRich && typeof document !== 'undefined') {
      try { out = Core.sanitizeRich(out); } catch (e) { /* ignore */ }
    }
    return { text: out, count: count };
  }
  function replaceWorkspaceText(ws, scope, find, rep, opts) {
    opts = opts || {};
    var cs = !!opts.caseSensitive;
    var fields = { text: opts.text !== false, table: opts.table !== false, note: opts.note !== false, comments: opts.comments !== false };
    var cur = mapOf(ws, ws.activeMapId) || ws.maps[0];
    var targets = [];
    if (!cur) return { count: 0, nodes: 0, maps: [] };
    if (scope === 'all') targets = ws.maps.slice();
    else if (scope === 'sub') {
      var seen = {}, queue = [cur.id];
      seen[cur.id] = 1; targets.push(cur);
      while (queue.length) {
        var mid = queue.shift();
        ws.maps.forEach(function (m) {
          if (m.parentMapId === mid && !seen[m.id]) { seen[m.id] = 1; targets.push(m); queue.push(m.id); }
        });
      }
    } else targets = [cur];
    var total = 0, affectedNodes = 0, affectedMaps = [];
    function repNodeField(obj, textKey, htmlKey) {
      var c = 0, changed = false;
      if (typeof obj[textKey] === 'string' && obj[textKey] !== '') {
        var r = replaceAllStr(obj[textKey], find, rep, cs);
        if (r.count) { obj[textKey] = r.text; c += r.count; changed = true; }
      }
      if (htmlKey && typeof obj[htmlKey] === 'string' && obj[htmlKey]) {
        var hr = replaceHtmlStr(obj[htmlKey], find, rep, cs);
        if (hr.count) { obj[htmlKey] = hr.text; c += Math.max(0, hr.count); changed = true; }
      }
      return { count: c, changed: changed };
    }
    targets.forEach(function (m) {
      var mapChanged = false, mapCount = 0;
      var root = m.nodes && m.nodes[m.rootId];
      var oldTitle = m.title, oldRootText = root ? (root.text || '') : '';
      Object.keys(m.nodes || {}).forEach(function (nid) {
        var n = m.nodes[nid];
        if (!n) return;
        var nodeC = 0, nodeChanged = false;
        if (fields.text) {
          var before = (n.text || '') + '|' + (n.textHtml || '');
          var rn = repNodeField(n, 'text', 'textHtml');
          if (rn.changed) { nodeC += rn.count; nodeChanged = true; }
        }
        if (fields.table && n.table) {
          for (var r = 0; r < n.table.rows; r++) for (var c = 0; c < n.table.cols; c++) {
            var cell = n.table.cells[r] && n.table.cells[r][c];
            if (!cell || typeof cell !== 'object') continue;
            var rc = repNodeField(cell, 'text', 'html');
            if (rc.changed) { nodeC += rc.count; nodeChanged = true; }
          }
        }
        if (fields.note && n.note) {
          if (typeof n.note === 'string') {
            var rrN = replaceAllStr(n.note, find, rep, cs);
            if (rrN.count) { n.note = rrN.text; nodeC += rrN.count; nodeChanged = true; }
          }
        }
        if (fields.comments && Array.isArray(n.comments)) {
          n.comments.forEach(function (cm) {
            if (!cm || typeof cm.text !== 'string') return;
            var rrC = replaceAllStr(cm.text, find, rep, cs);
            if (rrC.count) { cm.text = rrC.text; cm.editedAt = Date.now(); nodeC += rrC.count; nodeChanged = true; }
          });
        }
        if (nodeChanged) {
          affectedNodes++;
          mapCount += nodeC; total += nodeC; mapChanged = true;
          /* 节点文字变化时同步导图标题（根节点）与子导图标题（linkMapId 关联） */
          if (fields.text && nid === m.rootId && m.title === oldRootText && n.text) m.title = n.text;
          if (fields.text && nid !== m.rootId && n.linkMapId) syncChildMapTitle(ws, n, oneLineTitle(n.text || ''));
        }
      });
      if (mapChanged) {
        m.updatedAt = Date.now();
        affectedMaps.push(m.id);
      }
    });
    return { count: total, nodes: affectedNodes, maps: affectedMaps };
  }

  /* 节点内链解析：返回 { mapId, nodeId, mapTitle, text, map, node } 或 null */
  function resolveNodeLink(ws, map, node) {
    if (!map || !node || !node.linkNodeId) return null;
    var tm = (node.linkNodeMapId && node.linkNodeMapId !== map.id) ? (ws ? mapOf(ws, node.linkNodeMapId) : null) : map;
    if (!tm || !tm.nodes || !tm.nodes[node.linkNodeId]) return null;
    if (tm === map && node.linkNodeId === node.id) return null;
    var tn = tm.nodes[node.linkNodeId];
    return { mapId: tm.id, nodeId: tn.id, mapTitle: tm.title, text: tn.text || '', map: tm, node: tn };
  }
  function makeBlankWorkspace() {
    var rid = Core.uid('n');
    var root = { id: rid, text: '中心主题', children: [], collapsed: false };
    var nodes = {}; nodes[rid] = root;
    return {
      id: Core.uid('ws'), name: '我的思维导图', version: 1, settings: { userName: '我' },
      activeMapId: 'pending', createdAt: Date.now(), updatedAt: Date.now(),
      maps: [{
        id: Core.uid('m'), title: '中心主题', rootId: rid, parentMapId: null, parentNodeId: null,
        layout: 'mindmap', theme: 'fresh', spacing: 'standard', lineStyle: { type: 'curve', width: 2.2 }, rainbow: true,
        nodes: nodes, relationships: [], summaries: [], boundaries: [], createdAt: Date.now(), updatedAt: Date.now()
      }]
    };
  }

  /* ============================== 撤销/重做焦点计算 ============================== */
  /* 对比一次操作前后的工作区，得出「这次操作影响了哪里」：导图 / 节点 / 表格单元格。
     撤销和重做时据此自动切图、选中节点并把视图定位过去。 */
  function computeHistoryFocus(beforeObj, afterWs) {
    if (!beforeObj || !afterWs || !Array.isArray(afterWs.maps)) return null;
    var beforeMaps = {};
    (beforeObj.maps || []).forEach(function (m) { if (m && m.id) beforeMaps[m.id] = m; });
    function parentMapOf(nodes) {
      var p = {};
      Object.keys(nodes || {}).forEach(function (id) {
        var ch = nodes[id].children || [];
        for (var i = 0; i < ch.length; i++) p[ch[i]] = id;
      });
      return p;
    }
    var changedMaps = [];
    afterWs.maps.forEach(function (m) {
      var bm = beforeMaps[m.id];
      if (!bm) { changedMaps.push({ map: m, isNew: true, added: [], removed: [], changed: [], moved: [], cell: null }); return; }
      var info = { map: m, isNew: false, added: [], removed: [], changed: [], moved: [], cell: null, mapChanged: false };
      var bnodes = bm.nodes || {}, anodes = m.nodes || {};
      var aIds = Object.keys(anodes), bIds = Object.keys(bnodes);
      var bp = parentMapOf(bnodes), ap = parentMapOf(anodes);
      var i, id;
      for (i = 0; i < aIds.length; i++) if (!bnodes[aIds[i]]) info.added.push(aIds[i]);
      for (i = 0; i < bIds.length; i++) if (!anodes[bIds[i]]) info.removed.push(bIds[i]);
      for (i = 0; i < aIds.length; i++) {
        id = aIds[i];
        if (!bnodes[id]) continue;
        if (bp[id] !== ap[id]) info.moved.push(id);
        var bn = bnodes[id], an = anodes[id];
        if (JSON.stringify(bn) !== JSON.stringify(an)) {
          info.changed.push(id);
          /* 表格：找出第一个变化的单元格 */
          if (!info.cell && bn.table && an.table) {
            var bt = bn.table, at = an.table;
            var minR = Math.min(bt.rows || 0, at.rows || 0), minC = Math.min(bt.cols || 0, at.cols || 0);
            var found = false;
            for (var r = 0; r < minR && !found; r++) {
              for (var c = 0; c < minC && !found; c++) {
                var bc = bt.cells[r] && bt.cells[r][c], ac = at.cells[r] && at.cells[r][c];
                if (JSON.stringify(bc) !== JSON.stringify(ac)) { info.cell = { nodeId: id, r: r, c: c }; found = true; }
              }
            }
            if (!info.cell && (bt.rows !== at.rows || bt.cols !== at.cols)) {
              var rr = Math.max(0, Math.min(bt.rows || 1, at.rows || 1) - 1);
              var cc = Math.max(0, Math.min(bt.cols || 1, at.cols || 1) - 1);
              info.cell = { nodeId: id, r: rr, c: cc };
            }
          }
        }
      }
      /* 同级顺序调整：父节点 children 顺序变化，找第一个位置发生变化的子节点 */
      if (!info.moved.length) {
        for (i = 0; i < aIds.length && !info.moved.length; i++) {
          var pid = aIds[i];
          if (!bnodes[pid] || !anodes[pid]) continue;
          var bch = bnodes[pid].children || [], ach = anodes[pid].children || [];
          if (JSON.stringify(bch) === JSON.stringify(ach)) continue;
          for (var j = 0; j < ach.length; j++) {
            if (bch[j] !== ach[j]) {
              var cand = ach[j];
              if (cand !== pid && anodes[cand] && bnodes[cand]) { info.moved.push(cand); break; }
            }
          }
        }
      }
      if (!info.added.length && !info.removed.length && !info.changed.length && !info.moved.length) {
        var bMeta = JSON.stringify(Object.assign({}, bm, { nodes: null }));
        var aMeta = JSON.stringify(Object.assign({}, m, { nodes: null }));
        if (bMeta !== aMeta) info.mapChanged = true;
      }
      if (info.added.length || info.removed.length || info.changed.length || info.moved.length || info.mapChanged) changedMaps.push(info);
    });
    /* 仅导图顺序变化 / 焦点导图变化等 */
    if (!changedMaps.length) {
      var bOrder = (beforeObj.maps || []).map(function (m) { return m && m.id; }).join(',');
      var aOrder = afterWs.maps.map(function (m) { return m.id; }).join(',');
      if (bOrder !== aOrder || beforeObj.activeMapId !== afterWs.activeMapId) {
        var am = afterWs.maps.filter(function (m) { return m.id === afterWs.activeMapId; })[0] || afterWs.maps[0];
        if (am) changedMaps.push({ map: am, isNew: false, added: [], removed: [], changed: [], moved: [], cell: null, mapChanged: true, orderOnly: true });
      }
    }
    if (!changedMaps.length && afterWs.maps.length) {
      var cm = afterWs.maps.filter(function (m) { return m.id === afterWs.activeMapId; })[0] || afterWs.maps[0];
      changedMaps.push({ map: cm, isNew: false, added: [], removed: [], changed: [], moved: [], cell: null, mapChanged: true });
    }
    if (!changedMaps.length) return null;
    var chosen = changedMaps.filter(function (x) { return x.map.id === afterWs.activeMapId; })[0] || changedMaps[0];
    var map = chosen.map, rootId = map.rootId;
    var focus = { mapId: map.id, nodeId: null, parentId: null, cell: null };
    if (chosen.isNew) { focus.nodeId = rootId; return focus; }
    var apm = parentMapOf(map.nodes || {});
    if (chosen.added.length) {
      var addedNonRoot = chosen.added.filter(function (x) { return x !== rootId; });
      var aid = addedNonRoot[0] || chosen.added[0];
      focus.nodeId = aid;
      focus.parentId = apm[aid] || rootId;
      if (chosen.cell && chosen.cell.nodeId === aid) focus.cell = { r: chosen.cell.r, c: chosen.cell.c };
      return focus;
    }
    if (chosen.moved.length) {
      var mid = chosen.moved[0];
      focus.nodeId = mid;
      focus.parentId = apm[mid] || rootId;
      return focus;
    }
    if (chosen.removed.length) {
      var remNonRoot = chosen.removed.filter(function (x) { return x !== rootId; });
      var rid = remNonRoot[0] || chosen.removed[0];
      var bm2 = beforeMaps[map.id];
      var p2 = null;
      if (bm2) {
        var bpm = parentMapOf(bm2.nodes || {});
        p2 = bpm[rid] || null;
      }
      focus.nodeId = rid;
      focus.parentId = (p2 && map.nodes[p2]) ? p2 : rootId;
      return focus;
    }
    if (chosen.changed.length) {
      var cid = chosen.changed.filter(function (x) { return x !== rootId; })[0] || chosen.changed[0];
      focus.nodeId = cid;
      focus.parentId = apm[cid] || rootId;
      if (chosen.cell && chosen.cell.nodeId === cid) focus.cell = { r: chosen.cell.r, c: chosen.cell.c };
      return focus;
    }
    focus.nodeId = rootId;
    return focus;
  }

  /* ============================== 对外接口 ============================== */
  var Store = {
    onStatus: null,
    version: 1,

    init: function (done) {
      S._undo = []; S._redo = [];
      openDb(function (db) {
        S._db = db; S._dbTried = true;
        var finishRaw = function (raw) {
          var ws = null;
          if (raw) { try { ws = JSON.parse(raw); } catch (e) { ws = null; } }
          var fresh = false;
          if (!ws || !ws.maps || !Array.isArray(ws.maps) || !ws.maps.length) {
            ws = createSampleWorkspace(Core); fresh = true;
          }
          S.workspace = normalizeWorkspace(ws);
          if (fresh) persistNow();
          else emitStatus('saved', { time: S.workspace.updatedAt || Date.now(), mode: db ? 'idb' : 'local', silent: true });
          if (done) done();
        };
        if (db) {
          idbGet(db, DB_KEY, function (val) {
            if (val) finishRaw(val);
            else finishRaw(readLS());
          });
        } else {
          finishRaw(readLS());
        }
      });
    },

    isUsingIdb: function () { return !!S._db; },
    status: function () { return S._status; },

    snapshot: function () { return JSON.stringify(S.workspace); },
    currentMap: currentMap,
    currentMapId: function () { return S.workspace ? S.workspace.activeMapId : null; },
    mapById: function (id) { return S.workspace ? mapOf(S.workspace, id) : null; },
    nodeOf: function (mapId, nodeId) { var m = mapOf(S.workspace, mapId); return m ? (m.nodes[nodeId] || null) : null; },
    parentOf: parentOf,
    index: function (map) { return Core.nodeIndex(map); },

    /* ---------- 持久化 ---------- */
    persist: function () {
      if (S._timer) clearTimeout(S._timer);
      emitStatus('saving');
      S._timer = setTimeout(function () { S._timer = null; persistNow(); }, 320);
    },
    flush: function (cb) {
      if (S._timer) { clearTimeout(S._timer); S._timer = null; }
      persistNow(cb || function () {});
    },

    /* ---------- 历史 ---------- */
    mutate: function (label, fn) {
      var before;
      try { before = JSON.stringify(S.workspace); } catch (e) { return false; }
      var res;
      try { res = fn(S.workspace); }
      catch (e) { if (typeof console !== 'undefined') console.error('[Store.mutate]', label, e); return false; }
      if (res === false) return false;
      S.workspace.updatedAt = Date.now();
      var focus = null;
      try { focus = computeHistoryFocus(JSON.parse(before), S.workspace); } catch (e) { focus = null; }
      S._undo.push({ label: label || '修改', data: before, focus: focus });
      if (S._undo.length > 80) S._undo.shift();
      S._redo.length = 0;
      S._lastFocus = null;
      Store.persist();
      return true;
    },
    canUndo: function () { return S._undo.length > 0; },
    canRedo: function () { return S._redo.length > 0; },
    undoLabel: function () { return S._undo.length ? S._undo[S._undo.length - 1].label : ''; },
    redoLabel: function () { return S._redo.length ? S._redo[S._redo.length - 1].label : ''; },
    undo: function () {
      if (!S._undo.length) return null;
      var cur = JSON.stringify(S.workspace);
      var item = S._undo.pop();
      S._redo.push({ label: item.label, data: cur, focus: item.focus || null });
      S.workspace = JSON.parse(item.data);
      S._lastFocus = item.focus || null;
      Store.persist();
      return item.label;
    },
    redo: function () {
      if (!S._redo.length) return null;
      var cur = JSON.stringify(S.workspace);
      var item = S._redo.pop();
      S._undo.push({ label: item.label, data: cur, focus: item.focus || null });
      S.workspace = JSON.parse(item.data);
      S._lastFocus = item.focus || null;
      Store.persist();
      return item.label;
    },
    lastHistoryFocus: function () { return S._lastFocus || null; },

    /* ---------- 工作区级操作 ---------- */
    replaceWorkspace: function (newWs, label) {
      if (!newWs || !Array.isArray(newWs.maps) || !newWs.maps.length) throw new Error('不是有效的工程文件：缺少导图数据');
      var before = JSON.stringify(S.workspace);
      S.workspace = normalizeWorkspace(Core.deepClone(newWs));
      var focus0 = null;
      try {
        var am = mapOf(S.workspace, S.workspace.activeMapId) || S.workspace.maps[0];
        if (am) focus0 = { mapId: am.id, nodeId: am.rootId, parentId: null, cell: null };
      } catch (e0) { focus0 = null; }
      S._undo.push({ label: label || '替换工作区', data: before, focus: focus0 });
      if (S._undo.length > 80) S._undo.shift();
      S._redo.length = 0;
      S._lastFocus = null;
      Store.persist();
    },
    resetSample: function () { Store.replaceWorkspace(createSampleWorkspace(Core), '重置为示例工作区'); },
    newBlankWorkspace: function () {
      var ws = makeBlankWorkspace();
      ws.activeMapId = ws.maps[0].id;
      ws.id = Core.uid('ws');
      Store.replaceWorkspace(ws, '新建空白工作区');
    },
    exportData: function () { return JSON.stringify(S.workspace); },
    importData: function (obj) { Store.replaceWorkspace(obj, '导入工程文件'); },
    setWorkspaceName: function (name) {
      Store.mutate('重命名工作区', function (ws) { var v = String(name || '').trim(); if (!v || v === ws.name) return false; ws.name = v; });
    },

    /* ---------- 导图级操作 ---------- */
    setActiveMap: function (mapId) {
      if (!S.workspace || !mapOf(S.workspace, mapId)) return false;
      if (S.workspace.activeMapId === mapId) return true;
      S.workspace.activeMapId = mapId;
      Store.persist();
      return true;
    },
    newMap: function (title) {
      var newId = null;
      Store.mutate('新建导图', function (ws) {
        var id = Core.uid('m'), rid = Core.uid('n');
        var t = oneLineTitle(title) || '中心主题';
        var nodes = {};
        nodes[rid] = { id: rid, text: t, children: [], collapsed: false };
        /* 导图名称与根节点（一级节点）文字保持一致；新导图挂到当前导图层级末尾 */
        ws.maps.push({
          id: id, title: t, rootId: rid, parentMapId: null, parentNodeId: null,
          layout: 'mindmap', theme: 'fresh', spacing: 'standard', lineStyle: { type: 'curve', width: 2.2 }, rainbow: true,
          nodes: nodes, relationships: [], summaries: [], boundaries: [], createdAt: Date.now(), updatedAt: Date.now()
        });
        ws.activeMapId = id;
        newId = id;
      });
      return newId;
    },
    /* 把当前布局的方向语义写入根节点的子节点，便于切换到「自定义方向」时保持原有朝向 */
    _seedCustomDirs: seedCustomDirs,
    setNodeDir: function (mapId, nodeId, dir) {
      var d = (dir === 'left' || dir === 'right' || dir === 'up' || dir === 'down') ? dir : null;
      var label = d ? ('设置节点方向：' + ({ left: '左', right: '右', up: '上', down: '下' })[d]) : '方向恢复为继承';
      return Store.mutate(label, function (ws) {
        var map = mapOf(ws, mapId);
        if (!map || !map.nodes[nodeId]) return false;
        if (nodeId === map.rootId) return false;
        var node = map.nodes[nodeId];
        if (!d) {
          if (!node.dir) return false;
          delete node.dir;
          map.updatedAt = Date.now();
          return true;
        }
        if (map.layout !== 'custom') {
          seedCustomDirs(map);
          map.layout = 'custom';
        }
        if (node.dir === d) return false;
        node.dir = d;
        map.updatedAt = Date.now();
        return true;
      });
    },
    setMapProps: function (mapId, patch, label) {
      return Store.mutate(label || '修改导图设置', function (ws) {
        var map = mapOf(ws, mapId);
        if (!map) return false;
        if (patch && patch.layout === 'custom' && map.layout !== 'custom') seedCustomDirs(map);
        Object.keys(patch).forEach(function (k) {
          if (['id', 'nodes', 'rootId', 'parentMapId', 'parentNodeId', 'summaries', 'relationships', 'boundaries'].indexOf(k) >= 0) return;
          map[k] = patch[k];
        });
        map.updatedAt = Date.now();
      });
    },
    renameMap: function (mapId, title) {
      return Store.mutate('重命名导图', function (ws) {
        var m = mapOf(ws, mapId);
        var v = oneLineTitle(title);
        if (!m || !v) return false;
        var root = m.nodes[m.rootId];
        var pn = null;
        if (m.parentMapId && m.parentNodeId) { var pm = mapOf(ws, m.parentMapId); pn = pm && pm.nodes[m.parentNodeId]; }
        if (m.title === v && (!root || root.text === v) && (!pn || pn.text === v)) return false;
        applyMapTitle(ws, m, v);
        m.updatedAt = Date.now();
        return true;
      });
    },
    createChildMap: function (mapId, nodeId, title) {
      var newId = null;
      Store.mutate('新建子导图', function (ws) {
        var pm = mapOf(ws, mapId), node = pm && pm.nodes[nodeId];
        if (!node) return false;
        var id = Core.uid('m'), rid = Core.uid('n');
        var nodeTitle = oneLineTitle(node.text);
        var custom = oneLineTitle(title);
        /* 名称同步：导图名称 = 子导图根节点文字 = 父导图中关联的一级节点文字 */
        var mapTitle = custom || nodeTitle || '子导图';
        if (nodeTitle !== mapTitle) { node.text = mapTitle; delete node.textHtml; }
        var nodes = {};
        nodes[rid] = { id: rid, text: mapTitle, children: [], collapsed: false };
        var nm = {
          id: id, title: mapTitle, rootId: rid, parentMapId: mapId, parentNodeId: nodeId,
          layout: pm.layout === 'mindmap' ? 'logic-right' : pm.layout, theme: pm.theme, spacing: pm.spacing,
          lineStyle: Core.deepClone(pm.lineStyle), rainbow: pm.rainbow,
          nodes: nodes, relationships: [], summaries: [], boundaries: [], createdAt: Date.now(), updatedAt: Date.now()
        };
        ws.maps.push(nm);
        unlinkNode(ws, pm, node, id);
        unlinkOthers(ws, id, nodeId);
        node.linkMapId = id;
        newId = id;
      });
      return newId;
    },
    setNodeLink: function (mapId, nodeId, targetMapId) {
      var err = null;
      Store.mutate(targetMapId ? '关联子导图' : '解除下钻关联', function (ws) {
        var map = mapOf(ws, mapId), node = map && map.nodes[nodeId];
        if (!node) { err = '节点不存在'; return false; }
        if (!targetMapId) {
          unlinkNode(ws, map, node, null);
          delete node.linkMapId;
          map.updatedAt = Date.now();
          return true;
        }
        var t = mapOf(ws, targetMapId);
        if (!t) { err = '目标导图不存在'; return false; }
        if (t.id === mapId) { err = '不能关联当前导图自身'; return false; }
        var cur = map, guard = 0;
        while (cur && cur.parentMapId && guard++ < 200) {
          if (cur.parentMapId === t.id) { err = '不能关联当前导图的上级导图（会形成循环）'; return false; }
          cur = mapOf(ws, cur.parentMapId);
        }
        if (node.linkMapId === t.id) { err = '该节点已经关联了这张导图'; return false; }
        unlinkNode(ws, map, node, t.id);
        unlinkOthers(ws, t.id, nodeId);
        node.linkMapId = t.id;
        t.parentMapId = mapId;
        t.parentNodeId = nodeId;
        map.updatedAt = Date.now();
        t.updatedAt = Date.now();
        return true;
      });
      return { ok: !err, message: err };
    },
    deleteMap: function (mapId) {
      var deleted = false;
      Store.mutate('删除导图', function (ws) {
        var map = mapOf(ws, mapId);
        if (!map) return false;
        if (ws.maps.length <= 1) return false;
        ws.maps.forEach(function (m) {
          if (m.id !== mapId) {
            Object.keys(m.nodes).forEach(function (nid) {
              var nn = m.nodes[nid];
              if (nn.linkMapId === mapId) delete nn.linkMapId;
              if (nn.linkNodeMapId === mapId) { delete nn.linkNodeId; delete nn.linkNodeMapId; }
            });
          }
          if (m.parentMapId === mapId) { m.parentMapId = null; m.parentNodeId = null; }
        });
        var idx = ws.maps.indexOf(map);
        var parentId = map.parentMapId;
        ws.maps.splice(idx, 1);
        if (ws.activeMapId === mapId) {
          var next = (parentId && mapOf(ws, parentId)) || ws.maps[Math.max(0, idx - 1)] || ws.maps[0];
          ws.activeMapId = next.id;
        }
        deleted = true;
        return true;
      });
      return deleted;
    },
    duplicateMap: function (mapId) {
      var newId = null;
      Store.mutate('复制导图', function (ws) {
        var src = mapOf(ws, mapId);
        if (!src) return false;
        var clone = JSON.parse(JSON.stringify(src));
        var idMap = {};
        Object.keys(clone.nodes).forEach(function (old) { idMap[old] = Core.uid('n'); });
        clone.id = Core.uid('m');
        var newNodes = {};
        Object.keys(clone.nodes).forEach(function (old) {
          var n = clone.nodes[old];
          n.id = idMap[old];
          n.children = (n.children || []).map(function (k) { return idMap[k]; }).filter(Boolean);
          delete n.linkMapId;
          if (n.linkNodeMapId) {
            if (n.linkNodeMapId === src.id) { n.linkNodeMapId = clone.id; n.linkNodeId = idMap[n.linkNodeId] || null; if (!n.linkNodeId) delete n.linkNodeMapId; }
            /* 指向其它导图的跨导图内链原样保留 */
          } else if (n.linkNodeId) {
            if (idMap[n.linkNodeId]) n.linkNodeId = idMap[n.linkNodeId]; else delete n.linkNodeId;
          }
          newNodes[n.id] = n;
        });
        clone.nodes = newNodes;
        clone.rootId = idMap[src.rootId];
        clone.title = src.title || '导图';
        var cr0 = clone.nodes[clone.rootId];
        if (cr0) { cr0.text = clone.title; delete cr0.textHtml; }
        clone.parentMapId = null; clone.parentNodeId = null;
        clone.createdAt = Date.now(); clone.updatedAt = Date.now();
        clone.relationships.forEach(function (r) { r.id = Core.uid('r'); r.from = idMap[r.from]; r.to = idMap[r.to]; });
        clone.relationships = clone.relationships.filter(function (r) { return r.from && r.to; });
        clone.summaries.forEach(function (s) { s.id = Core.uid('s'); s.parentId = idMap[s.parentId]; });
        clone.summaries = clone.summaries.filter(function (s) { return s.parentId; });
        clone.boundaries.forEach(function (b) { b.id = Core.uid('b'); b.nodeId = idMap[b.nodeId]; });
        clone.boundaries = clone.boundaries.filter(function (b) { return b.nodeId; });
        var idx = ws.maps.indexOf(src);
        ws.maps.splice(idx + 1, 0, clone);
        ws.activeMapId = clone.id;
        newId = clone.id;
        return true;
      });
      return newId;
    },

    /* ---------- 节点级操作 ---------- */
    addChild: function (mapId, parentId, text, index) {
      var newId = null;
      Store.mutate('添加子节点', function (ws) {
        var map = mapOf(ws, mapId), parent = map && map.nodes[parentId];
        if (!parent) return false;
        var node = newNode(text);
        map.nodes[node.id] = node;
        parent.collapsed = false;
        if (index == null || index < 0 || index > parent.children.length) parent.children.push(node.id);
        else parent.children.splice(index, 0, node.id);
        map.updatedAt = Date.now();
        newId = node.id;
      });
      return newId;
    },
    addSibling: function (mapId, nodeId, text) {
      var newId = null;
      Store.mutate('添加同级节点', function (ws) {
        var map = mapOf(ws, mapId);
        if (!map || !map.nodes[nodeId]) return false;
        var parent = parentOf(map, nodeId);
        var node = newNode(text);
        map.nodes[node.id] = node;
        if (!parent) { parent = map.nodes[map.rootId]; parent.collapsed = false; parent.children.push(node.id); }
        else {
          var i = parent.children.indexOf(nodeId);
          parent.children.splice(i + 1, 0, node.id);
        }
        map.updatedAt = Date.now();
        newId = node.id;
      });
      return newId;
    },
    updateNode: function (mapId, nodeId, patch, label) {
      return Store.mutate(label || '修改节点', function (ws) {
        var map = mapOf(ws, mapId), node = map && map.nodes[nodeId];
        if (!node) return false;
        Object.keys(patch).forEach(function (k) {
          if (k === 'id' || k === 'children' || k === 'table') return;
          if (patch[k] === undefined || patch[k] === null) delete node[k];
          else node[k] = patch[k];
        });
        if (Object.prototype.hasOwnProperty.call(patch, 'text')) {
          var tx = node.text == null ? '' : String(node.text).replace(/\r/g, '');
          if (!tx.replace(/[\s\u00a0\u200b-\u200d]+/g, '')) { tx = ''; delete node.textHtml; }
          node.text = tx;
        }
        if (Object.prototype.hasOwnProperty.call(patch, 'text') && !Object.prototype.hasOwnProperty.call(patch, 'textHtml')) delete node.textHtml;
        if (Object.prototype.hasOwnProperty.call(patch, 'text') && !node.table) {
          var title = oneLineTitle(node.text);
          if (nodeId === map.rootId) {
            if (title) {
              map.title = title;
              if (map.parentMapId && map.parentNodeId) {
                var pm0 = mapOf(ws, map.parentMapId), pn0 = pm0 && pm0.nodes[map.parentNodeId];
                if (pn0 && pn0.linkMapId === map.id && pn0.text !== title) { pn0.text = title; delete pn0.textHtml; pm0.updatedAt = Date.now(); }
              }
            }
          } else if (node.linkMapId && title) {
            syncChildMapTitle(ws, node, title);
          }
        }
        map.updatedAt = Date.now();
      });
    },
    deleteNodes: function (mapId, ids) {
      var removedCount = 0;
      Store.mutate('删除节点', function (ws) {
        var map = mapOf(ws, mapId);
        if (!map) return false;
        var remove = {};
        (ids || []).forEach(function (id) {
          if (id === map.rootId || !map.nodes[id]) return;
          Core.subtreeIds(map, id).forEach(function (x) { remove[x] = 1; });
        });
        if (!Object.keys(remove).length) return false;
        /* 关联了子导图的节点被删除：子导图保留为独立导图 */
        Object.keys(remove).forEach(function (id) {
          var n = map.nodes[id];
          if (n && n.linkMapId) {
            var cm = mapOf(ws, n.linkMapId);
            if (cm && cm.parentNodeId === id) { cm.parentMapId = null; cm.parentNodeId = null; }
          }
        });
        Object.keys(map.nodes).forEach(function (id) {
          if (remove[id]) return;
          var ch = map.nodes[id].children;
          var f = ch.filter(function (k) { return !remove[k]; });
          if (f.length !== ch.length) map.nodes[id].children = f;
        });
        removedCount = Object.keys(remove).length;
        Object.keys(remove).forEach(function (id) { delete map.nodes[id]; });
        Object.keys(map.nodes).forEach(function (id) {
          var nn = map.nodes[id];
          if (nn.linkNodeId && remove[nn.linkNodeId] && (!nn.linkNodeMapId || nn.linkNodeMapId === map.id)) { delete nn.linkNodeId; delete nn.linkNodeMapId; }
        });
        /* 其它导图中指向被删节点的跨导图内链一并清理 */
        ws.maps.forEach(function (om) {
          if (om.id === map.id) return;
          Object.keys(om.nodes).forEach(function (nid) {
            var on = om.nodes[nid];
            if (on.linkNodeMapId === map.id && remove[on.linkNodeId]) { delete on.linkNodeId; delete on.linkNodeMapId; om.updatedAt = Date.now(); }
          });
        });
        cleanupNodeRefs(map, remove);
        fixSummaries(map, null);
        map.updatedAt = Date.now();
        return true;
      });
      return removedCount;
    },
    /* index：移除节点后插入到 newParentId.children 的最终位置 */
    moveNode: function (mapId, id, newParentId, index) {
      return Store.mutate('移动节点', function (ws) {
        var map = mapOf(ws, mapId);
        if (!map || !map.nodes[id] || !map.nodes[newParentId]) return false;
        if (id === map.rootId) return false;
        if (newParentId === id || Core.isDescendant(map, id, newParentId)) return false;
        var op = parentOf(map, id);
        if (!op) return false;
        var oi = op.children.indexOf(id);
        if (oi >= 0) op.children.splice(oi, 1);
        var np = map.nodes[newParentId];
        var idx = (index == null || index < 0 || index > np.children.length) ? np.children.length : index;
        np.children.splice(idx, 0, id);
        np.collapsed = false;
        fixSummaries(map, op.id);
        if (newParentId !== op.id) fixSummaries(map, newParentId);
        map.updatedAt = Date.now();
        return true;
      });
    },
    /* 批量移动节点到某节点下作为子节点（自动跳过根节点 / 目标自身及其后代 / 已在目标下的节点） */
    moveNodes: function (mapId, ids, targetId, label) {
      var res = { ok: false, moved: 0, skipped: 0, reason: '' };
      Store.mutate(label || '批量移动节点', function (ws) {
        var map = mapOf(ws, mapId);
        if (!map) { res.reason = '导图不存在'; return false; }
        if (!map.nodes[targetId]) { res.reason = '目标节点不存在'; return false; }
        ids = (ids || []).filter(function (id, i, a) { return map.nodes[id] && a.indexOf(id) === i; });
        if (!ids.length) { res.reason = '请选择要移动的节点'; return false; }
        /* 只保留顶层选中节点（选中的父子同时移动时，子节点随父节点一起移动） */
        var tops = ids.filter(function (id) {
          return !ids.some(function (o) { return o !== id && Core.isDescendant(map, o, id); });
        });
        var valid = [], touched = {}, skipped = 0;
        tops.forEach(function (id) {
          if (id === map.rootId || id === targetId) { skipped++; return; }
          if (Core.isDescendant(map, id, targetId)) { skipped++; return; }
          var op = parentOf(map, id);
          if (!op) { skipped++; return; }
          if (op.id === targetId) { skipped++; return; }
          var oi = op.children.indexOf(id);
          if (oi < 0) { skipped++; return; }
          op.children.splice(oi, 1);
          touched[op.id] = 1;
          valid.push(id);
        });
        if (!valid.length) {
          res.skipped = skipped;
          res.reason = '没有可移动的节点（不能移动根节点、移动到自身或其子节点，或已在目标节点下）';
          return false;
        }
        var target = map.nodes[targetId];
        valid.forEach(function (id) { target.children.push(id); });
        target.collapsed = false;
        touched[targetId] = 1;
        Object.keys(touched).forEach(function (pid) { fixSummaries(map, pid); });
        map.updatedAt = Date.now();
        res.ok = true; res.moved = valid.length; res.skipped = skipped; res.reason = '';
        return true;
      });
      return res;
    },
    /* 批量移动节点为同一父节点下的同级节点（可指定插入位置），用于多选拖拽 */
    moveNodesToParent: function (mapId, ids, parentId, index, label) {
      var res = { ok: false, moved: 0, reason: '' };
      Store.mutate(label || '批量移动节点', function (ws) {
        var map = mapOf(ws, mapId);
        if (!map) { res.reason = '导图不存在'; return false; }
        var np = map.nodes[parentId];
        if (!np) { res.reason = '目标父节点不存在'; return false; }
        ids = (ids || []).filter(function (id, i, a) { return id !== map.rootId && map.nodes[id] && a.indexOf(id) === i; });
        if (!ids.length) { res.reason = '请选择要移动的节点'; return false; }
        var tops = ids.filter(function (id) {
          return !ids.some(function (o) { return o !== id && Core.isDescendant(map, o, id); });
        });
        var valid = [], touched = {};
        tops.forEach(function (id) {
          if (id === parentId || Core.isDescendant(map, id, parentId)) return;
          var op = parentOf(map, id);
          if (!op) return;
          var oi = op.children.indexOf(id);
          if (oi < 0) return;
          if (op.id === parentId && index != null && oi < index) index--;
          op.children.splice(oi, 1);
          touched[op.id] = 1;
          valid.push(id);
        });
        if (!valid.length) { res.reason = '没有可移动的节点'; return false; }
        var idx = (index == null || index < 0 || index > np.children.length) ? np.children.length : index;
        valid.forEach(function (id, k) { np.children.splice(idx + k, 0, id); });
        np.collapsed = false;
        touched[parentId] = 1;
        Object.keys(touched).forEach(function (pid) { if (map.nodes[pid]) fixSummaries(map, pid); });
        map.updatedAt = Date.now();
        res.ok = true; res.moved = valid.length; res.reason = '';
        return true;
      });
      return res;
    },
    reorderSibling: function (mapId, nodeId, delta) {
      return Store.mutate(delta < 0 ? '上移节点' : '下移节点', function (ws) {
        var map = mapOf(ws, mapId);
        if (!map || !map.nodes[nodeId]) return false;
        var p = parentOf(map, nodeId);
        if (!p) return false;
        var i = p.children.indexOf(nodeId), j = i + delta;
        if (j < 0 || j >= p.children.length) return false;
        p.children.splice(i, 1);
        p.children.splice(j, 0, nodeId);
        fixSummaries(map, p.id);
        map.updatedAt = Date.now();
        return true;
      });
    },
    toggleCollapse: function (mapId, nodeId, force) {
      var willCollapse = null;
      var ok = Store.mutate('折叠/展开节点', function (ws) {
        var map = mapOf(ws, mapId), n = map && map.nodes[nodeId];
        if (!n) return false;
        var nv = force == null ? !n.collapsed : !!force;
        if (!!n.collapsed === nv) return false;
        n.collapsed = nv;
        willCollapse = nv;
        map.updatedAt = Date.now();
        return true;
      });
      /* 用更准确的标题重写历史标签 */
      if (ok && S._undo.length) S._undo[S._undo.length - 1].label = willCollapse ? '折叠节点' : '展开节点';
      return ok;
    },
    setAllCollapsed: function (mapId, collapsed) {
      return Store.mutate(collapsed ? '折叠全部' : '展开全部', function (ws) {
        var map = mapOf(ws, mapId);
        if (!map) return false;
        var changed = false;
        Object.keys(map.nodes).forEach(function (id) {
          var n = map.nodes[id];
          if (collapsed && !(n.children && n.children.length)) return;
          if (!!n.collapsed !== collapsed) { n.collapsed = collapsed; changed = true; }
        });
        if (!changed) return false;
        map.updatedAt = Date.now();
        return true;
      });
    },
    expandAncestors: function (mapId, nodeId) {
      return Store.mutate('展开上级节点', function (ws) {
        var map = mapOf(ws, mapId);
        if (!map || !map.nodes[nodeId]) return false;
        var changed = false, cur = parentOf(map, nodeId), guard = 0;
        while (cur && guard++ < 1000) {
          if (cur.collapsed) { cur.collapsed = false; changed = true; }
          cur = parentOf(map, cur.id);
        }
        if (!changed) return false;
        map.updatedAt = Date.now();
        return true;
      });
    },

    /* ---------- 批注 / 附件 ---------- */
    addComment: function (mapId, nodeId, text) {
      var v = String(text == null ? '' : text).trim();
      if (!v) return null;
      var id = Core.uid('c');
      var ok = Store.mutate('添加批注', function (ws) {
        var map = mapOf(ws, mapId), n = map && map.nodes[nodeId];
        if (!n) return false;
        if (!Array.isArray(n.comments)) n.comments = [];
        n.comments.push({ id: id, author: (ws.settings && ws.settings.userName) || '我', text: v, createdAt: Date.now(), resolved: false });
        map.updatedAt = Date.now();
        return true;
      });
      return ok ? id : null;
    },
    updateComment: function (mapId, nodeId, commentId, text) {
      var v = String(text == null ? '' : text).trim();
      if (!v) return false;
      return Store.mutate('修改批注', function (ws) {
        var map = mapOf(ws, mapId), n = map && map.nodes[nodeId];
        if (!n || !Array.isArray(n.comments)) return false;
        var c = n.comments.filter(function (x) { return x.id === commentId; })[0];
        if (!c || c.text === v) return false;
        c.text = v;
        c.editedAt = Date.now();
        map.updatedAt = Date.now();
        return true;
      });
    },
    deleteComment: function (mapId, nodeId, commentId) {
      return Store.mutate('删除批注', function (ws) {
        var map = mapOf(ws, mapId), n = map && map.nodes[nodeId];
        if (!n || !Array.isArray(n.comments)) return false;
        var len = n.comments.length;
        n.comments = n.comments.filter(function (c) { return c.id !== commentId; });
        if (n.comments.length === len) return false;
        map.updatedAt = Date.now();
        return true;
      });
    },
    setCommentResolved: function (mapId, nodeId, commentId, resolved) {
      return Store.mutate(resolved ? '批注标记为已解决' : '批注重新打开', function (ws) {
        var map = mapOf(ws, mapId), n = map && map.nodes[nodeId];
        if (!n || !Array.isArray(n.comments)) return false;
        var c = n.comments.filter(function (x) { return x.id === commentId; })[0];
        if (!c || !!c.resolved === !!resolved) return false;
        c.resolved = !!resolved;
        map.updatedAt = Date.now();
        return true;
      });
    },
    addAttachment: function (mapId, nodeId, att) {
      var ok = Store.mutate('添加附件', function (ws) {
        var map = mapOf(ws, mapId), n = map && map.nodes[nodeId];
        if (!n || !att) return false;
        if (!Array.isArray(n.attachments)) n.attachments = [];
        n.attachments.push(att);
        map.updatedAt = Date.now();
        return true;
      });
      return ok;
    },
    deleteAttachment: function (mapId, nodeId, attId) {
      return Store.mutate('删除附件', function (ws) {
        var map = mapOf(ws, mapId), n = map && map.nodes[nodeId];
        if (!n || !Array.isArray(n.attachments)) return false;
        var len = n.attachments.length;
        n.attachments = n.attachments.filter(function (a) { return a.id !== attId; });
        if (n.attachments.length === len) return false;
        map.updatedAt = Date.now();
        return true;
      });
    },

    /* ---------- 概要 / 联系 / 边界 ---------- */
    addSummary: function (mapId, parentId, start, end, text) {
      var id = Core.uid('s');
      var ok = Store.mutate('添加概要', function (ws) {
        var map = mapOf(ws, mapId), p = map && map.nodes[parentId];
        if (!p || !p.children.length) return false;
        var a = Math.max(0, Math.min(start, end)), b = Math.min(p.children.length - 1, Math.max(start, end));
        map.summaries.push({ id: id, parentId: parentId, start: a, end: b, text: text || '概要' });
        map.updatedAt = Date.now();
        return true;
      });
      return ok ? id : null;
    },
    updateSummary: function (mapId, id, patch) {
      return Store.mutate('修改概要', function (ws) {
        var map = mapOf(ws, mapId);
        var s = map && map.summaries.filter(function (x) { return x.id === id; })[0];
        if (!s) return false;
        if (patch.text != null) s.text = String(patch.text);
        map.updatedAt = Date.now();
        return true;
      });
    },
    deleteSummary: function (mapId, id) {
      return Store.mutate('删除概要', function (ws) {
        var map = mapOf(ws, mapId);
        if (!map) return false;
        var len = map.summaries.length;
        map.summaries = map.summaries.filter(function (x) { return x.id !== id; });
        if (map.summaries.length === len) return false;
        map.updatedAt = Date.now();
        return true;
      });
    },
    addRelationship: function (mapId, fromId, toId, text) {
      var id = null, err = null;
      Store.mutate('添加联系', function (ws) {
        var map = mapOf(ws, mapId);
        if (!map || !map.nodes[fromId] || !map.nodes[toId]) { err = '节点不存在'; return false; }
        if (fromId === toId) { err = '不能连接节点自身'; return false; }
        var dup = map.relationships.some(function (r) { return (r.from === fromId && r.to === toId) || (r.from === toId && r.to === fromId); });
        if (dup) { err = '这两个节点之间已存在联系线'; return false; }
        id = Core.uid('r');
        map.relationships.push({ id: id, from: fromId, to: toId, text: text || '联系', color: null, dashed: true });
        map.updatedAt = Date.now();
        return true;
      });
      return { id: id, ok: !err, message: err };
    },
    updateRelationship: function (mapId, id, patch) {
      return Store.mutate('修改联系线', function (ws) {
        var map = mapOf(ws, mapId);
        var r = map && map.relationships.filter(function (x) { return x.id === id; })[0];
        if (!r) return false;
        ['text', 'color', 'dashed', 'bend'].forEach(function (k) {
          if (patch[k] !== undefined) {
            if (patch[k] === null) delete r[k]; else r[k] = patch[k];
          }
        });
        map.updatedAt = Date.now();
        return true;
      });
    },
    deleteRelationship: function (mapId, id) {
      return Store.mutate('删除联系线', function (ws) {
        var map = mapOf(ws, mapId);
        if (!map) return false;
        var len = map.relationships.length;
        map.relationships = map.relationships.filter(function (x) { return x.id !== id; });
        if (map.relationships.length === len) return false;
        map.updatedAt = Date.now();
        return true;
      });
    },
    addBoundary: function (mapId, nodeId, text, color) {
      var id = Core.uid('b');
      var ok = Store.mutate('添加边界', function (ws) {
        var map = mapOf(ws, mapId);
        if (!map || !map.nodes[nodeId]) return false;
        var exist = map.boundaries.filter(function (b) { return b.nodeId === nodeId; })[0];
        if (exist) { id = exist.id; return false; }
        map.boundaries.push({ id: id, nodeId: nodeId, text: text || '', color: color || null });
        map.updatedAt = Date.now();
        return true;
      });
      return ok ? id : null;
    },
    updateBoundary: function (mapId, id, patch) {
      return Store.mutate('修改边界', function (ws) {
        var map = mapOf(ws, mapId);
        var b = map && map.boundaries.filter(function (x) { return x.id === id; })[0];
        if (!b) return false;
        ['text', 'color'].forEach(function (k) {
          if (patch[k] !== undefined) { if (patch[k] === null) delete b[k]; else b[k] = patch[k]; }
        });
        map.updatedAt = Date.now();
        return true;
      });
    },
    deleteBoundary: function (mapId, id) {
      return Store.mutate('删除边界', function (ws) {
        var map = mapOf(ws, mapId);
        if (!map) return false;
        var len = map.boundaries.length;
        map.boundaries = map.boundaries.filter(function (x) { return x.id !== id; });
        if (map.boundaries.length === len) return false;
        map.updatedAt = Date.now();
        return true;
      });
    },

    /* 节点内链：可链接到同一导图或其它导图（跨导图）内的节点 */
    setNodeLinkNode: function (mapId, fromId, targetId, targetMapId) {
      var err = null;
      Store.mutate(targetId ? '链接到节点' : '解除节点超链接', function (ws) {
        var map = mapOf(ws, mapId);
        if (!map || !map.nodes[fromId]) { err = '节点不存在'; return false; }
        var n = map.nodes[fromId];
        if (!targetId) {
          if (!n.linkNodeId && !n.linkNodeMapId) return false;
          delete n.linkNodeId; delete n.linkNodeMapId; map.updatedAt = Date.now(); return true;
        }
        var tm = (targetMapId && targetMapId !== mapId) ? mapOf(ws, targetMapId) : map;
        if (!tm) { err = '目标导图不存在'; return false; }
        if (!tm.nodes[targetId]) { err = '目标节点不存在'; return false; }
        if (tm.id === mapId && targetId === fromId) { err = '不能链接到节点自身'; return false; }
        var newMapId = tm.id === mapId ? null : tm.id;
        if (n.linkNodeId === targetId && (n.linkNodeMapId || null) === newMapId) { err = '已经链接到该节点'; return false; }
        n.linkNodeId = targetId;
        if (newMapId) n.linkNodeMapId = newMapId; else delete n.linkNodeMapId;
        map.updatedAt = Date.now();
        return true;
      });
      return { ok: !err, message: err };
    },

    /* 导图排序：把 mapId 移到同级 beforeMapId 之前（beforeMapId=null 移到同级末尾）
       子导图顺序与其父导图中关联节点的同级顺序保持一致 */
    moveMap: function (mapId, beforeMapId) {
      var moved = false;
      Store.mutate('调整导图顺序', function (ws) {
        var m = mapOf(ws, mapId);
        if (!m || beforeMapId === mapId) return false;
        if (!m.parentMapId) {
          /* 顶层导图：直接调整 ws.maps 中顶层导图的相对顺序 */
          var roots = ws.maps.filter(function (x) { return !x.parentMapId; });
          var i = roots.indexOf(m);
          var j = beforeMapId ? roots.indexOf(mapOf(ws, beforeMapId)) : -1;
          if (i < 0 || (beforeMapId && j < 0) || i === j) return false;
          roots.splice(i, 1);
          if (beforeMapId) roots.splice(i < j ? j - 1 : j, 0, m); else roots.push(m);
          var next = roots.slice();
          ws.maps = ws.maps.map(function (x) { return x.parentMapId ? x : next.shift(); });
          m.updatedAt = Date.now();
          moved = true;
          return true;
        }
        var pm = mapOf(ws, m.parentMapId);
        if (!pm) return false;
        var srcNode = null, dstNode = null;
        Object.keys(pm.nodes).forEach(function (nid) {
          if (pm.nodes[nid].linkMapId === mapId) srcNode = pm.nodes[nid];
          if (beforeMapId && pm.nodes[nid].linkMapId === beforeMapId) dstNode = pm.nodes[nid];
        });
        if (!srcNode) return false;
        var pSrc = parentOf(pm, srcNode.id), pDst = dstNode ? parentOf(pm, dstNode.id) : pSrc;
        if (!pSrc || !pDst || pSrc.id !== pDst.id) return false;
        var from = pSrc.children.indexOf(srcNode.id);
        if (from < 0) return false;
        pSrc.children.splice(from, 1);
        var to;
        if (dstNode) { to = pSrc.children.indexOf(dstNode.id); if (to < 0) to = pSrc.children.length; } else to = pSrc.children.length;
        pSrc.children.splice(to, 0, srcNode.id);
        fixSummaries(pm, pSrc.id);
        pm.updatedAt = Date.now();
        moved = true;
        return true;
      });
      return moved;
    },
    reorderMapBy: function (mapId, delta) {
      var ws = S.workspace;
      if (!ws) return false;
      var m = mapOf(ws, mapId);
      if (!m) return false;
      var sibs;
      if (m.parentMapId && mapOf(ws, m.parentMapId)) {
        var pm = mapOf(ws, m.parentMapId), order = {};
        Core.nodeIndex(pm).order.forEach(function (nid, i) {
          var n = pm.nodes[nid];
          if (n && n.linkMapId && order[n.linkMapId] == null) order[n.linkMapId] = i;
        });
        sibs = ws.maps.filter(function (x) { return x.parentMapId === pm.id && x.id !== pm.id; });
        sibs.sort(function (a, b) {
          var ia = order[a.id] == null ? 1e9 : order[a.id], ib = order[b.id] == null ? 1e9 : order[b.id];
          if (ia !== ib) return ia - ib;
          return ws.maps.indexOf(a) - ws.maps.indexOf(b);
        });
      } else {
        sibs = ws.maps.filter(function (x) { return !x.parentMapId; });
      }
      var i = sibs.indexOf(m), j = i + delta;
      if (i < 0 || j < 0 || j >= sibs.length) return false;
      if (m.parentMapId) {
        /* 子导图：按目标同级导图在父导图节点中的位置调整节点顺序 */
        var target = sibs[j];
        return Store.moveMap(mapId, delta < 0 ? target.id : (sibs[j + 1] ? sibs[j + 1].id : null));
      }
      var before = delta < 0 ? sibs[j].id : (sibs[j + 1] ? sibs[j + 1].id : null);
      return Store.moveMap(mapId, before);
    },
    resolveNodeLink: function (map, node) { return resolveNodeLink(S.workspace, map, node); },

    /* 查找替换：scope='current'|'sub'|'all'（整个工作区/笔记本） */
    replaceText: function (scope, find, replace, opts) {
      var result = { ok: false, count: 0, nodes: 0, maps: [] };
      var f = String(find == null ? '' : find);
      if (!f) return result;
      var rep = String(replace == null ? '' : replace);
      Store.mutate('查找替换', function (ws) {
        var r = replaceWorkspaceText(ws, scope || 'current', f, rep, opts || {});
        result.ok = r.count > 0;
        result.count = r.count; result.nodes = r.nodes; result.maps = r.maps;
        return r.count > 0;
      });
      return result;
    },
    parseNodeLinkUri: parseNodeLinkUri,
    nodeLinkUri: nodeLinkUri,
    /* 从 AI / 大纲树创建新导图：tree = { text, children:[ { text, children:[] } ] } */
    createMapFromTree: function (title, tree, meta) {
      var newId = null;
      meta = meta || {};
      Store.mutate('生成导图', function (ws) {
        var id = Core.uid('m'), rid = Core.uid('n');
        var t = oneLineTitle(title) || oneLineTitle(tree && (tree.text || tree.title)) || 'AI 生成的导图';
        var nodes = {};
        var rootText = oneLineTitle(tree && (tree.text || tree.title)) || t;
        if (tree && tree.text) t = rootText;
        nodes[rid] = { id: rid, text: rootText, children: [], collapsed: false };
        function addChildren(parentId, list) {
          (list || []).forEach(function (it) {
            if (it == null) return;
            var txt = typeof it === 'string' ? it : (it.text != null ? it.text : it.title);
            txt = String(txt == null ? '' : txt).replace(/\r/g, '').trim();
            var k = Core.uid('n');
            nodes[k] = { id: k, text: txt, children: [], collapsed: false };
            nodes[parentId].children.push(k);
            var ch = it && typeof it === 'object' ? (it.children || it.c) : null;
            if (ch && ch.length) addChildren(k, ch);
          });
        }
        var roots = Array.isArray(tree) ? tree : (tree && (tree.children || tree.c)) || [];
        addChildren(rid, roots);
        ws.maps.push({
          id: id, title: rootText, rootId: rid, parentMapId: null, parentNodeId: null,
          layout: Core.LAYOUT_MAP[meta.layout] ? meta.layout : 'mindmap',
          theme: Core.THEMES[meta.theme] ? meta.theme : 'fresh',
          spacing: meta.spacing === 'compact' ? 'compact' : 'standard',
          lineStyle: { type: 'curve', width: 2.2 }, rainbow: true,
          nodes: nodes, relationships: [], summaries: [], boundaries: [],
          createdAt: Date.now(), updatedAt: Date.now()
        });
        ws.activeMapId = id;
        newId = id;
      });
      return newId;
    },

    /* ---------- 表格 ---------- */
    convertToTable: function (mapId, nodeId, rows, cols) {
      var rr = Math.max(1, Math.min(20, parseInt(rows, 10) || 3));
      var cc = Math.max(1, Math.min(20, parseInt(cols, 10) || 3));
      return Store.mutate('转换为表格', function (ws) {
        var map = mapOf(ws, mapId), n = map && map.nodes[nodeId];
        if (!n || n.table) return false;
        n.table = Core.defaultNewTable(rr, cc);
        delete n.width; delete n.height;
        map.updatedAt = Date.now();
        return true;
      });
    },
    /* 新增一个表格节点（用于粘贴外部表格） */
    addTableNode: function (mapId, parentId, table, text, label) {
      if (!table) return null;
      var id = Core.uid('n');
      var ok = Store.mutate(label || '粘贴表格', function (ws) {
        var map = mapOf(ws, mapId), p = map && map.nodes[parentId];
        if (!map || !p) return false;
        map.nodes[id] = { id: id, text: text == null ? '' : String(text), children: [], collapsed: false, table: TableOps.normalize(table) };
        p.children.push(id);
        p.collapsed = false;
        map.updatedAt = Date.now();
        return true;
      });
      return ok ? id : null;
    },
    removeTable: function (mapId, nodeId) {
      return Store.mutate('取消表格', function (ws) {
        var map = mapOf(ws, mapId), n = map && map.nodes[nodeId];
        if (!n || !n.table) return false;
        delete n.table;
        map.updatedAt = Date.now();
        return true;
      });
    },
    tableMutate: function (mapId, nodeId, label, fn) {
      return Store.mutate(label || '编辑表格', function (ws) {
        var map = mapOf(ws, mapId), n = map && map.nodes[nodeId];
        if (!n || !n.table) return false;
        var res = fn(n.table, n, map);
        if (res === false) return false;
        map.updatedAt = Date.now();
        return true;
      });
    }
  };

  /* 最近使用的字体/单元格颜色（不计入撤销历史，随工程保存） */
  Store.addRecentColor = function (color) {
    if (typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color)) return;
    var ws = Store.workspace;
    if (!ws) return;
    var c = color.toLowerCase();
    if (!ws.settings || typeof ws.settings !== 'object') ws.settings = {};
    var arr = Array.isArray(ws.settings.recentColors) ? ws.settings.recentColors.slice() : [];
    arr = arr.filter(function (x) { return String(x).toLowerCase() !== c; });
    arr.unshift(c);
    ws.settings.recentColors = arr.slice(0, 8);
    Store.persist();
  };

  /* 暴露规范化函数供导入校验使用；workspace 只读访问 */
  Store._normalizeWorkspace = normalizeWorkspace;
  Object.defineProperty(Store, 'workspace', { get: function () { return S.workspace; }, set: function (v) { S.workspace = v; }, enumerable: true });
  return Store;
})();
if (typeof window !== 'undefined') { window.Store = Store; }
