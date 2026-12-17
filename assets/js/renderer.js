/*!
 * 思图 · 画布渲染 renderer.js
 * 负责把当前导图渲染为 DOM 节点 + SVG 连线：测量 → 布局（core.js）→ 定位 → 连线 → 应用视图变换。
 */
var Renderer = (function () {
  'use strict';
  var R = { L: null, sizes: null, viewport: null, world: null, svg: null, nodesLayer: null, overlay: null, mapId: null };
  var nodeEls = {};

  function r2(n) { return Math.round(n * 100) / 100; }
  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }
  function safeColor(c, fb) {
    if (typeof c === 'string') {
      var v = c.trim();
      if (/^(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,\s%]+\)|[a-zA-Z]{3,20})$/.test(v)) return v;
    }
    return fb;
  }
  function safeAlignH(v) { return (v === 'left' || v === 'center' || v === 'right' || v === 'justify') ? v : ''; }
  function safeAlignV(v) { return (v === 'top' || v === 'middle' || v === 'bottom') ? v : ''; }
  function safeFont(v) { return (typeof v === 'string' && /^[\w\s,"'\-\.\u4e00-\u9fa5]{1,140}$/.test(v)) ? v : ''; }

  function ensure() {
    if (R.viewport) return;
    R.viewport = document.getElementById('viewport');
    R.world = document.getElementById('world');
    R.svg = document.getElementById('edge-svg');
    R.nodesLayer = document.getElementById('node-layer');
    R.overlay = document.getElementById('overlay-layer');
  }

  function badge(kind, ic, count, title) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'mm-badge';
    b.dataset.badge = kind;
    b.title = title || '';
    b.textContent = ic + (count ? ' ' + count : '');
    return b;
  }

  function buildTableEl(node, theme, ui, branchColor) {
    var t = node.table;
    var ts = (ui.tableSel && ui.tableSel.nodeId === node.id) ? ui.tableSel : null;
    var editCell = (ui.editing && ui.editing.type === 'cell' && ui.editing.nodeId === node.id) ? ui.editing : null;
    var wrap = document.createElement('div');
    wrap.className = 'mm-table-wrap';
    wrap.dataset.tableNode = node.id;
    wrap.style.setProperty('--mm-table-head', Core.headerTint(theme, branchColor));
    wrap.style.setProperty('--mm-text', theme.text);
    wrap.style.setProperty('--mm-table-border', theme.tableBorder);
    var tb = document.createElement('table');
    tb.className = 'mm-table';
    var cwArr = Array.isArray(t.colWidths) && t.colWidths.length ? t.colWidths : null;
    if (cwArr) {
      tb.classList.add('mm-table-sized');
      tb.style.tableLayout = 'fixed';
      var sumCW = 0;
      var cg = document.createElement('colgroup');
      for (var ci = 0; ci < t.cols; ci++) {
        var cwv = Number(cwArr[ci]);
        if (!(cwv >= 30 && cwv <= 2000)) cwv = 132;
        cwv = Math.round(cwv);
        sumCW += cwv;
        var colEl = document.createElement('col');
        colEl.style.width = cwv + 'px';
        cg.appendChild(colEl);
      }
      tb.style.width = sumCW + 'px';
      tb.appendChild(cg);
    }
    var rg = ts ? { r1: Math.min(ts.r1, ts.r2), r2: Math.max(ts.r1, ts.r2), c1: Math.min(ts.c1, ts.c2), c2: Math.max(ts.c1, ts.c2) } : null;
    for (var r = 0; r < t.rows; r++) {
      var tr = document.createElement('tr');
      var rhv = Array.isArray(t.rowHeights) ? Number(t.rowHeights[r]) : 0;
      if (rhv >= 24 && rhv <= 1600) tr.style.height = Math.round(rhv) + 'px';
      for (var c = 0; c < t.cols; c++) {
        var cell = t.cells[r] && t.cells[r][c];
        if (!cell || typeof cell !== 'object') continue;
        var rs = cell.rs > 1 ? cell.rs : 1, cs = cell.cs > 1 ? cell.cs : 1;
        var td = document.createElement('td');
        td.className = 'mm-td' + ((t.headerRow !== false && r === 0) ? ' mm-th' : '');
        td.dataset.r = r; td.dataset.c = c; td.dataset.node = node.id;
        if (rs > 1) td.rowSpan = rs;
        if (cs > 1) td.colSpan = cs;
        var css = [];
        var ah = safeAlignH(cell.h), av = safeAlignV(cell.v);
        if (ah) css.push('text-align:' + ah);
        if (av) css.push('vertical-align:' + av);
        if (cell.bg) css.push('background:' + safeColor(cell.bg, 'transparent'));
        if (cell.color) css.push('color:' + safeColor(cell.color, 'inherit'));
        if (css.length) td.style.cssText = css.join(';');
        if (rg && !(r + rs - 1 < rg.r1 || r > rg.r2 || c + cs - 1 < rg.c1 || c > rg.c2)) td.classList.add('mm-sel');
        if (editCell && editCell.r === r && editCell.c === c) td.classList.add('mm-editing-cell');
        var cd = document.createElement('div');
        var editingThisCell = !!(editCell && editCell.r === r && editCell.c === c);
        cd.className = 'mm-cell-text' + (cell.md && !editingThisCell ? ' mm-md' : '');
        cd.dataset.r = r; cd.dataset.c = c; cd.dataset.node = node.id;
        if (editingThisCell && cell.md) cd.textContent = cell.text || '';
        else if (cell.md) cd.innerHTML = Core.renderMarkdown(cell.text || '');
        else if (cell.html) cd.innerHTML = Core.sanitizeRich(cell.html); else cd.textContent = cell.text || '';
        var c2 = [];
        if (cell.bold === true) c2.push('font-weight:700');
        else if (cell.bold === false) c2.push('font-weight:400');
        if (cell.italic) c2.push('font-style:italic');
        if (cell.underline) c2.push('text-decoration:underline');
        if (cell.fontSize) { var fsz = Number(cell.fontSize); if (fsz >= 6 && fsz <= 96) c2.push('font-size:' + fsz + 'px'); }
        if (cell.fontFamily) { var ffm = safeFont(cell.fontFamily); if (ffm) c2.push('font-family:' + ffm); }
        if (c2.length) cd.style.cssText = c2.join(';');
        td.appendChild(cd);
        /* 单元格图片 / 附件角标：绝对定位，不撑大单元格 */
        if (cell.attachments && cell.attachments.length) {
          var ex = document.createElement('div');
          ex.className = 'mm-cell-extras';
          cell.attachments.slice(0, 4).forEach(function (att) {
            var eb = document.createElement('button');
            eb.type = 'button';
            eb.className = 'mm-cell-extra';
            eb.dataset.cellExtra = '1';
            eb.dataset.node = node.id;
            eb.dataset.r = r; eb.dataset.c = c; eb.dataset.att = att.id || '';
            eb.title = (att.kind === 'image' ? '图片：' : '附件：') + (att.name || '') + '（点击打开 / 下载）';
            eb.textContent = att.kind === 'image' ? '🖼' : '📎';
            ex.appendChild(eb);
          });
          if (cell.attachments.length > 4) {
            var more = document.createElement('button');
            more.type = 'button';
            more.className = 'mm-cell-extra';
            more.dataset.cellExtra = '1';
            more.dataset.more = '1';
            more.dataset.node = node.id;
            more.dataset.r = r; more.dataset.c = c;
            more.title = '查看该单元格全部 ' + cell.attachments.length + ' 个图片/附件';
            more.textContent = '+' + (cell.attachments.length - 4);
            ex.appendChild(more);
          }
          td.appendChild(ex);
        }
        tr.appendChild(td);
      }
      tb.appendChild(tr);
    }
    wrap.appendChild(tb);
    return wrap;
  }

  function buildNodeEl(map, id, idx, theme, ui) {
    var node = map.nodes[id];
    var depth = idx.depthOf[id], bIdx = idx.branchOf[id];
    var palette = theme.palette;
    var branchColor = palette[((bIdx % palette.length) + palette.length) % palette.length];
    var st = Core.resolveNodeStyle(node, { depth: depth, branchColor: branchColor, theme: theme, compact: map.spacing === 'compact' });
    var el = document.createElement('div');
    el.className = 'mm-node' + (node.table ? ' mm-table-node' : '') + (map.spacing === 'compact' ? ' mm-compact' : '');
    if (ui.selection && ui.selection.indexOf(id) >= 0) el.classList.add('mm-selected');
    if (ui.editing && ui.editing.type === 'node' && ui.editing.id === id) el.classList.add('mm-editing');
    if (ui.search && ui.search.matches && ui.search.matches.indexOf(id) >= 0) {
      el.classList.add(ui.search.current === id ? 'mm-search-cur' : 'mm-search-hit');
    }
    el.dataset.id = id;
    el.dataset.dir = 'right';
    el.style.cssText = Core.nodeStyleCss(st);
    var isEditingThis = !!(ui.editing && ui.editing.type === 'node' && ui.editing.id === id);

    if (node.table) {
      var capHasText = !!(node.text && String(node.text).replace(/[\s\u00a0\u200b-\u200d]+/g, '')) || !!node.textHtml;
      if (capHasText || isEditingThis) {
        var cap = document.createElement('div');
        cap.className = 'mm-node-caption' + (node.md && !isEditingThis ? ' mm-md' : '');
        if (isEditingThis && node.md) cap.textContent = node.text || '';
        else if (node.md) cap.innerHTML = Core.renderMarkdown(node.text || '');
        else if (node.textHtml) cap.innerHTML = Core.sanitizeRich(node.textHtml);
        else cap.textContent = node.text || '';
        if (depth === 0) cap.style.textAlign = 'center';
        el.appendChild(cap);
      }
      el.appendChild(buildTableEl(node, theme, ui, branchColor));
      if (id !== map.rootId) {
        var gh = document.createElement('button');
        gh.type = 'button';
        gh.className = 'mm-drag-handle';
        gh.dataset.dragHandle = id;
        gh.title = '按住拖动表格节点（拖到其他节点上可调整层级）';
        gh.innerHTML = '<svg width="8" height="14" viewBox="0 0 8 14" fill="currentColor" aria-hidden="true"><circle cx="2" cy="2" r="1.4"/><circle cx="6" cy="2" r="1.4"/><circle cx="2" cy="7" r="1.4"/><circle cx="6" cy="7" r="1.4"/><circle cx="2" cy="12" r="1.4"/><circle cx="6" cy="12" r="1.4"/></svg>';
        el.appendChild(gh);
      }
    } else {
      var txt = document.createElement('div');
      txt.className = 'mm-node-text' + (node.md && !isEditingThis ? ' mm-md' : '');
      if (isEditingThis && node.md) txt.textContent = node.text || '';
      else if (node.md) txt.innerHTML = Core.renderMarkdown(node.text || '');
      else if (node.textHtml) txt.innerHTML = Core.sanitizeRich(node.textHtml);
      else txt.textContent = node.text || '';
      el.appendChild(txt);
    }
    if (node.markers && node.markers.length) {
      var mk = document.createElement('div');
      mk.className = 'mm-markers';
      node.markers.forEach(function (mid) {
        var m = Core.MARKER_MAP[mid];
        if (!m) return;
        var sp = document.createElement('span');
        sp.className = 'mm-marker';
        sp.textContent = m.icon;
        sp.title = m.name;
        mk.appendChild(sp);
      });
      if (mk.children.length) el.appendChild(mk);
    }
    var linkInfo = node.linkNodeId ? Store.resolveNodeLink(map, node) : null;
    var hasBadges = (node.note && String(node.note).trim()) || (node.comments && node.comments.length) || (node.attachments && node.attachments.length) || node.image || node.hyperlink || linkInfo || node.linkMapId;
    if (hasBadges) {
      var bg = document.createElement('div');
      bg.className = 'mm-badges';
      if (node.note && String(node.note).trim()) bg.appendChild(badge('note', '📝', '', '备注'));
      if (node.comments && node.comments.length) bg.appendChild(badge('comments', '💬', String(node.comments.length), '批注（点击打开批注窗口）'));
      if (node.attachments && node.attachments.length) bg.appendChild(badge('attachments', '📎', String(node.attachments.length), '附件'));
      if (node.image) bg.appendChild(badge('image', '🖼', '', '点击预览图片' + (node.image.name ? '：' + node.image.name : '')));
      if (node.hyperlink) bg.appendChild(badge('link', '🔗', '', '打开链接：' + node.hyperlink));
      if (linkInfo) {
        var cross = linkInfo.mapId !== map.id;
        var lb = badge('nodeLink', '↪', '', (cross ? '跳转到《' + linkInfo.mapTitle + '》的节点：' : '跳转到节点：') + Core.truncate((linkInfo.text || '未命名').replace(/\s+/g, ' '), 24));
        if (cross) lb.dataset.linkMap = linkInfo.mapId;
        bg.appendChild(lb);
      }
      if (node.linkMapId) {
        var lm = Store.mapById(node.linkMapId);
        var lmTitle = lm ? lm.title : '子导图';
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'mm-drill-chip';
        chip.dataset.drill = node.linkMapId;
        chip.title = '点击下钻进入子导图《' + lmTitle + '》';
        chip.textContent = '↘ 下钻 · ' + Core.truncate(lmTitle, 18);
        bg.appendChild(chip);
      }
      if (bg.children.length) el.appendChild(bg);
    }
    /* 节点宽高拖拽手柄（表格节点的宽高拖拽会同步调整表格整体宽高） */
    var rzw = document.createElement('div');
    rzw.className = 'mm-node-rz mm-node-rz-w';
    rzw.dataset.node = id;
    rzw.title = node.table ? '拖动调整节点宽度（同步调整表格整体宽度与最后一列宽度）' : '拖动调整节点宽度';
    el.appendChild(rzw);
    var rzh = document.createElement('div');
    rzh.className = 'mm-node-rz mm-node-rz-h';
    rzh.dataset.node = id;
    rzh.title = node.table ? '拖动调整节点高度（同步调整表格整体高度与最后一行高度）' : '拖动调整节点高度';
    el.appendChild(rzh);
    return el;
  }

  /* ============================== 主渲染 ============================== */
  /* 为表格节点添加可拖拽的列宽 / 行高手柄（仅编辑器；SVG/PNG 导出时会移除）
     包含最后一列右边 / 最后一行下边手柄：拖动它们同时调整该列/行与表格整体宽高。 */
  function attachTableRizers(map) {
    if (!map || !R.nodesLayer) return;
    R.nodesLayer.querySelectorAll('.mm-node[data-id]').forEach(function (nodeEl) {
      var nid = nodeEl.dataset.id;
      var node = map.nodes[nid];
      if (!node || !node.table) return;
      var wrap = nodeEl.querySelector('.mm-table-wrap');
      var tb = wrap && wrap.querySelector('table.mm-table');
      if (!wrap || !tb) return;
      wrap.querySelectorAll('.mm-table-rz-col, .mm-table-rz-row, .mm-table-rz-seg').forEach(function (x) { x.parentNode.removeChild(x); });
      var t = node.table;
      var wr = wrap.getBoundingClientRect();
      var z = (App.ui && App.ui.zoom) ? App.ui.zoom : 1;
      if (!(z > 0.01)) z = 1;
      var tds = Array.prototype.slice.call(tb.querySelectorAll('td.mm-td'));
      var boundaryX = {};
      var boundaryY = {};
      tds.forEach(function (td) {
        var c = Number(td.dataset.c), r = Number(td.dataset.r);
        var cs = td.colSpan || 1, rs = td.rowSpan || 1;
        var rr = td.getBoundingClientRect();
        if (c >= 0 && c + cs - 1 < t.cols) {
          var xr = (rr.right - wr.left) / z;
          if (boundaryX[c + cs - 1] == null) boundaryX[c + cs - 1] = xr;
        }
        if (r >= 0 && r + rs - 1 < t.rows) {
          var yb = (rr.bottom - wr.top) / z;
          if (boundaryY[r + rs - 1] == null) boundaryY[r + rs - 1] = yb;
        }
      });
      /* 最后一列右边 / 最后一行下边：表格整体宽高（取表格与包裹层较大值） */
      var tableRight = (tb.getBoundingClientRect().right - wr.left) / z;
      var tableBottom = (tb.getBoundingClientRect().bottom - wr.top) / z;
      boundaryX[t.cols - 1] = Math.max(boundaryX[t.cols - 1] || 0, Math.round(wr.width / z), tableRight);
      boundaryY[t.rows - 1] = Math.max(boundaryY[t.rows - 1] || 0, Math.round(wr.height / z), tableBottom);
      for (var c0 = 0; c0 < t.cols; c0++) {
        if (boundaryX[c0] == null) boundaryX[c0] = Math.round((wr.width / z) * (c0 + 1) / t.cols);
      }
      for (var r0 = 0; r0 < t.rows; r0++) {
        if (boundaryY[r0] == null) boundaryY[r0] = Math.round((wr.height / z) * (r0 + 1) / t.rows);
      }
      function colEdgeX(c) { return c === 0 ? 0 : boundaryX[c - 1]; }
      function rowEdgeY(r) { return r === 0 ? 0 : boundaryY[r - 1]; }
      /* 竖直边界（列宽手柄）：只在没有跨列合并的行范围内生成，避免合并单元格里出现参照线/边框 */
      for (var c = 0; c < t.cols; c++) {
        var isLastC = c === t.cols - 1;
        var segStart = null, segEnd = null;
        function flushCol() {
          if (segStart == null) return;
          var top = rowEdgeY(segStart), bot = boundaryY[segEnd];
          var h = document.createElement('div');
          h.className = 'mm-table-rz-col' + (isLastC ? ' mm-table-rz-outer' : '');
          h.dataset.node = nid; h.dataset.c = String(c);
          h.dataset.rowStart = String(segStart); h.dataset.rowEnd = String(segEnd);
          h.title = isLastC ? '拖动调整表格整体宽度与最后一列宽度（节点宽高同步变化）' : '拖动调整第 ' + (c + 1) + ' 列宽度';
          h.style.left = Math.round(boundaryX[c]) + 'px';
          h.style.top = Math.round(top) + 'px';
          h.style.height = Math.max(1, Math.round(bot - top)) + 'px';
          wrap.appendChild(h);
          segStart = segEnd = null;
        }
        for (var rr0 = 0; rr0 < t.rows; rr0++) {
          var real = false;
          if (isLastC) real = true;
          else {
            var anc = TableOps.anchorAt(t, rr0, c);
            if (anc && anc.cell) {
              var acs = Math.max(1, parseInt(anc.cell.cs, 10) || 1);
              real = (anc.c + acs - 1) === c;
            }
          }
          if (real) {
            if (segStart == null) segStart = rr0;
            segEnd = rr0;
          } else flushCol();
        }
        flushCol();
      }
      /* 水平边界（行高手柄）：只在没有跨行合并的列范围内生成 */
      for (var r = 0; r < t.rows; r++) {
        var isLastR = r === t.rows - 1;
        var segS = null, segE = null;
        function flushRow() {
          if (segS == null) return;
          var left = colEdgeX(segS), right = boundaryX[segE];
          var hr = document.createElement('div');
          hr.className = 'mm-table-rz-row' + (isLastR ? ' mm-table-rz-outer' : '');
          hr.dataset.node = nid; hr.dataset.r = String(r);
          hr.dataset.colStart = String(segS); hr.dataset.colEnd = String(segE);
          hr.title = isLastR ? '拖动调整表格整体高度与最后一行高度（节点宽高同步变化）' : '拖动调整第 ' + (r + 1) + ' 行高度';
          hr.style.left = Math.round(left) + 'px';
          hr.style.width = Math.max(1, Math.round(right - left)) + 'px';
          hr.style.top = Math.round(boundaryY[r]) + 'px';
          wrap.appendChild(hr);
          segS = segE = null;
        }
        for (var cc0 = 0; cc0 < t.cols; cc0++) {
          var realR = false;
          if (isLastR) realR = true;
          else {
            var ancR = TableOps.anchorAt(t, r, cc0);
            if (ancR && ancR.cell) {
              var ars = Math.max(1, parseInt(ancR.cell.rs, 10) || 1);
              realR = (ancR.r + ars - 1) === r;
            }
          }
          if (realR) {
            if (segS == null) segS = cc0;
            segE = cc0;
          } else flushRow();
        }
        flushRow();
      }
    });
  }

  R.render = function () {
    ensure();
    var map = Store.currentMap();
    if (!map) return;
    var ui = App.ui;
    var theme = Core.THEMES[map.theme] || Core.THEMES.fresh;
    var opts = Core.buildLayoutOpts(map);

    /* 画布背景 & CSS 变量 */
    var bg = Core.canvasBgCss(theme, map);
    var vp = R.viewport;
    vp.style.backgroundColor = bg.backgroundColor;
    vp.style.backgroundImage = bg.backgroundImage;
    vp.style.backgroundSize = bg.backgroundSize;
    vp.style.backgroundPosition = bg.backgroundPosition;
    [
      ['--mm-text', theme.text], ['--mm-muted', theme.muted], ['--mm-table-border', theme.tableBorder],
      ['--mm-accent', theme.accent], ['--mm-accent-text', theme.accentText || '#ffffff'],
      ['--mm-label-bg', theme.dark ? theme.cardBg : '#ffffff'], ['--mm-label-color', theme.text],
      ['--mm-bg', theme.dark ? theme.cardBg : '#ffffff'],
      ['--mm-font', '"Microsoft YaHei","PingFang SC","Hiragino Sans GB","Segoe UI",system-ui,sans-serif']
    ].forEach(function (p) { vp.style.setProperty(p[0], p[1]); });

    var idx = Core.nodeIndex(map);
    var visible = [];
    (function walk(id) {
      if (!map.nodes[id]) return;
      visible.push(id);
      if (map.nodes[id].collapsed) return;
      map.nodes[id].children.forEach(walk);
    })(map.rootId);

    /* 1. 构建节点 DOM */
    nodeEls = {};
    var frag = document.createDocumentFragment();
    visible.forEach(function (id) {
      var el = buildNodeEl(map, id, idx, theme, ui);
      nodeEls[id] = el;
      frag.appendChild(el);
    });
    clear(R.nodesLayer);
    R.nodesLayer.appendChild(frag);
    attachTableRizers(map);

    /* 2. 测量节点尺寸 */
    var sizes = {};
    visible.forEach(function (id) {
      sizes[id] = { w: Math.ceil(nodeEls[id].offsetWidth), h: Math.ceil(nodeEls[id].offsetHeight) };
    });

    /* 3. 概要 / 联系 / 边界 标签（概要尺寸参与布局） */
    clear(R.overlay);
    var sumEls = {}, relEls = {}, bndEls = {};
    (map.summaries || []).forEach(function (s) {
      if (!map.nodes[s.parentId]) return;
      var parentBranch = idx.branchOf[s.parentId];
      var pLen = (map.nodes[s.parentId].children || []).length;
      var cIdx = parentBranch < 0 ? Math.min(s.start, Math.max(0, pLen - 1)) : parentBranch;
      var color = theme.palette[((cIdx % theme.palette.length) + theme.palette.length) % theme.palette.length];
      var el = document.createElement('div');
      el.className = 'mm-summary-label' + (ui.summaryId === s.id ? ' mm-selected' : '');
      el.textContent = s.text || '概要';
      el.dataset.kind = 'summary';
      el.dataset.id = s.id;
      el.style.setProperty('--mm-branch', color);
      el.style.visibility = 'hidden';
      R.overlay.appendChild(el);
      sumEls[s.id] = el;
    });
    Object.keys(sumEls).forEach(function (sid) {
      var e = sumEls[sid];
      sizes['sum_' + sid] = { w: Math.ceil(e.offsetWidth), h: Math.ceil(e.offsetHeight) };
    });
    (map.relationships || []).forEach(function (r) {
      var el = document.createElement('div');
      el.className = 'mm-rel-label' + (ui.relId === r.id ? ' mm-selected' : '');
      el.textContent = r.text || '联系';
      el.dataset.kind = 'rel';
      el.dataset.id = r.id;
      el.style.visibility = 'hidden';
      R.overlay.appendChild(el);
      relEls[r.id] = el;
    });
    (map.boundaries || []).forEach(function (b) {
      var el = document.createElement('div');
      el.className = 'mm-bound-label';
      el.textContent = b.text || '';
      el.dataset.kind = 'bound';
      el.dataset.id = b.id;
      el.style.visibility = 'hidden';
      R.overlay.appendChild(el);
      bndEls[b.id] = el;
    });

    /* 4. 计算布局 */
    var L = Core.computeLayout(map, sizes, opts);
    R.L = L;
    R.sizes = sizes;
    R.mapId = map.id;

    /* 5. 定位节点、折叠按钮 */
    visible.forEach(function (id) {
      var p = L.positions[id], el = nodeEls[id];
      if (!p || !el) { if (el) el.style.display = 'none'; return; }
      el.style.transform = 'translate(' + r2(p.x) + 'px,' + r2(p.y) + 'px)';
      el.dataset.dir = p.dir;
      if (p.hasKids) {
        var side = p.dir === 'none' ? 'right' : p.dir;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mm-toggle';
        btn.dataset.toggle = id;
        btn.dataset.pos = side;
        btn.textContent = p.collapsed ? (p.desc > 99 ? '99+' : String(p.desc)) : '−';
        btn.title = p.collapsed ? ('展开 ' + p.desc + ' 个下级节点') : '折叠子节点';
        el.appendChild(btn);
      }
    });

    /* 6. 概要标签 */
    var activeSum = {};
    L.summaries.forEach(function (s) {
      activeSum[s.id] = 1;
      var el = sumEls[s.id];
      if (!el) return;
      el.style.visibility = 'visible';
      el.style.transform = 'translate(' + r2(s.x) + 'px,' + r2(s.y) + 'px)';
      el.style.setProperty('--mm-branch', s.color);
    });
    Object.keys(sumEls).forEach(function (sid) { if (!activeSum[sid] && sumEls[sid].parentNode) sumEls[sid].parentNode.removeChild(sumEls[sid]); });

    /* 7. 联系线标签 & 边界标签 */
    L.relationships.forEach(function (r) {
      var el = relEls[r.id];
      if (!el) return;
      el.style.visibility = 'visible';
      el.style.left = r2(r.lx) + 'px';
      el.style.top = r2(r.ly) + 'px';
      el.style.setProperty('--mm-branch', safeColor(r.color, '#64748B'));
      el.style.borderStyle = r.dashed ? 'dashed' : 'solid';
    });
    L.boundaries.forEach(function (b) {
      var el = bndEls[b.id];
      if (!el) return;
      if (!b.text) { if (el.parentNode) el.parentNode.removeChild(el); return; }
      el.style.visibility = 'visible';
      el.style.transform = 'translate(' + r2(b.x + 10) + 'px,' + r2(b.y + 4) + 'px)';
      el.style.setProperty('--mm-branch', safeColor(b.color, '#888888'));
    });

    /* 8. SVG 连线层 */
    var b = L.bounds, pad = 30;
    var vx = b.x - pad, vy = b.y - pad, vw = b.w + pad * 2, vh = b.h + pad * 2;
    R.svg.setAttribute('viewBox', vx + ' ' + vy + ' ' + vw + ' ' + vh);
    R.svg.style.left = vx + 'px';
    R.svg.style.top = vy + 'px';
    R.svg.style.width = vw + 'px';
    R.svg.style.height = vh + 'px';
    var s = [];
    L.boundaries.forEach(function (bd) {
      var c = safeColor(bd.color, '#888888');
      s.push('<rect x="' + r2(bd.x) + '" y="' + r2(bd.y) + '" width="' + r2(bd.w) + '" height="' + r2(bd.h) + '" rx="16" fill="' + (Core.hexToRgb(c) ? (theme.dark ? Core.alpha(c, 0.12) : Core.alpha(c, 0.06)) : 'none') + '" stroke="' + c + '" stroke-width="1.5" stroke-dasharray="7 5"/>');
    });
    L.edges.forEach(function (e) {
      s.push('<path d="' + e.d + '" fill="none" stroke="' + safeColor(e.color, '#94A3B8') + '" stroke-width="' + (Number(e.width) || 2) + '" stroke-linecap="round"/>');
    });
    L.summaries.forEach(function (sm) {
      s.push('<path d="' + sm.bracket + '" fill="none" stroke="' + safeColor(sm.color, '#888888') + '" stroke-width="2" stroke-linecap="round"/>');
    });
    L.relationships.forEach(function (rl) {
      var c = safeColor(rl.color, '#64748B');
      s.push('<path d="' + rl.d + '" fill="none" stroke="' + c + '" stroke-width="' + (rl.width || 1.8) + '" stroke-linecap="round"' + (rl.dashed ? ' stroke-dasharray="6 5"' : '') + '/>');
      s.push('<polygon points="' + rl.arrow + '" fill="' + c + '"/>');
    });
    R.svg.innerHTML = s.join('');

    /* 9. 应用视图 */
    R.applyView();
    if (typeof App.afterRender === 'function') App.afterRender();
  };

  /* ============================== 视图变换 ============================== */
  R.applyView = function () {
    ensure();
    if (!App.ui) return;
    var ui = App.ui;
    R.world.style.transform = 'translate(' + r2(ui.pan.x) + 'px,' + r2(ui.pan.y) + 'px) scale(' + (Math.round(ui.zoom * 1000) / 1000) + ')';
    var zl = document.getElementById('zoom-label');
    if (zl) zl.textContent = Math.round(ui.zoom * 100) + '%';
    if (typeof App.onViewChanged === 'function') App.onViewChanged();
  };

  R.fitView = function () {
    ensure();
    if (!R.L) return;
    var rect = R.viewport.getBoundingClientRect();
    var vw = rect.width, vh = rect.height;
    if (vw < 20 || vh < 20) return;
    var b = R.L.bounds;
    var padX = 30, padY = 30;
    var z = Math.min((vw - padX * 2) / b.w, (vh - padY * 2) / b.h);
    z = Core.clamp(z, 0.2, 1.0);
    if (!isFinite(z) || z <= 0) z = 1;
    App.ui.zoom = z;
    App.ui.pan.x = Math.round(vw / 2 - (b.x + b.w / 2) * z);
    App.ui.pan.y = Math.round(vh / 2 - (b.y + b.h / 2) * z);
    R.applyView();
  };

  R.zoomAt = function (clientX, clientY, factor) {
    ensure();
    var ui = App.ui, z0 = ui.zoom;
    var z1 = Core.clamp(Math.round(z0 * factor * 1000) / 1000, 0.2, 2.5);
    if (Math.abs(z1 - z0) < 1e-6) return;
    var rect = R.viewport.getBoundingClientRect();
    var cx, cy;
    if (clientX == null) { cx = rect.width / 2; cy = rect.height / 2; }
    else { cx = clientX - rect.left; cy = clientY - rect.top; }
    ui.pan.x = cx - (cx - ui.pan.x) * (z1 / z0);
    ui.pan.y = cy - (cy - ui.pan.y) * (z1 / z0);
    ui.zoom = z1;
    R.applyView();
  };

  R.screenToWorld = function (clientX, clientY) {
    ensure();
    var rect = R.viewport.getBoundingClientRect();
    var ui = App.ui;
    return { x: (clientX - rect.left - ui.pan.x) / ui.zoom, y: (clientY - rect.top - ui.pan.y) / ui.zoom };
  };
  R.worldToClient = function (x, y) {
    ensure();
    var rect = R.viewport.getBoundingClientRect();
    var ui = App.ui;
    return { x: rect.left + ui.pan.x + x * ui.zoom, y: rect.top + ui.pan.y + y * ui.zoom };
  };
  R.centerOn = function (wx, wy) {
    ensure();
    var rect = R.viewport.getBoundingClientRect();
    var ui = App.ui;
    ui.pan.x = rect.width / 2 - wx * ui.zoom;
    ui.pan.y = rect.height / 2 - wy * ui.zoom;
    R.applyView();
  };
  R.centerOnNode = function (id) {
    if (!R.L) return;
    var p = R.L.positions[id];
    if (!p) return;
    R.centerOn(p.x + p.w / 2, p.y + p.h / 2);
  };
  /* 聚焦到节点并设置可读缩放（默认 90%）；opts.zoom 可指定比例；节点过大时自动缩小以完整可见 */
  R.focusNode = function (id, opts) {
    if (!R.L) return false;
    var p = R.L.positions[id];
    if (!p) return false;
    opts = opts || {};
    var rect = R.viewport ? R.viewport.getBoundingClientRect() : { width: 1200, height: 700 };
    var z = Number(opts.zoom) > 0 ? Number(opts.zoom) : 0.9;
    z = Core.clamp(z, 0.2, 2.5);
    if (opts.contain !== false && rect.width > 40 && rect.height > 40) {
      var fit = Math.min((rect.width - 120) / Math.max(1, p.w), (rect.height - 120) / Math.max(1, p.h));
      if (fit < z) z = Math.max(0.25, fit);
    }
    App.ui.zoom = Math.round(z * 1000) / 1000;
    App.ui.pan.x = Math.round(rect.width / 2 - (p.x + p.w / 2) * App.ui.zoom);
    App.ui.pan.y = Math.round(rect.height / 2 - (p.y + p.h / 2) * App.ui.zoom);
    R.applyView();
    return true;
  };
  R.nodeEl = function (id) { return nodeEls[id] || null; };
  R.nodeScreenRect = function (id) {
    var p = R.L && R.L.positions[id];
    if (!p) return null;
    var a = R.worldToClient(p.x, p.y), b = R.worldToClient(p.x + p.w, p.y + p.h);
    return { left: a.x, top: a.y, width: b.x - a.x, height: b.y - a.y, cx: (a.x + b.x) / 2, bottom: b.y };
  };
  /* 屏幕坐标命中可见节点（用于拖拽落点判断），margin 为世界坐标容差 */
  R.hitNode = function (clientX, clientY, margin) {
    if (!R.L) return null;
    var w = R.screenToWorld(clientX, clientY);
    var m = margin || 0;
    var best = null, bestArea = Infinity;
    var pos = R.L.positions;
    Object.keys(pos).forEach(function (id) {
      var p = pos[id];
      if (w.x >= p.x - m && w.x <= p.x + p.w + m && w.y >= p.y - m && w.y <= p.y + p.h + m) {
        var area = p.w * p.h;
        if (area < bestArea) { bestArea = area; best = id; }
      }
    });
    return best;
  };
  R.refreshPanel = R.applyView; // 兼容占位

  return R;
})();
