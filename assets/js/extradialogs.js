/*!
 * 思图 · 扩展对话框 extradialogs.js
 *  - 查找与替换（范围：当前导图 / 当前及全部下级子导图 / 整个工作区·笔记本）
 *  - 设置（AI 对话配置 / OCR 图片文字识别配置，含免费 API 申请指引）
 *  - 超链接 / 链接到节点（统一入口：外部网址、搜索选择任意导图的节点、复制/粘贴节点链接）
 */
(function () {
  'use strict';
  var App = window.App = window.App || {};

  function esc(s) { return Core.esc(s == null ? '' : s); }
  function labelText(n) {
    var t = String(n && n.text != null ? n.text : '').replace(/\s+/g, ' ').trim();
    if (!t) t = n && n.table ? '▦ 表格（' + n.table.rows + '×' + n.table.cols + '）' : '（空节点）';
    return t;
  }
  function clip(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '…' : s; }

  /* ============================== 查找与替换 ============================== */
  App.openReplaceDialog = function () {
    if (App.ui && App.ui.editing) App.commitActiveEdit();
    var ws = Store.workspace, cur = Store.currentMap();
    if (!ws || !cur) return;
    var st = { scope: 'current', caseSensitive: false, fields: { text: true, table: true, note: true, comments: true } };
    var body = UI.el('div', { class: 'rep-dialog' });
    body.appendChild(UI.el('div', { class: 'small-note', style: { marginBottom: '10px' }, text: '在节点文字、表格单元格、备注、批注中批量替换文本。整个替换作为一次操作，可用 Ctrl+Z 撤销。' }));

    var fRow = UI.el('div', { class: 'form-row' });
    fRow.appendChild(UI.el('label', { text: '查找内容' }));
    var inpFind = UI.el('input', { class: 'inp', id: 'rep-find', type: 'text', placeholder: '要查找的文字…', autocomplete: 'off' });
    fRow.appendChild(inpFind);
    body.appendChild(fRow);

    var rRow = UI.el('div', { class: 'form-row' });
    rRow.appendChild(UI.el('label', { text: '替换为' }));
    var inpRep = UI.el('input', { class: 'inp', id: 'rep-repl', type: 'text', placeholder: '替换成的文字（留空 = 删除）', autocomplete: 'off' });
    rRow.appendChild(inpRep);
    body.appendChild(rRow);

    var sRow = UI.el('div', { class: 'form-row' });
    sRow.appendChild(UI.el('label', { text: '替换范围' }));
    var selScope = UI.el('select', { class: 'inp', id: 'rep-scope' });
    [
      ['current', '当前导图 ——《' + cur.title + '》'],
      ['sub', '当前导图及全部下级子导图（当前 + 下钻关联的全部子导图）'],
      ['all', '整个工作区（所属笔记本，全部 ' + ws.maps.length + ' 张导图）']
    ].forEach(function (it) { selScope.appendChild(UI.el('option', { value: it[0], text: it[1] })); });
    sRow.appendChild(selScope);
    body.appendChild(sRow);

    var cRow = UI.el('div', { class: 'form-row' });
    cRow.appendChild(UI.el('label', { text: '选项' }));
    var opts = UI.el('div', { class: 'rep-opts' });
    var chkCase = UI.el('input', { type: 'checkbox', id: 'rep-case' });
    var labCase = UI.el('label', { class: 'check-row', style: { margin: '0' } });
    labCase.appendChild(chkCase); labCase.appendChild(UI.el('span', { text: '区分大小写' }));
    opts.appendChild(labCase);
    cRow.appendChild(opts);
    body.appendChild(cRow);

    var fldRow = UI.el('div', { class: 'form-row' });
    fldRow.appendChild(UI.el('label', { text: '替换内容' }));
    var fldBox = UI.el('div', { class: 'rep-opts', id: 'rep-fields' });
    [['text', '节点文字'], ['table', '表格单元格'], ['note', '备注'], ['comments', '批注']].forEach(function (it) {
      var lab = UI.el('label', { class: 'check-row', style: { margin: '0' } });
      var ck = UI.el('input', { type: 'checkbox', value: it[0], checked: true });
      ck.addEventListener('change', function () { st.fields[it[0]] = ck.checked; });
      lab.appendChild(ck); lab.appendChild(UI.el('span', { text: it[1] }));
      fldBox.appendChild(lab);
    });
    fldRow.appendChild(fldBox);
    body.appendChild(fldRow);

    var resBox = UI.el('div', { class: 'rep-result', id: 'rep-result', hidden: true });
    body.appendChild(resBox);

    var api = UI.modal({
      title: '查找与替换', width: 600, body: body, maskClose: true, resizable: true,
      buttons: [
        { text: '关闭', onClick: function (a) { a.close(); } },
        { text: '全部替换', kind: 'primary', onClick: function (a) {
            var find = inpFind.value;
            if (!find) { UI.toast('请输入要查找的内容', 'warn'); try { inpFind.focus(); } catch (e) { /* ignore */ } return; }
            var rep = inpRep.value;
            var fields = {};
            Array.prototype.forEach.call(fldBox.querySelectorAll('input[type="checkbox"]'), function (c) { fields[c.value] = c.checked; });
            var scope = selScope.value;
            resBox.hidden = false;
            UI.clear(resBox);
            resBox.appendChild(UI.el('div', { text: '正在替换…' }));
            setTimeout(function () {
              var res = Store.replaceText(scope, find, rep, { caseSensitive: chkCase.checked, text: fields.text, table: fields.table, note: fields.note, comments: fields.comments });
              UI.clear(resBox);
              resBox.hidden = false;
              if (!res.ok) {
                resBox.appendChild(UI.el('div', { class: 'rep-none', text: '没有找到「' + find + '」，未做任何修改。' }));
                UI.toast('没有找到匹配内容', 'warn', 2000);
              } else {
                resBox.appendChild(UI.el('div', { class: 'rep-ok', text: '✓ 已替换 ' + res.count + ' 处，涉及 ' + res.nodes + ' 个节点、' + res.maps.length + ' 张导图（Ctrl+Z 可撤销）。' }));
                UI.toast('已替换 ' + res.count + ' 处（Ctrl+Z 可撤销）', 'success', 2600);
              }
              App.refresh();
            }, 30);
          } }
      ]
    });
    setTimeout(function () { try { inpFind.focus(); } catch (e) { /* ignore */ } }, 30);
    return api;
  };

  /* ============================== 设置（AI / OCR） ============================== */
  function defaultAi() { return { endpoint: 'https://api.deepseek.com/v1/chat/completions', apiKey: '', model: 'deepseek-chat' }; }
  function defaultOcr() { return { provider: 'ocrspace', apiKey: '', endpoint: '', language: 'chs' }; }
  App.getAiConfig = function () {
    var ws = Store.workspace;
    var a = ws && ws.settings && ws.settings.ai;
    if (!a || typeof a !== 'object') return defaultAi();
    return {
      endpoint: String(a.endpoint || '').trim() || defaultAi().endpoint,
      apiKey: String(a.apiKey || '').trim(),
      model: String(a.model || '').trim() || 'deepseek-chat'
    };
  };
  App.getOcrConfig = function () {
    var ws = Store.workspace;
    var c = ws && ws.settings && ws.settings.ocr;
    if (!c || typeof c !== 'object') return defaultOcr();
    return {
      provider: c.provider === 'custom' ? 'custom' : 'ocrspace',
      apiKey: String(c.apiKey || '').trim(),
      endpoint: String(c.endpoint || '').trim(),
      language: String(c.language || 'chs').trim() || 'chs'
    };
  };

  App.openSettingsDialog = function (initialTab) {
    if (App.ui && App.ui.editing) App.commitActiveEdit();
    if (!Store.workspace) return;
    var ws = Store.workspace;
    if (!ws.settings) ws.settings = {};
    var curAi = App.getAiConfig();
    var curOcr = App.getOcrConfig();
    var st = { tab: initialTab === 'ocr' ? 'ocr' : 'ai' };
    var body = UI.el('div', { class: 'settings-dialog' });
    var tabsRow = UI.el('div', { class: 'settings-tabs' });
    var content = UI.el('div', { class: 'settings-content' });
    body.appendChild(tabsRow); body.appendChild(content);
    var api = null;

    function tabBtn(id, label) {
      var b = UI.el('button', { type: 'button', class: 'settings-tab' + (st.tab === id ? ' active' : ''), text: label, 'data-tab': id });
      b.addEventListener('click', function () { st.tab = id; render(); });
      return b;
    }
    function fieldRow(label, control, hint) {
      var row = UI.el('div', { class: 'form-row' });
      row.appendChild(UI.el('label', { text: label }));
      var box = UI.el('div', { class: 'settings-field' });
      box.appendChild(control);
      if (hint) box.appendChild(UI.el('div', { class: 'small-note', style: { marginTop: '4px' }, text: hint }));
      row.appendChild(box);
      return row;
    }
    function render() {
      UI.clear(tabsRow); UI.clear(content);
      tabsRow.appendChild(tabBtn('ai', 'AI 对话（大模型接口）'));
      tabsRow.appendChild(tabBtn('ocr', 'OCR 图片文字识别'));
      if (st.tab === 'ai') {
        content.appendChild(UI.el('div', { class: 'settings-intro', html: '<b>用途：</b>配置后可在「AI 对话」面板中围绕导图提问、总结、扩展节点，并让 AI 生成思维导图。接口兼容 OpenAI Chat Completions 格式。' }));
        var eInp = UI.el('input', { class: 'inp', id: 'set-ai-endpoint', type: 'text', value: curAi.endpoint, placeholder: 'https://api.deepseek.com/v1/chat/completions', autocomplete: 'off' });
        content.appendChild(fieldRow('接口地址', eInp, 'OpenAI 兼容地址；填到 /v1 也可以，会自动补 /chat/completions。'));
        var kInp = UI.el('input', { class: 'inp', id: 'set-ai-key', type: 'password', value: curAi.apiKey, placeholder: 'sk-…', autocomplete: 'off' });
        content.appendChild(fieldRow('API Key', kInp, '只保存在当前浏览器本机的工作区中，不会上传到其它服务器（导出 .mmap 时会随工程保存，分享前请留意）。'));
        var mInp = UI.el('input', { class: 'inp', id: 'set-ai-model', type: 'text', value: curAi.model, placeholder: 'deepseek-chat', autocomplete: 'off' });
        content.appendChild(fieldRow('模型', mInp, '例如 deepseek-chat、Qwen/Qwen2.5-7B-Instruct 等，以服务商文档为准。'));
        var testRow = UI.el('div', { class: 'settings-actions' });
        var bTest = UI.el('button', { type: 'button', class: 'btn small', id: 'set-ai-test', text: '测试连接' });
        var testOut = UI.el('span', { class: 'small-note', id: 'set-ai-test-out', style: { margin: '0 0 0 8px' } });
        bTest.addEventListener('click', function () {
          var cfg = { endpoint: eInp.value.trim(), apiKey: kInp.value.trim(), model: mInp.value.trim() || 'deepseek-chat' };
          if (!cfg.apiKey) { testOut.textContent = '请先填写 API Key'; return; }
          testOut.textContent = '正在连接…';
          bTest.disabled = true;
          AiPanel.testConnection(cfg).then(function (msg) {
            testOut.textContent = '✓ ' + msg;
            bTest.disabled = false;
          }).catch(function (err) {
            testOut.textContent = '✗ ' + (err && err.message ? err.message : String(err));
            bTest.disabled = false;
          });
        });
        testRow.appendChild(bTest); testRow.appendChild(testOut);
        content.appendChild(testRow);
        content.appendChild(UI.el('div', { class: 'settings-guide', html:
          '<b>去哪里申请免费的 API Key？</b><br>' +
          '• <b>DeepSeek 开放平台</b>：<code>platform.deepseek.com</code> → 注册 → API keys → 创建；新账号通常有赠送额度，接口地址 <code>https://api.deepseek.com/v1/chat/completions</code>，模型 <code>deepseek-chat</code>。<br>' +
          '• <b>硅基流动 SiliconFlow</b>：<code>siliconflow.cn</code> → 控制台 → API 密钥；有免费/低价模型（如 Qwen 系列），接口地址 <code>https://api.siliconflow.cn/v1/chat/completions</code>。<br>' +
          '• <b>阿里云百炼</b>：<code>bailian.console.aliyun.com</code> → API-KEY；新用户有免费额度，兼容 OpenAI 接口地址 <code>https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions</code>。<br>' +
          '• 若浏览器直接访问接口提示跨域（CORS）或网络失败：请换支持浏览器跨域的服务商，或在本机用一个小代理转发后把接口地址指向代理。' }));
      } else {
        content.appendChild(UI.el('div', { class: 'settings-intro', html: '<b>用途：</b>搜索时识别附件图片 / 节点图片中的文字（OCR），命中后显示在搜索结果列表中；未配置时图片不参与文字搜索。' }));
        var pSel = UI.el('select', { class: 'inp', id: 'set-ocr-provider' });
        [['ocrspace', 'OCR.Space（免费 Key，推荐，简单）'], ['custom', '自定义 OCR 接口（兼容常见 REST JSON 返回）']].forEach(function (it) {
          var op = UI.el('option', { value: it[0], text: it[1] });
          if (curOcr.provider === it[0]) op.selected = true;
          pSel.appendChild(op);
        });
        content.appendChild(fieldRow('服务商', pSel, 'OCR.Space 每月免费 25,000 次；勾选后填写 Key 即可。'));
        var okInp = UI.el('input', { class: 'inp', id: 'set-ocr-key', type: 'password', value: curOcr.apiKey, placeholder: 'OCR API Key / Token', autocomplete: 'off' });
        content.appendChild(fieldRow('API Key', okInp, 'OCR.Space：在 ocr.space/ocrapi 注册后进入 Free API Key 页面获取；每月 25,000 次免费调用。'));
        var oeInp = UI.el('input', { class: 'inp', id: 'set-ocr-endpoint', type: 'text', value: curOcr.endpoint, placeholder: curOcr.provider === 'custom' ? 'https://your-ocr-api.example.com/ocr' : '留空使用 https://api.ocr.space/parse/image', autocomplete: 'off' });
        content.appendChild(fieldRow('接口地址', oeInp, 'OCR.Space 可留空；自定义接口必填。'));
        var lSel = UI.el('select', { class: 'inp', id: 'set-ocr-lang' });
        [['chs', '简体中文 chs'], ['cht', '繁体中文 cht'], ['eng', '英文 eng'], ['jpn', '日文 jpn'], ['kor', '韩文 kor']].forEach(function (it) {
          var op = UI.el('option', { value: it[0], text: it[1] });
          if (curOcr.language === it[0]) op.selected = true;
          lSel.appendChild(op);
        });
        content.appendChild(fieldRow('识别语言', lSel));
        content.appendChild(UI.el('div', { class: 'settings-guide', html:
          '<b>免费 OCR API 申请步骤（OCR.Space）：</b><br>' +
          '1. 浏览器打开 <code>https://ocr.space/ocrapi</code>（或 <code>ocr.space</code>）→ 点击 <b>Sign up / Register</b> 注册账号；<br>' +
          '2. 登录后进入 <b>API Key</b> 页面（<code>https://ocr.space/ocrapi/freekey</code>），复制 <b>Free API Key</b>；<br>' +
          '3. 回到这里粘贴 Key → 保存；再到搜索框输入关键词，即可搜索图片里的文字。<br>' +
          '<br><b>自定义 OCR 接口约定：</b>POST JSON <code>{ image: "data:image/...;base64,...", language: "chs" }</code>，请求头带 <code>Authorization: Bearer &lt;API Key&gt;</code>；返回 JSON 可为 <code>{text:"..."}</code>、<code>{result:"..."}</code>、<code>{result:{text:"..."}}</code>、<code>{data:{text:"..."}}</code>、<code>{words_result:[{words:"..."}]}</code> 或直接纯文本。可对接百度智能云 / 腾讯云 / 有道智云的通用 OCR（百度、有道均有免费额度，通常需在本地/云函数包一层解决签名与跨域）。' }));
      }
    }
    render();
    api = UI.modal({
      title: '设置', width: 660, body: body, maskClose: true, resizable: true,
      buttons: [
        { text: '取消', onClick: function (a) { a.close(); } },
        { text: '保存设置', kind: 'primary', onClick: function (a) { doSave(a); } }
      ]
    });
    function doSave(modalApi) {
      var aiCfg = App.getAiConfig(), ocrCfg = App.getOcrConfig();
      var aiE = document.getElementById('set-ai-endpoint'), aiK = document.getElementById('set-ai-key'), aiM = document.getElementById('set-ai-model');
      var ocrP = document.getElementById('set-ocr-provider'), ocrK = document.getElementById('set-ocr-key'), ocrE = document.getElementById('set-ocr-endpoint'), ocrL = document.getElementById('set-ocr-lang');
      if (aiE) { aiCfg.endpoint = aiE.value.trim() || defaultAi().endpoint; aiCfg.apiKey = aiK.value.trim(); aiCfg.model = aiM.value.trim() || 'deepseek-chat'; }
      if (ocrP) { ocrCfg.provider = ocrP.value === 'custom' ? 'custom' : 'ocrspace'; ocrCfg.apiKey = ocrK.value.trim(); ocrCfg.endpoint = ocrE.value.trim(); ocrCfg.language = ocrL.value || 'chs'; }
      Store.mutate('修改设置', function (w) {
        if (!w.settings || typeof w.settings !== 'object') w.settings = {};
        w.settings.ai = aiCfg;
        w.settings.ocr = ocrCfg;
        return true;
      });
      UI.toast('设置已保存' + (ocrCfg.apiKey ? '：搜索时将启用图片 OCR' : ''), 'success', 2200);
      if (modalApi && modalApi.close) modalApi.close();
      if (typeof AiPanel !== 'undefined' && AiPanel.refreshConfig) AiPanel.refreshConfig();
    }
    return api;
  };

  /* ============================== 节点链接 URI / 复制 ============================== */
  App.copyNodeLink = function (nodeId, mapId) {
    var mid = mapId || Store.currentMapId();
    var map = Store.mapById(mid);
    if (!map || !map.nodes[nodeId]) { UI.toast('节点不存在，无法复制链接', 'warn'); return ''; }
    var uri = Store.nodeLinkUri(mid, nodeId);
    if (App.ui) App.ui.lastCopiedLink = uri;
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = uri;
        ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
        document.body.appendChild(ta);
        ta.focus(); ta.select();
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        document.body.removeChild(ta);
        UI.toast(ok ? ('已复制节点链接：' + uri) : ('节点链接：' + uri + '（请手动复制）'), ok ? 'success' : 'info', 3000);
      } catch (e2) { UI.toast('节点链接：' + uri, 'info', 3000); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(uri).then(function () {
        UI.toast('已复制节点链接：' + uri + '（粘贴到任意节点的超链接输入框即可跳转到这里）', 'success', 3400);
      }).catch(fallback);
    } else fallback();
    return uri;
  };

  /* ============================== 超链接 / 链接到节点 统一对话框 ============================== */
  App.openHyperlinkDialog = function (nodeId) {
    if (App.ui && App.ui.editing) App.commitActiveEdit();
    var map = Store.currentMap();
    var id = nodeId || App.primaryId();
    if (!map || !id || !map.nodes[id]) { UI.toast('请先选中一个节点', 'warn'); return; }
    var node = map.nodes[id];
    var content = UI.el('div', { class: 'hl-dialog' });
    var searchQ = '';
    var api = UI.modal({
      title: '超链接 / 链接到节点', width: 680, height: '82vh', body: content, maskClose: true, resizable: true,
      buttons: [{ text: '完成', kind: 'primary', onClick: function (a) { a.close(); } }]
    });
    function targetNodeInfo() {
      var nm = Store.mapById(Store.currentMapId());
      if (!nm) return null;
      var nn = nm.nodes[id];
      if (!nn) return null;
      return { map: nm, node: nn };
    }
    function setNodeLink(targetMapId, targetNodeId) {
      var res = Store.setNodeLinkNode(map.id, id, targetNodeId, targetMapId === map.id ? null : targetMapId);
      if (!res.ok) { UI.toast(res.message || '设置节点链接失败', 'warn'); return false; }
      var tm = Store.mapById(targetMapId);
      UI.toast(targetMapId === map.id ? '已设置节点内链，点击节点上的 ↪ 图标即可跳转' : '已设置跨导图内链 → 《' + (tm ? tm.title : '其它导图') + '》，点击 ↪ 图标即可跳转', 'success', 2600);
      App.refresh();
      return true;
    }
    function unlinkNode() {
      Store.setNodeLinkNode(map.id, id, null);
      App.refresh();
      UI.toast('已解除节点内链');
    }
    function saveExternal(v) {
      v = String(v == null ? '' : v).trim();
      var info = targetNodeInfo();
      if (!info) return;
      if (!v) {
        if (info.node.hyperlink) { Store.updateNode(info.map.id, id, { hyperlink: null }, '清除超链接'); App.refresh(); }
        return;
      }
      var parsed = Store.parseNodeLinkUri(v);
      if (parsed) {
        var pm = Store.mapById(parsed.mapId);
        if (pm && pm.nodes[parsed.nodeId]) {
          if (info.node.hyperlink) Store.updateNode(info.map.id, id, { hyperlink: null }, '清除外部超链接');
          setNodeLink(parsed.mapId, parsed.nodeId);
          return;
        }
        UI.toast('节点链接指向的导图或节点已不存在', 'warn', 2400);
        return;
      }
      if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(v)) v = 'https://' + v;
      Store.updateNode(info.map.id, id, { hyperlink: v }, '修改超链接');
      App.refresh();
      UI.toast('已保存外部超链接', 'success', 1800);
    }
    function render() {
      var info = targetNodeInfo();
      if (!info) { api.close(); return; }
      var curMap = info.map, curNode = info.node;
      var curLink = curNode.linkNodeId ? Store.resolveNodeLink(curMap, curNode) : null;
      UI.clear(content);
      content.appendChild(UI.el('div', { class: 'hl-node-line' }, [
        UI.el('b', { text: '当前节点：' }),
        document.createTextNode(clip(labelText(curNode), 46))
      ]));

      /* 外部网址 */
      var secUrl = UI.el('div', { class: 'hl-sec' });
      secUrl.appendChild(UI.el('div', { class: 'hl-sec-title', html: UI.icon('link', 15) + ' 外部超链接（网址）' }));
      var urlRow = UI.el('div', { class: 'hl-row' });
      var inpUrl = UI.el('input', { class: 'inp', id: 'hl-url', type: 'text', value: curNode.hyperlink || '', placeholder: 'https://… 或粘贴节点链接 mmap://node/…', autocomplete: 'off' });
      urlRow.appendChild(inpUrl);
      var bSave = UI.el('button', { class: 'btn small primary', type: 'button', id: 'hl-save-url', text: '保存' });
      bSave.addEventListener('click', function () { saveExternal(inpUrl.value); render(); });
      urlRow.appendChild(bSave);
      if (curNode.hyperlink) {
        var bOpen = UI.el('button', { class: 'btn small', type: 'button', text: '打开' });
        bOpen.addEventListener('click', function () { window.open(curNode.hyperlink, '_blank', 'noopener'); });
        urlRow.appendChild(bOpen);
        var bClr = UI.el('button', { class: 'btn small', type: 'button', text: '清除' });
        bClr.addEventListener('click', function () { saveExternal(''); render(); });
        urlRow.appendChild(bClr);
      }
      secUrl.appendChild(urlRow);
      secUrl.appendChild(UI.el('div', { class: 'small-note', style: { marginTop: '5px' }, text: '提示：粘贴「节点链接」（右键任意节点 →「复制节点链接」，格式 mmap://node/导图Id/节点Id）后点保存，会自动变成节点内链并跳到目标节点，无需在下拉里翻找。按 Enter 也可保存。' }));
      inpUrl.addEventListener('keydown', function (ev) { ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); saveExternal(inpUrl.value); render(); } });
      content.appendChild(secUrl);

      /* 节点内链 */
      var secNode = UI.el('div', { class: 'hl-sec' });
      secNode.appendChild(UI.el('div', { class: 'hl-sec-title', html: UI.icon('drillDown', 15) + ' 链接到节点（本导图或其它导图，支持表格节点）' }));
      if (curLink) {
        var linkLine = UI.el('div', { class: 'hl-cur' });
        linkLine.appendChild(UI.el('span', { class: 'hl-cur-txt', text: '当前内链：' + (curLink.mapId !== curMap.id ? '《' + curLink.mapTitle + '》 › ' : '') + clip(labelText(curLink.node), 34) }));
        var bJump = UI.el('button', { class: 'btn small primary', type: 'button', text: '跳转' });
        bJump.addEventListener('click', function () { api.close(); App.jumpToNode(curLink.nodeId, curLink.mapId); });
        var bUn = UI.el('button', { class: 'btn small', type: 'button', text: '解除' });
        bUn.addEventListener('click', function () { unlinkNode(); render(); });
        linkLine.appendChild(bJump); linkLine.appendChild(bUn);
        secNode.appendChild(linkLine);
      } else {
        secNode.appendChild(UI.el('div', { class: 'small-note', style: { marginBottom: '7px' }, text: '当前没有节点内链。可在下方搜索并点击任意导图的节点来建立链接。' }));
      }
      var sRow = UI.el('div', { class: 'hl-row' });
      var inpQ = UI.el('input', { class: 'inp', id: 'hl-search', type: 'text', value: searchQ, placeholder: '搜索节点文字 / 导图名（跨全部导图，如：存货、固定资产）…', autocomplete: 'off' });
      var bPick = UI.el('button', { class: 'btn small', type: 'button', title: '关闭弹窗后在画布上点击目标节点（当前导图）', text: '画布点选' });
      bPick.addEventListener('click', function () { api.close(); App.cancelPendingRel(); App.startNodeLinkFlow && App.startNodeLinkFlow(id); });
      sRow.appendChild(inpQ); sRow.appendChild(bPick);
      secNode.appendChild(sRow);
      var listBox = UI.el('div', { class: 'hl-list', id: 'hl-list' });
      function buildList() {
        UI.clear(listBox);
        var q = String(inpQ.value || '').trim().toLowerCase();
        var ws = Store.workspace;
        var items = [];
        var ordered = [curMap].concat(ws.maps.filter(function (m) { return m.id !== curMap.id; }));
        ordered.forEach(function (m) {
          if (!m || !m.nodes) return;
          var idx = Core.nodeIndex(m);
          idx.flat.forEach(function (f) {
            if (m.id === curMap.id && f.id === id) return;
            var n = m.nodes[f.id]; if (!n) return;
            var txt = labelText(n);
            if (q && txt.toLowerCase().indexOf(q) < 0 && String(m.title || '').toLowerCase().indexOf(q) < 0) return;
            items.push({ mapId: m.id, mapTitle: m.title, nodeId: f.id, text: txt, depth: f.depth, isTable: !!n.table, same: m.id === curMap.id, current: !!(curLink && curLink.mapId === m.id && curLink.nodeId === f.id) });
          });
        });
        /* 当前导图优先；限制 120 条 */
        var limit = 120;
        var shown = items.slice(0, limit);
        if (!shown.length) {
          listBox.appendChild(UI.el('div', { class: 'hl-empty', text: q ? '没有找到匹配的节点，换个关键词试试。' : '暂无可选节点。' }));
          return;
        }
        shown.forEach(function (it) {
          var row = UI.el('button', { type: 'button', class: 'hl-item' + (it.current ? ' current' : ''), 'data-map': it.mapId, 'data-node': it.nodeId, title: it.mapTitle + ' › ' + it.text });
          row.appendChild(UI.el('span', { class: 'hl-map', text: it.mapTitle || '导图' }));
          var nm = UI.el('span', { class: 'hl-name', text: (it.depth ? new Array(Math.min(it.depth, 5) + 1).join('　') + '↳ ' : '') + (it.isTable ? '▦ ' : '') + clip(it.text, 52) });
          row.appendChild(nm);
          if (it.current) row.appendChild(UI.el('span', { class: 'hl-cur-tag', text: '当前' }));
          row.addEventListener('click', function () {
            if (setNodeLink(it.mapId, it.nodeId)) render();
          });
          listBox.appendChild(row);
        });
        if (items.length > limit) listBox.appendChild(UI.el('div', { class: 'hl-empty', text: '共 ' + items.length + ' 个结果，仅显示前 ' + limit + ' 个，请输入更精确的关键词。' }));
      }
      inpQ.addEventListener('input', buildList);
      inpQ.addEventListener('keydown', function (ev) { ev.stopPropagation(); });
      secNode.appendChild(listBox);
      content.appendChild(secNode);

      /* 复制本节点链接 */
      var secCopy = UI.el('div', { class: 'hl-sec hl-sec-copy' });
      var bCopy = UI.el('button', { class: 'btn small', type: 'button', id: 'hl-copy-node', html: UI.icon('copy', 14) + '<span>复制本节点的链接（可粘贴到别处）</span>' });
      bCopy.addEventListener('click', function () { App.copyNodeLink(id, curMap.id); });
      secCopy.appendChild(bCopy);
      secCopy.appendChild(UI.el('div', { class: 'small-note', style: { marginTop: '5px' }, text: '像 OneNote 的「复制指向段落的链接」：复制后到另一个节点的「超链接」输入框粘贴并保存，即可得到指向本节点的跳转链接（支持跨导图）。' }));
      content.appendChild(secCopy);
      buildList();
      setTimeout(function () { try { if (document.getElementById('hl-search') === inpQ) inpQ.focus(); } catch (e) { /* ignore */ } }, 0);
    }
    render();
    return api;
  };
})();
