/* 交互场景测试 3：PNG/SVG 生成、Markdown、.mmap 工程文件、HTML 导出对话框、大纲、暗夜主题、样式编辑、附件上传、右键菜单 */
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
    fs.mkdirSync(SHOTS, { recursive: true });

    /* ---------- 1. SVG / PNG ---------- */
    sec('导出 SVG 矢量图 / PNG 图片');
    const svgInfo = await page.eval(`(function(){var r=Exporter.buildExportSVGString(); window.__svg = r; return {W:r.W, H:r.H, len:r.svg.length, hasFO:r.svg.indexOf('foreignObject')>0, hasStyle:r.svg.indexOf('CDATA')>0, hasNode:r.svg.indexOf('mm-node')>0};})()`);
    console.log('   ', JSON.stringify(svgInfo));
    ok(svgInfo.len > 8000 && svgInfo.hasFO && svgInfo.hasStyle && svgInfo.hasNode, 'SVG 字符串生成成功（' + Math.round(svgInfo.len / 1024) + ' KB）');
    const svgStr = await page.eval('window.__svg.svg');
    fs.writeFileSync(path.join(SHOTS, 'export-test.svg'), svgStr, 'utf-8');
    ok(fs.statSync(path.join(SHOTS, 'export-test.svg')).size === Buffer.byteLength(svgStr, 'utf-8'), 'SVG 文件已写出');

    const pngInfo = await page.eval(`(function(){
      return new Promise(function(resolve){
        try {
          var r = window.__svg;
          var url = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(r.svg)));
          var img = new Image();
          img.onload = function(){
            try {
              var cv = document.createElement('canvas');
              cv.width = Math.round(r.W * 1); cv.height = Math.round(r.H * 1);
              var ctx = cv.getContext('2d');
              ctx.drawImage(img, 0, 0);
              resolve({ ok: true, w: cv.width, h: cv.height, data: cv.toDataURL('image/png') });
            } catch(e) { resolve({ ok:false, err: e.message }); }
          };
          img.onerror = function(){ resolve({ok:false, err:'image load error'}); };
          img.src = url;
        } catch(e) { resolve({ok:false, err:e.message}); }
      });
    })()`);
    ok(pngInfo.ok === true, 'SVG(foreignObject) 可被浏览器栅格化为位图' + (pngInfo.err ? '：' + pngInfo.err : ''));
    if (pngInfo.ok) {
      const b64 = String(pngInfo.data).split(',')[1];
      fs.writeFileSync(path.join(SHOTS, 'export-test.png'), Buffer.from(b64, 'base64'));
      const sz = fs.statSync(path.join(SHOTS, 'export-test.png')).size;
      ok(sz > 15000, 'PNG 写出成功 ' + pngInfo.w + '×' + pngInfo.h + '，' + Math.round(sz / 1024) + ' KB');
    }

    /* 端到端：Exporter.exportPNG 捕获 blob */
    const capPng = await page.eval(`(function(){
      return new Promise(function(resolve){
        var orig = App.downloadBlob, got = null;
        App.downloadBlob = function(blob, name){ got = { name: name, size: blob.size, type: blob.type }; };
        Exporter.exportPNG();
        var tries = 0;
        var t = setInterval(function(){ tries++; if (got || tries > 40) { clearInterval(t); App.downloadBlob = orig; resolve(got); } }, 100);
      });
    })()`);
    ok(!!capPng && /image\/png/.test(capPng.type) && capPng.size > 15000 && /\.png$/.test(capPng.name), 'exportPNG() 端到端产出 PNG：' + JSON.stringify(capPng));

    /* ---------- 2. Markdown（切到第二章，含表格、批注） ---------- */
    sec('导出 Markdown 大纲');
    await page.eval(`App.openMap('m_ch2')`);
    await sleep(400);
    const md = await page.eval(`(function(){
      return new Promise(function(resolve){
        var orig = App.downloadBlob, cap = null;
        App.downloadBlob = function(blob, name){ blob.text().then(function(t){ cap = { name: name, text: t }; }); };
        Exporter.exportMarkdown();
        setTimeout(function(){ App.downloadBlob = orig; resolve(cap); }, 350);
      });
    })()`);
    ok(!!md && /\.md$/.test(md.name), 'Markdown 文件名：' + (md && md.name));
    ok(md.text.indexOf('# 第二章 存货') === 0, 'Markdown 以导图标题开始');
    ok(md.text.indexOf('- 存货的初始计量') >= 0 && md.text.indexOf('  - 外购存货的成本') >= 0, '层级缩进正确（支持孙节点）');
    ok(md.text.indexOf('| 方法 | 特点 | 适用情形 |') >= 0 && md.text.indexOf('| --- | --- | --- |') >= 0, '表格节点导出为 Markdown 表格');
    ok(md.text.indexOf('💬') >= 0 && md.text.indexOf('易错') >= 0, '批注与备注导出为引用');
    ok(md.text.indexOf('📎 附件：存货复习提纲.txt') >= 0, '附件信息导出');
    fs.writeFileSync(path.join(SHOTS, 'export-test.md'), md.text, 'utf-8');

    /* ---------- 3. 工程文件 .mmap ---------- */
    sec('导出 / 解析工程文件 .mmap');
    const capMmap = await page.eval(`(function(){
      return new Promise(function(resolve){
        var orig = App.downloadBlob, cap = null;
        App.downloadBlob = function(blob, name){ blob.text().then(function(t){ cap = { name: name, text: t }; }); };
        App.exportProjectFile();
        setTimeout(function(){ App.downloadBlob = orig; resolve(cap); }, 350);
      });
    })()`);
    ok(!!capMmap && /\.mmap$/.test(capMmap.name), '.mmap 文件名：' + (capMmap && capMmap.name));
    const mmapObj = JSON.parse(capMmap.text);
    ok(mmapObj.maps.length === 6 && mmapObj.activeMapId === 'm_ch2', '.mmap 内容包含 6 张导图与当前导图');
    ok(!!mmapObj.maps[2].nodes['c2_table'].table && mmapObj.maps[2].nodes['c2_end'].comments.length >= 1, '.mmap 包含表格与批注数据');
    fs.writeFileSync(path.join(SHOTS, 'export-test.mmap'), capMmap.text, 'utf-8');

    /* ---------- 4. HTML 导出对话框（仅当前导图） ---------- */
    sec('导出网页对话框');
    await page.eval(`Exporter.exportHTMLDialog()`);
    await sleep(300);
    const dlg = await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); return {open:!!m, title:m?m.querySelector('.modal-head span').textContent:'', radios:document.querySelectorAll('#modal-root input[name=exp-scope]').length, checks:document.querySelectorAll('#modal-root .check-row').length, btns:Array.prototype.map.call(document.querySelectorAll('#modal-root .modal-foot .btn'),function(x){return x.textContent;})};})()`);
    ok(dlg.open && dlg.title === '导出网页（HTML）', '导出对话框打开：' + dlg.title);
    ok(dlg.radios === 2 && dlg.checks >= 4, '对话框包含 2 个范围选项与内容勾选');
    await page.eval(`(function(){var r=document.querySelector('#modal-root input[name=exp-scope][value=current]'); r.click();})()`);
    await sleep(200);
    const childRowShown = await page.eval(`(function(){var rows=document.querySelectorAll('#modal-root .check-row'); return rows.length && rows[0].style.display !== 'none';})()`);
    ok(childRowShown === true, '选择「仅当前导图」后显示「包含子导图」选项');
    await page.shot(path.join(SHOTS, '30-export-dialog.png'));
    const capHtml = await page.eval(`(function(){
      return new Promise(function(resolve){
        var orig = App.downloadBlob, cap = null;
        App.downloadBlob = function(blob, name){ blob.text().then(function(t){ cap = { name: name, text: t }; }); };
        var btns = document.querySelectorAll('#modal-root .modal-foot .btn');
        for (var i = 0; i < btns.length; i++) if (btns[i].textContent.trim() === '导出网页') { btns[i].click(); break; }
        setTimeout(function(){ App.downloadBlob = orig; resolve(cap); }, 450);
      });
    })()`);
    ok(!!capHtml && capHtml.name === '注会《会计》学习笔记-第二章 存货.html', '仅当前导图导出的文件名：' + (capHtml && capHtml.name));
    ok(capHtml.text.indexOf('第二章 存货') > 0 && capHtml.text.indexOf('第四章') < 0 && capHtml.text.indexOf('第一章 总论') < 0, '导出内容只包含当前导图（不含其他章节文字）');
    ok(capHtml.text.length > 80000, 'HTML 体积合理 ' + Math.round(capHtml.text.length / 1024) + ' KB');
    const dlgClosed = await page.eval(`document.getElementById('modal-root').hidden`);
    ok(dlgClosed === true, '导出后对话框关闭');

    /* ---------- 5. 大纲视图（视图模式切换） ---------- */
    sec('大纲视图');
    const tabRect = await page.eval(`(function(){var b=document.querySelector('#view-switch button[data-mode="outline"]'); var r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await page.click(tabRect.x, tabRect.y, { wait: 350 });
    const outline = await page.eval(`(function(){return {mode:App.ui.viewMode, visible:getComputedStyle(document.getElementById('outline-view')).display!=='none', viewportHidden:getComputedStyle(document.getElementById('viewport')).display==='none', items:document.querySelectorAll('#outline-list .ol-item').length, first:document.querySelector('#outline-list .ol-item .ol-text').textContent, marks:Array.prototype.map.call(document.querySelectorAll('#outline-list .ol-mark'),function(x){return x.textContent;}).slice(0,4), count:document.getElementById('outline-count').textContent};})()`);
    console.log('   ', JSON.stringify(outline));
    ok(outline.mode === 'outline' && outline.visible && outline.viewportHidden && outline.items >= 30, '切换到「大纲视图」模式并列出 ' + outline.items + ' 个节点（' + outline.count + '）');
    await page.clickSel('#outline-list .ol-item[data-id="c2_init"]');
    await sleep(300);
    const afterOutline = await page.eval(`(function(){return {sel:App.ui.selection.slice(), tab:App.ui.inspectorTab, editing:!!App.ui.editing};})()`);
    ok(afterOutline.sel.length === 1 && afterOutline.sel[0] === 'c2_init' && !afterOutline.editing, '点击大纲条目选中对应节点: ' + JSON.stringify(afterOutline.sel));
    await page.shot(path.join(SHOTS, '31-outline.png'));
    const tabMap = await page.eval(`(function(){var b=document.querySelector('#view-switch button[data-mode="map"]'); var r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await page.click(tabMap.x, tabMap.y, { wait: 450 });
    ok(await page.eval(`App.ui.viewMode==='map' && getComputedStyle(document.getElementById('viewport')).display!=='none' && document.querySelectorAll('#node-layer .mm-node').length>20`), '切回「思维导图」模式，画布正常渲染');

    /* ---------- 6. 右键菜单 ---------- */
    sec('右键菜单');
    const nodeR = await page.eval(`(function(){var r=Renderer.nodeScreenRect('c2_init'); return {x:r.cx,y:(r.top+r.bottom)/2};})()`);
    await page.contextClick(nodeR.x, nodeR.y);
    const menu = await page.eval(`(function(){var m=document.getElementById('ctx-menu'); return {open:!m.hidden, items:Array.prototype.map.call(m.querySelectorAll('.cm-item .cm-label'),function(x){return x.textContent;})};})()`);
    ok(menu.open && menu.items.length >= 10, '节点右键菜单打开，' + menu.items.length + ' 项：' + menu.items.slice(0, 6).join('、') + '…');
    ok(menu.items.indexOf('编辑文字') >= 0 && menu.items.indexOf('下钻') < 0 && menu.items.some(function(x){return x.indexOf('子导图') >= 0;}), '菜单含编辑文字与新建子导图项');
    await page.shot(path.join(SHOTS, '32-context-menu.png'));
    await page.key('Escape', { code: 'Escape', vk: 27, wait: 200 });
    ok((await page.eval(`document.getElementById('ctx-menu').hidden`)) === true, 'Esc 关闭右键菜单');

    /* ---------- 7. 暗夜主题 ---------- */
    sec('切换暗夜主题');
    const thRect = await page.eval(`(function(){var r=document.getElementById('btn-theme').getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await page.click(thRect.x, thRect.y, { wait: 250 });
    const menuItems = await page.eval(`(function(){return Array.prototype.map.call(document.querySelectorAll('#ctx-menu .cm-item'),function(x){return x.querySelector('.cm-label')?x.querySelector('.cm-label').textContent:'';});})()`);
    ok(menuItems.indexOf('暗夜') >= 0, '主题菜单列出五套主题：' + menuItems.join('、'));
    const darkRect = await page.eval(`(function(){var items=document.querySelectorAll('#ctx-menu .cm-item'); for(var i=0;i<items.length;i++){ if(items[i].querySelector('.cm-label') && items[i].querySelector('.cm-label').textContent==='暗夜'){ var r=items[i].getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; } } return null;})()`);
    await page.click(darkRect.x, darkRect.y, { wait: 500 });
    const dark = await page.eval(`(function(){var m=Store.currentMap(); var bg=getComputedStyle(document.getElementById('viewport')).backgroundColor; var root=Renderer.nodeEl('c2_root'); var cs=root?getComputedStyle(root):null; return {theme:m.theme, bg:bg, rootColor:cs?cs.color:'', nodes:document.querySelectorAll('#node-layer .mm-node').length};})()`);
    console.log('   ', JSON.stringify(dark));
    ok(dark.theme === 'dark' && dark.nodes >= 30, '暗夜主题已应用并重绘 ' + dark.nodes + ' 个节点');
    await page.eval(`App.setSelection(['c2_root']); Renderer.fitView();`);
    await sleep(400);
    await page.shot(path.join(SHOTS, '33-dark-theme.png'));
    /* 切回清新 */
    await page.eval(`Store.setMapProps('m_ch2', {theme:'classic'}, '恢复主题'); App.refresh();`);
    await sleep(250);

    /* ---------- 8. 样式编辑（通过右侧面板控件） ---------- */
    sec('节点样式编辑（右侧面板）');
    await page.eval(`App.setSelection(['c2_end']);`);
    await sleep(300);
    const shapeClick = await page.eval(`(function(){var bs=document.querySelectorAll('#insp-body .seg button'); for(var i=0;i<bs.length;i++){ if(bs[i].textContent.trim()==='胶囊'){ bs[i].scrollIntoView({block:'center'}); var r=bs[i].getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; } } return null;})()`);
    ok(!!shapeClick, '样式面板存在「胶囊」形状按钮');
    await page.click(shapeClick.x, shapeClick.y, { wait: 300 });
    const fillClick = await page.eval(`(function(){var sws=document.querySelectorAll('#insp-body .field .swatches .sw'); if(sws.length < 4) return null; var sw=sws[3]; sw.scrollIntoView({block:'center'}); var r=sw.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,color:sw.title};})()`);
    await page.click(fillClick.x, fillClick.y, { wait: 300 });
    const fsSet = await page.eval(`(function(){var sels=document.querySelectorAll('#insp-body select'); for(var i=0;i<sels.length;i++){ if(sels[i].title==='字号'){ sels[i].value='24'; sels[i].dispatchEvent(new Event('change',{bubbles:true})); return true; } } return false;})()`);
    await sleep(300);
    const mkClick = await page.eval(`(function(){var bs=document.querySelectorAll('#insp-body .mk-btn'); for(var i=0;i<bs.length;i++){ if(bs[i].textContent==='⭐'){ bs[i].scrollIntoView({block:'center'}); var r=bs[i].getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; } } return null;})()`);
    if (mkClick) await page.click(mkClick.x, mkClick.y, { wait: 300 });
    const styleRes = await page.eval(`(function(){var n=Store.currentMap().nodes['c2_end']; return {shape:n.shape, fill:n.fill, fontSize:n.fontSize, markers:n.markers};})()`);
    console.log('   ', JSON.stringify(styleRes));
    ok(styleRes.shape === 'capsule', '形状改为胶囊并写入数据');
    ok(!!styleRes.fill && /^#/.test(styleRes.fill), '填充色写入：' + styleRes.fill);
    ok(styleRes.fontSize === 24, '字号改为 24');
    ok(fsSet === true && styleRes.markers && styleRes.markers.indexOf('star') >= 0, '标记 ⭐ 已添加');
    await page.eval(`Renderer.centerOnNode('c2_end'); App.positionQuickBars();`);
    await sleep(250);
    await page.shot(path.join(SHOTS, '34-style-edit.png'));

    /* ---------- 9. 附件上传（真实文件输入） ---------- */
    sec('附件上传（文件输入）');
    const fpath = path.join(SHOTS, 'att-explanation.txt');
    fs.writeFileSync(fpath, '这是通过界面上传的附件：存货跌价准备测试文件。\n', 'utf-8');
    await page.eval(`App.setSelection(['c2_root']); App.ui.attachTarget='c2_root';`);
    await sleep(250);
    const beforeAtt = await page.eval(`(Store.currentMap().nodes['c2_root'].attachments||[]).length`);
    await page.send('DOM.enable');
    const doc = await page.send('DOM.getDocument', { depth: 1 });
    const q = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#file-attach' });
    await page.send('DOM.setFileInputFiles', { nodeId: q.nodeId, files: [fpath] });
    await sleep(700);
    const upCount = await page.eval(`(Store.currentMap().nodes['c2_root'].attachments||[]).length`);
    if (upCount === beforeAtt) {
      // 某些版本不会自动派发 change，手动补一次
      await page.eval(`document.getElementById('file-attach').dispatchEvent(new Event('change', { bubbles: true }));`);
      await sleep(700);
    }
    const afterAtt = await page.eval(`(function(){var n=Store.currentMap().nodes['c2_root']; return {n:(n.attachments||[]).length, names:(n.attachments||[]).map(function(a){return a.name;}), dataOk:(n.attachments||[]).every(function(a){return a.dataUrl && a.dataUrl.indexOf('data:')===0;}), listItems:document.querySelectorAll('#insp-body .att-item').length, inspectorTab:App.ui.inspectorTab};})()`);
    console.log('   ', JSON.stringify(afterAtt));
    ok(afterAtt.n === beforeAtt + 1 && afterAtt.names.indexOf('att-explanation.txt') >= 0, '附件上传成功：' + afterAtt.names.join('、'));
    ok(afterAtt.dataOk === true, '附件内容以 dataURL 嵌入工程');
    ok(afterAtt.listItems >= 2, '右侧「附件」列表刷新显示 ' + afterAtt.listItems + ' 个附件');
    await page.shot(path.join(SHOTS, '35-attachment-added.png'));

    /* 刷新页面后附件仍在（从 IndexedDB 恢复） */
    await page.eval(`Store.flush()`);
    await sleep(500);
    await page.reload();
    await sleep(1500);
    const persisted = await page.eval(`(function(){var m=Store.currentMap(); var n=m.nodes['c2_end']; return {map:m.id, shape:n.shape, fill:n.fill, att:(m.nodes['c2_root'].attachments||[]).length, attName:(m.nodes['c2_root'].attachments||[]).map(function(a){return a.name;}).join(','), theme:m.theme};})()`);
    console.log('   ', JSON.stringify(persisted));
    ok(persisted.map === 'm_ch2' && persisted.shape === 'capsule' && !!persisted.fill && persisted.att === beforeAtt + 1, '刷新后样式修改与新增附件均已持久化');
    ok(persisted.theme === 'classic', '恢复的经典主题已持久化');

    console.log('\n页面错误：', page.errors.length ? page.errors : '无');
    console.log(`\n结果：${pass} 通过，${fail} 失败`);
  } catch (e) {
    console.error('\nSCENARIO CRASH:', e && e.stack || e);
    try { await page.shot(path.join(SHOTS, 'crash3.png')); } catch (err) { /* ignore */ }
    console.log('页面错误：', page.errors);
    fail++;
  } finally {
    await b.close();
    process.exit(fail ? 1 : 0);
  }
})();
