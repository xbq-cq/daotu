/* 交互场景测试 4：树形图布局、紧凑布局、新建子导图下钻/上钻、表格转换、.mmap 导入 */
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
    const center = (expr) => page.eval(`(function(){var e=${expr}; if(!e) return null; e.scrollIntoView && e.scrollIntoView({block:'center'}); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    async function menuPick(menuItemText) {
      const r = await page.eval(`(function(){var items=document.querySelectorAll('#ctx-menu .cm-item'); for(var i=0;i<items.length;i++){ var lb=items[i].querySelector('.cm-label'); if(lb && lb.textContent.trim()===${JSON.stringify(menuItemText)}){ var r=items[i].getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; } } return null;})()`);
      if (!r) throw new Error('菜单中找不到: ' + menuItemText);
      await page.click(r.x, r.y, { wait: 350 });
    }

    /* ---------- 1. 树形图（向下） + 紧凑布局 ---------- */
    sec('布局：树形图（向下）与紧凑布局');
    // 打开使用指南（27+ 节点）看树形图
    await page.eval(`App.openMap('m_guide')`);
    await sleep(400);
    let r = await center(`document.getElementById('btn-layout')`);
    await page.click(r.x, r.y, { wait: 250 });
    await menuPick('树形图（向下）');
    const td = await page.eval(`(function(){var m=Store.currentMap(), L=Renderer.L; var ps=Object.values(L.positions); var root=L.positions[m.rootId]; var out=ps.every(function(p){return isFinite(p.x)&&isFinite(p.y);}); var below=ps.every(function(p){return p.id===m.rootId || p.y > root.y+root.h; }); var overlap=0; for(var i=0;i<ps.length;i++)for(var j=i+1;j<ps.length;j++){var a=ps[i],c=ps[j]; if(a.x<c.x+c.w-0.5&&c.x<a.x+a.w-0.5&&a.y<c.y+c.h-0.5&&c.y<a.y+a.h-0.5) overlap++;} return {layout:m.layout, n:L.visibleCount, finite:out, below:below, overlap:overlap, bounds:L.bounds, zoom:App.ui.zoom};})()`);
    console.log('   ', JSON.stringify(td).slice(0, 180));
    ok(td.layout === 'tree-down' && td.n >= 25, '切换为 tree-down，可见节点 ' + td.n);
    ok(td.finite && td.below && td.overlap === 0, '树形图子节点全部在根下方且无重叠（overlap=' + td.overlap + '）');
    await page.shot(path.join(SHOTS, '40-tree-down.png'));
    const boundsStd = await page.eval(`(function(){var b=Renderer.L.bounds; return {w:Math.round(b.w), h:Math.round(b.h)};})()`);
    r = await center(`document.getElementById('btn-layout')`);
    await page.click(r.x, r.y, { wait: 250 });
    await menuPick('节点紧凑模式');
    const cmp = await page.eval(`(function(){var m=Store.currentMap(), b=Renderer.L.bounds; return {spacing:m.spacing, w:Math.round(b.w), h:Math.round(b.h)};})()`);
    ok(cmp.spacing === 'compact' && cmp.h < boundsStd.h && cmp.w < boundsStd.w, `节点紧凑模式生效：树形图包围盒 ${boundsStd.w}×${boundsStd.h} → ${cmp.w}×${cmp.h}`);
    await page.shot(path.join(SHOTS, '41-tree-down-compact.png'));
    /* 还原使用指南布局与间隔 */
    await page.eval(`Store.setMapProps('m_guide', {layout:'logic-right', spacing:'standard'}, '还原布局'); App.refresh();`);
    await sleep(350);

    /* ---------- 2. 新建子导图（下钻） ---------- */
    sec('新建子导图：从节点新建 → 下钻 → 上钻');
    const leafId = await page.eval(`(function(){var m=Store.currentMap(); var ids=Object.keys(m.nodes).filter(function(id){var n=m.nodes[id]; return (!n.children||!n.children.length) && !n.table && (n.text||'').length>2;}); return ids[0];})()`);
    ok(!!leafId, '找到叶子节点用于测试：' + leafId);
    await page.eval(`App.setSelection([${JSON.stringify(leafId)}]);`);
    await sleep(250);
    const newChildBtn = await center(`(function(){var bs=document.querySelectorAll('#insp-body .drill-card .btn'); for(var i=0;i<bs.length;i++){ if(bs[i].textContent.indexOf('新建子导图并关联')>=0) return bs[i]; } return null;})()`);
    ok(!!newChildBtn, '右侧面板存在「新建子导图并关联」按钮');
    await page.click(newChildBtn.x, newChildBtn.y, { wait: 350 });
    const promptOpen = await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); return {open:!!m, title:m?m.querySelector('.modal-head span').textContent:'', input:m?m.querySelector('input.inp').value:''};})()`);
    ok(promptOpen.open && promptOpen.title === '新建子导图', '弹出「新建子导图」输入框，默认标题：' + promptOpen.input);
    await page.eval(`(function(){var i=document.querySelector('#modal-root input.inp'); i.value='测试子导图'; i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await sleep(120);
    const createBtn = await center(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); for(var i=0;i<bs.length;i++){ if(bs[i].textContent.trim()==='创建并进入') return bs[i]; } return null;})()`);
    await page.click(createBtn.x, createBtn.y, { wait: 600 });
    const childInfo = await page.eval(`(function(){var m=Store.currentMap(), ws=Store.workspace; var parent=ws.maps.filter(function(x){return x.id==='m_guide';})[0]; var pn=parent.nodes[${JSON.stringify(leafId)}]; return {mapId:m.id, title:m.title, rootText:m.nodes[m.rootId].text, parentMapId:m.parentMapId, parentNodeId:m.parentNodeId, linkOnParent:pn.linkMapId===m.id, crumb:document.getElementById('breadcrumb').textContent, upBtn:!!document.querySelector('#breadcrumb .bc-up'), maps:ws.maps.length};})()`);
    console.log('   ', JSON.stringify(childInfo));
    ok(childInfo.mapId !== 'm_guide' && childInfo.title === '测试子导图', '创建并进入新子导图《测试子导图》');
    ok(childInfo.parentMapId === 'm_guide' && childInfo.parentNodeId === leafId && childInfo.linkOnParent === true, '父子关联写入（parentMapId/parentNodeId/linkMapId）');
    ok(childInfo.crumb.indexOf('使用指南') >= 0 && childInfo.crumb.indexOf('测试子导图') >= 0 && childInfo.upBtn, '面包屑与上钻按钮出现：' + childInfo.crumb);
    ok(childInfo.maps === 7, '导图数 6 → 7');
    await page.shot(path.join(SHOTS, '42-new-child-map.png'));
    const upR = await center(`document.querySelector('#breadcrumb .bc-up')`);
    await page.click(upR.x, upR.y, { wait: 550 });
    const back = await page.eval(`(function(){var m=Store.currentMap(); var n=m.nodes[${JSON.stringify(leafId)}]; return {mapId:m.id, sel:App.ui.selection.slice(), hasChip:!!(Renderer.nodeEl(${JSON.stringify(leafId)}) && Renderer.nodeEl(${JSON.stringify(leafId)}).querySelector('.mm-drill-chip')), chipText:(Renderer.nodeEl(${JSON.stringify(leafId)}).querySelector('.mm-drill-chip')||{}).textContent};})()`);
    console.log('   ', JSON.stringify(back));
    ok(back.mapId === 'm_guide' && back.sel[0] === leafId, '上钻回到使用指南并选中原节点');
    ok(back.hasChip === true && back.chipText.indexOf('测试子导图') >= 0, '父节点出现下钻标签：' + back.chipText);
    await page.shot(path.join(SHOTS, '43-child-linked.png'));
    /* 通过节点上的下钻标签再次进入子导图（真实鼠标点击） */
    const chipR = await center(`Renderer.nodeEl(${JSON.stringify(leafId)}).querySelector('.mm-drill-chip')`);
    await page.click(chipR.x, chipR.y, { wait: 550 });
    const again = await page.eval(`Store.currentMap().title`);
    ok(again === '测试子导图', '点击节点「下钻」标签再次进入《测试子导图》');

    /* ---------- 3. 表格：转换 / 取消（界面按钮 + 确认框） ---------- */
    sec('转换为表格 / 取消表格（界面流程）');
    await page.eval(`App.openMap('m_guide')`);
    await sleep(350);
    const leaf2 = await page.eval(`(function(){var m=Store.currentMap(); var ids=Object.keys(m.nodes).filter(function(id){var n=m.nodes[id]; return (!n.children||!n.children.length) && !n.table && (n.text||'').length>2 && !n.linkMapId;}); return ids[0];})()`);
    await page.eval(`App.setSelection([${JSON.stringify(leaf2)}]);`);
    await sleep(250);
    const cvBtn = await center(`(function(){var bs=document.querySelectorAll('#insp-body .btn'); for(var i=0;i<bs.length;i++){ if(bs[i].textContent.indexOf('转换为表格')>=0) return bs[i]; } return null;})()`);
    ok(!!cvBtn, '节点面板存在「转换为表格」按钮');
    await page.click(cvBtn.x, cvBtn.y, { wait: 450 });
    const cvInfo = await page.eval(`(function(){var n=Store.currentMap().nodes[${JSON.stringify(leaf2)}]; return {rows:n.table&&n.table.rows, cols:n.table&&n.table.cols, ts:App.ui.tableSel&&App.ui.tableSel.nodeId===n.id, bar:!document.getElementById('table-bar').hidden, tds:document.querySelectorAll('#node-layer .mm-td').length};})()`);
    ok(cvInfo.rows === 3 && cvInfo.cols === 3 && cvInfo.ts && cvInfo.bar, '转换为 3×3 表格，出现表格工具栏与选区: ' + JSON.stringify(cvInfo));
    await page.shot(path.join(SHOTS, '44-converted-table.png'));
    /* 单击单元格输入文字（真实按键输入）：先把节点移到画布中央，避免被顶部表格工具栏遮住 */
    await page.eval(`Renderer.centerOnNode(${JSON.stringify(leaf2)}); App.positionQuickBars();`);
    await sleep(300);
    const cell = await page.eval(`(function(){var e=document.querySelector('.mm-td[data-node="${leaf2}"][data-r="0"][data-c="0"]'); var r=e.getBoundingClientRect(); var bar=document.getElementById('table-bar').getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2, belowBar:r.top > bar.bottom};})()`);
    ok(cell.belowBar === true, '单元格位于表格工具栏下方可点击');
    /* 单击只选中；双击进入文字编辑 */
    await page.click(cell.x, cell.y, { wait: 260 });
    ok((await page.eval(`App.ui.editing === null`)), '单击单元格仅选中');
    await page.dblclick(cell.x, cell.y);
    await sleep(320);
    ok((await page.eval(`App.ui.editing && App.ui.editing.type === 'cell'`)), '双击单元格进入编辑');
    await page.insertText('表头文字');
    await page.key('Enter', { code: 'Enter', vk: 13, wait: 350 });
    const cellTxt = await page.eval(`Store.currentMap().nodes[${JSON.stringify(leaf2)}].table.cells[0][0].text`);
    ok(cellTxt === '表头文字', '界面输入单元格文字成功：' + JSON.stringify(cellTxt));
    /* 取消表格（确认框） */
    const rmBtn = await center(`(function(){var bs=document.querySelectorAll('#table-bar .fbtn'); for(var i=0;i<bs.length;i++){ if(bs[i].textContent.trim()==='取消表格') return bs[i]; } return null;})()`);
    await page.click(rmBtn.x, rmBtn.y, { wait: 350 });
    const cf = await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); return {open:!!m, text:m?m.querySelector('.modal-body').textContent:''};})()`);
    ok(cf.open && cf.text.indexOf('普通节点') >= 0, '取消表格前弹出确认框');
    const okBtn = await center(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); for(var i=0;i<bs.length;i++){ if(bs[i].textContent.trim()==='取消表格') return bs[i]; } return null;})()`);
    await page.click(okBtn.x, okBtn.y, { wait: 450 });
    const rmInfo = await page.eval(`(function(){var n=Store.currentMap().nodes[${JSON.stringify(leaf2)}]; return {hasTable:!!n.table, ts:App.ui.tableSel, barHidden:document.getElementById('table-bar').hidden};})()`);
    ok(rmInfo.hasTable === false && rmInfo.ts === null && rmInfo.barHidden === true, '确认后表格移除、工具栏隐藏');
    /* Ctrl+Z 撤销：表格恢复 */
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 400 });
    const undoRm = await page.eval(`(function(){var n=Store.currentMap().nodes[${JSON.stringify(leaf2)}]; return {hasTable:!!n.table, text:n.table&&n.table.cells[0][0].text};})()`);
    ok(undoRm.hasTable === true && undoRm.text === '表头文字', 'Ctrl+Z 撤销取消表格，表格与内容恢复');

    /* ---------- 4. 导入 .mmap 工程文件（真实文件输入 + 确认框） ---------- */
    sec('导入工程文件（.mmap）');
    const mmapPath = path.join(SHOTS, 'export-test.mmap');
    ok(fs.existsSync(mmapPath), '测试用 .mmap 文件存在（场景 3 导出）');
    await page.send('DOM.enable');
    const doc = await page.send('DOM.getDocument', { depth: 1 });
    const q = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#file-import' });
    await page.send('DOM.setFileInputFiles', { nodeId: q.nodeId, files: [mmapPath] });
    await sleep(500);
    let conf = await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); return {open:!!m, title:m?m.querySelector('.modal-head span').textContent:'', text:m?m.querySelector('.modal-body').textContent.slice(0,80):''};})()`);
    if (!conf.open) {
      await page.eval(`document.getElementById('file-import').dispatchEvent(new Event('change', { bubbles: true }));`);
      await sleep(500);
      conf = await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); return {open:!!m, title:m?m.querySelector('.modal-head span').textContent:'', text:m?m.querySelector('.modal-body').textContent.slice(0,80):''};})()`);
    }
    console.log('   ', JSON.stringify(conf));
    ok(conf.open && conf.title === '导入工程文件' && conf.text.indexOf('6 张导图') >= 0, '导入前弹出确认框并统计导图数量');
    await page.shot(path.join(SHOTS, '45-import-confirm.png'));
    const impBtn = await center(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); for(var i=0;i<bs.length;i++){ if(bs[i].textContent.trim()==='导入并替换') return bs[i]; } return null;})()`);
    await page.click(impBtn.x, impBtn.y, { wait: 700 });
    const imported = await page.eval(`(function(){var ws=Store.workspace, m=Store.currentMap(); return {maps:ws.maps.length, active:m.id, title:m.title, hasTable:!!(m.nodes['c2_table']&&m.nodes['c2_table'].table), tableWrap:document.querySelectorAll('#node-layer .mm-table-wrap').length, sidebar:document.querySelectorAll('#map-list .map-item').length, errors:0};})()`);
    console.log('   ', JSON.stringify(imported));
    ok(imported.maps === 6 && imported.active === 'm_ch2' && imported.title === '第二章 存货', '导入成功：6 张导图，恢复导出时的当前导图 m_ch2');
    ok(imported.hasTable === true && imported.tableWrap >= 1 && imported.sidebar === 6, '导入后表格节点与侧栏列表正常渲染');
    await page.shot(path.join(SHOTS, '46-imported.png'));
    /* 撤销导入 → 回到导入前（7 张导图） */
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 500 });
    const undone = await page.eval(`(function(){var ws=Store.workspace; return {maps:ws.maps.length, active:ws.activeMapId};})()`);
    ok(undone.maps === 7, 'Ctrl+Z 可撤销导入，恢复导入前的 7 张导图（实际 ' + undone.maps + '）');

    console.log('\n页面错误：', page.errors.length ? page.errors : '无');
    console.log(`\n结果：${pass} 通过，${fail} 失败`);
  } catch (e) {
    console.error('\nSCENARIO CRASH:', e && e.stack || e);
    try { await page.shot(path.join(SHOTS, 'crash4.png')); } catch (err) { /* ignore */ }
    console.log('页面错误：', page.errors);
    fail++;
  } finally {
    await b.close();
    process.exit(fail ? 1 : 0);
  }
})();
