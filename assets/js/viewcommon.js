/*!
 * 思图 · 列表类视图共享组件 viewcommon.js
 * 供大纲视图 / 横向视图 / 横向嵌套视图共用：
 *   1) 与思维导图视图一致的角标图标（备注/批注/附件/图片/超链接/内链/上钻下钻），全部可点击生效；
 *   2) 可编辑表格：单元格直接渲染并支持双击编辑、Shift+Enter 换行、未编辑时 Enter 提交，
 *      合并单元格、底色/字色/字号/字体/对齐/列表/附件角标均完整呈现。
 */
var ViewCommon = (function () {
  'use strict';

  function selectNode(map, node) {
    App.ui.selection = [node.id];
    App.ui.summaryId = null;
    App.ui.relId = null;
    App.ui.tableSel = null;
    App.ui.inspectorTab = 'node';
  }

  function mkBadge(kind, icon, count, title, handler) {
    var b = UI.el('button', {
      type: 'button',
      class: 'vb-badge vb-' + kind,
      'data-view-badge': kind,
      title: title || ''
    });
    b.appendChild(UI.el('span', { class: 'vb-ic', text: icon }));
    if (count) b.appendChild(UI.el('span', { class: 'vb-cnt', text: String(count) }));
    b.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      if (handler) handler();
    });
    b.addEventListener('dblclick', function (ev) { ev.preventDefault(); ev.stopPropagation(); });
    return b;
  }

  /* 生成节点的全部可点击图标（与思维导图节点角标一致） */
  function nodeBadges(map, node, opts) {
    opts = opts || {};
    if (!map || !node) return null;
    var wrap = UI.el('span', { class: 'view-badges' + (opts.className ? ' ' + opts.className : '') });
    function selectedThen(fn, refreshFirst) {
      selectNode(map, node);
      if (refreshFirst) App.refresh();
      fn();
    }
    if (node.note && String(node.note).trim()) {
      wrap.appendChild(mkBadge('note', '📝', 0, '备注（点击查看/编辑备注）', function () {
        selectedThen(function () { App.refresh(); Inspector.focusSection('note'); }, false);
      }));
    }
    if (node.comments && node.comments.length) {
      wrap.appendChild(mkBadge('comments', '💬', node.comments.length, '批注（点击打开批注窗口）', function () {
        selectedThen(function () { App.refresh(); App.openCommentsDialog(node.id, map.id); }, false);
      }));
    }
    if (node.attachments && node.attachments.length) {
      wrap.appendChild(mkBadge('attachments', '📎', node.attachments.length, '附件（点击查看/打开附件）', function () {
        selectedThen(function () { App.refresh(); Inspector.focusSection('attachments'); }, false);
      }));
    }
    if (node.image) {
      wrap.appendChild(mkBadge('image', '🖼', 0, '点击预览图片' + (node.image.name ? '：' + node.image.name : ''), function () {
        selectedThen(function () { App.refresh(); App.previewImage(node.image); }, false);
      }));
    }
    if (node.hyperlink) {
      wrap.appendChild(mkBadge('link', '🔗', 0, '打开链接：' + node.hyperlink, function () {
        window.open(node.hyperlink, '_blank', 'noopener');
      }));
    }
    if (node.linkNodeId) {
      var li = Store.resolveNodeLink(map, node);
      if (li) {
        var cross = li.mapId !== map.id;
        wrap.appendChild(mkBadge('nodeLink', '↪', 0,
          (cross ? '跳转到《' + li.mapTitle + '》的节点：' : '跳转到节点：') + Core.truncate((li.text || '未命名').replace(/\s+/g, ' '), 24),
          function () { App.jumpToNode(li.nodeId, li.mapId); }));
      }
    }
    if (node.linkMapId) {
      var lm = Store.mapById(node.linkMapId);
      var lmTitle = lm ? lm.title : '子导图';
      var drill = mkBadge('drillDown', '↘', 0, '点击下钻进入子导图《' + lmTitle + '》', function () {
        App.drillDown(node.id);
      });
      drill.classList.add('vb-drill');
      drill.appendChild(UI.el('span', { class: 'vb-drill-txt', text: '下钻 · ' + Core.truncate(lmTitle, 16) }));
      wrap.appendChild(drill);
    }
    if (node.markers && node.markers.length) {
      node.markers.forEach(function (mid) {
        var m = Core.MARKER_MAP[mid];
        if (!m) return;
        wrap.appendChild(UI.el('span', { class: 'vb-marker', title: m.name, text: m.icon }));
      });
    }
    return wrap.childNodes.length ? wrap : null;
  }

  function attachmentBadges(attachments, opts) {
    opts = opts || {};
    if (!attachments || !attachments.length) return null;
    var wrap = UI.el('span', { class: 'view-cell-extras' + (opts.className ? ' ' + opts.className : '') });
    attachments.slice(0, 4).forEach(function (att) {
      var b = UI.el('button', {
        type: 'button', class: 'view-cell-extra',
        title: (att.kind === 'image' ? '图片：' : '附件：') + (att.name || '') + '（点击打开）'
      });
      b.textContent = att.kind === 'image' ? '🖼' : '📎';
      b.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        App.openAttachment(att);
      });
      b.addEventListener('dblclick', function (ev) { ev.preventDefault(); ev.stopPropagation(); });
      wrap.appendChild(b);
    });
    if (attachments.length > 4) {
      var more = UI.el('button', { type: 'button', class: 'view-cell-extra', title: '该单元格共有 ' + attachments.length + ' 个图片/附件' });
      more.textContent = '+' + (attachments.length - 4);
      more.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        UI.showMenu(ev.clientX, ev.clientY, attachments.map(function (att) {
          return {
            label: (att.kind === 'image' ? '🖼 ' : '📎 ') + (att.name || '未命名文件'),
            action: function () { App.openAttachment(att); }
          };
        }));
      });
      wrap.appendChild(more);
    }
    return wrap;
  }

  function readCellRich(host) {
    var rawHtml = host.innerHTML || '';
    var plain = String(host.innerText != null ? host.innerText : host.textContent).replace(/\r/g, '').replace(/\u00a0/g, ' ').replace(/\n+$/, '');
    var clean = Core.sanitizeRich(rawHtml).replace(/(?:<br\s*\/?>)+$/i, '').trim();
    var hasMarkup = /<(span|b|strong|i|em|u|ul|ol|li)\b/i.test(clean);
    if (!hasMarkup) clean = '';
    return { plain: plain, html: clean };
  }

  /* 可编辑表格：返回包裹元素（含 .ov-table / .hv-mini-table 等调用方指定的类名） */
  function buildEditableTable(map, nodeId, t, opts) {
    opts = opts || {};
    var wrapClass = opts.wrapClass || 'ov-table-wrap';
    var tableClass = opts.tableClass || 'ov-table';
    var thClass = opts.thClass || 'ov-th';
    var wrap = UI.el('div', { class: wrapClass });
    var tb = document.createElement('table');
    tb.className = tableClass;
    tb.dataset.node = nodeId;
    var cwArr = Array.isArray(t.colWidths) && t.colWidths.length ? t.colWidths : null;
    if (cwArr) {
      var cg = document.createElement('colgroup');
      for (var ci = 0; ci < t.cols; ci++) {
        var cwv = Number(cwArr[ci]);
        if (!(cwv >= 30 && cwv <= 2000)) cwv = 132;
        var colEl = document.createElement('col');
        colEl.style.width = Math.round(cwv) + 'px';
        cg.appendChild(colEl);
      }
      tb.appendChild(cg);
      tb.style.tableLayout = 'fixed';
    }
    for (var r = 0; r < t.rows; r++) {
      var tr = document.createElement('tr');
      var rhv = Array.isArray(t.rowHeights) ? Number(t.rowHeights[r]) : 0;
      if (rhv >= 24 && rhv <= 1600) tr.style.height = Math.round(rhv) + 'px';
      for (var c = 0; c < t.cols; c++) {
        var cell = t.cells[r] && t.cells[r][c];
        if (!cell || typeof cell !== 'object') continue;
        var rs = cell.rs > 1 ? cell.rs : 1, cs = cell.cs > 1 ? cell.cs : 1;
        var td = document.createElement('td');
        td.dataset.node = nodeId; td.dataset.r = r; td.dataset.c = c;
        if (rs > 1) td.rowSpan = rs;
        if (cs > 1) td.colSpan = cs;
        if (t.headerRow !== false && r === 0) td.className = thClass;
        var css = [];
        if (cell.h === 'left' || cell.h === 'center' || cell.h === 'right' || cell.h === 'justify') css.push('text-align:' + cell.h);
        if (cell.v === 'top' || cell.v === 'middle' || cell.v === 'bottom') css.push('vertical-align:' + cell.v);
        if (cell.bg) {
          var bg = String(cell.bg).trim();
          if (/^(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,\s%]+\)|[a-zA-Z]{3,20})$/.test(bg)) css.push('background:' + bg);
        }
        if (cell.color) {
          var col = String(cell.color).trim();
          if (/^(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,\s%]+\)|[a-zA-Z]{3,20})$/.test(col)) css.push('color:' + col);
        }
        if (css.length) td.style.cssText = css.join(';');
        var cd = UI.el('div', { class: 'vcell-text' });
        if (cell.html) cd.innerHTML = Core.sanitizeRich(cell.html);
        else cd.textContent = cell.text != null ? String(cell.text) : '';
        var c2 = [];
        if (cell.bold === true) c2.push('font-weight:700');
        else if (cell.bold === false) c2.push('font-weight:400');
        if (cell.italic) c2.push('font-style:italic');
        if (cell.underline) c2.push('text-decoration:underline');
        if (cell.fontSize) { var fs = Number(cell.fontSize); if (fs >= 6 && fs <= 96) c2.push('font-size:' + fs + 'px'); }
        if (cell.fontFamily && typeof cell.fontFamily === 'string') c2.push('font-family:' + cell.fontFamily);
        if (t.headerRow !== false && r === 0 && !c2.some(function (x) { return x.indexOf('font-weight') === 0; })) c2.push('font-weight:700');
        if (c2.length) cd.style.cssText = c2.join(';');
        td.appendChild(cd);
        var extras = attachmentBadges(cell.attachments);
        if (extras) td.appendChild(extras);
        td.title = '单击选中单元格 · 双击编辑文字（Enter 提交，Shift+Enter 换行）';
        (function (rr, cc, tdEl, textEl) {
          tdEl.addEventListener('click', function (ev) {
            ev.preventDefault(); ev.stopPropagation();
            if (App.ui.editing && App.ui.editing.type === 'viewcell' && App.ui.editing.host === textEl) return;
            App.ui.selection = [nodeId];
            App.ui.summaryId = null; App.ui.relId = null;
            App.ui.tableSel = { nodeId: nodeId, r1: rr, c1: cc, r2: rr, c2: cc };
            App.ui.inspectorTab = 'node';
            Array.prototype.forEach.call(tb.querySelectorAll('td.view-sel'), function (x) { x.classList.remove('view-sel'); });
            tdEl.classList.add('view-sel');
            Inspector.render();
          });
          tdEl.addEventListener('dblclick', function (ev) {
            ev.preventDefault(); ev.stopPropagation();
            startCellEdit(map.id, nodeId, rr, cc, tdEl, textEl);
          });
        })(r, c, td, cd);
        tr.appendChild(td);
      }
      tb.appendChild(tr);
    }
    wrap.appendChild(tb);
    return wrap;
  }

  function startCellEdit(mapId, nodeId, r, c, tdEl, host) {
    if (App.ui.editing) App.commitActiveEdit();
    var map = Store.mapById(mapId) || Store.currentMap();
    var node = map && map.nodes[nodeId];
    if (!node || !node.table) return;
    var anchor = TableOps.anchorAt(node.table, r, c);
    if (!anchor) return;
    r = anchor.r; c = anchor.c;
    if (!host) host = tdEl.querySelector('.vcell-text');
    if (!host) return;
    var origHtml = host.innerHTML;
    host.setAttribute('contenteditable', 'true');
    host.spellcheck = false;
    host.classList.add('vcell-editing');
    App.ui.selection = [nodeId];
    App.ui.summaryId = null; App.ui.relId = null; App.ui.inspectorTab = 'node';
    App.ui.tableSel = { nodeId: nodeId, r1: r, c1: c, r2: r, c2: c };
    try { host.focus(); } catch (e) { /* ignore */ }
    try {
      if (!(typeof App !== 'undefined' && App && typeof App.placeCaretAtEnd === 'function' && App.placeCaretAtEnd(host))) {
        var range = document.createRange();
        range.selectNodeContents(host);
        range.collapse(false);
        var sl = window.getSelection(); sl.removeAllRanges(); sl.addRange(range);
      }
    } catch (e2) { /* ignore */ }
    var finished = false;
    function commit(save) {
      if (finished) return;
      finished = true;
      if (App.ui.editing && App.ui.editing.host === host) App.ui.editing = null;
      host.removeAttribute('contenteditable');
      host.classList.remove('vcell-editing');
      if (save) {
        var rich = readCellRich(host);
        var curMap = Store.currentMap();
        var curNode = curMap && curMap.nodes[nodeId];
        var a2 = curNode && curNode.table && TableOps.anchorAt(curNode.table, r, c);
        if (a2 && (rich.plain !== (a2.cell.text || '') || (rich.html || '') !== (a2.cell.html || ''))) {
          Store.tableMutate(curMap.id, nodeId, '编辑单元格', function (tt) {
            return TableOps.setCellText(tt, r, c, rich.plain, rich.html || '');
          });
        }
      } else {
        host.innerHTML = origHtml;
      }
      App.refresh();
    }
    App.ui.editing = { type: 'viewcell', mapId: mapId, nodeId: nodeId, r: r, c: c, host: host, commit: commit };
    host.addEventListener('keydown', function (ev) {
      ev.stopPropagation();
      if (ev.key === 'Escape') { ev.preventDefault(); commit(false); }
      else if (ev.key === 'Enter' && !ev.isComposing) {
        if (ev.shiftKey) {
          ev.preventDefault();
          if (typeof App !== 'undefined' && App && typeof App.listAwareLineBreak === 'function' && App.listAwareLineBreak(host)) return;
          try { document.execCommand('insertLineBreak', false, null); }
          catch (e) { try { document.execCommand('insertText', false, '\n'); } catch (e2) { /* ignore */ } }
          return;
        }
        ev.preventDefault(); commit(true);
      } else if (ev.key === 'Tab') {
        ev.preventDefault(); commit(true);
      }
    });
    host.addEventListener('blur', function () { commit(true); });
    host.addEventListener('paste', function (ev) {
      ev.preventDefault();
      var text = (ev.clipboardData || window.clipboardData).getData('text/plain') || '';
      try { document.execCommand('insertText', false, text); } catch (e) { host.textContent += text; }
    });
  }

  function headerUpButton(btnId, map) {
    var b = document.getElementById(btnId);
    if (!b) return;
    var has = !!(map && map.parentMapId && Store.mapById(map.parentMapId));
    b.hidden = !has;
    if (has) {
      var pm = Store.mapById(map.parentMapId);
      b.textContent = '↑ 上钻' + (pm ? '（' + Core.truncate(pm.title || '上级导图', 12) + '）' : '');
      b.title = '上钻返回上级导图' + (pm ? '《' + pm.title + '》' : '');
    }
  }

  return {
    nodeBadges: nodeBadges,
    attachmentBadges: attachmentBadges,
    buildEditableTable: buildEditableTable,
    startCellEdit: startCellEdit,
    headerUpButton: headerUpButton
  };
})();
if (typeof window !== 'undefined') { window.ViewCommon = ViewCommon; }
