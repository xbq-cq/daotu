/* 交互场景测试 7：第三轮增强（编辑器侧）
   视图模式切换(大纲视图/思维导图) · 跨导图节点内链 · 表格单元格格式(格式条+右侧面板) ·
   批注快速编辑/删除与弹窗自由缩放 · 图片预览缩放 · 附件打开/删除(节点+单元格) ·
   导图拖拽排序与节点顺序同步 · 标题同步 · Word 导出(.docx) */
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
    await sleep(600);
    fs.mkdirSync(SHOTS, { recursive: true });

    const rectOfExpr = (expr) => page.eval(`(function(){var e=${expr}; if(!e) return null; e.scrollIntoView&&e.scrollIntoView({block:'center'}); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,left:r.left,top:r.top,w:r.width,h:r.height};})()`);
    const rectNode = (id) => page.eval(`(function(){var r=Renderer.nodeScreenRect(${JSON.stringify(id)}); return r?{x:r.cx,y:(r.top+r.bottom)/2,left:r.left,top:r.top,w:r.width,h:r.height}:null;})()`);
    async function menuPick(menuItemText) {
      const r = await page.eval(`(function(){var items=document.querySelectorAll('#ctx-menu .cm-item'); for(var i=0;i<items.length;i++){ var lb=items[i].querySelector('.cm-label'); if(lb && lb.textContent.trim()===${JSON.stringify(menuItemText)}){ var r=items[i].getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; } } return null;})()`);
      if (!r) throw new Error('菜单中找不到: ' + menuItemText);
      await page.click(r.x, r.y, { wait: 350 });
    }

    /* ============ 1. 视图模式：思维导图 / 大纲视图 ============ */
    sec('1. 视图模式切换：思维导图 / 大纲视图');
    ok(await page.eval(`!!document.getElementById('view-switch') && document.querySelectorAll('#view-switch button').length === 4 && !!document.querySelector('#view-switch button[data-mode="horiz"]') && !!document.querySelector('#view-switch button[data-mode="nested"]') && !!document.querySelector('#view-switch button[data-mode="outline"]') && !document.querySelector('.side-tabs')`), '顶栏提供「思维导图 / 横向视图 / 嵌套横向 / 大纲视图」视图模式切换（左侧栏不再用标签页切大纲）');
    await page.eval(`App.openMap('m_root')`); await sleep(450);
    const ov = await rectOfExpr(`document.querySelector('#view-switch button[data-mode="outline"]')`);
    await page.click(ov.x, ov.y, { wait: 420 });
    const om = await page.eval(`(function(){return {mode:App.ui.viewMode, outlineDisplay:getComputedStyle(document.getElementById('outline-view')).display, vpDisplay:getComputedStyle(document.getElementById('viewport')).display, items:document.querySelectorAll('#outline-list .ol-item').length, title:document.getElementById('ov-map-title').textContent, count:document.getElementById('outline-count').textContent};})()`);
    console.log('   ', JSON.stringify(om));
    ok(om.mode === 'outline' && om.outlineDisplay === 'flex' && om.vpDisplay === 'none' && om.items === 16, '切换到大纲视图：画布隐藏，全屏显示层级大纲（' + om.items + ' 项，' + om.count + '）');
    ok(om.title.indexOf('会计 · 总导图') >= 0, '大纲视图标题显示当前导图名称：' + om.title);
    // 双击大纲条目编辑文字
    const ch1Item = await rectOfExpr(`document.querySelector('#outline-list .ol-item[data-id="ch1"] .ol-text')`);
    await page.dblclick(ch1Item.x, ch1Item.y); await sleep(350);
    ok(await page.eval(`App.ui.editing && App.ui.editing.type === 'outline' && App.ui.editing.id === 'ch1'`), '双击大纲条目进入行内编辑');
    await page.eval(`App.ui.editing.host.textContent = '第一章 总论·大纲改名'`);
    await page.key('Enter', { code: 'Enter', vk: 13, wait: 420 });
    let sync = await page.eval(`JSON.stringify({text:Store.mapById('m_root').nodes['ch1'].text, subTitle:Store.mapById('m_ch1').title, subRoot:Store.mapById('m_ch1').nodes['c1_root'].text, editing:!!App.ui.editing})`);
    console.log('   ', sync);
    const sy = JSON.parse(sync);
    ok(sy.editing === false && sy.text === '第一章 总论·大纲改名' && sy.subTitle === '第一章 总论·大纲改名' && sy.subRoot === '第一章 总论·大纲改名', '大纲编辑保存：节点文字、子导图标题与根节点同步更新');
    await page.shot(path.join(SHOTS, '80-outline-view.png'));
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 380 });
    ok(await page.eval(`Store.mapById('m_root').nodes['ch1'].text === '第一章 总论' && Store.mapById('m_ch1').title === '第一章 总论'`), 'Ctrl+Z 撤销大纲编辑，节点与子导图名称一并恢复');
    const mv = await rectOfExpr(`document.querySelector('#view-switch button[data-mode="map"]')`);
    await page.click(mv.x, mv.y, { wait: 480 });
    ok(await page.eval(`App.ui.viewMode === 'map' && getComputedStyle(document.getElementById('viewport')).display !== 'none' && document.querySelectorAll('#node-layer .mm-node').length >= 16`), '切回思维导图模式，画布恢复正常');

    /* ============ 2. 跨导图节点内链 ============ */
    sec('2. 节点内链：可链接到其它导图的节点');
    await page.eval(`App.openMap('m_ch1')`); await sleep(450);
    await page.eval(`App.setSelection(['c1_goal'])`); await sleep(320);
    const opts = await page.eval(`Array.from(document.querySelectorAll('#insp-body .drill-card select optgroup')).map(function(g){return g.label;})`);
    ok(opts.some(x => x.indexOf('其它导图') >= 0 && x.indexOf('第二章 存货') >= 0), '节点内链下拉按导图分组，包含其它导图节点：' + opts.length + ' 组');
    await page.eval(`(function(){var s=document.querySelectorAll('#insp-body .drill-card select')[0]; s.value='m_ch2|c2_end'; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(350);
    const cl = await page.eval(`JSON.stringify({id:Store.currentMap().nodes['c1_goal'].linkNodeId, map:Store.currentMap().nodes['c1_goal'].linkNodeMapId, badge:Renderer.nodeEl('c1_goal').querySelector('.mm-badge[data-badge="nodeLink"]').title})`);
    const clj = JSON.parse(cl);
    ok(clj.id === 'c2_end' && clj.map === 'm_ch2' && clj.badge.indexOf('第二章 存货') >= 0, '设置跨导图内链并显示 ↪ 角标（提示含目标导图）：' + clj.badge);
    const badge = await rectOfExpr(`Renderer.nodeEl('c1_goal').querySelector('.mm-badge[data-badge="nodeLink"]')`);
    await page.click(badge.x, badge.y, { wait: 650 });
    const jump = await page.eval(`JSON.stringify({map:Store.currentMapId(), sel:App.ui.selection})`);
    const jj = JSON.parse(jump);
    ok(jj.map === 'm_ch2' && jj.sel[0] === 'c2_end', '点击 ↪ 角标自动切换到目标导图并选中/定位目标节点');
    await page.shot(path.join(SHOTS, '81-cross-map-link.png'));
    // 清理测试内链
    await page.eval(`Store.setNodeLinkNode('m_ch1','c1_goal',null); App.openMap('m_root');`); await sleep(350);

    /* ============ 3. 表格单元格格式：格式条不丢焦点 + 右侧面板生效 ============ */
    sec('3. 表格单元格字体属性（格式条 + 右侧面板）');
    await page.eval(`App.openMap('m_ch3')`); await sleep(450);
    await page.eval(`App.selectTableCell('c3_table',1,1); Renderer.centerOnNode('c3_table'); App.positionQuickBars();`); await sleep(350);
    ok(await page.eval(`!!document.querySelector('#insp-body [data-sec="cellformat"]')`), '选中单元格后右侧面板出现「单元格格式」');
    // 右侧面板：设置字号 18px + 文字色 #D93025
    await page.eval(`(function(){var sec=document.querySelector('#insp-body [data-sec="cellformat"]'); var sels=sec.querySelectorAll('select'); sels[1].value='18'; sels[1].dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(300);
    await page.eval(`(function(){var sec=document.querySelector('#insp-body [data-sec="cellformat"]'); var inp=sec.querySelector('.color-row input[type=color]'); inp.value='#d93025'; inp.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(320);
    const cellStyle = await page.eval(`(function(){var c=Store.currentMap().nodes['c3_table'].table.cells[1][1]; var cd=document.querySelector('.mm-td[data-node="c3_table"][data-r="1"][data-c="1"] .mm-cell-text'); var td=document.querySelector('.mm-td[data-node="c3_table"][data-r="1"][data-c="1"]'); return {fs:c.fontSize, color:c.color, cdStyle:cd.getAttribute('style')||'', tdColor:td.style.color};})()`);
    console.log('   ', JSON.stringify(cellStyle));
    ok(cellStyle.fs === 18 && cellStyle.color === '#d93025' && /font-size:\s*18px/.test(cellStyle.cdStyle) && /rgb\(217,\s*48,\s*37\)/.test(cellStyle.tdColor), '右侧「单元格格式」字号/文字色作用于所选单元格并渲染到画布');
    // 表格工具栏字体下拉存在
    ok(await page.eval(`document.querySelectorAll('#table-bar .tbar-sel').length === 2`), '表格浮动工具栏也提供单元格字体 / 字号下拉');
    // 双击编辑单元格，点击格式条字号下拉不提交、不隐藏、光标仍留在单元格
    const td = await page.eval(`(function(){var e=document.querySelector('.mm-td[data-node="c3_table"][data-r="2"][data-c="1"]'); var r=e.getBoundingClientRect(); return {x:r.left+30,y:r.top+10};})()`);
    await page.dblclick(td.x, td.y); await sleep(450);
    ok(await page.eval(`App.ui.editing && App.ui.editing.type === 'cell' && !document.getElementById('fmt-bar').hidden`), '双击单元格进入编辑并显示文字格式条');
    await page.eval(`(function(){var h=App.ui.editing.host; var r=document.createRange(); r.selectNodeContents(h); var s=getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event('selectionchange'));})()`);
    await sleep(150);
    const szSel = await rectOfExpr(`document.querySelectorAll('#fmt-bar select')[1]`);
    await page.click(szSel.x, szSel.y, { wait: 350 });
    const afterSelClick = await page.eval(`JSON.stringify({editing: App.ui.editing && App.ui.editing.type, barHidden: document.getElementById('fmt-bar').hidden, activeInBar: !!(document.activeElement && document.activeElement.closest && document.activeElement.closest('#fmt-bar'))})`);
    const asc = JSON.parse(afterSelClick);
    ok(asc.editing === 'cell' && asc.barHidden === false, '点击格式条字号下拉时编辑不提交、格式条不消失（' + afterSelClick + '）');
    await page.eval(`(function(){var s=document.querySelectorAll('#fmt-bar select')[1]; s.value='20'; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(300);
    ok(await page.eval(`!!App.ui.editing && App.ui.editing.type === 'cell' && !document.getElementById('fmt-bar').hidden`), '选择字号后仍保持单元格编辑状态');
    await page.key('Enter', { code: 'Enter', vk: 13, wait: 420 });
    const cellRich = await page.eval(`JSON.stringify(Store.currentMap().nodes['c3_table'].table.cells[2][1])`);
    ok(cellRich.indexOf('<span') >= 0 && /font-size:\s*20px/.test(cellRich), '提交后单元格选中文字写入 20px 字号富文本');
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 350 });
    // 撤销刚才的单元格格式（两次）恢复原样，避免影响后续导出
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 300 });
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 300 });

    /* ============ 4. 批注：快速编辑/删除 + 弹窗自由拖动大小 ============ */
    sec('4. 批注：修改/删除已有批注、弹窗可自由调整大小');
    await page.eval(`App.openMap('m_ch2')`); await sleep(450);
    await page.eval(`App.setSelection(['c2_end'])`); await sleep(350);
    const cmBtns = await page.eval(`Array.from(document.querySelectorAll('#insp-body .comment-item .cm-acts button')).map(function(x){return x.textContent;})`);
    ok(cmBtns.indexOf('编辑') >= 0 && cmBtns.indexOf('删除') >= 0, '右侧批注卡片直接提供「编辑 / 删除」按钮：' + cmBtns.join('/'));
    const editR = await rectOfExpr(`document.querySelector('#insp-body .comment-item .cm-act-btn')`);
    await page.click(editR.x, editR.y, { wait: 420 });
    ok(await page.eval(`!!document.querySelector('#modal-root .cm-dialog-list textarea')`), '点击「编辑」打开批注窗口并直接进入该批注的编辑状态（含 Markdown 预览）');
    const sizes0 = await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); var r=m.getBoundingClientRect(); return {w:r.width,h:r.height};})()`);
    const rh = await rectOfExpr(`document.querySelector('#modal-root .modal-resize')`);
    ok(!!rh, '批注弹窗右下角有可拖动的缩放手柄');
    await page.drag(rh.x, rh.y, rh.x + 110, rh.y + 90, 6); await sleep(300);
    const sizes1 = await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); var r=m.getBoundingClientRect(); return {w:r.width,h:r.height};})()`);
    ok(sizes1.w > sizes0.w + 80 && sizes1.h > sizes0.h + 60, `拖动缩放手柄自由调整批注预览框大小：${Math.round(sizes0.w)}×${Math.round(sizes0.h)} → ${Math.round(sizes1.w)}×${Math.round(sizes1.h)}`);
    await page.shot(path.join(SHOTS, '82-comment-resize.png'));
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); bs[bs.length-1].click();})()`); await sleep(300);
    // 新增一条测试批注后通过右侧卡片删除
    const cmBefore = await page.eval(`Store.currentMap().nodes['c2_end'].comments.length`);
    await page.eval(`(function(){var id=Store.addComment('m_ch2','c2_end','测试用待删除批注 **粗体**'); App.setSelection(['c2_end']);})()`); await sleep(350);
    const delR = await rectOfExpr(`document.querySelector('#insp-body .comment-item .cm-act-btn.danger')`);
    await page.click(delR.x, delR.y, { wait: 400 });
    ok(await page.eval(`Store.currentMap().nodes['c2_end'].comments.length`) === cmBefore, '点击右侧批注卡片「删除」可删除已有批注（' + (cmBefore + 1) + ' → ' + cmBefore + ' 条）');

    /* ============ 5. 图片预览放大缩小 ============ */
    sec('5. 图片预览：放大 / 缩小 / 适应');
    await page.eval(`App.setSelection(['c2_root']); Renderer.centerOnNode('c2_root'); App.positionQuickBars();`); await sleep(320);
    const ib = await rectOfExpr(`Renderer.nodeEl('c2_root').querySelector('.mm-badge[data-badge="image"]')`);
    await page.click(ib.x, ib.y, { wait: 500 });
    ok(await page.eval(`!!document.querySelector('.img-view-wrap img') && document.querySelectorAll('.img-zoom-btn').length === 4`), '打开图片预览，包含 缩小 / 放大 / 适应 / 1:1 四个缩放按钮');
    const p0 = await page.eval(`document.querySelector('.img-zoom-pct').textContent`);
    const zin = await rectOfExpr(`document.querySelectorAll('.img-zoom-btn')[1]`);
    await page.click(zin.x, zin.y, { wait: 220 }); await page.click(zin.x, zin.y, { wait: 220 });
    const p1 = await page.eval(`document.querySelector('.img-zoom-pct').textContent`);
    const tf1 = await page.eval(`document.querySelector('.img-view-wrap img').style.transform`);
    ok(parseInt(p1, 10) > parseInt(p0, 10) && /scale\(/.test(tf1), `点击放大按钮：缩放 ${p0} → ${p1}`);
    const zout = await rectOfExpr(`document.querySelectorAll('.img-zoom-btn')[0]`);
    await page.click(zout.x, zout.y, { wait: 220 });
    const p2 = await page.eval(`document.querySelector('.img-zoom-pct').textContent`);
    ok(parseInt(p2, 10) < parseInt(p1, 10), `点击缩小按钮：缩放 ${p1} → ${p2}`);
    const wrap = await rectOfExpr(`document.querySelector('.img-view-wrap')`);
    await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: wrap.x, y: wrap.y, deltaX: 0, deltaY: -260 }); await sleep(280);
    const p3 = await page.eval(`document.querySelector('.img-zoom-pct').textContent`);
    ok(parseInt(p3, 10) > parseInt(p2, 10), '滚轮可缩放预览：' + p2 + ' → ' + p3);
    const one = await rectOfExpr(`document.querySelectorAll('.img-zoom-btn')[3]`);
    await page.click(one.x, one.y, { wait: 220 });
    ok((await page.eval(`document.querySelector('.img-zoom-pct').textContent`)) === '100%', '点击 1:1 恢复原始尺寸 100%');
    await page.shot(path.join(SHOTS, '83-image-zoom.png'));
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); bs[0].click();})()`); await sleep(260);

    /* ============ 6. 附件：打开 / 删除（节点 + 单元格） ============ */
    sec('6. 附件：打开（浏览器可查看格式 / Office 下载打开）与删除');
    await page.eval(`App.setSelection(['c2_root'])`); await sleep(350);
    ok(await page.eval(`Array.from(document.querySelectorAll('#insp-body .att-item .att-del')).every(function(b){return b.textContent==='删除';})`), '每个节点附件都有清晰的「打开 / 下载 / 删除」按钮');
    await page.eval(`(function(){window.__opened=null; window.__origOpen=window.open; window.open=function(u){window.__opened=String(u).slice(0,5); return {focus:function(){}};};})()`);
    const openR = await rectOfExpr(`document.querySelector('#insp-body .att-item .att-open')`);
    await page.click(openR.x, openR.y, { wait: 500 });
    const dlg0 = await page.eval(`(function(){var d=document.querySelector('.att-open-dialog'); return {open:!!d, opts:Array.from(document.querySelectorAll('.att-open-opt')).map(function(b){return b.textContent;}), helper:document.querySelector('.att-helper-text')?document.querySelector('.att-helper-text').textContent:''};})()`);
    ok(dlg0.open && dlg0.opts.length === 4 && dlg0.opts[0].indexOf('浏览器') >= 0, '点击「打开」弹出附件对话框（浏览器预览 / 默认软件打开 / 选择打开方式 / 下载）');
    await page.eval(`(function(){document.querySelectorAll('.att-open-opt')[0].click();})()`); await sleep(400);
    const op = await page.eval(`(function(){window.open=window.__origOpen; var t=document.querySelector('#toast-root .toast:last-child'); return {opened:window.__opened, toast:t?t.textContent:''};})()`);
    ok(op.opened === 'blob:' && op.toast.indexOf('存货复习提纲.txt') >= 0, '附件对话框点浏览器预览：文本/PDF 等用浏览器新标签打开（blob URL，UTF-8 不乱码）');
    // 添加一个 Office 类型附件并测试打开 → 下载 + 提示；然后删除
    const attN0 = await page.eval(`Store.currentMap().nodes['c2_root'].attachments.length`);
    await page.eval(`(function(){Store.addAttachment('m_ch2','c2_root',{id:'att_test_docx',name:'测试文档.docx',size:2048,type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',dataUrl:'data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,UEsDBAoAAAAA',kind:'file'}); App.setSelection(['c2_root']);})()`);
    await sleep(350);
    await page.eval(`(function(){window.__dl=null; window.__origDL=App.downloadAttachment; App.downloadAttachment=function(a){window.__dl=a.name;};})()`);
    const docxOpen = await rectOfExpr(`(function(){var items=document.querySelectorAll('#insp-body .att-item'); for(var i=0;i<items.length;i++){ if(items[i].textContent.indexOf('测试文档.docx')>=0) return items[i].querySelector('.att-open'); } return null;})()`);
    await page.click(docxOpen.x, docxOpen.y, { wait: 500 });
    const dlg1 = await page.eval(`(function(){var opts=Array.from(document.querySelectorAll('.att-open-opt')); return {n:opts.length, disabled:opts.map(function(b){return b.disabled;}), labels:opts.map(function(b){return b.textContent;})};})()`);
    ok(dlg1.n === 3 && dlg1.disabled[0] === dlg1.disabled[1] && dlg1.disabled[2] === false, 'Office 等不可预览附件：本机助手' + (dlg1.disabled[0] ? '未运行→「默认软件/选择打开方式」置灰' : '运行中→可直接调用，也可下载') + '，下载始终可用');
    await page.eval(`(function(){document.querySelectorAll('.att-open-opt')[2].click();})()`); await sleep(300);
    const od = await page.eval(`(function(){App.downloadAttachment=window.__origDL; var t=document.querySelector('#toast-root .toast:last-child'); return {dl:window.__dl, toast:t?t.textContent:''};})()`);
    ok(od.dl === '测试文档.docx' && od.toast.indexOf('已下载') >= 0, '对话框点「下载文件」：下载原文件并提示（' + od.toast + '）');
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); if(bs[0]) bs[0].click();})()`); await sleep(260);
    await page.eval(`(function(){window.__dl2=null; window.__origDL2=App.downloadAttachment; App.downloadAttachment=function(a){};})()`);
    const docxDel = await rectOfExpr(`(function(){var items=document.querySelectorAll('#insp-body .att-item'); for(var i=0;i<items.length;i++){ if(items[i].textContent.indexOf('测试文档.docx')>=0) return items[i].querySelector('.att-del'); } return null;})()`);
    await page.click(docxDel.x, docxDel.y, { wait: 350 });
    ok(await page.eval(`Store.currentMap().nodes['c2_root'].attachments.length`) === attN0, '点击「删除」移除节点附件（' + (attN0 + 1) + ' → ' + attN0 + '）');
    // 单元格附件删除：右侧单元格格式列表 + 右键菜单
    await page.eval(`App.openMap('m_ch3')`); await sleep(450);
    await page.eval(`App.selectTableCell('c3_table',1,1); Renderer.centerOnNode('c3_table'); App.positionQuickBars();`); await sleep(350);
    const cellAttDel = await rectOfExpr(`(function(){var sec=document.querySelector('#insp-body [data-sec="cellformat"]'); return sec?sec.querySelector('.att-item .del'):null;})()`);
    ok(!!cellAttDel, '选中带附件的单元格时，右侧「单元格格式」列出附件并提供删除按钮');
    await page.click(cellAttDel.x, cellAttDel.y, { wait: 350 });
    ok(await page.eval(`!(Store.currentMap().nodes['c3_table'].table.cells[1][1].attachments)`), '在右侧列表中删除单元格附件成功');
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 350 });
    ok(await page.eval(`(Store.currentMap().nodes['c3_table'].table.cells[1][1].attachments||[]).length === 1`), 'Ctrl+Z 撤销恢复被删单元格附件');
    await page.eval(`App.selectTableCell('c3_table',1,1); Renderer.centerOnNode('c3_table');`); await sleep(300);
    const tdAtt = await page.eval(`(function(){var e=document.querySelector('.mm-td[data-node="c3_table"][data-r="1"][data-c="1"]'); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await page.contextClick(tdAtt.x, tdAtt.y); await sleep(250);
    ok(await page.eval(`Array.from(document.querySelectorAll('#ctx-menu .cm-label')).some(function(x){return x.textContent.indexOf('移除：年限平均法说明.txt')>=0;})`), '右键单元格菜单同样提供「移除：附件名」入口');
    await page.key('Escape', { code: 'Escape', vk: 27, wait: 200 });

    /* ============ 7. 导图拖拽排序与节点顺序同步 + 名称同步 ============ */
    sec('7. 导图拖拽排序（顺序同步）与名称同步');
    await page.eval(`App.openMap('m_root')`); await sleep(480);
    const ord0 = await page.eval(`Array.from(document.querySelectorAll('#map-list .map-item[data-map]')).map(function(x){return x.dataset.map;}).join(',')`);
    ok(ord0 === 'm_root,m_ch1,m_ch2,m_ch3,m_ch6,m_guide', '初始导图树顺序：' + ord0);
    const srcItem = await rectOfExpr(`document.querySelector('#map-list .map-item[data-map="m_ch2"]')`);
    const dstItem = await rectOfExpr(`document.querySelector('#map-list .map-item[data-map="m_ch1"]')`);
    await page.drag(srcItem.x, srcItem.y, dstItem.x, dstItem.top + 4, 10); await sleep(480);
    const ord1 = await page.eval(`Array.from(document.querySelectorAll('#map-list .map-item[data-map]')).map(function(x){return x.dataset.map;}).join(',')`);
    const kids1 = await page.eval(`Store.mapById('m_root').nodes['root_acc'].children.join(',')`);
    console.log('   ', ord1, '/', kids1);
    ok(ord1 === 'm_root,m_ch2,m_ch1,m_ch3,m_ch6,m_guide', '拖动导图条目后列表顺序改变：' + ord1);
    ok(kids1.indexOf('ch2,ch1') === 0, '导图顺序同步保存到父导图关联节点的同级顺序：' + kids1);
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 380 });
    ok(await page.eval(`Array.from(document.querySelectorAll('#map-list .map-item[data-map]')).map(function(x){return x.dataset.map;}).join(',') === 'm_root,m_ch1,m_ch2,m_ch3,m_ch6,m_guide' && Store.mapById('m_root').nodes['root_acc'].children.join(',') === 'ch1,ch2,ch3,ch6'`), 'Ctrl+Z 撤销后导图顺序与节点顺序一并恢复');
    // 画布调整节点顺序 → 导图树顺序同步
    await page.eval(`Store.moveNode('m_root','ch1','root_acc',1); App.refresh();`); await sleep(400);
    ok(await page.eval(`Array.from(document.querySelectorAll('#map-list .map-item[data-map]')).map(function(x){return x.dataset.map;}).join(',') === 'm_root,m_ch2,m_ch1,m_ch3,m_ch6,m_guide'`), '在画布中调整一级节点顺序后，左侧子导图顺序自动同步');
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 380 });
    // 名称同步：修改根节点文字 → 导图名称同步
    await page.eval(`App.openMap('m_ch1')`); await sleep(450);
    await page.eval(`App.setSelection(['c1_root'])`); await sleep(320);
    await page.eval(`(function(){var ta=document.querySelector('#insp-body textarea.inp'); ta.value='第一章 总论·同步名'; ta.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(420);
    ok(await page.eval(`Store.mapById('m_ch1').title === '第一章 总论·同步名' && Store.mapById('m_ch1').nodes['c1_root'].text === '第一章 总论·同步名' && Store.mapById('m_root').nodes['ch1'].text === '第一章 总论·同步名'`), '在右侧修改根节点文字：导图名称与父导图一级节点名称同步一致');
    ok(await page.eval(`document.querySelector('#map-list .map-item.active .mi-title').textContent === '第一章 总论·同步名'`), '左侧导图列表名称实时同步显示');
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 380 });
    ok(await page.eval(`Store.mapById('m_ch1').title === '第一章 总论' && Store.mapById('m_root').nodes['ch1'].text === '第一章 总论'`), 'Ctrl+Z 撤销同步改名，名称恢复一致');

    /* ============ 8. Word 导出（.docx） ============ */
    sec('8. Word 导出：大纲层级 / 表格 / 图片 / 附件 / 批注');
    await page.eval(`App.openMap('m_ch2')`); await sleep(480);
    const expBtn = await rectOfExpr(`document.getElementById('btn-export')`);
    await page.click(expBtn.x, expBtn.y, { wait: 300 });
    ok(await page.eval(`Array.from(document.querySelectorAll('#ctx-menu .cm-label')).some(function(x){return x.textContent.indexOf('Word 文档（.docx）')>=0;})`), '导出菜单提供「Word 文档（.docx）…」入口');
    await menuPick('Word 文档（.docx）…');
    const wd = await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); if(!m) return {open:false}; return {open:true, title:(m.querySelector('.modal-head span')||{}).textContent, cards:m.querySelectorAll('.radio-card').length, checks:m.querySelectorAll('.check-row input').length, tip:(m.querySelector('.export-tip')||{}).textContent||''};})()`);
    ok(wd.open && wd.title === '导出 Word 文档（.docx）' && wd.cards === 3 && wd.checks >= 5, '导出 Word 对话框：3 个范围选项 + 图片/附件/批注/备注/表格选项');
    ok(wd.tip.indexOf('大纲') >= 0 && wd.tip.indexOf('OLE') >= 0 && wd.tip.indexOf('批注') >= 0 && wd.tip.indexOf('原始分辨率') >= 0, '对话框明确说明大纲层级、原生表格、原图嵌入、OLE 附件与 Word 批注');
    await page.shot(path.join(SHOTS, '84-word-export-dialog.png'));
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); bs[0].click();})()`); await sleep(250);
    // 生成 docx 并检查内容
    const res = await page.eval(`(async function(){
      window.__wordCapture = null;
      var orig = App.downloadBlob;
      App.downloadBlob = function(blob, filename){ window.__wordCapture = { blob: blob, filename: filename }; };
      try {
        var r = await WordExport.exportWord({ scope: 'current', notes: true, comments: true, attachments: true, images: true, tables: true });
        var blob = window.__wordCapture.blob;
        var buf = new Uint8Array(await blob.arrayBuffer());
        var txt = new TextDecoder('utf-8').decode(buf);
        var t = document.querySelector('#toast-root .toast:last-child');
        return JSON.stringify({ filename: r.filename, stats: r.stats, size: buf.length, name: window.__wordCapture.filename, hasDoc: txt.indexOf('<w:document') >= 0, hasOutline: txt.indexOf('<w:outlineLvl') >= 0, hasHeading: txt.indexOf('Heading1') >= 0, hasTable: txt.indexOf('<w:tbl>') >= 0, hasGridSpan: txt.indexOf('<w:gridSpan') >= 0, hasVMerge: txt.indexOf('<w:vMerge') >= 0, hasComments: txt.indexOf('<w:commentReference') >= 0 && txt.indexOf('<w:comments') >= 0, hasObject: txt.indexOf('<w:object') >= 0 && txt.indexOf('OLEObject') >= 0, hasEmbedding: txt.indexOf('word/embeddings/oleObject') >= 0, hasMedia: txt.indexOf('word/media/') >= 0 && txt.indexOf('word/media/image') >= 0, hasDrawing: txt.indexOf('<w:drawing>') >= 0, hasStyles: txt.indexOf('word/styles.xml') >= 0, hasCmtXml: txt.indexOf('word/comments.xml') >= 0, toast: t ? t.textContent : '' });
      } finally { App.downloadBlob = orig; }
    })()`);
    const rj = JSON.parse(res);
    console.log('   ', JSON.stringify(rj).slice(0, 420));
    ok(rj.name === rj.filename && /\.docx$/.test(rj.filename) && rj.size > 25000, '导出 Word 成功并下载：' + rj.filename + '（' + Math.round(rj.size / 1024) + ' KB）');
    ok(rj.stats.maps === 1 && rj.stats.images >= 1 && rj.stats.oleObjects >= 1 && rj.stats.comments >= 1, `统计正确：${rj.stats.maps} 张导图 / ${rj.stats.images} 张图片 / ${rj.stats.oleObjects} 个 OLE 附件 / ${rj.stats.comments} 条批注`);
    ok(rj.hasDoc && rj.hasOutline && rj.hasHeading && rj.hasStyles, 'Word 文档含大纲级别（Heading + outlineLvl）与样式表');
    ok(rj.hasTable && rj.hasGridSpan, 'Word 原生表格保留合并单元格（横向合并 gridSpan）');
    ok(rj.hasObject && rj.hasEmbedding && rj.hasCmtXml && rj.hasComments, '附件写入 OLE Package 嵌入对象，批注写入 Word 原生 comments.xml');
    ok(rj.hasMedia && rj.hasDrawing, '图片以原始数据写入 word/media 并在文档中绘制（小尺寸显示）');
    ok(rj.toast.indexOf('已导出 Word 文档') >= 0 && rj.toast.indexOf('批注') >= 0, '导出完成给出成功提示与统计');
    // 整个工作区 / 含子导图
    const statsAll = await page.eval(`(async function(){ var r = await WordExport.buildDocx({scope:'all'}); var txt = new TextDecoder('utf-8').decode(r.bytes); return JSON.stringify({stats:r.stats, size:r.bytes.length, filename:r.filename, hasVMerge: txt.indexOf('<w:vMerge') >= 0, hasGridSpan: txt.indexOf('<w:gridSpan') >= 0, hasTable: (txt.match(/<w:tbl>/g)||[]).length}); })()`);
    const sa = JSON.parse(statsAll);
    console.log('   ', JSON.stringify(sa));
    ok(sa.stats.maps === 6 && sa.stats.oleObjects >= 2 && sa.stats.comments >= 5 && sa.size > 60000, '导出整个工作区：' + sa.stats.maps + ' 张导图 / ' + sa.stats.images + ' 张图片 / ' + sa.stats.oleObjects + ' 个附件 / ' + sa.stats.comments + ' 条批注（' + Math.round(sa.size / 1024) + ' KB）');
    ok(sa.hasTable >= 3 && sa.hasGridSpan && sa.hasVMerge, '多张导图导出含 ' + sa.hasTable + ' 个原生表格，纵向/横向合并（vMerge / gridSpan）均保留');
    const statsSub = await page.eval(`(async function(){ var r = await WordExport.buildDocx({scope:'sub'}); return JSON.stringify({stats:r.stats, filename:r.filename}); })()`);
    ok(JSON.parse(statsSub).filename.indexOf('含子导图') >= 0 && JSON.parse(statsSub).stats.maps >= 1, '导出当前导图及下级子导图：' + JSON.parse(statsSub).filename);

    const errs = page.errors.filter(e => e.indexOf('favicon') < 0 && e.indexOf('127.0.0.1:18765') < 0);
    ok(errs.length === 0, '页面运行期间无控制台错误' + (errs.length ? '：' + errs.join(' | ') : ''));
    await page.shot(path.join(SHOTS, '85-word-test-done.png'));
  } catch (e) {
    fail++;
    console.error('SCENARIO CRASH:', e && e.stack ? e.stack : e);
  } finally {
    await b.close();
  }
  console.log(`\n结果：${pass} 通过，${fail} 失败`);
  process.exit(fail ? 1 : 0);
})();
