/*!
 * 思图 · 导出网页查看器运行时 viewer.js
 * createViewerRuntime() 返回一个自包含的初始化函数 (Core, data) => void：
 *   - 被导出 HTML 以 toString() 内嵌，脱离编辑器独立运行（仅依赖浏览器）
 *   - 功能：平移缩放、折叠/展开（单节点、全部）、点击节点查看备注/批注/附件/超链接、
 *           下钻/上钻（多导图互相跳转）、导图切换、面包屑、快捷键
 * 注意：本函数内部不要引用工厂外的任何变量。
 */
function createViewerRuntime() {
  'use strict';
  return function mmvInit(Core, data) {
    var ws = data.workspace;
    var options = data.options || {};
    var root = document.getElementById('mmv-root') || document.body;

    /* ---------------- 小图标 ---------------- */
    var IC = {
      up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
      down: '<path d="M7 7l10 10"/><path d="M17 9v8H9"/>',
      chevR: '<path d="M9 18l6-6-6-6"/>',
      x: '<path d="M18 6L6 18M6 6l12 12"/>',
      fit: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
      zoomIn: '<circle cx="11" cy="11" r="7.5"/><path d="M21 21l-4.35-4.35M11 8v6M8 11h6"/>',
      zoomOut: '<circle cx="11" cy="11" r="7.5"/><path d="M21 21l-4.35-4.35M8 11h6"/>',
      expand: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/><path d="M9 12h6M12 9v6"/>',
      collapse: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-2"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/><path d="M9 12h6"/>',
      clip: '<path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
      message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
      doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8M16 17H8M10 9H8"/>',
      link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
      download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
      map: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/>'
    };
    function icon(name, size) {
      size = size || 15;
      return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[name] || '') + '</svg>';
    }
    function esc(s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }
    function r2(n) { return Math.round(n * 100) / 100; }
    function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
    function safeColor(c, fb) {
      if (typeof c === 'string') {
        var v = c.trim();
        if (/^(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,\s%]+\)|[a-zA-Z]{3,20})$/.test(v)) return v;
      }
      return fb;
    }
    function safeFont(v) { return (typeof v === 'string' && /^[\w\s,"'\-\.\u4e00-\u9fa5]{1,140}$/.test(v)) ? v : ''; }

    /* ---------------- 查看器样式 ---------------- */
    var CSS = [
      'html,body{height:100%;margin:0;padding:0;overflow:hidden;background:#EEF1F6;}',
      '#mmv-root{height:100%;margin:0;padding:0;overflow:hidden;background:#EEF1F6;}',
      '@supports (height:100dvh){#mmv-root{height:100dvh;}}',
      '*{box-sizing:border-box;}',
      'body{font-family:"Microsoft YaHei","PingFang SC","Hiragino Sans GB","Segoe UI",system-ui,sans-serif;font-size:13px;color:#1F2937;-webkit-font-smoothing:antialiased;}',
      'button{font-family:inherit;font-size:inherit;color:inherit;}',
      '[hidden]{display:none !important;}',
      '#mmv-app{height:100%;display:flex;flex-direction:column;}',
      '#mmv-top{height:52px;flex-shrink:0;display:flex;align-items:center;gap:10px;padding:0 14px;background:#fff;border-bottom:1px solid #E3E7EF;position:relative;z-index:30;white-space:nowrap;}',
      '.mmv-brand{display:flex;align-items:center;gap:8px;flex-shrink:0;min-width:0;}',
      '.mmv-logo{width:28px;height:28px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#5B7CFA,#7C5CFC 55%,#B05CF6);color:#fff;font-weight:800;font-size:15px;box-shadow:0 4px 12px rgba(91,108,250,.35);flex-shrink:0;}',
      '.mmv-name{font-weight:800;font-size:14px;letter-spacing:1px;flex-shrink:0;}',
      '.mmv-title{font-size:12.5px;color:#6B7280;overflow:hidden;text-overflow:ellipsis;max-width:250px;border-left:1px solid #E3E7EF;padding-left:10px;margin-left:2px;}',
      '.mmv-crumb{display:flex;align-items:center;gap:2px;flex:1;min-width:0;overflow:hidden;margin-left:4px;}',
      '.mmv-up{display:inline-flex;align-items:center;gap:3px;height:28px;padding:0 9px;margin-right:5px;border-radius:8px;border:1px solid #C7D2FE;background:#EEF2FF;color:#4338CA;font-weight:700;font-size:12px;cursor:pointer;white-space:nowrap;flex-shrink:0;font-family:inherit;}',
      '.mmv-up:hover{background:#E0E7FF;}',
      '.mmv-bc{padding:4px 7px;border-radius:7px;font-size:13px;color:#4B5563;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:170px;}',
      '.mmv-bc:hover{background:#F1F3F9;}',
      '.mmv-bc.cur{color:#111827;font-weight:700;cursor:default;max-width:230px;}',
      '.mmv-bc.cur:hover{background:transparent;}',
      '.mmv-bcsep{color:#B0B8C7;display:inline-flex;align-items:center;flex-shrink:0;}',
      '.mmv-tools{display:flex;align-items:center;gap:5px;flex-shrink:0;}',
      '.mmv-select{height:30px;max-width:190px;border:1px solid #D3D9E5;border-radius:8px;padding:0 6px;background:#F9FAFC;font-size:12.5px;color:#374151;outline:none;cursor:pointer;font-family:inherit;}',
      '.mmv-btn{height:30px;padding:0 9px;border:none;border-radius:8px;background:transparent;cursor:pointer;display:inline-flex;align-items:center;gap:4px;color:#374151;font-size:12.5px;font-weight:600;white-space:nowrap;font-family:inherit;}',
      '.mmv-btn:hover{background:#F1F3F9;}',
      '.mmv-btn.ic-only{width:30px;padding:0;justify-content:center;}',
      '.mmv-zoom{display:flex;align-items:center;gap:1px;background:#fff;border:1px solid #E3E7EF;border-radius:9px;padding:2px;}',
      '.mmv-zoom button{height:26px;min-width:26px;padding:0 6px;border:none;background:transparent;border-radius:6px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;font-weight:600;font-size:12px;color:#374151;font-family:inherit;}',
      '.mmv-zoom button:hover{background:#F1F3F9;}',
      '#mmv-zoom-label{min-width:44px;text-align:center;font-size:12px;font-weight:600;color:#374151;}',
      '#mmv-stage{flex:1;min-height:0;position:relative;overflow:hidden;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;}',
      '#mmv-stage.panning{cursor:grabbing;}',
      '#mmv-world{position:absolute;left:0;top:0;width:0;height:0;transform-origin:0 0;will-change:transform;}',
      '#mmv-svg{position:absolute;pointer-events:none;overflow:visible;}',
      '#mmv-nodes,#mmv-overlay{position:absolute;left:0;top:0;width:0;height:0;}',
      '.mm-node{cursor:pointer;}',
      '.mm-node.mmv-selected{outline:2.5px solid #3B82F6;outline-offset:2px;}',
      '.mm-td{cursor:default;}',
      '.mmv-hint{position:absolute;left:14px;bottom:12px;display:flex;gap:6px;align-items:center;font-size:11.5px;color:#7C8698;background:rgba(255,255,255,.82);backdrop-filter:blur(6px);padding:5px 12px;border-radius:999px;border:1px solid rgba(227,231,239,.9);pointer-events:none;z-index:10;white-space:nowrap;max-width:calc(100% - 28px);overflow:hidden;text-overflow:ellipsis;}',
      '.mmv-hint i{font-style:normal;opacity:.5;}',
      '.mmv-info{position:absolute;top:14px;right:14px;bottom:14px;width:330px;max-width:calc(100% - 28px);background:rgba(255,255,255,.98);backdrop-filter:blur(10px);border:1px solid #E3E7EF;border-radius:14px;box-shadow:0 14px 40px rgba(15,23,42,.18);z-index:20;display:flex;flex-direction:column;overflow:hidden;animation:mmvIn .16s ease;}',
      '@keyframes mmvIn{from{opacity:0;transform:translateX(10px);}to{opacity:1;transform:none;}}',
      '.mmv-info-head{display:flex;align-items:flex-start;gap:8px;padding:14px 12px 10px 16px;border-bottom:1px solid #EEF1F6;}',
      '.mmv-info-head b{flex:1;font-size:14px;line-height:1.5;color:#111827;word-break:break-word;white-space:pre-wrap;}',
      '.mmv-info-head button{border:none;background:none;cursor:pointer;color:#9CA3AF;padding:4px;border-radius:6px;display:inline-flex;flex-shrink:0;}',
      '.mmv-info-head button:hover{background:#F1F3F9;}',
      '.mmv-info-body{flex:1;overflow-y:auto;padding:10px 16px 18px;}',
      '.mmv-info-body::-webkit-scrollbar{width:8px;}',
      '.mmv-info-body::-webkit-scrollbar-thumb{background:#CBD3E1;border-radius:4px;}',
      '.mmv-sec{padding:10px 0 4px;border-bottom:1px solid #EEF1F6;}',
      '.mmv-sec:last-child{border-bottom:none;}',
      '.mmv-sec-title{font-size:12px;font-weight:700;color:#4B5563;margin-bottom:7px;display:flex;align-items:center;gap:5px;letter-spacing:.3px;}',
      '.mmv-sec-title span{font-weight:400;color:#9CA3AF;}',
      '.mmv-note{white-space:pre-wrap;line-height:1.75;color:#374151;font-size:13px;word-break:break-word;}',
      '.mmv-cm{background:#F7F8FB;border:1px solid #ECEEF4;border-radius:9px;padding:8px 10px;margin-bottom:6px;font-size:12.5px;}',
      '.mmv-cm.resolved{opacity:.65;}',
      '.mmv-cm-head{display:flex;align-items:center;gap:6px;color:#6B7280;font-size:11.5px;margin-bottom:4px;}',
      '.mmv-cm-head b{color:#374151;font-size:12px;}',
      '.mmv-cm-badge{background:#DCFCE7;color:#166534;font-size:10px;padding:1px 5px;border-radius:999px;}',
      '.mmv-cm-body{white-space:pre-wrap;line-height:1.6;color:#1F2937;word-break:break-word;}',
      '.mmv-att{display:flex;align-items:center;gap:8px;padding:7px 9px;border:1px solid #ECEEF4;border-radius:9px;margin-bottom:6px;background:#F9FAFC;font-size:12.5px;text-decoration:none;color:#374151;}',
      '.mmv-att:hover{border-color:#C7D2FE;background:#F5F7FF;}',
      '.mmv-att span.n{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.mmv-att span.s{color:#9CA3AF;font-size:11px;flex-shrink:0;}',
      '.mmv-att svg{flex-shrink:0;color:#6B7280;}',
      '.mmv-link{display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:8px;background:#EEF2FF;color:#4338CA;text-decoration:none;font-size:12.5px;font-weight:600;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.mmv-link:hover{background:#E0E7FF;}',
      '.mmv-empty{padding:26px 8px;color:#8B95A7;text-align:center;line-height:1.9;font-size:12.5px;}',
      '.mmv-toast{position:fixed;left:50%;bottom:46px;transform:translateX(-50%);background:rgba(31,41,55,.94);color:#fff;padding:7px 15px;border-radius:999px;font-size:12.5px;z-index:99;box-shadow:0 8px 24px rgba(0,0,0,.22);white-space:nowrap;}',
      '.mmv-md p{margin:0 0 5px;} .mmv-md p:last-child{margin-bottom:0;}',
      '.mmv-md h1,.mmv-md h2,.mmv-md h3,.mmv-md h4,.mmv-md h5,.mmv-md h6{margin:6px 0 4px;font-size:13px;color:#111827;}',
      '.mmv-md ul,.mmv-md ol{margin:3px 0 6px;padding-left:20px;} .mmv-md li{margin:2px 0;}',
      '.mmv-md code{background:#EEF1F6;border-radius:4px;padding:0 4px;font-family:Consolas,monospace;font-size:12px;}',
      '.mmv-md pre{background:#F3F5FA;border-radius:7px;padding:7px 9px;overflow:auto;margin:4px 0;} .mmv-md pre code{background:none;padding:0;}',
      '.mmv-md blockquote{border-left:3px solid #C7D2FE;margin:4px 0;padding:2px 8px;color:#4B5563;background:#F7F8FC;border-radius:0 6px 6px 0;}',
      '.mmv-md a{color:#4F6BF6;text-decoration:underline;} .mmv-md hr{border:none;border-top:1px solid #E3E7EF;margin:8px 0;}',
      '.mmv-lightbox{position:fixed;inset:0;z-index:80;background:rgba(15,23,42,.72);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:24px;}',
      '.mmv-lightbox-box{background:#fff;border-radius:14px;box-shadow:0 24px 70px rgba(0,0,0,.35);max-width:min(920px,100%);max-height:calc(100vh - 48px);display:flex;flex-direction:column;overflow:hidden;}',
      '.mmv-lightbox-head{display:flex;align-items:center;gap:8px;padding:12px 14px 10px 16px;border-bottom:1px solid #EEF1F6;font-size:13px;color:#1F2937;} .mmv-lightbox-head b{flex:1;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.mmv-lightbox-body{position:relative;flex:1;min-height:220px;height:58vh;padding:0;overflow:hidden;background:#F6F7FB;display:block;cursor:grab;touch-action:none;}',
      '.mmv-lightbox-body.dragging{cursor:grabbing;}',
      '.mmv-lightbox-body img{position:absolute;left:0;top:0;transform-origin:0 0;max-width:none;max-height:none;display:block;border-radius:0;box-shadow:none;user-select:none;-webkit-user-drag:none;will-change:transform;}',
      '.mmv-lb-zoom{display:flex;align-items:center;gap:5px;padding:7px 14px;border-bottom:1px solid #EEF1F6;background:#FAFBFD;flex-shrink:0;flex-wrap:wrap;}',
      '.mmv-lb-zbtn{min-width:27px;height:26px;padding:0 8px;border:1px solid #D9DFEA;border-radius:7px;background:#fff;color:#374151;font-weight:700;font-size:13px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;font-family:inherit;}',
      '.mmv-lb-zbtn:hover{background:#EEF2FF;border-color:#A5B4FC;color:#4338CA;}',
      '.mmv-lb-zbtn.wide{font-size:11.5px;font-weight:600;}',
      '.mmv-lb-pct{min-width:50px;text-align:center;font-size:11.5px;font-weight:700;color:#1F2937;font-variant-numeric:tabular-nums;}',
      '.mmv-lb-zhint{font-size:11px;color:#9CA3AF;margin-left:auto;white-space:nowrap;}',
      '.mmv-att-row{display:flex;align-items:center;gap:5px;margin-bottom:6px;}',
      '.mmv-att-row .mmv-att{flex:1;min-width:0;margin-bottom:0;}',
      '.mmv-att-open{height:26px;padding:0 8px;border-radius:6px;border:1px solid #C7D2FE;background:#EEF2FF;color:#4338CA;font-size:11.5px;font-weight:700;cursor:pointer;flex-shrink:0;font-family:inherit;}',
      '.mmv-att-open:hover{background:#E0E7FF;}',
      '@media (max-width:860px){.mmv-name,.mmv-title{display:none;}.mmv-hint{display:none;}.mmv-btn span.t{display:none;}.mmv-lb-zhint{display:none;}}',
      '.mmv-lightbox-foot{display:flex;justify-content:flex-end;gap:8px;padding:10px 14px 14px;}',
      '.mmv-lb-btn{height:30px;padding:0 12px;border-radius:8px;border:1px solid #D3D9E5;background:#fff;color:#374151;font-size:12.5px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:5px;text-decoration:none;font-family:inherit;} .mmv-lb-btn:hover{background:#F5F7FB;} .mmv-lb-btn.primary{background:#4F6BF6;border-color:#4F6BF6;color:#fff;} .mmv-lb-btn.primary:hover{background:#435FE8;}',
      /* 手机 / 安卓 Chrome 适配：顶栏可换行、按钮紧凑、信息面板改为底部抽屉 */
      '@media (max-width:720px){' +
        '#mmv-top{height:auto;min-height:50px;padding:6px 8px;gap:6px;flex-wrap:nowrap;}' +
        '.mmv-brand{display:none;}' +
        '.mmv-crumb{flex:1 1 60px;min-width:44px;margin-left:0;overflow:hidden;}' +
        '.mmv-bc{max-width:120px;padding:4px 5px;font-size:12px;}' +
        '.mmv-bc.cur{max-width:150px;}' +
        '.mmv-tools{gap:2px;flex-shrink:0;}' +
        '.mmv-select{max-width:96px;height:30px;padding:0 3px;font-size:11.5px;}' +
        '.mmv-btn{height:30px;padding:0 5px;}' +
        '.mmv-zoom button{min-width:26px;height:26px;padding:0 4px;}' +
        '#mmv-zoom-label{min-width:34px;font-size:11px;}' +
        '.mmv-hint{display:none;}' +
        '.mmv-info{top:auto;left:8px;right:8px;bottom:8px;width:auto;max-width:none;max-height:62%;border-radius:14px;animation:none;}' +
        '.mmv-lightbox{padding:8px;}' +
        '.mmv-lightbox-box{max-height:calc(100vh - 16px);max-width:100%;}' +
        '.mmv-lightbox-body{height:48vh;min-height:160px;}' +
        '.mmv-lb-zoom{gap:4px;padding:6px 8px;}' +
        '.mmv-lightbox-foot{padding:8px 10px 10px;flex-wrap:wrap;}' +
      '}' +
      '@media (max-width:420px){.mmv-select{max-width:78px;}.mmv-bc{max-width:90px;}.mmv-bc.cur{max-width:110px;}}'
    ].join('\n');

    /* ---------------- DOM 骨架 ---------------- */
    var styleEl = document.createElement('style');
    styleEl.textContent = Core.CSS + '\n' + CSS;
    document.head.appendChild(styleEl);
    document.title = (data.title || ws.name || '思维导图') + ' · 思图';
    root.innerHTML =
      '<div id="mmv-app">' +
        '<header id="mmv-top">' +
          '<div class="mmv-brand"><span class="mmv-logo">思</span><span class="mmv-name">思图</span><span class="mmv-title" id="mmv-title"></span></div>' +
          '<div class="mmv-crumb" id="mmv-crumb"></div>' +
          '<div class="mmv-tools">' +
            '<select class="mmv-select" id="mmv-map-select" title="切换导图"></select>' +
            '<button class="mmv-btn" id="mmv-expand" title="展开所有节点">' + icon('expand', 15) + '<span class="t">展开全部</span></button>' +
            '<button class="mmv-btn" id="mmv-collapse" title="折叠所有分支">' + icon('collapse', 15) + '<span class="t">折叠全部</span></button>' +
            '<button class="mmv-btn" id="mmv-fit" title="适应画布 (0)">' + icon('fit', 15) + '<span class="t">适应</span></button>' +
            '<div class="mmv-zoom">' +
              '<button id="mmv-zo" title="缩小 (-)">' + icon('zoomOut', 15) + '</button>' +
              '<span id="mmv-zoom-label" title="重置为 100%">100%</span>' +
              '<button id="mmv-zi" title="放大 (+)">' + icon('zoomIn', 15) + '</button>' +
            '</div>' +
          '</div>' +
        '</header>' +
        '<main id="mmv-stage">' +
          '<div id="mmv-world" class="mm-world">' +
            '<svg id="mmv-svg" xmlns="http://www.w3.org/2000/svg"></svg>' +
            '<div id="mmv-nodes"></div>' +
            '<div id="mmv-overlay"></div>' +
          '</div>' +
          '<div class="mmv-hint"><span>拖动画布平移</span><i>·</i><span>滚轮 / 双指缩放</span><i>·</i><span>点击节点看备注/批注/附件</span><i>·</i><span>− / 数字 折叠展开</span><i>·</i><span>「下钻」进入子导图</span></div>' +
          '<aside class="mmv-info" id="mmv-info" hidden></aside>' +
        '</main>' +
      '</div>';

    var $ = function (id) { return document.getElementById(id); };
    var elTitle = $('mmv-title'), elCrumb = $('mmv-crumb'), elSelect = $('mmv-map-select');
    var stage = $('mmv-stage'), world = $('mmv-world'), svg = $('mmv-svg'), nodesHost = $('mmv-nodes'), overlayHost = $('mmv-overlay');
    var infoPanel = $('mmv-info'), elZoomLabel = $('mmv-zoom-label');

    /* ---------------- 状态 ---------------- */
    var state = {
      mapId: ws.activeMapId, selection: null, pan: { x: 0, y: 0 }, zoom: 1,
      L: null, nodeEls: {}, infoNodeId: null, toastTimer: null
    };
    function mapList() { return ws.maps || []; }
    function mapById(id) { var ms = mapList(); for (var i = 0; i < ms.length; i++) if (ms[i].id === id) return ms[i]; return null; }
    function curMap() { return mapById(state.mapId) || mapList()[0] || null; }

    function toast(msg, ms) {
      var old = document.querySelector('.mmv-toast');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var t = document.createElement('div');
      t.className = 'mmv-toast'; t.textContent = msg;
      document.body.appendChild(t);
      clearTimeout(state.toastTimer);
      state.toastTimer = setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, ms || 1700);
    }

    elTitle.textContent = ws.name || '';

    /* ---------------- 节点与表格 DOM ---------------- */
    function badgeEl(kind, ic, count, title, linkNodeId) {
      var b = document.createElement('span');
      b.className = 'mm-badge'; b.dataset.mmvBadge = kind; b.title = title || '';
      if (linkNodeId) b.dataset.mmvLinkNode = linkNodeId;
      b.textContent = ic + (count ? ' ' + count : '');
      return b;
    }
    function buildTableEl(id, node, theme, branchColor) {
      var t = node.table;
      var wrap = document.createElement('div');
      wrap.className = 'mm-table-wrap';
      wrap.style.setProperty('--mm-table-head', Core.headerTint(theme, branchColor));
      wrap.style.setProperty('--mm-text', theme.text);
      wrap.style.setProperty('--mm-table-border', theme.tableBorder);
      var tb = document.createElement('table'); tb.className = 'mm-table';
      var cwArr = Array.isArray(t.colWidths) && t.colWidths.length ? t.colWidths : null;
      if (cwArr) {
        tb.classList.add('mm-table-sized');
        tb.style.tableLayout = 'fixed';
        var sumCW = 0;
        var cg = document.createElement('colgroup');
        for (var ci = 0; ci < t.cols; ci++) {
          var cwv = Number(cwArr[ci]);
          if (!(cwv >= 30 && cwv <= 2000)) cwv = 132;
          cwv = Math.round(cwv); sumCW += cwv;
          var colEl = document.createElement('col'); colEl.style.width = cwv + 'px'; cg.appendChild(colEl);
        }
        tb.style.width = sumCW + 'px'; tb.appendChild(cg);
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
          td.className = 'mm-td' + ((t.headerRow !== false && r === 0) ? ' mm-th' : '');
          td.dataset.r = r; td.dataset.c = c;
          if (rs > 1) td.rowSpan = rs;
          if (cs > 1) td.colSpan = cs;
          var css = [];
          if (cell.h === 'left' || cell.h === 'center' || cell.h === 'right') css.push('text-align:' + cell.h);
          if (cell.v === 'top' || cell.v === 'middle' || cell.v === 'bottom') css.push('vertical-align:' + cell.v);
          if (cell.bg) css.push('background:' + safeColor(cell.bg, 'transparent'));
          if (cell.color) css.push('color:' + safeColor(cell.color, 'inherit'));
          if (css.length) td.style.cssText = css.join(';');
          var cd = document.createElement('div'); cd.className = 'mm-cell-text' + (cell.md ? ' mm-md' : '');
          if (cell.md) cd.innerHTML = Core.renderMarkdown(cell.text || '');
          else if (cell.html) cd.innerHTML = Core.sanitizeRich(cell.html); else cd.textContent = cell.text || '';
          var c2 = [];
          if (cell.bold === true) c2.push('font-weight:700'); else if (cell.bold === false) c2.push('font-weight:400');
          if (cell.italic) c2.push('font-style:italic');
          if (cell.underline) c2.push('text-decoration:underline');
          if (cell.fontSize) { var fsz = Number(cell.fontSize); if (fsz >= 6 && fsz <= 96) c2.push('font-size:' + fsz + 'px'); }
          if (cell.fontFamily) { var ffm = safeFont(cell.fontFamily); if (ffm) c2.push('font-family:' + ffm); }
          if (c2.length) cd.style.cssText = c2.join(';');
          td.appendChild(cd);
          if (cell.attachments && cell.attachments.length) {
            var ex = document.createElement('div'); ex.className = 'mm-cell-extras';
            cell.attachments.slice(0, 4).forEach(function (att, i) {
              var eb = document.createElement('button'); eb.type = 'button'; eb.className = 'mm-cell-extra';
              eb.dataset.mmvCellExtra = '1'; eb.dataset.node = id; eb.dataset.r = r; eb.dataset.c = c;
              eb.dataset.att = att.id != null ? String(att.id) : String(i);
              eb.title = (att.kind === 'image' ? '图片：' : '附件：') + (att.name || '') + '（点击打开 / 下载）';
              eb.textContent = att.kind === 'image' ? '🖼' : '📎';
              ex.appendChild(eb);
            });
            if (cell.attachments.length > 4) {
              var more = document.createElement('span'); more.className = 'mm-cell-extra'; more.style.cursor = 'default';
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
    function buildNodeEl(map, id, idx, theme) {
      var node = map.nodes[id];
      var depth = idx.depthOf[id], bIdx = idx.branchOf[id];
      var palette = theme.palette;
      var branchColor = palette[((bIdx % palette.length) + palette.length) % palette.length];
      var st = Core.resolveNodeStyle(node, { depth: depth, branchColor: branchColor, theme: theme, compact: map.spacing === 'compact' });
      var el = document.createElement('div');
      el.className = 'mm-node' + (node.table ? ' mm-table-node' : '') + (map.spacing === 'compact' ? ' mm-compact' : '') + (state.selection === id ? ' mmv-selected' : '');
      el.dataset.id = id;
      el.style.cssText = Core.nodeStyleCss(st);
      if (node.table) {
        if (node.text || node.textHtml) {
          var cap = document.createElement('div'); cap.className = 'mm-node-caption' + (node.md ? ' mm-md' : '');
          if (node.md) cap.innerHTML = Core.renderMarkdown(node.text || '');
          else if (node.textHtml) cap.innerHTML = Core.sanitizeRich(node.textHtml); else cap.textContent = node.text || '';
          if (depth === 0) cap.style.textAlign = 'center';
          el.appendChild(cap);
        }
        el.appendChild(buildTableEl(id, node, theme, branchColor));
      } else {
        var txt = document.createElement('div'); txt.className = 'mm-node-text' + (node.md ? ' mm-md' : '');
        if (node.md) txt.innerHTML = Core.renderMarkdown(node.text || '');
        else if (node.textHtml) txt.innerHTML = Core.sanitizeRich(node.textHtml); else txt.textContent = node.text || '';
        el.appendChild(txt);
      }
      if (node.markers && node.markers.length) {
        var mk = document.createElement('div'); mk.className = 'mm-markers';
        node.markers.forEach(function (mid) {
          var m = Core.MARKER_MAP[mid]; if (!m) return;
          var sp = document.createElement('span'); sp.className = 'mm-marker'; sp.textContent = m.icon; sp.title = m.name; mk.appendChild(sp);
        });
        if (mk.children.length) el.appendChild(mk);
      }
      var linkTMap = (node.linkNodeMapId && node.linkNodeMapId !== map.id) ? mapById(node.linkNodeMapId) : map;
      var linkTarget = (node.linkNodeId && linkTMap && linkTMap.nodes[node.linkNodeId]) ? linkTMap.nodes[node.linkNodeId] : null;
      var hasBadges = (node.note && String(node.note).trim()) || (node.comments && node.comments.length) || (node.attachments && node.attachments.length) || node.image || node.hyperlink || linkTarget || node.linkMapId;
      if (hasBadges) {
        var bg = document.createElement('div'); bg.className = 'mm-badges';
        if (node.note && String(node.note).trim()) bg.appendChild(badgeEl('note', '📝', '', '查看备注'));
        if (node.comments && node.comments.length) bg.appendChild(badgeEl('comments', '💬', String(node.comments.length), '查看批注'));
        if (node.attachments && node.attachments.length) bg.appendChild(badgeEl('attachments', '📎', String(node.attachments.length), '查看 / 下载附件'));
        if (node.image) bg.appendChild(badgeEl('image', '🖼', '', '点击预览图片' + (node.image.name ? '：' + node.image.name : '')));
        if (node.hyperlink) bg.appendChild(badgeEl('link', '🔗', '', '打开链接'));
        if (linkTarget) {
          var crossL = linkTMap.id !== map.id;
          var lnb = badgeEl('nodeLink', '↪', '', (crossL ? '跳转到《' + linkTMap.title + '》的节点：' : '跳转到节点：') + Core.truncate((linkTarget.text || '未命名').replace(/\s+/g, ' '), 22), node.linkNodeId);
          lnb.dataset.mmvLinkMap = linkTMap.id;
          bg.appendChild(lnb);
        }
        if (node.linkMapId) {
          var lm = mapById(node.linkMapId);
          var chip = document.createElement('button');
          chip.type = 'button'; chip.className = 'mm-drill-chip'; chip.dataset.drill = node.linkMapId;
          chip.title = '点击下钻进入子导图《' + (lm ? lm.title : '子导图') + '》';
          chip.textContent = '↘ 下钻 · ' + Core.truncate(lm ? lm.title : '子导图', 18);
          bg.appendChild(chip);
        }
        el.appendChild(bg);
      }
      return el;
    }
    function summaryColorFor(map, s, idx, theme) {
      var parentBranch = idx.branchOf[s.parentId];
      var pLen = (map.nodes[s.parentId].children || []).length;
      var cIdx = parentBranch < 0 ? Math.min(s.start, Math.max(0, pLen - 1)) : parentBranch;
      var pal = theme.palette;
      return pal[((cIdx % pal.length) + pal.length) % pal.length];
    }

    /* ---------------- 渲染 ---------------- */
    function render() {
      var map = curMap();
      if (!map) return;
      var theme = Core.THEMES[map.theme] || Core.THEMES.fresh;
      var opts = Core.buildLayoutOpts(map);
      var bg = Core.canvasBgCss(theme, map);
      stage.style.backgroundColor = bg.backgroundColor;
      stage.style.backgroundImage = bg.backgroundImage;
      stage.style.backgroundSize = bg.backgroundSize;
      stage.style.backgroundPosition = bg.backgroundPosition;
      [
        ['--mm-text', theme.text], ['--mm-muted', theme.muted], ['--mm-table-border', theme.tableBorder],
        ['--mm-accent', theme.accent], ['--mm-accent-text', theme.accentText || '#ffffff'],
        ['--mm-label-bg', theme.dark ? theme.cardBg : '#ffffff'], ['--mm-label-color', theme.text],
        ['--mm-bg', theme.dark ? theme.cardBg : '#ffffff'],
        ['--mm-font', '"Microsoft YaHei","PingFang SC","Hiragino Sans GB","Segoe UI",system-ui,sans-serif']
      ].forEach(function (p) { stage.style.setProperty(p[0], p[1]); });

      var idx = Core.nodeIndex(map);
      var visible = [];
      (function walk(id) {
        if (!map.nodes[id]) return;
        visible.push(id);
        if (map.nodes[id].collapsed) return;
        map.nodes[id].children.forEach(walk);
      })(map.rootId);

      /* 节点 DOM */
      var nodeEls = {};
      var frag = document.createDocumentFragment();
      visible.forEach(function (id) { var el = buildNodeEl(map, id, idx, theme); nodeEls[id] = el; frag.appendChild(el); });
      nodesHost.innerHTML = '';
      nodesHost.appendChild(frag);

      var sizes = {};
      visible.forEach(function (id) { sizes[id] = { w: Math.ceil(nodeEls[id].offsetWidth), h: Math.ceil(nodeEls[id].offsetHeight) }; });

      /* 概要 / 联系 / 边界 标签 */
      overlayHost.innerHTML = '';
      var sumEls = {}, relEls = {}, bndEls = {};
      (map.summaries || []).forEach(function (s) {
        if (!map.nodes[s.parentId]) return;
        var el = document.createElement('div');
        el.className = 'mm-summary-label';
        el.textContent = s.text || '概要';
        el.style.setProperty('--mm-branch', summaryColorFor(map, s, idx, theme));
        el.style.visibility = 'hidden';
        overlayHost.appendChild(el);
        sumEls[s.id] = el;
      });
      Object.keys(sumEls).forEach(function (sid) {
        var e = sumEls[sid];
        sizes['sum_' + sid] = { w: Math.ceil(e.offsetWidth), h: Math.ceil(e.offsetHeight) };
      });
      (map.relationships || []).forEach(function (r) {
        var el = document.createElement('div');
        el.className = 'mm-rel-label';
        el.textContent = r.text || '联系';
        el.style.visibility = 'hidden';
        overlayHost.appendChild(el);
        relEls[r.id] = el;
      });
      (map.boundaries || []).forEach(function (b) {
        var el = document.createElement('div');
        el.className = 'mm-bound-label';
        el.textContent = b.text || '';
        el.style.visibility = 'hidden';
        overlayHost.appendChild(el);
        bndEls[b.id] = el;
      });

      /* 布局 */
      var L = Core.computeLayout(map, sizes, opts);
      state.L = L;

      visible.forEach(function (id) {
        var p = L.positions[id], el = nodeEls[id];
        if (!p || !el) return;
        el.style.transform = 'translate(' + r2(p.x) + 'px,' + r2(p.y) + 'px)';
        if (p.hasKids) {
          var btn = document.createElement('button');
          btn.type = 'button'; btn.className = 'mm-toggle';
          btn.dataset.mmvToggle = id;
          btn.dataset.pos = p.dir === 'none' ? 'right' : p.dir;
          btn.textContent = p.collapsed ? (p.desc > 99 ? '99+' : String(p.desc)) : '−';
          btn.title = p.collapsed ? ('展开 ' + p.desc + ' 个下级节点') : '折叠子节点';
          el.appendChild(btn);
        }
      });
      state.nodeEls = nodeEls;

      var activeSum = {};
      L.summaries.forEach(function (s) {
        activeSum[s.id] = 1;
        var el = sumEls[s.id]; if (!el) return;
        el.style.visibility = 'visible';
        el.style.transform = 'translate(' + r2(s.x) + 'px,' + r2(s.y) + 'px)';
        el.style.setProperty('--mm-branch', safeColor(s.color, '#888888'));
      });
      Object.keys(sumEls).forEach(function (sid) { if (!activeSum[sid] && sumEls[sid].parentNode) sumEls[sid].parentNode.removeChild(sumEls[sid]); });

      L.relationships.forEach(function (r) {
        var el = relEls[r.id]; if (!el) return;
        el.style.visibility = 'visible';
        el.style.left = r2(r.lx) + 'px'; el.style.top = r2(r.ly) + 'px';
        el.style.setProperty('--mm-branch', safeColor(r.color, '#64748B'));
        el.style.borderStyle = r.dashed ? 'dashed' : 'solid';
      });
      L.boundaries.forEach(function (b) {
        var el = bndEls[b.id]; if (!el) return;
        if (!b.text) { if (el.parentNode) el.parentNode.removeChild(el); return; }
        el.style.visibility = 'visible';
        el.style.transform = 'translate(' + r2(b.x + 10) + 'px,' + r2(b.y + 4) + 'px)';
        el.style.setProperty('--mm-branch', safeColor(b.color, '#888888'));
      });

      /* SVG */
      var b = L.bounds, pad = 30;
      var vx = b.x - pad, vy = b.y - pad, vw = b.w + pad * 2, vh = b.h + pad * 2;
      svg.setAttribute('viewBox', vx + ' ' + vy + ' ' + vw + ' ' + vh);
      svg.style.left = vx + 'px'; svg.style.top = vy + 'px';
      svg.style.width = vw + 'px'; svg.style.height = vh + 'px';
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
      svg.innerHTML = s.join('');

      applyView();
      updateCrumb();
    }

    /* ---------------- 视图变换 ---------------- */
    function applyView() {
      world.style.transform = 'translate(' + r2(state.pan.x) + 'px,' + r2(state.pan.y) + 'px) scale(' + (Math.round(state.zoom * 1000) / 1000) + ')';
      elZoomLabel.textContent = Math.round(state.zoom * 100) + '%';
    }
    function fitView() {
      var map = curMap();
      if (!map || !state.L) return;
      var rect = stage.getBoundingClientRect();
      var vw = rect.width, vh = rect.height;
      if (vw < 20 || vh < 20) return;
      var b = state.L.bounds;
      var padX = 70, padY = 66;
      var z = Math.min((vw - padX * 2) / b.w, (vh - padY * 2) / b.h);
      z = clamp(z, 0.2, 1.0);
      if (!isFinite(z) || z <= 0) z = 1;
      state.zoom = z;
      state.pan.x = Math.round(vw / 2 - (b.x + b.w / 2) * z);
      state.pan.y = Math.round(vh / 2 - (b.y + b.h / 2) * z);
      applyView();
    }
    function zoomAt(clientX, clientY, factor) {
      var z0 = state.zoom;
      var z1 = clamp(Math.round(z0 * factor * 1000) / 1000, 0.2, 3);
      if (Math.abs(z1 - z0) < 1e-6) return;
      var rect = stage.getBoundingClientRect();
      var cx = (clientX == null) ? rect.width / 2 : clientX - rect.left;
      var cy = (clientY == null) ? rect.height / 2 : clientY - rect.top;
      state.pan.x = cx - (cx - state.pan.x) * (z1 / z0);
      state.pan.y = cy - (cy - state.pan.y) * (z1 / z0);
      state.zoom = z1;
      applyView();
    }
    function centerOnNode(id) {
      var p = state.L && state.L.positions[id];
      if (!p) return;
      var rect = stage.getBoundingClientRect();
      state.pan.x = rect.width / 2 - (p.x + p.w / 2) * state.zoom;
      state.pan.y = rect.height / 2 - (p.y + p.h / 2) * state.zoom;
      applyView();
    }

    /* ---------------- 面包屑 / 导图列表 ---------------- */
    function fillMapSelect() {
      elSelect.innerHTML = '';
      var hasTree = mapList().some(function (m) { return m.parentMapId; });
      function opt(m, depth, seen) {
        var o = document.createElement('option');
        o.value = m.id;
        o.textContent = (depth ? new Array(depth + 1).join('　') + '↳ ' : '') + (m.title || '未命名导图');
        elSelect.appendChild(o);
        mapList().forEach(function (c) {
          if (c.parentMapId === m.id && seen.indexOf(c.id) < 0) { seen.push(c.id); opt(c, depth + 1, seen); }
        });
      }
      var seen = [];
      mapList().forEach(function (m) {
        if (!m.parentMapId || !mapById(m.parentMapId)) { if (seen.indexOf(m.id) < 0) { seen.push(m.id); opt(m, 0, seen); } }
      });
      /* 孤儿（父不存在或环）兜底 */
      mapList().forEach(function (m) { if (seen.indexOf(m.id) < 0) { seen.push(m.id); opt(m, 0, seen); } });
      elSelect.value = state.mapId;
    }
    function updateCrumb() {
      var map = curMap();
      if (!map) return;
      elSelect.value = state.mapId;
      elCrumb.innerHTML = '';
      var parent = map.parentMapId ? mapById(map.parentMapId) : null;
      if (parent) {
        var up = document.createElement('button');
        up.type = 'button'; up.className = 'mmv-up'; up.title = '返回上级导图《' + parent.title + '》(Alt+↑)';
        up.innerHTML = icon('up', 14) + '<span>上钻</span>';
        up.addEventListener('click', drillUp);
        elCrumb.appendChild(up);
      }
      var chain = [], cur = map, guard = 0;
      while (cur && guard++ < 60) { chain.unshift(cur); cur = cur.parentMapId ? mapById(cur.parentMapId) : null; }
      chain.forEach(function (m, i) {
        if (i) { var sep = document.createElement('span'); sep.className = 'mmv-bcsep'; sep.innerHTML = icon('chevR', 12); elCrumb.appendChild(sep); }
        var it = document.createElement('span');
        var isCur = i === chain.length - 1;
        it.className = 'mmv-bc' + (isCur ? ' cur' : '');
        it.textContent = m.title || '未命名导图';
        it.title = m.title || '';
        if (!isCur) it.addEventListener('click', function () { openMap(m.id, null); });
        elCrumb.appendChild(it);
      });
    }

    /* ---------------- 信息面板 ---------------- */
    function closeInfo() {
      state.infoNodeId = null;
      infoPanel.hidden = true;
      infoPanel.innerHTML = '';
      if (state.selection) { state.selection = null; render(); }
    }
    function nodeHasInfo(node) {
      var map = curMap();
      return (node.note && String(node.note).trim()) || (node.comments && node.comments.length) || (node.attachments && node.attachments.length) || node.hyperlink || node.image || (node.linkNodeId && map && map.nodes[node.linkNodeId]);
    }
    function showInfo(id) {
      var map = curMap();
      var node = map && map.nodes[id];
      if (!node) return;
      state.infoNodeId = id;
      var html = '<div class="mmv-info-head"><b>' + esc(node.text || '（未命名节点）') + '</b><button type="button" title="关闭 (Esc)" data-close="1">' + icon('x', 17) + '</button></div><div class="mmv-info-body">';
      var hasAny = false;
      if (node.note && String(node.note).trim()) {
        hasAny = true;
        html += '<div class="mmv-sec" id="mmv-sec-note"><div class="mmv-sec-title">' + icon('doc', 14) + ' 备注</div><div class="mmv-note">' + esc(node.note) + '</div></div>';
      }
      if (node.comments && node.comments.length) {
        hasAny = true;
        html += '<div class="mmv-sec" id="mmv-sec-comments"><div class="mmv-sec-title">' + icon('message', 14) + ' 批注 <span>' + node.comments.length + ' 条</span></div>';
        node.comments.forEach(function (c) {
          html += '<div class="mmv-cm' + (c.resolved ? ' resolved' : '') + '"><div class="mmv-cm-head"><b>' + esc(c.author || '我') + '</b><span>' + esc(Core.fmtTime(c.createdAt)) + '</span>' + (c.resolved ? '<span class="mmv-cm-badge">已解决</span>' : '') + '</div><div class="mmv-cm-body mmv-md">' + Core.renderMarkdown(c.text || '') + '</div></div>';
        });
        html += '</div>';
      }
      if (node.hyperlink) {
        hasAny = true;
        html += '<div class="mmv-sec"><div class="mmv-sec-title">' + icon('link', 14) + ' 超链接</div><a class="mmv-link" href="' + esc(node.hyperlink) + '" target="_blank" rel="noopener">' + icon('link', 13) + '<span>' + esc(node.hyperlink) + '</span></a></div>';
      }
      if (node.image && node.image.dataUrl) {
        hasAny = true;
        html += '<div class="mmv-sec"><div class="mmv-sec-title">' + icon('image', 14) + ' 图片 <span>点击预览</span></div><div class="mmv-node-img-thumb" title="点击预览"><img src="' + esc(node.image.dataUrl) + '" alt="图片" style="max-width:100%;max-height:170px;border-radius:8px;display:block;cursor:zoom-in;"></div></div>';
      }
      if (node.linkNodeId) {
        var ltm = (node.linkNodeMapId && node.linkNodeMapId !== map.id) ? mapById(node.linkNodeMapId) : map;
        if (ltm && ltm.nodes[node.linkNodeId]) {
          hasAny = true;
          var ltNode = ltm.nodes[node.linkNodeId];
          var crossInfo = ltm.id !== map.id;
          html += '<div class="mmv-sec"><div class="mmv-sec-title">' + icon('link', 14) + ' 节点内链' + (crossInfo ? ' <span>跨导图 ·《' + esc(ltm.title || '') + '》</span>' : '') + '</div><button type="button" class="mmv-lb-btn mmv-jump" data-target="' + esc(node.linkNodeId) + '" data-map="' + esc(ltm.id) + '" style="height:28px;font-size:12px;">↪ 跳转到：' + esc(Core.truncate((ltNode.text || '未命名').replace(/\s+/g, ' '), 26)) + '</button></div>';
        }
      }
      if (node.attachments && node.attachments.length) {
        hasAny = true;
        html += '<div class="mmv-sec" id="mmv-sec-attachments"><div class="mmv-sec-title">' + icon('clip', 14) + ' 附件 <span>' + node.attachments.length + ' 个 · 点击「打开」用新标签查看或下载</span></div>';
        node.attachments.forEach(function (a, ai) {
          html += '<div class="mmv-att-row"><button type="button" class="mmv-att-open" data-att-idx="' + ai + '" title="打开附件（图片/PDF/文本用浏览器直接打开，其它格式下载后用电脑默认软件打开）">打开</button><a class="mmv-att" href="' + esc(a.dataUrl) + '" download="' + esc(a.name || '附件') + '">' + icon('download', 14) + '<span class="n">' + esc(a.name || '未命名文件') + '</span><span class="s">' + esc(Core.fmtSize(a.size)) + '</span></a></div>';
        });
        html += '</div>';
      }
      if (!hasAny) {
        html += '<div class="mmv-empty">该节点没有备注、批注或附件。<br>可点击带「下钻」标签的节点进入其他导图。</div>';
      }
      html += '</div>';
      infoPanel.innerHTML = html;
      infoPanel.hidden = false;
      var closeBtn = infoPanel.querySelector('[data-close]');
      if (closeBtn) closeBtn.addEventListener('click', closeInfo);
      var jumpBtn = infoPanel.querySelector('.mmv-jump');
      if (jumpBtn) jumpBtn.addEventListener('click', function () { jumpNode(jumpBtn.getAttribute('data-target'), jumpBtn.getAttribute('data-map')); });
      var thumb = infoPanel.querySelector('.mmv-node-img-thumb');
      if (thumb) thumb.addEventListener('click', function () { openLightbox(node.image); });
      Array.prototype.forEach.call(infoPanel.querySelectorAll('.mmv-att-open'), function (btn) {
        btn.addEventListener('click', function () {
          var a = node.attachments && node.attachments[+btn.dataset.attIdx];
          if (a) openViewerAttachment(a);
        });
      });
    }

    /* ---------------- 导图切换 / 下钻 / 上钻 ---------------- */
    function openMap(mapId, selectNodeId) {
      var m = mapById(mapId);
      if (!m) return;
      state.mapId = mapId;
      state.selection = null;
      state.L = null;
      infoPanel.hidden = true; infoPanel.innerHTML = ''; state.infoNodeId = null;
      if (selectNodeId && m.nodes[selectNodeId]) {
        /* 展开祖先，保证节点可见 */
        var parent = {}, k;
        for (k in m.nodes) (m.nodes[k].children || []).forEach(function (c) { parent[c] = k; });
        var cur = parent[selectNodeId], guard = 0;
        while (cur && guard++ < 500) { if (m.nodes[cur]) m.nodes[cur].collapsed = false; cur = parent[cur]; }
        state.selection = selectNodeId;
      }
      render();
      fitView();
      if (selectNodeId && m.nodes[selectNodeId]) {
        centerOnNode(selectNodeId);
        var el = state.nodeEls[selectNodeId];
        if (el) el.classList.add('mmv-selected');
      }
    }
    function drillDown(mapId) {
      var target = mapById(mapId);
      if (!target) { toast('子导图不存在'); return; }
      openMap(target.id, null);
      toast('已进入《' + target.title + '》');
    }
    function drillUp() {
      var map = curMap();
      if (!map) return;
      if (!map.parentMapId) { toast('当前已是顶层导图'); return; }
      var parent = mapById(map.parentMapId);
      if (!parent) { toast('上级导图不存在'); return; }
      var pNode = (map.parentNodeId && parent.nodes[map.parentNodeId]) ? map.parentNodeId : null;
      openMap(parent.id, pNode);
      toast('已返回《' + parent.title + '》');
    }

    /* ---------------- 交互 ---------------- */
    function toggleNode(id) {
      var map = curMap();
      var n = map && map.nodes[id];
      if (!n || !(n.children && n.children.length)) return;
      n.collapsed = !n.collapsed;
      render();
    }
    function setAllCollapsed(collapsed) {
      var map = curMap();
      if (!map) return;
      Object.keys(map.nodes).forEach(function (id) {
        var n = map.nodes[id];
        if (collapsed && !(n.children && n.children.length)) return;
        n.collapsed = collapsed;
      });
      render();
    }
    function expandAncestorsFor(id) {
      var map = curMap();
      var parent = {}, k;
      for (k in map.nodes) (map.nodes[k].children || []).forEach(function (c) { parent[c] = k; });
      var cur = parent[id], guard = 0;
      while (cur && guard++ < 500) { if (map.nodes[cur]) map.nodes[cur].collapsed = false; cur = parent[cur]; }
    }

    /* ---------------- 图片灯箱 / 单元格图片附件 / 节点内链 ---------------- */
    function closeLightbox() {
      var lb = document.querySelector('.mmv-lightbox');
      if (lb && lb.parentNode) lb.parentNode.removeChild(lb);
    }
    function downloadData(att, silent) {
      try {
        var a = document.createElement('a');
        a.href = att.dataUrl; a.download = att.name || '附件';
        document.body.appendChild(a); a.click();
        setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 500);
        if (!silent) toast('已下载「' + (att.name || '附件') + '」，可用电脑默认软件打开');
      } catch (e) { toast('下载失败：' + e.message); }
    }
    function dataUrlToBlob(dataUrl) {
      var m = /^data:([^,]*),([\s\S]*)$/.exec(String(dataUrl || ''));
      if (!m) return null;
      var meta = m[1] || '', body = m[2] || '';
      var mime = (meta.split(';')[0] || 'application/octet-stream').trim() || 'application/octet-stream';
      try {
        if (/;base64/i.test(meta)) {
          var bin = atob(body), arr = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          return new Blob([arr], { type: mime });
        }
        return new Blob([decodeURIComponent(body)], { type: mime });
      } catch (e) { return null; }
    }
    function attMimeViewer(att) {
      if (att.type) return String(att.type).toLowerCase();
      var m = /^data:([^;,]+)/i.exec(att.dataUrl || '');
      if (m) return m[1].toLowerCase();
      var n = String(att.name || '').toLowerCase();
      if (/\.(png|jpe?g|gif|webp|bmp|svg)$/.test(n)) return 'image/*';
      if (/\.pdf$/.test(n)) return 'application/pdf';
      if (/\.(txt|md|csv|json|xml|html?|log)$/.test(n)) return 'text/plain';
      return '';
    }
    function decodeAttText(att) {
      try {
        var m = /^data:([^,]*),([\s\S]*)$/.exec(String(att.dataUrl || ''));
        if (!m) return '';
        var b;
        if (/;base64/i.test(m[1] || '')) {
          var bin = atob(m[2] || ''); b = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
        } else {
          var s = decodeURIComponent(m[2] || ''); b = new Uint8Array(s.length);
          for (var k = 0; k < s.length; k++) b[k] = s.charCodeAt(k) & 255;
        }
        try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { /* not utf8 */ }
        try { return new TextDecoder('gbk').decode(b); } catch (e2) { /* ignore */ }
        return new TextDecoder('utf-8').decode(b);
      } catch (e3) { return ''; }
    }
    function openViewerAttachment(att) {
      if (!att || !att.dataUrl) { toast('附件内容不存在'); return; }
      var mime = attMimeViewer(att);
      if (/^image\//.test(mime) || att.kind === 'image') { openLightbox(att); return; }
      var name = att.name || '附件';
      var isMd = /\.(md|markdown|mdown)$/i.test(name) || /markdown/.test(mime);
      var isTxt = /^text\//.test(mime) && !/html/.test(mime);
      var viewable = isMd || /^(image|audio|video|text)\//.test(mime) || mime === 'application/pdf' || mime === 'application/json' || mime === 'application/xml' || mime === 'application/javascript';
      if (viewable) {
        var blob = null;
        if (isMd) {
          var html = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(name) + '</title><style>body{margin:0;background:#F5F6FA;color:#1F2937;font-family:"Microsoft YaHei","Segoe UI",Arial,sans-serif;line-height:1.75}.wrap{max-width:900px;margin:0 auto;padding:26px 22px 60px}.card{background:#fff;border:1px solid #E5E9F2;border-radius:14px;padding:24px 32px;box-shadow:0 6px 24px rgba(15,23,42,.06)}.card h1,.card h2,.card h3{line-height:1.4;margin:1.1em 0 .5em}.card h1:first-child{margin-top:0}.card code{background:#F1F3F9;border-radius:4px;padding:1px 5px;font-family:Consolas,monospace}.card pre{background:#0F172A;color:#E5E9F2;border-radius:10px;padding:12px 14px;overflow:auto}.card pre code{background:none;color:inherit;padding:0}.card blockquote{margin:.7em 0;padding:6px 14px;border-left:4px solid #A5B4FC;background:#F8FAFF;border-radius:0 8px 8px 0}.card table{border-collapse:collapse;width:100%}.card th,.card td{border:1px solid #DDE3EE;padding:6px 10px;text-align:left}.card th{background:#EEF2FF}.card a{color:#4F46E5}.tip{font-size:12px;color:#6B7280;margin-bottom:10px}</style></head><body><div class="wrap"><div class="tip">📄 ' + esc(name) + ' · Markdown 渲染预览</div><article class="card">' + Core.renderMarkdown(decodeAttText(att)) + '</article></div></body></html>';
          blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        } else if (isTxt) {
          blob = new Blob([decodeAttText(att)], { type: 'text/plain;charset=utf-8' });
        } else {
          blob = dataUrlToBlob(att.dataUrl);
          if (blob && /^text\//.test(blob.type) && !/charset=/i.test(blob.type)) blob = new Blob([decodeAttText(att)], { type: blob.type + ';charset=utf-8' });
        }
        if (blob) {
          var url = URL.createObjectURL(blob);
          var w = null;
          try { w = window.open(url, '_blank'); } catch (e) { /* ignore */ }
          if (w) {
            toast('已在新标签页打开「' + name + '」' + (isMd ? '（Markdown 已渲染为网页，不再乱码）' : ''));
            setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }, 120000);
            return;
          }
          try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
        }
      }
      downloadData(att, true);
      toast('已下载「' + name + '」：可在浏览器外使用电脑默认软件打开');
    }
    function openLightbox(att) {
      closeLightbox();
      if (!att || !att.dataUrl) { toast('图片不存在'); return; }
      var lb = document.createElement('div');
      lb.className = 'mmv-lightbox';
      lb.innerHTML =
        '<div class="mmv-lightbox-box">' +
          '<div class="mmv-lightbox-head"><b>' + esc(att.name || '图片预览') + '</b><span style="font-size:11.5px;color:#6B7280">' + esc(Core.fmtSize(att.size || 0)) + '</span><button type="button" class="mmv-lb-x" title="关闭 (Esc)" style="border:none;background:none;cursor:pointer;color:#9CA3AF;padding:3px;display:inline-flex;">' + icon('x', 18) + '</button></div>' +
          '<div class="mmv-lb-zoom"><button type="button" class="mmv-lb-zbtn" data-lbz="out" title="缩小 (-)">−</button><span class="mmv-lb-pct">100%</span><button type="button" class="mmv-lb-zbtn" data-lbz="in" title="放大 (+)">+</button><button type="button" class="mmv-lb-zbtn wide" data-lbz="fit" title="适应窗口">适应</button><button type="button" class="mmv-lb-zbtn wide" data-lbz="one" title="原始尺寸 100%">1:1</button><span class="mmv-lb-zhint">滚轮缩放 · 按住拖动平移 · 双击切换适应/1:1</span></div>' +
          '<div class="mmv-lightbox-body"><img alt="预览" src="' + esc(att.dataUrl) + '"></div>' +
          '<div class="mmv-lightbox-foot"><a class="mmv-lb-btn primary" href="' + esc(att.dataUrl) + '" download="' + esc(att.name || '图片') + '">' + icon('download', 14) + ' 下载原图（用本机默认软件打开）</a><button type="button" class="mmv-lb-btn mmv-lb-close">关闭</button></div>' +
        '</div>';
      document.body.appendChild(lb);
      var body = lb.querySelector('.mmv-lightbox-body'), im = body.querySelector('img'), pct = lb.querySelector('.mmv-lb-pct');
      var st = { s: 1, tx: 0, ty: 0, nw: 600, nh: 400 };
      function apply() {
        im.style.transform = 'translate(' + Math.round(st.tx) + 'px,' + Math.round(st.ty) + 'px) scale(' + (Math.round(st.s * 1000) / 1000) + ')';
        pct.textContent = Math.round(st.s * 100) + '%';
      }
      function clampS(v) { return v < 0.05 ? 0.05 : (v > 12 ? 12 : v); }
      function fit() {
        var cw = Math.max(80, body.clientWidth - 24), ch = Math.max(80, body.clientHeight - 24);
        if (!st.nw || !st.nh) return;
        st.s = clampS(Math.min(1, cw / st.nw, ch / st.nh));
        st.tx = (body.clientWidth - st.nw * st.s) / 2;
        st.ty = (body.clientHeight - st.nh * st.s) / 2;
        apply();
      }
      function zoomAt(cx, cy, factor) {
        var ns = clampS(st.s * factor);
        if (Math.abs(ns - st.s) < 1e-5) return;
        var k = ns / st.s;
        st.tx = cx - (cx - st.tx) * k; st.ty = cy - (cy - st.ty) * k; st.s = ns; apply();
      }
      function initSize() {
        st.nw = im.naturalWidth || 600; st.nh = im.naturalHeight || 400;
        im.style.width = st.nw + 'px'; im.style.height = st.nh + 'px';
        fit();
      }
      if (im.complete && im.naturalWidth) setTimeout(initSize, 20);
      im.addEventListener('load', function () { setTimeout(initSize, 0); });
      function btn(z) { return lb.querySelector('[data-lbz="' + z + '"]'); }
      btn('in').addEventListener('click', function () { zoomAt(body.clientWidth / 2, body.clientHeight / 2, 1.25); });
      btn('out').addEventListener('click', function () { zoomAt(body.clientWidth / 2, body.clientHeight / 2, 1 / 1.25); });
      btn('fit').addEventListener('click', fit);
      btn('one').addEventListener('click', function () {
        zoomAt(body.clientWidth / 2, body.clientHeight / 2, 1 / st.s);
        st.tx = (body.clientWidth - st.nw) / 2; st.ty = (body.clientHeight - st.nh) / 2; apply();
      });
      body.addEventListener('wheel', function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        var rect = body.getBoundingClientRect();
        var f = Math.exp(-ev.deltaY * 0.0016); f = f < 0.6 ? 0.6 : (f > 1.6 ? 1.6 : f);
        zoomAt(ev.clientX - rect.left, ev.clientY - rect.top, f);
      }, { passive: false });
      body.addEventListener('dblclick', function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        if (st.s < 0.999 || st.s > 1.001) { st.s = 1; st.tx = (body.clientWidth - st.nw) / 2; st.ty = (body.clientHeight - st.nh) / 2; apply(); }
        else fit();
      });
      body.addEventListener('mousedown', function (ev) {
        if (ev.button !== 0) return;
        ev.preventDefault(); ev.stopPropagation();
        var drag = { x: ev.clientX, y: ev.clientY, tx: st.tx, ty: st.ty };
        body.classList.add('dragging');
        function mv(e) { st.tx = drag.tx + (e.clientX - drag.x); st.ty = drag.ty + (e.clientY - drag.y); apply(); }
        function up() { body.classList.remove('dragging'); document.removeEventListener('mousemove', mv, true); document.removeEventListener('mouseup', up, true); }
        document.addEventListener('mousemove', mv, true);
        document.addEventListener('mouseup', up, true);
      });
      /* 手机：单指拖动平移图片、双指捏合缩放图片 */
      var lbTouch = null;
      function lbDist(a, b) { var dx = a.clientX - b.clientX, dy = a.clientY - b.clientY; return Math.sqrt(dx * dx + dy * dy) || 1; }
      body.addEventListener('touchstart', function (ev) {
        ev.stopPropagation();
        var ts = ev.touches;
        if (!ts || !ts.length) return;
        if (ts.length >= 2) {
          if (ev.cancelable) ev.preventDefault();
          var r = body.getBoundingClientRect();
          var mx = (ts[0].clientX + ts[1].clientX) / 2 - r.left, my = (ts[0].clientY + ts[1].clientY) / 2 - r.top;
          lbTouch = { mode: 'pinch', dist: lbDist(ts[0], ts[1]), s0: st.s, mx: mx, my: my, wx: (mx - st.tx) / st.s, wy: (my - st.ty) / st.s };
        } else if (!lbTouch || lbTouch.mode !== 'pan') {
          lbTouch = { mode: 'pan', x: ts[0].clientX, y: ts[0].clientY, tx: st.tx, ty: st.ty };
        }
      }, { passive: false });
      body.addEventListener('touchmove', function (ev) {
        if (!lbTouch) return;
        ev.stopPropagation();
        var ts = ev.touches;
        if (!ts || !ts.length) return;
        if (lbTouch.mode === 'pinch' && ts.length >= 2) {
          if (ev.cancelable) ev.preventDefault();
          var r = body.getBoundingClientRect();
          var mx = (ts[0].clientX + ts[1].clientX) / 2 - r.left, my = (ts[0].clientY + ts[1].clientY) / 2 - r.top;
          var ns = clampS(lbTouch.s0 * lbDist(ts[0], ts[1]) / lbTouch.dist);
          st.s = ns;
          st.tx = mx - lbTouch.wx * ns;
          st.ty = my - lbTouch.wy * ns;
          apply();
        } else if (lbTouch.mode === 'pan' && ts.length === 1) {
          if (ev.cancelable) ev.preventDefault();
          st.tx = lbTouch.tx + (ts[0].clientX - lbTouch.x);
          st.ty = lbTouch.ty + (ts[0].clientY - lbTouch.y);
          apply();
        }
      }, { passive: false });
      body.addEventListener('touchend', function (ev) {
        ev.stopPropagation();
        if (!ev.touches || !ev.touches.length) lbTouch = null;
        else if (ev.touches.length === 1 && lbTouch && lbTouch.mode === 'pinch') {
          lbTouch = { mode: 'pan', x: ev.touches[0].clientX, y: ev.touches[0].clientY, tx: st.tx, ty: st.ty };
        }
      }, { passive: true });
      body.addEventListener('touchcancel', function () { lbTouch = null; }, { passive: true });
      lb.addEventListener('mousedown', function (ev) {
        if (ev.target === lb || (ev.target.closest && ev.target.closest('.mmv-lb-x, .mmv-lb-close'))) { ev.preventDefault(); closeLightbox(); }
      });
    }
    function openCellExtra(btn) {
      var map = curMap();
      var node = map && map.nodes[btn.dataset.node];
      if (!node || !node.table) return;
      var r = +btn.dataset.r, c = +btn.dataset.c;
      var cell = node.table.cells[r] && node.table.cells[r][c];
      var atts = cell && cell.attachments; if (!atts) return;
      var att = null;
      for (var i = 0; i < atts.length; i++) {
        if (atts[i].id != null && String(atts[i].id) === btn.dataset.att) { att = atts[i]; break; }
      }
      if (!att) { var ki = +btn.dataset.att; if (!isNaN(ki) && atts[ki] && atts[ki].id == null) att = atts[ki]; }
      if (!att) return;
      openViewerAttachment(att);
    }
    function jumpNode(targetId, targetMapId) {
      var map = curMap();
      var tm = (targetMapId && targetMapId !== map.id) ? mapById(targetMapId) : map;
      if (!tm || !tm.nodes[targetId]) { toast('链接的目标节点不存在'); return; }
      if (tm.id !== map.id) {
        openMap(tm.id, targetId);
        if (nodeHasInfo(tm.nodes[targetId])) showInfo(targetId);
        toast('已跳转到《' + (tm.title || '导图') + '》中的节点');
        return;
      }
      expandAncestorsFor(targetId);
      state.selection = targetId;
      render();
      centerOnNode(targetId);
      var nn = map.nodes[targetId];
      if (nodeHasInfo(nn)) showInfo(targetId);
      else { state.infoNodeId = null; infoPanel.hidden = true; infoPanel.innerHTML = ''; }
    }

    /* 事件：画布 */
    var suppressMouseUntil = 0;
    stage.addEventListener('mousedown', function (ev) {
      if (Date.now() < suppressMouseUntil) { ev.preventDefault(); ev.stopPropagation(); return; }
      if (ev.button === 2) return;
      var t = ev.target;
      /* 信息面板内部（打开附件 / 跳转 / 关闭 / 预览缩略图）不触发画布平移与关闭面板 */
      if (t.closest && t.closest('#mmv-info')) return;
      /* 折叠按钮 */
      var tgl = t.closest && t.closest('.mm-toggle');
      if (tgl) { ev.preventDefault(); ev.stopPropagation(); toggleNode(tgl.dataset.mmvToggle); return; }
      /* 下钻标签 */
      var chip = t.closest && t.closest('.mm-drill-chip');
      if (chip) { ev.preventDefault(); ev.stopPropagation(); drillDown(chip.dataset.drill); return; }
      /* 单元格图片 / 附件角标 */
      var cex = t.closest && t.closest('.mm-cell-extra');
      if (cex) { ev.preventDefault(); ev.stopPropagation(); openCellExtra(cex); return; }
      /* 角标 */
      var bdg = t.closest && t.closest('.mm-badge');
      if (bdg) {
        var nel0 = bdg.closest('.mm-node');
        var id0 = nel0 && nel0.dataset.id;
        var map0 = curMap();
        var node0 = map0 && map0.nodes[id0];
        if (!node0) return;
        ev.preventDefault(); ev.stopPropagation();
        var kind = bdg.dataset.mmvBadge;
        if (kind === 'link' && node0.hyperlink) { window.open(node0.hyperlink, '_blank', 'noopener'); return; }
        if (kind === 'image' && node0.image) { openLightbox(node0.image); return; }
        if (kind === 'nodeLink') { jumpNode(bdg.dataset.mmvLinkNode, bdg.dataset.mmvLinkMap); return; }
        state.selection = id0;
        render();
        showInfo(id0);
        var target = infoPanel.querySelector('#mmv-sec-' + kind);
        if (target) target.scrollIntoView({ block: 'nearest' });
        return;
      }
      /* 节点 */
      var nel = t.closest && t.closest('.mm-node');
      if (nel) {
        ev.preventDefault(); ev.stopPropagation();
        var id = nel.dataset.id;
        var map = curMap();
        var node = map && map.nodes[id];
        if (!node) return;
        if (state.selection === id && state.infoNodeId === id) { closeInfo(); return; }
        state.selection = id;
        render();
        if (nodeHasInfo(node)) showInfo(id);
        else { state.infoNodeId = null; infoPanel.hidden = true; infoPanel.innerHTML = ''; }
        return;
      }
      /* 背景：平移 + 点击空白清除 */
      var startX = ev.clientX, startY = ev.clientY, px = state.pan.x, py = state.pan.y, moved = false;
      var had = state.selection || state.infoNodeId;
      if (infoPanel.hidden === false) { /* 保留面板，点击空白时关闭 */ }
      stage.classList.add('panning');
      function onMove(e) {
        var dx = e.clientX - startX, dy = e.clientY - startY;
        if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
        moved = true;
        state.pan.x = px + dx; state.pan.y = py + dy;
        applyView();
      }
      function onUp() {
        document.removeEventListener('mousemove', onMove, true);
        document.removeEventListener('mouseup', onUp, true);
        stage.classList.remove('panning');
        if (!moved && had) {
          if (state.infoNodeId) { state.infoNodeId = null; infoPanel.hidden = true; infoPanel.innerHTML = ''; }
          if (state.selection) { state.selection = null; render(); }
        }
      }
      document.addEventListener('mousemove', onMove, true);
      document.addEventListener('mouseup', onUp, true);
    });

    /* ---------------- 触摸：单指平移、双指捏合缩放、空白处双击放大/还原 ---------------- */
    var touchState = null, lastTap = { t: 0, x: 0, y: 0 };
    function touchDist(a, b) {
      var dx = a.clientX - b.clientX, dy = a.clientY - b.clientY;
      return Math.sqrt(dx * dx + dy * dy) || 1;
    }
    stage.addEventListener('touchstart', function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest('#mmv-info')) return;
      var ts = ev.touches;
      if (!ts || !ts.length) return;
      if (ts.length >= 2) {
        var t1 = ts[0], t2 = ts[1];
        var rect = stage.getBoundingClientRect();
        var mx = (t1.clientX + t2.clientX) / 2 - rect.left;
        var my = (t1.clientY + t2.clientY) / 2 - rect.top;
        touchState = {
          mode: 'pinch', dist: touchDist(t1, t2), zoom: state.zoom,
          wx: (mx - state.pan.x) / state.zoom, wy: (my - state.pan.y) / state.zoom
        };
        suppressMouseUntil = Date.now() + 600;
        if (ev.cancelable) ev.preventDefault();
      } else if (!touchState || touchState.mode !== 'pan') {
        touchState = {
          mode: 'pan', startX: ts[0].clientX, startY: ts[0].clientY,
          panX: state.pan.x, panY: state.pan.y, moved: false, t0: Date.now()
        };
      }
    }, { passive: false });
    stage.addEventListener('touchmove', function (ev) {
      if (!touchState) return;
      if (ev.target && ev.target.closest && ev.target.closest('#mmv-info')) return;
      var ts = ev.touches;
      if (!ts || !ts.length) return;
      if (touchState.mode === 'pinch' || ts.length >= 2) {
        if (ts.length < 2 || !touchState || touchState.mode !== 'pinch') return;
        if (ev.cancelable) ev.preventDefault();
        var t1 = ts[0], t2 = ts[1];
        var factor = touchDist(t1, t2) / touchState.dist;
        var z1 = clamp(touchState.zoom * factor, 0.2, 3);
        var rect = stage.getBoundingClientRect();
        var mx = (t1.clientX + t2.clientX) / 2 - rect.left;
        var my = (t1.clientY + t2.clientY) / 2 - rect.top;
        state.zoom = Math.round(z1 * 1000) / 1000;
        state.pan.x = mx - touchState.wx * state.zoom;
        state.pan.y = my - touchState.wy * state.zoom;
        applyView();
        suppressMouseUntil = Date.now() + 500;
        return;
      }
      if (touchState.mode === 'pan' && ts.length === 1) {
        var dx = ts[0].clientX - touchState.startX, dy = ts[0].clientY - touchState.startY;
        if (!touchState.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
        if (!touchState.moved) {
          touchState.moved = true;
          stage.classList.add('panning');
          suppressMouseUntil = Date.now() + 500;
        }
        if (ev.cancelable) ev.preventDefault();
        state.pan.x = touchState.panX + dx;
        state.pan.y = touchState.panY + dy;
        applyView();
      }
    }, { passive: false });
    function endStageTouch(ev) {
      if (!touchState) return;
      var ts = ev.touches;
      var st = touchState;
      if (ts && ts.length === 1 && st.mode === 'pinch') {
        touchState = { mode: 'pan', startX: ts[0].clientX, startY: ts[0].clientY, panX: state.pan.x, panY: state.pan.y, moved: true, t0: Date.now() };
        suppressMouseUntil = Date.now() + 500;
        return;
      }
      if (ts && ts.length > 0) return;
      touchState = null;
      stage.classList.remove('panning');
      if (st.moved) {
        suppressMouseUntil = Date.now() + 400;
        if (ev.cancelable) ev.preventDefault();
        return;
      }
      if (st.mode === 'pan' && ev.type === 'touchend') {
        var t = ev.changedTouches && ev.changedTouches[0];
        if (!t) return;
        var onInteractive = ev.target && ev.target.closest && ev.target.closest('.mm-node, button, .mmv-info, #mmv-top, .mmv-lightbox');
        if (onInteractive) return;
        var now = Date.now();
        if (now - lastTap.t < 340 && Math.abs(t.clientX - lastTap.x) + Math.abs(t.clientY - lastTap.y) < 44) {
          zoomAt(t.clientX, t.clientY, state.zoom < 1.6 ? 1.7 : 1 / 1.7);
          lastTap.t = 0;
          suppressMouseUntil = Date.now() + 450;
        } else lastTap = { t: now, x: t.clientX, y: t.clientY };
      }
    }
    stage.addEventListener('touchend', endStageTouch, { passive: false });
    stage.addEventListener('touchcancel', function () { touchState = null; stage.classList.remove('panning'); }, { passive: true });

    stage.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      if (ev.ctrlKey || ev.metaKey) {
        var factor = clamp(Math.exp(-ev.deltaY * 0.0018), 0.7, 1.4);
        zoomAt(ev.clientX, ev.clientY, factor);
      } else {
        var dx = ev.deltaX, dy = ev.deltaY;
        if (ev.shiftKey && !dx) { dx = dy; dy = 0; }
        state.pan.x -= dx; state.pan.y -= dy;
        applyView();
      }
    }, { passive: false });

    /* 工具按钮 */
    $('mmv-expand').addEventListener('click', function () { setAllCollapsed(false); });
    $('mmv-collapse').addEventListener('click', function () { setAllCollapsed(true); });
    $('mmv-fit').addEventListener('click', function () { fitView(); });
    $('mmv-zo').addEventListener('click', function () { zoomAt(null, null, 1 / 1.2); });
    $('mmv-zi').addEventListener('click', function () { zoomAt(null, null, 1.2); });
    elZoomLabel.addEventListener('click', function () {
      var rect = stage.getBoundingClientRect();
      var cx = rect.width / 2, cy = rect.height / 2, z0 = state.zoom;
      state.pan.x = cx - (cx - state.pan.x) * (1 / z0);
      state.pan.y = cy - (cy - state.pan.y) * (1 / z0);
      state.zoom = 1;
      applyView();
    });
    elSelect.addEventListener('change', function () { openMap(elSelect.value, null); });

    /* 键盘 */
    document.addEventListener('keydown', function (ev) {
      var key = ev.key;
      if (key === 'Escape') {
        if (document.querySelector('.mmv-lightbox')) { closeLightbox(); return; }
        if (state.infoNodeId || state.selection) closeInfo();
        return;
      }
      if (ev.altKey && key === 'ArrowUp') { ev.preventDefault(); drillUp(); return; }
      if (ev.altKey && key === 'ArrowDown') {
        ev.preventDefault();
        var map = curMap(); var node = map && state.selection ? map.nodes[state.selection] : null;
        if (node && node.linkMapId) drillDown(node.linkMapId);
        else toast('请先选中带「下钻」标签的节点');
        return;
      }
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (key === '+' || key === '=') { ev.preventDefault(); zoomAt(null, null, 1.2); }
      else if (key === '-' || key === '_') { ev.preventDefault(); zoomAt(null, null, 1 / 1.2); }
      else if (key === '0') { ev.preventDefault(); fitView(); }
    });

    window.addEventListener('resize', function () { /* 保持当前视图，不强制重排 */ });

    /* 启动 */
    fillMapSelect();
    var start = curMap();
    if (start && start.rootId && ws.openNodeId && start.nodes[ws.openNodeId]) {
      openMap(start.id, ws.openNodeId);
    } else {
      render();
      fitView();
    }
  };
}
if (typeof window !== 'undefined') { window.createViewerRuntime = createViewerRuntime; }
