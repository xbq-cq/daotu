/*!
 * 思图 · 文字格式工具条 fmtbar.js
 * 编辑节点文字或表格单元格时显示：对「选中的一段文字」单独设置 加粗/斜体/下划线/颜色/字号/字体/清除格式。
 * 借助 selectionchange 记住选区，点击按钮/选择下拉时不丢失选区。
 */
var FmtBar = (function () {
  'use strict';
  var savedRange = null;
  var refs = { b: null, i: null, u: null, color: null, size: null, font: null };
  var built = false;
  var interacting = false, interactTimer = null;
  function markInteracting(ms) {
    interacting = true;
    if (interactTimer) clearTimeout(interactTimer);
    interactTimer = setTimeout(function () { interacting = false; interactTimer = null; }, ms || 1200);
  }
  function isInteracting() {
    if (interacting) return true;
    try {
      var a = document.activeElement;
      if (a && a.closest && (a.closest('#fmt-bar') || a.closest('.ui-color-pop'))) return true;
    } catch (e) { /* ignore */ }
    return false;
  }

  var FONTS = [
    { v: '', label: '字体' },
    { v: '"Microsoft YaHei","微软雅黑",sans-serif', label: '微软雅黑' },
    { v: 'SimSun,"宋体",serif', label: '宋体' },
    { v: 'SimHei,"黑体",sans-serif', label: '黑体' },
    { v: 'KaiTi,"楷体",serif', label: '楷体' },
    { v: 'FangSong,"仿宋",serif', label: '仿宋' },
    { v: 'DengXian,"等线",sans-serif', label: '等线' },
    { v: 'Georgia,"Times New Roman",serif', label: 'Georgia' },
    { v: 'Arial,Helvetica,sans-serif', label: 'Arial' },
    { v: 'Consolas,Menlo,monospace', label: 'Consolas' }
  ];
  var SIZES = [10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 28, 32, 36];

  function getHost() {
    var ed = App.ui && App.ui.editing;
    return (ed && (ed.type === 'node' || ed.type === 'cell') && ed.host) ? ed.host : null;
  }
  function rangeInsideHost() {
    var host = getHost();
    if (!host) return null;
    var sel = window.getSelection();
    if (!sel || !sel.rangeCount) return null;
    var r = sel.getRangeAt(0);
    if (!host.contains(r.commonAncestorContainer)) return null;
    return r;
  }
  function restoreSelection() {
    var host = getHost();
    if (!host) return null;
    try { host.focus(); } catch (e) { /* ignore */ }
    var sel = window.getSelection();
    if (savedRange && host.contains(savedRange.commonAncestorContainer)) {
      try { sel.removeAllRanges(); sel.addRange(savedRange.cloneRange()); } catch (e) { /* ignore */ }
    }
    return rangeInsideHost();
  }
  function rememberSelection() {
    var r = rangeInsideHost();
    if (r) { try { savedRange = r.cloneRange(); } catch (e) { /* ignore */ } }
    updateStates();
  }

  document.addEventListener('selectionchange', function () {
    if (!getHost()) { savedRange = null; return; }
    rememberSelection();
  });

  function colorToHex(str) {
    var m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(String(str || ''));
    if (!m) return null;
    function h(n) { var v = Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16); return v.length < 2 ? '0' + v : v; }
    return '#' + h(m[1]) + h(m[2]) + h(m[3]);
  }
  function matchFontKey(family) {
    var l = String(family || '').toLowerCase();
    if (/yahei|微软雅黑/.test(l)) return '"Microsoft YaHei","微软雅黑",sans-serif';
    if (/simsun|宋体/.test(l)) return 'SimSun,"宋体",serif';
    if (/simhei|黑体/.test(l)) return 'SimHei,"黑体",sans-serif';
    if (/kaiti|楷体/.test(l)) return 'KaiTi,"楷体",serif';
    if (/fangsong|仿宋/.test(l)) return 'FangSong,"仿宋",serif';
    if (/dengxian|等线/.test(l)) return 'DengXian,"等线",sans-serif';
    if (/consolas|menlo|monospace/.test(l)) return 'Consolas,Menlo,monospace';
    if (/georgia/.test(l)) return 'Georgia,"Times New Roman",serif';
    if (/arial|helvetica/.test(l)) return 'Arial,Helvetica,sans-serif';
    return '';
  }
  function styleOfNode(node) {
    if (!node) return null;
    var el = node.nodeType === 3 ? node.parentNode : node;
    if (!el || !el.nodeType) return null;
    var cs = window.getComputedStyle(el);
    if (!cs) return null;
    return {
      size: Math.round(parseFloat(cs.fontSize) || 0),
      fontKey: matchFontKey(cs.fontFamily || ''),
      fontRaw: String(cs.fontFamily || '').split(',')[0].replace(/["']/g, '').trim(),
      color: colorToHex(cs.color) || '#1F2937',
      bold: (parseInt(cs.fontWeight, 10) >= 600) || cs.fontWeight === 'bold',
      italic: cs.fontStyle === 'italic' || cs.fontStyle === 'oblique',
      underline: String(cs.textDecorationLine || cs.textDecoration || '').indexOf('underline') >= 0
    };
  }
  /* 计算当前选区（或光标处）文字的实际样式；选区跨越多种样式时标记 mixed */
  function currentSelectionStyle() {
    var host = getHost();
    if (!host) return null;
    var r = rangeInsideHost();
    if (!r) return null;
    var nodes = [];
    if (r.collapsed) {
      var sc = r.startContainer;
      if (sc === host || sc.nodeType === 1) {
        var refNode = sc.nodeType === 1 && sc !== host ? sc : (host.childNodes[Math.min(r.startOffset, host.childNodes.length - 1)] || host);
        var w0 = document.createTreeWalker(refNode && refNode.nodeType === 1 ? refNode : host, NodeFilter.SHOW_TEXT, null);
        var tn = w0.nextNode();
        if (tn) nodes.push(tn); else nodes.push(refNode || host);
      } else nodes.push(sc);
    } else {
      var w = document.createTreeWalker(host, NodeFilter.SHOW_TEXT, null), n;
      while ((n = w.nextNode())) {
        if (!n.nodeValue || !n.nodeValue.trim()) continue;
        try { if (r.intersectsNode(n)) nodes.push(n); } catch (e) { /* ignore */ }
      }
    }
    var first = null, mixed = false;
    nodes.forEach(function (nd) {
      var st = styleOfNode(nd);
      if (!st) return;
      if (!first) { first = st; return; }
      if (st.size !== first.size || st.fontKey !== first.fontKey || st.color !== first.color || st.bold !== first.bold || st.italic !== first.italic || st.underline !== first.underline) mixed = true;
    });
    if (!first) { first = styleOfNode(host); if (!first) return null; }
    var out = {};
    Object.keys(first).forEach(function (k) { out[k] = first[k]; });
    out.mixed = mixed;
    return out;
  }

  function updateStates() {
    if (!built || !getHost()) return;
    var info = currentSelectionStyle();
    var use = info && !info.mixed;
    refs.b.classList.toggle('active', !!(use && info.bold));
    refs.i.classList.toggle('active', !!(use && info.italic));
    refs.u.classList.toggle('active', !!(use && info.underline));
    /* 字体 / 字号 / 颜色自动切换到选中字符（或光标处）当前的设置；混选时恢复占位 */
    if (refs.font) {
      var optTmp = refs.font.querySelector('option[data-tmp="1"]');
      if (optTmp) refs.font.removeChild(optTmp);
      if (use && info.fontKey) {
        var matched = false;
        Array.prototype.forEach.call(refs.font.options, function (o) { if (o.value === info.fontKey) matched = true; });
        if (!matched) {
          var to = document.createElement('option');
          to.value = info.fontKey; to.textContent = info.fontRaw || '当前字体'; to.dataset.tmp = '1';
          refs.font.appendChild(to);
        }
        refs.font.value = info.fontKey;
      } else refs.font.value = '';
    }
    if (refs.size) {
      var sTmp = refs.size.querySelector('option[data-tmp="1"]');
      if (sTmp) refs.size.removeChild(sTmp);
      if (use && info.size) {
        var hit = false;
        Array.prototype.forEach.call(refs.size.options, function (o) { if (o.value === String(info.size)) hit = true; });
        if (!hit) {
          var so = document.createElement('option');
          so.value = '__cur'; so.textContent = info.size + 'px'; so.dataset.tmp = '1';
          refs.size.appendChild(so);
        }
        refs.size.value = hit ? String(info.size) : '__cur';
      } else refs.size.value = '';
    }
    if (refs.color) {
      var curC = (use && info.color) ? info.color : (info && info.color ? info.color : '#1F2937');
      refs.color.value = curC;
      var sw = refs.color.parentNode && refs.color.parentNode.querySelector('.fb-swatch');
      if (sw) sw.style.background = curC;
      refs.curColor = curC;
    }
  }

  /* 浏览器命令：加粗/斜体/下划线/文字颜色（只作用于选区文字） */
  function applyInline(cmd, val) {
    var host = getHost();
    if (!host) return;
    var r = restoreSelection();
    if (!r) { UI.toast('请先点击要编辑的文字', 'warn', 1800); return; }
    if (r.collapsed) { UI.toast('请先用鼠标选中一段文字，再设置格式', 'warn', 2000); return; }
    try {
      document.execCommand('styleWithCSS', false, true);
      document.execCommand(cmd, false, val == null ? null : val);
    } catch (e) {
      UI.toast('设置格式失败：' + e.message, 'error');
    }
    var r2 = rangeInsideHost();
    if (r2) { try { savedRange = r2.cloneRange(); } catch (e2) { /* ignore */ } }
    markInteracting(320);
    updateStates();
    setTimeout(updateStates, 0);
  }

  /* 用 span 包裹选区（字号 / 字体） */
  function wrapSelection(styles) {
    var host = getHost();
    if (!host) return;
    var r = restoreSelection();
    if (!r) { UI.toast('请先点击要编辑的文字', 'warn', 1800); return; }
    if (r.collapsed) { UI.toast('请先用鼠标选中一段文字，再设置字号 / 字体', 'warn', 2000); return; }
    var span = document.createElement('span');
    Object.keys(styles).forEach(function (k) { span.style[k] = styles[k]; });
    try {
      span.appendChild(r.extractContents());
      r.insertNode(span);
      var r2 = document.createRange();
      r2.selectNodeContents(span);
      var sel = window.getSelection();
      sel.removeAllRanges(); sel.addRange(r2);
      savedRange = r2.cloneRange();
      markInteracting(320);
    } catch (e) { UI.toast('设置格式失败：' + e.message, 'error'); }
    updateStates();
  }

  /* 项目符号 / 编号列表（作用于光标所在段落或选中文字所在段落） */
  function toggleListCommand(cmd) {
    var host = getHost();
    if (!host) return;
    var r = restoreSelection();
    if (!r) { UI.toast('请先点击要编辑的文字', 'warn', 1800); return; }
    try {
      document.execCommand('styleWithCSS', false, false);
      document.execCommand(cmd, false, null);
    } catch (e) { UI.toast('设置列表失败：' + e.message, 'error'); }
    var r2 = rangeInsideHost();
    if (r2) { try { savedRange = r2.cloneRange(); } catch (e2) { /* ignore */ } }
    markInteracting(320);
    updateStates();
  }

  /* 清除选区内文字格式（保留文字与换行） */
  function clearFormat() {
    var host = getHost();
    if (!host) return;
    var r = restoreSelection();
    if (!r || r.collapsed) { UI.toast('请先选中要清除格式的文字', 'warn', 1800); return; }
    var frag = r.extractContents();
    var text = '';
    (function walk(node) {
      for (var n = node.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3) text += n.nodeValue;
        else if (n.nodeType === 1) {
          var tg = n.tagName;
          if (tg === 'BR') text += '\n';
          else if (tg === 'DIV' || tg === 'P') {
            if (text && text[text.length - 1] !== '\n') text += '\n';
            walk(n);
            if (text[text.length - 1] !== '\n') text += '\n';
          } else walk(n);
        }
      }
    })(frag);
    var tn = document.createTextNode(text);
    r.insertNode(tn);
    var r2 = document.createRange();
    r2.selectNodeContents(tn);
    var sel = window.getSelection();
    sel.removeAllRanges(); sel.addRange(r2);
    savedRange = r2.cloneRange();
    markInteracting(320);
  }

  function mkBtn(label, title, cls, fn) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'fbtn' + (cls ? ' ' + cls : ''); b.title = title;
    b.textContent = label;
    /* 阻止 mousedown 抢走焦点/选区 */
    b.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
    b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); fn(); });
    return b;
  }

  function build() {
    var bar = document.getElementById('fmt-bar');
    if (!bar || built) return;
    UI.clear(bar);
    /* 点击工具条任意控件（下拉框 / 取色器）时暂缓提交编辑，保证光标与选区不丢失 */
    bar.addEventListener('mousedown', function (ev) {
      var t = ev.target;
      var isColor = t && t.matches && t.matches('input[type="color"]');
      markInteracting(isColor ? 20000 : 1500);
      if (ev.stopPropagation) ev.stopPropagation();
    }, true);
    bar.addEventListener('focusin', function () { markInteracting(1500); });

    refs.b = mkBtn('B', '加粗选中文字 (Ctrl+B)', 'fmt-b', function () { applyInline('bold'); });
    refs.i = mkBtn('I', '斜体选中文字 (Ctrl+I)', 'fmt-i', function () { applyInline('italic'); });
    refs.u = mkBtn('U', '下划线选中文字 (Ctrl+U)', 'fmt-u', function () { applyInline('underline'); });
    bar.appendChild(refs.b); bar.appendChild(refs.i); bar.appendChild(refs.u);
    bar.appendChild(mkBtn('• 列表', '项目符号列表（作用于当前段落 / 选中文字）', 'fmt-ul', function () { toggleListCommand('insertUnorderedList'); }));
    bar.appendChild(mkBtn('1. 编号', '编号列表（作用于当前段落 / 选中文字）', 'fmt-ol', function () { toggleListCommand('insertOrderedList'); }));
    bar.appendChild(UI.el('span', { class: 'fsep' }));

    /* 字体下拉 */
    var fontSel = document.createElement('select');
    fontSel.className = 'fmt-sel'; fontSel.title = '字体（作用于选中文字）';
    FONTS.forEach(function (f) {
      var o = document.createElement('option'); o.value = f.v; o.textContent = f.label; fontSel.appendChild(o);
    });
    fontSel.addEventListener('change', function () {
      var v = fontSel.value;
      if (v && v.indexOf('__') !== 0) wrapSelection({ fontFamily: v });
      updateStates();
    });
    refs.font = fontSel;
    bar.appendChild(fontSel);

    /* 字号下拉 */
    var sizeSel = document.createElement('select');
    sizeSel.className = 'fmt-sel'; sizeSel.title = '字号（作用于选中文字）';
    var o0 = document.createElement('option'); o0.value = ''; o0.textContent = '字号'; sizeSel.appendChild(o0);
    SIZES.forEach(function (n) {
      var o = document.createElement('option'); o.value = String(n); o.textContent = n + 'px'; sizeSel.appendChild(o);
    });
    sizeSel.addEventListener('change', function () {
      var v = parseInt(sizeSel.value, 10);
      if (v) wrapSelection({ fontSize: v + 'px' });
      updateStates();
    });
    refs.size = sizeSel;
    bar.appendChild(sizeSel);

    bar.appendChild(UI.el('span', { class: 'fsep' }));

    /* 文字颜色：点击打开自定义调色盘，点色块立即作用于选中文字（不再使用系统取色器） */
    var cwrap = UI.el('button', { type: 'button', class: 'fcolor fmt-color-btn', title: '选中文字的颜色（点击打开调色盘，点色块立即生效）', 'data-color-anchor': '1' });
    var sw = UI.el('span', { class: 'fb-swatch fmt-aa', text: 'A' });
    sw.style.background = '#E5484D';
    var colorInp = UI.el('input', { type: 'color', class: 'sr-color-input', value: '#E5484D', tabindex: '-1', 'aria-hidden': 'true' });
    colorInp.addEventListener('change', function () {
      var v = colorInp.value;
      applyInline('foreColor', v);
      if (typeof App.recordRecentColor === 'function') App.recordRecentColor(v);
      sw.style.background = v;
    });
    cwrap.addEventListener('mousedown', function (ev) { ev.preventDefault(); ev.stopPropagation(); markInteracting(20000); });
    cwrap.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      markInteracting(20000);
      UI.pickColor(cwrap, {
        value: (refs.curColor || colorInp.value || '#E5484D'), title: '选中文字的颜色', allowClear: false,
        onPick: function (v) {
          colorInp.value = v;
          markInteracting(20000);
          applyInline('foreColor', v);
          if (typeof App.recordRecentColor === 'function') App.recordRecentColor(v);
          sw.style.background = v;
          refs.curColor = v;
        }
      });
    });
    cwrap.appendChild(sw); cwrap.appendChild(colorInp);
    refs.color = colorInp;
    bar.appendChild(cwrap);

    bar.appendChild(mkBtn('清除格式', '清除选中文字的全部格式', '', clearFormat));
    bar.appendChild(UI.el('span', { class: 'fmt-hint', text: '先选中文字再设置 · Enter 保存 · Esc 取消' }));
    built = true;
  }

  function render() {
    build();
    var bar = document.getElementById('fmt-bar');
    if (!bar) return;
    var host = getHost();
    if (!host) { bar.hidden = true; return; }
    bar.hidden = false;
    updateStates();
  }

  function init() { build(); }

  return { init: init, render: render, isInteracting: isInteracting, markInteracting: markInteracting, currentSelectionStyle: currentSelectionStyle };
})();
if (typeof window !== 'undefined') { window.FmtBar = FmtBar; }
