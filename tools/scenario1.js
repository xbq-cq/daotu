/* 交互场景测试 1：切换导图、表格框选合并/对齐、批注、下钻上钻、键盘新增节点、拖拽、搜索 */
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
    await sleep(400);

    /* ---------- 工具 ---------- */
    const rectOfNode = (id) => page.eval(`(function(){var r=Renderer.nodeScreenRect(${JSON.stringify(id)}); return r?{x:r.cx,y:(r.top+r.bottom)/2,left:r.left,top:r.top,w:r.width,h:r.height}:null;})()`);
    const rectOfExpr = (expr) => page.eval(`(function(){var e=${expr}; if(!e) return null; var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,left:r.left,top:r.top,w:r.width,h:r.height};})()`);
    const st = () => page.eval(`(function(){var m=Store.currentMap(); return {mapId:m.id,title:m.title,sel:App.ui.selection.slice(),tableSel:App.ui.tableSel?JSON.parse(JSON.stringify(App.ui.tableSel)):null,editing:App.ui.editing?App.ui.editing.type:null,zoom:App.ui.zoom};})()`);
    async function clickText(containerSel, text) {
      const r = await page.eval(`(function(){var bs=document.querySelectorAll(${JSON.stringify(containerSel)}); for(var i=0;i<bs.length;i++){ if(bs[i].textContent.trim()===${JSON.stringify(text)}){ bs[i].scrollIntoView({block:'center'}); var r=bs[i].getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; } } return null;})()`);
      if (!r) throw new Error('找不到按钮: ' + containerSel + ' / ' + text);
      await page.click(r.x, r.y, { wait: 260 });
    }
    async function clickAlign(groupLabel, btnText) {
      const r = await page.eval(`(function(){var gs=document.querySelectorAll('#table-bar .fgroup'); for(var i=0;i<gs.length;i++){ var lab=gs[i].querySelector('.fsmall-label'); if(lab && lab.textContent.trim()===${JSON.stringify(groupLabel)}){ var bs=gs[i].querySelectorAll('button'); for(var j=0;j<bs.length;j++){ if(bs[j].textContent.trim()===${JSON.stringify(btnText)}){ var r=bs[j].getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; } } } } return null;})()`);
      if (!r) throw new Error('找不到对齐按钮: ' + groupLabel + '/' + btnText);
      await page.click(r.x, r.y, { wait: 260 });
    }

    /* ---------- 1. 切换到「第二章 存货」 ---------- */
    sec('切换导图（第二章 存货 · 经典主题 · 含表格节点）');
    const r2 = await rectOfExpr(`document.querySelector('.map-item[data-map="m_ch2"]')`);
    ok(!!r2, '侧栏存在 m_ch2 条目');
    await page.click(r2.x, r2.y, { wait: 350 });
    let s = await st();
    ok(s.mapId === 'm_ch2', '当前导图切换到 m_ch2，实际 ' + s.mapId);
    const ch2 = await page.eval(`(function(){var m=Store.currentMap(); return {nodes:document.querySelectorAll('#node-layer .mm-node').length,total:Object.keys(m.nodes).length,visible:Renderer.L.visibleCount,theme:m.theme,table:!!m.nodes['c2_table'].table,bounds:Renderer.L.bounds,zoom:App.ui.zoom,barHidden:document.getElementById('table-bar').hidden};})()`);
    ok(ch2.theme === 'classic', '主题为 classic');
    ok(ch2.table === true, '表格节点存在');
    ok(ch2.nodes === ch2.visible && ch2.total > 30, `可见节点数与布局一致 ${ch2.nodes}/${ch2.visible}，总数 ${ch2.total}`);
    ok(ch2.barHidden === true, '未选表格时表格工具栏隐藏');
    console.log('   zoom=', ch2.zoom, 'bounds=', Math.round(ch2.bounds.w), 'x', Math.round(ch2.bounds.h));
    await page.shot(path.join(SHOTS, '02-ch2.png'));

    /* ---------- 2. 单击表格节点 → 表格工具栏 ---------- */
    sec('表格：选中、框选、合并、拆分、对齐');
    const tblNode = await rectOfNode('c2_table');
    ok(!!tblNode, '表格节点在可见区域内');
    await page.click(tblNode.x, tblNode.y, { wait: 300 });
    s = await st();
    ok(s.sel[0] === 'c2_table' && s.tableSel && s.tableSel.nodeId === 'c2_table', '点击表格单元格后选中表格节点并建立单元格选区: ' + JSON.stringify(s.tableSel));
    const barVis = await page.eval(`!document.getElementById('table-bar').hidden`);
    ok(barVis === true, '表格浮动工具栏显示');
    ok(await page.eval(`document.getElementById('statusbar').textContent.indexOf('表格选区') >= 0 || document.querySelector('#table-bar .fbtn')!==null`), '表格按钮已渲染');
    await page.shot(path.join(SHOTS, '03-table-toolbar.png'));

    /* 框选 (2,0) → (3,1) 四个单元格并合并 */
    const c20 = await rectOfExpr(`document.querySelector('.mm-td[data-node="c2_table"][data-r="2"][data-c="0"]')`);
    const c31 = await rectOfExpr(`document.querySelector('.mm-td[data-node="c2_table"][data-r="3"][data-c="1"]')`);
    ok(!!c20 && !!c31, '目标单元格存在 (r2c0 / r3c1)');
    await page.drag(c20.x, c20.y, c31.x, c31.y, 10);
    s = await st();
    ok(s.tableSel && s.tableSel.r1 === 2 && s.tableSel.c1 === 0 && s.tableSel.r2 === 3 && s.tableSel.c2 === 1, '拖动框选得到 2×2 选区: ' + JSON.stringify(s.tableSel));
    const selCount = await page.eval(`document.querySelectorAll('.mm-td.mm-sel').length`);
    ok(selCount === 4, '选区高亮 4 个单元格，实际 ' + selCount);
    await page.shot(path.join(SHOTS, '04-table-range.png'));

    const mergeDisabled = await page.eval(`(function(){var bs=document.querySelectorAll('#table-bar .fbtn'); for(var i=0;i<bs.length;i++) if(bs[i].textContent.trim()==='合并') return bs[i].disabled; return null;})()`);
    ok(mergeDisabled === false, '合并按钮可用');
    await clickText('#table-bar .fbtn', '合并');
    let tinfo = await page.eval(`(function(){var t=Store.currentMap().nodes['c2_table'].table; var c=t.cells[2][0]; return {rs:c.rs||1,cs:c.cs||1,text:c.text,cells30:t.cells[3][0],cells31:t.cells[3][1],ts:JSON.parse(JSON.stringify(App.ui.tableSel))};})()`);
    ok(tinfo.rs === 2 && tinfo.cs === 2, `合并后锚点跨度 2×2（实际 ${tinfo.rs}×${tinfo.cs}）`);
    ok(tinfo.text === '先进先出法\n假设先购入的存货先发出，期末存货成本接近现行市场价\n月末一次加权平均法\n月末一次计算加权平均单价，平时只登记数量不登记金额', '合并保留 4 格文字（换行并入）：' + JSON.stringify(tinfo.text));
    ok(tinfo.cells30 === null && tinfo.cells31 === null, '被合并的单元格清空为 null');
    ok(tinfo.ts.r1 === 2 && tinfo.ts.c1 === 0 && tinfo.ts.r2 === 2 && tinfo.ts.c2 === 0, '合并后选区收缩到锚点');
    await page.shot(path.join(SHOTS, '05-table-merged.png'));

    /* 拆分 */
    await clickText('#table-bar .fbtn', '拆分');
    tinfo = await page.eval(`(function(){var t=Store.currentMap().nodes['c2_table'].table; var c=t.cells[2][0]; return {rs:c.rs||1,cs:c.cs||1,text:c.text,c31:t.cells[3][1],n21:t.cells[2][1].text};})()`);
    ok(tinfo.rs === 1 && tinfo.cs === 1, '拆分后锚点恢复 1×1');
    ok(tinfo.text === '先进先出法\n假设先购入的存货先发出，期末存货成本接近现行市场价\n月末一次加权平均法\n月末一次计算加权平均单价，平时只登记数量不登记金额', '拆分后文字保留在左上角');
    ok(tinfo.c31 && tinfo.c31.text === '' && tinfo.n21 === '', '其余拆分出的单元格为空');
    await page.shot(path.join(SHOTS, '06-table-split.png'));

    /* 撤销两次 → 回到合并状态 → 再撤销回到未合并 */
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 240 });
    let u1 = await page.eval(`(function(){var t=Store.currentMap().nodes['c2_table'].table; var c=t.cells[2][0]; return {rs:c.rs||1,cs:c.cs||1,undoLabel:Store.canUndo()?Store.undoLabel():''};})()`);
    ok(u1.rs === 2 && u1.cs === 2, 'Ctrl+Z 撤销拆分，恢复合并状态');
    await page.key('y', { code: 'KeyY', vk: 89, modifiers: 2, wait: 240 });
    let u2 = await page.eval(`(function(){var t=Store.currentMap().nodes['c2_table'].table; var c=t.cells[2][0]; return {rs:c.rs||1,cs:c.cs||1};})()`);
    ok(u2.rs === 1 && u2.cs === 1, 'Ctrl+Y 重做拆分');
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, modifiers: 2, wait: 150 });
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 240 });
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 240 });
    u2 = await page.eval(`(function(){var t=Store.currentMap().nodes['c2_table'].table; var c=t.cells[2][0]; return {rs:c.rs||1,cs:c.cs||1,text:c.text};})()`);
    ok(u2.rs === 1 && u2.cs === 1 && u2.text === '先进先出法', '连续撤销回到合并前（单元格还原）：' + JSON.stringify(u2));

    /* 对齐：单击选中单元格 → 双击进入编辑（FmtBar）→ Esc 取消；再 Shift+点击扩展选区 */
    const h10 = await rectOfExpr(`document.querySelector('.mm-td[data-node="c2_table"][data-r="1"][data-c="0"]')`);
    await page.click(h10.x, h10.y, { wait: 280 });
    s = await st();
    ok(s.editing === null && s.tableSel && s.tableSel.r1 === 1 && s.tableSel.c1 === 0 && s.tableSel.r2 === 1 && s.tableSel.c2 === 0, '单击单元格只选中、不进入编辑: ' + JSON.stringify(s.tableSel));
    ok(await page.eval(`!document.getElementById('table-bar').hidden`), '选中单元格后表格工具栏保持显示');
    await page.dblclick(h10.x, h10.y);
    await sleep(320);
    s = await st();
    ok(s.editing === 'cell', '双击单元格进入文字编辑（editing=' + s.editing + '）');
    ok(await page.eval(`!document.getElementById('fmt-bar').hidden && document.getElementById('table-bar').hidden`), '编辑时显示文字格式条、表格工具栏让位');
    await page.key('Escape', { code: 'Escape', vk: 27, wait: 250 });
    ok((await st()).editing === null, 'Esc 取消编辑，保留单元格选区');
    const h10b = await rectOfExpr(`document.querySelector('.mm-td[data-node="c2_table"][data-r="1"][data-c="0"]')`);
    await page.click(h10b.x, h10b.y, { wait: 250 });
    const h12b = await rectOfExpr(`document.querySelector('.mm-td[data-node="c2_table"][data-r="1"][data-c="2"]')`);
    await page.click(h12b.x, h12b.y, { modifiers: 8, wait: 280 });
    s = await st();
    ok(s.tableSel && s.tableSel.r1 === 1 && s.tableSel.c1 === 0 && s.tableSel.r2 === 1 && s.tableSel.c2 === 2, 'Shift+点击扩展选区为 (1,0)-(1,2): ' + JSON.stringify(s.tableSel));
    await clickAlign('水平', '中');
    await clickAlign('垂直', '中');
    await clickText('#table-bar .fbtn, #table-bar .fgroup button', 'B');
    tinfo = await page.eval(`(function(){var t=Store.currentMap().nodes['c2_table'].table; return {a:t.cells[1][0],b:t.cells[1][1],c:t.cells[1][2]};})()`);
    ok(tinfo.a.h === 'center' && tinfo.b.h === 'center' && tinfo.c.h === 'center', '水平居中写入三格: ' + [tinfo.a.h, tinfo.b.h, tinfo.c.h]);
    ok(tinfo.a.v === 'middle' && tinfo.b.v === 'middle' && tinfo.c.v === 'middle', '垂直居中写入三格');
    ok(tinfo.a.bold === true && tinfo.b.bold === true, '加粗写入三格');
    await page.shot(path.join(SHOTS, '07-table-aligned.png'));
    /* 颜色输入（JS 赋值 + change 事件） */
    await page.eval(`(function(){var inp=document.querySelector('#table-bar .fcolor input[type=color]'); inp.value='#FFF3BF'; inp.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(260);
    const bgc = await page.eval(`Store.currentMap().nodes['c2_table'].table.cells[1][1].bg`);
    ok(bgc === '#fff3bf' || bgc === '#FFF3BF', '底色写入单元格: ' + bgc);
    await page.shot(path.join(SHOTS, '08-table-colors.png'));

    /* ---------- 3. 节点选中 & 批注面板 ---------- */
    sec('节点属性面板：批注、附件、备注');
    const endNode = await rectOfNode('c2_end');
    await page.click(endNode.x, endNode.y, { wait: 320 });
    s = await st();
    ok(s.sel[0] === 'c2_end', '点击节点 c2_end 选中');
    const inspInfo = await page.eval(`(function(){var b=document.getElementById('insp-body'); return {tab:App.ui.inspectorTab, secs:b.querySelectorAll('.sec').length, text:b.textContent.slice(0,80), hasTableBar:!document.getElementById('table-bar').hidden, hasQuickBar:!document.getElementById('node-bar').hidden};})()`);
    ok(inspInfo.tab === 'node' && inspInfo.secs >= 6, '节点属性面板渲染 section 数 ' + inspInfo.secs);
    ok(inspInfo.hasTableBar === false, '选中普通节点时表格工具栏隐藏');
    ok(inspInfo.hasQuickBar === true, '顶部快捷操作条显示');
    await page.shot(path.join(SHOTS, '09-node-inspector.png'));

    /* 通过弹窗添加批注（支持 Markdown 实时预览） */
    const beforeC = await page.eval(`(Store.currentMap().nodes['c2_end'].comments||[]).length`);
    await page.eval(`(function(){var bs=document.querySelectorAll('#insp-body [data-sec="comments"] button'); if(bs[0]) bs[0].scrollIntoView({block:'center'});})()`);
    await sleep(150);
    await clickText('#insp-body [data-sec="comments"] button.btn', '打开批注窗口（' + beforeC + ' 条）');
    await sleep(320);
    const dlgOpen = await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); return {open:!!m, title:m?m.querySelector('.modal-head span').textContent:'', hasTextarea:!!(m&&m.querySelector('.cm-add-box textarea')), items:m?m.querySelectorAll('.cm-dialog-list .comment-item').length:0};})()`);
    ok(dlgOpen.open && dlgOpen.title === '批注' && dlgOpen.hasTextarea, '点击打开批注弹窗（列表 ' + dlgOpen.items + ' 条）');
    const ta = await rectOfExpr(`document.querySelector('#modal-root .cm-add-box textarea')`);
    await page.click(ta.x, ta.y, { wait: 140 });
    await page.insertText('**界面测试批注**：可变现净值计算别漏税费 `相关税费`');
    await sleep(220);
    const prevHtml = await page.eval(`document.querySelector('#modal-root .cm-add-box .md-view').innerHTML`);
    ok(prevHtml.indexOf('<strong>界面测试批注</strong>') >= 0 && prevHtml.indexOf('<code>相关税费</code>') >= 0, 'Markdown 实时预览渲染正确');
    const addBtn = await rectOfExpr(`(function(){var bs=document.querySelectorAll('#modal-root .cm-add-foot .btn'); for(var i=0;i<bs.length;i++){ if(bs[i].textContent.trim()==='添加批注') return bs[i]; } return null;})()`);
    await page.click(addBtn.x, addBtn.y, { wait: 480 });
    const afterC = await page.eval(`(Store.currentMap().nodes['c2_end'].comments||[]).length`);
    ok(afterC === beforeC + 1, `弹窗添加批注成功 ${beforeC} → ${afterC}`);
    const lastCm = await page.eval(`(function(){var n=Store.currentMap().nodes['c2_end']; var b=Renderer.nodeEl('c2_end').querySelector('.mm-badge[data-badge="comments"]'); return {text:n.comments[n.comments.length-1].text, badge:b?b.textContent:'', dialogItems:document.querySelectorAll('#modal-root .cm-dialog-list .comment-item').length, rendered:document.querySelector('#modal-root .cm-dialog-list').innerHTML.indexOf('<strong>界面测试批注</strong>')>=0};})()`);
    ok(lastCm.text.indexOf('界面测试批注') >= 0 && lastCm.badge.indexOf(String(afterC)) >= 0, '批注写入数据，节点 💬 角标更新为 ' + lastCm.badge);
    ok(lastCm.rendered && lastCm.dialogItems === afterC, '弹窗列表即时刷新并渲染 Markdown（' + lastCm.dialogItems + ' 条）');
    await page.shot(path.join(SHOTS, '10-comment-dialog.png'));
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); if(bs[0]) bs[0].click();})()`);
    await sleep(260);
    ok(await page.eval(`document.getElementById('modal-root').hidden`), '关闭批注弹窗');

    /* 保存后刷新页面，验证持久化 & 重新加载 */
    await page.eval(`Store.flush()`);
    await sleep(500);
    await page.reload();
    await sleep(1400);
    const persisted = await page.eval(`(function(){var ws=Store.workspace; var m=ws.maps.filter(function(x){return x.id==='m_ch2';})[0]; var t=m.nodes['c2_table'].table; return {active:ws.activeMapId, comment:m.nodes['c2_end'].comments.length, a:t.cells[1][1], nodes:Object.keys(m.nodes).length};})()`);
    ok(persisted.active === 'm_ch2', '刷新后停留/恢复到 m_ch2，实际 ' + persisted.active);
    ok(persisted.comment === afterC, '刷新后批注仍在');
    ok(persisted.a.h === 'center' && persisted.a.v === 'middle' && persisted.a.bold === true && persisted.a.bg, '刷新后表格对齐/加粗/底色仍在: ' + JSON.stringify(persisted.a));
    ok(!!(await page.eval('Renderer.L')), '刷新后画布重新渲染');
    await page.shot(path.join(SHOTS, '11-after-reload.png'));

    /* ---------- 4. 下钻 / 上钻 ---------- */
    sec('下钻 / 上钻');
    const rRoot = await rectOfExpr(`document.querySelector('.map-item[data-map="m_root"]')`);
    await page.click(rRoot.x, rRoot.y, { wait: 350 });
    s = await st();
    ok(s.mapId === 'm_root', '回到总导图 m_root');
    const chip = await rectOfExpr(`Renderer.nodeEl('ch1').querySelector('.mm-drill-chip')`);
    ok(!!chip, '第一章节点有下钻标签');
    await page.click(chip.x, chip.y, { wait: 420 });
    s = await st();
    ok(s.mapId === 'm_ch1', '点击下钻标签进入 m_ch1，实际 ' + s.mapId);
    const bc = await page.eval(`(function(){return {up:!!document.querySelector('#breadcrumb .bc-up'), items:Array.prototype.map.call(document.querySelectorAll('#breadcrumb .bc-item'),function(x){return x.textContent;}), drillUpDisabled:document.getElementById('btn-drill-up').disabled};})()`);
    ok(bc.up === true && bc.items.join('>') === '会计 · 总导图>第一章 总论', '面包屑显示「会计 · 总导图 › 第一章 总论」: ' + bc.items.join('>'));
    ok(bc.drillUpDisabled === false, '上钻按钮可用');
    await page.shot(path.join(SHOTS, '12-drilled-ch1.png'));

    /* 再下钻一层？m_ch1 没有子导图；测试 Alt+↑ 上钻 */
    await page.key('ArrowUp', { code: 'ArrowUp', vk: 38, modifiers: 1, wait: 420 });
    s = await st();
    ok(s.mapId === 'm_root' && s.sel[0] === 'ch1', 'Alt+↑ 上钻回 m_root 并定位 ch1: ' + JSON.stringify(s.sel));
    await page.shot(path.join(SHOTS, '13-drillup.png'));

    /* ---------- 5. 键盘：Tab 新增子节点 + Enter 保存 ---------- */
    sec('键盘：Tab 新增子节点、Enter 新增同级、F2 编辑');
    const n0 = await page.eval(`Object.keys(Store.currentMap().nodes).length`);
    await page.key('Tab', { code: 'Tab', vk: 9, wait: 420 });
    s = await st();
    ok(s.editing === 'node' && s.sel.length === 1, 'Tab 新建子节点并进入编辑: ' + JSON.stringify(s.sel));
    await page.insertText('新增测试节点');
    await page.key('Enter', { code: 'Enter', vk: 13, wait: 420 });
    const n1info = await page.eval(`(function(){var m=Store.currentMap(); var id=App.ui.selection[0]; return {n:Object.keys(m.nodes).length,text:m.nodes[id]&&m.nodes[id].text,parent:Store.parentOf(m,id)&&Store.parentOf(m,id).id,editing:!!App.ui.editing};})()`);
    ok(n1info.n === n0 + 1 && n1info.text === '新增测试节点' && n1info.parent === 'ch1', '新节点「新增测试节点」挂在 ch1 下: ' + JSON.stringify(n1info));
    ok(n1info.editing === false, 'Enter 后退出编辑');
    /* Enter 新增同级 */
    await page.key('Enter', { code: 'Enter', vk: 13, wait: 420 });
    await page.insertText('同级节点A');
    await page.key('Enter', { code: 'Enter', vk: 13, wait: 420 });
    const sibInfo = await page.eval(`(function(){var m=Store.currentMap(); var ch=m.nodes['ch1'].children; var id=ch[ch.length-1]; return {text:m.nodes[id].text, idx:ch.indexOf(App.ui.selection[0]), len:ch.length};})()`);
    ok(sibInfo.text === '同级节点A', 'Enter 新建同级节点并保存: ' + JSON.stringify(sibInfo));
    await page.shot(path.join(SHOTS, '14-keyboard-nodes.png'));

    /* ---------- 6. 拖拽调整层级 ---------- */
    sec('拖拽节点（作为子节点 / 同级排序）');
    const dragId = sibInfo && (await page.eval(`App.ui.selection[0]`));
    const srcRect = await rectOfNode(dragId);
    const tgtRect = await rectOfNode('ch2');
    await page.drag(srcRect.x, srcRect.y, tgtRect.x, tgtRect.y + 2, 12);
    const moved = await page.eval(`(function(){var m=Store.currentMap(); var p=Store.parentOf(m,${JSON.stringify(dragId)}); return {parent:p&&p.id, ch2kids:m.nodes['ch2'].children.length};})()`);
    ok(moved.parent === 'ch2', '拖动节点到 ch2 中部 → 成为其子节点（实际父节点 ' + moved.parent + '）');
    await page.shot(path.join(SHOTS, '15-dragged.png'));
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 300 });
    const movedBack = await page.eval(`(function(){var m=Store.currentMap(); var p=Store.parentOf(m,${JSON.stringify(dragId)}); return p&&p.id;})()`);
    ok(movedBack === 'ch1', 'Ctrl+Z 撤销拖拽，节点回到 ch1: ' + movedBack);

    /* ---------- 7. 搜索（跨导图 + 结果列表） ---------- */
    sec('搜索（跨导图 + 结果列表）');
    const siRect = await rectOfExpr(`document.getElementById('search-input')`);
    await page.click(siRect.x, siRect.y, { wait: 120 });
    await page.insertText('存货');
    await sleep(650);
    const searchInfo = await page.eval(`(function(){
      var s=App.ui.search, panel=document.getElementById('search-panel');
      var rows=panel.querySelectorAll('.sp-row');
      var maps={}; Array.prototype.forEach.call(panel.querySelectorAll('.sp-map'),function(x){maps[x.textContent]=1;});
      return {q:s.query, open:s.open, results:s.results.length, rows:rows.length, panelHidden:panel.hidden, maps:Object.keys(maps),
        count:document.getElementById('search-count').textContent, curMapMatches:s.matches.length,
        curEls:document.querySelectorAll('.mm-search-hit,.mm-search-cur').length, hasMark:panel.querySelectorAll('mark').length};
    })()`);
    console.log('   ', JSON.stringify(searchInfo));
    ok(searchInfo.q === '存货' && searchInfo.open && searchInfo.panelHidden === false && searchInfo.rows > 3, '搜索弹出结果列表，共 ' + searchInfo.results + ' 条（显示 ' + searchInfo.rows + ' 行）');
    ok(searchInfo.maps.length >= 2 && searchInfo.maps.indexOf('会计 · 总导图') >= 0 && searchInfo.maps.indexOf('第二章 存货') >= 0, '从总导图搜索覆盖下级子导图：' + searchInfo.maps.join('、'));
    ok(/^共 \d+ 条$/.test(searchInfo.count) && searchInfo.hasMark > 0, '搜索计数「' + searchInfo.count + '」+ 关键词高亮');
    await page.shot(path.join(SHOTS, '16-search-list.png'));
    /* 点击一条属于子导图 m_ch2 的结果 → 自动切图并选中定位 */
    const pickIdx = await page.eval(`(function(){for(var i=0;i<App.ui.search.results.length;i++){ if(App.ui.search.results[i].mapId==='m_ch2') return i; } return -1;})()`);
    ok(pickIdx >= 0, '结果中包含子导图 m_ch2 的节点（索引 ' + pickIdx + '）');
    const rowRect = await page.eval(`(function(){var r=document.querySelectorAll('#search-panel .sp-row')[${pickIdx}]; if(!r) return null; r.scrollIntoView({block:'nearest'}); var b=r.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2};})()`);
    await page.click(rowRect.x, rowRect.y, { wait: 650 });
    const afterOpen = await page.eval(`(function(){var m=Store.currentMap(); return {mapId:m.id, sel:App.ui.selection.slice(), panelHidden:document.getElementById('search-panel').hidden, input:document.getElementById('search-input').value, cur:(App.ui.search.current||''), matches:App.ui.search.matches.length, open:App.ui.search.open};})()`);
    console.log('   ', JSON.stringify(afterOpen));
    ok(afterOpen.mapId === 'm_ch2' && afterOpen.sel.length === 1 && afterOpen.sel[0] === afterOpen.cur, '点击结果自动切到子导图 m_ch2 并选中/定位节点：' + afterOpen.sel[0]);
    ok(afterOpen.panelHidden === true && afterOpen.open === false && afterOpen.input === '存货', '打开后关闭结果列表并保留关键词');
    await page.shot(path.join(SHOTS, '17-search-opened.png'));
    await page.key('Escape', { code: 'Escape', vk: 27, wait: 150 });
    await page.eval(`App.clearSearch(false)`);
    const cleared = await page.eval(`({q:App.ui.search.query, v:document.getElementById('search-input').value})`);
    ok(cleared.q === '' && cleared.v === '', '清空搜索');
    /* 回到总导图再导出（导出默认打开当前导图） */
    await page.eval(`App.openMap('m_root'); App.ui.selection = []; Renderer.fitView();`);
    await sleep(350);

    /* ---------- 8. 导出网页 HTML（直接构建并写盘） ---------- */
    sec('导出网页（构建 HTML）');
    const html = await page.eval(`Exporter.buildViewerHTML(Exporter.buildExportData({scope:'all', notes:true, comments:true, attachments:true}))`);
    ok(typeof html === 'string' && html.length > 50000, 'HTML 构建成功，长度 ' + html.length);
    ok(html.indexOf('window.__MM_DATA__') > 0 && html.indexOf('createViewerRuntime') > 0 && html.indexOf('mmv-root') > 0, 'HTML 内含数据、查看器运行时与挂载节点');
    ok(html.indexOf('会计信息质量要求') > 0 && html.indexOf('界面测试批注') > 0, 'HTML 内包含导图内容与新增批注');
    const outHtml = path.join(SHOTS, 'export-test.html');
    fs.mkdirSync(SHOTS, { recursive: true });
    fs.writeFileSync(outHtml, html, 'utf-8');
    console.log('   已写入 ' + outHtml + '（' + Math.round(html.length / 1024) + ' KB）');

    console.log('\n页面错误：', page.errors.length ? page.errors : '无');
    console.log(`\n结果：${pass} 通过，${fail} 失败`);
  } catch (e) {
    console.error('\nSCENARIO CRASH:', e && e.stack || e);
    try { await page.shot(path.join(SHOTS, 'crash.png')); } catch (err) { /* ignore */ }
    console.log('页面错误：', page.errors);
    fail++;
  } finally {
    await b.close();
    process.exit(fail ? 1 : 0);
  }
})();
