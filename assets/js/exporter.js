/*!
 * 思图 · 导出 exporter.js
 *  - 交互式网页（单文件 HTML）：内嵌 Core + viewer 运行时 + 数据（可折叠/展开、下钻/上钻、查看批注附件）
 *  - PNG / SVG（把当前画布克隆后内联共享 CSS，用 foreignObject 渲染）
 *  - Markdown 大纲
 */
var Exporter = (function () {
  'use strict';

  /* ============================== 数据裁剪 ============================== */
  function buildExportData(opts) {
    opts = opts || {};
    var ws = Store.workspace, cur = Store.currentMap();
    var scope = opts.scope === 'current' ? 'current' : 'all';
    var maps;
    if (scope === 'all') {
      maps = ws.maps;
    } else {
      var ids = [cur.id], seen = {};
      seen[cur.id] = 1;
      if (opts.includeChildren !== false) {
        var queue = [cur.id];
        while (queue.length) {
          var mid = queue.shift();
          ws.maps.forEach(function (m) {
            if (m.parentMapId === mid && !seen[m.id]) { seen[m.id] = 1; ids.push(m.id); queue.push(m.id); }
          });
        }
      }
      maps = ws.maps.filter(function (m) { return ids.indexOf(m.id) >= 0; });
    }
    var inc = {};
    maps.forEach(function (m) { inc[m.id] = 1; });
    var incIds = maps.map(function (m) { return m.id; });
    var outMaps = maps.map(function (m) {
      var mm = JSON.parse(JSON.stringify(m));
      Object.keys(mm.nodes).forEach(function (nid) {
        var n = mm.nodes[nid];
        if (opts.notes === false) delete n.note;
        if (opts.comments === false) delete n.comments;
        if (opts.attachments === false) delete n.attachments;
        if (n.linkMapId && !inc[n.linkMapId]) delete n.linkMapId;
      });
      if (mm.parentMapId && !inc[mm.parentMapId]) { mm.parentMapId = null; mm.parentNodeId = null; }
      /* 记录时间等杂项不需要？保留兼容 */
      return mm;
    });
    /* 仅当前导图且不带子导图时，取消其它导图；openNodeId 只在当前导图中选中单节点时定位 */
    var openNodeId = null;
    if (App.ui.selection && App.ui.selection.length === 1 && cur.nodes[App.ui.selection[0]]) openNodeId = App.ui.selection[0];
    return {
      title: ws.name + (scope === 'current' ? ' · ' + cur.title : ' · 交互导图'),
      options: { scope: scope, notes: opts.notes !== false, comments: opts.comments !== false, attachments: opts.attachments !== false },
      workspace: {
        name: ws.name, activeMapId: cur.id, openNodeId: openNodeId, settings: ws.settings || {},
        maps: outMaps, mapCount: outMaps.length, exportedAt: Date.now()
      }
    };
  }

  function safeInline(src) { return String(src).replace(/<\/script/gi, '<\\/script'); }

  function buildViewerHTML(data) {
    var coreSrc = safeInline(createMMCore.toString());
    var viewerSrc = safeInline(createViewerRuntime.toString());
    var json = JSON.stringify(data)
      .replace(/</g, '\\u003c')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    return '<!DOCTYPE html>\n<html lang="zh-CN">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n<title>' + Core.esc(data.title) + ' · 思图</title>\n<style>html,body{margin:0;padding:0;height:100%;background:#EEF1F6;}</style>\n</head>\n<body>\n<div id="mmv-root"></div>\n<script>window.__MM_DATA__ = ' + json + ';</script>\n<script>\n(function(){\nvar Core = (' + coreSrc + ')();\nvar createViewerRuntime = ' + viewerSrc + ';\ncreateViewerRuntime()(Core, window.__MM_DATA__);\n})();\n</script>\n</body>\n</html>\n';
  }

  function exportHTML(opts) {
    try {
      var data = buildExportData(opts || {});
      var html = buildViewerHTML(data);
      var ws = Store.workspace, cur = Store.currentMap();
      var name;
      if ((opts && opts.scope) === 'current') {
        var hasKids = ws.maps.some(function (m) { return m.parentMapId === cur.id; });
        name = ws.name + '-' + cur.title + ((opts.includeChildren !== false && hasKids) ? '-含子导图' : '') + '.html';
      } else name = ws.name + '-全部导图.html';
      var fname = App.safeFilename(name);
      App.downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), fname);
      UI.toast('已导出网页文件：' + fname + '（双击用浏览器打开）', 'success', 3200);
      return true;
    } catch (e) {
      console.error(e);
      UI.toast('导出网页失败：' + (e && e.message ? e.message : e), 'error', 3200);
      return false;
    }
  }

  /* ============================== 导出对话框 ============================== */
  function exportHTMLDialog() {
    if (App.ui.editing) App.commitActiveEdit();
    var map = Store.currentMap();
    if (!map) return;
    var ws = Store.workspace;
    var kids = ws.maps.filter(function (m) { return m.parentMapId === map.id; }).length;
    var st = { scope: 'all', includeChildren: true, notes: true, comments: true, attachments: true };
    var body = UI.el('div');

    body.appendChild(UI.el('div', { class: 'form-row' }, [
      UI.el('label', { text: '导出范围' })
    ]));
    var rowScope = UI.el('div', { class: 'radio-row' });
    function radioCard(val, title, desc) {
      var lab = UI.el('label', { class: 'radio-card' + (st.scope === val ? ' active' : '') });
      var inp = UI.el('input', { type: 'radio', name: 'exp-scope', value: val, checked: st.scope === val });
      lab.appendChild(inp);
      lab.appendChild(UI.el('div', {}, [UI.el('b', { text: title }), UI.el('span', { text: desc })]));
      inp.addEventListener('change', function () {
        st.scope = val;
        Array.prototype.forEach.call(rowScope.querySelectorAll('.radio-card'), function (x) { x.classList.toggle('active', x === lab); });
        childRow.style.display = (val === 'current') ? '' : 'none';
        scopeTip.textContent = val === 'all'
          ? '将导出全部 ' + ws.maps.length + ' 张导图：网页内可通过节点「下钻」标签、面包屑「上钻」和右上角列表自由切换。'
          : ('仅导出当前导图《' + map.title + '》' + (kids ? '，可勾选一并带上它下钻关联的 ' + kids + ' 张子导图。' : '（当前导图没有下钻子导图）。'));
        fnameTip.textContent = '文件名：' + previewName();
      });
      rowScope.appendChild(lab);
      return lab;
    }
    radioCard('all', '整个工作区（推荐）', '导出全部 ' + ws.maps.length + ' 张导图，保留完整下钻关系与切换');
    radioCard('current', '仅当前导图', '只导出《' + Core.truncate(map.title, 18) + '》');
    body.appendChild(rowScope);

    var childRow = UI.el('label', { class: 'check-row', style: { display: 'none', marginLeft: '4px' } });
    var chkChild = UI.el('input', { type: 'checkbox', checked: true });
    chkChild.addEventListener('change', function () { st.includeChildren = chkChild.checked; fnameTip.textContent = '文件名：' + previewName(); });
    childRow.appendChild(chkChild);
    childRow.appendChild(UI.el('span', { text: '包含通过「下钻」关联的子导图' + (kids ? '（' + kids + ' 张）' : '') }));
    body.appendChild(childRow);

    body.appendChild(UI.el('div', { class: 'form-row', style: { marginTop: '14px', marginBottom: '4px' } }, [
      UI.el('label', { text: '附加内容' })
    ]));
    var optRow = UI.el('div', { style: { display: 'flex', gap: '14px', flexWrap: 'wrap', marginLeft: '4px' } });
    [['notes', '备注 📝'], ['comments', '批注 💬'], ['attachments', '附件 📎']].forEach(function (it) {
      var lab = UI.el('label', { class: 'check-row', style: { margin: '0' } });
      var ck = UI.el('input', { type: 'checkbox', checked: true });
      ck.addEventListener('change', function () { st[it[0]] = ck.checked; });
      lab.appendChild(ck);
      lab.appendChild(UI.el('span', { text: it[1] }));
      optRow.appendChild(lab);
    });
    body.appendChild(optRow);
    body.appendChild(UI.el('div', { class: 'small-note', style: { marginTop: '5px', marginLeft: '4px' }, text: '备注、批注、附件会随网页一起嵌入；附件按原文件嵌入，体积较大时网页文件也会变大。' }));

    var scopeTip = UI.el('div', { class: 'export-tip', style: { marginTop: '12px' }, text: '将导出全部 ' + ws.maps.length + ' 张导图：网页内可通过节点「下钻」标签、面包屑「上钻」和右上角列表自由切换。' });
    body.appendChild(scopeTip);
    body.appendChild(UI.el('div', { class: 'export-tip', style: { marginTop: '8px', background: '#F7F8FB', borderColor: '#E8EBF2', color: '#4B5563' }, text: '导出的网页是单个 HTML 文件，离线双击即可打开：支持折叠 / 展开节点（− 与数字按钮、展开全部、折叠全部）、下钻 / 上钻、导图切换、平移缩放，以及点击节点查看备注、批注、附件与超链接。' }));

    function previewName() {
      var ws2 = Store.workspace, cur = Store.currentMap();
      var name;
      if (st.scope === 'all') name = ws2.name + '-全部导图.html';
      else name = ws2.name + '-' + cur.title + ((st.includeChildren && kids) ? '-含子导图' : '') + '.html';
      return App.safeFilename(name);
    }
    var fnameTip = UI.el('div', { class: 'small-note', style: { marginTop: '8px', fontFamily: 'Consolas, monospace' }, text: '文件名：' + previewName() });
    body.appendChild(fnameTip);

    UI.modal({
      title: '导出网页（HTML）', width: 540, body: body, maskClose: false,
      buttons: [
        { text: '取消', onClick: function (a) { a.close(); } },
        { text: '导出网页', kind: 'primary', onClick: function (a) {
            var ok = exportHTML({
              scope: st.scope, includeChildren: st.includeChildren,
              notes: st.notes, comments: st.comments, attachments: st.attachments
            });
            a.close();
          } }
      ]
    });
  }

  /* ============================== SVG / PNG ============================== */
  function escAttr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }

  /* 生成内嵌在 SVG 里的交互运行时：点击节点上的 − / 数字按钮可折叠/展开节点，
     在浏览器中直接打开导出的 .svg 即可交互；作为 <img> 或插入 Word 等时为静态全展开图。 */
  function buildSvgRuntime(map, sizes) {
    var mm = {
      id: map.id, rootId: map.rootId, layout: map.layout, spacing: map.spacing, theme: map.theme,
      rainbow: map.rainbow, lineStyle: map.lineStyle || { type: 'curve', width: 2.2 },
      summaries: (map.summaries || []).map(function (s) { return { id: s.id, parentId: s.parentId, start: s.start, end: s.end, text: s.text || '' }; }),
      relationships: (map.relationships || []).map(function (r) { return { id: r.id, from: r.from, to: r.to, color: r.color || null, dashed: r.dashed, text: r.text || '', bend: r.bend }; }),
      boundaries: (map.boundaries || []).map(function (b) { return { id: b.id, nodeId: b.nodeId, text: b.text || '', color: b.color || null }; }),
      nodes: {}
    };
    Object.keys(map.nodes).forEach(function (id) {
      var n = map.nodes[id];
      mm.nodes[id] = { id: id, children: (n.children || []).slice(), collapsed: false, lineColor: n.lineColor || null, dir: n.dir || null };
    });
    var sz = {};
    Object.keys(sizes || {}).forEach(function (k) { if (sizes[k] && sizes[k].w && sizes[k].h) sz[k] = { w: sizes[k].w, h: sizes[k].h }; });
    var dataJson = JSON.stringify({ map: mm, sizes: sz }).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    var coreSrc = safeInline(createMMCore.toString());
    var js = [
      '(function(){',
      'var DATA = ' + dataJson + ';',
      'var C = (' + coreSrc + ')();',
      'var map = DATA.map, sizes = DATA.sizes, opts = C.buildLayoutOpts(map);',
      'function qsa(sel){ return Array.prototype.slice.call(document.querySelectorAll(sel)); }',
      'var svgEl = document.querySelector("svg.mm-svg");',
      'var nodeEls = {}, sumEls = {}, relEls = {}, bndEls = {};',
      'qsa(".mm-node[data-id]").forEach(function(el){ nodeEls[el.dataset.id] = el; });',
      'qsa(".mm-summary-label[data-id]").forEach(function(el){ sumEls[el.dataset.id] = el; });',
      'qsa(".mm-rel-label[data-id]").forEach(function(el){ relEls[el.dataset.id] = el; });',
      'qsa(".mm-bound-label[data-id]").forEach(function(el){ bndEls[el.dataset.id] = el; });',
      'function col(c, fb){ return (typeof c === "string" && /^(#[0-9a-fA-F]{3,8}|rgba?\\([0-9.,\\s%]+\\)|[a-zA-Z]{3,20})$/.test(c.trim())) ? c : fb; }',
      'function render(){',
      '  var L = C.computeLayout(map, sizes, opts);',
      '  Object.keys(nodeEls).forEach(function(id){',
      '    var el = nodeEls[id], p = L.positions[id];',
      '    if(!p){ el.style.display = "none"; return; }',
      '    el.style.display = "";',
      '    el.style.transform = "translate(" + p.x + "px," + p.y + "px)";',
      '    el.dataset.dir = p.dir;',
      '    var btn = el.querySelector(".mm-toggle");',
      '    if(btn){ btn.textContent = p.collapsed ? (p.desc > 99 ? "99+" : String(p.desc)) : "−"; btn.title = p.collapsed ? ("展开 " + p.desc + " 个下级节点") : "折叠子节点"; btn.dataset.pos = p.dir === "none" ? "right" : p.dir; }',
      '  });',
      '  var activeSum = {};',
      '  L.summaries.forEach(function(s){ activeSum[s.id] = 1; var el = sumEls[s.id]; if(!el) return; el.style.visibility = "visible"; el.style.transform = "translate(" + s.x + "px," + s.y + "px)"; el.style.setProperty("--mm-branch", s.color); });',
      '  Object.keys(sumEls).forEach(function(id){ if(!activeSum[id]) sumEls[id].style.visibility = "hidden"; });',
      '  var activeRel = {};',
      '  L.relationships.forEach(function(r){ activeRel[r.id] = 1; var el = relEls[r.id]; if(!el) return; el.style.visibility = "visible"; el.style.left = r.lx + "px"; el.style.top = r.ly + "px"; el.style.setProperty("--mm-branch", col(r.color, "#64748B")); el.style.borderStyle = r.dashed ? "dashed" : "solid"; });',
      '  Object.keys(relEls).forEach(function(id){ if(!activeRel[id]) relEls[id].style.visibility = "hidden"; });',
      '  var activeBnd = {};',
      '  L.boundaries.forEach(function(b){ activeBnd[b.id] = 1; var el = bndEls[b.id]; if(!el) return; if(!b.text){ el.style.visibility = "hidden"; return; } el.style.visibility = "visible"; el.style.transform = "translate(" + (b.x + 10) + "px," + (b.y + 4) + "px)"; el.style.setProperty("--mm-branch", col(b.color, "#888888")); });',
      '  Object.keys(bndEls).forEach(function(id){ if(!activeBnd[id]) bndEls[id].style.visibility = "hidden"; });',
      '  var s = [];',
      "  L.boundaries.forEach(function(b){ var c = col(b.color, \"#888888\"); var fill = (C.hexToRgb && C.hexToRgb(c)) ? C.alpha(c, 0.06) : \"none\"; s.push('<rect x=\"' + b.x + '\" y=\"' + b.y + '\" width=\"' + b.w + '\" height=\"' + b.h + '\" rx=\"16\" fill=\"' + fill + '\" stroke=\"' + c + '\" stroke-width=\"1.5\" stroke-dasharray=\"7 5\"/>'); });",
      "  L.edges.forEach(function(e){ s.push('<path d=\"' + e.d + '\" fill=\"none\" stroke=\"' + col(e.color, \"#94A3B8\") + '\" stroke-width=\"' + (Number(e.width) || 2) + '\" stroke-linecap=\"round\"/>'); });",
      "  L.summaries.forEach(function(sm){ s.push('<path d=\"' + sm.bracket + '\" fill=\"none\" stroke=\"' + col(sm.color, \"#888888\") + '\" stroke-width=\"2\" stroke-linecap=\"round\"/>'); });",
      "  L.relationships.forEach(function(rl){ var c = col(rl.color, \"#64748B\"); s.push('<path d=\"' + rl.d + '\" fill=\"none\" stroke=\"' + c + '\" stroke-width=\"' + (rl.width || 1.8) + '\" stroke-linecap=\"round\"' + (rl.dashed ? ' stroke-dasharray=\"6 5\"' : '') + '/>'); s.push('<polygon points=\"' + rl.arrow + '\" fill=\"' + c + '\"/>'); });",
      '  if(svgEl) svgEl.innerHTML = s.join("");',
      '}',
      'document.addEventListener("click", function(ev){',
      '  var t = ev.target; var btn = t && t.closest ? t.closest(".mm-toggle") : null;',
      '  if(!btn) return;',
      '  ev.preventDefault(); ev.stopPropagation();',
      '  var id = btn.dataset.toggle; if(!map.nodes[id]) return;',
      '  map.nodes[id].collapsed = !map.nodes[id].collapsed;',
      '  render();',
      '});',
      'document.addEventListener("keydown", function(ev){ if(ev.key === "0"){ render(); } });',
      'render();',
      '})();'
    ].join('\n');
    js = js.replace(/<\/script/gi, '<\\/script');
    return '<script type="text/javascript"><![CDATA[\n' + js.split(']]>').join(']]]]><![CDATA[>') + '\n]]></script>';
  }

  function buildExportSVGString(interactive) {
    var map = Store.currentMap();
    if (!map) return null;
    /* 交互式 SVG：导出前临时全部展开，保证折叠后仍可再次展开全部节点；导出完成后恢复原状态 */
    var savedCollapsed = null, changed = false;
    if (interactive) {
      savedCollapsed = {};
      Object.keys(map.nodes).forEach(function (id) {
        savedCollapsed[id] = !!map.nodes[id].collapsed;
        if (map.nodes[id].collapsed) { map.nodes[id].collapsed = false; changed = true; }
      });
      if (changed) { try { Renderer.render(); } catch (e) { /* ignore */ } }
    }
    try {
      var L = Renderer.L;
      if (!L || !L.bounds) return null;
      var theme = Core.THEMES[map.theme] || Core.THEMES.fresh;
      var world = document.getElementById('world');
      var b = L.bounds, pad = 36;
      var x0 = b.x - pad, y0 = b.y - pad;
      var W = Math.max(1, Math.ceil(b.w + pad * 2)), H = Math.max(1, Math.ceil(b.h + pad * 2));
      var sizesSnap = JSON.parse(JSON.stringify(Renderer.sizes || {}));
      var clone = world.cloneNode(true);
      Array.prototype.forEach.call(clone.querySelectorAll('.mm-table-rz-col, .mm-table-rz-row, .mm-node-rz'), function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
      if (!interactive) Array.prototype.forEach.call(clone.querySelectorAll('.mm-toggle'), function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
      Array.prototype.forEach.call(clone.querySelectorAll('*'), function (n) {
        if (n.classList) n.classList.remove('mm-selected', 'mm-editing', 'mm-search-hit', 'mm-search-cur', 'mm-drop-child', 'mm-dragging', 'mm-sel', 'mm-editing-cell');
        n.removeAttribute('contenteditable');
        n.removeAttribute('spellcheck');
        n.removeAttribute('id');
      });
      clone.removeAttribute('id');
      /* 导出的 SVG 以图片方式渲染时，foreignObject 里的嵌套 <svg> 不认 CSS left/top，
         因此用 HTML div 包裹连线层并按世界坐标定位 */
      var edgeSvg = clone.querySelector('svg.mm-svg');
      if (edgeSvg) {
        var sLeft = edgeSvg.style.left || '0px', sTop = edgeSvg.style.top || '0px';
        var sW = parseFloat(edgeSvg.style.width) || 1, sH = parseFloat(edgeSvg.style.height) || 1;
        var svgWrap = document.createElement('div');
        svgWrap.setAttribute('style', 'position:absolute;left:' + sLeft + ';top:' + sTop + ';width:' + sW + 'px;height:' + sH + 'px;pointer-events:none;');
        edgeSvg.setAttribute('width', sW);
        edgeSvg.setAttribute('height', sH);
        edgeSvg.setAttribute('style', 'position:static;display:block;overflow:visible;');
        edgeSvg.parentNode.insertBefore(svgWrap, edgeSvg);
        svgWrap.appendChild(edgeSvg);
      }
      var bg = Core.canvasBgCss(theme, map);
      var vars = Core.themeVars(theme);
      clone.setAttribute('style', 'position:absolute;left:0;top:0;transform:translate(' + (-x0) + 'px,' + (-y0) + 'px);overflow:visible;' + vars + ';');
      var inner = new XMLSerializer().serializeToString(clone);
      var wrapStyle = 'position:relative;overflow:hidden;width:' + W + 'px;height:' + H + 'px;' +
        'background-color:' + bg.backgroundColor + ';background-image:' + bg.backgroundImage + ';background-size:' + bg.backgroundSize + ';background-position:' + bg.backgroundPosition + ';' +
        vars + ';font-family:"Microsoft YaHei","PingFang SC","Hiragino Sans GB","Segoe UI",system-ui,sans-serif;';
      var css = Core.CSS;
      var runtime = interactive ? buildSvgRuntime(map, sizesSnap) : '';
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' +
        '<foreignObject x="0" y="0" width="' + W + '" height="' + H + '">' +
        '<div xmlns="http://www.w3.org/1999/xhtml" style="' + escAttr(wrapStyle) + '">' +
        '<style type="text/css"><![CDATA[' + css + ']]></style>' +
        inner +
        '</div></foreignObject>' + runtime + '</svg>';
      return { svg: svg, W: W, H: H, interactive: !!interactive };
    } finally {
      if (interactive && savedCollapsed && changed) {
        Object.keys(savedCollapsed).forEach(function (id) { if (map.nodes[id]) map.nodes[id].collapsed = savedCollapsed[id]; });
        try { Renderer.render(); } catch (e) { /* ignore */ }
      }
    }
  }

  function exportSVG() {
    if (App.ui.editing) App.commitActiveEdit();
    try {
      var r = buildExportSVGString(true);
      if (!r) { UI.toast('当前没有可导出的导图', 'warn'); return; }
      var ws = Store.workspace, map = Store.currentMap();
      App.downloadBlob(new Blob([r.svg], { type: 'image/svg+xml;charset=utf-8' }), App.safeFilename(ws.name + '-' + map.title) + '.svg');
      UI.toast('已导出可交互 SVG：在浏览器中打开后点击节点上的 − / 数字按钮可折叠或展开节点（插入文档时为静态全展开图）', 'success', 3600);
    } catch (e) {
      console.error(e);
      UI.toast('导出 SVG 失败：' + (e && e.message ? e.message : e), 'error', 3200);
    }
  }

  function exportPNG() {
    if (App.ui.editing) App.commitActiveEdit();
    var r;
    try { r = buildExportSVGString(false); } catch (e) { console.error(e); UI.toast('生成图像失败：' + e.message, 'error', 3000); return; }
    if (!r) { UI.toast('当前没有可导出的导图', 'warn'); return; }
    var maxSide = Math.max(r.W, r.H);
    var scale = Math.min(2, Math.max(1, 8000 / maxSide));
    var ws = Store.workspace, map = Store.currentMap();
    var fname = App.safeFilename(ws.name + '-' + map.title) + '.png';
    /* 注意：必须用 data URL 载入（blob URL 在 file:// 页面下会把画布标记为受污染，toBlob 报 SecurityError） */
    var url;
    try { url = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(r.svg))); }
    catch (e2) { UI.toast('PNG 导出失败：图像数据编码失败，请改用「矢量图（SVG）」', 'error', 3200); return; }
    var img = new Image();
    img.onload = function () {
      try {
        var cv = document.createElement('canvas');
        cv.width = Math.round(r.W * scale);
        cv.height = Math.round(r.H * scale);
        var ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0, cv.width, cv.height);
        cv.toBlob(function (png) {
          if (!png) { UI.toast('PNG 导出失败：编码未成功，可改用「矢量图（SVG）」', 'error', 3200); return; }
          App.downloadBlob(png, fname);
          UI.toast('已导出 PNG 图片（' + cv.width + ' × ' + cv.height + '）', 'success', 2400);
        }, 'image/png');
      } catch (e) {
        console.error(e);
        UI.toast('PNG 导出失败：' + e.message + '。可改用「矢量图（SVG）」导出', 'error', 3600);
      }
    };
    img.onerror = function () {
      UI.toast('PNG 导出失败：浏览器无法渲染当前导图，请改用「矢量图（SVG）」', 'error', 3600);
    };
    img.src = url;
  }

  /* ============================== 纯 SVG 静态导出（通用兼容） ==============================
     不使用 foreignObject / HTML / 脚本：节点、连线、表格、概要、联系线、边界全部用基础 SVG 图元绘制，
     当前编辑状态（含折叠）直接输出，图片查看器、手机相册、Office 等都能正常显示。 */
  function buildStaticSVGString() {
    var map = Store.currentMap();
    if (!map || !Renderer.L || !Renderer.L.bounds) return null;
    var L = Renderer.L;
    var theme = Core.THEMES[map.theme] || Core.THEMES.fresh;
    var z = (App.ui && App.ui.zoom) ? App.ui.zoom : 1;
    if (!(z > 0.01)) z = 1;
    var b = L.bounds, pad = 36;
    var x0 = b.x - pad, y0 = b.y - pad;
    var W = Math.max(1, Math.ceil(b.w + pad * 2)), H = Math.max(1, Math.ceil(b.h + pad * 2));
    function n(v) { var x = Number(v); if (!isFinite(x)) x = 0; return Math.round(x * 10) / 10; }
    function E(t) { return Core.esc(t == null ? '' : String(t)); }
    function A(t) { return escAttr(t == null ? '' : String(t)); }
    function safeFill(c, fb) {
      if (typeof c !== 'string') return fb;
      var v = c.trim();
      if (!v || v === 'transparent' || /^rgba?\([^)]*,\s*0(?:\.0+)?\s*\)$/.test(v)) return 'none';
      if (/^(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,\s%]+\)|[a-zA-Z]{3,20})$/.test(v)) return v;
      return fb;
    }
    var mctx = document.createElement('canvas').getContext('2d');
    function fontOf(cs) {
      if (!cs) return { size: 14, family: 'Microsoft YaHei, PingFang SC, sans-serif', weight: '400', style: 'normal', color: '#1F2937', lh: 21 };
      var size = parseFloat(cs.fontSize) || 14;
      var lh = parseFloat(cs.lineHeight);
      if (!(lh > 0)) lh = size * 1.45;
      return { size: size, family: cs.fontFamily || 'Microsoft YaHei, sans-serif', weight: cs.fontWeight || '400', style: cs.fontStyle || 'normal', color: cs.color || '#1F2937', lh: lh };
    }
    function fontStr(f) { return (f.style && f.style !== 'normal' ? f.style + ' ' : '') + (f.weight ? f.weight + ' ' : '') + f.size + 'px ' + f.family; }
    function wrapText(text, f, maxW) {
      mctx.font = fontStr(f);
      var out = [];
      String(text == null ? '' : text).replace(/\r/g, '').split('\n').forEach(function (para) {
        if (para === '') { out.push(''); return; }
        var line = '';
        for (var i = 0; i < para.length; i++) {
          var ch = para.charAt(i);
          var test = line + ch;
          if (line && mctx.measureText(test).width > maxW) { out.push(line); line = ch; }
          else line = test;
        }
        out.push(line);
      });
      while (out.length > 1 && out[out.length - 1] === '') out.pop();
      return out;
    }
    function textEl(x, y, str, f, anchor) {
      if (str === '' || str == null) return '';
      return '<text x="' + n(x) + '" y="' + n(y) + '" font-family="' + A(f.family) + '" font-size="' + n(f.size) + '" font-weight="' + A(f.weight) + '"' +
        (f.style && f.style !== 'normal' ? ' font-style="' + A(f.style) + '"' : '') + ' fill="' + A(f.color) + '"' +
        (anchor && anchor !== 'start' ? ' text-anchor="' + anchor + '"' : '') + ' xml:space="preserve">' + E(str) + '</text>';
    }
    function drawBlock(str, rect, f, align) {
      var out = '', step = f.lh || f.size * 1.45;
      /* +3px 容差：画布 measureText 与 DOM 排版在字体字重上可能有细微差异，避免末尾字被误换行 */
      var lines = wrapText(str, f, Math.max(8, rect.w + 3));
      var anchor = align === 'center' ? 'middle' : (align === 'right' ? 'end' : 'start');
      var tx = align === 'center' ? rect.x + rect.w / 2 : (align === 'right' ? rect.x + rect.w : rect.x);
      for (var i = 0; i < lines.length; i++) {
        var ty = rect.y + step * i + step / 2 + f.size * 0.34;
        out += textEl(tx, ty, lines[i], f, anchor);
      }
      return out;
    }
    function relRect(child, host) {
      if (!child || !host) return null;
      var cr = child.getBoundingClientRect(), hr = host.getBoundingClientRect();
      return { x: (cr.left - hr.left) / z, y: (cr.top - hr.top) / z, w: cr.width / z, h: cr.height / z };
    }
    function htmlToText(html) {
      if (!html) return '';
      var host = document.createElement('div');
      host.innerHTML = Core.sanitizeRich(String(html));
      function conv(node) {
        var out = '';
        Array.prototype.forEach.call(node.childNodes, function (nd) {
          if (nd.nodeType === 3) out += nd.nodeValue;
          else if (nd.nodeType === 1) {
            var tg = nd.tagName ? nd.tagName.toUpperCase() : '';
            if (tg === 'BR') out += '\n';
            else if (tg === 'UL') {
              Array.prototype.forEach.call(nd.children, function (li) {
                if (li.tagName && li.tagName.toUpperCase() === 'LI') out += '• ' + conv(li).trim() + '\n';
              });
            } else if (tg === 'OL') {
              var idx = 1;
              Array.prototype.forEach.call(nd.children, function (li) {
                if (li.tagName && li.tagName.toUpperCase() === 'LI') out += (idx++) + '. ' + conv(li).trim() + '\n';
              });
            } else if (tg === 'DIV' || tg === 'P') out += conv(nd) + '\n';
            else out += conv(nd);
          }
        });
        return out;
      }
      return conv(host).replace(/\n+$/g, '').replace(/^\n+/g, '');
    }
    function pill(x, y, w, h, label, fill, stroke, color, fs) {
      var r = Math.min(h / 2, 8);
      var f = { size: fs || 9.5, family: '"Microsoft YaHei","PingFang SC",sans-serif', weight: '600', style: 'normal', color: color || '#374151', lh: h };
      var out = '<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) + '" rx="' + n(r) + '" fill="' + A(fill) + '" stroke="' + A(stroke) + '" stroke-width="1"/>';
      mctx.font = f.weight + ' ' + f.size + 'px ' + f.family;
      var txt = String(label || '');
      while (txt.length > 1 && mctx.measureText(txt).width > Math.max(6, w - 5)) txt = txt.slice(0, -1);
      out += textEl(x + w / 2, y + h / 2 + f.size * 0.36, txt, f, 'middle');
      return out;
    }

    var body = [];
    /* 背景 */
    var bgColor = (map.bgColor || theme.canvas || '#F5F6FA');
    var pat = map.pattern != null ? map.pattern : theme.pattern;
    var patColor = theme.patternColor || '#D5DAE9';
    var defs = '';
    var bgRect = '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="' + A(bgColor) + '"/>';
    if (pat === 'dots') {
      defs += '<pattern id="mm-bg-dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.25" fill="' + A(patColor) + '"/></pattern>';
      bgRect += '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="url(#mm-bg-dots)"/>';
    } else if (pat === 'grid') {
      defs += '<pattern id="mm-bg-grid" width="26" height="26" patternUnits="userSpaceOnUse"><path d="M26 0H0V26" fill="none" stroke="' + A(patColor) + '" stroke-width="1"/></pattern>';
      bgRect += '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="url(#mm-bg-grid)"/>';
    }

    var g = [];
    /* 边界 */
    (L.boundaries || []).forEach(function (bd) {
      var c = safeFill(bd.color, theme.palette[0]);
      var fill = c !== 'none' && Core.hexToRgb(c) ? (theme.dark ? Core.alpha(c, 0.12) : Core.alpha(c, 0.06)) : 'none';
      g.push('<rect x="' + n(bd.x) + '" y="' + n(bd.y) + '" width="' + n(bd.w) + '" height="' + n(bd.h) + '" rx="16" fill="' + A(fill) + '" stroke="' + A(c) + '" stroke-width="1.5" stroke-dasharray="7 5"/>');
    });
    /* 连线 */
    (L.edges || []).forEach(function (e) {
      g.push('<path d="' + e.d + '" fill="none" stroke="' + A(safeFill(e.color, '#94A3B8')) + '" stroke-width="' + n(Number(e.width) || 2) + '" stroke-linecap="round"/>');
    });
    /* 概要括号 */
    (L.summaries || []).forEach(function (sm) {
      g.push('<path d="' + sm.bracket + '" fill="none" stroke="' + A(safeFill(sm.color, '#888888')) + '" stroke-width="2" stroke-linecap="round"/>');
    });
    /* 联系线 */
    (L.relationships || []).forEach(function (rl) {
      var c = safeFill(rl.color, '#64748B');
      g.push('<path d="' + rl.d + '" fill="none" stroke="' + A(c) + '" stroke-width="' + n(rl.width || 1.8) + '" stroke-linecap="round"' + (rl.dashed ? ' stroke-dasharray="6 5"' : '') + '/>');
      g.push('<polygon points="' + rl.arrow + '" fill="' + A(c) + '"/>');
    });

    /* 节点 */
    var labelBg = theme.dark ? (theme.cardBg || '#1E2533') : '#ffffff';
    var labelColor = theme.text || '#1F2937';
    var nodeCache = {};
    (L.order || []).forEach(function (id) {
      var p = L.positions[id], node = map.nodes[id];
      if (!p || !node) return;
      var el = Renderer.nodeEl(id);
      var cs = el ? getComputedStyle(el) : null;
      var fill = cs ? safeFill(cs.backgroundColor, 'none') : '#ffffff';
      var rad = 8, bwT = 0, bwR = 0, bwB = 0, bwL = 0, bcTop = '#94A3B8', bcR = '#94A3B8', bcB = '#94A3B8', bcL = '#94A3B8';
      if (cs) {
        var rv = parseFloat(cs.borderTopLeftRadius);
        if (isFinite(rv)) rad = Math.min(rv, Math.min(p.w, p.h) / 2);
        bwT = parseFloat(cs.borderTopWidth) || 0; bwR = parseFloat(cs.borderRightWidth) || 0;
        bwB = parseFloat(cs.borderBottomWidth) || 0; bwL = parseFloat(cs.borderLeftWidth) || 0;
        bcTop = cs.borderTopColor || bcTop; bcR = cs.borderRightColor || bcR; bcB = cs.borderBottomColor || bcB; bcL = cs.borderLeftColor || bcL;
      }
      var s = '';
      if (fill !== 'none') s += '<rect x="' + n(p.x) + '" y="' + n(p.y) + '" width="' + n(p.w) + '" height="' + n(p.h) + '" rx="' + n(rad) + '" fill="' + A(fill) + '"/>';
      if (bwT > 0 || bwR > 0 || bwB > 0 || bwL > 0) {
        if (bwT > 0 && Math.abs(bwT - bwR) < 0.01 && Math.abs(bwT - bwB) < 0.01 && Math.abs(bwT - bwL) < 0.01) {
          s += '<rect x="' + n(p.x + bwT / 2) + '" y="' + n(p.y + bwT / 2) + '" width="' + n(Math.max(0, p.w - bwT)) + '" height="' + n(Math.max(0, p.h - bwT)) + '" rx="' + n(Math.max(0, rad - bwT / 2)) + '" fill="none" stroke="' + A(bcTop) + '" stroke-width="' + n(bwT) + '"/>';
        } else {
          if (bwT > 0) s += '<line x1="' + n(p.x + rad) + '" y1="' + n(p.y + bwT / 2) + '" x2="' + n(p.x + p.w - rad) + '" y2="' + n(p.y + bwT / 2) + '" stroke="' + A(bcTop) + '" stroke-width="' + n(bwT) + '"/>';
          if (bwB > 0) s += '<line x1="' + n(p.x + rad) + '" y1="' + n(p.y + p.h - bwB / 2) + '" x2="' + n(p.x + p.w - rad) + '" y2="' + n(p.y + p.h - bwB / 2) + '" stroke="' + A(bcB) + '" stroke-width="' + n(bwB) + '"/>';
          if (bwL > 0) s += '<line x1="' + n(p.x + bwL / 2) + '" y1="' + n(p.y + rad) + '" x2="' + n(p.x + bwL / 2) + '" y2="' + n(p.y + p.h - rad) + '" stroke="' + A(bcL) + '" stroke-width="' + n(bwL) + '"/>';
          if (bwR > 0) s += '<line x1="' + n(p.x + p.w - bwR / 2) + '" y1="' + n(p.y + rad) + '" x2="' + n(p.x + p.w - bwR / 2) + '" y2="' + n(p.y + p.h - rad) + '" stroke="' + A(bcR) + '" stroke-width="' + n(bwR) + '"/>';
        }
      }
      if (node.table) {
        /* 表格节点：标题 + 单元格 */
        if (el) {
          var cap = el.querySelector('.mm-node-caption');
          if (cap) {
            var cr = relRect(cap, el);
            if (cr) {
              var ccs = getComputedStyle(cap);
              var cf = fontOf(ccs);
              var cpL = parseFloat(ccs.paddingLeft) || 0, cpR = parseFloat(ccs.paddingRight) || 0, cpT = parseFloat(ccs.paddingTop) || 0, cpB = parseFloat(ccs.paddingBottom) || 0;
              var cAlign = ccs.textAlign === 'center' ? 'center' : ((ccs.textAlign === 'right' || ccs.textAlign === 'end') ? 'right' : 'left');
              var capTxt = node.md ? (cap.innerText || cap.textContent || '') : (node.text || cap.textContent || '');
              s += drawBlock(capTxt, { x: p.x + cr.x + cpL, y: p.y + cr.y + cpT, w: Math.max(8, cr.w - cpL - cpR), h: Math.max(8, cr.h - cpT - cpB) }, cf, cAlign);
            }
          }
          var tb = el.querySelector('table.mm-table');
          if (tb) {
            var tdList = tb.querySelectorAll('td.mm-td');
            var firstTd = tdList.length ? tdList[0] : null;
            var firstCs = firstTd ? getComputedStyle(firstTd) : null;
            var borderCol = firstCs ? (firstCs.borderTopColor || theme.tableBorder) : (theme.tableBorder || '#DDE3EE');
            var t = node.table;
            Array.prototype.forEach.call(tdList, function (td) {
              var rr = relRect(td, el);
              if (!rr) return;
              var x = p.x + rr.x, y = p.y + rr.y, w = rr.w, h = rr.h;
              var tcs = getComputedStyle(td);
              var cellBg = safeFill(tcs.backgroundColor, 'none');
              if (cellBg === 'none') cellBg = fill !== 'none' ? fill : '#ffffff';
              s += '<rect x="' + n(x + 0.5) + '" y="' + n(y + 0.5) + '" width="' + n(Math.max(0, w - 1)) + '" height="' + n(Math.max(0, h - 1)) + '" fill="' + A(cellBg) + '" stroke="' + A(borderCol) + '" stroke-width="1"/>';
              var rIdx = Number(td.dataset.r), cIdx = Number(td.dataset.c);
              var cell = t.cells[rIdx] && t.cells[rIdx][cIdx];
              var cel = td.querySelector('.mm-cell-text');
              if (cel && cell) {
                var txt = cell.md ? String((cel.innerText || cel.textContent || cell.text || '')).replace(/\r/g, '').replace(/^\n+|\n+$/g, '')
                  : (cell.html ? htmlToText(cell.html) : String(cell.text == null ? '' : cell.text).replace(/\r/g, '').replace(/^\n+|\n+$/g, ''));
                var ccs2 = getComputedStyle(cel);
                var cf2 = fontOf(ccs2);
                var cr2 = relRect(cel, el);
                if (cr2) {
                  var al2 = ccs2.textAlign === 'center' ? 'center' : ((ccs2.textAlign === 'right' || ccs2.textAlign === 'end') ? 'right' : 'left');
                  s += drawBlock(txt, { x: p.x + cr2.x, y: p.y + cr2.y, w: Math.max(8, cr2.w), h: Math.max(8, cr2.h) }, cf2, al2);
                }
              }
              td.querySelectorAll('.mm-cell-extra').forEach(function (ex) {
                var er = relRect(ex, el);
                if (!er) return;
                var et = (ex.textContent || '').trim();
                var lbl = et.indexOf('🖼') >= 0 ? '图' : (et.indexOf('📎') >= 0 ? '附' : et.slice(0, 3));
                s += pill(p.x + er.x, p.y + er.y, er.w, er.h, lbl, '#F1F5F9', '#CBD5E1', '#334155', 9);
              });
            });
          }
        }
      } else if (el) {
        var tel = el.querySelector('.mm-node-text');
        if (tel) {
          var tr = relRect(tel, el);
          if (tr) {
            var tcsn = getComputedStyle(tel);
            var tf = fontOf(tcsn);
            var nodeCs = cs || tcsn;
            var na = nodeCs.textAlign === 'center' ? 'center' : ((nodeCs.textAlign === 'right' || nodeCs.textAlign === 'end') ? 'right' : 'left');
            var nodeTxt = node.md ? (tel.innerText || tel.textContent || '') : (node.text || tel.textContent || '');
            s += drawBlock(nodeTxt, { x: p.x + tr.x, y: p.y + tr.y, w: Math.max(8, tr.w), h: Math.max(8, tr.h) }, tf, na);
          }
        }
      }
      /* 节点标记 */
      if (el) {
        el.querySelectorAll('.mm-markers .mm-marker').forEach(function (mk) {
          var mr = relRect(mk, el);
          if (!mr) return;
          var mcs = getComputedStyle(mk);
          var mf = fontOf(mcs);
          s += textEl(p.x + mr.x + mr.w / 2, p.y + mr.y + mr.h / 2 + mf.size * 0.34, (mk.textContent || '').trim(), mf, 'middle');
        });
        /* 节点角标（备注/批注/附件/图片/链接/内链/下钻） */
        var bg = el.querySelector(':scope > .mm-badges') || el.querySelector('.mm-badges');
        if (bg) {
          Array.prototype.forEach.call(bg.children, function (b) {
            var brr = relRect(b, el);
            if (!brr) return;
            var label = '标记', fillB = '#EEF2FF', strokeB = '#C7D2FE', colorB = '#4338CA';
            if (b.classList && b.classList.contains('mm-drill-chip')) { label = '下钻'; fillB = theme.accent || '#4F6BF6'; strokeB = fillB; colorB = theme.accentText || '#ffffff'; }
            else {
              var kind = b.dataset ? b.dataset.badge : '';
              if (kind === 'note') label = '备注';
              else if (kind === 'comments') label = '批注' + (node.comments && node.comments.length > 1 ? node.comments.length : '');
              else if (kind === 'attachments') label = '附件' + (node.attachments && node.attachments.length > 1 ? node.attachments.length : '');
              else if (kind === 'image') label = '图片';
              else if (kind === 'link') label = '链接';
              else if (kind === 'nodeLink') label = '内链';
            }
            s += pill(p.x + brr.x, p.y + brr.y, brr.w, brr.h, label, fillB, strokeB, colorB, 9.5);
          });
        }
      }
      g.push(s);
      nodeCache[id] = s;
    });

    /* 联系线标签 */
    (L.relationships || []).forEach(function (rl) {
      if (!rl.text) return;
      var c = safeFill(rl.color, '#64748B');
      var fs = 11.5;
      mctx.font = fs + 'px "Microsoft YaHei",sans-serif';
      var tw = mctx.measureText(rl.text).width;
      var w = Math.max(36, tw + 18), h = 22;
      var x = rl.lx - w / 2, y = rl.ly - h / 2;
      var f = { size: fs, family: '"Microsoft YaHei","PingFang SC",sans-serif', weight: '400', style: 'normal', color: labelColor, lh: h };
      g.push('<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) + '" rx="11" fill="' + A(labelBg) + '" stroke="' + A(c) + '" stroke-width="1.5" stroke-dasharray="4 3"/>');
      g.push(textEl(rl.lx, rl.ly + fs * 0.36, rl.text, f, 'middle'));
    });
    /* 概要标签 */
    (L.summaries || []).forEach(function (sm) {
      if (!sm || sm.w <= 0) return;
      var c = safeFill(sm.color, '#888888');
      g.push('<rect x="' + n(sm.x) + '" y="' + n(sm.y) + '" width="' + n(sm.w) + '" height="' + n(sm.h) + '" rx="8" fill="' + A(labelBg) + '" stroke="' + A(c) + '" stroke-width="1.5"/>');
      var f = { size: 12.5, family: '"Microsoft YaHei","PingFang SC",sans-serif', weight: '400', style: 'normal', color: labelColor, lh: 17 };
      var lines = wrapText(sm.text || '', f, Math.max(10, sm.w - 16));
      var total = lines.length * f.lh;
      var sy = sm.y + (sm.h - total) / 2;
      for (var i = 0; i < lines.length; i++) {
        g.push(textEl(sm.x + sm.w / 2, sy + f.lh * i + f.lh / 2 + f.size * 0.34, lines[i], f, 'middle'));
      }
    });
    /* 边界标签 */
    (L.boundaries || []).forEach(function (bd) {
      if (!bd.text) return;
      var c = safeFill(bd.color, '#888888');
      var fs = 11.5;
      mctx.font = fs + 'px "Microsoft YaHei",sans-serif';
      var tw = mctx.measureText(bd.text).width;
      var w = Math.max(30, tw + 18), h = 21;
      var x = bd.x + 10, y = bd.y + 4;
      g.push('<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) + '" rx="6" fill="' + A(c) + '"/>');
      var f = { size: fs, family: '"Microsoft YaHei","PingFang SC",sans-serif', weight: '400', style: 'normal', color: '#ffffff', lh: h };
      g.push(textEl(x + 9, y + h / 2 + fs * 0.36, bd.text, f, 'start'));
    });

    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' +
      '<title>' + E((map.title || '思维导图') + ' · 静态 SVG（当前状态）') + '</title>' +
      (defs ? '<defs>' + defs + '</defs>' : '') +
      bgRect +
      '<g transform="translate(' + n(-x0) + ',' + n(-y0) + ')">' + g.join('') + '</g>' +
      '</svg>';
    return { svg: svg, W: W, H: H, nodes: (L.order || []).length };
  }

  function exportStaticSVG() {
    if (App.ui.editing) App.commitActiveEdit();
    try {
      var r = buildStaticSVGString();
      if (!r) { UI.toast('当前没有可导出的导图', 'warn'); return; }
      var ws = Store.workspace, map = Store.currentMap();
      var fname = App.safeFilename(ws.name + '-' + (map.title || '导图')) + '-静态.svg';
      App.downloadBlob(new Blob([r.svg], { type: 'image/svg+xml;charset=utf-8' }), fname);
      UI.toast('已导出静态 SVG（纯矢量、无脚本/HTML，当前折叠状态；图片查看器、手机、Office 均可显示）', 'success', 3600);
      return r;
    } catch (e) {
      console.error(e);
      UI.toast('导出静态 SVG 失败：' + (e && e.message ? e.message : e), 'error', 3200);
      return null;
    }
  }

  /* ============================== 通用视图快照导出（横向 / 嵌套横向 / 大纲） ==============================
     把这三种整屏视图当前内容按页面实际布局抓成独立 HTML / PNG / SVG / PDF。 */
  function getCssText() {
    var out = [];
    try {
      for (var i = 0; i < document.styleSheets.length; i++) {
        var sh = document.styleSheets[i];
        var rules = null;
        try { rules = sh.cssRules; } catch (e) { continue; }
        if (!rules) continue;
        for (var j = 0; j < rules.length; j++) { try { out.push(rules[j].cssText); } catch (e2) { /* ignore */ } }
      }
    } catch (e) { /* ignore */ }
    return out.join('\n');
  }
  var EXPORT_VIEW_CSS = '\n' +
    '.export-view-wrap{box-sizing:border-box;padding:24px 28px 30px;background:#fff;color:#1F2937;font-family:"Microsoft YaHei","PingFang SC","Hiragino Sans GB","Segoe UI",system-ui,sans-serif;width:max-content;min-width:520px;}\n' +
    '.export-view-head{margin:0 0 14px;padding:0 0 10px;border-bottom:1px solid #E5E7EB;}\n' +
    '.export-view-title{font-size:19px;font-weight:800;color:#111827;line-height:1.4;}\n' +
    '.export-view-sub{font-size:11.5px;color:#6B7280;margin-top:4px;}\n' +
    '.export-view-wrap .outline-list,.export-view-wrap .horiz-scroll,.export-view-wrap .nv-scroll{display:block !important;overflow:visible !important;max-height:none !important;height:auto !important;padding:0 !important;background:transparent !important;flex:none !important;}\n' +
    '.export-view-wrap .ol-item,.export-view-wrap .mm-badge,.export-view-wrap button{pointer-events:none;}\n' +
    '.export-view-wrap .ol-item.mm-flash{animation:none !important;}\n';

  function viewModeInfo() {
    var vm = App.ui && App.ui.viewMode || 'map';
    if (vm === 'outline') return { mode: 'outline', label: '大纲视图', sel: '#outline-list', cls: 'outline-list' };
    if (vm === 'horiz') return { mode: 'horiz', label: '横向视图', sel: '#horiz-body', cls: 'horiz-scroll' };
    if (vm === 'nested') return { mode: 'nested', label: '嵌套横向视图', sel: '#nested-body', cls: 'nv-scroll' };
    return null;
  }

  /* 抓取当前列表视图为可测量快照：返回 {html, css, width, height, mode, label, title, links} */
  function buildViewSnapshot() {
    var info = viewModeInfo();
    if (!info) return null;
    var src = document.querySelector(info.sel);
    if (!src) return null;
    var map = Store.currentMap(), ws = Store.workspace;
    if (!map) return null;
    var css = getCssText() + EXPORT_VIEW_CSS;
    var host = document.createElement('div');
    host.style.cssText = 'position:absolute;left:-60000px;top:0;visibility:hidden;pointer-events:none;height:auto;';
    var wrap = document.createElement('div');
    wrap.className = 'export-view-wrap export-view-' + info.mode;
    var head = document.createElement('div');
    head.className = 'export-view-head';
    var titleEl = document.createElement('div');
    titleEl.className = 'export-view-title';
    titleEl.textContent = '《' + (map.title || '未命名导图') + '》 · ' + info.label;
    var subEl = document.createElement('div');
    subEl.className = 'export-view-sub';
    subEl.textContent = (ws.name || '我的思维导图') + ' · 导出时间 ' + Core.fmtTime(Date.now());
    head.appendChild(titleEl); head.appendChild(subEl);
    wrap.appendChild(head);
    var clone = src.cloneNode(true);
    clone.removeAttribute('id');
    Array.prototype.forEach.call(clone.querySelectorAll('[contenteditable]'), function (x) { x.removeAttribute('contenteditable'); });
    Array.prototype.forEach.call(clone.querySelectorAll('.mm-selected,.mm-editing,.mm-editing-cell,.mm-flash,.ov-selected,.vb-selected,.nv-selected,.mm-sel'), function (x) {
      x.classList.remove('mm-selected', 'mm-editing', 'mm-editing-cell', 'mm-flash', 'ov-selected', 'vb-selected', 'nv-selected', 'mm-sel');
    });
    clone.removeAttribute('style');
    var srcW = Math.max(480, Math.ceil(src.scrollWidth || src.clientWidth || 900));
    var srcCW = Math.ceil(src.clientWidth || 900);
    if (info.mode === 'outline') {
      /* 多留一些宽度给右侧「↘ 下钻 / 角标」，避免导出图片右侧被裁掉 */
      clone.style.width = Math.max(640, Math.min(1280, (srcCW || srcW || 900) + 130)) + 'px';
    } else {
      clone.style.width = 'max-content';
      clone.style.minWidth = srcW + 'px';
    }
    wrap.appendChild(clone);
    host.appendChild(wrap);
    document.body.appendChild(host);
    var rect = wrap.getBoundingClientRect();
    var W = Math.max(320, Math.ceil(rect.width || wrap.offsetWidth || 900));
    var H = Math.max(160, Math.ceil(rect.height || wrap.offsetHeight || 300));
    var links = [];
    var wr = wrap.getBoundingClientRect();
    Array.prototype.forEach.call(wrap.querySelectorAll('a[href]'), function (a) {
      var href = a.getAttribute('href') || '';
      if (!/^(https?:|mailto:)/i.test(href)) return;
      var r = a.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      links.push({ x: Math.round(r.left - wr.left), y: Math.round(r.top - wr.top), w: Math.round(r.width), h: Math.round(r.height), url: href });
    });
    var html = wrap.outerHTML;
    var xml = '';
    try { xml = new XMLSerializer().serializeToString(wrap); } catch (e) { xml = ''; }
    document.body.removeChild(host);
    return {
      mode: info.mode, label: info.label, title: (ws.name || '') + '-' + (map.title || '导图') + '-' + info.label,
      mapTitle: map.title || '未命名导图', html: html, xml: xml, css: css, width: W, height: H, links: links
    };
  }

  function safeBase64(str) { return btoa(unescape(encodeURIComponent(str))); }
  function rasterizeSvgString(svg, W, H, wantScale) {
    return new Promise(function (resolve, reject) {
      var maxSide = 12000, maxArea = 100000000;
      var lim = Math.min(maxSide / Math.max(1, W), maxSide / Math.max(1, H), Math.sqrt(maxArea / Math.max(1, W * H)));
      var sc = Math.min(wantScale || 1, Math.max(0.25, lim));
      if (W * H * sc * sc < 4e6) sc = Math.min(wantScale || 1, Math.max(sc, Math.min(2, lim)));
      var img = new Image();
      img.onload = function () {
        try {
          var cv = document.createElement('canvas');
          cv.width = Math.max(1, Math.round(W * sc));
          cv.height = Math.max(1, Math.round(H * sc));
          var ctx = cv.getContext('2d');
          ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height);
          ctx.drawImage(img, 0, 0, cv.width, cv.height);
          resolve({ canvas: cv, scale: sc, width: cv.width, height: cv.height });
        } catch (e) { reject(e); }
      };
      img.onerror = function () { reject(new Error('渲染当前视图失败（浏览器无法绘制快照）')); };
      img.src = 'data:image/svg+xml;base64,' + safeBase64(svg);
    });
  }
  function rasterizeViewSnapshot(snap, scale) {
    var xml = snap.xml;
    if (!xml) return Promise.reject(new Error('序列化视图失败'));
    var W = snap.width, H = snap.height;
    var style = '<style type="text/css"><![CDATA[' + snap.css.split(']]>').join(']]]]><![CDATA[>') + ']]></style>';
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' +
      '<foreignObject x="0" y="0" width="' + W + '" height="' + H + '">' + style +
      '<div xmlns="http://www.w3.org/1999/xhtml" style="width:' + W + 'px;height:' + H + 'px;background:#ffffff;overflow:hidden;">' + xml + '</div>' +
      '</foreignObject></svg>';
    return rasterizeSvgString(svg, W, H, scale || Math.min(2, 8000 / Math.max(W, H)) || 1);
  }

  /* ---------------- PDF 生成器（纯 JS，支持文字批注 / 超链接 / 内嵌附件） ---------------- */
  function pdfAscii(str) {
    var out = new Uint8Array(str.length);
    for (var i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xFF;
    return out;
  }
  function pdfNum(n) { n = Number(n); if (!isFinite(n)) n = 0; return String(Math.round(n * 100) / 100); }
  function pdfUtf16Hex(str) {
    var s = 'FEFF';
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      s += ('0000' + c.toString(16).toUpperCase()).slice(-4);
    }
    return '<' + s + '>';
  }
  function pdfStr(str) {
    var s = String(str == null ? '' : str);
    if (/[^\x20-\x7E]/.test(s)) return pdfUtf16Hex(s);
    return '(' + s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').replace(/\r/g, '\\r').replace(/\n/g, '\\n') + ')';
  }
  function pdfName(str) {
    return String(str || 'application/octet-stream').replace(/[^A-Za-z0-9._+-]/g, function (c) { return '#' + c.charCodeAt(0).toString(16).toUpperCase(); });
  }
  function pdfDate() {
    var d = new Date();
    function p2(n) { return n < 10 ? '0' + n : '' + n; }
    return 'D:' + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds()) + 'Z';
  }
  function concatBytes(chunks) {
    var total = 0;
    chunks.forEach(function (c) { total += c.length; });
    var out = new Uint8Array(total), pos = 0;
    chunks.forEach(function (c) { out.set(c, pos); pos += c.length; });
    return out;
  }
  function base64ToBytes(b64) {
    var bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function dataUrlParts(dataUrl) {
    var m = /^data:([^,]*),([\s\S]*)$/.exec(String(dataUrl || ''));
    if (!m) return null;
    var meta = m[1] || '', body = m[2] || '';
    var mime = (meta.split(';')[0] || 'application/octet-stream').trim().toLowerCase();
    try {
      if (/;base64/i.test(meta)) return { mime: mime, bytes: base64ToBytes(body) };
      var txt = decodeURIComponent(body);
      return { mime: mime, bytes: new TextEncoder().encode(txt) };
    } catch (e) { return null; }
  }
  /* opts: { pageW,pageH, jpegBytes,imgW,imgH, title, links:[{rect:[x1,y1,x2,y2], url?, destX?,destY?}], notes:[{rect,text,author}], files:[{name,mime,bytes}], fileAnnots:[{rect,fileIndex,desc}] } */
  function buildPdfBytes(opts) {
    var pageW = opts.pageW, pageH = opts.pageH;
    var objs = [null, null, null, null, null]; // 1 catalog / 2 pages / 3 page / 4 content / 5 image
    function reserve() { objs.push(null); return objs.length; }
    function setObj(id, parts) { objs[id - 1] = parts; }
    var embedded = [];
    (opts.files || []).forEach(function (f) {
      var streamId = reserve(), specId = reserve();
      var subtype = '/' + pdfName(f.mime || 'application/octet-stream');
      setObj(streamId, [pdfAscii('<< /Type /EmbeddedFile /Subtype ' + subtype + ' /Params << /Size ' + f.bytes.length + ' >> /Length ' + f.bytes.length + ' >>\nstream\n'), f.bytes, pdfAscii('\nendstream')]);
      setObj(specId, [pdfAscii('<< /Type /Filespec /F ' + pdfStr(f.name) + ' /UF ' + pdfStr(f.name) + ' /Desc ' + pdfStr(f.name) + ' /EF << /F ' + streamId + ' 0 R >> >>')]);
      embedded.push({ name: f.name, specId: specId });
    });
    var annotIds = [];
    (opts.links || []).forEach(function (l) {
      var id = reserve();
      var action = l.url ? ('/A << /S /URI /URI ' + pdfStr(encodeURI(l.url)) + ' >>') : ('/A << /S /GoTo /D [3 0 R /XYZ ' + pdfNum(l.destX) + ' ' + pdfNum(l.destY) + ' 0] >>');
      setObj(id, [pdfAscii('<< /Type /Annot /Subtype /Link /Rect [' + l.rect.map(pdfNum).join(' ') + '] /Border [0 0 0] /C [0.2 0.4 1] ' + action + ' >>')]);
      annotIds.push(id);
    });
    (opts.notes || []).forEach(function (n) {
      var id = reserve();
      setObj(id, [pdfAscii('<< /Type /Annot /Subtype /Text /Rect [' + n.rect.map(pdfNum).join(' ') + '] /Contents ' + pdfStr(n.text) + ' /T ' + pdfStr(n.author || '批注') + ' /Name /Comment /Open false /C [1 0.85 0.3] >>')]);
      annotIds.push(id);
    });
    (opts.fileAnnots || []).forEach(function (fa) {
      var spec = embedded[fa.fileIndex]; if (!spec) return;
      var id = reserve();
      setObj(id, [pdfAscii('<< /Type /Annot /Subtype /FileAttachment /Rect [' + fa.rect.map(pdfNum).join(' ') + '] /FS ' + spec.specId + ' 0 R /Contents ' + pdfStr(fa.desc || spec.name) + ' /T ' + pdfStr(fa.title || spec.name) + ' /Name /Paperclip /C [0.2 0.5 1] >>')]);
      annotIds.push(id);
    });
    var imgBytes = opts.image.bytes;
    setObj(5, [pdfAscii('<< /Type /XObject /Subtype /Image /Width ' + opts.image.width + ' /Height ' + opts.image.height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + imgBytes.length + ' >>\nstream\n'), imgBytes, pdfAscii('\nendstream')]);
    var cs = 'q ' + pdfNum(pageW) + ' 0 0 ' + pdfNum(pageH) + ' 0 0 cm /Im0 Do Q';
    setObj(4, [pdfAscii('<< /Length ' + cs.length + ' >>\nstream\n' + cs + '\nendstream')]);
    var pageStr = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pdfNum(pageW) + ' ' + pdfNum(pageH) + '] /Resources << /XObject << /Im0 5 0 R >> /ProcSet [/PDF /ImageC] >> /Contents 4 0 R';
    if (annotIds.length) pageStr += ' /Annots [' + annotIds.map(function (id) { return id + ' 0 R'; }).join(' ') + ']';
    pageStr += ' >>';
    setObj(3, [pdfAscii(pageStr)]);
    setObj(2, [pdfAscii('<< /Type /Pages /Count 1 /Kids [3 0 R] >>')]);
    var namesStr = '';
    if (embedded.length) namesStr = ' /Names << /EmbeddedFiles << /Names [' + embedded.map(function (e) { return pdfStr(e.name) + ' ' + e.specId + ' 0 R'; }).join(' ') + '] >> >>';
    setObj(1, [pdfAscii('<< /Type /Catalog /Pages 2 0 R' + namesStr + ' >>')]);
    var infoId = reserve();
    setObj(infoId, [pdfAscii('<< /Title ' + pdfStr(opts.title || '思维导图导出') + ' /Producer ' + pdfStr('思图 · 思维导图') + ' /CreationDate ' + pdfStr(pdfDate()) + ' >>')]);

    var chunks = [pdfAscii('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')];
    var offsets = [0];
    var pos = chunks[0].length;
    objs.forEach(function (parts, i) {
      offsets.push(pos);
      var head = pdfAscii((i + 1) + ' 0 obj\n');
      chunks.push(head); pos += head.length;
      (parts || [pdfAscii('null')]).forEach(function (p) {
        var b = (p instanceof Uint8Array) ? p : pdfAscii(String(p));
        chunks.push(b); pos += b.length;
      });
      var tail = pdfAscii('\nendobj\n'); chunks.push(tail); pos += tail.length;
    });
    var xrefPos = pos;
    var xref = 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offsets.slice(1).map(function (o) { var s = String(o); while (s.length < 10) s = '0' + s; return s + ' 00000 n \n'; }).join('');
    var xrefB = pdfAscii(xref);
    chunks.push(xrefB); pos += xrefB.length;
    var trailer = pdfAscii('trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R /Info ' + infoId + ' 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF\n');
    chunks.push(trailer);
    return concatBytes(chunks);
  }
  function canvasToJpeg(canvas) {
    var url = canvas.toDataURL('image/jpeg', 0.93);
    var idx = url.indexOf(',');
    return base64ToBytes(url.slice(idx + 1));
  }
  function mdToPlainText(md) {
    return String(md == null ? '' : md)
      .replace(/```[\s\S]*?```/g, function (m) { return m.replace(/```\w*/g, ''); })
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2')
      .replace(/~~([^~]+)~~/g, '$1')
      .replace(/^#{1,6}\s+/gm, '').replace(/^\s*>\s?/gm, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  }

  /* 画布上的节点 → 收集 PDF 批注 / 超链接 / 附件（尽量让 PDF 里也能点开、看到批注与附件） */
  function collectMapPdfMeta(map, L, pageW, pageH, pageFactor, x0, y0) {
    var links = [], notes = [], files = [], fileAnnots = [];
    var attByKey = {};
    function addFile(att, nodeName) {
      if (!att || !att.dataUrl) return -1;
      var key = (att.id || '') + '|' + (att.name || '') + '|' + (att.dataUrl.length || 0);
      if (attByKey[key] != null) return attByKey[key];
      var parts = dataUrlParts(att.dataUrl);
      if (!parts) return -1;
      var idx = files.length;
      files.push({ name: att.name || ('附件' + (idx + 1)), mime: att.type || parts.mime || 'application/octet-stream', bytes: parts.bytes });
      attByKey[key] = idx;
      return idx;
    }
    function worldRect(wx, wy, ww, wh) {
      var x1 = (wx - x0) * pageFactor, x2 = (wx + ww - x0) * pageFactor;
      var yTop = pageH - (wy - y0) * pageFactor, yBot = pageH - (wy + wh - y0) * pageFactor;
      return [x1, Math.min(yTop, yBot), x2, Math.max(yTop, yBot)];
    }
    Object.keys(L.positions).forEach(function (id) {
      var p = L.positions[id], node = map.nodes[id];
      if (!p || !node) return;
      var rect = worldRect(p.x, p.y, p.w, p.h);
      /* 外部超链接 */
      if (node.hyperlink) links.push({ rect: rect, url: node.hyperlink });
      /* 节点内链 */
      if (node.linkNodeId) {
        var tm = (node.linkNodeMapId && node.linkNodeMapId !== map.id) ? Store.mapById(node.linkNodeMapId) : map;
        if (tm && tm.id === map.id && L.positions[node.linkNodeId]) {
          var tp = L.positions[node.linkNodeId];
          links.push({ rect: rect, destX: (tp.x - x0) * pageFactor, destY: pageH - (tp.y - y0) * pageFactor });
        } else if (tm) {
          links.push({ rect: rect, url: Store.nodeLinkUri((tm && tm.id) || node.linkNodeMapId, node.linkNodeId) });
        }
      }
      /* 批注 → PDF 便签注释 */
      (node.comments || []).forEach(function (c, ci) {
        var nx = p.x + p.w - 20 - (ci % 4) * 18, ny = p.y - 2 + Math.floor(ci / 4) * 18;
        notes.push({ rect: worldRect(nx, ny, 16, 16), text: mdToPlainText(c.text || ''), author: c.author || '我' });
      });
      /* 附件 / 图片 → 内嵌文件 + 回形针注释 */
      var used = 0;
      (node.attachments || []).forEach(function (att) {
        var fi = addFile(att, node.text || '');
        if (fi < 0) return;
        var fx = p.x + p.w - 34 - used * 18, fy = p.y + p.h - 16;
        used++;
        fileAnnots.push({ rect: worldRect(fx, fy, 16, 16), fileIndex: fi, desc: '附件：' + (att.name || ''), title: att.name || '' });
      });
      if (node.image && node.image.dataUrl) {
        var fi2 = addFile({ id: 'img_' + id, name: node.image.name || ('节点图片_' + id + '.png'), type: node.image.type || 'image/png', dataUrl: node.image.dataUrl }, node.text || '');
        if (fi2 >= 0) {
          var fx2 = p.x + p.w - 34 - used * 18, fy2 = p.y + p.h - 16;
          fileAnnots.push({ rect: worldRect(fx2, fy2, 16, 16), fileIndex: fi2, desc: '节点图片：' + (node.image.name || ''), title: node.image.name || '节点图片' });
        }
      }
      /* 单元格附件 */
      if (node.table) {
        var cellUsed = 0;
        for (var r = 0; r < node.table.rows; r++) for (var c = 0; c < node.table.cols; c++) {
          var cell = node.table.cells[r] && node.table.cells[r][c];
          if (!cell || typeof cell !== 'object' || !cell.attachments) continue;
          cell.attachments.forEach(function (att) {
            var fi = addFile(att, node.text || '');
            if (fi < 0) return;
            var fx = p.x + p.w - 24 - (cellUsed % 6) * 17, fy = p.y + p.h - 34 - Math.floor(cellUsed / 6) * 17;
            cellUsed++;
            fileAnnots.push({ rect: worldRect(fx, fy, 15, 15), fileIndex: fi, desc: '表格单元格附件：' + (att.name || ''), title: att.name || '' });
          });
        }
      }
    });
    return { links: links, notes: notes, files: files, fileAnnots: fileAnnots };
  }

  /* 导出当前【思维导图】为单页 PDF：页面大小 = 内容实际占用大小；含超链接、批注便签、嵌入附件 */
  async function buildMapPdfData() {
    var map = Store.currentMap();
    if (!map) throw new Error('当前没有可导出的导图');
    if (App.ui && App.ui.editing) App.commitActiveEdit();
    var r = buildExportSVGString(false);
    if (!r) throw new Error('当前导图无法渲染');
    var L = Renderer.L;
    var b = L.bounds, pad = 36;
    var x0 = b.x - pad, y0 = b.y - pad;
    var W = r.W, H = r.H;
    var desiredScale = Math.min(2.2, Math.max(1, 7000 / Math.max(1, W)));
    var ras = await rasterizeSvgString(r.svg, W, H, desiredScale);
    var jpeg = canvasToJpeg(ras.canvas);
    var pageFactor = Math.min(0.75, 14400 / Math.max(W, H));
    var pageW = W * pageFactor, pageH = H * pageFactor;
    var meta = collectMapPdfMeta(map, L, pageW, pageH, pageFactor, x0, y0);
    var bytes = buildPdfBytes({
      pageW: pageW, pageH: pageH,
      image: { bytes: jpeg, width: ras.canvas.width, height: ras.canvas.height },
      title: (Store.workspace.name || '') + ' - ' + (map.title || '思维导图'),
      links: meta.links, notes: meta.notes, files: meta.files, fileAnnots: meta.fileAnnots
    });
    return { bytes: bytes, pageW: pageW, pageH: pageH, links: meta.links.length, notes: meta.notes.length, files: meta.files.length, fileAnnots: meta.fileAnnots.length, W: W, H: H, jpegBytes: jpeg.length };
  }

  /* 导出当前【列表视图】（大纲 / 横向 / 嵌套横向）为单页 PDF（按实际视图尺寸，链接可点击） */
  async function buildViewPdfData() {
    var snap = buildViewSnapshot();
    if (!snap) throw new Error('当前不是列表视图');
    var targetScale = Math.min(2, Math.max(1, 7000 / Math.max(snap.width, snap.height)));
    var ras = await rasterizeViewSnapshot(snap, targetScale);
    var jpeg = canvasToJpeg(ras.canvas);
    var factor = Math.min(0.75, 14400 / Math.max(snap.width, snap.height));
    var pageW = snap.width * factor, pageH = snap.height * factor;
    var links = (snap.links || []).map(function (l) {
      return {
        rect: [l.x * factor, pageH - (l.y + l.h) * factor, (l.x + l.w) * factor, pageH - l.y * factor],
        url: l.url
      };
    });
    var bytes = buildPdfBytes({
      pageW: pageW, pageH: pageH,
      image: { bytes: jpeg, width: ras.canvas.width, height: ras.canvas.height },
      title: (Store.workspace.name || '') + ' - ' + snap.mapTitle + ' - ' + snap.label,
      links: links
    });
    return { bytes: bytes, pageW: pageW, pageH: pageH, links: links.length, notes: 0, files: 0, W: snap.width, H: snap.height };
  }

  async function exportCurrentPDF() {
    if (App.ui && App.ui.editing) App.commitActiveEdit();
    try {
      var isList = !!viewModeInfo();
      UI.toast('正在生成 PDF…', 'info', 1400);
      var info = isList ? await buildViewPdfData() : await buildMapPdfData();
      var ws = Store.workspace, map = Store.currentMap();
      var vi = viewModeInfo();
      var fname = App.safeFilename(ws.name + '-' + (map ? (map.title || '导图') : '导图') + (vi ? '-' + vi.label : '')) + '.pdf';
      App.downloadBlob(new Blob([info.bytes], { type: 'application/pdf' }), fname);
      var extras = [];
      if (info.links) extras.push(info.links + ' 个可点击链接');
      if (info.notes) extras.push(info.notes + ' 条批注便签');
      if (info.files) extras.push(info.files + ' 个内嵌附件');
      UI.toast('已导出 PDF：' + fname + '（单页 ' + Math.round(info.pageW) + '×' + Math.round(info.pageH) + ' pt，按内容实际大小' + (extras.length ? '，含 ' + extras.join('、') : '') + '）', 'success', 4200);
      return info;
    } catch (e) {
      console.error(e);
      UI.toast('导出 PDF 失败：' + (e && e.message ? e.message : e), 'error', 3800);
      return null;
    }
  }
  async function exportCurrentViewPNG() {
    var snap = buildViewSnapshot();
    if (!snap) { UI.toast('请先切换到横向视图 / 嵌套横向 / 大纲视图', 'warn'); return null; }
    try {
      UI.toast('正在生成当前视图图片…', 'info', 1200);
      var ras = await rasterizeViewSnapshot(snap);
      var blob = await new Promise(function (res) { ras.canvas.toBlob(res, 'image/png'); });
      if (!blob) throw new Error('PNG 编码失败');
      var fname = App.safeFilename(snap.title) + '.png';
      App.downloadBlob(blob, fname);
      UI.toast('已导出当前视图 PNG（' + ras.width + ' × ' + ras.height + '）', 'success', 2800);
      return { width: ras.width, height: ras.height };
    } catch (e) { console.error(e); UI.toast('导出图片失败：' + (e && e.message ? e.message : e), 'error', 3600); return null; }
  }
  async function exportCurrentViewSVG() {
    var snap = buildViewSnapshot();
    if (!snap) { UI.toast('请先切换到横向视图 / 嵌套横向 / 大纲视图', 'warn'); return null; }
    try {
      UI.toast('正在生成当前视图 SVG…', 'info', 1200);
      var ras = await rasterizeViewSnapshot(snap);
      var png = ras.canvas.toDataURL('image/png');
      var W = snap.width, H = snap.height;
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' +
        '<title>' + Core.esc(snap.mapTitle + ' · ' + snap.label) + '</title>' +
        '<image href="' + png + '" x="0" y="0" width="' + W + '" height="' + H + '"/></svg>';
      var fname = App.safeFilename(snap.title) + '.svg';
      App.downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), fname);
      UI.toast('已导出当前视图 SVG（内嵌位图，手机 / 图片查看器 / Office 均可显示）', 'success', 3200);
      return { width: W, height: H };
    } catch (e) { console.error(e); UI.toast('导出 SVG 失败：' + (e && e.message ? e.message : e), 'error', 3600); return null; }
  }
  function exportCurrentViewHTML() {
    var snap = buildViewSnapshot();
    if (!snap) { UI.toast('请先切换到横向视图 / 嵌套横向 / 大纲视图', 'warn'); return null; }
    try {
      var html = '<!DOCTYPE html>\n<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
        '<title>' + Core.esc(snap.mapTitle + ' · ' + snap.label + ' · 思图') + '</title>' +
        '<style>\nhtml,body{margin:0;padding:0;background:#F3F5FA;}\nbody{padding:18px 0;}\n' + snap.css + '\n</style></head><body>\n' + snap.html + '\n</body></html>';
      var fname = App.safeFilename(snap.title) + '.html';
      App.downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), fname);
      UI.toast('已导出当前视图网页：' + fname + '（双击用浏览器打开，链接可点击）', 'success', 3000);
      return true;
    } catch (e) { console.error(e); UI.toast('导出网页失败：' + (e && e.message ? e.message : e), 'error', 3200); return null; }
  }

  /* ============================== Markdown ============================== */
  function exportMarkdown() {
    if (App.ui.editing) App.commitActiveEdit();
    var map = Store.currentMap();
    if (!map) return;
    var lines = [];
    function inlineText(s) { return String(s == null ? '' : s).replace(/\r/g, '').replace(/\n+/g, ' ').trim(); }
    function mdCell(s) {
      return String(s == null ? '' : s).replace(/\r/g, '').replace(/\n/g, '<br>').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').trim();
    }
    function tableLines(t) {
      var out = [], rows = [];
      for (var r = 0; r < t.rows; r++) {
        var row = [];
        for (var c = 0; c < t.cols; c++) {
          var cell = t.cells[r] && t.cells[r][c];
          row.push(cell && typeof cell === 'object' ? mdCell(cell.text || '') : '');
        }
        rows.push(row);
      }
      if (!rows.length) return out;
      /* 补齐每行列数一致，合并单元格覆盖处写入空单元格，保证 Markdown 表格可解析 */
      var cols = 0;
      rows.forEach(function (rw) { if (rw.length > cols) cols = rw.length; });
      rows.forEach(function (rw) { while (rw.length < cols) rw.push(''); if (rw.length > cols) rw.length = cols; });
      out.push('| ' + rows[0].join(' | ') + ' |');
      out.push('| ' + rows[0].map(function () { return '---'; }).join(' | ') + ' |');
      for (var i = 1; i < rows.length; i++) out.push('| ' + rows[i].join(' | ') + ' |');
      return out;
    }
    lines.push('# ' + (map.title || '思维导图'));
    lines.push('');
    function emit(id, depth) {
      var n = map.nodes[id];
      if (!n) return;
      var indent = new Array(depth + 1).join('  ');
      if (depth > 0) {
        var t = inlineText(n.text);
        var mk = (n.markers || []).map(function (m) { return Core.MARKER_MAP[m] ? Core.MARKER_MAP[m].icon : ''; }).join('');
        lines.push(indent + '- ' + (mk ? mk + ' ' : '') + (t || '（空节点）'));
        if (n.table) {
          lines.push('');
          tableLines(n.table).forEach(function (l) { lines.push(indent + '  ' + l); });
          lines.push('');
        }
        if (n.note && String(n.note).trim()) String(n.note).trim().split(/\r?\n/).forEach(function (l) { lines.push(indent + '  > ' + l); });
        (n.comments || []).forEach(function (c) { lines.push(indent + '  > 💬 ' + (c.author || '我') + '：' + inlineText(c.text) + (c.resolved ? '（已解决）' : '')); });
        (n.attachments || []).forEach(function (a) { lines.push(indent + '  > 📎 附件：' + (a.name || '未命名文件') + '（' + Core.fmtSize(a.size) + '）'); });
        if (n.linkMapId) { var lm = Store.mapById(n.linkMapId); lines.push(indent + '  > ↘ 下钻子导图：《' + (lm ? lm.title : '子导图') + '》'); }
        if (n.hyperlink) lines.push(indent + '  > 🔗 ' + n.hyperlink);
      }
      (n.children || []).forEach(function (k) { emit(k, depth + 1); });
    }
    if (map.nodes[map.rootId]) {
      emit(map.rootId, 0);
      var rn = map.nodes[map.rootId];
      if (rn.table) { lines.push(''); tableLines(rn.table).forEach(function (l) { lines.push(l); }); lines.push(''); }
      if (rn.note && String(rn.note).trim()) { lines.push(''); lines.push('> 📝 ' + String(rn.note).trim().replace(/\r?\n/g, '\n> ')); }
      (rn.comments || []).forEach(function (c) { lines.push('> 💬 ' + (c.author || '我') + '：' + inlineText(c.text)); });
      (rn.attachments || []).forEach(function (a) { lines.push('> 📎 附件：' + (a.name || '未命名文件') + '（' + Core.fmtSize(a.size) + '）'); });
      if (rn.linkMapId) { var rlm = Store.mapById(rn.linkMapId); lines.push('> ↘ 下钻子导图：《' + (rlm ? rlm.title : '子导图') + '》'); }
    }
    if ((map.summaries || []).length) {
      lines.push(''); lines.push('## 概要'); lines.push('');
      map.summaries.forEach(function (s) {
        var p = map.nodes[s.parentId]; if (!p) return;
        lines.push('- 第 ' + (s.start + 1) + '–' + (s.end + 1) + ' 项（' + inlineText(p.text) + '）：' + (s.text || '概要'));
      });
    }
    var md = lines.join('\n') + '\n';
    var ws = Store.workspace;
    App.downloadBlob(new Blob([md], { type: 'text/markdown;charset=utf-8' }), App.safeFilename(ws.name + '-' + map.title) + '.md');
    UI.toast('已导出 Markdown 大纲', 'success');
  }

  return {
    buildExportData: buildExportData, buildViewerHTML: buildViewerHTML, exportHTML: exportHTML,
    exportHTMLDialog: exportHTMLDialog, buildExportSVGString: buildExportSVGString,
    exportSVG: exportSVG, exportPNG: exportPNG, exportMarkdown: exportMarkdown, _buildExportSVGString: buildExportSVGString,
    buildStaticSVGString: buildStaticSVGString, exportStaticSVG: exportStaticSVG,
    buildViewSnapshot: buildViewSnapshot, buildPdfBytes: buildPdfBytes, _buildMapPdfData: buildMapPdfData, _buildViewPdfData: buildViewPdfData,
    exportPDF: exportCurrentPDF, exportCurrentViewPNG: exportCurrentViewPNG, exportCurrentViewSVG: exportCurrentViewSVG, exportCurrentViewHTML: exportCurrentViewHTML
  };
})();
if (typeof window !== 'undefined') { window.Exporter = Exporter; }
if (typeof module !== 'undefined' && module.exports) { module.exports = Exporter; }
