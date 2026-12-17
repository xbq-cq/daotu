/*!
 * 思图 · AI 对话面板 aipanel.js
 * 在「文件 → 设置 → AI 对话」配置 OpenAI 兼容接口（接口地址 / API Key / 模型）后，
 * 可围绕当前思维导图（或子导图 / 整个工作区）对话，获取总结、易错点、扩展建议，
 * 并可把 AI 返回的 Markdown 大纲 / JSON 自动生成一张新的思维导图。
 */
var AiPanel = (function () {
  'use strict';
  var state = {
    messages: [], // {role:'user'|'assistant', content, ts, error?}
    scope: 'current',
    busy: false,
    visible: false
  };
  var els = {};
  var fetcher = null;
  function getFetch() { return fetcher || (typeof fetch !== 'undefined' ? fetch.bind(window) : null); }
  function esc(s) { return Core.esc(s == null ? '' : s); }
  function clip(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '…' : s; }

  function chatUrl(endpoint) {
    var e = String(endpoint || '').trim() || 'https://api.deepseek.com/v1/chat/completions';
    if (/\/chat\/completions\/?$/i.test(e)) return e.replace(/\/$/, '');
    if (/\/(messages|responses)\/?$/i.test(e)) return e.replace(/\/$/, '');
    return e.replace(/\/+$/, '') + '/chat/completions';
  }
  function getApiCfg() {
    if (typeof App !== 'undefined' && App.getAiConfig) return App.getAiConfig();
    var ws = Store.workspace;
    var a = ws && ws.settings && ws.settings.ai || {};
    return { endpoint: a.endpoint || 'https://api.deepseek.com/v1/chat/completions', apiKey: a.apiKey || '', model: a.model || 'deepseek-chat' };
  }
  async function requestChat(messages, opts) {
    var cfg = Object.assign({}, getApiCfg(), opts || {});
    if (!cfg.apiKey) throw new Error('尚未配置 AI API Key：请打开「设置 → AI 对话」填写（支持 DeepSeek、硅基流动、阿里云百炼等 OpenAI 兼容接口）');
    var f = getFetch();
    if (!f) throw new Error('当前环境不支持网络请求');
    var url = chatUrl(cfg.endpoint);
    var body = { model: cfg.model || 'deepseek-chat', messages: messages, temperature: 0.4, stream: false };
    if (opts && opts.maxTokens) body.max_tokens = opts.maxTokens;
    var res;
    try {
      res = await f(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.apiKey },
        body: JSON.stringify(body)
      });
    } catch (e) {
      throw new Error('网络请求失败（可能是离线、接口地址错误，或服务商不允许浏览器跨域 CORS）：' + (e && e.message ? e.message : e));
    }
    var raw = await res.text();
    if (!res.ok) {
      var detail = raw.slice(0, 220);
      var hint = res.status === 401 || res.status === 403 ? '（API Key 无效或无权限）' : (res.status === 429 ? '（请求过于频繁或额度用尽）' : '');
      throw new Error('AI 接口返回 ' + res.status + hint + '：' + detail);
    }
    var json;
    try { json = JSON.parse(raw); } catch (e2) { throw new Error('AI 返回不是 JSON：' + raw.slice(0, 160)); }
    var content = '';
    if (json.choices && json.choices[0]) {
      var m = json.choices[0].message || json.choices[0].delta || {};
      content = typeof m.content === 'string' ? m.content : (Array.isArray(m.content) ? m.content.map(function (p) { return p.text || ''; }).join('') : (json.choices[0].text || ''));
    } else if (json.output && json.output.text) content = json.output.text;
    else if (typeof json.content === 'string') content = json.content;
    else if (json.message && typeof json.message.content === 'string') content = json.message.content;
    if (!content) content = '（AI 返回了空内容）';
    return String(content).trim();
  }
  async function testConnection(cfg) {
    try {
      var text = await requestChat([{ role: 'user', content: '请只回复 ok' }], Object.assign({ maxTokens: 8 }, cfg || {}));
      return '连接成功' + (text ? '（返回：' + clip(text.replace(/\s+/g, ' '), 24) + '）' : '');
    } catch (e) { throw e; }
  }

  /* ============================== 导图上下文 ============================== */
  function mapsForScope(scope) {
    var ws = Store.workspace, cur = Store.currentMap();
    if (!cur || !ws) return [];
    if (scope === 'all') return ws.maps.slice();
    if (scope === 'sub') {
      var out = [], seen = {}, queue = [cur.id];
      seen[cur.id] = 1; out.push(cur);
      while (queue.length) {
        var mid = queue.shift();
        ws.maps.forEach(function (m) {
          if (m.parentMapId === mid && !seen[m.id]) { seen[m.id] = 1; out.push(m); queue.push(m.id); }
        });
      }
      return out;
    }
    return [cur];
  }
  function buildContext(scope) {
    var maps = mapsForScope(scope || state.scope || 'current');
    var lines = [], budget = 14000, used = 0;
    function push(s) { if (used + s.length > budget) return false; lines.push(s); used += s.length; return true; }
    push('（以下是用户当前的思维导图内容，用缩进大纲表示；标有 ▦ 的是表格节点，📝备注 / 💬批注 为附加信息）');
    for (var mi = 0; mi < maps.length; mi++) {
      var m = maps[mi];
      var head = '\n## 《' + (m.title || '未命名导图') + '》' + (m.id === Store.currentMapId() ? '（当前导图）' : '');
      if (!push(head)) break;
      var idx = Core.nodeIndex(m), truncated = false;
      var stack = [];
      for (var oi = 0; oi < idx.order.length; oi++) {
        var id = idx.order[oi], n = m.nodes[id];
        if (!n) continue;
        var depth = idx.depthOf[id];
        var txt = String(n.text == null ? '' : n.text).replace(/\r/g, '').replace(/\n+/g, ' / ').trim();
        if (!txt && n.table) txt = '▦ 表格（' + n.table.rows + '×' + n.table.cols + '）';
        if (!txt) txt = '（空节点）';
        var line = new Array(depth + 1).join('  ') + '- ' + (n.table ? '▦ ' : '') + clip(txt, 90);
        if (!push(line)) { truncated = true; break; }
        if (n.note && String(n.note).trim()) { if (!push(new Array(depth + 2).join('  ') + '  - 📝备注：' + clip(String(n.note).replace(/\s+/g, ' '), 160))) { truncated = true; break; } }
        if (n.comments && n.comments.length) {
          var cl = n.comments.slice(0, 2).map(function (c) { return clip(String(c.text || '').replace(/\s+/g, ' '), 100); }).join(' / ');
          if (!push(new Array(depth + 2).join('  ') + '  - 💬批注：' + cl)) { truncated = true; break; }
        }
        if (n.table) {
          for (var r = 0; r < n.table.rows; r++) {
            var cells = [];
            for (var c = 0; c < n.table.cols; c++) { var cell = n.table.cells[r] && n.table.cells[r][c]; if (cell && typeof cell === 'object' && String(cell.text || '').trim()) cells.push(clip(String(cell.text).replace(/\s+/g, ' '), 36)); }
            if (cells.length && !push(new Array(depth + 2).join('  ') + '  - 表格行：' + cells.join(' | '))) { truncated = true; break; }
          }
          if (truncated) break;
        }
      }
      if (truncated) push('（内容较长，后续节点已省略）');
    }
    return lines.join('\n');
  }
  var SYSTEM_PROMPT = '你是「思图」思维导图的 AI 助手。请用简体中文回答，使用清晰的 Markdown（可包含标题、列表、粗体、表格、$公式$、```代码块```）。你可以围绕用户提供的思维导图大纲进行总结、解释、找出易错点、补充知识、给出学习/工作建议。' +
    '\n如果用户希望你生成一张新的思维导图，请直接输出 Markdown 大纲：第一行用 `# 导图标题`，其后各级节点用 Markdown 多级列表（`- ` 为第一层，缩进 2 个空格表示下一级），不要输出多余寒暄，程序会自动识别并生成导图。';

  /* ============================== 解析 AI 大纲为树 ============================== */
  function normTreeItem(it) {
    if (it == null) return null;
    if (typeof it === 'string') return { text: it.trim(), children: [] };
    var text = it.text != null ? it.text : (it.title != null ? it.title : (it.name != null ? it.name : (it.label != null ? it.label : '')));
    var kids = it.children || it.c || it.kids || it.sub || [];
    return { text: String(text == null ? '' : text).trim(), children: Array.isArray(kids) ? kids.map(normTreeItem).filter(Boolean) : [] };
  }
  function tryParseJsonOutline(text) {
    var src = String(text || '');
    var cand = null, m;
    var fence = /```(?:json|mmap|mindmap)?\s*\n?([\s\S]*?)```/i.exec(src);
    if (fence) cand = fence[1].trim();
    if (!cand) {
      var i = src.indexOf('{'), j = src.lastIndexOf('}');
      if (i >= 0 && j > i) cand = src.slice(i, j + 1);
      else {
        var a = src.indexOf('['), b = src.lastIndexOf(']');
        if (a >= 0 && b > a) cand = src.slice(a, b + 1);
      }
    }
    if (!cand) return null;
    try {
      var j = JSON.parse(cand);
      var title = '', tree = null;
      if (Array.isArray(j)) tree = { text: 'AI 生成的导图', children: j.map(normTreeItem).filter(Boolean) };
      else if (j && typeof j === 'object') {
        var root = j.root || j.tree || j.map || j;
        if (root && typeof root === 'object' && !Array.isArray(root) && (root.text != null || root.title != null || root.name != null || root.children || root.c)) {
          tree = normTreeItem(root);
          title = tree.text || j.title || '';
        }
      }
      if (tree && tree.children && tree.children.length) return { title: title || tree.text || 'AI 生成的导图', tree: tree };
    } catch (e) { /* not json */ }
    return null;
  }
  function parseOutlineToTree(text) {
    var raw = String(text || '').replace(/\r\n?/g, '\n');
    var j = tryParseJsonOutline(raw);
    if (j) return j;
    var lines = raw.split('\n');
    var rootText = '';
    var rootChildren = [];
    var stack = []; // stack[d] = node at depth d (1-based)
    var inFence = false, curHeadingDepth = 0;
    function addItem(depth, txt, isHeading) {
      depth = Math.max(1, Math.min(depth, 12));
      var node = { text: String(txt || '').trim(), children: [] };
      if (!node.text) return;
      if (isHeading) {
        if (!rootText && depth === 1 && !rootChildren.length) { rootText = node.text; curHeadingDepth = 0; stack = []; return; }
      }
      stack.length = Math.min(stack.length, depth);
      var parent = depth > 1 ? stack[depth - 1] : null;
      if (parent) parent.children.push(node);
      else rootChildren.push(node);
      stack[depth] = node;
      stack.length = depth + 1;
    }
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(/\u00a0/g, ' ');
      if (/^\s*```/.test(line)) { inFence = !inFence; continue; }
      if (inFence) continue;
      if (!line.trim()) continue;
      if (/^\s*(---+|\*\*\*+|___+)\s*$/.test(line)) continue;
      var mH = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
      if (mH) {
        var hl = mH[1].length;
        var htxt = mH[2].trim();
        if (!rootText && hl === 1) { rootText = htxt; curHeadingDepth = 0; stack = []; continue; }
        var hd = Math.max(1, hl - 1);
        addItem(hd, htxt, false);
        curHeadingDepth = hd;
        continue;
      }
      var mB = /^(\s*)(?:[-*+]|\d+[.)、])\s+(.+)$/.exec(line);
      if (mB) {
        var indent = mB[1].replace(/\t/g, '  ').length;
        var bd = (curHeadingDepth || 0) + 1 + Math.floor(indent / 2);
        addItem(bd, mB[2], false);
        continue;
      }
      /* 普通文本行：若还没有标题则作为标题；否则作为当前层的同级节点（仅当看起来像要点时） */
      if (!rootText && !rootChildren.length) { rootText = line.trim(); continue; }
      if (rootChildren.length && line.length <= 120) {
        var lead = line.match(/^\s*/)[0].length;
        addItem((curHeadingDepth || 0) + 1 + Math.floor(lead / 2), line.trim(), false);
      }
    }
    if (!rootText) rootText = 'AI 生成的导图';
    if (!rootChildren.length) return null;
    return { title: rootText, tree: { text: rootText, children: rootChildren } };
  }

  /* ============================== UI ============================== */
  function ensureDom() {
    if (els.root) return;
    var root = UI.el('div', { id: 'ai-panel', class: 'ai-panel', hidden: '1' });
    var head = UI.el('div', { class: 'ai-head' });
    head.appendChild(UI.el('span', { class: 'ai-title', html: UI.icon('ai', 16) + '<b>AI 助手</b>' }));
    var tools = UI.el('div', { class: 'ai-head-tools' });
    var bCfg = UI.el('button', { type: 'button', class: 'ai-icon-btn', id: 'ai-settings', title: '设置 AI 接口（API Key / 模型）', html: UI.icon('settings', 15) });
    bCfg.addEventListener('click', function () { App.openSettingsDialog('ai'); });
    var bClear = UI.el('button', { type: 'button', class: 'ai-icon-btn', id: 'ai-clear', title: '清空对话', html: UI.icon('trash', 15) });
    bClear.addEventListener('click', function () { state.messages = []; renderMessages(); });
    var bClose = UI.el('button', { type: 'button', class: 'ai-icon-btn', id: 'ai-close', title: '关闭 AI 面板', html: UI.icon('x', 16) });
    bClose.addEventListener('click', function () { close(); });
    tools.appendChild(bCfg); tools.appendChild(bClear); tools.appendChild(bClose);
    head.appendChild(tools);
    root.appendChild(head);

    var ctl = UI.el('div', { class: 'ai-ctl' });
    ctl.appendChild(UI.el('span', { class: 'ai-ctl-label', text: '对话范围' }));
    var sel = UI.el('select', { class: 'inp ai-scope', id: 'ai-scope' });
    [['current', '当前导图'], ['sub', '当前及下级子导图'], ['all', '整个工作区']].forEach(function (it) { sel.appendChild(UI.el('option', { value: it[0], text: it[1] })); });
    sel.addEventListener('change', function () { state.scope = sel.value; });
    ctl.appendChild(sel);
    var cfgHint = UI.el('span', { class: 'ai-cfg-hint', id: 'ai-cfg-hint' });
    ctl.appendChild(cfgHint);
    root.appendChild(ctl);

    var chips = UI.el('div', { class: 'ai-chips' });
    [['总结当前导图要点', '请总结当前导图的核心内容，列出关键要点。'], ['找出易错点 / 重点', '请基于当前导图列出易错点、重点和需要重点记忆的内容。'], ['给出扩展建议', '请指出当前导图还可以补充哪些节点或分支，给出建议。'], ['据此生成一张新导图', '请根据当前导图内容，帮我整理并生成一张结构清晰的复习思维导图，只输出 Markdown 大纲（第一行 # 标题）。']].forEach(function (it) {
      var b = UI.el('button', { type: 'button', class: 'ai-chip', text: it[0] });
      b.addEventListener('click', function () { sendText(it[1]); });
      chips.appendChild(b);
    });
    root.appendChild(chips);

    var msgs = UI.el('div', { class: 'ai-msgs', id: 'ai-msgs' });
    root.appendChild(msgs);

    var comp = UI.el('div', { class: 'ai-compose' });
    var ta = UI.el('textarea', { class: 'inp ai-input', id: 'ai-input', rows: 2, placeholder: '向 AI 提问，或让它生成导图…（Ctrl+Enter 发送）' });
    var bSend = UI.el('button', { type: 'button', class: 'btn primary ai-send', id: 'ai-send', text: '发送' });
    bSend.addEventListener('click', function () { sendText(ta.value); });
    ta.addEventListener('keydown', function (ev) {
      ev.stopPropagation();
      if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') { ev.preventDefault(); sendText(ta.value); }
    });
    comp.appendChild(ta); comp.appendChild(bSend);
    root.appendChild(comp);

    var resize = UI.el('div', { class: 'ai-resize', title: '拖动调整面板大小' });
    root.appendChild(resize);
    document.body.appendChild(root);
    els = { root: root, msgs: msgs, input: ta, send: bSend, scope: sel, hint: cfgHint };
    /* 拖动缩放面板（右下角） */
    resize.addEventListener('mousedown', function (ev) {
      ev.preventDefault();
      var r = root.getBoundingClientRect();
      var sx = ev.clientX, sy = ev.clientY, sw = r.width, sh = r.height;
      function mv(e) {
        var w = Math.max(300, Math.min(760, sw + (sx - e.clientX)));
        var h = Math.max(320, Math.min(window.innerHeight - 80, sh + (sy - e.clientY)));
        root.style.width = w + 'px'; root.style.height = h + 'px';
      }
      function up() { document.removeEventListener('mousemove', mv, true); document.removeEventListener('mouseup', up, true); }
      document.addEventListener('mousemove', mv, true); document.addEventListener('mouseup', up, true);
    });
    refreshConfig();
  }
  function refreshConfig() {
    if (!els.hint) return;
    var cfg = getApiCfg();
    if (!cfg.apiKey) els.hint.innerHTML = '⚠ 未配置 API Key · 点右上角 ⚙ 设置';
    else els.hint.textContent = '模型：' + cfg.model;
  }
  function renderMessages() {
    if (!els.msgs) return;
    UI.clear(els.msgs);
    if (!state.messages.length) {
      els.msgs.appendChild(UI.el('div', { class: 'ai-empty' }, [
        UI.el('div', { class: 'ai-empty-ic', html: UI.icon('ai', 28) }),
        UI.el('div', { text: '围绕思维导图提问：总结内容、生成易错点、扩展分支，或让 AI 生成一张新的思维导图。' }),
        UI.el('div', { class: 'ai-empty-sub', text: '使用前请先点击右上角 ⚙ 配置 AI 接口（支持 DeepSeek / 硅基流动 / 阿里云百炼等 OpenAI 兼容 API）。' })
      ]));
      return;
    }
    state.messages.forEach(function (m, idx) {
      var item = UI.el('div', { class: 'ai-msg ' + m.role + (m.error ? ' error' : '') });
      item.appendChild(UI.el('div', { class: 'ai-msg-role', text: m.role === 'user' ? '我' : 'AI' }));
      var body = UI.el('div', { class: 'ai-msg-body md-view' });
      if (m.role === 'assistant') body.innerHTML = Core.renderMarkdown(m.content || '');
      else body.textContent = m.content || '';
      item.appendChild(body);
      if (m.role === 'assistant' && !m.error) {
        var parsed = parseOutlineToTree(m.content || '');
        if (parsed) {
          var acts = UI.el('div', { class: 'ai-msg-acts' });
          var bMake = UI.el('button', { type: 'button', class: 'btn small primary ai-make-map', text: '用此回复生成思维导图' });
          bMake.addEventListener('click', function () {
            var newId = createMapFromOutline(m.content || '');
            if (newId) { bMake.textContent = '✓ 已生成导图'; bMake.disabled = true; }
          });
          acts.appendChild(bMake);
          item.appendChild(acts);
        }
      }
      els.msgs.appendChild(item);
    });
    els.msgs.scrollTop = els.msgs.scrollHeight;
  }
  function open() {
    ensureDom();
    state.visible = true;
    els.root.hidden = false;
    els.scope.value = state.scope;
    refreshConfig();
    renderMessages();
    setTimeout(function () { try { els.input.focus(); } catch (e) { /* ignore */ } }, 30);
  }
  function close() { state.visible = false; if (els.root) els.root.hidden = true; }
  function toggle() { if (state.visible) close(); else open(); }

  async function sendText(text) {
    var q = String(text == null ? '' : text).trim();
    if (!q || state.busy) return;
    if (!els.root) ensureDom();
    var cfg = getApiCfg();
    if (!cfg.apiKey) {
      state.messages.push({ role: 'user', content: q, ts: Date.now() });
      state.messages.push({ role: 'assistant', content: '还没有配置 AI API Key。请点击右上角 ⚙ 打开「设置 → AI 对话」，填写接口地址、API Key 和模型后保存（设置窗口里有免费 API 申请指引）。', ts: Date.now(), error: true });
      renderMessages();
      try { els.input.value = ''; } catch (e) { /* ignore */ }
      return;
    }
    state.messages.push({ role: 'user', content: q, ts: Date.now() });
    state.busy = true;
    if (els.send) { els.send.disabled = true; els.send.textContent = '思考中…'; }
    renderMessages();
    var pending = UI.el('div', { class: 'ai-msg assistant ai-pending' });
    pending.appendChild(UI.el('div', { class: 'ai-msg-role', text: 'AI' }));
    pending.appendChild(UI.el('div', { class: 'ai-msg-body', text: '正在思考…' }));
    els.msgs.appendChild(pending);
    els.msgs.scrollTop = els.msgs.scrollHeight;
    try {
      var ctx = buildContext(state.scope);
      var sys = SYSTEM_PROMPT + '\n\n' + ctx;
      var history = state.messages.filter(function (m) { return !m.error; }).slice(-9).slice(0, -1).map(function (m) { return { role: m.role, content: m.content }; });
      var payload = [{ role: 'system', content: sys }].concat(history).concat([{ role: 'user', content: q }]);
      var answer = await requestChat(payload);
      state.messages.push({ role: 'assistant', content: answer, ts: Date.now() });
      if (els.input) els.input.value = '';
    } catch (e) {
      state.messages.push({ role: 'assistant', content: '调用 AI 失败：' + (e && e.message ? e.message : String(e)), ts: Date.now(), error: true });
    } finally {
      state.busy = false;
      if (els.send) { els.send.disabled = false; els.send.textContent = '发送'; }
      renderMessages();
    }
  }
  /* 从 AI 回复文本创建新导图，返回新导图 id（失败返回 null） */
  function createMapFromOutline(text) {
    var parsed = parseOutlineToTree(text);
    if (!parsed || !parsed.tree || !parsed.tree.children || !parsed.tree.children.length) {
      if (typeof UI !== 'undefined') UI.toast('没有识别到可生成导图的大纲内容（需要 Markdown 列表 / 标题或 JSON 树）', 'warn', 2800);
      return null;
    }
    var ws = Store.workspace;
    var layout = (ws && ws.maps[0] && ws.maps[0].layout) || 'mindmap';
    var theme = (ws && ws.maps[0] && ws.maps[0].theme) || 'fresh';
    var newId = Store.createMapFromTree(parsed.title, parsed.tree, { layout: layout === 'custom' ? 'mindmap' : layout, theme: theme, spacing: 'standard' });
    if (!newId) { UI.toast('生成导图失败', 'error'); return null; }
    if (App.ui) { App.ui.viewMode = 'map'; document.body.classList.remove('view-outline', 'view-horiz', 'view-nested'); App.cancelPendingRel(); }
    App.openMap(newId);
    UI.toast('已根据 AI 回复生成新导图《' + clip(parsed.title, 20) + '》', 'success', 3000);
    return newId;
  }

  function setFetcher(fn) { fetcher = fn || null; }
  return {
    open: open, close: close, toggle: toggle, sendText: sendText, requestChat: requestChat, testConnection: testConnection,
    buildContext: buildContext, parseOutlineToTree: parseOutlineToTree, createMapFromOutline: createMapFromOutline,
    refreshConfig: refreshConfig, setFetcher: setFetcher,
    _state: state, isOpen: function () { return state.visible; }
  };
})();
if (typeof window !== 'undefined') window.AiPanel = AiPanel;
