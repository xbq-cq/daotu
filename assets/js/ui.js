/*!
 * 思图 · 通用界面组件 ui.js
 * 图标、DOM 辅助、轻提示、右键菜单、模态对话框（确认 / 输入）。
 */
window.App = window.App || {};
var UI = (function () {
  'use strict';

  var ICONS = {
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    child: '<path d="M6 4v6a4 4 0 0 0 4 4h9"/><path d="M15 10l4 4-4 4"/>',
    sibling: '<rect x="3" y="4" width="18" height="6" rx="2"/><path d="M12 14v7M8.5 17.5h7"/>',
    trash: '<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>',
    table: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
    summary: '<path d="M9 4c2 0 3 1 3 3v2.2c0 1.6 1 2.8 2.5 2.8-1.5 0-2.5 1.2-2.5 2.8V17c0 2-1 3-3 3"/><path d="M4 12h3"/>',
    relation: '<path d="M4 17c3-9 12-9 16-1"/><path d="M16.4 14.7 20 16.6l-.7-3.8"/>',
    boundary: '<rect x="3" y="4" width="18" height="16" rx="3" stroke-dasharray="4 3"/><rect x="8.5" y="8.5" width="7" height="7" rx="1.5"/>',
    clip: '<path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    search: '<circle cx="11" cy="11" r="7.5"/><path d="M21 21l-4.35-4.35"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/>',
    layout: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>',
    palette: '<path d="M12 2a10 10 0 0 0 0 20 2 2 0 0 0 2-2v-1a2 2 0 0 1 2-2h2a4 4 0 0 0 4-4A10 10 0 0 0 12 2z"/><circle cx="7.5" cy="10.5" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="7.5" r="1" fill="currentColor" stroke="none"/><circle cx="16.5" cy="10.5" r="1" fill="currentColor" stroke="none"/>',
    sidebar: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/>',
    panel: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M15 3v18"/>',
    zoomIn: '<circle cx="11" cy="11" r="7.5"/><path d="M21 21l-4.35-4.35M11 8v6M8 11h6"/>',
    zoomOut: '<circle cx="11" cy="11" r="7.5"/><path d="M21 21l-4.35-4.35M8 11h6"/>',
    fit: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
    chevDown: '<path d="M6 9l6 6 6-6"/>',
    chevRight: '<path d="M9 18l6-6-6-6"/>',
    chevLeft: '<path d="M15 18l-6-6 6-6"/>',
    chevUp: '<path d="M18 15l-6-6-6 6"/>',
    x: '<path d="M18 6L6 18M6 6l12 12"/>',
    more: '<circle cx="5" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.7" fill="currentColor" stroke="none"/>',
    folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
    map: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/>',
    doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8M16 17H8M10 9H8"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4z"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    arrowDown: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
    arrowUp: '<path d="M12 19V5M5 12l7-7 7 7"/>',
    drillDown: '<path d="M7 7l10 10"/><path d="M17 9v8H9"/>',
    drillUp: '<path d="M17 17L7 7"/><path d="M7 15V7h8"/>',
    help: '<circle cx="12" cy="12" r="9.5"/><path d="M9.2 9a3 3 0 0 1 5.7 1c0 2-3 2.6-3 4.5"/><circle cx="12" cy="17.6" r=".9" fill="currentColor" stroke="none"/>',
    merge: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 5v14" stroke-dasharray="3 2"/><path d="M8 10l-2 2 2 2M16 10l2 2-2 2"/>',
    split: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 5v14"/><path d="M9 10L7 12l2 2M15 10l2 2-2 2"/>',
    rowAdd: '<rect x="3" y="4" width="18" height="6" rx="1.5"/><rect x="3" y="13" width="18" height="6" rx="1.5" stroke-dasharray="3 2"/><path d="M12 10.5v3M10.5 12h3"/>',
    colAdd: '<rect x="4" y="3" width="6" height="18" rx="1.5"/><rect x="13" y="3" width="6" height="18" rx="1.5" stroke-dasharray="3 2"/><path d="M10.5 12h3M12 10.5v3"/>',
    rowDel: '<rect x="3" y="4" width="18" height="6" rx="1.5"/><rect x="3" y="13" width="18" height="6" rx="1.5" stroke-dasharray="3 2"/><path d="M10 16h4"/>',
    colDel: '<rect x="4" y="3" width="6" height="18" rx="1.5"/><rect x="13" y="3" width="6" height="18" rx="1.5" stroke-dasharray="3 2"/><path d="M10.5 12h3"/>',
    header: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18" stroke-width="3.5"/>',
    layers: '<path d="M12 2l10 5-10 5L2 7z"/><path d="M2 12l10 5 10-5"/><path d="M2 17l10 5 10-5"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    info: '<circle cx="12" cy="12" r="9.5"/><path d="M12 11v5"/><circle cx="12" cy="7.6" r=".9" fill="currentColor" stroke="none"/>',
    expand: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/><path d="M9 12h6M12 9v6"/>',
    collapse: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-2"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/><path d="M9 12h6"/>'
  };

  function icon(name, size) {
    var body = ICONS[name] || '';
    size = size || 17;
    return '<svg class="ic" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  }

  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k === 'html') e.innerHTML = v;
        else if (k === 'style' && typeof v === 'object') { Object.keys(v).forEach(function (sk) { e.style[sk] = v[sk]; }); }
        else if (k.indexOf('on') === 0 && typeof v === 'function') e.addEventListener(k.slice(2), v);
        else if (v === true) e.setAttribute(k, '');
        else e.setAttribute(k, v);
      });
    }
    if (kids != null) {
      (Array.isArray(kids) ? kids : [kids]).forEach(function (k) {
        if (k == null || k === false) return;
        e.appendChild((typeof k === 'string' || typeof k === 'number') ? document.createTextNode(String(k)) : k);
      });
    }
    return e;
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }
  function setIcon(id, name, size) {
    var b = typeof id === 'string' ? document.getElementById(id) : id;
    if (!b) return;
    var w = b.querySelector('.ic-wrap');
    if (w) w.innerHTML = icon(name, size);
    else b.insertAdjacentHTML('afterbegin', icon(name, size));
  }
  function isTyping(ev) {
    var t = ev && ev.target;
    if (!t || !t.tagName) return false;
    var tag = t.tagName.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    return !!t.isContentEditable;
  }

  /* ---------------- 轻提示 ---------------- */
  function toast(msg, type, ms) {
    var root = document.getElementById('toast-root');
    if (!root) return;
    var t = el('div', { class: 'toast' + (type ? ' ' + type : ''), text: msg });
    root.appendChild(t);
    while (root.children.length > 3) root.removeChild(root.firstChild);
    setTimeout(function () {
      t.style.transition = 'opacity .25s, transform .25s';
      t.style.opacity = '0';
      t.style.transform = 'translateY(6px)';
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 280);
    }, ms || 2200);
  }

  /* ---------------- 右键 / 下拉菜单 ---------------- */
  var menuOpen = false;
  function hideMenu() {
    var m = document.getElementById('ctx-menu');
    if (!m) return;
    m.hidden = true; clear(m); menuOpen = false;
  }
  function showMenu(x, y, items) {
    var m = document.getElementById('ctx-menu');
    if (!m) return;
    clear(m);
    items.forEach(function (it) {
      if (!it) return;
      if (it.divider) { m.appendChild(el('div', { class: 'cm-divider' })); return; }
      if (it.head) { m.appendChild(el('div', { class: 'cm-head', text: it.head })); return; }
      var lead = null;
      if (it.swatch) lead = el('span', { class: 'cm-swatch', style: { background: it.swatch } });
      else if (it.checked != null) lead = el('span', { class: 'cm-check', text: it.checked ? '✓' : '' });
      else if (it.icon) lead = el('span', { class: 'ic-wrap', html: icon(it.icon, 15) });
      var row = el('div', { class: 'cm-item' + (it.disabled ? ' disabled' : '') + (it.danger ? ' danger' : '') }, [
        lead,
        el('span', { class: 'cm-label', text: it.label }),
        it.hint ? el('span', { class: 'cm-hint', text: it.hint }) : null
      ]);
      row.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (it.disabled) return;
        if (!it.keepOpen) hideMenu();
        try { if (it.action) it.action(ev); }
        catch (err) { console.error(err); toast('操作失败：' + (err && err.message ? err.message : err), 'error'); }
      });
      m.appendChild(row);
    });
    m.hidden = false;
    var w = m.offsetWidth, h = m.offsetHeight;
    var left = Math.min(x, window.innerWidth - w - 8), top = Math.min(y, window.innerHeight - h - 8);
    m.style.left = Math.max(8, left) + 'px';
    m.style.top = Math.max(8, top) + 'px';
    menuOpen = true;
  }
  document.addEventListener('mousedown', function (ev) {
    if (menuOpen && ev.target && ev.target.closest && !ev.target.closest('#ctx-menu')) hideMenu();
  }, true);
  window.addEventListener('resize', function () { if (menuOpen) hideMenu(); });
  window.addEventListener('blur', function () { if (menuOpen) hideMenu(); });

  /* ---------------- 颜色选择浮层（替代系统原生取色器：点击色块立即生效，也可输入色值后点「应用」） ---------------- */
  var colorPop = null, colorPopCleanup = null;
  var COLOR_PALETTE = [
    '#000000', '#1F2937', '#4B5563', '#6B7280', '#9CA3AF', '#D1D5DB', '#FFFFFF',
    '#DC2626', '#EA580C', '#D97706', '#CA8A04', '#16A34A', '#0D9488', '#0891B2',
    '#2563EB', '#4F46E5', '#7C3AED', '#C026D3', '#DB2777', '#E11D48', '#F59E0B',
    '#FEE2E2', '#FFEDD5', '#FEF3C7', '#DCFCE7', '#CCFBF1', '#DBEAFE', '#EDE9FE'
  ];
  function normHexColor(v) {
    var s = String(v == null ? '' : v).trim();
    if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toUpperCase();
    if (/^#[0-9a-fA-F]{3}$/.test(s)) return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toUpperCase();
    if (/^[0-9a-fA-F]{6}$/.test(s)) return ('#' + s).toUpperCase();
    if (/^[0-9a-fA-F]{3}$/.test(s)) return ('#' + s[0] + s[0] + s[1] + s[1] + s[2] + s[2]).toUpperCase();
    var m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
    if (m) {
      function h(n) { var x = Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16); return x.length < 2 ? '0' + x : x; }
      return ('#' + h(m[1]) + h(m[2]) + h(m[3])).toUpperCase();
    }
    return null;
  }
  function closeColorPicker() {
    if (colorPopCleanup) { try { colorPopCleanup(); } catch (e) { /* ignore */ } colorPopCleanup = null; }
    if (colorPop && colorPop.parentNode) colorPop.parentNode.removeChild(colorPop);
    colorPop = null;
  }
  function pickColor(anchor, opts) {
    opts = opts || {};
    closeColorPicker();
    if (!anchor || !anchor.getBoundingClientRect) return null;
    var pop = el('div', { class: 'ui-color-pop', role: 'dialog', 'aria-label': opts.title || '选择颜色' });
    var cur = normHexColor(opts.value) || '#5B7CF6';
    var head = el('div', { class: 'ucp-head' }, [
      el('span', { text: opts.title || '选择颜色' }),
      el('span', { class: 'ucp-val', text: cur })
    ]);
    pop.appendChild(head);
    var grid = el('div', { class: 'ucp-grid' });
    COLOR_PALETTE.forEach(function (c) {
      var b = el('button', { type: 'button', class: 'ucp-sw' + (c.toUpperCase() === cur ? ' active' : ''), title: c, 'data-color': c });
      b.style.background = c;
      b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); apply(c); });
      grid.appendChild(b);
    });
    pop.appendChild(grid);
    var recent = [];
    try {
      recent = (opts.recent || (typeof Store !== 'undefined' && Store.workspace && Store.workspace.settings && Store.workspace.settings.recentColors) || [])
        .map(normHexColor).filter(Boolean).slice(0, 8);
    } catch (e) { recent = []; }
    if (recent.length) {
      var rrow = el('div', { class: 'ucp-recent' });
      rrow.appendChild(el('span', { class: 'ucp-lab', text: '最近' }));
      recent.forEach(function (c) {
        var b = el('button', { type: 'button', class: 'ucp-sw small', title: '最近使用 ' + c, 'data-color': c });
        b.style.background = c;
        b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); apply(c); });
        rrow.appendChild(b);
      });
      pop.appendChild(rrow);
    }
    var custom = el('div', { class: 'ucp-custom' });
    var inp = el('input', { type: 'text', class: 'ucp-hex', value: cur, maxlength: '9', spellcheck: 'false', placeholder: '#RRGGBB', title: '输入色值，例如 #2563EB' });
    var bApply = el('button', { type: 'button', class: 'btn small primary ucp-apply', text: '应用' });
    custom.appendChild(inp); custom.appendChild(bApply);
    pop.appendChild(custom);
    var foot = el('div', { class: 'ucp-foot' });
    if (opts.allowClear && opts.onClear) {
      var bClear = el('button', { type: 'button', class: 'ucp-clear', text: '清除颜色' });
      bClear.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        closeColorPicker();
        try { opts.onClear(); } catch (e) { toast('操作失败：' + e.message, 'error'); }
      });
      foot.appendChild(bClear);
    } else foot.appendChild(el('span', { text: '' }));
    var bClose = el('button', { type: 'button', class: 'ucp-close', text: '关闭' });
    bClose.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); closeColorPicker(); });
    foot.appendChild(bClose);
    pop.appendChild(foot);
    function apply(v) {
      var hex = normHexColor(v);
      if (!hex) { inp.classList.add('bad'); try { inp.focus(); inp.select(); } catch (e) { /* ignore */ } return; }
      inp.classList.remove('bad');
      closeColorPicker();
      try { if (opts.onPick) opts.onPick(hex); } catch (e) { toast('设置颜色失败：' + e.message, 'error'); }
    }
    bApply.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); apply(inp.value); });
    inp.addEventListener('keydown', function (ev) {
      ev.stopPropagation();
      if (ev.key === 'Enter') { ev.preventDefault(); apply(inp.value); }
      else if (ev.key === 'Escape') { ev.preventDefault(); closeColorPicker(); }
    });
    inp.addEventListener('input', function () { inp.classList.remove('bad'); var h = normHexColor(inp.value); if (h) { head.querySelector('.ucp-val').textContent = h; } });
    /* 除输入框外阻止默认 mousedown，避免点击色块时抢走编辑框焦点 / 选区 */
    pop.addEventListener('mousedown', function (ev) {
      ev.stopPropagation();
      if (ev.target && ev.target.tagName !== 'INPUT') ev.preventDefault();
    });
    document.body.appendChild(pop);
    colorPop = pop;
    var pr = pop.getBoundingClientRect();
    var ar = anchor.getBoundingClientRect();
    var left = Math.min(ar.left, window.innerWidth - pr.width - 8);
    left = Math.max(8, left);
    var top = ar.bottom + 6;
    if (top + pr.height > window.innerHeight - 8) top = Math.max(8, ar.top - pr.height - 6);
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
    function onDocDown(ev) {
      var t = ev.target;
      if (t && t.closest && (t.closest('.ui-color-pop') || t.closest('[data-color-anchor]'))) return;
      if (anchor.contains && anchor.contains(t)) return;
      closeColorPicker();
    }
    function onKey(ev) { if (ev.key === 'Escape') { ev.preventDefault(); closeColorPicker(); } }
    function onWin() { closeColorPicker(); }
    setTimeout(function () {
      document.addEventListener('mousedown', onDocDown, true);
      document.addEventListener('keydown', onKey, true);
      window.addEventListener('resize', onWin);
      window.addEventListener('blur', onWin);
    }, 0);
    colorPopCleanup = function () {
      document.removeEventListener('mousedown', onDocDown, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onWin);
      window.removeEventListener('blur', onWin);
    };
    return { close: closeColorPicker };
  }

  /* ---------------- 模态对话框 ---------------- */
  function modal(opts) {
    var root = document.getElementById('modal-root');
    clear(root);
    var boxStyle = { width: (opts.width || 470) + 'px' };
    if (opts.height) { boxStyle.height = typeof opts.height === 'number' ? opts.height + 'px' : opts.height; boxStyle.maxHeight = 'calc(100vh - 48px)'; }
    var box = el('div', { class: 'modal' + (opts.className ? ' ' + opts.className : ''), style: boxStyle });
    var head = el('div', { class: 'modal-head' }, [
      el('span', { text: opts.title || '' }),
      el('button', { class: 'modal-close', title: '关闭 (Esc)', html: icon('x', 18) })
    ]);
    var body = el('div', { class: 'modal-body' });
    if (typeof opts.body === 'string') body.innerHTML = opts.body;
    else if (opts.body) body.appendChild(opts.body);
    var foot = el('div', { class: 'modal-foot' });
    var api = { root: root, box: box, body: body, foot: foot, close: close };
    var closed = false;
    function close() {
      if (closed) return;
      closed = true;
      root.hidden = true; clear(root);
      document.removeEventListener('keydown', onKey, true);
      if (opts.onClose) { try { opts.onClose(); } catch (e) { console.error(e); } }
    }
    function onKey(ev) {
      if (ev.key === 'Escape') { ev.stopPropagation(); ev.preventDefault(); close(); }
    }
    head.querySelector('.modal-close').addEventListener('click', close);
    /* 点击标题栏拖动窗口（放大后可自由摆放；不会触发关闭按钮） */
    head.addEventListener('mousedown', function (ev) {
      if (ev.button !== 0) return;
      if (ev.target && ev.target.closest && ev.target.closest('.modal-close')) return;
      ev.preventDefault(); ev.stopPropagation();
      var r = box.getBoundingClientRect();
      box.style.position = 'fixed';
      box.style.left = Math.round(r.left) + 'px';
      box.style.top = Math.round(r.top) + 'px';
      box.style.margin = '0';
      box.style.width = Math.round(r.width) + 'px';
      box.style.maxWidth = 'none';
      box.style.maxHeight = 'none';
      box.classList.add('dragging');
      var sx = ev.clientX, sy = ev.clientY, ox = r.left, oy = r.top;
      function onDragMove(e) {
        var w = box.offsetWidth || r.width;
        var nx = Core.clamp(ox + e.clientX - sx, Math.min(0, 80 - w), window.innerWidth - 80);
        var ny = Core.clamp(oy + e.clientY - sy, 0, Math.max(0, window.innerHeight - 44));
        box.style.left = Math.round(nx) + 'px';
        box.style.top = Math.round(ny) + 'px';
      }
      function onDragUp() {
        box.classList.remove('dragging');
        document.removeEventListener('mousemove', onDragMove, true);
        document.removeEventListener('mouseup', onDragUp, true);
      }
      document.addEventListener('mousemove', onDragMove, true);
      document.addEventListener('mouseup', onDragUp, true);
    });
    (opts.buttons || []).forEach(function (b) {
      var btn = el('button', { class: 'btn' + (b.kind ? ' ' + b.kind : ''), text: b.text });
      btn.addEventListener('click', function () {
        if (b.onClick) { try { b.onClick(api, btn); } catch (e) { console.error(e); toast('操作失败：' + e.message, 'error'); } }
        else api.close();
      });
      foot.appendChild(btn);
    });
    box.appendChild(head); box.appendChild(body);
    if ((opts.buttons || []).length) box.appendChild(foot);
    /* 可拖动调整大小（右下角手柄） */
    if (opts.resizable !== false) {
      var rh = el('div', { class: 'modal-resize', title: '拖动调整窗口大小' });
      rh.addEventListener('mousedown', function (ev) {
        if (ev.button !== 0) return;
        ev.preventDefault(); ev.stopPropagation();
        var r = box.getBoundingClientRect();
        box.style.position = 'fixed';
        box.style.left = Math.round(r.left) + 'px';
        box.style.top = Math.round(r.top) + 'px';
        box.style.margin = '0';
        box.style.width = Math.round(r.width) + 'px';
        box.style.height = Math.round(r.height) + 'px';
        box.style.maxWidth = 'none';
        box.style.maxHeight = 'none';
        box.classList.add('resizing');
        var sx = ev.clientX, sy = ev.clientY, sw = r.width, sh = r.height;
        function mv(e) {
          var w = Math.max(330, Math.min(window.innerWidth - 16, sw + e.clientX - sx));
          var h = Math.max(200, Math.min(window.innerHeight - 16, sh + e.clientY - sy));
          box.style.width = Math.round(w) + 'px';
          box.style.height = Math.round(h) + 'px';
        }
        function up() {
          box.classList.remove('resizing');
          document.removeEventListener('mousemove', mv, true);
          document.removeEventListener('mouseup', up, true);
        }
        document.addEventListener('mousemove', mv, true);
        document.addEventListener('mouseup', up, true);
      });
      box.appendChild(rh);
    }
    root.appendChild(box);
    root.hidden = false;
    root.onmousedown = function (ev) {
      if (ev.target === root && opts.maskClose !== false) close();
    };
    document.addEventListener('keydown', onKey, true);
    setTimeout(function () {
      var f = box.querySelector('[data-autofocus]');
      if (f) { f.focus(); if (f.select) try { f.select(); } catch (e) { /* ignore */ } }
    }, 30);
    return api;
  }

  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      var done = false;
      modal({
        title: opts.title || '请确认',
        width: opts.width || 430,
        body: '<div style="white-space:pre-wrap;line-height:1.8">' + Core.esc(opts.message || '') + '</div>',
        buttons: [
          { text: opts.cancelText || '取消', onClick: function (api) { api.close(); } },
          { text: opts.okText || '确定', kind: opts.danger ? 'danger' : 'primary', onClick: function (api) { done = true; api.close(); resolve(true); } }
        ],
        onClose: function () { if (!done) resolve(false); }
      });
    });
  }

  function promptDialog(opts) {
    return new Promise(function (resolve) {
      var done = false;
      var inp = el('input', { class: 'inp', type: 'text', value: opts.value || '', placeholder: opts.placeholder || '', 'data-autofocus': '1' });
      var wrap = el('div', { class: 'form-row' }, [
        opts.label ? el('label', { text: opts.label }) : null,
        inp,
        opts.hint ? el('div', { class: 'small-note', text: opts.hint }) : null
      ]);
      var finish = function (val) { done = true; api.close(); resolve(val); };
      var api = modal({
        title: opts.title || '请输入',
        width: opts.width || 420,
        body: wrap,
        buttons: [
          { text: '取消', onClick: function (a) { a.close(); } },
          { text: opts.okText || '确定', kind: 'primary', onClick: function () { finish(inp.value.trim()); } }
        ],
        onClose: function () { if (!done) resolve(null); }
      });
      inp.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); finish(inp.value.trim()); }
      });
    });
  }

  return {
    ICONS: ICONS, icon: icon, el: el, $: $, $all: $all, clear: clear, setIcon: setIcon, isTyping: isTyping,
    toast: toast, showMenu: showMenu, hideMenu: hideMenu, modal: modal, confirm: confirmDialog, prompt: promptDialog,
    pickColor: pickColor, closeColorPicker: closeColorPicker, normHexColor: normHexColor
  };
})();
window.UI = UI;
