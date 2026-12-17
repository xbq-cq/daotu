/* 交互场景测试 10：第五轮增强
   实时保存与保存位置 · 多选/框选/批量移动/批量删除 · 插入表格自定义行列 ·
   表格直接输入与键盘切换/清空 · 项目符号与编号列表 · 拖拽调整行高列宽 ·
   Markdown 表格渲染 · 大纲视图显示表格 · 横向视图横向滚动 · 粘贴外部表格（HTML/TSV/Markdown） */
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
    await sleep(800);
    fs.mkdirSync(SHOTS, { recursive: true });
    const rectOfExpr = (expr) => page.eval(`(function(){var e=${expr}; if(!e) return null; e.scrollIntoView&&e.scrollIntoView({block:'center'}); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,left:r.left,top:r.top,w:r.width,h:r.height,right:r.right,bottom:r.bottom};})()`);
    const clickSel = async (sel, mods) => { const r = await rectOfExpr(`document.querySelector(${JSON.stringify(sel)})`); if (!r) throw new Error('not found ' + sel); await page.click(r.x, r.y, { modifiers: mods || 0, wait: 300 }); };
    const key = (k, opts) => page.key(k, Object.assign({ wait: 280 }, opts || {}));

    /* ============ 1. 实时保存与保存位置 ============ */
    sec('1. 实时保存与保存位置');
    const save0 = await page.eval(`(function(){ var st=document.getElementById('save-status').querySelector('.txt').textContent; return JSON.stringify({st:st, idb:Store.isUsingIdb(), ls:!!localStorage.getItem('situ-mindmap-ws-v1')});})()`);
    const s0 = JSON.parse(save0);
    ok(s0.st.indexOf('已保存') >= 0 && s0.ls, '启动后显示已保存，且已写入本地存储（IndexedDB=' + s0.idb + '，localStorage 备份存在）');
    await page.eval(`Store.setMapProps('m_ch2', { title: Store.currentMap().title }, '测试保存');`).catch(() => {});
    await page.eval(`App.openMap('m_ch2')`); await sleep(400);
    await page.eval(`Store.updateNode('m_ch2', 'c2_root', { note: (Store.currentMap().nodes['c2_root'].note || '') + ' ' }, '测试实时保存');`); await sleep(650);
    const save1 = JSON.parse(await page.eval(`JSON.stringify({st:document.getElementById('save-status').querySelector('.txt').textContent, title:document.getElementById('save-status').title})`));
    ok(/^已保存( \d{2}:\d{2}:\d{2})?$/.test(save1.st.trim()) && save1.title.indexOf('IndexedDB') >= 0, '修改后约 0.3 秒内自动保存并更新状态栏：' + save1.st + '（' + save1.title + '）');
    await page.eval(`App.showStorageInfo()`); await sleep(250);
    const infoTxt = await page.eval(`document.querySelector('#modal-root .modal-body').textContent`);
    ok(infoTxt.indexOf('实时保存') >= 0 && infoTxt.indexOf('IndexedDB') >= 0 && infoTxt.indexOf('situ-mindmap') >= 0 && infoTxt.indexOf('localStorage') >= 0 && infoTxt.indexOf('situ-mindmap-ws-v1') >= 0, '「文件 → 数据保存在哪里？」说明 IndexedDB(situ-mindmap/kv/workspace) 与 localStorage 备份键');
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); bs[0].click();})()`); await sleep(200);

    /* ============ 2. 多选、框选、批量移动、批量删除 ============ */
    sec('2. 多节点选择 / 框选 / 批量移动到节点 / 批量删除');
    const ids = JSON.parse(await page.eval(`(function(){var mid=Store.newMap('第五轮测试'); var m=Store.mapById(mid); var r=m.rootId; var a=Store.addChild(mid,r,'节点A'); var b=Store.addChild(mid,r,'节点B'); var c=Store.addChild(mid,r,'节点C'); var d=Store.addChild(mid,r,'节点D'); App.openMap(mid); return JSON.stringify({mid:mid,a:a,b:b,c:c,d:d});})()`));
    await sleep(450);
    await page.eval(`Renderer.fitView(); App.ui.selection=[]; App.refresh();`); await sleep(350);
    const nodeRect = (id) => page.eval(`(function(){var r=Renderer.nodeScreenRect(${JSON.stringify(id)}); return r?{x:r.cx,y:r.top+r.height/2}:null;})()`);
    const ra = await nodeRect(ids.a), rb = await nodeRect(ids.b), rc = await nodeRect(ids.c);
    await page.click(ra.x, ra.y, { wait: 280 });
    await page.click(rb.x, rb.y, { modifiers: 2, wait: 280 });
    await page.click(rc.x, rc.y, { modifiers: 8, wait: 280 });
    const sel3 = await page.eval(`App.ui.selection.slice()`);
    ok(sel3.length === 3 && sel3.indexOf(ids.a) >= 0 && sel3.indexOf(ids.b) >= 0 && sel3.indexOf(ids.c) >= 0, 'Ctrl+单击 / Shift+单击可多选节点（已选 ' + sel3.length + ' 个）');
    const multiPanel = await page.eval(`(function(){var h=document.querySelector('#insp-body .sec-title'); return {t:h?h.textContent:'', btns:Array.from(document.querySelectorAll('#insp-body .btn')).map(function(b){return b.textContent;})};})()`);
    ok(multiPanel.t.indexOf('已选中 3 个节点') >= 0 && multiPanel.btns.some(x => x.indexOf('批量移动到节点') >= 0) && multiPanel.btns.some(x => x.indexOf('删除所选节点') >= 0), '右侧多选面板提供「批量移动到节点… / 删除所选节点 / 复制 / 剪切 / 创建副本」');
    await clickSel('#insp-body .btn.primary');
    await sleep(250);
    const hint = await page.eval(`document.getElementById('rel-hint').hidden === false && document.getElementById('rel-hint').textContent`);
    ok(hint && hint.indexOf('批量移动') >= 0, '进入批量移动点选模式并显示提示');
    const rd = await nodeRect(ids.d);
    await page.click(rd.x, rd.y, { wait: 450 });
    const moved = JSON.parse(await page.eval(`(function(){var m=Store.currentMap(); return JSON.stringify({pa:Store.parentOf(m,${JSON.stringify(ids.a)}).id,pb:Store.parentOf(m,${JSON.stringify(ids.b)}).id,pc:Store.parentOf(m,${JSON.stringify(ids.c)}).id, toast:(document.querySelector('#toast-root .toast:last-child')||{}).textContent});})()`));
    ok(moved.pa === ids.d && moved.pb === ids.d && moved.pc === ids.d && moved.toast.indexOf('已把 3 个节点移动') >= 0, '批量移动到目标节点：A/B/C 都成为 D 的子节点');
    await page.shot(path.join(SHOTS, '110-batch-move.png'));
    await key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 420 });
    const undone = await page.eval(`(function(){var m=Store.currentMap(); return JSON.stringify({pa:Store.parentOf(m,${JSON.stringify(ids.a)}).id,pb:Store.parentOf(m,${JSON.stringify(ids.b)}).id,pc:Store.parentOf(m,${JSON.stringify(ids.c)}).id});})()`);
    const u = JSON.parse(undone);
    const rootId = await page.eval(`Store.currentMap().rootId`);
    ok(u.pa === rootId && u.pb === rootId && u.pc === rootId, 'Ctrl+Z 撤销批量移动，节点回到原父节点');
    // 批量删除 + 撤销
    await page.eval(`App.setSelection([${JSON.stringify(ids.a)},${JSON.stringify(ids.b)}]);`); await sleep(250);
    await key('Delete', { code: 'Delete', vk: 46, wait: 350 });
    const del = await page.eval(`(function(){var m=Store.currentMap(); return JSON.stringify({a:!!m.nodes[${JSON.stringify(ids.a)}], b:!!m.nodes[${JSON.stringify(ids.b)}], c:!!m.nodes[${JSON.stringify(ids.c)}]});})()`);
    ok(!JSON.parse(del).a && !JSON.parse(del).b && JSON.parse(del).c, '批量删除所选多个节点（未选节点保留）');
    await key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 420 });
    const undel = await page.eval(`(function(){var m=Store.currentMap(); return JSON.stringify({a:!!m.nodes[${JSON.stringify(ids.a)}], b:!!m.nodes[${JSON.stringify(ids.b)}]});})()`);
    ok(JSON.parse(undel).a && JSON.parse(undel).b, 'Ctrl+Z 恢复批量删除的节点');
    // Ctrl+A 全选非根节点
    await page.eval(`App.setSelection([]);`); await sleep(200);
    await key('a', { code: 'KeyA', vk: 65, modifiers: 2, wait: 300 });
    const allSel = await page.eval(`JSON.stringify({n:App.ui.selection.length, root:App.ui.selection.indexOf(Store.currentMap().rootId)})`);
    ok(JSON.parse(allSel).n === 4 && JSON.parse(allSel).root < 0, 'Ctrl+A 全选当前导图全部非根节点（4 个）');
    // Shift+空白拖动框选
    await page.eval(`App.setSelection([]); Renderer.fitView(); App.refresh();`); await sleep(350);
    const pts = JSON.parse(await page.eval(`(function(){var vp=document.getElementById('viewport').getBoundingClientRect(); function blank(x,y){var e=document.elementFromPoint(x,y); return e && !e.closest('.mm-node, .mm-table-rz-col, .mm-table-rz-row, .zoombar, .canvas-tip, .floating-bar, #rel-hint');} var a=null; for(var y=vp.top+8;y<vp.top+80&&!a;y+=8){ if(blank(vp.left+8,y)) a={x:vp.left+8,y:y}; } var c=null; for(var yy=vp.bottom-60; yy>vp.top+60&&!c; yy-=12){ for(var xx=vp.right-8; xx>vp.left+80; xx-=12){ if(blank(xx,yy)){ c={x:xx,y:yy}; break; } } } return JSON.stringify({a:a,b:c});})()`));
    if (pts.a && pts.b) {
      await page.mouseMove(pts.a.x, pts.a.y);
      await page.mouseDown(pts.a.x, pts.a.y, { modifiers: 8 });
      for (let i = 1; i <= 6; i++) await page.mouseMove(pts.a.x + (pts.b.x - pts.a.x) * i / 6, pts.a.y + (pts.b.y - pts.a.y) * i / 6, 1);
      await page.mouseUp(pts.b.x, pts.b.y, { modifiers: 8 });
      await sleep(400);
    }
    const marq = await page.eval(`JSON.stringify({n:App.ui.selection.length, hasA:App.ui.selection.indexOf(${JSON.stringify(ids.a)})>=0, nodes:Object.keys(Store.currentMap().nodes).length})`);
    ok(JSON.parse(marq).n >= 1, '按住 Shift 在空白处拖动可框选节点（框选到 ' + JSON.parse(marq).n + ' 个）');
    await key('Escape', { code: 'Escape', vk: 27, wait: 200 });

    /* ============ 3. 插入表格：手工选择行列数 ============ */
    sec('3. 插入表格：手工输入行列数');
    await page.eval(`App.setSelection([${JSON.stringify(ids.a)}]); App.refresh();`); await sleep(250);
    await page.eval(`App.insertTableFlow()`); await sleep(350);
    const insDlg = await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); return JSON.stringify({open:!!m, title:m?m.querySelector('.modal-head span').textContent:'', inputs:m?m.querySelectorAll('input[type=number]').length:0});})()`);
    ok(JSON.parse(insDlg).open && JSON.parse(insDlg).title === '插入表格' && JSON.parse(insDlg).inputs === 2, '插入表格弹出对话框，可填写行数与列数（默认 3×3）');
    await page.eval(`(function(){var ins=document.querySelectorAll('#modal-root input[type=number]'); ins[0].value='2'; ins[1].value='4'; Array.from(document.querySelectorAll('#modal-root .modal-foot .btn')).pop().click();})()`); await sleep(500);
    const tb = JSON.parse(await page.eval(`(function(){var t=Store.currentMap().nodes[${JSON.stringify(ids.a)}].table; return JSON.stringify({rows:t?t.rows:0, cols:t?t.cols:0, sel:App.ui.tableSel&&App.ui.tableSel.r2, handlesC:document.querySelectorAll('.mm-node[data-id="${ids.a}"] .mm-table-rz-col').length, handlesR:document.querySelectorAll('.mm-node[data-id="${ids.a}"] .mm-table-rz-row').length});})()`));
    ok(tb.rows === 2 && tb.cols === 4 && tb.sel === 0 && tb.handlesC === 4 && tb.handlesR === 2, '按输入创建 2×4 表格，并出现 4 个列宽手柄（含最后一列/整体宽）+ 2 个行高手柄（含最后一行/整体高）');

    /* ============ 4. 表格：直接输入、Enter/Tab/方向键切换、清空 ============ */
    sec('4. 表格键盘：直接输入 / Enter / Tab / 方向键切换单元格 / Delete 清空');
    await page.eval(`(function(){App.selectTableCell(${JSON.stringify(ids.a)},0,0); Renderer.centerOnNode(${JSON.stringify(ids.a)}); App.positionQuickBars();})()`); await sleep(380);
    await page.key('x', { code: 'KeyX', vk: 88, text: 'x', wait: 300 });
    const type0 = JSON.parse(await page.eval(`JSON.stringify({editing:App.ui.editing&&App.ui.editing.type, dom:(document.querySelector('.mm-cell-text[data-r="0"][data-c="0"]')||{}).textContent})`));
    ok(type0.editing === 'cell' && type0.dom === 'x', '选中单元格后直接打字：单元格获得光标并进入编辑，接收字符「x」');
    await page.insertText('yz');
    await key('Enter', { code: 'Enter', vk: 13, wait: 350 });
    const afterEnter = JSON.parse(await page.eval(`JSON.stringify({text:Store.currentMap().nodes[${JSON.stringify(ids.a)}].table.cells[0][0].text, sel:App.ui.tableSel&&[App.ui.tableSel.r1,App.ui.tableSel.c1,App.ui.tableSel.r2,App.ui.tableSel.c2], editing:!!App.ui.editing})`));
    ok(afterEnter.text === 'xyz' && !afterEnter.editing && afterEnter.sel[0] === 1 && afterEnter.sel[1] === 0, 'Enter 提交并跳到下一个单元格（向下：0,0 → 1,0）：' + JSON.stringify(afterEnter));
    await key('Tab', { code: 'Tab', vk: 9, wait: 300 });
    const afterTab = await page.eval(`JSON.stringify([App.ui.tableSel.r1,App.ui.tableSel.c1])`);
    await key('ArrowUp', { code: 'ArrowUp', vk: 38, wait: 300 });
    const upSel = await page.eval(`JSON.stringify([App.ui.tableSel.r1,App.ui.tableSel.c1])`);
    await key('ArrowLeft', { code: 'ArrowLeft', vk: 37, wait: 300 });
    const leftSel = await page.eval(`JSON.stringify([App.ui.tableSel.r1,App.ui.tableSel.c1])`);
    await key('ArrowDown', { code: 'ArrowDown', vk: 40, wait: 300 });
    const downSel = await page.eval(`JSON.stringify([App.ui.tableSel.r1,App.ui.tableSel.c1])`);
    ok(afterTab === '[1,1]' && upSel === '[0,1]' && leftSel === '[0,0]' && downSel === '[1,0]', 'Tab 向右、方向键上下左右切换单元格：Tab→[1,1] ↑→[0,1] ←→[0,0] ↓→[1,0]');
    // Delete 清空单元格 + 撤销
    await page.eval(`App.selectTableCell(${JSON.stringify(ids.a)},0,0)`); await sleep(220);
    await key('Delete', { code: 'Delete', vk: 46, wait: 350 });
    const cleared = await page.eval(`JSON.stringify({text:Store.currentMap().nodes[${JSON.stringify(ids.a)}].table.cells[0][0].text||'', nodeStill:!!Store.currentMap().nodes[${JSON.stringify(ids.a)}]})`);
    ok(JSON.parse(cleared).text === '' && JSON.parse(cleared).nodeStill, 'Delete 清空选中单元格内容（不会误删整个表格节点）');
    await key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 380 });
    ok(await page.eval(`Store.currentMap().nodes[${JSON.stringify(ids.a)}].table.cells[0][0].text`) === 'xyz', 'Ctrl+Z 恢复被清空的单元格内容');

    /* ============ 5. 项目符号 / 编号列表（表格工具栏 + 文字格式条） ============ */
    sec('5. 单元格项目符号 / 编号列表');
    await page.eval(`(function(){Store.tableMutate(Store.currentMap().id,${JSON.stringify(ids.a)},'写入多行',function(tt){return TableOps.setCellText(tt,0,1,'第一行\\n第二行');}); App.selectTableCell(${JSON.stringify(ids.a)},0,1); App.refresh();})()`); await sleep(380);
    await page.eval(`TableBar.act('listUl')`); await sleep(420);
    const ul1 = JSON.parse(await page.eval(`JSON.stringify({html:Store.currentMap().nodes[${JSON.stringify(ids.a)}].table.cells[0][1].html, domUl:!!document.querySelector('.mm-node[data-id="${ids.a}"] .mm-cell-text[data-r="0"][data-c="1"] ul'), li:document.querySelectorAll('.mm-node[data-id="${ids.a}"] .mm-cell-text[data-r="0"][data-c="1"] ul li').length})`));
    ok(ul1.html && ul1.html.indexOf('<ul>') === 0 && ul1.domUl && ul1.li === 2, '表格工具栏「• 列表」把单元格文字转为项目符号列表（2 项）并正确渲染：' + ul1.html);
    await page.eval(`TableBar.act('listOl')`); await sleep(380);
    const ol1 = await page.eval(`Store.currentMap().nodes[${JSON.stringify(ids.a)}].table.cells[0][1].html`);
    ok(ol1 && ol1.indexOf('<ol>') === 0, '切换到「1. 编号」使用有序编号列表：' + ol1);
    // 文字格式条内列表按钮
    await page.eval(`(function(){Store.tableMutate(Store.currentMap().id,${JSON.stringify(ids.a)},'写入',function(tt){return TableOps.setCellText(tt,0,2,'项目内容');}); App.startEditCell(${JSON.stringify(ids.a)},0,2);})()`); await sleep(450);
    const fl = await rectOfExpr(`document.querySelector('#fmt-bar .fmt-ul')`);
    await page.click(fl.x, fl.y, { wait: 450 });
    const fmtList = JSON.parse(await page.eval(`JSON.stringify({editing:!!App.ui.editing, domUl:!!document.querySelector('.mm-node[data-id="${ids.a}"] .mm-cell-text[data-r="0"][data-c="2"] ul'), html:document.querySelector('.mm-node[data-id="${ids.a}"] .mm-cell-text[data-r="0"][data-c="2"]').innerHTML})`));
    ok(fmtList.editing && fmtList.domUl && fmtList.html.indexOf('<ul>') >= 0, '编辑单元格文字时，文字格式条「• 列表 / 1. 编号」可给当前段落加列表并保持编辑：' + fmtList.html);
    await page.eval(`App.commitActiveEdit()`); await sleep(300);
    ok((await page.eval(`Store.currentMap().nodes[${JSON.stringify(ids.a)}].table.cells[0][2].html || ''`)).indexOf('<ul>') === 0, '列表格式随单元格保存（html 持久化）');

    /* ============ 6. 手动拖动调整列宽 / 行高 ============ */
    sec('6. 拖动调整列宽 / 行高');
    await page.eval(`(function(){App.selectTableCell(${JSON.stringify(ids.a)},0,0); Renderer.centerOnNode(${JSON.stringify(ids.a)}); App.positionQuickBars();})()`); await sleep(350);
    const beforeW = await page.eval(`(function(){var td=document.querySelector('.mm-node[data-id="${ids.a}"] .mm-td[data-r="0"][data-c="0"]'); return td.getBoundingClientRect().width / App.ui.zoom;})()`);
    const zoomNow = await page.eval(`App.ui.zoom`);
    const ch = await rectOfExpr(`document.querySelector('.mm-node[data-id="${ids.a}"] .mm-table-rz-col')`);
    await page.mouseMove(ch.x, ch.y); await page.mouseDown(ch.x, ch.y); 
    for (let i = 1; i <= 8; i++) await page.mouseMove(ch.x + 56 * i / 8, ch.y, 1);
    await page.mouseUp(ch.x + 56, ch.y); await sleep(500);
    const cwRes = JSON.parse(await page.eval(`(function(){var t=Store.currentMap().nodes[${JSON.stringify(ids.a)}].table; var col=document.querySelector('.mm-node[data-id="${ids.a}"] .mm-table col'); return JSON.stringify({cw:t.colWidths, colStyle:col?col.style.width:'', sized:!!document.querySelector('.mm-node[data-id="${ids.a}"] .mm-table.mm-table-sized')});})()`));
    ok(Array.isArray(cwRes.cw) && cwRes.cw.length >= 4 && cwRes.cw[0] > beforeW + 20 && cwRes.colStyle === cwRes.cw[0] + 'px' && cwRes.sized, `拖动列边界调整列宽：${Math.round(beforeW)}px → ${cwRes.cw && cwRes.cw[0]}px（列宽写入工程，表格切换固定列宽）`);
    const beforeH = await page.eval(`(function(){var d=document.createElement('div'); var td=document.querySelector('.mm-node[data-id="${ids.a}"] .mm-td[data-r="0"][data-c="0"]'); return td.getBoundingClientRect().height/App.ui.zoom;})()`);
    const rh = await rectOfExpr(`document.querySelector('.mm-node[data-id="${ids.a}"] .mm-table-rz-row')`);
    await page.mouseMove(rh.x, rh.y); await page.mouseDown(rh.x, rh.y);
    for (let i = 1; i <= 8; i++) await page.mouseMove(rh.x, rh.y + 36 * i / 8, 1);
    await page.mouseUp(rh.x, rh.y + 36); await sleep(500);
    const rhRes = JSON.parse(await page.eval(`(function(){var t=Store.currentMap().nodes[${JSON.stringify(ids.a)}].table; var tr=document.querySelector('.mm-node[data-id="${ids.a}"] .mm-table tr'); return JSON.stringify({rh:t.rowHeights, trStyle:tr?tr.style.height:''});})()`));
    ok(Array.isArray(rhRes.rh) && rhRes.rh.length >= 2 && rhRes.rh[0] > beforeH + 10 && rhRes.trStyle === rhRes.rh[0] + 'px', `拖动行边界调整行高：${Math.round(beforeH)}px → ${rhRes.rh && rhRes.rh[0]}px（行高写入工程并应用到行）`);
    await page.shot(path.join(SHOTS, '111-table-resize-list.png'));
    // 撤销列宽 / 行高
    await key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 350 });
    const undoRH = await page.eval(`JSON.stringify(Store.currentMap().nodes[${JSON.stringify(ids.a)}].table.rowHeights||null)`);
    ok(undoRH === 'null', 'Ctrl+Z 撤销行高调整');
    await key('y', { code: 'KeyY', vk: 89, modifiers: 2, wait: 350 }); // redo to keep heights for Word test

    /* ============ 7. Markdown 表格渲染 + Word 导出含列表/行列尺寸 ============ */
    sec('7. Markdown 表格渲染与 Word 导出兼容');
    const mdHtml = await page.eval(`(function(){ var h=Core.renderMarkdown('| 名称 | 金额 | 备注 |\\n| :--- | ---: | :---: |\\n| 存货 | 100 | 含税 \\\\| 不含税 |\\n| 现金 | 50 | 正常 |'); return h; })()`);
    ok(mdHtml.indexOf('<table class="md-table">') >= 0 && mdHtml.indexOf('<th style="text-align:right">金额</th>') >= 0 && mdHtml.indexOf('<td style="text-align:center">') >= 0 && mdHtml.indexOf('含税 | 不含税') >= 0, 'Markdown 渲染支持 GFM 表格：表头 / 对齐 / 转义竖线');
    const wd = await page.eval(`(async function(){ try { var r=await WordExport.buildDocx({scope:'current'}); return JSON.stringify({ok:true, size:r.bytes.length, stats:r.stats}); } catch(e){ return JSON.stringify({ok:false, err:String(e)}); } })()`);
    const wdj = JSON.parse(wd);
    ok(wdj.ok && wdj.size > 2500 && wdj.stats.maps === 1, '修改列宽行高与列表后 Word 导出仍成功（' + (wdj.ok ? Math.round(wdj.size / 1024) + ' KB' : wdj.err) + '）');

    /* ============ 8. 大纲视图显示表格内容 ============ */
    sec('8. 大纲视图：表格 / 内容节点不再显示为空节点');
    await page.eval(`App.openMap('m_ch2'); App.setViewMode('outline');`); await sleep(550);
    const ol = JSON.parse(await page.eval(`(function(){var it=document.querySelector('#outline-list .ol-item[data-id="c2_table"]'); var wrap=document.querySelector('#outline-list .ov-table-wrap'); return JSON.stringify({label:it?it.querySelector('.ol-text').textContent:'', tables:document.querySelectorAll('#outline-list .ov-table').length, cells:document.querySelectorAll('#outline-list .ov-table td').length, hasHeader:wrap?wrap.textContent.indexOf('发出存货计价方法对比')>=0:false, scriptShown:document.querySelectorAll('#outline-list .ol-text').length});})()`));
    ok(ol.label.indexOf('表格（') >= 0 && ol.label.indexOf('空节点') < 0 && ol.tables >= 1 && ol.cells >= 10 && ol.hasHeader, '大纲视图表格节点显示「' + ol.label + '」并内联渲染可读表格（' + ol.cells + ' 个单元格，含表头文字）');
    await page.shot(path.join(SHOTS, '112-outline-table.png'));
    await page.eval(`App.setViewMode('map')`); await sleep(300);

    /* ============ 9. 横向视图：列多时可横向滚动 ============ */
    sec('9. 横向视图横向滚动');
    const deepId = await page.eval(`(function(){var id=Store.newMap('横向滚动测试'); var cur=Store.mapById(id).rootId; for(var i=1;i<=7;i++){ cur=Store.addChild(id,cur,'第'+i+'层节点'); } App.openMap(id); return id;})()`);
    await sleep(500);
    await page.eval(`App.setViewMode('horiz')`); await sleep(600);
    const hs = JSON.parse(await page.eval(`(function(){var sc=document.querySelector('.horiz-scroll'); var tb=document.querySelector('#horiz-body .hv-grid'); sc.scrollLeft=150; var sl=sc.scrollLeft; return JSON.stringify({cols:tb.querySelectorAll('colgroup col').length, tw:tb.style.width, scrollW:sc.scrollWidth, clientW:sc.clientWidth, overflowX:getComputedStyle(sc).overflowX, scrollable:sc.scrollWidth>sc.clientWidth+50, scrolled:sl>0});})()`));
    ok(hs.cols === 7 && hs.overflowX === 'auto' && hs.scrollable && hs.scrolled, `横向视图 7 列时出现横向滚动条并可滚动查看（表格宽 ${hs.tw}，可视 ${hs.clientW}，内容 ${hs.scrollW}，scrollLeft>0=${hs.scrolled}）`);
    await page.shot(path.join(SHOTS, '113-horiz-scroll.png'));
    await page.eval(`App.setViewMode('map')`); await sleep(300);

    /* ============ 10. 粘贴外部表格（Excel/Word HTML、TSV、Markdown） ============ */
    sec('10. 粘贴表格：外部复制表格 → 表格节点');
    await page.eval(`App.openMap('m_ch2'); App.setSelection(['c2_root']);`); await sleep(450);
    const beforeN = await page.eval(`Object.keys(Store.currentMap().nodes).length`);
    const pasteRes = JSON.parse(await page.eval(`(function(){var html='<table><tr><th>科目</th><th colspan="2">金额</th></tr><tr><td rowspan="2">存货</td><td>期初</td><td>100</td></tr><tr><td>期末</td><td>200</td></tr></table>'; var dt=new DataTransfer(); dt.setData('text/html',html); var ev=new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}); document.dispatchEvent(ev); var m=Store.currentMap(); var added=Object.keys(m.nodes).filter(function(id){return id!==${JSON.stringify(ids.a)} && m.nodes[id].table && m.nodes[id].table.cells[0] && m.nodes[id].table.cells[0][0] && m.nodes[id].table.cells[0][0].text==='科目';}); var t=added.length?m.nodes[added[0]].table:null; return JSON.stringify({prevented:ev.defaultPrevented, added:added.length, rows:t&&t.rows, cols:t&&t.cols, cs:t&&t.cells[0][1].cs, rs:t&&t.cells[1][0].rs, covered:t&&t.cells[2][0]===null, text:t&&t.cells[2][1].text, parent:added.length?Store.parentOf(m,added[0]).id:null, toast:(document.querySelector('#toast-root .toast:last-child')||{}).textContent});})()`));
    ok(pasteRes.added === 1 && pasteRes.rows === 3 && pasteRes.cols === 3 && pasteRes.cs === 2 && pasteRes.rs === 2 && pasteRes.covered && pasteRes.text === '期末' && pasteRes.parent === 'c2_root', '粘贴 Excel/Word 复制的 HTML 表格：识别为 3×3 表格节点，保留 colspan=2 / rowspan=2 / 文字，挂在选中节点下');
    ok((await page.eval(`Object.keys(Store.currentMap().nodes).length`)) === beforeN + 1 && pasteRes.toast.indexOf('3×3') >= 0, '粘贴后新增表格节点并提示尺寸：' + pasteRes.toast);
    const tsv = JSON.parse(await page.eval(`(function(){var t=App.parseTextTable('名称\\t数量\\n甲\\t1\\n乙\\t2'); return JSON.stringify({r:t&&t.rows,c:t&&t.cols,v:t&&t.cells[1][0].text});})()`));
    const mdt = JSON.parse(await page.eval(`(function(){var t=App.parseTextTable('|a|b|\\n|---|---|\\n|1|2|'); return JSON.stringify({r:t&&t.rows,c:t&&t.cols,v:t&&t.cells[1][1].text});})()`));
    ok(tsv.r === 3 && tsv.c === 2 && tsv.v === '甲' && mdt.r === 2 && mdt.c === 2 && mdt.v === '2', '纯文本 TSV（制表符）与 Markdown 管道表格同样识别为表格（TSV 3×2，MD 2×2）');
    // 内部复制粘贴表格仍保持为表格（Ctrl+V 回退路径）
    await page.eval(`(function(){App.setSelection(['c2_table']); App.copySelection(false); App.setSelection(['c2_root']);})()`); await sleep(250);
    await key('v', { code: 'KeyV', vk: 86, modifiers: 2, wait: 550 });
    const copyTb = JSON.parse(await page.eval(`(function(){var m=Store.currentMap(); var added=Object.keys(m.nodes).filter(function(id){return id!=='c2_table' && m.nodes[id].table && m.nodes[id].table.cells[1] && m.nodes[id].table.cells[1][1] && (m.nodes[id].table.cells[1][1].text||'').indexOf('特点')>=0;}); return JSON.stringify({n:added.length, parent:added.length?Store.parentOf(m,added[0]).id:null});})()`));
    ok(copyTb.n >= 1 && copyTb.parent === 'c2_root', '应用内复制表格节点后 Ctrl+V 粘贴仍为表格节点（' + JSON.stringify(copyTb) + '）');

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
