/* 交互场景测试 9：第四轮增强
   跨导图内链保存后不丢失 + 画布点选表格节点 · 自定义调色盘（点击色块/应用按钮即生效）·
   批注编辑框放大 · Markdown/文本附件不乱码 + 本机打开助手调用 · 节点紧凑模式 · 横向视图 · Word OLE 结构 */
const path = require('path');
const fs = require('fs');
const { launch, sleep } = require('./cdp');
const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(ROOT, 'tools/shots');

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } }
function sec(t) { console.log('\n== ' + t + ' =='); }

(async () => {
  const b = await launch({ width: 1440, height: 900 });
  const page = await b.newPage();
  const url = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');
  try {
    await page.goto(url, true);
    await sleep(700);
    fs.mkdirSync(SHOTS, { recursive: true });
    const rectOfExpr = (expr) => page.eval(`(function(){var e=${expr}; if(!e) return null; e.scrollIntoView&&e.scrollIntoView({block:'center'}); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,left:r.left,top:r.top,w:r.width,h:r.height};})()`);

    /* ============ 1. 跨导图内链：保存/规范化不丢失；表格节点可作为目标 ============ */
    sec('1. 跨导图节点内链（含表格节点）');
    await page.eval(`App.openMap('m_ch1')`); await sleep(450);
    await page.eval(`App.setSelection(['c1_goal'])`); await sleep(350);
    const optTable = await page.eval(`Array.from(document.querySelectorAll('#insp-body .drill-card select option')).some(function(o){return o.value==='m_ch2|c2_table' && o.textContent.indexOf('▦')>=0;})`);
    ok(optTable, '跨导图内链下拉里表格节点有明确标签（▦ 表格节点（行×列）），不再是空节点');
    await page.eval(`(function(){var s=document.querySelectorAll('#insp-body .drill-card select')[0]; s.value='m_ch2|c2_table'; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(400);
    const norm = await page.eval(`(function(){var ws=Store._normalizeWorkspace(JSON.parse(JSON.stringify(Store.workspace))); var n=ws.maps.filter(function(m){return m.id==='m_ch1';})[0].nodes['c1_goal']; return JSON.stringify({id:n.linkNodeId,map:n.linkNodeMapId});})()`);
    const nj = JSON.parse(norm);
    ok(nj.id === 'c2_table' && nj.map === 'm_ch2', '规范化（重新加载/导入时执行）后跨导图内链仍保留：' + norm);
    await page.eval(`Store.setNodeLinkNode('m_ch1','c1_goal',null);`);

    await page.eval(`App.openMap('m_ch2')`); await sleep(450);
    await page.eval(`(function(){Store.setNodeLinkNode('m_ch2','c2_n5',null); App.setSelection(['c2_n5']); App.startNodeLinkFlow('c2_n5'); Renderer.centerOnNode('c2_table'); App.positionQuickBars();})()`);
    await sleep(550);
    const tdRect = await page.eval(`(function(){var td=document.querySelector('.mm-td[data-node="c2_table"]'); if(!td) return null; td.scrollIntoView({block:'center'}); var r=td.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await page.click(tdRect.x, tdRect.y, { wait: 500 });
    const picked = await page.eval(`JSON.stringify({id:Store.currentMap().nodes['c2_n5'].linkNodeId, pending:App.ui.pendingNodeLinkFrom, badge:!!Renderer.nodeEl('c2_n5').querySelector('.mm-badge[data-badge="nodeLink"]')})`);
    const pj = JSON.parse(picked);
    ok(pj.id === 'c2_table' && !pj.pending && pj.badge, '画布点选模式下点击表格节点任意单元格即可完成内链：' + picked);
    await page.eval(`Store.setNodeLinkNode('m_ch2','c2_n5',null);`);

    /* ============ 2. 表格字体颜色：自定义调色盘，点色块/按钮立即生效 ============ */
    sec('2. 自定义调色盘（不再依赖系统取色器与回车确认）');
    await page.eval(`(function(){App.selectTableCell('c2_table',2,1); Renderer.centerOnNode('c2_table'); App.positionQuickBars();})()`); await sleep(450);
    await page.eval(`(function(){var sec=document.querySelector('#insp-body [data-sec="cellformat"]'); sec.querySelector('.color-row .color-dot').click();})()`); await sleep(300);
    const pop0 = await page.eval(`JSON.stringify({open:!!document.querySelector('.ui-color-pop'), sw:document.querySelectorAll('.ui-color-pop .ucp-sw').length, hex:document.querySelector('.ui-color-pop .ucp-hex')?document.querySelector('.ui-color-pop .ucp-hex').value:''})`);
    const p0 = JSON.parse(pop0);
    ok(p0.open && p0.sw === 28 && /^#/.test(p0.hex), '点击颜色方块打开自定义调色盘（28 个色块 + 色值输入框 + 应用按钮）：' + pop0);
    await page.eval(`document.querySelector('.ui-color-pop .ucp-sw[data-color="#DC2626"]').click()`); await sleep(400);
    const c1 = await page.eval(`(function(){var t=Store.currentMap().nodes['c2_table'].table; var a=TableOps.anchorAt(t,2,1); return JSON.stringify({color:a.cell.color, pop:!!document.querySelector('.ui-color-pop')});})()`);
    ok(JSON.parse(c1).color === '#DC2626' && !JSON.parse(c1).pop, '单击色块立即生效并关闭调色盘（无需回车）：' + c1);
    await page.eval(`(function(){var sec=document.querySelector('#insp-body [data-sec="cellformat"]'); sec.querySelector('.color-row .color-dot').click();})()`); await sleep(250);
    await page.eval(`(function(){var inp=document.querySelector('.ui-color-pop .ucp-hex'); inp.value='#15803d'; inp.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('.ui-color-pop .ucp-apply').click();})()`); await sleep(400);
    const c2 = await page.eval(`(function(){var t=Store.currentMap().nodes['c2_table'].table; return JSON.stringify({color:TableOps.anchorAt(t,2,1).cell.color});})()`);
    ok(JSON.parse(c2).color === '#15803D', '输入色值后点击「应用」按钮生效：' + c2);
    await page.shot(path.join(SHOTS, '101-color-picker.png'));
    // 表格工具栏字色也走调色盘
    await page.eval(`(function(){var bs=document.querySelectorAll('#table-bar .tcolor-btn'); bs[bs.length-1].click();})()`); await sleep(300);
    const tbPop = await page.eval(`!!document.querySelector('.ui-color-pop')`);
    if (tbPop) { await page.eval(`document.querySelector('.ui-color-pop .ucp-sw[data-color="#2563EB"]').click()`); await sleep(400); }
    const c3 = await page.eval(`(function(){var t=Store.currentMap().nodes['c2_table'].table; return TableOps.anchorAt(t,2,1).cell.color;})()`);
    ok(tbPop && c3 === '#2563EB', '表格工具栏「字」色按钮同样打开自定义调色盘，点色块立即生效：' + c3);
    // 文字格式条（编辑单元格文字时）
    await page.eval(`App.startEditCell('c2_table',2,1)`); await sleep(500);
    await page.eval(`(function(){var h=document.querySelector('.mm-cell-text[data-r="2"][data-c="1"]'); var r=document.createRange(); r.selectNodeContents(h); var s=window.getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event('selectionchange'));})()`); await sleep(250);
    const fmtBtn = await rectOfExpr(`document.querySelector('#fmt-bar .fmt-color-btn')`);
    await page.click(fmtBtn.x, fmtBtn.y, { wait: 350 });
    const fmtPop = await page.eval(`!!document.querySelector('.ui-color-pop') && !!App.ui.editing`);
    if (fmtPop) { await page.eval(`document.querySelector('.ui-color-pop .ucp-sw[data-color="#7C3AED"]').click()`); await sleep(450); }
    const fmtRes = await page.eval(`(function(){var h=document.querySelector('.mm-cell-text[data-r="2"][data-c="1"]'); return JSON.stringify({editing:!!App.ui.editing, hasColor:/color/i.test(h.innerHTML), html:h.innerHTML.slice(0,160)});})()`);
    const fj = JSON.parse(fmtRes);
    ok(fmtPop && fj.editing && fj.hasColor, '编辑单元格文字时：点文字格式条颜色按钮打开调色盘，点色块只给选中文字上色且编辑不中断');
    await page.eval(`App.commitActiveEdit()`); await sleep(350);

    /* ============ 3. 批注编辑框放大 ============ */
    sec('3. 批注修改框与批注显示区同高');
    await page.eval(`(function(){App.setSelection(['c2_end']); Inspector.render();})()`); await sleep(350);
    const editRect = await rectOfExpr(`document.querySelector('#insp-body .comment-item .cm-act-btn')`);
    await page.click(editRect.x, editRect.y, { wait: 500 });
    const cm = await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); var ta=document.querySelector('.cm-edit-ta'); var md=document.querySelector('.comment-item .md-view'); return {open:!!m, w:m?Math.round(m.getBoundingClientRect().width):0, h:m?Math.round(m.getBoundingClientRect().height):0, taH:ta?Math.round(ta.getBoundingClientRect().height):0, preview:!!document.querySelector('.cm-dialog-list .md-view')};})()`);
    ok(cm.open && cm.taH >= 150 && cm.preview && cm.w >= 700, '点击「编辑」：批注弹窗放大（' + cm.w + '×' + cm.h + '），修改框高度 ' + cm.taH + 'px 并带实时预览');
    await page.shot(path.join(SHOTS, '102-comment-edit.png'));
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); if(bs[0]) bs[0].click();})()`); await sleep(250);

    /* ============ 4. 附件：Markdown 渲染 / 文本编码 / 本机打开助手 ============ */
    sec('4. 附件：Markdown 渲染不乱码 + 默认软件打开 / 选择打开方式');
    const mdText = '# 存货笔记\n\n**重点**：存货期末按成本与可变现净值孰低计量。\n\n- 外购\n- 加工\n';
    const mdB64 = Buffer.from(mdText, 'utf8').toString('base64');
    await page.eval(`(function(){Store.addAttachment('m_ch2','c2_root',{id:'att_md_test',name:'存货笔记.md',size:${Buffer.byteLength(mdText)},type:'text/markdown',dataUrl:'data:text/markdown;base64,${mdB64}',kind:'file'}); App.setSelection(['c2_root']); Inspector.render();})()`); await sleep(350);
    const gbkText = await page.eval(`App.attachmentText({dataUrl:'data:text/plain;base64,${Buffer.from([0xD6, 0xD0, 0xCE, 0xC4]).toString('base64')}'})`);
    ok(gbkText === '中文', '文本解码：UTF-8 失败时自动回退 GBK（GBK「中文」→ ' + gbkText + '）');
    await page.eval(`(function(){window.__openedUrl=null; window.__origOpen=window.open; window.open=function(u){window.__openedUrl=u; return {focus:function(){}};}; var att=Store.currentMap().nodes['c2_root'].attachments.filter(function(a){return a.id==='att_md_test';})[0]; App.openAttachmentInBrowser(att);})()`);
    await sleep(350);
    const mdRes = await page.eval(`(async function(){var u=window.__openedUrl; var t=document.querySelector('#toast-root .toast:last-child'); var html=''; if(u){ html=await (await fetch(u)).text(); } window.open=window.__origOpen; return JSON.stringify({blob:String(u).indexOf('blob:')===0, hasH1:/<h1[^>]*>存货笔记<\\/h1>/.test(html), hasStrong:/<(strong|b)>重点<\\/(strong|b)>/.test(html), hasList:/<li>外购<\\/li>/.test(html), charset:html.indexOf('charset="utf-8"')>=0, toast:t?t.textContent:''});})()`);
    const mr = JSON.parse(mdRes);
    ok(mr.blob && mr.hasH1 && mr.hasStrong && mr.hasList && mr.charset && mr.toast.indexOf('Markdown') >= 0, 'Markdown 附件：在浏览器中按 UTF-8 渲染为排版网页（标题/加粗/列表），不再乱码：' + mdRes.slice(0, 120));
    // 模拟本机助手在线：对话框按钮可用并调用 /open
    await page.eval(`(function(){window.__origFetch=window.fetch; window.__helperReq=null; window.fetch=function(u,init){ var s=String(u); if(s.indexOf('18765/ping')>=0) return Promise.resolve({json:function(){return Promise.resolve({ok:true,app:'situ-open-helper'});}}); if(s.indexOf('18765/open')>=0){ window.__helperReq=JSON.parse(init.body); return Promise.resolve({json:function(){return Promise.resolve({ok:true});}}); } return window.__origFetch(u,init); }; App.localHelper.invalidate(); App.setSelection(['c2_root']); Inspector.render();})()`);
    await sleep(250);
    const mdAttOpen = await rectOfExpr(`(function(){var items=document.querySelectorAll('#insp-body .att-item'); for(var i=0;i<items.length;i++){ if(items[i].textContent.indexOf('存货笔记.md')>=0) return items[i].querySelector('.att-open'); } return null;})()`);
    await page.click(mdAttOpen.x, mdAttOpen.y, { wait: 700 });
    const dlgOn = await page.eval(`(function(){var opts=Array.from(document.querySelectorAll('.att-open-opt')); var hb=document.querySelector('.att-helper-box'); return JSON.stringify({on:hb?hb.classList.contains('on'):false, n:opts.length, disabled:opts.map(function(b){return b.disabled;}), text:document.querySelector('.att-helper-text')?document.querySelector('.att-helper-text').textContent:''});})()`);
    const dj = JSON.parse(dlgOn);
    ok(dj.on && dj.n === 4 && dj.disabled.every(function(x){return x === false;}), '检测到本机助手在线：对话框显示已连接，「默认软件打开 / 选择打开方式」可用');
    await page.shot(path.join(SHOTS, '103-attachment-dialog.png'));
    await page.eval(`document.querySelectorAll('.att-open-opt')[1].click()`); await sleep(500);
    const helperRes = await page.eval(`(function(){window.fetch=window.__origFetch; App.localHelper.invalidate(); var t=document.querySelector('#toast-root .toast:last-child'); return JSON.stringify({req:window.__helperReq, modal:!!document.querySelector('.att-open-dialog'), toast:t?t.textContent:''});})()`);
    const hr = JSON.parse(helperRes);
    ok(hr.req && hr.req.action === 'default' && hr.req.name === '存货笔记.md' && !hr.modal && hr.toast.indexOf('默认软件') >= 0, '点击「用电脑默认软件打开」：把附件发送给本机助手（action=default）并提示成功');
    // 选择打开方式
    await page.eval(`(function(){window.__origFetch=window.fetch; window.fetch=function(u,init){ var s=String(u); if(s.indexOf('18765/ping')>=0) return Promise.resolve({json:function(){return Promise.resolve({ok:true});}}); if(s.indexOf('18765/open')>=0){ window.__helperReq=JSON.parse(init.body); return Promise.resolve({json:function(){return Promise.resolve({ok:true});}}); } return window.__origFetch(u,init); }; App.localHelper.invalidate(); Inspector.render();})()`); await sleep(200);
    const mdAttOpen2 = await rectOfExpr(`(function(){var items=document.querySelectorAll('#insp-body .att-item'); for(var i=0;i<items.length;i++){ if(items[i].textContent.indexOf('存货笔记.md')>=0) return items[i].querySelector('.att-open'); } return null;})()`);
    await page.click(mdAttOpen2.x, mdAttOpen2.y, { wait: 700 });
    await page.eval(`document.querySelectorAll('.att-open-opt')[2].click()`); await sleep(500);
    const hr2 = await page.eval(`(function(){window.fetch=window.__origFetch; App.localHelper.invalidate(); return JSON.stringify({req:window.__helperReq});})()`);
    ok(JSON.parse(hr2).req && JSON.parse(hr2).req.action === 'choose', '点击「选择打开方式…」：发送 action=choose，由 Windows「打开方式」让用户选择程序');
    await page.eval(`Store.deleteAttachment('m_ch2','c2_root','att_md_test');`);

    /* ============ 5. 节点紧凑模式 ============ */
    sec('5. 节点紧凑模式：明显降低导图高度');
    await page.eval(`(function(){App.openMap('m_guide'); Store.setMapProps('m_guide',{layout:'logic-right',spacing:'standard'},'x'); App.refresh();})()`); await sleep(550);
    const std = JSON.parse(await page.eval(`(function(){var b=Renderer.L.bounds; var n=document.querySelector('.mm-node'); var cs=getComputedStyle(n); return JSON.stringify({w:Math.round(b.w),h:Math.round(b.h),pt:cs.paddingTop,fs:cs.fontSize,compact:!!document.querySelector('.mm-node.mm-compact')});})()`));
    await page.eval(`(function(){Store.setMapProps('m_guide',{spacing:'compact'},'x'); App.refresh();})()`); await sleep(600);
    const cmp = JSON.parse(await page.eval(`(function(){var b=Renderer.L.bounds; var n=document.querySelector('.mm-node'); var cs=getComputedStyle(n); return JSON.stringify({w:Math.round(b.w),h:Math.round(b.h),pt:cs.paddingTop,fs:cs.fontSize,compact:!!document.querySelector('.mm-node.mm-compact'),name:Core.SPACINGS[1].name});})()`));
    ok(cmp.compact && cmp.name === '节点紧凑模式' && cmp.h < std.h * 0.75 && parseFloat(cmp.pt) < parseFloat(std.pt) && cmp.w < std.w, `节点紧凑模式：包围盒 ${std.w}×${std.h} → ${cmp.w}×${cmp.h}（高度降低 ${Math.round((1 - cmp.h / std.h) * 100)}%），节点内边距 ${std.pt} → ${cmp.pt}`);
    await page.eval(`(function(){Renderer.fitView(); App.positionQuickBars();})()`); await sleep(250);
    await page.shot(path.join(SHOTS, '104-compact-mode.png'));
    await page.eval(`Store.setMapProps('m_guide',{spacing:'standard'},'x'); App.refresh();`); await sleep(350);

    /* ============ 6. 横向视图：嵌套表格 / 合并单元格 ============ */
    sec('6. 横向视图（嵌套表格：一级节点占第 1 列并跨行，二级节点占第 2 列多个单元格，三级节点第 3 列…）');
    await page.eval(`App.openMap('m_ch2')`); await sleep(500);
    const hvBtn = await rectOfExpr(`document.querySelector('#view-switch button[data-mode="horiz"]')`);
    await page.click(hvBtn.x, hvBtn.y, { wait: 600 });
    const hv = JSON.parse(await page.eval(`(function(){var m=Store.currentMap(); var rc=(m.nodes[m.rootId].children||[]).length; var grid=document.querySelector('#horiz-body .hv-grid'); if(!grid) return JSON.stringify({grid:false}); var rows=grid.querySelectorAll('tbody.hv-tbody > tr'); var l1=Array.from(grid.querySelectorAll('td.hv-cell-l1')); var l2=grid.querySelectorAll('td.hv-d1'); var all=Array.from(grid.querySelectorAll('td.hv-cell[data-id]')); var maxD=0; all.forEach(function(td){ var mm=/hv-d([0-9])/.exec(td.className); if(mm) maxD=Math.max(maxD,parseInt(mm[1],10)); }); var spanSum=l1.reduce(function(s,td){return s+(td.rowSpan||1);},0); var multi=l1.filter(function(td){return (td.rowSpan||1)>1;}).length; return JSON.stringify({mode:App.ui.viewMode, bodyCls:document.body.classList.contains('view-horiz'), rootChildren:rc, l1:l1.length, l2:l2.length, rows:rows.length, spanSum:spanSum, multi:multi, maxD:maxD, colgroup:grid.querySelectorAll('colgroup col').length, firstSpan:l1[0]?l1[0].rowSpan:0, title:document.getElementById('hv-map-title').textContent});})()`));
    ok(hv.grid !== false && hv.mode === 'horiz' && hv.bodyCls && hv.l1 === hv.rootChildren && hv.spanSum === hv.rows, `横向视图为嵌套表格：第 1 列 ${hv.l1} 个一级节点（=根分支数），rowspan 之和 ${hv.spanSum} = 表格行数 ${hv.rows}`);
    ok(hv.l2 > hv.l1 && hv.maxD >= 2 && hv.colgroup === hv.maxD + 1 && hv.multi > 0, `第 2 列有 ${hv.l2} 个二级节点单元格（多个），第 3 列起继续展开（最大深度第 ${hv.maxD + 1} 列），${hv.multi} 个一级节点使用合并单元格跨多行`);
    await page.shot(path.join(SHOTS, '105-horiz-view.png'));
    // 单击选中
    const firstItem = await page.eval(`(function(){var it=document.querySelector('#horiz-body .hv-grid td.hv-d1'); it.scrollIntoView({block:'center'}); var r=it.getBoundingClientRect(); return JSON.stringify({x:r.left+Math.min(40,r.width/2),y:r.top+Math.min(14,r.height/2),id:it.dataset.id});})()`);
    const fi = JSON.parse(firstItem);
    await page.click(fi.x, fi.y, { wait: 350 });
    const selHv = await page.eval(`App.ui.selection[0]`);
    ok(selHv === fi.id, '横向视图单击二级节点单元格：选中并同步右侧属性面板（' + fi.id + '）');
    // 双击编辑
    await page.eval(`(function(){var it=document.querySelector('#horiz-body .hv-grid td.hv-d1 .hv-cell-in'); it.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true}));})()`); await sleep(350);
    const editHv = await page.eval(`JSON.stringify({type:App.ui.editing&&App.ui.editing.type, ce:!!document.querySelector('#horiz-body .hv-text[contenteditable="true"]')})`);
    ok(JSON.parse(editHv).type === 'horiz' && JSON.parse(editHv).ce, '横向视图双击节点进入行内编辑');
    await page.eval(`App.commitActiveEdit()`); await sleep(300);
    // 折叠 / 展开：一级节点合并行收缩为 1 行
    const rowsBefore = await page.eval(`document.querySelectorAll('#horiz-body .hv-grid tbody.hv-tbody > tr').length`);
    const spanBefore = await page.eval(`document.querySelector('#horiz-body .hv-grid td.hv-cell-l1').rowSpan`);
    await page.eval(`document.querySelector('#horiz-body .hv-grid td.hv-cell-l1 .hv-caret').click()`); await sleep(400);
    const collapsed = JSON.parse(await page.eval(`JSON.stringify({rows:document.querySelectorAll('#horiz-body .hv-grid tbody.hv-tbody > tr').length, span:document.querySelector('#horiz-body .hv-grid td.hv-cell-l1').rowSpan, tag:!!document.querySelector('#horiz-body .hv-collapsed-tag')})`));
    ok(collapsed.tag && collapsed.span === 1 && collapsed.rows < rowsBefore, `横向视图折叠一级分支：合并行 ${spanBefore} → ${collapsed.span}，表格行数 ${rowsBefore} → ${collapsed.rows}`);
    await page.eval(`document.querySelector('#horiz-body .hv-grid td.hv-cell-l1 .hv-caret').click()`); await sleep(400);
    ok((await page.eval(`document.querySelectorAll('#horiz-body .hv-grid tbody.hv-tbody > tr').length`)) === rowsBefore && (await page.eval(`document.querySelector('#horiz-body .hv-grid td.hv-cell-l1').rowSpan`)) === spanBefore, '再次点击展开恢复 ' + rowsBefore + ' 行与合并跨度 ' + spanBefore);
    const mapBtn = await rectOfExpr(`document.querySelector('#view-switch button[data-mode="map"]')`);
    await page.click(mapBtn.x, mapBtn.y, { wait: 500 });
    ok(await page.eval(`App.ui.viewMode === 'map' && !document.body.classList.contains('view-horiz') && !!Renderer.nodeEl(Store.currentMap().rootId)`), '切回「思维导图」视图恢复画布');

    /* ============ 7. Word OLE 结构（CompObj / ObjInfo / 中文原名） ============ */
    sec('7. Word 导出 OLE Package 结构修复');
    const ole = JSON.parse(await page.eval(`(function(){var bytes=WordExport._makeOlePackage(new Uint8Array([1,2,3,4]),'第4章 无形资产.txt'); function hasU16(str){var pat=[]; for(var i=0;i<str.length;i++){ var cc=str.charCodeAt(i); pat.push(cc&255,(cc>>>8)&255); } outer: for(var p=0;p<=bytes.length-pat.length;p++){ for(var j=0;j<pat.length;j++){ if(bytes[p+j]!==pat[j]) continue outer; } return true; } return false; } function hasAscii(str){var pat=[]; for(var i=0;i<str.length;i++) pat.push(str.charCodeAt(i)); outer2: for(var p=0;p<=bytes.length-pat.length;p++){ for(var j=0;j<pat.length;j++){ if(bytes[p+j]!==pat[j]) continue outer2; } return true; } return false; } return JSON.stringify({len:bytes.length, sig:bytes[0]===0xD0&&bytes[1]===0xCF, comp:hasU16('CompObj'), obj:hasU16('ObjInfo'), native:hasU16('Ole10Native'), name16:hasU16('第4章 无形资产.txt'), ascii:hasAscii('attachment')||hasAscii('.txt'), oleMarker:hasU16('Ole')});})()`));
    ok(ole.sig && ole.comp && ole.obj && ole.native && ole.name16, 'OLE Package 含 CFB 签名 + \\x01CompObj + \\x03ObjInfo + \\x01Ole10Native，并携带 UTF-16 原始中文文件名：' + JSON.stringify(ole));

    /* ============ 8. 导出 SVG：浏览器打开后支持节点折叠 / 展开 ============ */
    sec('8. 交互式 SVG：节点展开 / 折叠');
    await page.eval(`App.openMap('m_ch2')`); await sleep(450);
    await page.eval(`(function(){Store.toggleCollapse('m_ch2','c2_init'); App.refresh();})()`); await sleep(400);
    const svgInfo = JSON.parse(await page.eval(`(function(){var r=Exporter._buildExportSVGString(true); window.__svgOut=r.svg; var st=Exporter._buildExportSVGString(false); return JSON.stringify({len:r.svg.length, hasScript:r.svg.indexOf('CDATA')>=0 && r.svg.indexOf('mm-toggle')>=0, toggles:(r.svg.match(/class="mm-toggle"/g)||[]).length, restored:Store.currentMap().nodes['c2_init'].collapsed===true, staticNoScript:st.svg.indexOf('type="text/javascript"')<0 && st.svg.indexOf('class="mm-toggle"')<0});})()`));
    ok(svgInfo.hasScript && svgInfo.toggles > 5 && svgInfo.restored && svgInfo.staticNoScript, `导出交互式 SVG（${Math.round(svgInfo.len / 1024)} KB）：内嵌折叠脚本与 ${svgInfo.toggles} 个折叠按钮，导出前折叠状态自动恢复；PNG 使用的静态 SVG 不含脚本`);
    const svgPath = path.join(SHOTS, '_svg_interactive_test.svg');
    fs.writeFileSync(svgPath, await page.eval(`window.__svgOut`), 'utf8');
    const vp2 = await b.newPage();
    await vp2.goto('file:///' + svgPath.replace(/\\/g, '/'), true);
    await sleep(700);
    const s0 = JSON.parse(await vp2.eval(`(function(){var ns=Array.from(document.querySelectorAll('.mm-node')); return JSON.stringify({total:ns.length, vis:ns.filter(function(n){return n.style.display!=='none';}).length, toggles:document.querySelectorAll('.mm-toggle').length, edges:document.querySelectorAll('svg.mm-svg path').length});})()`));
    ok(s0.total > 20 && s0.vis === s0.total && s0.edges === s0.total - 1, `SVG 在浏览器中打开：全部 ${s0.total} 个节点展开、${s0.edges} 条连线、${s0.toggles} 个折叠按钮`);
    await vp2.eval(`document.querySelector('.mm-node[data-id="c2_init"] .mm-toggle').click()`); await sleep(450);
    const s1 = JSON.parse(await vp2.eval(`(function(){var ns=Array.from(document.querySelectorAll('.mm-node')); var btn=document.querySelector('.mm-node[data-id="c2_init"] .mm-toggle'); return JSON.stringify({vis:ns.filter(function(n){return n.style.display!=='none';}).length, edges:document.querySelectorAll('svg.mm-svg path').length, text:btn?btn.textContent:''});})()`));
    ok(s1.vis < s0.vis && s1.edges < s0.edges && s1.text !== '−', `点击 SVG 节点上的折叠按钮：可见节点 ${s0.vis} → ${s1.vis}，连线 ${s0.edges} → ${s1.edges}，按钮变为「${s1.text}」`);
    await vp2.shot(path.join(SHOTS, '106-svg-collapsed.png'));
    await vp2.eval(`document.querySelector('.mm-node[data-id="c2_init"] .mm-toggle').click()`); await sleep(450);
    const s2 = JSON.parse(await vp2.eval(`(function(){var ns=Array.from(document.querySelectorAll('.mm-node')); var btn=document.querySelector('.mm-node[data-id="c2_init"] .mm-toggle'); return JSON.stringify({vis:ns.filter(function(n){return n.style.display!=='none';}).length, edges:document.querySelectorAll('svg.mm-svg path').length, text:btn?btn.textContent:''});})()`));
    ok(s2.vis === s0.vis && s2.edges === s0.edges && s2.text === '−', `再次点击展开：恢复 ${s2.vis} 个可见节点与 ${s2.edges} 条连线`);
    ok(vp2.errors.length === 0, '交互式 SVG 运行期间无脚本错误' + (vp2.errors.length ? '：' + vp2.errors.join(' | ') : ''));

    const errs = page.errors.filter(e => e.indexOf('favicon') < 0 && e.indexOf('127.0.0.1:18765') < 0);
    ok(errs.length === 0, '页面运行期间无控制台错误' + (errs.length ? '：' + errs.join(' | ') : ''));
  } catch (e) {
    fail++;
    console.error('SCENARIO CRASH:', e && e.stack ? e.stack : e);
  } finally {
    await b.close();
  }
  console.log(`\n结果：${pass} 通过，${fail} 失败`);
  process.exit(fail ? 1 : 0);
})();
