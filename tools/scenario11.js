/* 交互场景测试 11：第六轮增强
   表格整体/末列/末行尺寸与节点缩放同步 · 删除文字不留空行 · 网格选行列 ·
   Shift+Enter 单元格换行 · 多选拖拽移动全部节点 · 批注窗口标题栏拖动 ·
   大纲/横向视图可编辑表格与可点击图标 · 横向嵌套视图（一行两列表格递归嵌套） */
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
    await sleep(850);
    fs.mkdirSync(SHOTS, { recursive: true });
    const rectOfExpr = (expr) => page.eval(`(function(){var e=${expr}; if(!e) return null; e.scrollIntoView&&e.scrollIntoView({block:'center'}); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,left:r.left,top:r.top,w:r.width,h:r.height,right:r.right,bottom:r.bottom};})()`);
    const dragXY = async (x1, y1, x2, y2, steps) => {
      steps = steps || 10;
      await page.mouseMove(x1, y1);
      await page.mouseDown(x1, y1);
      for (let i = 1; i <= steps; i++) await page.mouseMove(x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * i / steps, 10);
      await page.mouseUp(x2, y2);
    };

    /* ============ 1. 表格整体 / 最后一列 / 最后一行 / 节点缩放 ============ */
    sec('1. 表格尺寸：整体宽高 / 末列宽 / 末行高拖拽与节点尺寸同步');
    await page.eval(`App.openMap('m_ch2')`); await sleep(450);
    await page.eval(`App.setSelection(['c2_table']); Renderer.centerOnNode('c2_table'); App.positionQuickBars();`); await sleep(450);
    const initT = JSON.parse(await page.eval(`JSON.stringify({m:App.tableMetrics('c2_table'), nw:Renderer.nodeEl('c2_table').offsetWidth, nh:Renderer.nodeEl('c2_table').offsetHeight, hc:document.querySelectorAll('.mm-node[data-id="c2_table"] .mm-table-rz-col').length, hr:document.querySelectorAll('.mm-node[data-id="c2_table"] .mm-table-rz-row').length, outer:document.querySelectorAll('.mm-node[data-id="c2_table"] .mm-table-rz-outer').length, outerTitleCol:(document.querySelector('.mm-node[data-id="c2_table"] .mm-table-rz-col.mm-table-rz-outer')||{}).title||'', outerTitleRow:(document.querySelector('.mm-node[data-id="c2_table"] .mm-table-rz-row.mm-table-rz-outer')||{}).title||''})`));
    ok(initT.hc === initT.m.cols.length && initT.hr === initT.m.rows.length && initT.outer === 2 && initT.outerTitleCol.indexOf('整体宽度') >= 0 && initT.outerTitleRow.indexOf('整体高度') >= 0,
      `表格提供全部列宽/行高手柄（${initT.hc} 列 + ${initT.hr} 行，含最后一列整体宽、最后一行整体高手柄）`);

    // 拖动最后一列右边界（整体宽度）
    const hcR = await rectOfExpr(`document.querySelector('.mm-node[data-id="c2_table"] .mm-table-rz-col.mm-table-rz-outer')`);
    await dragXY(hcR.x, hcR.y, hcR.x + 60, hcR.y, 10); await sleep(550);
    const afterC = JSON.parse(await page.eval(`JSON.stringify({m:App.tableMetrics('c2_table'), nw:Renderer.nodeEl('c2_table').offsetWidth, nh:Renderer.nodeEl('c2_table').offsetHeight, cw:Store.currentMap().nodes['c2_table'].table.colWidths, toast:(document.querySelector('#toast-root .toast:last-child')||{}).textContent})`));
    const lastCol0 = initT.m.cols[initT.m.cols.length - 1], lastCol1 = afterC.m.cols[afterC.m.cols.length - 1];
    ok(lastCol1 > lastCol0 + 20 && afterC.m.totalW > initT.m.totalW + 20 && afterC.nw > initT.nw + 20,
      `拖动最后一列右边界：末列宽 ${lastCol0} → ${lastCol1}px，表格总宽 ${initT.m.totalW} → ${afterC.m.totalW}px，节点宽 ${initT.nw} → ${afterC.nw}px（同步变化）`);
    ok(afterC.toast.indexOf('整体宽度') >= 0 && afterC.toast.indexOf('节点宽度同步') >= 0, '整体宽/末列宽拖拽提示同步节点宽度：' + afterC.toast);

    // 拖动最后一行下边界（整体高度）
    const hrR = await rectOfExpr(`document.querySelector('.mm-node[data-id="c2_table"] .mm-table-rz-row.mm-table-rz-outer')`);
    await dragXY(hrR.x, hrR.y, hrR.x, hrR.y + 44, 10); await sleep(550);
    const afterR = JSON.parse(await page.eval(`JSON.stringify({m:App.tableMetrics('c2_table'), nh:Renderer.nodeEl('c2_table').offsetHeight, rh:Store.currentMap().nodes['c2_table'].table.rowHeights})`));
    const lastRow0 = afterC.m.rows[afterC.m.rows.length - 1], lastRow1 = afterR.m.rows[afterR.m.rows.length - 1];
    ok(lastRow1 > lastRow0 + 20 && afterR.m.totalH > afterC.m.totalH + 20 && afterR.nh > afterC.nh + 20,
      `拖动最后一行下边界：末行高 ${lastRow0} → ${lastRow1}px，表格总高 ${afterC.m.totalH} → ${afterR.m.totalH}px，节点高 ${afterC.nh} → ${afterR.nh}px`);

    // 右侧「表格尺寸」输入：整体宽 / 末列宽 / 整体高 / 末行高
    await page.eval(`App.setSelection(['c2_table']); App.refresh();`); await sleep(400);
    ok(await page.eval(`!!document.querySelector('#insp-body .tsize-box') && document.querySelectorAll('#insp-body .tsize-inp').length === 4`), '右侧表格面板提供「整体宽 / 末列宽 / 整体高 / 末行高」四个输入框');
    async function applyDim(idx, val) {
      await page.eval(`(function(){var box=document.querySelector('#insp-body .tsize-box'); var inp=box.querySelectorAll('.tsize-inp')[${idx}]; inp.value=${JSON.stringify(String(val))}; box.querySelectorAll('.tsize-apply')[${idx}].click();})()`);
      await sleep(380);
      return JSON.parse(await page.eval(`JSON.stringify(App.tableMetrics('c2_table'))`));
    }
    let dimRes = await applyDim(1, 210);
    ok(dimRes.cols[dimRes.cols.length - 1] === 210, '设置「末列宽」210px 生效：' + dimRes.cols[dimRes.cols.length - 1]);
    dimRes = await applyDim(3, 96);
    ok(dimRes.rows[dimRes.rows.length - 1] === 96, '设置「末行高」96px 生效：' + dimRes.rows[dimRes.rows.length - 1]);
    dimRes = await applyDim(0, 520);
    ok(dimRes.totalW === 520 && dimRes.cols.reduce((a, c) => a + c, 0) === 520, '设置「整体宽」520px 生效：' + dimRes.totalW + '（各列和 ' + dimRes.cols.reduce((a, c) => a + c, 0) + '）');
    dimRes = await applyDim(2, 240);
    ok(dimRes.totalH === 240 && dimRes.rows.reduce((a, c) => a + c, 0) === 240, '设置「整体高」240px 生效：' + dimRes.totalH + '（各行和 ' + dimRes.rows.reduce((a, c) => a + c, 0) + '）');

    // 普通节点拖拽右下/底边改变宽高
    await page.eval(`App.setSelection(['c2_end']); Renderer.centerOnNode('c2_end'); App.positionQuickBars();`); await sleep(420);
    const nw0 = await page.eval(`Renderer.nodeEl('c2_end').offsetWidth`);
    const nh0 = await page.eval(`Renderer.nodeEl('c2_end').offsetHeight`);
    const nhw = await rectOfExpr(`Renderer.nodeEl('c2_end').querySelector('.mm-node-rz-w')`);
    await dragXY(nhw.x, nhw.y, nhw.x + 60, nhw.y, 8); await sleep(450);
    const nw1 = await page.eval(`Renderer.nodeEl('c2_end').offsetWidth`);
    ok((await page.eval(`Store.currentMap().nodes['c2_end'].width`)) > nw0 && nw1 > nw0 + 20, `拖拽普通节点右边界：节点宽 ${nw0} → ${nw1}px（写入节点 width）`);
    const nhh = await rectOfExpr(`Renderer.nodeEl('c2_end').querySelector('.mm-node-rz-h')`);
    await dragXY(nhh.x, nhh.y, nhh.x, nhh.y + 44, 8); await sleep(450);
    const nh1 = await page.eval(`Renderer.nodeEl('c2_end').offsetHeight`);
    ok((await page.eval(`Store.currentMap().nodes['c2_end'].height`)) > nh0 && nh1 > nh0 + 20, `拖拽普通节点下边界：节点高 ${nh0} → ${nh1}px（写入节点 height）`);

    // 表格节点下边界拖动（节点手柄 / 表格外边框）同步调整表格整体高度
    await page.eval(`App.setSelection(['c2_table']); Renderer.centerOnNode('c2_table'); App.positionQuickBars();`); await sleep(420);
    const th0 = (JSON.parse(await page.eval(`JSON.stringify(App.tableMetrics('c2_table'))`))).totalH;
    const nhr = await rectOfExpr(`Renderer.nodeEl('c2_table').querySelector('.mm-node-rz-h')`);
    await dragXY(nhr.x, nhr.y, nhr.x, nhr.y + 36, 8); await sleep(500);
    const th1 = (JSON.parse(await page.eval(`JSON.stringify(App.tableMetrics('c2_table'))`))).totalH;
    ok(th1 > th0 + 15, `拖拽表格节点下边界：表格整体高度同步 ${th0} → ${th1}px`);

    /* ============ 2. 节点有文字→插入表格→删除文字：不留空行 ============ */
    sec('2. 节点原有文字插入表格后删掉文字：不残留空白行，表格尺寸等于节点');
    const t2 = JSON.parse(await page.eval(`(function(){var mid=Store.newMap('文字转表格测试'); var m=Store.mapById(mid); var nid=Store.addChild(mid,m.rootId,'原始字符'); App.openMap(mid); Store.convertToTable(mid,nid,2,2); App.ui.selection=[nid]; App.ui.tableSel={nodeId:nid,r1:0,c1:0,r2:0,c2:0}; App.refresh(); var el=Renderer.nodeEl(nid); return JSON.stringify({mid:mid,nid:nid,cap:!!el.querySelector('.mm-node-caption'), nodeH:el.offsetHeight, wrapH:el.querySelector('.mm-table-wrap').offsetHeight});})()`));
    ok(t2.cap === true && t2.nodeH > t2.wrapH + 10, '有文字的节点插入表格：原文字作为标题保留（节点高 ' + t2.nodeH + '，表格高 ' + t2.wrapH + '）');
    const t2b = JSON.parse(await page.eval(`(function(){App.startEditNode(${JSON.stringify(t2.nid)}); var h=App.ui.editing&&App.ui.editing.host; if(!h) return JSON.stringify({err:'no host'}); h.textContent=''; App.commitActiveEdit(); var el=Renderer.nodeEl(${JSON.stringify(t2.nid)}); var wrap=el.querySelector('.mm-table-wrap'); var n=Store.currentMap().nodes[${JSON.stringify(t2.nid)}]; return JSON.stringify({cap:!!el.querySelector('.mm-node-caption'), text:n.text, nodeH:el.offsetHeight, wrapH:wrap.offsetHeight, capRows:el.querySelectorAll('.mm-node-caption').length});})()`));
    ok(t2b.cap === false && t2b.text === '' && t2b.capRows === 0 && Math.abs(t2b.nodeH - t2b.wrapH) <= 4,
      `删掉原文字后标题行完全消失：节点高 ${t2b.nodeH} ≈ 表格高 ${t2b.wrapH}（无残留空行）`);

    /* ============ 3. 插入表格：鼠标悬停网格选择行列数 ============ */
    sec('3. 插入表格：鼠标网格选择行列数（悬停高亮 + 点击插入）');
    await page.eval(`App.openMap('m_ch1')`); await sleep(420);
    await page.eval(`App.setSelection(['c1_goal']); App.insertTableFlow();`); await sleep(420);
    const grid0 = JSON.parse(await page.eval(`JSON.stringify({open:!!document.querySelector('.it-dialog'), cells:document.querySelectorAll('#it-grid .it-gcell').length, active:document.querySelectorAll('#it-grid .it-gcell.active').length, label:document.querySelector('.it-grid-label').textContent, nums:document.querySelectorAll('#modal-root input[type=number]').length})`));
    ok(grid0.open && grid0.cells === 80 && grid0.active === 9 && grid0.label === '3行 × 3列 表格' && grid0.nums === 2, '插入表格对话框包含 ' + grid0.cells + ' 个网格方块（默认高亮 3×3），并保留手工输入行列数输入框');
    const gc = await rectOfExpr(`document.querySelector('#it-grid .it-gcell[data-r="4"][data-c="3"]')`);
    await page.mouseMove(gc.x, gc.y); await sleep(220);
    const hover = JSON.parse(await page.eval(`JSON.stringify({label:document.querySelector('.it-grid-label').textContent, active:document.querySelectorAll('#it-grid .it-gcell.active').length})`));
    ok(hover.label === '4行 × 3列 表格' && hover.active === 12, '鼠标悬停第 4 行第 3 列：标题变为「4行 × 3列 表格」，高亮 12 格');
    await page.click(gc.x, gc.y, { wait: 600 });
    const gr = JSON.parse(await page.eval(`JSON.stringify({t:Store.currentMap().nodes['c1_goal'].table&&{r:Store.currentMap().nodes['c1_goal'].table.rows,c:Store.currentMap().nodes['c1_goal'].table.cols}, modalHidden:document.getElementById('modal-root').hidden})`));
    ok(gr.t && gr.t.r === 4 && gr.t.c === 3 && gr.modalHidden, '点击网格立即创建 4 行 × 3 列表格并关闭对话框');

    /* ============ 4. Shift+Enter 在表格单元格内强制换行 ============ */
    sec('4. 表格单元格 Shift+Enter 强制换行（Enter 提交并切换）');
    await page.eval(`App.selectTableCell('c1_goal',0,0); Renderer.centerOnNode('c1_goal'); App.positionQuickBars();`); await sleep(420);
    await page.key('a', { code: 'KeyA', vk: 65, text: 'a', wait: 280 });
    await page.insertText('第一行'); await sleep(180);
    await page.key('Enter', { code: 'Enter', vk: 13, modifiers: 8, wait: 320 });
    await page.insertText('第二行'); await sleep(180);
    await page.key('Enter', { code: 'Enter', vk: 13, wait: 450 });
    const se = JSON.parse(await page.eval(`JSON.stringify({text:Store.currentMap().nodes['c1_goal'].table.cells[0][0].text, dom:(document.querySelector('.mm-cell-text[data-r="0"][data-c="0"]')||{}).innerText, editing:!!App.ui.editing, sel:App.ui.tableSel&&[App.ui.tableSel.r1,App.ui.tableSel.c1]})`));
    ok(se.text.indexOf('\n') > 0 && se.text.split('\n').length === 2 && se.text.indexOf('第一行') >= 0 && se.text.indexOf('第二行') >= 0 && !se.editing,
      'Shift+Enter 在单元格内换行而不提交：' + JSON.stringify(se.text) + '；之后 Enter 提交并切换单元格 ' + JSON.stringify(se.sel));

    /* ============ 5. 多选节点拖拽：全部所选一起移动 ============ */
    sec('5. 多选节点拖拽：所有选中节点一起移动');
    const ids = JSON.parse(await page.eval(`(function(){var mid=Store.newMap('多选拖拽测试'); var m=Store.mapById(mid); var r=m.rootId; var a=Store.addChild(mid,r,'节点A'); var b=Store.addChild(mid,r,'节点B'); var c=Store.addChild(mid,r,'节点C'); var d=Store.addChild(mid,r,'节点D'); return JSON.stringify({mid:mid,r:r,a:a,b:b,c:c,d:d});})()`));
    await page.eval(`App.openMap('${ids.mid}')`); await sleep(500);
    await page.eval(`Renderer.fitView();`); await sleep(420);
    const ra = await rectOfExpr(`Renderer.nodeEl('${ids.a}')`);
    const rc = await rectOfExpr(`Renderer.nodeEl('${ids.c}')`);
    await page.eval(`App.setSelection(['${ids.a}','${ids.b}']);`); await sleep(350);
    await dragXY(ra.x, ra.y, rc.x, rc.y, 12); await sleep(600);
    const md = JSON.parse(await page.eval(`(function(){var m=Store.currentMap(); return JSON.stringify({pa:Store.parentOf(m,'${ids.a}')&&Store.parentOf(m,'${ids.a}').id, pb:Store.parentOf(m,'${ids.b}')&&Store.parentOf(m,'${ids.b}').id, sel:App.ui.selection.length, toast:(document.querySelector('#toast-root .toast:last-child')||{}).textContent});})()`));
    ok(md.pa === ids.c && md.pb === ids.c, '多选 A+B 后拖到节点 C：A 与 B 都移动到 C 下作为子节点');
    ok(md.sel === 2 && md.toast.indexOf('已移动 2 个') >= 0, '移动后仍保持多选 2 个节点并提示：' + md.toast);
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 450 });
    const undoMd = JSON.parse(await page.eval(`(function(){var m=Store.currentMap(); return JSON.stringify({pa:Store.parentOf(m,'${ids.a}')&&Store.parentOf(m,'${ids.a}').id, pb:Store.parentOf(m,'${ids.b}')&&Store.parentOf(m,'${ids.b}').id, r:m.rootId});})()`));
    ok(undoMd.pa === undoMd.r && undoMd.pb === undoMd.r, 'Ctrl+Z 撤销多选拖拽，A、B 都回到原父节点');

    /* ============ 6. 批注窗口标题栏可拖动 ============ */
    sec('6. 弹窗 / 批注窗口标题栏拖动移动');
    await page.eval(`App.openMap('m_ch2')`); await sleep(420);
    await page.eval(`App.openCommentsDialog('c2_table','m_ch2')`); await sleep(450);
    const mb0 = JSON.parse(await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); var r=m.getBoundingClientRect(); return JSON.stringify({x:r.left,y:r.top,w:r.width,h:r.height});})()`));
    const mh = await rectOfExpr(`document.querySelector('#modal-root .modal-head')`);
    await dragXY(mh.x, mh.y, mh.x + 80, mh.y + 50, 8); await sleep(320);
    const mb1 = JSON.parse(await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); var r=m.getBoundingClientRect(); return JSON.stringify({x:r.left,y:r.top,pos:getComputedStyle(m).position});})()`));
    ok(mb1.pos === 'fixed' && Math.abs((mb1.x - mb0.x) - 80) <= 3 && Math.abs((mb1.y - mb0.y) - 50) <= 3, `批注窗口可按住标题栏移动：(${Math.round(mb0.x)},${Math.round(mb0.y)}) → (${Math.round(mb1.x)},${Math.round(mb1.y)})`);
    await page.shot(path.join(SHOTS, '120-modal-drag.png'));
    await page.eval(`document.querySelector('#modal-root .modal-close').click()`); await sleep(250);

    /* ============ 7. 大纲视图：表格正常显示并可编辑 + 图标可点击 ============ */
    sec('7. 大纲视图：表格可编辑 + 图标可点击 + 上钻');
    // 准备链接/内链图标
    await page.eval(`(function(){Store.updateNode('m_ch2','c2_end',{hyperlink:'https://example.com/demo'},'测试超链接'); Store.setNodeLinkNode('m_ch2','c2_root','c2_end'); App.refresh();})()`);
    await page.eval(`App.setViewMode('outline')`); await sleep(600);
    const olInfo = JSON.parse(await page.eval(`(function(){var l=document.getElementById('outline-list'); return JSON.stringify({mode:App.ui.viewMode, tables:l.querySelectorAll('.ov-table').length, cells:l.querySelectorAll('.ov-table td .vcell-text').length, wrapH:l.querySelector('.ov-table-wrap').getBoundingClientRect().height, up:!document.getElementById('ol-up').hidden, badges:{comments:l.querySelectorAll('.vb-comments').length,image:l.querySelectorAll('.vb-image').length,attachments:l.querySelectorAll('.vb-attachments').length,note:l.querySelectorAll('.vb-note').length,nodeLink:l.querySelectorAll('.vb-nodeLink').length,link:l.querySelectorAll('.vb-link').length}});})()`));
    ok(olInfo.tables >= 1 && olInfo.cells >= 10 && olInfo.wrapH > 40, '大纲视图完整显示表格（' + olInfo.tables + ' 个表格 / ' + olInfo.cells + ' 个可编辑单元格，容器高 ' + Math.round(olInfo.wrapH) + 'px）');
    // 双击编辑单元格
    const oc = await rectOfExpr(`Array.from(document.querySelectorAll('#outline-list .ov-table td .vcell-text')).find(function(e){return e.textContent.trim().length>0;})`);
    await page.dblclick(oc.x, oc.y); await sleep(380);
    ok(await page.eval(`App.ui.editing && App.ui.editing.type === 'viewcell' && !!document.querySelector('#outline-list .vcell-text[contenteditable="true"]')`), '大纲视图双击表格单元格进入编辑');
    await page.eval(`(function(){var h=document.querySelector('#outline-list .vcell-text[contenteditable="true"]'); var r=document.createRange(); r.selectNodeContents(h); var s=getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand('insertText',false,'OUTLINE_EDIT');})()`);
    await page.key('Enter', { code: 'Enter', vk: 13, wait: 480 });
    const olEdit = await page.eval(`(function(){var m=Store.currentMap(); var hit=''; Object.keys(m.nodes).forEach(function(id){var n=m.nodes[id]; if(n.table) n.table.cells.forEach(function(row){row.forEach(function(c){if(c&&c.text==='OUTLINE_EDIT') hit=id;});});}); return JSON.stringify({hit:hit, editing:!!App.ui.editing});})()`);
    ok(JSON.parse(olEdit).hit === 'c2_table' && !JSON.parse(olEdit).editing, '大纲视图编辑表格单元格并提交写入工程数据');
    await page.shot(path.join(SHOTS, '121-outline-edit-table.png'));
    // 图标点击：批注打开弹窗
    let cb = await rectOfExpr(`document.querySelector('#outline-list .vb-comments')`);
    await page.click(cb.x, cb.y, { wait: 500 });
    ok(await page.eval(`!!document.querySelector('#modal-root .modal') && document.querySelector('#modal-root .modal-head span').textContent === '批注'`), '大纲视图点击 💬 批注图标打开批注窗口');
    await page.eval(`document.querySelector('#modal-root .modal-close').click()`); await sleep(220);
    // 图片图标
    let ib = await rectOfExpr(`document.querySelector('#outline-list .vb-image')`);
    await page.click(ib.x, ib.y, { wait: 500 });
    ok(await page.eval(`!!document.querySelector('#modal-root .modal') && document.querySelector('#modal-root .modal-head span').textContent === '图片预览'`), '大纲视图点击 🖼 图片图标打开图片预览窗口');
    await page.eval(`document.querySelector('#modal-root .modal-close').click()`); await sleep(220);
    // 附件图标 → 选中该节点并聚焦右侧附件
    let ab = await rectOfExpr(`document.querySelector('#outline-list .vb-attachments')`);
    await page.click(ab.x, ab.y, { wait: 450 });
    ok(JSON.parse(await page.eval(`JSON.stringify({sel:App.ui.selection, sec:!!document.querySelector('#insp-body [data-sec="attachments"]')})`)).sel[0] === 'c2_root', '大纲视图点击 📎 附件图标选中对应节点并显示附件区');
    // 内链图标 → 跳转目标节点
    let nlb = await rectOfExpr(`document.querySelector('#outline-list .vb-nodeLink')`);
    ok(!!nlb, '大纲视图显示 ↪ 节点内链图标');
    await page.click(nlb.x, nlb.y, { wait: 480 });
    ok(await page.eval(`App.ui.selection[0] === 'c2_end'`), '大纲视图点击 ↪ 内链图标跳转到目标节点 c2_end');
    // 超链接图标（拦截 window.open 验证可点击）
    await page.eval(`(function(){window.__opened=null; window.__origOpen=window.open; window.open=function(u){window.__opened=u; return null;};})()`);
    let lb = await rectOfExpr(`document.querySelector('#outline-list .vb-link')`);
    ok(!!lb, '大纲视图显示 🔗 超链接图标');
    await page.click(lb.x, lb.y, { wait: 350 });
    const opened = await page.eval(`(function(){window.open=window.__origOpen; return window.__opened;})()`);
    ok(opened === 'https://example.com/demo', '大纲视图点击 🔗 超链接图标打开外部链接：' + opened);
    // 上钻按钮
    const upBtn = await rectOfExpr(`document.getElementById('ol-up')`);
    ok(upBtn && (await page.eval(`!document.getElementById('ol-up').hidden`)), '大纲视图顶部显示「↑ 上钻」按钮');
    await page.click(upBtn.x, upBtn.y, { wait: 550 });
    ok(await page.eval(`Store.currentMapId() === 'm_root'`), '大纲视图点击「↑ 上钻」返回上级导图');
    await page.eval(`App.openMap('m_ch2')`); await sleep(450);

    /* ============ 8. 横向视图：表格可编辑 + 图标可点击 ============ */
    sec('8. 横向视图：表格内容可编辑 + 图标可点击');
    await page.eval(`App.setViewMode('horiz')`); await sleep(600);
    const hvInfo = JSON.parse(await page.eval(`(function(){var h=document.getElementById('horiz-body'); return JSON.stringify({tables:h.querySelectorAll('.hv-mini-table').length, cells:h.querySelectorAll('.hv-mini-table td .vcell-text').length, badges:h.querySelectorAll('.vb-badge').length, comments:h.querySelectorAll('.vb-comments').length, image:h.querySelectorAll('.vb-image').length, attachments:h.querySelectorAll('.vb-attachments').length, up:!document.getElementById('hv-up').hidden});})()`));
    ok(hvInfo.tables >= 1 && hvInfo.cells >= 10 && hvInfo.badges >= 4 && hvInfo.up, '横向视图显示可编辑表格（' + hvInfo.cells + ' 格）与可点击图标（' + hvInfo.badges + ' 个）及上钻按钮');
    const hc = await rectOfExpr(`Array.from(document.querySelectorAll('#horiz-body .hv-mini-table td .vcell-text')).find(function(e){return e.textContent.trim().length>0;})`);
    await page.dblclick(hc.x, hc.y); await sleep(380);
    ok(await page.eval(`App.ui.editing && App.ui.editing.type === 'viewcell'`), '横向视图双击表格单元格进入编辑');
    await page.eval(`(function(){var h=document.querySelector('#horiz-body .vcell-text[contenteditable="true"]'); var r=document.createRange(); r.selectNodeContents(h); var s=getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand('insertText',false,'HORIZ_EDIT');})()`);
    await page.key('Enter', { code: 'Enter', vk: 13, wait: 480 });
    const hvEdit = await page.eval(`(function(){var m=Store.currentMap(); var hit=false; Object.keys(m.nodes).forEach(function(id){var n=m.nodes[id]; if(n.table) n.table.cells.forEach(function(row){row.forEach(function(c){if(c&&c.text==='HORIZ_EDIT') hit=true;});});}); return JSON.stringify({hit:hit, editing:!!App.ui.editing});})()`);
    ok(JSON.parse(hvEdit).hit && !JSON.parse(hvEdit).editing, '横向视图编辑表格单元格并提交写入工程数据');
    const hcb = await rectOfExpr(`document.querySelector('#horiz-body .vb-comments')`);
    await page.click(hcb.x, hcb.y, { wait: 500 });
    ok(await page.eval(`!!document.querySelector('#modal-root .modal') && document.querySelector('#modal-root .modal-head span').textContent === '批注'`), '横向视图点击 💬 批注图标打开批注窗口');
    await page.eval(`document.querySelector('#modal-root .modal-close').click()`); await sleep(220);
    const hib = await rectOfExpr(`document.querySelector('#horiz-body .vb-image')`);
    await page.click(hib.x, hib.y, { wait: 500 });
    ok(await page.eval(`!!document.querySelector('#modal-root .modal') && document.querySelector('#modal-root .modal-head span').textContent === '图片预览'`), '横向视图点击 🖼 图片图标打开图片预览');
    await page.eval(`document.querySelector('#modal-root .modal-close').click()`); await sleep(220);

    /* ============ 9. 新视图「横向嵌套视图」============ */
    sec('9. 横向嵌套视图：一行两列表格递归嵌套 / 可编辑 / 图标可用 / 不可折叠');
    const nestedBtn = await page.eval(`(function(){var b=document.querySelector('#view-switch button[data-mode="nested"]'); return JSON.stringify({exists:!!b, count:document.querySelectorAll('#view-switch button').length, text:b?b.textContent:''});})()`);
    ok(JSON.parse(nestedBtn).exists && JSON.parse(nestedBtn).count === 4, '顶栏新增第 4 个视图模式按钮「' + JSON.parse(nestedBtn).text + '」');
    const nb = await rectOfExpr(`document.querySelector('#view-switch button[data-mode="nested"]')`);
    await page.click(nb.x, nb.y, { wait: 650 });
    const nv = JSON.parse(await page.eval(`(function(){var host=document.getElementById('nested-body'); var root=host.querySelector('.nv-pair.nv-depth-0'); var rootTds=root?root.querySelectorAll(':scope > tbody > tr > td'):[]; var nestedPairs=host.querySelectorAll('.nv-pair .nv-pair').length; return JSON.stringify({mode:App.ui.viewMode, bodyCls:document.body.classList.contains('view-nested'), pairs:host.querySelectorAll('.nv-pair').length, leaves:host.querySelectorAll('.nv-leaf').length, rootTds:rootTds.length, rootNode:rootTds[0]?rootTds[0].querySelector('.nv-node')!==null:false, rootKidsCell:rootTds[1]?rootTds[1].classList.contains('nv-td-kids'):false, nestedPairs:nestedPairs, tables:host.querySelectorAll('.nv-mini-table').length, carets:host.querySelectorAll('.hv-caret').length, up:!document.getElementById('nv-up').hidden, badges:host.querySelectorAll('.vb-badge').length});})()`));
    ok(nv.mode === 'nested' && nv.bodyCls && nv.pairs >= 2 && nv.rootTds === 2 && nv.rootNode && nv.rootKidsCell && nv.nestedPairs >= 1,
      `嵌套横向视图结构：根表格为一行两列（${nv.rootTds} 格：本节点 + 子节点区），内部嵌套 ${nv.nestedPairs} 个下级「一行两列」表格，${nv.leaves} 个叶子单格`);
    ok(nv.carets === 0 && nv.up && nv.badges >= 4, '嵌套横向视图不提供折叠/展开按钮（0 个折叠箭头），顶部显示上钻按钮并保留 ' + nv.badges + ' 个可点击图标（含批注/图片/附件等）');
    await page.shot(path.join(SHOTS, '122-nested-view.png'));
    // 节点文字编辑
    const nvText = await rectOfExpr(`Array.from(document.querySelectorAll('#nested-body .nv-text')).find(function(e){return e.textContent.trim()==='发出存货计价方法对比';}) || document.querySelector('#nested-body .nv-text')`);
    await page.dblclick(nvText.x, nvText.y); await sleep(400);
    ok(await page.eval(`App.ui.editing && App.ui.editing.type === 'nested' && !!document.querySelector('#nested-body .nv-text[contenteditable="true"]')`), '嵌套横向视图双击节点文字进入行内编辑');
    await page.eval(`(function(){var h=document.querySelector('#nested-body .nv-text[contenteditable="true"]'); var r=document.createRange(); r.selectNodeContents(h); var s=getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand('insertText',false,'NESTED_NODE_EDIT');})()`);
    await page.key('Enter', { code: 'Enter', vk: 13, wait: 450 });
    ok(await page.eval(`Array.prototype.some.call(Object.keys(Store.currentMap().nodes),function(id){return Store.currentMap().nodes[id].text==='NESTED_NODE_EDIT';})`), '嵌套横向视图节点文字编辑提交保存');
    // 表格单元格编辑
    const nvCell = await rectOfExpr(`Array.from(document.querySelectorAll('#nested-body .nv-mini-table td .vcell-text')).find(function(e){return e.textContent.trim().length>0;})`);
    await page.dblclick(nvCell.x, nvCell.y); await sleep(400);
    ok(await page.eval(`App.ui.editing && App.ui.editing.type === 'viewcell'`), '嵌套横向视图表格单元格可双击编辑');
    await page.eval(`(function(){var h=document.querySelector('#nested-body .vcell-text[contenteditable="true"]'); var r=document.createRange(); r.selectNodeContents(h); var s=getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand('insertText',false,'NESTED_CELL_EDIT');})()`);
    await page.key('Enter', { code: 'Enter', vk: 13, wait: 480 });
    ok(await page.eval(`(function(){var m=Store.currentMap(); var hit=false; Object.keys(m.nodes).forEach(function(id){var n=m.nodes[id]; if(n.table)n.table.cells.forEach(function(row){row.forEach(function(c){if(c&&c.text==='NESTED_CELL_EDIT')hit=true;});});}); return hit;})()`), '嵌套横向视图表格单元格编辑提交保存');
    // 嵌套视图内批注 / 图片图标
    const ncb = await rectOfExpr(`document.querySelector('#nested-body .vb-comments')`);
    await page.click(ncb.x, ncb.y, { wait: 500 });
    ok(await page.eval(`!!document.querySelector('#modal-root .modal') && document.querySelector('#modal-root .modal-head span').textContent === '批注'`), '嵌套横向视图点击 💬 批注图标打开批注窗口');
    await page.eval(`document.querySelector('#modal-root .modal-close').click()`); await sleep(220);
    // 嵌套视图内下钻图标：先给节点创建子导图
    const drillInfo = JSON.parse(await page.eval(`(function(){var mid=Store.currentMapId(); var cid=Store.createChildMap(mid,'c2_end','嵌套下钻测试'); App.refresh(); return JSON.stringify({cid:cid});})()`));
    await sleep(550);
    const dgb = await rectOfExpr(`document.querySelector('#nested-body .vb-drillDown')`);
    ok(!!dgb, '嵌套横向视图显示 ↘ 下钻图标');
    await page.click(dgb.x, dgb.y, { wait: 600 });
    ok(await page.eval(`Store.currentMapId() === '${drillInfo.cid}'`), '嵌套横向视图点击 ↘ 下钻图标进入子导图');
    await page.eval(`Store.deleteMap('${drillInfo.cid}'); App.openMap('m_ch2'); App.setViewMode('map');`); await sleep(500);
    ok(await page.eval(`App.ui.viewMode === 'map' && !!Renderer.nodeEl(Store.currentMap().rootId)`), '切回思维导图视图正常恢复画布');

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
