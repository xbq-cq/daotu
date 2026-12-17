/*!
 * 思图 · 思维导图  —  核心引擎 core.js
 * 主题 / 样式解析 / 布局几何 / 共享样式，编辑器与导出网页查看器共用。
 * 注意：本文件整体是 createMMCore 工厂函数，导出 HTML 时会通过 toString() 内嵌到网页里，
 *       因此函数内部不要引用工厂外的任何变量。
 */
function createMMCore() {
  'use strict';

  var VERSION = 1;

  /* ============================== 基础工具 ============================== */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 7);
  }
  function deepClone(o) { return JSON.parse(JSON.stringify(o)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function hexToRgb(hex) {
    if (typeof hex !== 'string') return null;
    var h = hex.trim().replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }
  function toHex2(n) { n = clamp(Math.round(n), 0, 255); var s = n.toString(16); return s.length < 2 ? '0' + s : s; }
  /* 颜色混合：t=0 取 a，t=1 取 b */
  function mix(a, b, t) {
    var ca = hexToRgb(a), cb = hexToRgb(b);
    if (!ca || !cb) return a;
    return '#' + toHex2(ca.r + (cb.r - ca.r) * t) + toHex2(ca.g + (cb.g - ca.g) * t) + toHex2(ca.b + (cb.b - ca.b) * t);
  }
  function lighten(hex, t) { return mix(hex, '#ffffff', t); }
  function darken(hex, t) { return mix(hex, '#000000', t); }
  function alpha(hex, a) {
    var c = hexToRgb(hex);
    return c ? 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')' : hex;
  }
  function luminance(hex) {
    var c = hexToRgb(hex); if (!c) return 1;
    return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
  }
  function fmtSize(bytes) {
    bytes = Number(bytes) || 0;
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1024 / 1024).toFixed(2) + ' MB';
  }
  function fmtTime(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function fmtClock(ts) {
    var d = new Date(ts);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }
  function truncate(s, n) {
    s = String(s == null ? '' : s);
    return s.length > n ? s.slice(0, n) + '…' : s;
  }

  /* ============================== 主题 ============================== */
  /* 主题样式中的占位符：
     bg: 'tint'(分支色浅底) | 'branch'(分支色) | 字面色
     color: 'branchDark' | 'branchLight' | 字面色
     borderColor: 'tintBorder' | 'branch' | 字面色 */
  var THEMES = {
    fresh: {
      id: 'fresh', name: '清新', dark: false,
      canvas: '#F5F6FA', pattern: 'dots', patternColor: '#D5DAE9',
      palette: ['#5B7CFA', '#F2994A', '#27AE60', '#E5484D', '#8B5CF6', '#0EA5E9', '#D946EF', '#14B8A6'],
      rainbow: true, lineColor: '#9AA6BC', lineWidth: 2.2,
      accent: '#4F6BF6', accentText: '#FFFFFF', text: '#1F2937', muted: '#8792A6',
      cardBg: '#FFFFFF', tableBorder: '#DDE3EE',
      styles: {
        root: { shape: 'roundRect', bg: '#4F46E5', color: '#FFFFFF', borderWidth: 0, radius: 14, fontSize: 21, fontWeight: 700, padX: 28, padY: 15, shadow: '0 10px 24px rgba(79,70,229,.26)' },
        l1: { shape: 'roundRect', bg: 'tint', color: 'branchDark', borderWidth: 1, borderColor: 'tintBorder', radius: 10, fontSize: 16, fontWeight: 700, padX: 16, padY: 9, shadow: '0 2px 6px rgba(30,41,59,.06)' },
        l2: { shape: 'roundRect', bg: '#FFFFFF', color: '#334155', borderWidth: 1, borderColor: '#E1E7F0', radius: 8, fontSize: 14, fontWeight: 400, padX: 12, padY: 7, shadow: '0 1px 3px rgba(30,41,59,.06)' }
      }
    },
    classic: {
      id: 'classic', name: '经典', dark: false,
      canvas: '#FBFBF7', pattern: 'none', patternColor: '#E5E7EB',
      palette: ['#E2574C', '#F2994A', '#3A9F6B', '#3C7DD9', '#8E5BD1', '#D24D8B', '#1FA3A3', '#7A8699'],
      rainbow: true, lineColor: '#9AA3B2', lineWidth: 2.2,
      accent: '#D9534F', accentText: '#FFFFFF', text: '#2B3445', muted: '#7C8698',
      cardBg: '#FFFFFF', tableBorder: '#DDE0E6',
      styles: {
        root: { shape: 'roundRect', bg: '#2B3445', color: '#FFFFFF', borderWidth: 0, radius: 14, fontSize: 21, fontWeight: 700, padX: 30, padY: 15, shadow: '0 8px 20px rgba(43,52,69,.22)' },
        l1: { shape: 'roundRect', bg: 'branch', color: 'branchLight', borderWidth: 0, radius: 8, fontSize: 16, fontWeight: 700, padX: 16, padY: 8, shadow: '0 2px 5px rgba(30,41,59,.16)' },
        l2: { shape: 'underline', bg: 'transparent', color: '#2B3445', borderWidth: 0, radius: 0, fontSize: 15, fontWeight: 400, padX: 8, padY: 6, shadow: '' }
      }
    },
    business: {
      id: 'business', name: '商务', dark: false,
      canvas: '#F3F6FB', pattern: 'grid', patternColor: '#E2E9F4',
      palette: ['#2563EB', '#0E7490', '#4F46E5', '#0F766E', '#7C3AED', '#1D4ED8', '#0369A1', '#4338CA'],
      rainbow: true, lineColor: '#8CA3C2', lineWidth: 2,
      accent: '#2563EB', accentText: '#FFFFFF', text: '#1E293B', muted: '#7B8BA3',
      cardBg: '#FFFFFF', tableBorder: '#D6E0EE',
      styles: {
        root: { shape: 'roundRect', bg: '#1E3A8A', color: '#FFFFFF', borderWidth: 0, radius: 10, fontSize: 21, fontWeight: 700, padX: 30, padY: 15, shadow: '0 10px 24px rgba(30,58,138,.25)' },
        l1: { shape: 'rect', bg: 'tint', color: 'branchDark', borderWidth: 1, borderColor: 'tintBorder', radius: 6, fontSize: 16, fontWeight: 700, padX: 16, padY: 9, shadow: '' },
        l2: { shape: 'rect', bg: '#FFFFFF', color: '#334155', borderWidth: 1, borderColor: '#DCE5F2', radius: 5, fontSize: 14, fontWeight: 400, padX: 12, padY: 7, shadow: '' }
      }
    },
    warm: {
      id: 'warm', name: '暖阳', dark: false,
      canvas: '#FDF8F3', pattern: 'dots', patternColor: '#F0DDCB',
      palette: ['#EA7A3C', '#D9524E', '#C08A2E', '#2F9E77', '#7C6BD6', '#C4568A', '#3A8FBF', '#8A6A55'],
      rainbow: true, lineColor: '#C9A58F', lineWidth: 2.2,
      accent: '#DD6B20', accentText: '#FFFFFF', text: '#3D2F27', muted: '#A08B7D',
      cardBg: '#FFFFFF', tableBorder: '#F0DCCB',
      styles: {
        root: { shape: 'capsule', bg: '#DD6B20', color: '#FFFFFF', borderWidth: 0, radius: 999, fontSize: 21, fontWeight: 700, padX: 34, padY: 15, shadow: '0 10px 22px rgba(221,107,32,.28)' },
        l1: { shape: 'roundRect', bg: 'tint', color: 'branchDark', borderWidth: 0, radius: 999, fontSize: 16, fontWeight: 700, padX: 18, padY: 9, shadow: '' },
        l2: { shape: 'roundRect', bg: '#FFFFFF', color: '#4A3A30', borderWidth: 1, borderColor: '#F0DCCB', radius: 8, fontSize: 14, fontWeight: 400, padX: 12, padY: 7, shadow: '' }
      }
    },
    dark: {
      id: 'dark', name: '暗夜', dark: true,
      canvas: '#141821', pattern: 'dots', patternColor: '#2B3242',
      palette: ['#7C93FF', '#F6A65B', '#3DD68C', '#FF6B6B', '#B794F6', '#38BDF8', '#F472B6', '#2DD4BF'],
      rainbow: true, lineColor: '#5B667C', lineWidth: 2.2,
      accent: '#6D83F5', accentText: '#FFFFFF', text: '#E5E9F2', muted: '#8D99AF',
      cardBg: '#212836', tableBorder: '#3A4357',
      styles: {
        root: { shape: 'roundRect', bg: '#4F46E5', color: '#FFFFFF', borderWidth: 0, radius: 14, fontSize: 21, fontWeight: 700, padX: 28, padY: 15, shadow: '0 10px 26px rgba(0,0,0,.5)' },
        l1: { shape: 'roundRect', bg: 'tint', color: 'branchLight', borderWidth: 1, borderColor: 'tintBorder', radius: 10, fontSize: 16, fontWeight: 700, padX: 16, padY: 9, shadow: '' },
        l2: { shape: 'underline', bg: 'transparent', color: '#DCE3F0', borderWidth: 0, radius: 0, fontSize: 14.5, fontWeight: 400, padX: 8, padY: 6, shadow: '' }
      }
    }
  };
  var THEME_ORDER = ['fresh', 'classic', 'business', 'warm', 'dark'];

  var MARKERS = [
    { id: 'star', icon: '⭐', name: '星标' },
    { id: 'fire', icon: '🔥', name: '重点' },
    { id: 'warn', icon: '⚠️', name: '注意' },
    { id: 'q', icon: '❓', name: '疑问' },
    { id: 'check', icon: '✅', name: '已完成' },
    { id: 'idea', icon: '💡', name: '想法' },
    { id: 'pin', icon: '📌', name: '待办' },
    { id: 'clock', icon: '⏰', name: '时间' },
    { id: 'flag', icon: '🚩', name: '目标' },
    { id: 'prio1', icon: '①', name: '优先级 1' },
    { id: 'prio2', icon: '②', name: '优先级 2' },
    { id: 'prio3', icon: '③', name: '优先级 3' },
    { id: 'thumb', icon: '👍', name: '赞' }
  ];
  var MARKER_MAP = {};
  MARKERS.forEach(function (m) { MARKER_MAP[m.id] = m; });

  var LAYOUTS = [
    { id: 'mindmap', name: '思维导图（双向）', hint: '根节点居中，分支向左右两侧展开' },
    { id: 'logic-right', name: '逻辑图（向右）', hint: '自左向右逐级展开' },
    { id: 'logic-left', name: '逻辑图（向左）', hint: '自右向左逐级展开' },
    { id: 'tree-down', name: '树形图（向下）', hint: '自上而下逐级展开' },
    { id: 'custom', name: '自定义方向', hint: '每个子节点可单独指定左 / 右 / 上 / 下方向；在节点属性里设置方向会自动切换到该布局' }
  ];
  var LAYOUT_MAP = {};
  LAYOUTS.forEach(function (l) { LAYOUT_MAP[l.id] = l; });

  var SPACINGS = [
    { id: 'standard', name: '标准间隔', hint: '节点之间保持舒展的间距' },
    { id: 'compact', name: '节点紧凑模式', hint: '收紧节点内边距、字号与间距，明显减少导图整体高度' }
  ];

  /* 可选字体（节点局部文字 / 表格单元格） */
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
  var FONT_SIZES = [10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 28, 32, 36];

  /* ============================== 样式解析 ============================== */
  function resolveBgToken(tok, branch, theme) {
    if (!tok) return 'transparent';
    if (tok === 'tint') return theme.dark ? alpha(branch, 0.24) : lighten(branch, 0.86);
    if (tok === 'branch') return branch;
    if (tok === 'card') return theme.cardBg;
    return tok;
  }
  function resolveColorToken(tok, branch, theme) {
    if (!tok) return theme.text || '#1F2937';
    if (tok === 'branchDark') return theme.dark ? lighten(branch, 0.32) : darken(branch, 0.3);
    if (tok === 'branchLight') return theme.dark ? lighten(branch, 0.12) : '#FFFFFF';
    if (tok === 'branch') return branch;
    return tok;
  }
  function resolveBorderToken(tok, branch, theme) {
    if (!tok) return '';
    if (tok === 'tintBorder') return theme.dark ? alpha(branch, 0.5) : mix(branch, '#ffffff', 0.55);
    if (tok === 'branch') return branch;
    return tok;
  }

  /* node: 节点数据；ctx: { depth, branchColor, theme } */
  function resolveNodeStyle(node, ctx) {
    var theme = ctx.theme || THEMES.fresh;
    var depth = ctx.depth || 0;
    var branch = ctx.branchColor || theme.palette[0];
    var base = depth === 0 ? theme.styles.root : (depth === 1 ? theme.styles.l1 : theme.styles.l2);
    var isTable = !!node.table;
    var shape = base.shape || 'roundRect';
    var hasFill = !!node.fill;
    if (node.shape) shape = node.shape;
    else if (hasFill && (shape === 'underline' || shape === 'none')) shape = 'roundRect';
    var plain = (shape === 'underline' || shape === 'none');
    var bg = hasFill ? node.fill : (plain ? 'transparent' : resolveBgToken(base.bg, branch, theme));
    var baseColor = resolveColorToken(base.color, branch, theme);
    var color = node.textColor || baseColor;
    var borderWidth = node.borderWidth != null ? Number(node.borderWidth) : (base.borderWidth || 0);
    var borderColor = node.borderColor || resolveBorderToken(base.borderColor, branch, theme) || branch;
    if (plain) borderWidth = 0;
    var radius;
    if (shape === 'roundRect') radius = (base.shape === 'roundRect' && base.radius != null) ? base.radius : 10;
    else if (shape === 'rect') radius = (base.shape === 'rect' && base.radius != null) ? base.radius : 4;
    else if (shape === 'capsule') radius = 999;
    else radius = 0;
    var fontSize = node.fontSize ? Number(node.fontSize) : base.fontSize;
    var fontWeight = base.fontWeight || 400;
    if (node.bold === true) fontWeight = 700; else if (node.bold === false) fontWeight = 400;
    var fontStyle = node.italic ? 'italic' : 'normal';
    var textDecoration = node.underline ? 'underline' : 'none';
    var textAlign = node.align || (depth === 0 ? 'center' : 'left');
    var shadow = plain ? '' : (hasFill ? '0 1px 4px rgba(15,23,42,.12)' : (base.shadow || ''));
    var bottomBorder = '';
    if (shape === 'underline') bottomBorder = '2.5px solid ' + (node.lineColor || branch);
    var padX = base.padX != null ? base.padX : 12;
    var padY = base.padY != null ? base.padY : 7;
    if (isTable) {
      shape = node.shape === 'capsule' ? 'capsule' : 'roundRect';
      bg = node.fill || theme.cardBg;
      color = node.textColor || theme.text;
      borderWidth = node.borderWidth != null ? Number(node.borderWidth) : 1;
      borderColor = node.borderColor || theme.tableBorder;
      radius = shape === 'capsule' ? 14 : 12;
      shadow = theme.dark ? '0 8px 22px rgba(0,0,0,.35)' : '0 4px 16px rgba(30,41,59,.09)';
      padX = 0; padY = 0; bottomBorder = '';
    }
    var compact = !!ctx.compact;
    if (compact) {
      /* 节点紧凑模式：缩小节点内边距、字号与圆角，使整张导图（尤其横向逻辑图）高度明显降低 */
      if (!isTable) {
        padX = Math.max(4, Math.round(padX * 0.68));
        padY = Math.max(1, Math.round(padY * 0.4));
        if (radius > 10) radius = Math.round(radius * 0.72);
        if (shadow) shadow = '0 1px 3px rgba(15,23,42,.08)';
      }
      fontSize = Math.max(11, fontSize - 1);
    }
    var fixedW = 0, fixedH = 0;
    if (!isTable) {
      var fw = Number(node.width), fh = Number(node.height);
      if (isFinite(fw) && fw >= 40 && fw <= 2000) fixedW = Math.round(fw);
      if (isFinite(fh) && fh >= 24 && fh <= 1600) fixedH = Math.round(fh);
    }
    return {
      shape: shape, bg: bg, color: color, borderWidth: borderWidth, borderColor: borderColor, radius: radius,
      fontSize: fontSize, fontWeight: fontWeight, fontStyle: fontStyle, textDecoration: textDecoration,
      textAlign: textAlign, padX: padX, padY: padY, shadow: shadow, bottomBorder: bottomBorder,
      branchColor: branch, depth: depth, isRoot: depth === 0, isTable: isTable, dark: !!theme.dark, compact: compact,
      fixedW: fixedW, fixedH: fixedH
    };
  }

  function nodeStyleCss(st) {
    var parts = [
      'background:' + st.bg,
      'color:' + st.color,
      'border-radius:' + st.radius + 'px',
      'font-size:' + st.fontSize + 'px',
      'font-weight:' + st.fontWeight,
      'font-style:' + st.fontStyle,
      'text-decoration:' + st.textDecoration,
      'text-align:' + st.textAlign,
      'padding:' + st.padY + 'px ' + st.padX + 'px',
      'line-height:' + (st.compact ? '1.32' : '1.5'),
      '--mm-branch:' + st.branchColor,
      '--mm-bg:' + (st.dark ? themeFallbackCard(st) : '#ffffff'),
      '--mm-text:' + (st.dark ? '#E5E9F2' : '#1F2937')
    ];
    if (st.borderWidth > 0) parts.push('border:' + st.borderWidth + 'px solid ' + st.borderColor);
    if (st.bottomBorder) parts.push('border-bottom:' + st.bottomBorder);
    if (st.shadow) parts.push('box-shadow:' + st.shadow);
    if (st.fixedW) parts.push('width:' + st.fixedW + 'px;max-width:none');
    if (st.fixedH) parts.push('min-height:' + st.fixedH + 'px');
    return parts.join(';');
  }
  function themeFallbackCard(st) { return st.dark ? '#212836' : '#ffffff'; }

  function themeVars(theme) {
    return [
      '--mm-text:' + theme.text,
      '--mm-muted:' + theme.muted,
      '--mm-table-border:' + theme.tableBorder,
      '--mm-accent:' + theme.accent,
      '--mm-accent-text:' + (theme.accentText || '#ffffff'),
      '--mm-label-bg:' + (theme.dark ? theme.cardBg : '#ffffff'),
      '--mm-label-color:' + theme.text,
      '--mm-bg:' + (theme.dark ? theme.cardBg : '#ffffff'),
      '--mm-font:' + '"Microsoft YaHei","PingFang SC","Hiragino Sans GB","Segoe UI",system-ui,sans-serif'
    ].join(';');
  }

  function canvasBgCss(theme, map) {
    var color = (map && map.bgColor) || theme.canvas;
    var pattern = (map && map.pattern != null) ? map.pattern : theme.pattern;
    var img = 'none';
    if (pattern === 'dots') {
      img = 'radial-gradient(circle, ' + theme.patternColor + ' 1.3px, transparent 1.4px)';
      return { backgroundColor: color, backgroundImage: img, backgroundSize: '22px 22px', backgroundPosition: '0 0' };
    }
    if (pattern === 'grid') {
      img = 'linear-gradient(' + theme.patternColor + ' 1px, transparent 1px), linear-gradient(90deg, ' + theme.patternColor + ' 1px, transparent 1px)';
      return { backgroundColor: color, backgroundImage: img, backgroundSize: '26px 26px', backgroundPosition: '0 0' };
    }
    return { backgroundColor: color, backgroundImage: 'none', backgroundSize: 'auto', backgroundPosition: '0 0' };
  }

  function headerTint(theme, branchColor) {
    if (theme.dark) return alpha(branchColor, 0.3);
    return lighten(branchColor, 0.84);
  }

  /* ============================== 默认表格 ============================== */
  function defaultNewTable(rows, cols) {
    rows = rows || 3; cols = cols || 3;
    var cells = [];
    for (var r = 0; r < rows; r++) {
      var row = [];
      for (var c = 0; c < cols; c++) row.push({ text: '' });
      cells.push(row);
    }
    return { rows: rows, cols: cols, cells: cells, headerRow: true };
  }

  /* ============================== 布局引擎 ============================== */
  function gapsFor(spacing) {
    if (spacing === 'compact') return { gx: 22, gy: 4, gxTree: 8, gyTree: 16, sumOff: 10, rootGap: 24, bound: 10, sumGap: 3 };
    return { gx: 46, gy: 16, gxTree: 26, gyTree: 50, sumOff: 22, rootGap: 52, bound: 18, sumGap: 6 };
  }

  function buildLayoutOpts(map) {
    var theme = THEMES[map.theme] || THEMES.fresh;
    return {
      theme: theme,
      spacing: map.spacing || 'standard',
      rainbow: map.rainbow !== false,
      lineStyle: map.lineStyle || { type: 'curve', width: theme.lineWidth || 2.2 }
    };
  }

  function computeLayout(map, sizes, opts) {
    opts = opts || {};
    sizes = sizes || {};
    var theme = opts.theme || THEMES[map && map.theme] || THEMES.fresh;
    var nodes = (map && map.nodes) || {};
    var rootId = map && map.rootId;
    var result = {
      positions: {}, order: [], edges: [], summaries: [], boundaries: [], relationships: [],
      bounds: { x: 0, y: 0, w: 0, h: 0 }, visibleCount: 0, totalCount: Object.keys(nodes).length
    };
    if (!rootId || !nodes[rootId]) return result;
    var layout = (map.layout && LAYOUT_MAP[map.layout]) ? map.layout : 'mindmap';
    var G = gapsFor(opts.spacing || map.spacing || 'standard');
    var palette = (theme.palette && theme.palette.length) ? theme.palette : ['#5B7CF6'];
    var rainbow = opts.rainbow != null ? opts.rainbow : (map.rainbow !== false);
    var ls = opts.lineStyle || map.lineStyle || {};
    var edgeType = ls.type || 'curve';
    var edgeWidth = ls.width || theme.lineWidth || 2;

    function kidsOf(id) {
      var n = nodes[id];
      if (!n || !Array.isArray(n.children)) return [];
      var out = [];
      for (var i = 0; i < n.children.length; i++) if (nodes[n.children[i]]) out.push(n.children[i]);
      return out;
    }
    function colIdx(branch) { return ((branch % palette.length) + palette.length) % palette.length; }
    function f(n) { return Math.round(n * 10) / 10; }

    /* 全部后代数量（不受折叠影响） */
    var descMemo = {};
    function allDesc(id) {
      if (descMemo[id] != null) return descMemo[id];
      var c = 0, ks = kidsOf(id);
      for (var i = 0; i < ks.length; i++) c += 1 + allDesc(ks[i]);
      descMemo[id] = c;
      return c;
    }

    /* 概要：按父节点分组，索引裁剪 */
    var sumsByParent = {};
    (map.summaries || []).forEach(function (s) {
      if (!nodes[s.parentId]) return;
      var ks = kidsOf(s.parentId);
      if (!ks.length) return;
      var a = Math.min(s.start, s.end), b = Math.max(s.start, s.end);
      a = clamp(a, 0, ks.length - 1); b = clamp(b, 0, ks.length - 1);
      (sumsByParent[s.parentId] = sumsByParent[s.parentId] || []).push({ id: s.id, text: s.text || '', a: a, b: b });
    });
    Object.keys(sumsByParent).forEach(function (pid) {
      sumsByParent[pid].sort(function (x, y) { return x.a - y.a || x.b - y.b; });
    });

    function size(id) {
      var s = sizes[id];
      return { w: (s && s.w) || 96, h: (s && s.h) || 36 };
    }
    function sumSize(s) {
      var z = sizes['sum_' + s.id];
      return { w: (z && z.w) || 96, h: (z && z.h) || 28 };
    }

    var positions = result.positions;
    var summaryGeom = {};

    /* ---------- 横向（左右）布局 ---------- */
    function measureH(id) {
      var node = nodes[id], sz = size(id), ks = kidsOf(id);
      var visible = !node.collapsed;
      var cm = [];
      if (visible) for (var i = 0; i < ks.length; i++) cm.push(measureH(ks[i]));
      var totalH = 0, maxChildW = 0;
      for (var j = 0; j < cm.length; j++) {
        totalH += cm[j].sh;
        if (j) totalH += G.gy;
        if (cm[j].sw > maxChildW) maxChildW = cm[j].sw;
      }
      var sh = sz.h > totalH ? sz.h : totalH;
      var sw = sz.w + (cm.length ? G.gx + maxChildW : 0);
      var sumExt = 0;
      var list = visible ? (sumsByParent[id] || []) : [];
      for (var s = 0; s < list.length; s++) {
        var lbl = sumSize(list[s]);
        var rel = 0;
        for (var k = list[s].a; k <= list[s].b; k++) rel = Math.max(rel, sz.w + G.gx + cm[k].sw);
        var ext = rel + G.sumOff + G.sumGap + lbl.w;
        if (ext > sumExt) sumExt = ext;
      }
      if (sumExt > sw) sw = sumExt;
      var kids = [];
      for (var q = 0; q < cm.length; q++) kids.push({ id: ks[q], m: cm[q] });
      return { id: id, w: sz.w, h: sz.h, sw: sw, sh: sh, kids: kids, totalH: totalH };
    }

    function placeH(m, blockX, top, dir, depth, branch, parentId) {
      var node = nodes[m.id];
      var ny = top + (m.sh - m.h) / 2;
      var nx = dir > 0 ? blockX : blockX + m.sw - m.w;
      positions[m.id] = {
        id: m.id, x: nx, y: ny, w: m.w, h: m.h, depth: depth, branch: branch,
        dir: dir > 0 ? 'right' : 'left', parentId: parentId || null,
        hasKids: kidsOf(m.id).length > 0, allKids: kidsOf(m.id).length, desc: allDesc(m.id), collapsed: !!node.collapsed
      };
      if (!m.kids.length) return;
      var n = m.kids.length;
      var cTop = top + (m.sh - m.totalH) / 2;
      var tops = [];
      var nearX = dir > 0 ? nx + m.w + G.gx : nx - G.gx;
      for (var i = 0; i < n; i++) {
        var k = m.kids[i];
        tops.push(cTop);
        var cb = parentId == null ? i : branch;
        var cBlockX = dir > 0 ? nearX : nearX - k.m.sw;
        placeH(k.m, cBlockX, cTop, dir, depth + 1, cb, m.id);
        cTop += k.m.sh + G.gy;
      }
      var list = sumsByParent[m.id] || [];
      for (var s = 0; s < list.length; s++) {
        var sm = list[s], lbl = sumSize(sm);
        var ext = 0;
        for (var t = sm.a; t <= sm.b; t++) ext = Math.max(ext, m.kids[t].m.sw);
        var gTop = tops[sm.a] + 2, gBot = tops[sm.b] + m.kids[sm.b].m.sh - 2;
        if (gBot - gTop < 16) { var mid0 = (gTop + gBot) / 2; gTop = mid0 - 8; gBot = mid0 + 8; }
        var midY = (gTop + gBot) / 2;
        var bx, lx, bracket, r = Math.min(12, Math.max(1, (gBot - gTop) / 2));
        if (dir > 0) {
          bx = nearX + ext + G.sumOff;
          bracket = 'M ' + f(bx - 9) + ' ' + f(gTop) + ' C ' + f(bx - 3) + ' ' + f(gTop) + ' ' + f(bx) + ' ' + f(gTop + 3) + ' ' + f(bx) + ' ' + f(gTop + r) +
            ' L ' + f(bx) + ' ' + f(gBot - r) + ' C ' + f(bx) + ' ' + f(gBot - 3) + ' ' + f(bx - 3) + ' ' + f(gBot) + ' ' + f(bx - 9) + ' ' + f(gBot);
          lx = bx + G.sumGap;
        } else {
          bx = nearX - ext - G.sumOff;
          bracket = 'M ' + f(bx + 9) + ' ' + f(gTop) + ' C ' + f(bx + 3) + ' ' + f(gTop) + ' ' + f(bx) + ' ' + f(gTop + 3) + ' ' + f(bx) + ' ' + f(gTop + r) +
            ' L ' + f(bx) + ' ' + f(gBot - r) + ' C ' + f(bx) + ' ' + f(gBot - 3) + ' ' + f(bx + 3) + ' ' + f(gBot) + ' ' + f(bx + 9) + ' ' + f(gBot);
          lx = bx - G.sumGap - lbl.w;
        }
        var cIdx = branch < 0 ? sm.a : branch;
        summaryGeom[sm.id] = {
          id: sm.id, x: lx, y: midY - lbl.h / 2, w: lbl.w, h: lbl.h,
          side: dir > 0 ? 'right' : 'left', bracket: bracket,
          color: palette[colIdx(cIdx)], text: sm.text, parentId: m.id, branch: cIdx
        };
      }
    }

    function layoutMindmap() {
      var root = nodes[rootId], sz = size(rootId);
      var ks = root.collapsed ? [] : kidsOf(rootId);
      var nR = Math.ceil(ks.length / 2);
      var rKids = ks.slice(0, nR), lKids = ks.slice(nR);
      var rM = rKids.map(function (k) { return measureH(k); });
      var lM = lKids.map(function (k) { return measureH(k); });
      var rH = 0, lH = 0, i;
      for (i = 0; i < rM.length; i++) { rH += rM[i].sh; if (i) rH += G.gy; }
      for (i = 0; i < lM.length; i++) { lH += lM[i].sh; if (i) lH += G.gy; }
      positions[rootId] = {
        id: rootId, x: 0, y: -sz.h / 2, w: sz.w, h: sz.h, depth: 0, branch: -1, dir: 'none', parentId: null,
        hasKids: kidsOf(rootId).length > 0, allKids: kidsOf(rootId).length, desc: allDesc(rootId), collapsed: !!root.collapsed
      };
      var top = -rH / 2;
      for (i = 0; i < rM.length; i++) {
        placeH(rM[i], sz.w + G.rootGap, top, 1, 1, i, rootId);
        top += rM[i].sh + G.gy;
      }
      top = -lH / 2;
      for (i = 0; i < lM.length; i++) {
        placeH(lM[i], -(G.rootGap + lM[i].sw), top, -1, 1, nR + i, rootId);
        top += lM[i].sh + G.gy;
      }
      /* 根节点上的概要（仅处理落在同一侧的区间） */
      if (!root.collapsed) {
        var list = sumsByParent[rootId] || [];
        for (var s = 0; s < list.length; s++) {
          var sm = list[s], dir, kidsM, base;
          if (sm.b < nR) { kidsM = rM; base = 0; dir = 1; }
          else if (sm.a >= nR) { kidsM = lM; base = nR; dir = -1; }
          else continue;
          var a = sm.a - base, b = sm.b - base;
          var ext = 0;
          for (i = a; i <= b; i++) ext = Math.max(ext, kidsM[i].sw);
          var lbl = sumSize(sm);
          var startTop = dir > 0 ? -rH / 2 : -lH / 2;
          var t0 = startTop;
          for (i = 0; i < a; i++) t0 += kidsM[i].sh + G.gy;
          var gTop = t0 + 2, t1 = t0;
          for (i = a; i <= b; i++) { t1 += kidsM[i].sh; if (i < b) t1 += G.gy; }
          var gBot = t1 - 2;
          if (gBot - gTop < 16) { var mid0 = (gTop + gBot) / 2; gTop = mid0 - 8; gBot = mid0 + 8; }
          var r = Math.min(12, Math.max(1, (gBot - gTop) / 2));
          var bx, lx, bracket, nearX;
          if (dir > 0) {
            nearX = sz.w + G.rootGap;
            bx = nearX + ext + G.sumOff;
            bracket = 'M ' + f(bx - 9) + ' ' + f(gTop) + ' C ' + f(bx - 3) + ' ' + f(gTop) + ' ' + f(bx) + ' ' + f(gTop + 3) + ' ' + f(bx) + ' ' + f(gTop + r) +
              ' L ' + f(bx) + ' ' + f(gBot - r) + ' C ' + f(bx) + ' ' + f(gBot - 3) + ' ' + f(bx - 3) + ' ' + f(gBot) + ' ' + f(bx - 9) + ' ' + f(gBot);
            lx = bx + G.sumGap;
          } else {
            nearX = -G.rootGap;
            bx = nearX - ext - G.sumOff;
            bracket = 'M ' + f(bx + 9) + ' ' + f(gTop) + ' C ' + f(bx + 3) + ' ' + f(gTop) + ' ' + f(bx) + ' ' + f(gTop + 3) + ' ' + f(bx) + ' ' + f(gTop + r) +
              ' L ' + f(bx) + ' ' + f(gBot - r) + ' C ' + f(bx) + ' ' + f(gBot - 3) + ' ' + f(bx + 3) + ' ' + f(gBot) + ' ' + f(bx + 9) + ' ' + f(gBot);
            lx = bx - G.sumGap - lbl.w;
          }
          var midY = (gTop + gBot) / 2;
          summaryGeom[sm.id] = {
            id: sm.id, x: lx, y: midY - lbl.h / 2, w: lbl.w, h: lbl.h,
            side: dir > 0 ? 'right' : 'left', bracket: bracket,
            color: palette[colIdx(sm.a)], text: sm.text, parentId: rootId, branch: sm.a
          };
        }
      }
    }

    function layoutLogic(dir) {
      var m = measureH(rootId);
      placeH(m, 0, 0, dir, 0, -1, null);
    }

    /* ---------- 纵向（向下树形）布局 ---------- */
    function measureV(id) {
      var node = nodes[id], sz = size(id), ks = kidsOf(id);
      var visible = !node.collapsed;
      var cm = [];
      if (visible) for (var i = 0; i < ks.length; i++) cm.push(measureV(ks[i]));
      var totalW = 0, maxChildH = 0;
      for (var j = 0; j < cm.length; j++) {
        totalW += cm[j].sw;
        if (j) totalW += G.gxTree;
        if (cm[j].sh > maxChildH) maxChildH = cm[j].sh;
      }
      var sw = sz.w > totalW ? sz.w : totalW;
      var sh = sz.h + (cm.length ? G.gyTree + maxChildH : 0);
      var sumExt = 0;
      var list = visible ? (sumsByParent[id] || []) : [];
      for (var s = 0; s < list.length; s++) {
        var lbl = sumSize(list[s]);
        var rel = 0;
        for (var k = list[s].a; k <= list[s].b; k++) rel = Math.max(rel, sz.h + G.gyTree + cm[k].sh);
        var ext = rel + G.sumOff + G.sumGap + lbl.h;
        if (ext > sumExt) sumExt = ext;
      }
      if (sumExt > sh) sh = sumExt;
      var kids = [];
      for (var q = 0; q < cm.length; q++) kids.push({ id: ks[q], m: cm[q] });
      return { id: id, w: sz.w, h: sz.h, sw: sw, sh: sh, kids: kids, totalW: totalW };
    }

    function placeV(m, left, top, depth, branch, parentId) {
      var node = nodes[m.id];
      var nx = left + (m.sw - m.w) / 2;
      positions[m.id] = {
        id: m.id, x: nx, y: top, w: m.w, h: m.h, depth: depth, branch: branch,
        dir: 'down', parentId: parentId || null,
        hasKids: kidsOf(m.id).length > 0, allKids: kidsOf(m.id).length, desc: allDesc(m.id), collapsed: !!node.collapsed
      };
      if (!m.kids.length) return;
      var n = m.kids.length;
      var cLeft = left + (m.sw - m.totalW) / 2;
      var cTop = top + m.h + G.gyTree;
      var lefts = [];
      for (var i = 0; i < n; i++) {
        var k = m.kids[i];
        lefts.push(cLeft);
        var cb = parentId == null ? i : branch;
        placeV(k.m, cLeft, cTop, depth + 1, cb, m.id);
        cLeft += k.m.sw + G.gxTree;
      }
      var list = sumsByParent[m.id] || [];
      for (var s = 0; s < list.length; s++) {
        var sm = list[s], lbl = sumSize(sm);
        var ext = 0;
        for (var t = sm.a; t <= sm.b; t++) ext = Math.max(ext, m.kids[t].m.sh);
        var gx1 = lefts[sm.a] + 4, gx2 = lefts[sm.b] + m.kids[sm.b].m.sw - 4;
        if (gx2 - gx1 < 24) { var mid0 = (gx1 + gx2) / 2; gx1 = mid0 - 12; gx2 = mid0 + 12; }
        var by = cTop + ext + G.sumOff;
        var midX = (gx1 + gx2) / 2;
        var r = Math.min(12, Math.max(1, (gx2 - gx1) / 2));
        var bracket = 'M ' + f(gx1) + ' ' + f(by - 9) + ' C ' + f(gx1) + ' ' + f(by - 3) + ' ' + f(gx1 + 3) + ' ' + f(by) + ' ' + f(gx1 + r) + ' ' + f(by) +
          ' L ' + f(gx2 - r) + ' ' + f(by) + ' C ' + f(gx2 - 3) + ' ' + f(by) + ' ' + f(gx2) + ' ' + f(by - 3) + ' ' + f(gx2) + ' ' + f(by - 9);
        var cIdx = parentId == null ? sm.a : branch;
        summaryGeom[sm.id] = {
          id: sm.id, x: midX - lbl.w / 2, y: by + G.sumGap + 2, w: lbl.w, h: lbl.h,
          side: 'down', bracket: bracket, color: palette[colIdx(cIdx)], text: sm.text, parentId: m.id, branch: cIdx
        };
      }
    }

    function layoutTree() {
      var m = measureV(rootId);
      placeV(m, 0, 0, 0, -1, null);
    }

    /* ---------- 自定义方向布局 ----------
       每个子节点可用 node.dir='left'|'right'|'up'|'down' 指定相对父节点的方向；
       未指定时继承父节点方向（根节点子节点默认向右）。同一父节点可同时朝多个方向展开。 */
    function layoutCustom() {
      var VALID_DIR = { left: 1, right: 1, up: 1, down: 1 };
      function effDir(id, inherited) {
        var d = nodes[id] && nodes[id].dir;
        return (d && VALID_DIR[d]) ? d : (inherited || 'right');
      }
      function basePos(id, depth, branch) {
        return {
          id: id, x: 0, y: 0, w: 0, h: 0, depth: depth, branch: branch,
          dir: 'right', parentId: null,
          hasKids: kidsOf(id).length > 0, allKids: kidsOf(id).length, desc: allDesc(id),
          collapsed: !!nodes[id].collapsed
        };
      }
      function sub(id, inheritedDir, depth, branch) {
        var node = nodes[id], sz = size(id);
        var res = { id: id, w: sz.w, h: sz.h, rel: {}, box: { x: 0, y: 0, w: sz.w, h: sz.h } };
        var selfPos = basePos(id, depth, branch);
        selfPos.x = 0; selfPos.y = 0; selfPos.w = sz.w; selfPos.h = sz.h;
        res.rel[id] = selfPos;
        if (node.collapsed) return res;
        var ks = kidsOf(id);
        if (!ks.length) return res;
        var groups = { left: [], right: [], up: [], down: [] };
        ks.forEach(function (kid, idx) {
          var pd = effDir(kid, inheritedDir);
          var kb = (depth === 0) ? idx : branch;
          groups[pd].push({ id: kid, dir: pd, m: sub(kid, pd, depth + 1, kb), bbox: null });
        });
        function expandBox(x1, y1, x2, y2) {
          var b = res.box;
          if (x1 < b.x) { b.w += b.x - x1; b.x = x1; }
          if (y1 < b.y) { b.h += b.y - y1; b.y = y1; }
          if (x2 > b.x + b.w) b.w = x2 - b.x;
          if (y2 > b.y + b.h) b.h = y2 - b.y;
        }
        function placeChild(g) {
          var m = g.m;
          Object.keys(m.rel).forEach(function (cid) {
            var p = m.rel[cid], np = {};
            Object.keys(p).forEach(function (k) { np[k] = p[k]; });
            np.x = p.x + g.cx; np.y = p.y + g.cy;
            if (cid === g.id) { np.parentId = id; np.dir = g.dir; }
            res.rel[cid] = np;
          });
          expandBox(m.box.x + g.cx, m.box.y + g.cy, m.box.x + g.cx + m.box.w, m.box.y + g.cy + m.box.h);
        }
        var gx = G.gx, gy = G.gy, gxT = G.gxTree, gyT = G.gyTree;
        /* ---- 1) 左右方向：子树垂直排列，整体以父节点中线居中 ---- */
        ['right', 'left'].forEach(function (side) {
          var list = groups[side];
          if (!list.length) return;
          var totalH = 0;
          list.forEach(function (g, i) { totalH += g.m.box.h + (i ? gy : 0); });
          var cursorY = (sz.h - totalH) / 2;
          list.forEach(function (g) {
            var cx = side === 'right' ? (sz.w + gx - g.m.box.x) : (-gx - g.m.box.w - g.m.box.x);
            var cy = cursorY - g.m.box.y;
            g.cx = cx; g.cy = cy;
            placeChild(g);
            g.bbox = { x1: cx + g.m.box.x, x2: cx + g.m.box.x + g.m.box.w, y1: cy + g.m.box.y, y2: cy + g.m.box.y + g.m.box.h };
            cursorY += g.m.box.h + gy;
          });
        });
        /* 左右组整体包围盒（用于和上下方向避让） */
        var sideList = groups.right.concat(groups.left), sideBox = null;
        if (sideList.length) {
          sideBox = { x1: Infinity, x2: -Infinity, y1: Infinity, y2: -Infinity };
          sideList.forEach(function (g) {
            var b = g.bbox;
            if (b.x1 < sideBox.x1) sideBox.x1 = b.x1;
            if (b.x2 > sideBox.x2) sideBox.x2 = b.x2;
            if (b.y1 < sideBox.y1) sideBox.y1 = b.y1;
            if (b.y2 > sideBox.y2) sideBox.y2 = b.y2;
          });
        }
        var vGap = Math.max(16, Math.min(34, Math.round(gyT * 0.62)));
        var hGap = Math.max(14, Math.round(gx / 2));
        /* ---- 2) 上下方向：子树水平排列，居中；与左右组重叠时沿纵向向外让开，避免大量节点重叠 ---- */
        ['down', 'up'].forEach(function (side) {
          var list = groups[side];
          if (!list.length) return;
          var totalW = 0;
          list.forEach(function (g, i) { totalW += g.m.box.w + (i ? gxT : 0); });
          var cursorX = (sz.w - totalW) / 2;
          var baseEdge = side === 'down' ? (sz.h + gyT) : (-gyT);
          var shift = 0;
          if (sideBox) {
            var ext = { x1: Infinity, x2: -Infinity };
            var tmp = cursorX;
            list.forEach(function (g) {
              if (tmp < ext.x1) ext.x1 = tmp;
              if (tmp + g.m.box.w > ext.x2) ext.x2 = tmp + g.m.box.w;
              tmp += g.m.box.w + gxT;
            });
            var xOverlap = !(ext.x2 + hGap <= sideBox.x1 || ext.x1 - hGap >= sideBox.x2);
            if (xOverlap) {
              if (side === 'down') {
                var minTop = sideBox.y2 + vGap;
                if (baseEdge < minTop) shift = minTop - baseEdge;
              } else {
                var maxBottom = sideBox.y1 - vGap;
                if (baseEdge > maxBottom) shift = maxBottom - baseEdge;
              }
            }
          }
          list.forEach(function (g) {
            var boxLeft = cursorX;
            var boxTop = side === 'down' ? (baseEdge + shift) : (baseEdge + shift - g.m.box.h);
            var cx = boxLeft - g.m.box.x;
            var cy = boxTop - g.m.box.y;
            g.cx = cx; g.cy = cy;
            placeChild(g);
            g.bbox = { x1: cx + g.m.box.x, x2: cx + g.m.box.x + g.m.box.w, y1: cy + g.m.box.y, y2: cy + g.m.box.y + g.m.box.h };
            cursorX += g.m.box.w + gxT;
          });
        });
        return res;
      }
      var rootRes = sub(rootId, 'right', 0, -1);
      rootRes.rel[rootId].dir = 'none';
      Object.keys(rootRes.rel).forEach(function (id) { positions[id] = rootRes.rel[id]; });
      /* 概要（自定义布局下的近似括号）：按被覆盖子节点范围画在远离父节点的一侧 */
      Object.keys(sumsByParent).forEach(function (pid) {
        var p = positions[pid];
        if (!p) return;
        var ks = kidsOf(pid);
        (sumsByParent[pid] || []).forEach(function (sm) {
          var x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity, sumX = 0, cnt = 0;
          for (var i = sm.a; i <= sm.b; i++) {
            var q = positions[ks[i]];
            if (!q) continue;
            if (q.x < x1) x1 = q.x;
            if (q.y < y1) y1 = q.y;
            if (q.x + q.w > x2) x2 = q.x + q.w;
            if (q.y + q.h > y2) y2 = q.y + q.h;
            sumX += q.x + q.w / 2; cnt++;
          }
          if (!cnt) return;
          var rightSide = (sumX / cnt) >= (p.x + p.w / 2);
          var lbl = sumSize(sm), gTop = y1 + 2, gBot = y2 - 2;
          if (gBot - gTop < 16) { var mid0 = (gTop + gBot) / 2; gTop = mid0 - 8; gBot = mid0 + 8; }
          var rr = Math.min(12, Math.max(1, (gBot - gTop) / 2));
          var bx, lx, bracket;
          if (rightSide) {
            bx = x2 + G.sumOff;
            bracket = 'M ' + f(bx - 9) + ' ' + f(gTop) + ' C ' + f(bx - 3) + ' ' + f(gTop) + ' ' + f(bx) + ' ' + f(gTop + 3) + ' ' + f(bx) + ' ' + f(gTop + rr) +
              ' L ' + f(bx) + ' ' + f(gBot - rr) + ' C ' + f(bx) + ' ' + f(gBot - 3) + ' ' + f(bx - 3) + ' ' + f(gBot) + ' ' + f(bx - 9) + ' ' + f(gBot);
            lx = bx + G.sumGap;
          } else {
            bx = x1 - G.sumOff;
            bracket = 'M ' + f(bx + 9) + ' ' + f(gTop) + ' C ' + f(bx + 3) + ' ' + f(gTop) + ' ' + f(bx) + ' ' + f(gTop + 3) + ' ' + f(bx) + ' ' + f(gTop + rr) +
              ' L ' + f(bx) + ' ' + f(gBot - rr) + ' C ' + f(bx) + ' ' + f(gBot - 3) + ' ' + f(bx + 3) + ' ' + f(gBot) + ' ' + f(bx + 9) + ' ' + f(gBot);
            lx = bx - G.sumGap - lbl.w;
          }
          var midY = (gTop + gBot) / 2;
          var smBranch = p.branch < 0 ? sm.a : p.branch;
          summaryGeom[sm.id] = {
            id: sm.id, x: lx, y: midY - lbl.h / 2, w: lbl.w, h: lbl.h,
            side: rightSide ? 'right' : 'left', bracket: bracket,
            color: palette[colIdx(smBranch)], text: sm.text, parentId: pid, branch: smBranch
          };
        });
      });
    }

    /* ---------- 执行布局 ---------- */
    if (layout === 'mindmap') layoutMindmap();
    else if (layout === 'logic-right') layoutLogic(1);
    else if (layout === 'logic-left') layoutLogic(-1);
    else if (layout === 'custom') layoutCustom();
    else layoutTree();

    /* ---------- 连线 ---------- */
    function edgePath(type, x1, y1, x2, y2, kind, sgn) {
      if (type === 'straight') return 'M ' + f(x1) + ' ' + f(y1) + ' L ' + f(x2) + ' ' + f(y2);
      if (type === 'elbow') {
        if (kind === 'h') {
          var dx = x2 - x1, dy = y2 - y1;
          if (Math.abs(dy) < 1) return 'M ' + f(x1) + ' ' + f(y1) + ' L ' + f(x2) + ' ' + f(y2);
          var mx = x1 + dx * 0.5;
          var r = Math.min(10, Math.abs(dy) / 2, Math.abs(mx - x1), Math.abs(x2 - mx));
          var s = dy > 0 ? 1 : -1, sx = dx > 0 ? 1 : -1;
          if (r < 1) return 'M ' + f(x1) + ' ' + f(y1) + ' L ' + f(mx) + ' ' + f(y1) + ' L ' + f(mx) + ' ' + f(y2) + ' L ' + f(x2) + ' ' + f(y2);
          return 'M ' + f(x1) + ' ' + f(y1) + ' L ' + f(mx - r * sx) + ' ' + f(y1) + ' Q ' + f(mx) + ' ' + f(y1) + ' ' + f(mx) + ' ' + f(y1 + s * r) +
            ' L ' + f(mx) + ' ' + f(y2 - s * r) + ' Q ' + f(mx) + ' ' + f(y2) + ' ' + f(mx + r * sx) + ' ' + f(y2) + ' L ' + f(x2) + ' ' + f(y2);
        } else {
          var ddx = x2 - x1, ddy = y2 - y1;
          if (Math.abs(ddx) < 1) return 'M ' + f(x1) + ' ' + f(y1) + ' L ' + f(x2) + ' ' + f(y2);
          var my = y1 + ddy * 0.5;
          var rr = Math.min(10, Math.abs(ddx) / 2, Math.abs(my - y1), Math.abs(y2 - my));
          var s2 = ddx > 0 ? 1 : -1, sy = ddy > 0 ? 1 : -1;
          if (rr < 1) return 'M ' + f(x1) + ' ' + f(y1) + ' L ' + f(x1) + ' ' + f(my) + ' L ' + f(x2) + ' ' + f(my) + ' L ' + f(x2) + ' ' + f(y2);
          return 'M ' + f(x1) + ' ' + f(y1) + ' L ' + f(x1) + ' ' + f(my - rr * sy) + ' Q ' + f(x1) + ' ' + f(my) + ' ' + f(x1 + s2 * rr) + ' ' + f(my) +
            ' L ' + f(x2 - s2 * rr) + ' ' + f(my) + ' Q ' + f(x2) + ' ' + f(my) + ' ' + f(x2) + ' ' + f(my + rr * sy) + ' L ' + f(x2) + ' ' + f(y2);
        }
      }
      if (kind === 'h') {
        var c = Math.max(26, Math.abs(x2 - x1) * 0.5);
        return 'M ' + f(x1) + ' ' + f(y1) + ' C ' + f(x1 + sgn * c) + ' ' + f(y1) + ' ' + f(x2 - sgn * c) + ' ' + f(y2) + ' ' + f(x2) + ' ' + f(y2);
      }
      var cv = Math.max(22, Math.abs(y2 - y1) * 0.5);
      return 'M ' + f(x1) + ' ' + f(y1) + ' C ' + f(x1) + ' ' + f(y1 + cv) + ' ' + f(x2) + ' ' + f(y2 - cv) + ' ' + f(x2) + ' ' + f(y2);
    }

    var edges = [];
    Object.keys(positions).forEach(function (id) {
      var p = positions[id];
      if (!p.parentId) return;
      var par = positions[p.parentId];
      if (!par) return;
      var node = nodes[id];
      var color = node.lineColor || (rainbow ? palette[colIdx(p.branch)] : (theme.lineColor || '#94A3B8'));
      var x1, y1, x2, y2, kind, sgn;
      if (layout === 'tree-down') {
        x1 = par.x + par.w / 2; y1 = par.y + par.h; x2 = p.x + p.w / 2; y2 = p.y; kind = 'v'; sgn = 1;
      } else if (layout === 'custom' && p.dir === 'down') {
        x1 = par.x + par.w / 2; y1 = par.y + par.h; x2 = p.x + p.w / 2; y2 = p.y; kind = 'v'; sgn = 1;
      } else if (layout === 'custom' && p.dir === 'up') {
        x1 = par.x + par.w / 2; y1 = par.y; x2 = p.x + p.w / 2; y2 = p.y + p.h; kind = 'v'; sgn = -1;
      } else if (p.dir === 'left') {
        x1 = par.x; y1 = par.y + par.h / 2; x2 = p.x + p.w; y2 = p.y + p.h / 2; kind = 'h'; sgn = -1;
      } else {
        x1 = par.x + par.w; y1 = par.y + par.h / 2; x2 = p.x; y2 = p.y + p.h / 2; kind = 'h'; sgn = 1;
      }
      edges.push({
        id: p.parentId + '>' + id, from: p.parentId, to: id, x1: x1, y1: y1, x2: x2, y2: y2,
        d: edgePath(edgeType, x1, y1, x2, y2, kind, sgn), color: color, width: edgeWidth, branch: p.branch
      });
    });
    result.edges = edges;

    /* ---------- 概要 ---------- */
    result.summaries = (map.summaries || []).map(function (s) { return summaryGeom[s.id]; }).filter(Boolean);

    /* ---------- 边界 ---------- */
    result.boundaries = (map.boundaries || []).map(function (b) {
      if (!positions[b.nodeId]) return null;
      var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      (function walk(id) {
        var p = positions[id];
        if (!p) return;
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x + p.w > maxX) maxX = p.x + p.w;
        if (p.y + p.h > maxY) maxY = p.y + p.h;
        if (nodes[id].collapsed) return;
        kidsOf(id).forEach(walk);
      })(b.nodeId);
      var pad = G.bound;
      var extraTop = b.text ? 24 : 0;
      var node = nodes[b.nodeId];
      var color = b.color || node.lineColor || palette[colIdx(positions[b.nodeId].branch)];
      return {
        id: b.id, nodeId: b.nodeId,
        x: minX - pad, y: minY - pad - extraTop, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 + extraTop,
        color: color, text: b.text || ''
      };
    }).filter(Boolean);

    /* ---------- 联系线 ---------- */
    function borderPoint(rect, tx, ty) {
      var cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
      var dx = tx - cx, dy = ty - cy;
      if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return { x: cx, y: cy };
      var sx = dx === 0 ? Infinity : (rect.w / 2) / Math.abs(dx);
      var sy = dy === 0 ? Infinity : (rect.h / 2) / Math.abs(dy);
      var sc = Math.min(sx, sy);
      return { x: cx + dx * sc, y: cy + dy * sc };
    }
    result.relationships = (map.relationships || []).map(function (r) {
      var a = positions[r.from], b = positions[r.to];
      if (!a || !b) return null;
      var c1x = a.x + a.w / 2, c1y = a.y + a.h / 2, c2x = b.x + b.w / 2, c2y = b.y + b.h / 2;
      var p1 = borderPoint(a, c2x, c2y), p2 = borderPoint(b, c1x, c1y);
      var mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
      var dx = p2.x - p1.x, dy = p2.y - p1.y;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      var off = Math.min(70, len * 0.2) * (r.bend === -1 ? -1 : 1);
      var cx = mx + (-dy / len) * off, cy = my + (dx / len) * off;
      var lx = (p1.x + 2 * cx + p2.x) / 4, ly = (p1.y + 2 * cy + p2.y) / 4;
      var ux = p2.x - cx, uy = p2.y - cy;
      var ul = Math.sqrt(ux * ux + uy * uy) || 1;
      ux /= ul; uy /= ul;
      var ah = 9, aw = 4.5;
      var ax1 = p2.x - ux * ah - uy * aw, ay1 = p2.y - uy * ah + ux * aw;
      var ax2 = p2.x - ux * ah + uy * aw, ay2 = p2.y - uy * ah - ux * aw;
      var bIdx = positions[r.from].branch >= 0 ? positions[r.from].branch : (positions[r.to].branch >= 0 ? positions[r.to].branch : 0);
      var color = r.color || (rainbow ? palette[colIdx(bIdx)] : (theme.lineColor || '#64748B'));
      return {
        id: r.id, from: r.from, to: r.to,
        d: 'M ' + f(p1.x) + ' ' + f(p1.y) + ' Q ' + f(cx) + ' ' + f(cy) + ' ' + f(p2.x) + ' ' + f(p2.y),
        arrow: f(p2.x) + ',' + f(p2.y) + ' ' + f(ax1) + ',' + f(ay1) + ' ' + f(ax2) + ',' + f(ay2),
        lx: lx, ly: ly, color: color, dashed: r.dashed !== false, text: r.text || '', width: 1.8
      };
    }).filter(Boolean);

    /* ---------- 可见顺序 & 统计 ---------- */
    var order = [];
    (function walkOrder(id) {
      if (!positions[id]) return;
      order.push(id);
      if (nodes[id].collapsed) return;
      kidsOf(id).forEach(walkOrder);
    })(rootId);
    result.order = order;
    result.visibleCount = order.length;

    /* ---------- 包围盒 ---------- */
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    function acc(x1, y1, x2, y2) {
      if (x1 < minX) minX = x1; if (y1 < minY) minY = y1;
      if (x2 > maxX) maxX = x2; if (y2 > maxY) maxY = y2;
    }
    order.forEach(function (id) { var p = positions[id]; acc(p.x, p.y, p.x + p.w, p.y + p.h); });
    result.summaries.forEach(function (s) { acc(s.x, s.y, s.x + s.w, s.y + s.h); });
    result.boundaries.forEach(function (b) { acc(b.x, b.y, b.x + b.w, b.y + b.h); });
    result.relationships.forEach(function (r) {
      var hw = Math.max(30, (r.text || '').length * 7 + 18);
      acc(r.lx - hw, r.ly - 14, r.lx + hw, r.ly + 14);
    });
    if (!isFinite(minX)) { minX = 0; minY = 0; maxX = 0; maxY = 0; }
    var PAD = 24;
    result.bounds = { x: minX - PAD, y: minY - PAD, w: (maxX - minX) + PAD * 2, h: (maxY - minY) + PAD * 2 };
    return result;
  }

  /* ============================== 节点树索引 ============================== */
  /* 返回 { byId, parentOf, depthOf, branchOf, order, flat } */
  function nodeIndex(map) {
    var nodes = map.nodes || {};
    var byId = {}, parentOf = {}, depthOf = {}, branchOf = {}, order = [], flat = [];
    var rootId = map.rootId;
    if (!nodes[rootId]) return { byId: byId, parentOf: parentOf, depthOf: depthOf, branchOf: branchOf, order: order, flat: flat };
    (function walk(id, parent, depth, branch) {
      if (!nodes[id]) return;
      byId[id] = nodes[id]; parentOf[id] = parent; depthOf[id] = depth; branchOf[id] = branch;
      order.push(id); flat.push({ id: id, depth: depth });
      var ks = nodes[id].children || [];
      for (var i = 0; i < ks.length; i++) walk(ks[i], id, depth + 1, depth === 0 ? i : branch);
    })(rootId, null, 0, -1);
    return { byId: byId, parentOf: parentOf, depthOf: depthOf, branchOf: branchOf, order: order, flat: flat };
  }
  function isDescendant(map, ancestorId, id) {
    if (ancestorId === id) return true;
    var nodes = map.nodes || {}, parent = {}, k;
    for (k in nodes) {
      var ch = nodes[k].children || [];
      for (var i = 0; i < ch.length; i++) parent[ch[i]] = k;
    }
    var cur = parent[id], guard = 0;
    while (cur && guard++ < 10000) { if (cur === ancestorId) return true; cur = parent[cur]; }
    return false;
  }
  function subtreeIds(map, id) {
    var out = [], nodes = map.nodes || {};
    (function walk(x) {
      if (!nodes[x]) return;
      out.push(x);
      (nodes[x].children || []).forEach(walk);
    })(id);
    return out;
  }
  function mapTextStats(map) {
    var chars = 0, nodes = map.nodes || {};
    Object.keys(nodes).forEach(function (id) { chars += (nodes[id].text || '').length; });
    return { nodes: Object.keys(nodes).length, chars: chars };
  }

  /* ============================== 富文本清洗（节点/单元格片段样式） ============================== */
  var RICH_TAGS = { SPAN: 1, B: 1, STRONG: 1, I: 1, EM: 1, U: 1, BR: 1 };
  var RICH_PROPS = ['color', 'background-color', 'font-size', 'font-weight', 'font-style', 'text-decoration', 'text-decoration-line', 'font-family'];
  function richPropValid(prop, val) {
    val = String(val || '').trim();
    if (!val || val.length > 160) return false;
    if (/url\s*\(|expression|javascript:|[;{}<>]/i.test(val)) return false;
    if (prop === 'color' || prop === 'background-color') return /^(#[0-9a-fA-F]{3,8}|rgba?\([\d.,\s%]+\)|[a-zA-Z]{3,20})$/.test(val);
    if (prop === 'font-size') return /^\d+(\.\d+)?(px|em|rem|%)$/.test(val);
    if (prop === 'font-weight') return /^(normal|bold|bolder|lighter|[1-9]00)$/.test(val);
    if (prop === 'font-style') return /^(normal|italic|oblique)$/.test(val);
    if (prop === 'text-decoration' || prop === 'text-decoration-line') return /^(none|underline|line-through|overline|\s)+$/.test(val);
    if (prop === 'font-family') return /^[#\w\s,'"\-\.\u4e00-\u9fa5]{1,120}$/.test(val);
    return false;
  }
  /* 只保留 span/b/strong/i/em/u/br 与白名单内联样式，其余标签展开为纯文字 */
  function sanitizeRich(html) {
    var input = String(html == null ? '' : html);
    if (!input) return '';
    if (typeof document === 'undefined') return input.replace(/<[^>]*>/g, '');
    var host = document.createElement('div');
    host.innerHTML = input;
    function styleStr(el) {
      if (!el.style || typeof el.style.getPropertyValue !== 'function') return '';
      var out = '';
      for (var i = 0; i < RICH_PROPS.length; i++) {
        var p = RICH_PROPS[i];
        var v = el.style.getPropertyValue(p);
        if (v && richPropValid(p, v)) out += p + ':' + v.trim() + ';';
      }
      return out;
    }
    function walk(node) {
      var out = '';
      for (var n = node.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3) { out += esc(n.nodeValue); }
        else if (n.nodeType === 1) {
          var tag = n.tagName.toUpperCase();
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'IMG' || tag === 'SVG' || tag === 'TEMPLATE') continue;
          var inner = walk(n);
          if (tag === 'BR') out += '<br>';
          else if (tag === 'B' || tag === 'STRONG' || tag === 'I' || tag === 'EM' || tag === 'U') out += '<' + tag.toLowerCase() + '>' + inner + '</' + tag.toLowerCase() + '>';
          else if (tag === 'UL' || tag === 'OL') out += '<' + tag.toLowerCase() + '>' + inner + '</' + tag.toLowerCase() + '>';
          else if (tag === 'LI') out += '<li>' + inner + '</li>';
          else if (tag === 'DIV' || tag === 'P') {
            var bst = styleStr(n);
            out += '<div' + (bst ? ' style="' + esc(bst) + '"' : '') + '>' + inner + '</div>';
          }
          else if (tag === 'SPAN') {
            var st = styleStr(n);
            out += st ? '<span style="' + esc(st) + '">' + inner + '</span>' : inner;
          } else out += inner;
        }
      }
      return out;
    }
    return walk(host);
  }

  /* ============================== Markdown 渲染（批注预览） ============================== */
  /* ============================== 轻量公式（TeX 子集）渲染 ==============================
     离线零依赖：支持 \frac \sqrt ^ _ \sum \int、希腊字母、常用运算符、\text、\left/\right、\overline 等，
     足够财会/数学笔记使用；复杂公式可退回用 $...$ 或图片/代码。 */
  var GREEK = { alpha:'α', beta:'β', gamma:'γ', delta:'δ', epsilon:'ε', varepsilon:'ε', zeta:'ζ', eta:'η', theta:'θ', vartheta:'ϑ', iota:'ι', kappa:'κ', lambda:'λ', mu:'μ', nu:'ν', xi:'ξ', omicron:'ο', pi:'π', rho:'ρ', sigma:'σ', tau:'τ', upsilon:'υ', phi:'φ', varphi:'φ', chi:'χ', psi:'ψ', omega:'ω', Gamma:'Γ', Delta:'Δ', Theta:'Θ', Lambda:'Λ', Xi:'Ξ', Pi:'Π', Sigma:'Σ', Phi:'Φ', Psi:'Ψ', Omega:'Ω' };
  var TEX_SYMS = { times:'×', div:'÷', cdot:'·', pm:'±', mp:'∓', le:'≤', leq:'≤', ge:'≥', geq:'≥', ne:'≠', neq:'≠', approx:'≈', equiv:'≡', sim:'∼', propto:'∝', infty:'∞', partial:'∂', nabla:'∇', sum:'∑', prod:'∏', int:'∫', oint:'∮', cdots:'⋯', ldots:'…', dots:'…', to:'→', rightarrow:'→', leftarrow:'←', Rightarrow:'⇒', Leftarrow:'⇐', leftrightarrow:'↔', Leftrightarrow:'⇔', in:'∈', notin:'∉', subset:'⊂', subseteq:'⊆', supset:'⊃', cup:'∪', cap:'∩', forall:'∀', exists:'∃', emptyset:'∅', angle:'∠', perp:'⊥', parallel:'∥', degree:'°', prime:'′', therefore:'∴', because:'∵', quad:' ', qquad:'  ', comma:'，', '%':'%', '&':'&', '_':'_', '#':'#', '$':'$', '{':'{', '}':'}' };
  function renderMathTex(tex) {
    var s = String(tex == null ? '' : tex);
    function groupAt(str, pos) {
      while (pos < str.length && /\s/.test(str.charAt(pos))) pos++;
      if (pos >= str.length) return { text: '', next: pos };
      if (str.charAt(pos) === '{') {
        var depth = 0, start = pos + 1;
        for (var i = pos; i < str.length; i++) {
          var ch = str.charAt(i);
          if (ch === '\\') { i++; continue; }
          if (ch === '{') depth++;
          else if (ch === '}') { depth--; if (depth === 0) return { text: str.slice(start, i), next: i + 1 }; }
        }
        return { text: str.slice(start), next: str.length };
      }
      if (str.charAt(pos) === '\\') {
        var m = /^\\([a-zA-Z]+)/.exec(str.slice(pos));
        return m ? { text: m[0], next: pos + m[0].length } : { text: str.charAt(pos), next: pos + 1 };
      }
      return { text: str.charAt(pos), next: pos + 1 };
    }
    function parse(str) {
      var out = '', i = 0;
      while (i < str.length) {
        var ch = str.charAt(i);
        if (ch === '\\') {
          var cmdM = /^\\([a-zA-Z]+)/.exec(str.slice(i));
          if (cmdM) {
            var cmd = cmdM[1]; i += cmdM[0].length;
            if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
              var num = groupAt(str, i); i = num.next;
              var den = groupAt(str, i); i = den.next;
              out += '<span class="m-frac"><span class="m-num">' + parse(num.text) + '</span><span class="m-den">' + parse(den.text) + '</span></span>';
              continue;
            }
            if (cmd === 'sqrt') {
              var idx = null;
              if (str.charAt(i) === '[') {
                var close = str.indexOf(']', i);
                if (close > i) { idx = str.slice(i + 1, close); i = close + 1; }
              }
              var rad = groupAt(str, i); i = rad.next;
              out += '<span class="m-sqrt">' + (idx != null ? '<sup class="m-rootidx">' + parse(idx) + '</sup>' : '') + '<span class="m-rad">√</span><span class="m-radicand">' + parse(rad.text) + '</span></span>';
              continue;
            }
            if (cmd === 'text' || cmd === 'mathrm' || cmd === 'mathbf' || cmd === 'operatorname' || cmd === 'mbox') {
              var tx = groupAt(str, i); i = tx.next;
              out += cmd === 'mathbf' ? '<b class="m-upright">' + esc(tx.text) + '</b>' : '<span class="m-upright">' + esc(tx.text) + '</span>';
              continue;
            }
            if (cmd === 'overline' || cmd === 'bar' || cmd === 'hat' || cmd === 'vec' || cmd === 'tilde' || cmd === 'underline') {
              var arg = groupAt(str, i); i = arg.next;
              out += '<span class="m-' + cmd + '">' + parse(arg.text) + '</span>';
              continue;
            }
            if (cmd === 'left' || cmd === 'right') {
              var nx = str.charAt(i);
              if (nx === '\\') { var nm = /^\\([a-zA-Z]+)/.exec(str.slice(i)); if (nm) { i += nm[0].length; out += '<span class="m-delim">' + esc(TEX_SYMS[nm[1]] || '') + '</span>'; continue; } }
              else if (nx) { i++; out += '<span class="m-delim">' + esc(nx === '.' ? '' : nx) + '</span>'; continue; }
              continue;
            }
            if (cmd === 'begin' || cmd === 'end') {
              var env = groupAt(str, i); i = env.next;
              if (cmd === 'begin' && env.text === 'cases') {
                var endToken = '\\end{cases}', ePos = str.indexOf(endToken, i);
                if (ePos >= 0) {
                  var body = str.slice(i, ePos); i = ePos + endToken.length;
                  var rows = body.split(/\\\\/).map(function (r) {
                    var cols = r.split('&');
                    return '<span class="m-case-row">' + cols.map(function (c) { return '<span class="m-case-col">' + parse(c) + '</span>'; }).join('') + '</span>';
                  }).join('');
                  out += '<span class="m-cases">' + rows + '</span>';
                  continue;
                }
              }
              continue;
            }
            if (cmd === 'limits' || cmd === 'displaystyle' || cmd === 'textstyle') continue;
            if (GREEK[cmd]) { out += '<span class="m-greek">' + GREEK[cmd] + '</span>'; continue; }
            if (TEX_SYMS[cmd] != null) { out += '<span class="m-op">' + esc(TEX_SYMS[cmd]) + '</span>'; continue; }
            if (/^(sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|log|ln|lg|lim|max|min|exp|det|gcd)$/.test(cmd)) { out += '<span class="m-fn">' + esc(cmd) + '</span>'; continue; }
            out += '<span class="m-op">' + esc(cmd) + '</span>';
            continue;
          }
          var escCh = str.charAt(i + 1);
          i += 2;
          if (escCh === '\\') { out += '<br>'; continue; }
          if (escCh === ',' || escCh === ';' || escCh === ':' || escCh === '!' || escCh === ' ') { out += '<span class="m-sp"> </span>'; continue; }
          if (escCh === '|') { out += '<span class="m-delim">‖</span>'; continue; }
          out += '<span class="m-op">' + esc(TEX_SYMS[escCh] != null ? TEX_SYMS[escCh] : escCh) + '</span>';
          continue;
        }
        if (ch === '^' || ch === '_') {
          var g = groupAt(str, i + 1); i = g.next;
          out += (ch === '^' ? '<sup>' : '<sub>') + parse(g.text) + (ch === '^' ? '</sup>' : '</sub>');
          continue;
        }
        if (ch === '{' || ch === '}') { i++; continue; }
        if (ch === '&') { out += '<span class="m-sp"> </span>'; i++; continue; }
        if (ch === ' ') { out += ' '; i++; continue; }
        if (/[a-zA-Z]/.test(ch)) {
          var run = /^[a-zA-Z]+/.exec(str.slice(i))[0];
          out += '<span class="m-var">' + esc(run) + '</span>';
          i += run.length;
          continue;
        }
        if (/[0-9.]/.test(ch)) {
          var numRun = /^[0-9.]+/.exec(str.slice(i))[0];
          out += esc(numRun);
          i += numRun.length;
          continue;
        }
        var sym = { '-': '−', '*': '∗' }[ch] || ch;
        out += '<span class="m-op">' + esc(sym) + '</span>';
        i++;
      }
      return out;
    }
    return parse(s);
  }
  function renderMathHtml(tex, display) {
    return '<span class="md-math' + (display ? ' md-math-display' : '') + '" title="' + esc(String(tex || '')) + '">' + renderMathTex(tex) + '</span>';
  }

  function renderMarkdown(md) {
    var src = String(md == null ? '' : md).replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
    function inline(s) {
      var stash = [];
      function keep(html) { stash.push(html); return '\u0001' + (stash.length - 1) + '\u0001'; }
      s = String(s == null ? '' : s);
      s = s.replace(/`([^`\n]+)`/g, function (m, c) { return keep('<code>' + esc(c) + '</code>'); });
      s = s.replace(/\$\$([^$\n]+?)\$\$/g, function (m, c) { return keep(renderMathHtml(c, false)); });
      s = s.replace(/\\\((.+?)\\\)/g, function (m, c) { return keep(renderMathHtml(c, false)); });
      s = s.replace(/\$([^$\n]+?)\$/g, function (m, c) { return keep(renderMathHtml(c, false)); });
      s = esc(s);
      s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
      s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
      s = s.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
      s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
      s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
      s = s.replace(/(^|[^\w_])_([^_\n]+)_(?=$|[^\w_])/g, '$1<em>$2</em>');
      s = s.replace(/\u0001(\d+)\u0001/g, function (m, i) { return stash[+i] != null ? stash[+i] : ''; });
      return s;
    }
    var lines = src.split('\n'), html = '', i = 0, listType = null;
    function closeList() { if (listType) { html += '</' + listType + '>'; listType = null; } }
    function splitMdRow(line) {
      var s = String(line == null ? '' : line).trim();
      s = s.replace(/\\\|/g, '\u0002');
      if (s.charAt(0) === '|') s = s.slice(1);
      if (s.length && s.charAt(s.length - 1) === '|') s = s.slice(0, -1);
      return s.split('|').map(function (x) { return x.replace(/\u0002/g, '|').trim(); });
    }
    function isMdTableSep(line) {
      if (String(line || '').indexOf('|') < 0) return false;
      var cells = splitMdRow(line);
      if (!cells.length) return false;
      return cells.every(function (x) { return /^:?-{2,}:?$/.test(x.trim()); });
    }
    function renderMdTable(start) {
      var head = splitMdRow(lines[start]);
      var sep = splitMdRow(lines[start + 1]);
      var aligns = sep.map(function (x) {
        x = x.trim();
        if (/^:-+:$/.test(x)) return 'center';
        if (/^-+:$/.test(x)) return 'right';
        if (/^:-+$/.test(x)) return 'left';
        return '';
      });
      var colN = head.length;
      if (!colN) return { html: '', next: start + 2 };
      var rows = [];
      var j = start + 2;
      while (j < lines.length) {
        var ln = lines[j];
        if (ln.trim() === '' || ln.indexOf('|') < 0) break;
        if (isMdTableSep(ln)) { j++; continue; }
        rows.push(splitMdRow(ln)); j++;
      }
      var out = '<div class="md-table-wrap"><table class="md-table"><thead><tr>';
      for (var c = 0; c < colN; c++) {
        var at = aligns[c] ? ' style="text-align:' + aligns[c] + '"' : '';
        out += '<th' + at + '>' + inline(head[c] == null ? '' : head[c]) + '</th>';
      }
      out += '</tr></thead><tbody>';
      rows.forEach(function (rw) {
        out += '<tr>';
        for (var k = 0; k < colN; k++) {
          var al = aligns[k] ? ' style="text-align:' + aligns[k] + '"' : '';
          out += '<td' + al + '>' + inline(rw[k] == null ? '' : rw[k]) + '</td>';
        }
        out += '</tr>';
      });
      out += '</tbody></table></div>';
      return { html: out, next: j };
    }
    while (i < lines.length) {
      var line = lines[i], m;
      /* GFM 表格：表头行 + 分隔行 */
      if (line.indexOf('|') >= 0 && i + 1 < lines.length && isMdTableSep(lines[i + 1])) {
        closeList();
        var mdT = renderMdTable(i);
        html += mdT.html; i = mdT.next; continue;
      }
      if (/^\s*\$\$/.test(line)) {
        closeList();
        var texLines = [], firstT = line.replace(/^\s*\$\$/, '');
        if (/\$\$\s*$/.test(firstT)) { texLines.push(firstT.replace(/\$\$\s*$/, '')); i++; }
        else {
          if (firstT.trim()) texLines.push(firstT);
          i++;
          while (i < lines.length) {
            var tl = lines[i];
            if (/\$\$\s*$/.test(tl)) { texLines.push(tl.replace(/\$\$\s*$/, '')); i++; break; }
            texLines.push(tl); i++;
          }
        }
        html += '<div class="md-math-block">' + renderMathHtml(texLines.join('\n'), true) + '</div>';
        continue;
      }
      if (/^\s*```/.test(line)) {
        closeList();
        var lang = (line.replace(/^\s*```/, '').trim().split(/\s+/)[0] || '').replace(/[^\w+#.-]/g, '');
        var code = []; i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) { code.push(lines[i]); i++; }
        i++;
        html += '<pre class="md-code" data-lang="' + esc(lang) + '"><code>' + esc(code.join('\n')) + '</code></pre>';
        continue;
      }
      if ((m = /^(#{1,6})\s+(.*)$/.exec(line))) {
        closeList(); html += '<h' + m[1].length + '>' + inline(m[2].trim()) + '</h' + m[1].length + '>'; i++; continue;
      }
      if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line) && line.trim().length >= 3) { closeList(); html += '<hr>'; i++; continue; }
      if (/^\s*>\s?/.test(line)) {
        closeList();
        var q = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) { q.push(lines[i].replace(/^\s*>\s?/, '')); i++; }
        html += '<blockquote>' + q.map(function (l) { return inline(l); }).join('<br>') + '</blockquote>';
        continue;
      }
      if (/^\s*[-*+]\s+/.test(line)) {
        if (listType !== 'ul') { closeList(); html += '<ul>'; listType = 'ul'; }
        html += '<li>' + inline(line.replace(/^\s*[-*+]\s+/, '')) + '</li>'; i++; continue;
      }
      if (/^\s*\d+[.)]\s+/.test(line)) {
        if (listType !== 'ol') { closeList(); html += '<ol>'; listType = 'ol'; }
        html += '<li>' + inline(line.replace(/^\s*\d+[.)]\s+/, '')) + '</li>'; i++; continue;
      }
      if (line.trim() === '') { closeList(); i++; continue; }
      closeList();
      var para = [line]; i++;
      while (i < lines.length && lines[i].trim() !== '' && !/^(\s*```|#{1,6}\s|\s*>|\s*[-*+]\s+|\s*\d+[.)]\s+)/.test(lines[i])) { para.push(lines[i]); i++; }
      html += '<p>' + para.map(inline).join('<br>') + '</p>';
    }
    closeList();
    return html;
  }

  /* ============================== 共享样式 ============================== */
  var CSS = [
    '.mm-world{font-family:var(--mm-font,"Microsoft YaHei","PingFang SC","Segoe UI",system-ui,sans-serif);-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;}',
    '.mm-node{position:absolute;left:0;top:0;width:max-content;max-width:330px;box-sizing:border-box;line-height:1.45;cursor:default;user-select:none;-webkit-user-select:none;}',
    '.mm-node.mm-table-node{max-width:none;}',
    '.mm-node-text{white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;line-height:1.5;min-height:1.5em;min-width:6px;outline:none;}',
    '.mm-node-caption{font-weight:700;font-size:14px;padding:8px 12px 4px 12px;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.4;outline:none;}',
    '.mm-img{display:block;max-width:240px;max-height:200px;border-radius:6px;margin-bottom:6px;object-fit:contain;pointer-events:none;}',
    '.mm-markers{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;line-height:1;}',
    '.mm-marker{font-size:14px;line-height:1;display:inline-block;}',
    '.mm-badges{display:flex;flex-wrap:wrap;gap:5px;margin-top:5px;align-items:center;}',
    '.mm-badge{display:inline-flex;align-items:center;gap:2px;font-size:11px;line-height:1;padding:3px 7px;border-radius:999px;background:rgba(100,116,139,.15);color:inherit;cursor:pointer;white-space:nowrap;border:none;opacity:.92;font-family:inherit;}',
    '.mm-badge:hover{background:rgba(100,116,139,.28);}',
    '.mm-drill-chip{display:inline-flex;align-items:center;gap:4px;margin-top:6px;max-width:100%;background:var(--mm-accent,#4F6BF6);border:none;color:var(--mm-accent-text,#fff);font-family:inherit;font-size:11.5px;font-weight:600;line-height:1.2;padding:3px 10px;border-radius:999px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-sizing:border-box;}',
    '.mm-drill-chip:hover{filter:brightness(1.08);}',
    '.mm-badges .mm-drill-chip{margin-top:0;}',
    '.mm-toggle{position:absolute;min-width:19px;height:19px;box-sizing:border-box;padding:0 4px;border-radius:10px;background:var(--mm-bg,#fff);border:1.5px solid var(--mm-branch,#888);color:var(--mm-branch,#888);font:700 11px/1 "Segoe UI",Arial,sans-serif;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:5;box-shadow:0 1px 3px rgba(15,23,42,.18);outline:none;}',
    '.mm-toggle:hover{background:var(--mm-branch,#888);color:#fff;}',
    '.mm-toggle[data-pos="right"]{left:100%;top:50%;margin-left:-10px;transform:translateY(-50%);}',
    '.mm-toggle[data-pos="left"]{right:100%;top:50%;margin-right:-10px;transform:translateY(-50%);}',
    '.mm-toggle[data-pos="down"]{top:100%;left:50%;margin-top:-10px;transform:translateX(-50%);}',
    '.mm-toggle[data-pos="up"]{bottom:100%;left:50%;margin-bottom:-10px;transform:translateX(-50%);}',
    /* 表格 */
    '.mm-table-wrap{overflow:hidden;border-radius:inherit;padding:0;}',
    '.mm-table{border-collapse:collapse;table-layout:auto;width:100%;font-size:13px;line-height:1.45;color:var(--mm-text,#1F2937);background:transparent;margin:0;}',
    '.mm-td{border:1px solid var(--mm-table-border,#DDE3EE);padding:6px 10px;min-width:86px;max-width:240px;vertical-align:middle;text-align:left;position:relative;box-sizing:border-box;}',
    '.mm-table tr:first-child .mm-td{border-top:none;}',
    '.mm-table tr:last-child .mm-td{border-bottom:none;}',
    '.mm-table tr .mm-td:first-child{border-left:none;}',
    '.mm-table tr .mm-td:last-child{border-right:none;}',
    '.mm-cell-text{white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;min-width:8px;min-height:1.45em;line-height:1.45;outline:none;}',
    '.mm-cell-text ul,.mm-cell-text ol{margin:0;padding-left:1.35em;text-align:left;white-space:normal;}',
    '.mm-cell-text li{margin:0;line-height:1.45;}',
    '.mm-node-text ul,.mm-node-text ol{margin:0;padding-left:1.35em;text-align:left;}',
    '.md-table-wrap{overflow-x:auto;margin:.6em 0;}',
    '.md-table{border-collapse:collapse;width:100%;font-size:.96em;line-height:1.55;}',
    '.md-table th,.md-table td{border:1px solid #D5DDEA;padding:5px 8px;vertical-align:top;text-align:left;}',
    '.md-table th{background:#EEF2FF;font-weight:700;color:#1E3A8A;}',
    '.md-table tr:nth-child(even) td{background:#FAFBFE;}',
    '.mm-table.mm-table-sized{table-layout:fixed;max-width:none;}',
    '.mm-table.mm-table-sized .mm-td{max-width:none;}',
    '.mm-td.mm-th{background:var(--mm-table-head,#EEF2FF);}',
    '.mm-td.mm-th .mm-cell-text{font-weight:700;}',
    /* 概要 / 联系 / 边界 标签 */
    '.mm-summary-label{position:absolute;left:0;top:0;width:max-content;border-radius:8px;padding:4px 10px;font-size:13px;line-height:1.4;max-width:230px;white-space:pre-wrap;overflow-wrap:anywhere;border:1.5px solid var(--mm-branch,#888);background:var(--mm-label-bg,#fff);color:var(--mm-label-color,#333);box-sizing:border-box;cursor:text;outline:none;z-index:4;}',
    '.mm-rel-label{position:absolute;left:0;top:0;width:max-content;border-radius:999px;padding:2px 10px;font-size:12px;line-height:1.5;max-width:230px;white-space:pre-wrap;overflow-wrap:anywhere;border:1.5px dashed var(--mm-branch,#888);background:var(--mm-label-bg,#fff);color:var(--mm-label-color,#333);box-sizing:border-box;cursor:text;outline:none;z-index:4;transform:translate(-50%,-50%);}',
    '.mm-bound-label{position:absolute;left:0;top:0;width:max-content;border-radius:6px;padding:1px 8px;font-size:12px;line-height:1.6;white-space:nowrap;max-width:280px;overflow:hidden;text-overflow:ellipsis;background:var(--mm-branch,#888);color:#fff;box-sizing:border-box;z-index:4;outline:none;cursor:text;}',
    '.mm-empty-hint{color:var(--mm-muted,#888);opacity:.75;}',
    '.mm-node-text b,.mm-node-text strong,.mm-node-caption b,.mm-node-caption strong,.mm-cell-text b,.mm-cell-text strong{font-weight:700;}',
    '.mm-node-text i,.mm-node-text em,.mm-node-caption i,.mm-node-caption em,.mm-cell-text i,.mm-cell-text em{font-style:italic;}',
    '.mm-node-text u,.mm-node-caption u,.mm-cell-text u{text-decoration:underline;}',
    '.mm-node-text del,.mm-cell-text del{text-decoration:line-through;}',
    '.mm-cell-extras{position:absolute;top:3px;right:4px;display:flex;gap:2px;pointer-events:none;z-index:3;}',
    '.mm-cell-extra{pointer-events:auto;border:none;background:rgba(255,255,255,.93);cursor:pointer;border-radius:5px;min-width:18px;height:18px;padding:0 3px;display:inline-flex;align-items:center;justify-content:center;font-size:11px;line-height:1;box-shadow:0 0 0 1px rgba(100,116,139,.25);color:#374151;font-family:inherit;white-space:nowrap;}',
    '.mm-cell-extra:hover{background:#EEF2FF;box-shadow:0 0 0 1px #A5B4FC;}',
    /* Markdown / 公式 / 代码块（节点、单元格、批注预览共用） */
    '.mm-node-text.mm-md,.mm-cell-text.mm-md{white-space:normal;word-break:break-word;text-align:left;}',
    '.mm-node-text.mm-md > :first-child,.mm-cell-text.mm-md > :first-child{margin-top:0;}',
    '.mm-node-text.mm-md > :last-child,.mm-cell-text.mm-md > :last-child{margin-bottom:0;}',
    '.mm-node-text.mm-md p,.mm-cell-text.mm-md p{margin:0 0 .35em;line-height:inherit;}',
    '.mm-node-text.mm-md h1,.mm-node-text.mm-md h2,.mm-node-text.mm-md h3,.mm-node-text.mm-md h4,.mm-cell-text.mm-md h1,.mm-cell-text.mm-md h2,.mm-cell-text.mm-md h3,.mm-cell-text.mm-md h4{margin:.25em 0 .2em;line-height:1.3;font-size:1.08em;}',
    '.mm-node-text.mm-md ul,.mm-node-text.mm-md ol,.mm-cell-text.mm-md ul,.mm-cell-text.mm-md ol{margin:.15em 0 .35em;padding-left:1.35em;}',
    '.mm-node-text.mm-md li,.mm-cell-text.mm-md li{margin:0;line-height:inherit;}',
    '.mm-node-text.mm-md blockquote,.mm-cell-text.mm-md blockquote{margin:.25em 0;padding:1px 8px;border-left:3px solid #C7D2FE;color:#4B5563;background:rgba(99,102,241,.06);}',
    '.mm-node-text.mm-md code,.mm-cell-text.mm-md code{background:rgba(100,116,139,.16);border-radius:4px;padding:0 4px;font-family:Consolas,"Courier New",monospace;font-size:.92em;}',
    '.mm-node-text.mm-md pre.md-code,.mm-cell-text.mm-md pre.md-code,.md-view pre.md-code{margin:.35em 0;padding:7px 9px;border-radius:7px;background:#1E293B;color:#E2E8F0;overflow:auto;font-size:12px;line-height:1.55;text-align:left;white-space:pre;max-width:100%;}',
    '.mm-node-text.mm-md pre.md-code code,.mm-cell-text.mm-md pre.md-code code,.md-view pre.md-code code{background:none;padding:0;color:inherit;font-size:inherit;white-space:pre;}',
    '.md-math{font-family:"Cambria Math","Latin Modern Math","Times New Roman",serif;font-style:normal;display:inline-block;vertical-align:middle;line-height:1.4;padding:1px 2px;color:inherit;}',
    '.md-math-display{display:block;text-align:center;margin:2px auto;}',
    '.md-math .m-var{font-style:italic;} .md-math .m-op,.md-math .m-fn,.md-math .m-upright{font-style:normal;}',
    '.md-math sub,.md-math sup{font-size:.72em;line-height:1;}',
    '.md-math .m-frac{display:inline-flex;flex-direction:column;align-items:center;vertical-align:middle;margin:0 2px;font-size:.86em;line-height:1.12;}',
    '.md-math .m-frac .m-num{border-bottom:1.2px solid currentColor;padding:0 3px 1px;} .md-math .m-frac .m-den{padding:1px 3px 0;}',
    '.md-math .m-sqrt{display:inline-flex;align-items:flex-start;} .md-math .m-rad{font-size:1.15em;line-height:1;}',
    '.md-math .m-radicand{border-top:1.2px solid currentColor;padding:0 2px;margin-top:1px;}',
    '.md-math .m-overline,.md-math .m-bar{text-decoration:overline;} .md-math .m-underline{text-decoration:underline;}',
    '.md-math .m-vec{position:relative;display:inline-block;} .md-math .m-vec::before{content:"→";position:absolute;top:-.55em;left:50%;transform:translateX(-50%);font-size:.65em;}',
    '.md-math .m-hat{position:relative;display:inline-block;} .md-math .m-hat::before{content:"^";position:absolute;top:-.45em;left:50%;transform:translateX(-50%);font-size:.7em;}',
    '.md-math .m-cases{display:inline-flex;flex-direction:column;vertical-align:middle;text-align:left;border-left:1.5px solid currentColor;padding-left:6px;margin-left:2px;}',
    '.md-math .m-case-row{display:flex;gap:12px;} .md-math-block{text-align:center;margin:.4em 0;}',
    '.md-view .md-math-block{padding:4px 0;overflow-x:auto;} .md-view pre.md-code{background:#1E293B;color:#E2E8F0;border-radius:8px;padding:8px 10px;overflow:auto;font-size:12px;line-height:1.55;margin:5px 0;} .md-view pre.md-code code{background:none;color:inherit;padding:0;}'
  ].join('\n');

  return {
    VERSION: VERSION,
    THEMES: THEMES, THEME_ORDER: THEME_ORDER, MARKERS: MARKERS, MARKER_MAP: MARKER_MAP,
    LAYOUTS: LAYOUTS, LAYOUT_MAP: LAYOUT_MAP, SPACINGS: SPACINGS, FONTS: FONTS, FONT_SIZES: FONT_SIZES, CSS: CSS,
    clamp: clamp, uid: uid, deepClone: deepClone, esc: esc,
    hexToRgb: hexToRgb, mix: mix, lighten: lighten, darken: darken, alpha: alpha, luminance: luminance,
    fmtSize: fmtSize, fmtTime: fmtTime, fmtClock: fmtClock, truncate: truncate,
    resolveNodeStyle: resolveNodeStyle, nodeStyleCss: nodeStyleCss, themeVars: themeVars, canvasBgCss: canvasBgCss,
    sanitizeRich: sanitizeRich, renderMarkdown: renderMarkdown, renderMathTex: renderMathTex, renderMathHtml: renderMathHtml,
    headerTint: headerTint, defaultNewTable: defaultNewTable,
    computeLayout: computeLayout, buildLayoutOpts: buildLayoutOpts, gapsFor: gapsFor,
    nodeIndex: nodeIndex, isDescendant: isDescendant, subtreeIds: subtreeIds, mapTextStats: mapTextStats
  };
}
if (typeof window !== 'undefined') { window.createMMCore = createMMCore; }
if (typeof module !== 'undefined' && module.exports) { module.exports = { createMMCore: createMMCore }; }
