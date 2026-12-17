/*!
 * 思图 · 右侧属性面板 inspector.js
 * 「节点属性」：文字、样式、内容（链接/图片/下钻关联）、表格、备注、批注、附件、边界、概要/联系编辑
 * 「导图设置」：标题、布局、间隔（标准/紧凑）、主题、线条、背景、统计与操作
 */
var Inspector = (function () {
  'use strict';
  var I = { _pendingSection: null, _lastKey: '' };

  /* ============================== 小工具 ============================== */
  function curMap() { return Store.currentMap(); }
  function primaryId() { var s = App.ui.selection; return s.length ? s[s.length - 1] : null; }
  function toHex6(c, fb) {
    var rgb = Core.hexToRgb(c);
    if (!rgb) return fb || '#5B7CF6';
    var h = function (n) { var s = Math.round(n).toString(16); return s.length < 2 ? '0' + s : s; };
    return '#' + h(rgb.r) + h(rgb.g) + h(rgb.b);
  }
  function field(label, control) {
    return UI.el('div', { class: 'field' }, [ label ? UI.el('label', { text: label }) : null, control ]);
  }
  function section(title, sub, secId) {
    var el = UI.el('div', { class: 'sec' });
    if (secId) el.dataset.sec = secId;
    el.appendChild(UI.el('div', { class: 'sec-title' }, [ UI.el('span', { text: title }), sub ? UI.el('span', { class: 'sub', text: sub }) : null ]));
    return el;
  }
  function seg(items, activeVal, onPick, cls) {
    var wrap = UI.el('div', { class: 'seg' + (cls ? ' ' + cls : '') });
    items.forEach(function (it) {
      var b = UI.el('button', { type: 'button', title: it.title || it.label || '' });
      if (it.icon) b.innerHTML = UI.icon(it.icon, 14);
      if (it.label) b.appendChild(UI.el('span', { text: it.label }));
      if (it.val === activeVal) b.classList.add('active');
      b.addEventListener('click', function () { onPick(it.val); });
      wrap.appendChild(b);
    });
    return wrap;
  }
  function textInput(value, placeholder, onCommit, cls) {
    var inp = UI.el('input', { class: 'inp' + (cls ? ' ' + cls : ''), type: 'text', value: value == null ? '' : value, placeholder: placeholder || '', spellcheck: 'false' });
    var commit = function () { onCommit(inp.value); };
    inp.addEventListener('change', commit);
    inp.addEventListener('keydown', function (ev) {
      ev.stopPropagation();
      if (ev.key === 'Enter') { ev.preventDefault(); inp.blur(); }
      else if (ev.key === 'Escape') { inp.value = value == null ? '' : value; inp.blur(); }
    });
    return inp;
  }
  function textArea(value, placeholder, onCommit, rows) {
    var ta = UI.el('textarea', { class: 'inp', placeholder: placeholder || '', rows: rows || 4 });
    ta.value = value == null ? '' : value;
    ta.addEventListener('change', function () { onCommit(ta.value); });
    ta.addEventListener('keydown', function (ev) { ev.stopPropagation(); });
    return ta;
  }
  function colorRow(val, opts) {
    var dot = UI.el('button', { type: 'button', class: 'color-dot' + (val ? '' : ' empty'), title: (opts.title || '选择颜色') + '（点击打开调色盘）', 'data-color-anchor': '1' });
    if (val) dot.style.background = Core.hexToRgb(val) ? val : val;
    var inp = UI.el('input', { type: 'color', class: 'sr-color-input', value: toHex6(val, opts.fallback || '#5B7CF6'), tabindex: '-1', 'aria-hidden': 'true' });
    inp.addEventListener('change', function () { opts.onChange(inp.value); });
    dot.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      UI.pickColor(dot, {
        value: toHex6(val, opts.fallback || '#5B7CF6'), title: opts.title || '选择颜色',
        allowClear: !!(val && opts.allowDefault !== false),
        onPick: function (v) { inp.value = v; opts.onChange(v); },
        onClear: function () { opts.onChange(null); }
      });
    });
    var row = UI.el('div', { class: 'color-row' }, [dot, inp, UI.el('span', { class: 'color-val', text: val || '默认' })]);
    if (val && opts.allowDefault !== false) {
      var b = UI.el('button', { class: 'link-btn', type: 'button', text: '默认' });
      b.addEventListener('click', function () { opts.onChange(null); });
      row.appendChild(b);
    }
    return row;
  }

  /* ============================== 节点操作封装 ============================== */
  function patchNode(patch, label) {
    var map = curMap();
    var id = primaryId();
    if (!map || !id) return;
    Store.updateNode(map.id, id, patch, label || '修改节点');
    App.refresh();
  }

  /* ============================== 节点属性页 ============================== */
  function renderNodeTab(body) {
    var map = curMap();
    if (!map) return;
    var sel = App.ui.selection || [];
    if (!sel.length || !map.nodes[sel[sel.length - 1]]) {
      body.appendChild(UI.el('div', { class: 'insp-empty' }, [
        UI.el('div', { class: 'big', text: '🎯' }),
        '在画布中点击选中一个节点，', UI.el('br'), '即可在这里设置样式、表格、批注与附件。'
      ]));
      return;
    }
    if (sel.length > 1) {
      var s2 = section('已选中 ' + sel.length + ' 个节点', 'Ctrl / Shift+单击 增减 · Shift+空白拖动框选');
      s2.appendChild(UI.el('div', { class: 'small-note', text: '多选状态下可批量移动到某个节点下作为子节点、批量删除、复制 / 剪切 / 创建副本；单独样式请单选后调整。' }));
      var row = UI.el('div', { class: 'btn-row', style: { marginTop: '8px' } });
      var bMove = UI.el('button', { class: 'btn primary', type: 'button', html: UI.icon('drillDown', 15) + '<span>批量移动到节点…</span>' });
      bMove.addEventListener('click', function () { App.startMoveNodesFlow(sel); });
      var bDel = UI.el('button', { class: 'btn danger', type: 'button', html: UI.icon('trash', 15) + '<span>删除所选节点</span>' });
      bDel.addEventListener('click', function () { App.deleteSelection(); });
      var bCopy = UI.el('button', { class: 'btn', type: 'button', text: '复制' });
      bCopy.addEventListener('click', function () { App.copySelection(false); });
      var bCut = UI.el('button', { class: 'btn', type: 'button', text: '剪切' });
      bCut.addEventListener('click', function () { App.copySelection(true); });
      var bDup = UI.el('button', { class: 'btn', type: 'button', text: '创建副本' });
      bDup.addEventListener('click', function () { App.duplicateSelection(); });
      var bClr = UI.el('button', { class: 'btn', type: 'button', text: '清空选择' });
      bClr.addEventListener('click', function () { App.setSelection([]); });
      row.appendChild(bMove); row.appendChild(bDel); row.appendChild(bCopy); row.appendChild(bCut); row.appendChild(bDup); row.appendChild(bClr);
      s2.appendChild(row);
      body.appendChild(s2);
      return;
    }

    var node = map.nodes[sel[0]];
    var nodeId = node.id;
    var idx = Core.nodeIndex(map);
    var depth = idx.depthOf[nodeId], bIdx = idx.branchOf[nodeId];
    var theme = Core.THEMES[map.theme] || Core.THEMES.fresh;
    var branchColor = theme.palette[((bIdx % theme.palette.length) + theme.palette.length) % theme.palette.length];
    var st = Core.resolveNodeStyle(node, { depth: depth, branchColor: branchColor, theme: theme, compact: map.spacing === 'compact' });

    /* ---------- 文字 ---------- */
    var sText = section('文字', '第 ' + depth + ' 级' + (depth === 0 ? ' · 中心主题' : ''));
    sText.appendChild(textArea(node.text || '', '输入节点文字（支持换行）…', function (v) {
      if (v === (node.text || '')) return;
      var patch = { text: v };
      Store.updateNode(map.id, nodeId, patch, '修改文字');
      /* 新导图默认标题跟随根节点 */
      var mm = Store.mapById(map.id);
      if (mm && depth === 0 && ($titleIsDefault(mm.title)) && v.trim()) Store.renameMap(map.id, v.trim());
      App.refresh();
    }, 2));
    var mdWrap = UI.el('label', { class: 'check-row', style: { margin: '6px 0 3px' }, title: '开启后按 Markdown 渲染节点文字（支持标题、列表、表格、公式、代码块）' });
    var mdChk = UI.el('input', { type: 'checkbox' });
    mdChk.checked = !!node.md;
    mdChk.addEventListener('change', function () { patchNode({ md: mdChk.checked ? true : null }, mdChk.checked ? '开启节点 Markdown 渲染' : '关闭节点 Markdown 渲染'); });
    mdWrap.appendChild(mdChk);
    mdWrap.appendChild(UI.el('span', { text: 'Markdown 渲染（支持 **加粗**、- 列表、$公式$、```代码块```、### 标题）' }));
    sText.appendChild(mdWrap);
    sText.appendChild(UI.el('div', { class: 'small-note', text: '提示：双击节点可直接编辑；编辑时选中一段文字，上方会出现文字格式条（加粗/斜体/下划线/颜色/字号/字体）。这里输入会按纯文本保存；开启 Markdown 渲染后，节点会按 Markdown / 公式 / 代码块排版显示（编辑时仍显示原文）。' }));
    body.appendChild(sText);

    /* ---------- 单元格格式（表格节点选中单元格时显示） ---------- */
    if (node.table && App.ui.tableSel && App.ui.tableSel.nodeId === nodeId) {
      var ts = App.ui.tableSel;
      var rgSel = TableOps.normRange(node.table, ts);
      var sCell = section('单元格格式', '已选 ' + (rgSel.r2 - rgSel.r1 + 1) + ' 行 × ' + (rgSel.c2 - rgSel.c1 + 1) + ' 列');
      sCell.dataset.sec = 'cellformat';
      var cellCommon = function (prop) { return TableOps.getCommonProp(node.table, { r1: rgSel.r1, c1: rgSel.c1, r2: rgSel.r2, c2: rgSel.c2 }, prop); };
      var fontRow = UI.el('div', { class: 'color-row' });
      var cfSel = UI.el('select', { class: 'inp', style: { flex: '1', minWidth: '0' }, title: '单元格字体' });
      var curFF = cellCommon('fontFamily');
      Core.FONTS.forEach(function (f) {
        var op = UI.el('option', { value: f.v, text: f.label === '字体' ? '字体（默认）' : f.label });
        if ((curFF || '') === f.v) op.selected = true;
        cfSel.appendChild(op);
      });
      cfSel.addEventListener('change', function () { TableBar.act('fontFamily', cfSel.value || null); });
      fontRow.appendChild(cfSel);
      var csSel = UI.el('select', { class: 'inp', style: { width: '86px' }, title: '单元格字号' });
      csSel.appendChild(UI.el('option', { value: '', text: '字号（默认）' }));
      var curFS = cellCommon('fontSize');
      Core.FONT_SIZES.forEach(function (n) {
        var op = UI.el('option', { value: String(n), text: n + 'px' });
        if (curFS === n) op.selected = true;
        csSel.appendChild(op);
      });
      csSel.addEventListener('change', function () { TableBar.act('fontSize', csSel.value ? Number(csSel.value) : null); });
      fontRow.appendChild(csSel);
      sCell.appendChild(field('字体', fontRow));

      var cellStyleRow = UI.el('div', { class: 'seg', style: { flex: '1' } });
      [['B', '加粗', cellCommon('bold') === true, 'bold', { fontWeight: '800' }],
       ['I', '斜体', cellCommon('italic') === true, 'italic', { fontStyle: 'italic', fontFamily: 'Georgia, serif' }],
       ['U', '下划线', cellCommon('underline') === true, 'underline', { textDecoration: 'underline' }]].forEach(function (it) {
        var b = UI.el('button', { type: 'button', title: it[1] + '（作用于所选单元格）', text: it[0] });
        Object.keys(it[4]).forEach(function (k) { b.style[k] = it[4][k]; });
        if (it[2]) b.classList.add('active');
        b.addEventListener('click', function () { TableBar.act(it[3]); });
        cellStyleRow.appendChild(b);
      });
      sCell.appendChild(field('字形', cellStyleRow));

      var ccVal = cellCommon('color');
      var ccRow = UI.el('div', { class: 'color-row' });
      ccRow.appendChild(colorRow(ccVal, {
        title: '单元格文字颜色', fallback: '#1F2937',
        onChange: function (v) { if (v) App.recordRecentColor(v); TableBar.act('color', v); }
      }));
      sCell.appendChild(field('文字色', ccRow));
      var recentC = (Store.workspace.settings && Store.workspace.settings.recentColors) || [];
      if (recentC.length) {
        var rr2 = UI.el('div', { class: 'recent-row', style: { marginLeft: '66px' } });
        rr2.appendChild(UI.el('span', { class: 'recent-label', text: '最近：' }));
        recentC.forEach(function (c) {
          var sb = UI.el('button', { class: 'recent-sw', type: 'button', title: '使用最近颜色 ' + c });
          sb.style.background = c;
          sb.addEventListener('click', function () { App.recordRecentColor(c); TableBar.act('color', c); });
          rr2.appendChild(sb);
        });
        sCell.appendChild(rr2);
      }
      var cbgVal = cellCommon('bg');
      sCell.appendChild(field('底色', colorRow(cbgVal, { title: '单元格底色', fallback: '#FFF3BF', onChange: function (v) { TableBar.act('bg', v); } })));
      sCell.appendChild(field('水平对齐', seg(
        [{ val: 'left', label: '左' }, { val: 'center', label: '中' }, { val: 'right', label: '右' }],
        cellCommon('h'), function (v) { TableBar.act('alignH', v); }
      )));
      sCell.appendChild(field('垂直对齐', seg(
        [{ val: 'top', label: '上' }, { val: 'middle', label: '中' }, { val: 'bottom', label: '下' }],
        cellCommon('v'), function (v) { TableBar.act('alignV', v); }
      )));
      var cellMdWrap = UI.el('label', { class: 'check-row', style: { margin: '4px 0 6px' }, title: '开启后单元格按 Markdown 渲染（支持 $公式$、```代码块```、列表、表格）' });
      var cellMdChk = UI.el('input', { type: 'checkbox' });
      cellMdChk.checked = cellCommon('md') === true;
      cellMdChk.addEventListener('change', function () { TableBar.act('mdToggle'); });
      cellMdWrap.appendChild(cellMdChk);
      cellMdWrap.appendChild(UI.el('span', { text: 'Markdown 渲染（$公式$、代码块、列表等）' }));
      sCell.appendChild(cellMdWrap);
      var clearCf = UI.el('button', { class: 'btn small', type: 'button', style: { width: '100%' }, text: '清除所选单元格格式' });
      clearCf.addEventListener('click', function () { TableBar.act('clearFormat'); });
      sCell.appendChild(clearCf);
      /* 该单元格的图片 / 附件（可打开、删除） */
      var anchorCell = TableOps.anchorAt(node.table, rgSel.r1, rgSel.c1);
      var cellAtts = (anchorCell && anchorCell.cell.attachments) || [];
      if (cellAtts.length) {
        var caTitle = UI.el('div', { class: 'small-note', style: { margin: '8px 0 4px', fontWeight: '700', color: '#6B7280' }, text: '单元格图片 / 附件（' + cellAtts.length + '）' });
        sCell.appendChild(caTitle);
        cellAtts.forEach(function (a) {
          var rowA = UI.el('div', { class: 'att-item', style: { marginBottom: '4px' } });
          rowA.appendChild(UI.el('span', { class: 'att-ic', text: a.kind === 'image' ? '🖼️' : fileEmoji(a) }));
          var nm = UI.el('span', { class: 'att-name', text: a.name || '未命名文件', title: '点击打开：' + (a.name || '') });
          nm.addEventListener('click', function () { App.openAttachment(a); });
          rowA.appendChild(nm);
          rowA.appendChild(UI.el('span', { class: 'att-size', text: Core.fmtSize(a.size) }));
          var bO = UI.el('button', { type: 'button', class: 'att-act', title: '打开', text: '打开' });
          bO.addEventListener('click', function () { App.openAttachment(a); });
          var bD = UI.el('button', { type: 'button', class: 'del', title: '删除', html: UI.icon('trash', 14) });
          bD.addEventListener('click', function () {
            Store.tableMutate(map.id, nodeId, '移除单元格' + (a.kind === 'image' ? '图片' : '附件'), function (tt) { return TableOps.removeAttachment(tt, anchorCell.r, anchorCell.c, a.id); });
            App.refresh();
          });
          rowA.appendChild(bO); rowA.appendChild(bD);
          sCell.appendChild(rowA);
        });
      }
      body.appendChild(sCell);
    }

    /* ---------- 样式 ---------- */
    var sStyle = section('样式', '未设置的项跟随主题');
    if (nodeId !== map.rootId) {
      var dirItems = [
        { val: '', label: '继承', title: '继承上级节点的方向（默认向右）' },
        { val: 'right', label: '右', title: '排布在父节点右侧' },
        { val: 'left', label: '左', title: '排布在父节点左侧' },
        { val: 'down', label: '下', title: '排布在父节点下方' },
        { val: 'up', label: '上', title: '排布在父节点上方' }
      ];
      sStyle.appendChild(field('方向', seg(dirItems, node.dir || '', function (v) { App.setNodeDir(nodeId, v || null); })));
      sStyle.appendChild(UI.el('div', { class: 'small-note', style: { margin: '-4px 0 8px 66px' }, text: map.layout === 'custom' ? '自定义方向布局：方向相对父节点；未设置时继承上级方向，子节点跟随上级方向。' : '手动选择方向后，布局会自动切换为「自定义方向」；同一父节点下的子节点可分别朝不同方向展开。' }));
    }
    sStyle.appendChild(field('形状', seg(
      [{ val: 'roundRect', label: '圆角' }, { val: 'rect', label: '矩形' }, { val: 'capsule', label: '胶囊' }, { val: 'underline', label: '下划线' }, { val: 'none', label: '无边框' }],
      node.shape || st.shape,
      function (v) { patchNode({ shape: v }, '修改形状'); }
    )));

    /* 填充：快捷色 + 自定义 */
    var fillWrap = UI.el('div', { class: 'swatches' });
    var bDefault = UI.el('button', { class: 'sw sw-default' + (!node.fill ? ' active' : ''), type: 'button', title: '跟随主题填充', text: '默' });
    bDefault.addEventListener('click', function () { patchNode({ fill: null }, '恢复默认填充'); });
    fillWrap.appendChild(bDefault);
    var quick = ['#FFFFFF', Core.lighten(branchColor, 0.86)];
    theme.palette.slice(0, 5).forEach(function (c) { quick.push(Core.lighten(c, 0.84)); });
    quick.forEach(function (c) {
      var b = UI.el('button', { class: 'sw' + (node.fill && String(node.fill).toLowerCase() === c.toLowerCase() ? ' active' : ''), type: 'button', title: c });
      b.style.background = c;
      b.addEventListener('click', function () { patchNode({ fill: c }, '修改填充色'); });
      fillWrap.appendChild(b);
    });
    var fillDot = UI.el('button', { type: 'button', class: 'color-dot' + (node.fill ? '' : ' empty'), title: '自定义填充色（点击打开调色盘）', 'data-color-anchor': '1' });
    if (node.fill) fillDot.style.background = node.fill;
    var fillInp = UI.el('input', { type: 'color', class: 'sr-color-input', value: toHex6(node.fill, '#5B7CF6'), tabindex: '-1', 'aria-hidden': 'true' });
    fillInp.addEventListener('change', function () { patchNode({ fill: fillInp.value }, '修改填充色'); });
    fillDot.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      UI.pickColor(fillDot, {
        value: toHex6(node.fill, '#5B7CF6'), title: '自定义填充色', allowClear: !!node.fill,
        onPick: function (v) { fillInp.value = v; patchNode({ fill: v }, '修改填充色'); },
        onClear: function () { patchNode({ fill: null }, '清除填充色'); }
      });
    });
    fillWrap.appendChild(fillDot); fillWrap.appendChild(fillInp);
    sStyle.appendChild(field('填充', fillWrap));

    sStyle.appendChild(field('文字色', colorRow(node.textColor, {
      title: '文字颜色', onChange: function (v) {
        if (v) App.recordRecentColor(v);
        patchNode({ textColor: v }, '修改文字颜色');
      }
    })));
    (function () {
      var recent = (Store.workspace.settings && Store.workspace.settings.recentColors) || [];
      if (!recent.length) return;
      var rr = UI.el('div', { class: 'recent-row' });
      rr.appendChild(UI.el('span', { class: 'recent-label', text: '最近使用：' }));
      recent.forEach(function (c) {
        var sb = UI.el('button', { class: 'recent-sw', type: 'button', title: '使用最近颜色 ' + c });
        sb.style.background = c;
        if (node.textColor && String(node.textColor).toLowerCase() === c.toLowerCase()) sb.style.boxShadow = '0 0 0 2px #1F2937';
        sb.addEventListener('click', function () { App.recordRecentColor(c); patchNode({ textColor: c }, '修改文字颜色'); });
        rr.appendChild(sb);
      });
      rr.appendChild(UI.el('span', { class: 'recent-label', text: '（调色盘选色后自动记录）' }));
      sStyle.appendChild(rr);
    })();

    /* 边框：颜色 + 粗细 */
    var borderRow = UI.el('div', { class: 'color-row' });
    var bDot = UI.el('button', { type: 'button', class: 'color-dot' + (node.borderColor ? '' : ' empty'), title: '边框颜色（点击打开调色盘）', 'data-color-anchor': '1' });
    if (node.borderColor) bDot.style.background = node.borderColor;
    var bInp = UI.el('input', { type: 'color', class: 'sr-color-input', value: toHex6(node.borderColor, '#94A3B8'), tabindex: '-1', 'aria-hidden': 'true' });
    bInp.addEventListener('change', function () { patchNode({ borderColor: bInp.value }, '修改边框颜色'); });
    bDot.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      UI.pickColor(bDot, {
        value: toHex6(node.borderColor, '#94A3B8'), title: '边框颜色', allowClear: !!node.borderColor,
        onPick: function (v) { bInp.value = v; patchNode({ borderColor: v }, '修改边框颜色'); },
        onClear: function () { patchNode({ borderColor: null }, '清除边框颜色'); }
      });
    });
    borderRow.appendChild(bDot); borderRow.appendChild(bInp);
    var bwSel = UI.el('select', { class: 'inp', style: { width: '74px' }, title: '边框宽度' });
    [['默认', ''], ['0 px', '0'], ['1 px', '1'], ['2 px', '2'], ['3 px', '3'], ['4 px', '4']].forEach(function (o) {
      var op = UI.el('option', { value: o[1], text: o[0] });
      if (String(node.borderWidth == null ? '' : node.borderWidth) === o[1]) op.selected = true;
      bwSel.appendChild(op);
    });
    bwSel.addEventListener('change', function () { patchNode({ borderWidth: bwSel.value === '' ? null : Number(bwSel.value) }, '修改边框宽度'); });
    borderRow.appendChild(bwSel);
    sStyle.appendChild(field('边框', borderRow));

    /* 字号 + B I U */
    var fontRow = UI.el('div', { class: 'color-row' });
    var fsSel = UI.el('select', { class: 'inp', style: { width: '62px' }, title: '字号' });
    var sizes = [11, 12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 26, 28, 32, 36];
    if (sizes.indexOf(st.fontSize) < 0) sizes.push(st.fontSize);
    sizes.sort(function (a, b) { return a - b; });
    sizes.forEach(function (n) {
      var op = UI.el('option', { value: String(n), text: n + 'px' });
      if (n === st.fontSize) op.selected = true;
      fsSel.appendChild(op);
    });
    fsSel.addEventListener('change', function () { patchNode({ fontSize: Number(fsSel.value) }, '修改字号'); });
    fontRow.appendChild(fsSel);
    var styleGrp = UI.el('div', { class: 'seg', style: { flex: '1' } });
    var boldOn = st.fontWeight >= 700;
    [['B', '加粗', boldOn, 'bold', { fontWeight: '800' }], ['I', '斜体', !!node.italic, 'italic', { fontStyle: 'italic', fontFamily: 'Georgia, serif' }], ['U', '下划线', !!node.underline, 'underline', { textDecoration: 'underline' }]].forEach(function (it) {
      var b = UI.el('button', { type: 'button', title: it[1], text: it[0] });
      Object.keys(it[4]).forEach(function (k) { b.style[k] = it[4][k]; });
      if (it[2]) b.classList.add('active');
      b.addEventListener('click', function () {
        if (it[3] === 'bold') patchNode({ bold: !boldOn }, '修改加粗');
        else if (it[3] === 'italic') patchNode({ italic: !node.italic }, '修改斜体');
        else patchNode({ underline: !node.underline }, '修改下划线');
      });
      styleGrp.appendChild(b);
    });
    fontRow.appendChild(styleGrp);
    sStyle.appendChild(field('字号', fontRow));

    sStyle.appendChild(field('对齐', seg(
      [{ val: 'left', label: '左对齐' }, { val: 'center', label: '居中' }, { val: 'right', label: '右对齐' }],
      st.textAlign,
      function (v) { patchNode({ align: v }, '修改对齐'); }
    )));

    sStyle.appendChild(field('连线色', colorRow(node.lineColor, { title: '该节点连线（分支线）颜色', fallback: branchColor, onChange: function (v) { patchNode({ lineColor: v }, '修改连线颜色'); } })));

    /* 标记 */
    var mkTitle = UI.el('div', { class: 'field', style: { marginBottom: '4px' } }, [ UI.el('label', { text: '标记' }) ]);
    sStyle.appendChild(mkTitle);
    var grid = UI.el('div', { class: 'marker-grid', style: { marginBottom: '10px' } });
    Core.MARKERS.forEach(function (m) {
      var has = node.markers && node.markers.indexOf(m.id) >= 0;
      var b = UI.el('button', { class: 'mk-btn' + (has ? ' active' : ''), type: 'button', title: m.name, text: m.icon });
      b.addEventListener('click', function () {
        var arr = (node.markers || []).slice();
        var i = arr.indexOf(m.id);
        if (i >= 0) arr.splice(i, 1); else arr.push(m.id);
        patchNode({ markers: arr.length ? arr : null }, '修改标记');
      });
      grid.appendChild(b);
    });
    sStyle.appendChild(grid);
    var clearBtn = UI.el('button', { class: 'btn small', type: 'button', style: { width: '100%', marginTop: '2px' }, text: '清除该节点的全部自定义样式' });
    clearBtn.addEventListener('click', function () {
      patchNode({ shape: null, fill: null, textColor: null, borderColor: null, borderWidth: null, fontSize: null, bold: null, italic: null, underline: null, align: null, lineColor: null, markers: null }, '清除节点样式');
    });
    sStyle.appendChild(clearBtn);
    body.appendChild(sStyle);

    /* ---------- 内容 ---------- */
    var sContent = section('内容', '链接 · 图片 · 下钻关联');
    sContent.dataset.sec = 'content';
    var linkRow = UI.el('div', { class: 'color-row' });
    linkRow.appendChild(textInput(node.hyperlink || '', 'https://… 或粘贴节点链接 mmap://node/…', function (v) {
      v = String(v || '').trim();
      if (!v) { if (node.hyperlink) patchNode({ hyperlink: null }, '清除超链接'); return; }
      /* 粘贴的是「节点链接」（右键节点 → 复制节点链接）时，自动转为节点内链（支持跨导图） */
      var parsed = Store.parseNodeLinkUri(v);
      if (parsed) {
        var pm = Store.mapById(parsed.mapId);
        if (pm && pm.nodes[parsed.nodeId]) {
          var res = Store.setNodeLinkNode(map.id, nodeId, parsed.nodeId, parsed.mapId === map.id ? null : parsed.mapId);
          if (node.hyperlink) Store.updateNode(map.id, nodeId, { hyperlink: null }, '转换为节点内链');
          App.refresh();
          UI.toast(res.ok ? ('已识别节点链接 → 关联到《' + pm.title + '》的节点，点击 ↪ 图标跳转') : (res.message || '节点链接未变化'), res.ok ? 'success' : 'warn', 2600);
          return;
        }
        UI.toast('节点链接指向的导图或节点已不存在', 'warn', 2400);
        return;
      }
      if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(v)) v = 'https://' + v;
      if (v === (node.hyperlink || '')) return;
      patchNode({ hyperlink: v }, '修改超链接');
    }));
    if (node.hyperlink) {
      var openLink = UI.el('button', { class: 'link-btn', type: 'button', text: '打开' });
      openLink.addEventListener('click', function () { window.open(node.hyperlink, '_blank', 'noopener'); });
      linkRow.appendChild(openLink);
    }
    sContent.appendChild(field('超链接', linkRow));
    var linkDlgRow = UI.el('div', { class: 'btn-row', style: { margin: '-2px 0 9px 66px' } });
    var bLinkDlg = UI.el('button', { class: 'btn small', type: 'button', html: UI.icon('link', 14) + '<span>超链接 / 链接到节点…（搜索选择任意导图节点）</span>' });
    bLinkDlg.addEventListener('click', function () { if (typeof App.openHyperlinkDialog === 'function') App.openHyperlinkDialog(nodeId); else App.openNodeLinkPanel(nodeId); });
    linkDlgRow.appendChild(bLinkDlg);
    sContent.appendChild(linkDlgRow);
    sContent.appendChild(UI.el('div', { class: 'small-note', style: { margin: '-3px 0 9px 66px' }, text: '可填外部网址；也可粘贴节点链接（mmap://node/…，右键任意节点 →「复制节点链接」），粘贴后自动变成节点内链。' }));

    var imgRow = UI.el('div', { class: 'btn-row' });
    var bImg = UI.el('button', { class: 'btn small', type: 'button', text: node.image ? '更换图片' : '选择图片' });
    bImg.addEventListener('click', function () { App.pickImage(); });
    imgRow.appendChild(bImg);
    if (node.image) {
      var bImgPrev = UI.el('button', { class: 'btn small', type: 'button', text: '预览' });
      bImgPrev.addEventListener('click', function () { App.previewImage(node.image); });
      var bImgDel = UI.el('button', { class: 'btn small danger', type: 'button', text: '移除' });
      bImgDel.addEventListener('click', function () { patchNode({ image: null }, '移除图片'); });
      imgRow.appendChild(bImgPrev);
      imgRow.appendChild(bImgDel);
    }
    sContent.appendChild(field('图片', imgRow));
    sContent.appendChild(UI.el('div', { class: 'small-note', style: { margin: '-3px 0 9px 66px' }, text: '图片以 🖼 图标显示在节点中，不撑大节点；点击图标预览，可下载后用电脑默认软件打开。' }));

    /* 节点内链（超链接到本导图或其它导图内的节点） */
    var linkNodeCard = UI.el('div', { class: 'drill-card', style: { background: '#F8FAFF', borderColor: '#DDE5FF' } });
    linkNodeCard.dataset.sec = 'nodelink';
    linkNodeCard.appendChild(UI.el('div', { class: 'dc-title', html: UI.icon('link', 14) + '<span>节点内链（可链接到本导图或其它导图的节点，含表格节点）</span>' }));
    var nodeDisp = function (n) {
      if (n.table) {
        var base = n.text ? n.text.replace(/\s+/g, ' ').trim() : '表格节点';
        return '▦ ' + Core.truncate(base, 18) + '（' + n.table.rows + '×' + n.table.cols + '）';
      }
      return (n.text || '（空节点）').replace(/\s+/g, ' ');
    };
    var curLink = node.linkNodeId ? Store.resolveNodeLink(map, node) : null;
    if (curLink) {
      var curLabel = '当前链接：' + (curLink.mapId !== map.id ? '《' + curLink.mapTitle + '》 › ' : '') + Core.truncate((curLink.text || '未命名').replace(/\s+/g, ' '), 24);
      linkNodeCard.appendChild(UI.el('div', { style: { fontSize: '12.5px', marginBottom: '7px', lineHeight: '1.5' }, text: curLabel }));
      var lnRow = UI.el('div', { class: 'btn-row', style: { marginBottom: '7px' } });
      var bJump = UI.el('button', { class: 'btn small primary', type: 'button', html: UI.icon('link', 14) + '<span>跳转到该节点</span>' });
      bJump.addEventListener('click', function () { App.jumpToNode(curLink.nodeId, curLink.mapId); });
      var bUnlinkNode = UI.el('button', { class: 'btn small', type: 'button', text: '解除链接' });
      bUnlinkNode.addEventListener('click', function () { Store.setNodeLinkNode(map.id, nodeId, null); App.refresh(); });
      lnRow.appendChild(bJump); lnRow.appendChild(bUnlinkNode);
      linkNodeCard.appendChild(lnRow);
    } else {
      linkNodeCard.appendChild(UI.el('div', { class: 'small-note', style: { marginBottom: '7px' }, text: '把本节点链接到本导图或其它导图的任意节点：点击节点上的 ↪ 图标即可跳转并定位（跨导图会自动切换并定位目标导图）。' }));
    }
    var nodeSel = UI.el('select', { class: 'inp', style: { marginBottom: '7px' }, title: '选择要跳转到的节点（可按导图分组选择）' });
    nodeSel.appendChild(UI.el('option', { value: '', text: curLink ? '— 改链到其他节点 —' : '选择要跳转到的节点…' }));
    var wsAll = Store.workspace;
    /* 先排当前导图，再排其它导图；跨导图选项兼容旧浏览器用 optgroup 分组 */
    (function () {
      var ordered = [map];
      wsAll.maps.forEach(function (m) { if (m.id !== map.id) ordered.push(m); });
      ordered.forEach(function (m) {
        var grp = document.createElement('optgroup');
        grp.label = (m.id === map.id ? '当前导图' : '其它导图') + '《' + (m.title || '未命名导图') + '》';
        var mIdx = Core.nodeIndex(m);
        mIdx.flat.forEach(function (f) {
          if (m.id === map.id && f.id === nodeId) return;
          var tn = m.nodes[f.id]; if (!tn) return;
          var label = (f.depth ? new Array(Math.min(f.depth, 6) + 1).join('　') + '↳ ' : '') + Core.truncate(nodeDisp(tn), 24);
          var op = UI.el('option', { value: m.id + '|' + f.id, text: label });
          if (curLink && curLink.mapId === m.id && curLink.nodeId === f.id) op.selected = true;
          grp.appendChild(op);
        });
        if (grp.children.length) nodeSel.appendChild(grp);
      });
    })();
    nodeSel.addEventListener('change', function () {
      if (!nodeSel.value) return;
      var p = nodeSel.value.split('|');
      var tMap = p[0], tNode = p[1];
      var res = Store.setNodeLinkNode(map.id, nodeId, tNode, tMap === map.id ? null : tMap);
      if (!res.ok) UI.toast(res.message || '设置节点链接失败', 'warn');
      else {
        var tm = Store.mapById(tMap);
        UI.toast(tMap === map.id ? '已设置节点内链，点击节点上的 ↪ 图标即可跳转' : '已设置跨导图内链 → 《' + (tm ? tm.title : '其它导图') + '》，点击 ↪ 图标即可跳转', 'success', 2400);
      }
      App.refresh();
    });
    linkNodeCard.appendChild(nodeSel);
    var bPickTarget = UI.el('button', { class: 'btn small', type: 'button', style: { width: '100%' }, html: UI.icon('link', 14) + '<span>在画布上点击选择目标节点（当前导图）</span>' });
    bPickTarget.addEventListener('click', function () { App.startNodeLinkFlow(nodeId); });
    linkNodeCard.appendChild(bPickTarget);
    var bCopyLink = UI.el('button', { class: 'btn small', type: 'button', style: { width: '100%', marginTop: '6px' }, html: UI.icon('copy', 14) + '<span>复制本节点链接（可粘贴到其它节点超链接）</span>' });
    bCopyLink.addEventListener('click', function () { if (typeof App.copyNodeLink === 'function') App.copyNodeLink(nodeId); });
    linkNodeCard.appendChild(bCopyLink);
    sContent.appendChild(linkNodeCard);

    /* 下钻关联 */
    var drillBox = UI.el('div', { class: 'drill-card' });
    var linked = node.linkMapId ? Store.mapById(node.linkMapId) : null;
    drillBox.appendChild(UI.el('div', { class: 'dc-title', html: UI.icon('drillDown', 14) + '<span>下钻关联（子导图）</span>' }));
    if (linked) {
      drillBox.appendChild(UI.el('div', { style: { fontSize: '12.5px', marginBottom: '7px', lineHeight: '1.5' }, text: '当前关联：《' + linked.title + '》' }));
      var dRow = UI.el('div', { class: 'btn-row' });
      var bGo = UI.el('button', { class: 'btn small primary', type: 'button', html: UI.icon('drillDown', 14) + '<span>下钻进入</span>' });
      bGo.addEventListener('click', function () { App.drillDown(nodeId); });
      var bUn = UI.el('button', { class: 'btn small', type: 'button', text: '解除关联' });
      bUn.addEventListener('click', function () {
        Store.setNodeLink(map.id, nodeId, null);
        UI.toast('已解除关联，子导图保留在导图列表中');
        App.refresh();
      });
      dRow.appendChild(bGo); dRow.appendChild(bUn);
      drillBox.appendChild(dRow);
    } else {
      drillBox.appendChild(UI.el('div', { class: 'small-note', style: { marginBottom: '7px' }, text: '为节点绑定一张独立子导图：点击节点上的「下钻」标签即可进入该导图，实现多章节笔记。' }));
    }
    var selMap = UI.el('select', { class: 'inp', style: { marginBottom: '7px' } });
    selMap.appendChild(UI.el('option', { value: '', text: linked ? '— 改绑到其他导图 —' : '选择已有导图进行关联…' }));
    Store.workspace.maps.forEach(function (m) {
      if (m.id === map.id) return;
      var op = UI.el('option', { value: m.id, text: (m.parentMapId ? '　↳ ' : '') + m.title });
      if (linked && m.id === linked.id) op.selected = true;
      selMap.appendChild(op);
    });
    selMap.addEventListener('change', function () {
      if (!selMap.value) return;
      var res = Store.setNodeLink(map.id, nodeId, selMap.value);
      if (!res.ok) { UI.toast(res.message || '关联失败', 'warn'); }
      else UI.toast('已关联子导图，可点击「下钻」进入');
      App.refresh();
    });
    drillBox.appendChild(selMap);
    var newChild = UI.el('button', { class: 'btn small', type: 'button', style: { width: '100%' }, html: UI.icon('plus', 14) + '<span>新建子导图并关联</span>' });
    newChild.addEventListener('click', function () { App.createChildMapFlow(nodeId); });
    drillBox.appendChild(newChild);
    sContent.appendChild(drillBox);
    body.appendChild(sContent);

    /* ---------- 表格 ---------- */
    var sTable = section('表格', node.table ? (node.table.rows + ' 行 × ' + node.table.cols + ' 列') : '把节点变成表格');
    if (node.table) {
      sTable.appendChild(UI.el('div', { class: 'small-note', style: { marginBottom: '8px' }, text: '表格工具栏显示在画布上方：插入/删除行列、合并/拆分、水平/垂直对齐、加粗、底色、首行表头。合并单元格时文字会换行并入，不会丢失。' }));
      /* 表格尺寸：整体宽高 / 最后一列宽 / 最后一行高（与画布拖拽手柄双向同步） */
      var tm0 = App.tableMetrics ? App.tableMetrics(nodeId) : null;
      if (tm0) {
        var dimBox = UI.el('div', { class: 'tsize-box', 'data-sec': 'tablesize' });
        dimBox.appendChild(UI.el('div', { class: 'tsize-title', text: '表格尺寸（px）：拖动节点或表格边框时双向同步' }));
        function dimRow(label, key, value, tip) {
          var row = UI.el('div', { class: 'tsize-row' });
          row.appendChild(UI.el('span', { class: 'tsize-lab', text: label }));
          var inp = UI.el('input', { class: 'inp tsize-inp', type: 'number', min: key.indexOf('W') >= 0 || key === 'lastColW' || key === 'totalW' ? '30' : '24', max: key === 'totalW' || key === 'lastColW' ? '2000' : '1600', step: '1', value: String(value), title: tip || label });
          row.appendChild(inp);
          var btn = UI.el('button', { class: 'btn small tsize-apply', type: 'button', text: '应用' });
          var apply = function () {
            var v = Number(inp.value);
            if (!isFinite(v) || v <= 0) { UI.toast('请输入大于 0 的像素值', 'warn'); return; }
            var patch = {}; patch[key] = v;
            var labels = { totalW: '调整表格整体宽度', lastColW: '调整最后一列宽度', totalH: '调整表格整体高度', lastRowH: '调整最后一行高度' };
            if (App.setTableDims(nodeId, patch, labels[key])) UI.toast(labels[key] + '为 ' + Math.round(v) + 'px（可 Ctrl+Z 撤销）', 'success', 1600);
          };
          btn.addEventListener('click', apply);
          inp.addEventListener('keydown', function (ev) { ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); apply(); } });
          row.appendChild(btn);
          return row;
        }
        dimBox.appendChild(dimRow('整体宽', 'totalW', tm0.totalW, '表格整体宽度（px），节点宽度同步变化'));
        dimBox.appendChild(dimRow('末列宽', 'lastColW', tm0.cols[tm0.cols.length - 1], '最后一列宽度（px）'));
        dimBox.appendChild(dimRow('整体高', 'totalH', tm0.totalH, '表格整体高度（px），节点高度同步变化'));
        dimBox.appendChild(dimRow('末行高', 'lastRowH', tm0.rows[tm0.rows.length - 1], '最后一行高度（px）'));
        sTable.appendChild(dimBox);
      }
      var tRow = UI.el('div', { class: 'btn-row' });
      var bAll = UI.el('button', { class: 'btn small', type: 'button', text: '选中全部单元格' });
      bAll.addEventListener('click', function () {
        App.ui.tableSel = { nodeId: nodeId, r1: 0, c1: 0, r2: node.table.rows - 1, c2: node.table.cols - 1 };
        App.refresh();
      });
      var bRm = UI.el('button', { class: 'btn small danger', type: 'button', text: '取消表格' });
      bRm.addEventListener('click', function () {
        UI.confirm({ title: '取消表格', message: '确定把该表格节点恢复为普通节点吗？表格中的内容将被移除（可撤销）。', okText: '取消表格', danger: true }).then(function (yes) {
          if (yes) { Store.removeTable(map.id, nodeId); App.ui.tableSel = null; App.refresh(); }
        });
      });
      tRow.appendChild(bAll); tRow.appendChild(bRm);
      sTable.appendChild(tRow);
    } else {
      var bCv = UI.el('button', { class: 'btn small', type: 'button', style: { width: '100%' }, html: UI.icon('table', 14) + '<span>转换为表格（3 行 × 3 列）</span>' });
      bCv.addEventListener('click', function () {
        if (Store.convertToTable(map.id, nodeId)) {
          App.ui.tableSel = { nodeId: nodeId, r1: 0, c1: 0, r2: 0, c2: 0 };
          App.refresh();
          UI.toast('已转换为表格：双击单元格输入，拖动框选多个单元格');
        }
      });
      sTable.appendChild(bCv);
      sTable.appendChild(UI.el('div', { class: 'small-note', style: { marginTop: '6px' }, text: '节点上的文字会保留为表格标题。' }));
    }
    sTable.appendChild(UI.el('div', { class: 'small-note', style: { marginTop: '6px' }, text: '提示：选中单元格后可用上方表格工具栏 / 右键菜单给单元格添加图片、附件（显示为 🖼 / 📎 角标，不撑大单元格，点击打开）；双击单元格编辑时选中一段文字，可用上方格式条单独设置字体、字号、颜色、加粗等。' }));
    body.appendChild(sTable);

    /* ---------- 概要 / 联系线 编辑 ---------- */
    var mapSums = map.summaries || [], mapRels = map.relationships || [];
    if (App.ui.summaryId) {
      var sm = mapSums.filter(function (x) { return x.id === App.ui.summaryId; })[0];
      if (sm) {
        var sSm = section('概要', '第 ' + (sm.start + 1) + '–' + (sm.end + 1) + ' 个子节点');
        sSm.appendChild(textInput(sm.text, '概要文字', function (v) {
          Store.updateSummary(map.id, sm.id, { text: v || '概要' });
          App.refresh();
        }));
        var bSmDel = UI.el('button', { class: 'btn small danger', type: 'button', style: { marginTop: '7px' }, text: '删除概要' });
        bSmDel.addEventListener('click', function () { Store.deleteSummary(map.id, sm.id); App.ui.summaryId = null; App.refresh(); });
        sSm.appendChild(bSmDel);
        sSm.dataset.sec = 'summary';
        body.appendChild(sSm);
      }
    }
    if (App.ui.relId) {
      var rl = mapRels.filter(function (x) { return x.id === App.ui.relId; })[0];
      if (rl) {
        var sRl = section('联系线', '在两个节点间绘制虚线箭头');
        sRl.appendChild(field('文字', textInput(rl.text, '联系说明', function (v) {
          Store.updateRelationship(map.id, rl.id, { text: v || '联系' });
          App.refresh();
        })));
        sRl.appendChild(field('颜色', colorRow(rl.color, { title: '联系线颜色', fallback: '#64748B', onChange: function (v) { Store.updateRelationship(map.id, rl.id, { color: v }); App.refresh(); } })));
        var dchkWrap = UI.el('label', { class: 'check-row' });
        var dchk = UI.el('input', { type: 'checkbox' });
        dchk.checked = rl.dashed !== false;
        dchk.addEventListener('change', function () { Store.updateRelationship(map.id, rl.id, { dashed: dchk.checked }); App.refresh(); });
        dchkWrap.appendChild(dchk); dchkWrap.appendChild(UI.el('span', { text: '虚线' }));
        sRl.appendChild(dchkWrap);
        var bRlDel = UI.el('button', { class: 'btn small danger', type: 'button', text: '删除联系线' });
        bRlDel.addEventListener('click', function () { Store.deleteRelationship(map.id, rl.id); App.ui.relId = null; App.refresh(); });
        sRl.appendChild(bRlDel);
        sRl.dataset.sec = 'rel';
        body.appendChild(sRl);
      }
    }

    /* ---------- 边界 ---------- */
    var myBounds = (map.boundaries || []).filter(function (b) { return b.nodeId === nodeId; });
    var sBnd = section('边界', '虚线框圈住该节点及其所有下级');
    if (!myBounds.length) {
      var bAddBnd = UI.el('button', { class: 'btn small', type: 'button', style: { width: '100%' }, html: UI.icon('boundary', 14) + '<span>为此节点添加边界</span>' });
      bAddBnd.addEventListener('click', function () { App.addBoundaryFor(nodeId); });
      sBnd.appendChild(bAddBnd);
    } else {
      myBounds.forEach(function (b) {
        var r = UI.el('div', { class: 'color-row', style: { marginBottom: '7px' } });
        r.appendChild(colorRow(b.color, { title: '边界颜色', fallback: branchColor, onChange: function (v) { Store.updateBoundary(map.id, b.id, { color: v }); App.refresh(); } }));
        sBnd.appendChild(r);
        var t = textInput(b.text, '边界标签（留空则不显示）', function (v) { Store.updateBoundary(map.id, b.id, { text: v }); App.refresh(); });
        sBnd.appendChild(t);
        var bDelBnd = UI.el('button', { class: 'btn small danger', type: 'button', style: { marginTop: '7px' }, text: '删除边界' });
        bDelBnd.addEventListener('click', function () { Store.deleteBoundary(map.id, b.id); App.refresh(); });
        sBnd.appendChild(bDelBnd);
      });
    }
    body.appendChild(sBnd);

    /* ---------- 备注 ---------- */
    var sNote = section('备注', node.note && String(node.note).trim() ? '节点上显示 📝' : '');
    sNote.dataset.sec = 'note';
    sNote.appendChild(textArea(node.note || '', '写详细说明、公式、易错点…（失焦自动保存）', function (v) {
      if (v === (node.note || '')) return;
      patchNode({ note: v.trim() ? v : null }, '修改备注');
    }, 4));
    body.appendChild(sNote);

    /* ---------- 批注（独立弹窗查看与编辑） ---------- */
    var comments = node.comments || [];
    var sCm = section('批注', comments.length ? comments.length + ' 条' : '弹窗查看 · 支持 Markdown 预览');
    sCm.dataset.sec = 'comments';
    sCm.appendChild(UI.el('div', { class: 'small-note', style: { marginBottom: '8px' }, text: '批注在独立弹窗中查看 / 新增 / 修改 / 删除，支持 Markdown 实时预览，内容长也不受侧栏宽度限制。' }));
    var openCm = UI.el('button', { class: 'btn small primary', type: 'button', style: { width: '100%' }, html: UI.icon('message', 15) + '<span>打开批注窗口（' + comments.length + ' 条）</span>' });
    openCm.addEventListener('click', function () { App.openCommentsDialog(nodeId, map.id); });
    sCm.appendChild(openCm);
    if (comments.length) {
      var latest = comments[comments.length - 1];
      var latestBox = UI.el('div', { class: 'comment-item' + (latest.resolved ? ' resolved' : ''), style: { marginTop: '8px', cursor: 'pointer' }, title: '点击打开批注窗口' });
      latestBox.appendChild(UI.el('div', { class: 'cm-head' }, [
        UI.el('span', { class: 'cm-author', text: latest.author || '我' }),
        UI.el('span', { text: Core.fmtTime(latest.createdAt) }),
        latest.resolved ? UI.el('span', { class: 'cm-badge', text: '已解决' }) : null
      ]));
      var mdPrev = UI.el('div', { class: 'cm-body md-view' });
      mdPrev.innerHTML = Core.renderMarkdown(latest.text || '');
      latestBox.appendChild(mdPrev);
      var cmActs = UI.el('div', { class: 'cm-acts' });
      var bCmEdit = UI.el('button', { type: 'button', class: 'cm-act-btn', text: '编辑' });
      var bCmDel = UI.el('button', { type: 'button', class: 'cm-act-btn danger', text: '删除' });
      bCmEdit.addEventListener('click', function (ev) { ev.stopPropagation(); App.openCommentsDialog(nodeId, map.id, { editId: latest.id }); });
      bCmDel.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (Store.deleteComment(map.id, nodeId, latest.id)) { App.refresh(); UI.toast('批注已删除（Ctrl+Z 可撤销）'); }
      });
      cmActs.appendChild(bCmEdit); cmActs.appendChild(bCmDel);
      latestBox.appendChild(cmActs);
      latestBox.addEventListener('click', function () { App.openCommentsDialog(nodeId, map.id); });
      sCm.appendChild(latestBox);
    }
    body.appendChild(sCm);

    /* ---------- 附件 ---------- */
    var atts = node.attachments || [];
    var sAtt = section('附件', atts.length ? atts.length + ' 个 · 随工程保存' : '文件内容会嵌入工程');
    sAtt.dataset.sec = 'attachments';
    atts.forEach(function (a) {
      var item = UI.el('div', { class: 'att-item' }, [
        UI.el('span', { class: 'att-ic', text: fileEmoji(a) }),
        UI.el('span', { class: 'att-name', text: a.name || '未命名文件', title: '点击打开：' + (a.name || '') + '（可选择浏览器预览 / 电脑默认软件打开 / 选择打开方式 / 下载）' }),
        UI.el('span', { class: 'att-size', text: Core.fmtSize(a.size) })
      ]);
      item.querySelector('.att-name').addEventListener('click', function () { App.openAttachment(a); });
      var bOpen = UI.el('button', { type: 'button', class: 'att-act att-open', title: '打开附件', text: '打开' });
      bOpen.addEventListener('click', function () { App.openAttachment(a); });
      var bDown = UI.el('button', { type: 'button', class: 'att-act att-download', title: '下载附件', text: '下载' });
      bDown.addEventListener('click', function () { App.downloadAttachment(a); UI.toast('已下载「' + (a.name || '附件') + '」', 'success', 1800); });
      var bDel = UI.el('button', { type: 'button', class: 'del att-del', title: '删除附件', text: '删除' });
      bDel.addEventListener('click', function () { Store.deleteAttachment(map.id, nodeId, a.id); App.refresh(); UI.toast('已删除附件「' + (a.name || '') + '」'); });
      item.appendChild(bOpen); item.appendChild(bDown); item.appendChild(bDel);
      sAtt.appendChild(item);
    });
    var bAddAtt = UI.el('button', { class: 'btn small', type: 'button', style: { width: '100%' }, html: UI.icon('clip', 14) + '<span>添加附件（可多选）</span>' });
    bAddAtt.addEventListener('click', function () { App.pickAttachments(); });
    sAtt.appendChild(bAddAtt);
    sAtt.appendChild(UI.el('div', { class: 'small-note', style: { marginTop: '6px' }, text: '点击「打开」可选择：浏览器内预览（Markdown 自动渲染、文本自动识别编码不乱码）/ 用电脑默认软件打开 / 选择打开方式（弹出 Windows「打开方式」）/ 下载。要直接调用本机程序，请先双击软件目录里的「启动本机助手.cmd」；不启动也能正常预览和下载。每个附件右侧可单独「删除」。' }));
    body.appendChild(sAtt);
  }

  function $titleIsDefault(title) { return !title || title === '未命名导图'; }

  function fileEmoji(a) {
    var n = (a.name || '').toLowerCase(), t = a.type || '';
    if (t.indexOf('image') === 0 || /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(n)) return '🖼️';
    if (t.indexOf('pdf') >= 0 || /\.pdf$/.test(n)) return '📕';
    if (/\.(docx?|wps)$/.test(n)) return '📘';
    if (/\.(xlsx?|csv)$/.test(n)) return '📗';
    if (/\.(pptx?)$/.test(n)) return '📙';
    if (/\.(zip|rar|7z)$/.test(n)) return '🗜️';
    if (/\.(mp3|wav|m4a)$/.test(n)) return '🎵';
    if (/\.(mp4|mov|avi)$/.test(n)) return '🎬';
    return '📄';
  }

  /* ============================== 导图设置页 ============================== */
  function layoutPreview(id) {
    var c = '#9AA6BC', a = '#4F6BF6', s = '<svg viewBox="0 0 46 30" width="46" height="30" fill="none">';
    if (id === 'mindmap') {
      s += '<path d="M23 15H29M29 15V7h4M29 15v8h4M23 15h-6M17 15V7h-4M17 15v8h-4" stroke="' + c + '" stroke-width="1.6"/>';
      s += '<rect x="18" y="11" width="10" height="8" rx="2.5" fill="' + a + '"/><rect x="33" y="4" width="9" height="6" rx="1.5" fill="' + c + '"/><rect x="33" y="20" width="9" height="6" rx="1.5" fill="' + c + '"/><rect x="4" y="4" width="9" height="6" rx="1.5" fill="' + c + '"/><rect x="4" y="20" width="9" height="6" rx="1.5" fill="' + c + '"/>';
    } else if (id === 'logic-right') {
      s += '<path d="M15 15h5M20 15V7h5M20 15v8h5M30 7h4M30 15h4M30 23h4" stroke="' + c + '" stroke-width="1.6"/>';
      s += '<rect x="3" y="11" width="12" height="8" rx="2.5" fill="' + a + '"/><rect x="25" y="4" width="10" height="6" rx="1.5" fill="' + c + '"/><rect x="25" y="12" width="10" height="6" rx="1.5" fill="' + c + '"/><rect x="25" y="20" width="10" height="6" rx="1.5" fill="' + c + '"/><rect x="39" y="4" width="5" height="6" rx="1" fill="' + c + '" opacity=".55"/><rect x="39" y="12" width="5" height="6" rx="1" fill="' + c + '" opacity=".55"/><rect x="39" y="20" width="5" height="6" rx="1" fill="' + c + '" opacity=".55"/>';
    } else if (id === 'logic-left') {
      s += '<path d="M31 15h-5M26 15V7h-5M26 15v8h-5M16 7h-4M16 15h-4M16 23h-4" stroke="' + c + '" stroke-width="1.6"/>';
      s += '<rect x="31" y="11" width="12" height="8" rx="2.5" fill="' + a + '"/><rect x="11" y="4" width="10" height="6" rx="1.5" fill="' + c + '"/><rect x="11" y="12" width="10" height="6" rx="1.5" fill="' + c + '"/><rect x="11" y="20" width="10" height="6" rx="1.5" fill="' + c + '"/><rect x="2" y="4" width="5" height="6" rx="1" fill="' + c + '" opacity=".55"/><rect x="2" y="12" width="5" height="6" rx="1" fill="' + c + '" opacity=".55"/><rect x="2" y="20" width="5" height="6" rx="1" fill="' + c + '" opacity=".55"/>';
    } else if (id === 'custom') {
      s += '<path d="M23 11V15M23 15H8M23 15h15M23 15v8" stroke="' + c + '" stroke-width="1.6"/>';
      s += '<rect x="17" y="3" width="12" height="8" rx="2.5" fill="' + a + '"/><rect x="2" y="11" width="9" height="7" rx="1.5" fill="' + c + '"/><rect x="35" y="11" width="9" height="7" rx="1.5" fill="' + c + '"/><rect x="19" y="21" width="8" height="6" rx="1.5" fill="' + c + '"/>';
    } else {
      s += '<path d="M23 11V15M23 15H9V19M23 15h14v4M9 15v0" stroke="' + c + '" stroke-width="1.6"/>';
      s += '<rect x="15" y="2" width="16" height="9" rx="2.5" fill="' + a + '"/><rect x="3" y="19" width="12" height="7" rx="1.5" fill="' + c + '"/><rect x="17" y="19" width="12" height="7" rx="1.5" fill="' + c + '"/><rect x="31" y="19" width="12" height="7" rx="1.5" fill="' + c + '"/>';
    }
    return s + '</svg>';
  }

  function renderMapTab(body) {
    var ws = Store.workspace, map = curMap();
    if (!map) return;
    var theme = Core.THEMES[map.theme] || Core.THEMES.fresh;

    var s1 = section('导图', '修改立即生效并自动保存');
    s1.appendChild(field('标题', textInput(map.title, '导图标题', function (v) {
      v = String(v || '').trim();
      if (!v) { App.refresh(); return; }
      Store.renameMap(map.id, v);
      App.refresh();
    })));
    body.appendChild(s1);

    var s2 = section('布局', '五种结构 · 自定义方向');
    var grid = UI.el('div', { class: 'layout-grid' });
    Core.LAYOUTS.forEach(function (l) {
      var b = UI.el('button', { class: 'layout-btn' + (map.layout === l.id ? ' active' : ''), type: 'button', title: l.hint });
      b.innerHTML = layoutPreview(l.id);
      b.appendChild(UI.el('span', { text: ({ 'mindmap': '双向思维导图', 'logic-right': '逻辑图·向右', 'logic-left': '逻辑图·向左', 'tree-down': '树形图·向下', 'custom': '自定义方向' })[l.id] || l.name }));
      b.addEventListener('click', function () {
        if (map.layout === l.id) return;
        Store.setMapProps(map.id, { layout: l.id }, '切换布局：' + l.name);
        App.refresh();
      });
      grid.appendChild(b);
    });
    s2.appendChild(grid);
    s2.appendChild(UI.el('div', { class: 'small-note', style: { marginTop: '6px' }, text: '当前：' + (Core.LAYOUT_MAP[map.layout] || Core.LAYOUT_MAP.mindmap).name + ' —— ' + (Core.LAYOUT_MAP[map.layout] || Core.LAYOUT_MAP.mindmap).hint }));
    body.appendChild(s2);

    var s3 = section('间隔', '节点间距');
    s3.appendChild(seg(
      Core.SPACINGS.map(function (sp) { return { val: sp.id, label: sp.name, title: sp.hint }; }),
      map.spacing === 'compact' ? 'compact' : 'standard',
      function (v) { if (v === (map.spacing || 'standard')) return; Store.setMapProps(map.id, { spacing: v }, v === 'compact' ? '切换为节点紧凑模式' : '切换为标准间隔'); App.refresh(); }
    ));
    var spCur = map.spacing === 'compact' ? Core.SPACINGS[1] : Core.SPACINGS[0];
    s3.appendChild(UI.el('div', { class: 'small-note', style: { marginTop: '6px' }, text: spCur.name + '：' + spCur.hint + '。' }));
    body.appendChild(s3);

    var s4 = section('主题', '配色与节点风格');
    var tGrid = UI.el('div', { class: 'theme-grid' });
    Core.THEME_ORDER.forEach(function (tid) {
      var t = Core.THEMES[tid];
      var card = UI.el('div', { class: 'theme-card' + (map.theme === tid ? ' active' : ''), title: t.name });
      var prev = UI.el('div', { class: 'theme-prev' });
      prev.style.background = t.canvas;
      prev.style.boxShadow = 'inset 0 0 0 1px rgba(15,23,42,.08)';
      [t.palette[0], t.palette[1], t.palette[2]].forEach(function (c) {
        var dot = UI.el('i'); dot.style.background = c; prev.appendChild(dot);
      });
      card.appendChild(prev);
      card.appendChild(UI.el('span', { text: t.name }));
      card.addEventListener('click', function () {
        if (map.theme === tid) return;
        Store.setMapProps(map.id, { theme: tid }, '切换主题：' + t.name);
        App.refresh();
      });
      tGrid.appendChild(card);
    });
    s4.appendChild(tGrid);
    body.appendChild(s4);

    var s5 = section('连线与分支');
    s5.appendChild(field('线条', seg(
      [{ val: 'curve', label: '曲线' }, { val: 'straight', label: '直线' }, { val: 'elbow', label: '折线' }],
      (map.lineStyle && map.lineStyle.type) || 'curve',
      function (v) {
        var patch = { lineStyle: Object.assign({}, map.lineStyle, { type: v }) };
        Store.setMapProps(map.id, patch, '修改线条样式');
        App.refresh();
      }
    )));
    var wRow = UI.el('div', { class: 'color-row' });
    var wInp = UI.el('input', { class: 'inp', type: 'number', min: '1', max: '8', step: '0.5', value: String((map.lineStyle && map.lineStyle.width) || theme.lineWidth || 2), style: { width: '66px' }, title: '线宽' });
    wInp.addEventListener('change', function () {
      var w = Core.clamp(Number(wInp.value) || 2, 1, 8);
      Store.setMapProps(map.id, { lineStyle: Object.assign({}, map.lineStyle, { width: w }) }, '修改线宽');
      App.refresh();
    });
    wRow.appendChild(wInp);
    wRow.appendChild(UI.el('span', { class: 'small-note', style: { margin: '0' }, text: 'px（1–8）' }));
    s5.appendChild(field('线宽', wRow));
    var rbWrap = UI.el('label', { class: 'check-row' });
    var rb = UI.el('input', { type: 'checkbox' });
    rb.checked = map.rainbow !== false;
    rb.addEventListener('change', function () { Store.setMapProps(map.id, { rainbow: rb.checked }, rb.checked ? '开启彩虹分支' : '关闭彩虹分支'); App.refresh(); });
    rbWrap.appendChild(rb); rbWrap.appendChild(UI.el('span', { text: '彩虹分支（每个分支使用主题调色板的不同颜色）' }));
    s5.appendChild(rbWrap);
    body.appendChild(s5);

    var s6 = section('画布背景');
    s6.appendChild(field('图案', seg(
      [{ val: 'default', label: '随主题' }, { val: 'dots', label: '点阵' }, { val: 'grid', label: '网格' }, { val: 'none', label: '纯色' }],
      map.pattern == null ? 'default' : map.pattern,
      function (v) {
        var patch = { pattern: v === 'default' ? null : v };
        Store.setMapProps(map.id, patch, '修改背景图案');
        if (v === 'default') { /* null 存储：直接改 map 属性以清除 */ }
        App.refresh();
      }
    )));
    s6.appendChild(field('底色', colorRow(map.bgColor || null, {
      title: '画布底色', fallback: theme.canvas, allowDefault: false,
      onChange: function (v) { Store.setMapProps(map.id, { bgColor: v }, '修改画布底色'); App.refresh(); }
    })));
    var bgReset = UI.el('button', { class: 'link-btn', type: 'button', text: '恢复主题底色' });
    bgReset.addEventListener('click', function () { Store.setMapProps(map.id, { bgColor: null }, '恢复主题底色'); App.refresh(); });
    s6.appendChild(bgReset);
    body.appendChild(s6);

    var s7 = section('操作');
    var oRow = UI.el('div', { class: 'btn-row' });
    var bEx = UI.el('button', { class: 'btn small', type: 'button', text: '全部展开' });
    bEx.addEventListener('click', function () { Store.setAllCollapsed(map.id, false); App.refresh(); });
    var bCo = UI.el('button', { class: 'btn small', type: 'button', text: '全部折叠' });
    bCo.addEventListener('click', function () { Store.setAllCollapsed(map.id, true); App.refresh(); });
    var bFit = UI.el('button', { class: 'btn small', type: 'button', text: '适应画布' });
    bFit.addEventListener('click', function () { Renderer.fitView(); });
    oRow.appendChild(bEx); oRow.appendChild(bCo); oRow.appendChild(bFit);
    s7.appendChild(oRow);
    body.appendChild(s7);

    var s8 = section('统计');
    var stats = Core.mapTextStats(map);
    var kids = ws.maps.filter(function (m) { return m.parentMapId === map.id; }).length;
    var comments = 0, atts = 0;
    Object.keys(map.nodes).forEach(function (id) {
      var n = map.nodes[id];
      comments += (n.comments || []).length; atts += (n.attachments || []).length;
    });
    var info = UI.el('div', { class: 'info-grid' }, [
      UI.el('div', { class: 'info-cell' }, [UI.el('b', { text: String(stats.nodes) }), UI.el('span', { text: '节点总数' })]),
      UI.el('div', { class: 'info-cell' }, [UI.el('b', { text: String(stats.chars) }), UI.el('span', { text: '文字字数' })]),
      UI.el('div', { class: 'info-cell' }, [UI.el('b', { text: String(kids) }), UI.el('span', { text: '下钻子导图' })]),
      UI.el('div', { class: 'info-cell' }, [UI.el('b', { text: comments + ' / ' + atts }), UI.el('span', { text: '批注 / 附件' })])
    ]);
    s8.appendChild(info);
    body.appendChild(s8);

    var s9 = section('危险操作');
    var del = UI.el('button', { class: 'btn small danger', type: 'button', style: { width: '100%' }, html: UI.icon('trash', 14) + '<span>删除当前导图</span>' });
    del.disabled = ws.maps.length <= 1;
    del.addEventListener('click', function () {
      var msg = '确定删除导图「' + map.title + '」吗？';
      if (kids) msg += '\n\n它包含的 ' + kids + ' 张子导图将变为独立导图保留。';
      if (map.parentMapId) msg += '\n\n上级导图中对应节点的「下钻」关联会被解除。';
      msg += '\n\n删除后可用 Ctrl+Z 撤销。';
      UI.confirm({ title: '删除导图', message: msg, okText: '删除', danger: true }).then(function (yes) {
        if (!yes) return;
        if (Store.deleteMap(map.id)) { App.resetViewState(); App.refresh(); UI.toast('已删除导图，可用 Ctrl+Z 撤销'); }
      });
    });
    s9.appendChild(del);
    if (ws.maps.length <= 1) s9.appendChild(UI.el('div', { class: 'small-note', style: { marginTop: '6px' }, text: '至少保留一张导图。' }));
    body.appendChild(s9);
  }

  /* ============================== 主渲染 ============================== */
  function render() {
    var host = document.getElementById('insp-body');
    if (!host || !Store.workspace) return;
    var map = curMap();
    var sel = App.ui.selection || [];
    /* 选中项失效时清理 */
    if (map) {
      sel = sel.filter(function (id) { return !!map.nodes[id]; });
      if (sel.length !== (App.ui.selection || []).length) App.ui.selection = sel;
      if (App.ui.summaryId && !(map.summaries || []).some(function (s) { return s.id === App.ui.summaryId; })) App.ui.summaryId = null;
      if (App.ui.relId && !(map.relationships || []).some(function (r) { return r.id === App.ui.relId; })) App.ui.relId = null;
    }
    var tab = App.ui.inspectorTab || 'node';
    if (!sel.length && tab === 'node' && !App.ui.summaryId && !App.ui.relId) {
      /* 未选中节点时默认展示导图设置 */
      tab = 'map';
    }
    App.ui.inspectorTab = tab;
    UI.$all('.insp-tab').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === tab); });

    var key = (map ? map.id : '') + '|' + tab + '|' + (sel[sel.length - 1] || '') + '|' + sel.length + '|' + (App.ui.summaryId || '') + '|' + (App.ui.relId || '');
    var keepScroll = (key === I._lastKey) ? host.scrollTop : 0;
    I._lastKey = key;
    UI.clear(host);
    if (tab === 'map') renderMapTab(host);
    else renderNodeTab(host);
    host.scrollTop = keepScroll;

    if (I._pendingSection) {
      var secName = I._pendingSection;
      I._pendingSection = null;
      var target = host.querySelector('[data-sec="' + secName + '"]');
      if (target) {
        target.scrollIntoView({ block: 'nearest' });
        var f = target.querySelector('textarea, input[type="text"], select');
        if (f) setTimeout(function () { try { f.focus(); } catch (e) { /* ignore */ } }, 30);
      }
    }
  }

  function focusSection(name) {
    I._pendingSection = name;
  }

  function init() {
    UI.$all('.insp-tab').forEach(function (b) {
      b.addEventListener('click', function () {
        App.ui.inspectorTab = b.dataset.tab;
        Inspector.render();
      });
    });
  }

  return { render: render, init: init, focusSection: focusSection };
})();
