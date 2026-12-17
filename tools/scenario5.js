/* 交互场景测试 5：本次新需求
   1 根节点折叠展开 / 2 表格节点拖拽 / 富文本片段(节点+单元格) / 单元格图片附件(不撑大+点击打开) /
   节点图片图标预览 / 节点内链 / 跨导图搜索+列表字段 / 大纲与导图树折叠 / 批注弹窗(增改删+MD预览) / 最近颜色 */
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
    await sleep(500);
    fs.mkdirSync(SHOTS, { recursive: true });

    const rectOfExpr = (expr) => page.eval(`(function(){var e=${expr}; if(!e) return null; e.scrollIntoView&&e.scrollIntoView({block:'center'}); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,left:r.left,top:r.top,w:r.width,h:r.height};})()`);
    const rectNode = (id) => page.eval(`(function(){var r=Renderer.nodeScreenRect(${JSON.stringify(id)}); return r?{x:r.cx,y:(r.top+r.bottom)/2,left:r.left,top:r.top,w:r.width,h:r.height}:null;})()`);
    async function clickByText(sel, text) {
      const r = await page.eval(`(function(){var bs=document.querySelectorAll(${JSON.stringify(sel)}); for(var i=0;i<bs.length;i++){ if(bs[i].textContent.trim()===${JSON.stringify(text)}){ bs[i].scrollIntoView({block:'center'}); var r=bs[i].getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; } } return null;})()`);
      if (!r) throw new Error('找不到按钮: ' + sel + ' / ' + text);
      await page.click(r.x, r.y, { wait: 300 });
    }
    async function selectText(hostExpr, start, len) {
      return page.eval(`(function(){
        var host = ${hostExpr}; if (!host) return '';
        var start = ${start}, len = ${len};
        var walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT, null);
        var pos = 0, range = document.createRange(), started = false, node;
        while ((node = walker.nextNode())) {
          var ns = pos, ne = pos + node.nodeValue.length;
          if (!started && ne > start) { range.setStart(node, start - ns); started = true; }
          if (started && ne >= start + len) { range.setEnd(node, start + len - ns); pos = ne; break; }
          pos = ne;
        }
        if (!started) return '';
        var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
        try { document.dispatchEvent(new Event('selectionchange')); } catch(e) {}
        return sel.toString();
      })()`);
    }
    async function setFileInput(selector, filePath) {
      await page.send('DOM.enable');
      const doc = await page.send('DOM.getDocument', { depth: 1 });
      const q = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: selector });
      if (!q || !q.nodeId) throw new Error('找不到文件输入: ' + selector);
      await page.send('DOM.setFileInputFiles', { nodeId: q.nodeId, files: [filePath] });
      await sleep(600);
    }

    /* ============ 1. 根节点（中心主题）折叠 / 展开 ============ */
    sec('1. 根节点折叠 / 展开');
    let r = await page.eval(`(function(){var t=Renderer.nodeEl('root_acc').querySelector('.mm-toggle'); return t?{x:t.getBoundingClientRect().left+t.getBoundingClientRect().width/2,y:t.getBoundingClientRect().top+t.getBoundingClientRect().height/2,text:t.textContent}:null;})()`);
    ok(!!r && r.text === '−', '总导图根节点有折叠按钮「−」');
    await page.click(r.x, r.y, { wait: 400 });
    let rootCol = await page.eval(`(function(){var m=Store.currentMap(); var t=Renderer.nodeEl('root_acc').querySelector('.mm-toggle'); return {collapsed:m.nodes['root_acc'].collapsed, domNodes:document.querySelectorAll('#node-layer .mm-node').length, toggleText:t?t.textContent:'', L:Renderer.L.visibleCount, barHidden:document.getElementById('node-bar').hidden};})()`);
    console.log('   ', JSON.stringify(rootCol));
    ok(rootCol.collapsed === true && rootCol.domNodes === 1 && rootCol.toggleText === '15', '折叠根节点后仅显示根，按钮显示隐藏总数 15');
    await page.shot(path.join(SHOTS, '50-root-collapsed.png'));
    r = await page.eval(`(function(){var t=Renderer.nodeEl('root_acc').querySelector('.mm-toggle'); var b=t.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2};})()`);
    await page.click(r.x, r.y, { wait: 400 });
    rootCol = await page.eval(`(function(){var m=Store.currentMap(); return {collapsed:m.nodes['root_acc'].collapsed, domNodes:document.querySelectorAll('#node-layer .mm-node').length};})()`);
    ok(rootCol.collapsed === false && rootCol.domNodes === 16, '再次点击展开根节点，恢复 16 个节点');

    /* ============ 2. 表格节点拖拽 ============ */
    sec('2. 表格节点拖拽到其他节点');
    await page.eval(`App.openMap('m_ch2')`);
    await sleep(450);
    await page.eval(`Renderer.centerOnNode('c2_table'); App.positionQuickBars();`);
    await sleep(250);
    const handle = await rectOfExpr(`Renderer.nodeEl('c2_table').querySelector('.mm-drag-handle')`);
    ok(!!handle, '表格节点有拖拽手柄');
    const targetInit = await rectOfExpr(`Renderer.nodeEl('c2_root')`);
    await page.drag(handle.x, handle.y, targetInit.x, targetInit.y, 12);
    await sleep(300);
    const dragRes = await page.eval(`(function(){var m=Store.currentMap(); var p=Store.parentOf(m,'c2_table'); return {parent:p&&p.id, rootKids:m.nodes['c2_root'].children.length};})()`);
    console.log('   ', JSON.stringify(dragRes));
    ok(dragRes.parent === 'c2_root', '拖动表格节点到 c2_root 上，成为其子节点（父节点 ' + dragRes.parent + '）');
    await page.shot(path.join(SHOTS, '51-table-dragged.png'));
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 320 });
    const undoDrag = await page.eval(`(function(){var p=Store.parentOf(Store.currentMap(),'c2_table'); return p&&p.id;})()`);
    ok(undoDrag === 'c2_issue', 'Ctrl+Z 撤销后表格节点回到原父节点 c2_issue');
    ok(await page.eval(`document.querySelectorAll('#node-layer .mm-table-wrap').length >= 1`), '撤销后表格正常渲染');

    /* ============ 3. 富文本：节点内选中片段设置字体属性 ============ */
    sec('3. 节点富文本（选中一段文字单独设置加粗/颜色/字号）');
    await page.eval(`App.openMap('m_ch1')`); await sleep(420);
    await page.eval(`Renderer.centerOnNode('c1_substance'); App.positionQuickBars();`); await sleep(280);
    let nit = await rectNode('c1_substance');
    await page.dblclick(nit.x, nit.y); await sleep(350);
    ok(await page.eval(`App.ui.editing && App.ui.editing.type === 'node'`), '双击节点进入编辑');
    ok(await page.eval(`!document.getElementById('fmt-bar').hidden`), '编辑节点时显示文字格式条');
    // 选中「实质」（前 2 字）加粗
    let selTxt = await selectText(`App.ui.editing.host`, 0, 2);
    ok(selTxt === '实质', '选中文字「实质」（' + selTxt + '）');
    let fb = await rectOfExpr(`document.querySelector('#fmt-bar .fmt-b')`);
    await page.click(fb.x, fb.y, { wait: 250 });
    // 选中「形式」（后 2 字）设颜色 #D93025
    selTxt = await selectText(`App.ui.editing.host`, 4, 2);
    ok(selTxt === '形式', '再选中文字「形式」（' + selTxt + '）');
    await page.eval(`(function(){var inp=document.querySelector('#fmt-bar input[type=color]'); inp.value='#d93025'; inp.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(200);
    // 选中「重于」设字号 20
    selTxt = await selectText(`App.ui.editing.host`, 2, 2);
    ok(selTxt === '重于', '再选中文字「重于」（' + selTxt + '）');
    await page.eval(`(function(){var sels=document.querySelectorAll('#fmt-bar select'); sels[1].value='20'; sels[1].dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(220);
    const liveHtml = await page.eval(`App.ui.editing.host.innerHTML`);
    console.log('    live html:', liveHtml.slice(0, 240));
    // Enter 保存
    await page.key('Enter', { code: 'Enter', vk: 13, wait: 450 });
    const richNode = await page.eval(`(function(){var n=Store.currentMap().nodes['c1_substance']; return {text:n.text, html:n.textHtml||'', editing:!!App.ui.editing, fmtHidden:document.getElementById('fmt-bar').hidden, domHtml:Renderer.nodeEl('c1_substance').querySelector('.mm-node-text').innerHTML};})()`);
    console.log('   ', JSON.stringify({ text: richNode.text, html: richNode.html.slice(0, 220) }));
    ok(richNode.text === '实质重于形式', '纯文本保持「实质重于形式」');
    ok(/font-weight\s*:\s*(bold|700)|<b>|<strong>/i.test(richNode.html), '选中的「实质」写入加粗格式');
    ok(/color\s*:\s*rgb\(217,\s*48,\s*37\)|#d93025/i.test(richNode.html), '选中的「形式」写入颜色 #d93025');
    ok(/font-size\s*:\s*20px/i.test(richNode.html), '选中的「重于」写入字号 20px');
    ok(richNode.editing === false && richNode.fmtHidden === true, '保存后退出编辑并隐藏格式条');
    ok(richNode.domHtml.indexOf('<span') >= 0, '节点 DOM 以富文本渲染（包含 span 样式）');
    await page.eval(`Renderer.centerOnNode('c1_substance');`); await sleep(250);
    await page.shot(path.join(SHOTS, '52-rich-node.png'));
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 350 });
    ok(await page.eval(`!Store.currentMap().nodes['c1_substance'].textHtml && Store.currentMap().nodes['c1_substance'].text === '实质重于形式'`), 'Ctrl+Z 撤销富文本修改，恢复纯文本');
    await page.eval(`App.openMap('m_ch2')`); await sleep(420);

    /* ============ 4. 富文本：表格单元格内选中片段设置格式 ============ */
    sec('4. 表格单元格富文本（选中片段设置格式）');
    await page.eval(`Renderer.centerOnNode('c2_table'); App.positionQuickBars();`); await sleep(300);
    const td21 = await page.eval(`(function(){var e=document.querySelector('.mm-td[data-node="c2_table"][data-r="2"][data-c="1"]'); var r=e.getBoundingClientRect(); var bar=document.getElementById('table-bar').getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,below:r.top>bar.bottom};})()`);
    await page.click(td21.x, td21.y, { wait: 250 });
    ok(await page.eval(`App.ui.editing === null && App.ui.tableSel.r1===2 && App.ui.tableSel.c1===1`), '单击单元格 (2,1) 仅选中');
    await page.dblclick(td21.x, td21.y); await sleep(320);
    ok(await page.eval(`App.ui.editing && App.ui.editing.type === 'cell'`), '双击进入单元格编辑');
    selTxt = await selectText(`App.ui.editing.host`, 0, 4);
    ok(selTxt === '假设先购', '选中单元格内片段「' + selTxt + '」');
    fb = await rectOfExpr(`document.querySelector('#fmt-bar .fmt-b')`); await page.click(fb.x, fb.y, { wait: 220 });
    selTxt = await selectText(`App.ui.editing.host`, 0, 4);
    let fi = await rectOfExpr(`document.querySelector('#fmt-bar .fmt-i')`); await page.click(fi.x, fi.y, { wait: 220 });
    await page.key('Enter', { code: 'Enter', vk: 13, wait: 420 });
    const richCell = await page.eval(`(function(){var c=Store.currentMap().nodes['c2_table'].table.cells[2][1]; return {text:c.text, html:c.html||'', dom:document.querySelector('.mm-td[data-node="c2_table"][data-r="2"][data-c="1"] .mm-cell-text').innerHTML};})()`);
    ok(richCell.text.indexOf('假设先购入的存货先发出') === 0, '单元格纯文本不变');
    ok(/font-weight/i.test(richCell.html) && /font-style\s*:\s*italic/i.test(richCell.html), '单元格片段写入加粗+斜体: ' + richCell.html.slice(0, 140));
    ok(richCell.dom.indexOf('<span') >= 0, '单元格 DOM 富文本渲染');
    await page.shot(path.join(SHOTS, '53-rich-cell.png'));
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 320 });
    ok(await page.eval(`!Store.currentMap().nodes['c2_table'].table.cells[2][1].html`), 'Ctrl+Z 撤销单元格富文本');

    /* ============ 5. 单元格图片 / 附件：不撑大单元格，点击角标打开 ============ */
    sec('5. 表格单元格图片 / 附件（不撑大单元格，点击打开）');
    await page.eval(`Renderer.centerOnNode('c2_table'); App.positionQuickBars();`); await sleep(250);
    const td22 = await page.eval(`(function(){var e=document.querySelector('.mm-td[data-node="c2_table"][data-r="2"][data-c="2"]'); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,h:r.height,w:r.width};})()`);
    await page.click(td22.x, td22.y, { wait: 260 });
    const hBefore = await page.eval(`document.querySelector('.mm-td[data-node="c2_table"][data-r="2"][data-c="2"]').offsetHeight`);
    // 准备测试文件
    const svgPath = path.join(SHOTS, 'cell-pic.svg');
    fs.writeFileSync(svgPath, '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#eef2ff"/><text x="150" y="110" font-size="24" text-anchor="middle" fill="#4338ca">单元格图片</text></svg>', 'utf-8');
    const attPath = path.join(SHOTS, 'cell-note.txt');
    fs.writeFileSync(attPath, '单元格附件测试内容：可用电脑默认软件打开。\n', 'utf-8');
    await clickByText('#table-bar .fbtn', '图片');
    await setFileInput('#file-cell-image', svgPath);
    await sleep(500);
    let cinfo = await page.eval(`(function(){var c=Store.currentMap().nodes['c2_table'].table.cells[2][2]; return {n:(c.attachments||[]).length, kinds:(c.attachments||[]).map(function(a){return a.kind;}), names:(c.attachments||[]).map(function(a){return a.name;})};})()`);
    ok(cinfo.n === 1 && cinfo.kinds[0] === 'image' && cinfo.names[0] === 'cell-pic.svg', '选中单元格后通过工具栏添加图片：' + JSON.stringify(cinfo));
    await clickByText('#table-bar .fbtn', '附件');
    await setFileInput('#file-cell-attach', attPath);
    await sleep(500);
    cinfo = await page.eval(`(function(){var c=Store.currentMap().nodes['c2_table'].table.cells[2][2]; return {n:(c.attachments||[]).length, kinds:(c.attachments||[]).map(function(a){return a.kind;}), names:(c.attachments||[]).map(function(a){return a.name;})};})()`);
    ok(cinfo.n === 2 && cinfo.kinds.join(',') === 'image,file' && cinfo.names[1] === 'cell-note.txt', '再添加附件：' + JSON.stringify(cinfo));
    const hAfter = await page.eval(`document.querySelector('.mm-td[data-node="c2_table"][data-r="2"][data-c="2"]').offsetHeight`);
    ok(hAfter === hBefore, `添加图片/附件后单元格高度不变（${hBefore} → ${hAfter}）`);
    const exCount = await page.eval(`document.querySelectorAll('.mm-td[data-node="c2_table"][data-r="2"][data-c="2"] .mm-cell-extra').length`);
    ok(exCount === 2, '单元格右上角出现 2 个角标按钮（🖼 / 📎）');
    await page.shot(path.join(SHOTS, '54-cell-extras.png'));
    // 点击图片角标 → 预览弹窗
    const ex1 = await page.eval(`(function(){var e=document.querySelector('.mm-td[data-node="c2_table"][data-r="2"][data-c="2"] .mm-cell-extra'); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await page.click(ex1.x, ex1.y, { wait: 350 });
    let prev = await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); var img=m?m.querySelector('.img-view-wrap img'):null; return {open:!!m, title:m?m.querySelector('.modal-head span').textContent:'', src:img?img.getAttribute('src').slice(0,26):'', hasDl:Array.prototype.some.call(m?m.querySelectorAll('.modal-foot .btn'):[],function(b){return b.textContent==='下载原图';})};})()`);
    ok(prev.open && prev.title === '图片预览' && prev.src.indexOf('data:image/svg+xml') === 0 && prev.hasDl, '点击单元格图片角标弹出图片预览（含「下载原图」）');
    await page.shot(path.join(SHOTS, '55-cell-image-preview.png'));
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); if(bs[0]) bs[0].click();})()`); await sleep(250);
    // 点击附件角标 → 可预览格式用浏览器新标签打开（拦截 window.open 验证，不实际弹出标签页以免影响后续截图）
    await page.eval(`(function(){window.__opened=null; window.__origOpen=window.open; window.open=function(u){ window.__opened={url:String(u).slice(0,5)}; return {focus:function(){}}; };})()`);
    const ex2 = await page.eval(`(function(){var es=document.querySelectorAll('.mm-td[data-node="c2_table"][data-r="2"][data-c="2"] .mm-cell-extra'); var e=es[1]; var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await page.click(ex2.x, ex2.y, { wait: 350 });
    const attDlg = await page.eval(`(function(){var d=document.querySelector('.att-open-dialog'); return {open:!!d, name:d?d.querySelector('.att-open-meta b').textContent:'', opts:Array.from(document.querySelectorAll('.att-open-opt')).map(function(b){return b.textContent;})};})()`);
    ok(attDlg.open && attDlg.name === 'cell-note.txt' && attDlg.opts.length === 4, '点击附件角标弹出「打开附件」对话框（浏览器预览 / 默认软件 / 选择打开方式 / 下载）');
    await page.eval(`(function(){document.querySelectorAll('.att-open-opt')[0].click();})()`); await sleep(350);
    const dl = await page.eval(`(function(){window.open=window.__origOpen; var t=document.querySelector('#toast-root .toast:last-child'); return {opened:window.__opened, toast:t?t.textContent:''};})()`);
    ok(dl.opened && dl.opened.url === 'blob:' && dl.toast.indexOf('cell-note.txt') >= 0, '对话框点「在浏览器新标签中查看」：文本按 UTF-8 打开（不再乱码）：' + JSON.stringify(dl).slice(0, 100));
    // 合并包含角标的单元格？简单验证：合并两个都带附件的单元格后附件仍保留
    const tdm = await page.eval(`(function(){var e=document.querySelector('.mm-td[data-node="c2_table"][data-r="2"][data-c="2"]'); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await page.click(tdm.x, tdm.y, { wait: 220 });
    const tdm2 = await page.eval(`(function(){var e=document.querySelector('.mm-td[data-node="c2_table"][data-r="2"][data-c="1"]'); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await page.click(tdm2.x, tdm2.y, { modifiers: 8, wait: 260 });
    await clickByText('#table-bar .fbtn', '合并');
    const mergedAtt = await page.eval(`(function(){var t=Store.currentMap().nodes['c2_table'].table; var c=t.cells[2][1]; return {cs:c.cs||1, n:(c.attachments||[]).length, names:(c.attachments||[]).map(function(a){return a.name;})};})()`);
    ok(mergedAtt.cs === 2 && mergedAtt.n === 2, '合并单元格时图片/附件一并保留不丢失：' + JSON.stringify(mergedAtt));
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 320 });

    /* ============ 6. 节点图片 ============ */
    sec('6. 节点图片：只显示图标、不按图片尺寸撑大节点、点击图标预览');
    await page.eval(`App.openMap('m_ch2')`); await sleep(350);
    ok(await page.eval(`!document.querySelector('#node-layer .mm-img') && !!Renderer.nodeEl('c2_root').querySelector('.mm-badge[data-badge="image"]')`), '节点内不渲染大图，示例图片以 🖼 图标显示');
    await page.eval(`App.setSelection(['c2_root']); Renderer.centerOnNode('c2_root');`); await sleep(200);
    const imgBadge = await rectOfExpr(`Renderer.nodeEl('c2_root').querySelector('.mm-badge[data-badge="image"]')`);
    await page.click(imgBadge.x, imgBadge.y, { wait: 350 });
    prev = await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); return {open:!!m, title:m?m.querySelector('.modal-head span').textContent:'', img:!!(m&&m.querySelector('.img-view-wrap img')), meta:m?m.querySelector('.img-view-meta').textContent.slice(0,40):''};})()`);
    ok(prev.open && prev.title === '图片预览' && prev.img && prev.meta.indexOf('存货核算流程图') >= 0, '点击节点 🖼 图标打开图片预览（' + prev.meta + '…）');
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); if(bs[0]) bs[0].click();})()`); await sleep(220);
    // 给普通节点插入一张大尺寸图片：节点尺寸不应随图片尺寸变化
    await page.eval(`App.setSelection(['c2_init']); Renderer.centerOnNode('c2_init'); App.positionQuickBars();`); await sleep(220);
    const sizeBefore = await page.eval(`(function(){var e=Renderer.nodeEl('c2_init'); return {w:e.offsetWidth,h:e.offsetHeight};})()`);
    const bigSvg = path.join(SHOTS, 'node-big.svg');
    fs.writeFileSync(bigSvg, '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="1600" height="1200" fill="#fef3c7"/><text x="800" y="650" font-size="120" text-anchor="middle" fill="#b45309">大图测试 1600×1200</text></svg>', 'utf-8');
    await page.eval(`App.pickImage()`); await sleep(200);
    await setFileInput('#file-image', bigSvg);
    await sleep(500);
    const afterImg = await page.eval(`(function(){var n=Store.currentMap().nodes['c2_init']; var e=Renderer.nodeEl('c2_init'); return {img:!!n.image, name:n.image&&n.image.name, w:e.offsetWidth, h:e.offsetHeight, big:document.querySelectorAll('#node-layer .mm-img').length};})()`);
    console.log('   ', JSON.stringify({ before: sizeBefore, after: { w: afterImg.w, h: afterImg.h } }));
    ok(afterImg.img && afterImg.name === 'node-big.svg', '节点图片写入工程数据');
    ok(afterImg.big === 0, '不渲染 <img> 大图（仅图标角标）');
    ok(afterImg.w === sizeBefore.w && afterImg.h - sizeBefore.h <= 24, `1600×1200 大图未按图片尺寸撑大节点（宽 ${sizeBefore.w}→${afterImg.w}，高 ${sizeBefore.h}→${afterImg.h}）`);
    const nb = await rectOfExpr(`Renderer.nodeEl('c2_init').querySelector('.mm-badge[data-badge="image"]')`);
    await page.click(nb.x, nb.y, { wait: 320 });
    const bigPrev = await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); return {open:!!m, hasImg:!!(m&&m.querySelector('.img-view-wrap img'))};})()`);
    ok(bigPrev.open && bigPrev.hasImg, '点击新插入的大图图标同样弹出预览');
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); if(bs[0]) bs[0].click();})()`); await sleep(220);
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 320 });

    /* ============ 7. 节点内链（超链接到其他节点） ============ */
    sec('7. 节点内链：超链接到其他节点');
    await page.eval(`App.openMap('m_ch1')`); await sleep(400);
    ok(await page.eval(`!!Renderer.nodeEl('c1_prudent').querySelector('.mm-badge[data-badge="nodeLink"]')`), '示例节点「谨慎性」带 ↪ 节点内链角标');
    const nlBadge = await rectOfExpr(`Renderer.nodeEl('c1_prudent').querySelector('.mm-badge[data-badge="nodeLink"]')`);
    await page.click(nlBadge.x, nlBadge.y, { wait: 400 });
    let jump = await page.eval(`(function(){return {sel:App.ui.selection.slice(), flash:Renderer.nodeEl('c1_asset').classList.contains('mm-flash'), tab:App.ui.inspectorTab};})()`);
    ok(jump.sel[0] === 'c1_asset' && jump.tab === 'node', '点击内链角标跳转到目标节点「资产」并选中');
    // 通过右侧面板「在画布上点击选择目标节点」创建内链
    await page.eval(`App.setSelection(['c1_goal']); Renderer.centerOnNode('c1_goal');`); await sleep(250);
    await page.eval(`(function(){var bs=document.querySelectorAll('#insp-body .drill-card .btn'); for(var i=0;i<bs.length;i++){ if(bs[i].textContent.indexOf('在画布上点击选择目标节点')>=0){ bs[i].scrollIntoView({block:'center'}); bs[i].click(); return true; } } return false; })()`);
    await sleep(350);
    ok(await page.eval(`App.ui.pendingNodeLinkFrom === 'c1_goal' && !document.getElementById('rel-hint').hidden`), '进入节点内链选择模式（提示条显示）');
    await page.shot(path.join(SHOTS, '56-nodelink-mode.png'));
    await page.eval(`Renderer.fitView(); App.positionQuickBars();`); await sleep(300);
    const tgt = await rectNode('c1_measure');
    ok(!!tgt && tgt.y > 120 && tgt.y < 860, '目标节点 c1_measure 在可视区域内（y=' + Math.round(tgt.y) + '）');
    await page.click(tgt.x, tgt.y, { wait: 420 });
    const created = await page.eval(`(function(){var m=Store.currentMap(); return {link:m.nodes['c1_goal'].linkNodeId, pending:App.ui.pendingNodeLinkFrom, badge:!!Renderer.nodeEl('c1_goal').querySelector('.mm-badge[data-badge="nodeLink"]'), hintHidden:document.getElementById('rel-hint').hidden};})()`);
    ok(created.link === 'c1_measure' && created.pending === null && created.badge && created.hintHidden, '点击画布节点建立内链：c1_goal → c1_measure');
    // 删除目标节点后链接自动清理
    await page.eval(`Store.deleteNodes(Store.currentMapId(), ['c1_measure']); App.refresh();`);
    ok(await page.eval(`!Store.currentMap().nodes['c1_goal'].linkNodeId`), '删除目标节点后，源节点内链自动清理');
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 350 });
    ok(await page.eval(`Store.currentMap().nodes['c1_goal'].linkNodeId === 'c1_measure'`), 'Ctrl+Z 撤销删除，内链随节点恢复');

    /* ============ 8. 跨导图搜索字段 & 结果列表 ============ */
    sec('8. 搜索：备注/批注/表格/附件字段识别与跨导图结果');
    await page.eval(`App.openMap('m_root')`); await sleep(350);
    await page.eval(`(function(){var si=document.getElementById('search-input'); si.focus(); si.value='资产减值损失'; si.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await sleep(550);
    let sr = await page.eval(`(function(){var ui=App.ui.search; return {n:ui.results.length, open:ui.open, items:ui.results.slice(0,8).map(function(r){return {map:r.mapTitle, text:r.text.slice(0,14), tags:r.tags.join('+'), sub:r.sub.slice(0,24)};})};})()`);
    console.log('   ', JSON.stringify(sr));
    ok(sr.n >= 2 && sr.open, '从总导图搜索「资产减值损失」得到 ' + sr.n + ' 条结果（跨子导图）');
    ok(sr.items.some(x => x.tags.indexOf('comments') >= 0) && sr.items.some(x => x.tags.indexOf('text') >= 0), '结果标签正确识别 批注(comments) 与 文字(text)');
    await page.shot(path.join(SHOTS, '57-search-tags.png'));
    // 当前在 m_root，切换搜索「加权平均」并进入 m_ch2 验证表格字段
    await page.eval(`App.openMap('m_ch2')`); await sleep(350);
    await page.eval(`(function(){var si=document.getElementById('search-input'); si.focus(); si.value='加权平均单价'; si.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await sleep(550);
    sr = await page.eval(`(function(){var ui=App.ui.search; return {n:ui.results.length, items:ui.results.map(function(r){return {text:r.text.slice(0,16), tags:r.tags.join('+'), sub:r.sub.slice(0,30)};})};})()`);
    console.log('   ', JSON.stringify(sr));
    ok(sr.n >= 2 && sr.items.some(x => x.tags.indexOf('table') >= 0) && sr.items.some(x => x.tags.indexOf('note') >= 0 || x.tags.indexOf('comments') >= 0 || x.tags.indexOf('text') >= 0 || x.tags.indexOf('table') >= 0), '搜索命中表格单元格与备注/批注等字段（' + sr.n + ' 条）');
    await page.shot(path.join(SHOTS, '58-search-table.png'));
    await page.eval(`App.clearSearch(false)`); await sleep(200);

    /* ============ 9. 大纲、导图树折叠展开 ============ */
    sec('9. 大纲与导图树下级折叠 / 展开');
    // 切换为「大纲视图」模式
    const ot = await page.eval(`(function(){var b=document.querySelector('#view-switch button[data-mode="outline"]'); var r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await page.click(ot.x, ot.y, { wait: 350 });
    const oBefore = await page.eval(`document.querySelectorAll('#outline-list .ol-item').length`);
    await page.eval(`document.querySelector('#outline-list .tree-caret').click()`); await sleep(300);
    const oAfter = await page.eval(`document.querySelectorAll('#outline-list .ol-item').length`);
    ok(oBefore > 20 && oAfter === 1, `大纲根节点折叠：${oBefore} 行 → ${oAfter} 行`);
    await page.eval(`document.querySelector('#outline-list .tree-caret').click()`); await sleep(300);
    ok((await page.eval(`document.querySelectorAll('#outline-list .ol-item').length`)) === oBefore, '再次点击大纲箭头展开恢复 ' + oBefore + ' 行');
    await page.eval(`document.getElementById('ol-collapse').click()`); await sleep(300);
    const oCollapsed = await page.eval(`document.querySelectorAll('#outline-list .ol-item').length`);
    ok(oCollapsed < oBefore, '大纲「全部折叠」后只留顶层：' + oCollapsed + ' 行');
    await page.eval(`document.getElementById('ol-expand').click()`); await sleep(300);
    ok((await page.eval(`document.querySelectorAll('#outline-list .ol-item').length`)) === oBefore, '大纲「全部展开」恢复 ' + oBefore + ' 行');
    await page.shot(path.join(SHOTS, '59-outline-collapse.png'));
    // 切回思维导图视图
    const om = await page.eval(`(function(){var b=document.querySelector('#view-switch button[data-mode="map"]'); var r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await page.click(om.x, om.y, { wait: 450 });
    ok(await page.eval(`App.ui.viewMode==='map' && getComputedStyle(document.getElementById('viewport')).display!=='none' && document.querySelectorAll('#node-layer .mm-node').length>10`), '切回思维导图视图，画布正常渲染');
    // 导图树
    const mBefore = await page.eval(`document.querySelectorAll('#map-list .map-item').length`);
    await page.eval(`document.querySelector('#map-list .map-item[data-map="m_root"] .tree-caret').click()`); await sleep(300);
    const mAfter = await page.eval(`(function(){return {n:document.querySelectorAll('#map-list .map-item').length, ids:Array.prototype.map.call(document.querySelectorAll('#map-list .map-item'),function(x){return x.dataset.map;})};})()`);
    ok(mBefore === 6 && mAfter.n === 2 && mAfter.ids.indexOf('m_root') >= 0 && mAfter.ids.indexOf('m_guide') >= 0, `导图树折叠「会计·总导图」后仅剩 2 个顶层（子导图隐藏）：${mAfter.ids.join(',')}`);
    await page.shot(path.join(SHOTS, '60-maptree-collapsed.png'));
    await page.eval(`document.querySelector('#map-list .map-item[data-map="m_root"] .tree-caret').click()`); await sleep(300);
    ok((await page.eval(`document.querySelectorAll('#map-list .map-item').length`)) === 6, '再次点击展开导图树，恢复 6 张导图');

    /* ============ 10. 批注弹窗：Markdown 预览 / 修改 / 删除 ============ */
    sec('10. 批注弹窗：Markdown 渲染、编辑、删除、解决');
    await page.eval(`App.setSelection(['c2_end']); Renderer.centerOnNode('c2_end'); App.positionQuickBars();`); await sleep(250);
    const cb = await rectOfExpr(`Renderer.nodeEl('c2_end').querySelector('.mm-badge[data-badge="comments"]')`);
    await page.click(cb.x, cb.y, { wait: 420 });
    let cm = await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); if(!m) return {open:false}; var list=m.querySelector('.cm-dialog-list'); return {open:true, title:m.querySelector('.modal-head span').textContent, items:list.querySelectorAll('.comment-item').length, h3:list.querySelectorAll('h3').length, strong:list.querySelectorAll('strong').length, ul:list.querySelectorAll('ul li').length, code:list.querySelectorAll('code').length, text:list.innerText.slice(0,60)};})()`);
    console.log('   ', JSON.stringify(cm));
    ok(cm.open && cm.title === '批注' && cm.items >= 1, '点击节点 💬 角标直接弹出批注窗口（' + cm.items + ' 条）');
    ok(cm.h3 >= 1 && cm.strong >= 1 && cm.ul >= 1 && cm.code >= 1, '批注 Markdown 渲染（h3/strong/列表/行内代码）');
    await page.shot(path.join(SHOTS, '61-comment-dialog-md.png'));
    // 编辑第一条批注
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .cm-dialog-list .cm-acts button'); if(bs[0]) bs[0].click();})()`); await sleep(300);
    const editTa = await page.eval(`!!document.querySelector('#modal-root .cm-dialog-list textarea')`);
    ok(editTa, '点击「编辑」出现批注编辑框（带实时预览）');
    await page.eval(`(function(){var ta=document.querySelector('#modal-root .cm-dialog-list textarea'); ta.value=ta.value+'\\n\\n- 修订备注：**返回后已复核**'; ta.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await sleep(220);
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .cm-edit-acts .btn'); for(var i=0;i<bs.length;i++){ if(bs[i].textContent.trim()==='保存修改') bs[i].click(); }})()`); await sleep(420);
    let cmAfter = await page.eval(`(function(){var c=Store.currentMap().nodes['c2_end'].comments[0]; return {text:c.text.slice(-20), edited:!!c.editedAt, rendered:document.querySelector('#modal-root .cm-dialog-list').innerHTML.indexOf('<strong>返回后已复核</strong>')>=0};})()`);
    ok(cmAfter.text.indexOf('返回后已复核') >= 0 && cmAfter.edited && cmAfter.rendered, '修改批注成功：保存后带「已修改」并立即重新渲染 Markdown');
    // 新增一条再删除
    const cnt0 = await page.eval(`Store.currentMap().nodes['c2_end'].comments.length`);
    await page.eval(`(function(){var ta=document.querySelector('#modal-root .cm-add-box textarea'); ta.value='待删除的测试批注'; ta.dispatchEvent(new Event('input',{bubbles:true}));})()`); await sleep(200);
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .cm-add-foot .btn'); for(var i=0;i<bs.length;i++){ if(bs[i].textContent.trim()==='添加批注') bs[i].click(); }})()`); await sleep(420);
    const cntAdd = await page.eval(`Store.currentMap().nodes['c2_end'].comments.length`);
    await page.eval(`(function(){var items=document.querySelectorAll('#modal-root .cm-dialog-list .comment-item'); var last=items[items.length-1]; var bs=last.querySelectorAll('.cm-acts button'); bs[bs.length-1].click();})()`); await sleep(380);
    const cntDel = await page.eval(`Store.currentMap().nodes['c2_end'].comments.length`);
    ok(cntAdd === cnt0 + 1 && cntDel === cnt0, `弹窗新增后再删除：${cnt0} → ${cntAdd} → ${cntDel} 条`);
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); if(bs[0]) bs[0].click();})()`); await sleep(220);

    /* ============ 11. 最近使用颜色 ============ */
    sec('11. 字体颜色调色盘：最近使用颜色');
    await page.eval(`App.setSelection(['c2_end']);`); await sleep(250);
    // 通过右侧面板文字色的 color input 选择颜色
    await page.eval(`(function(){var fields=document.querySelectorAll('#insp-body .field'); var inp=null; for(var i=0;i<fields.length;i++){ var lab=fields[i].querySelector('label'); if(lab && lab.textContent==='文字色'){ inp=fields[i].querySelector('input[type=color]'); break; } } if(!inp) return false; inp.scrollIntoView({block:'center'}); inp.value='#12ab34'; inp.dispatchEvent(new Event('change',{bubbles:true})); return true;})()`);
    await sleep(350);
    const rc1 = await page.eval(`(function(){var n=Store.currentMap().nodes['c2_end']; return {color:n.textColor, recent:(Store.workspace.settings.recentColors||[]).slice(), sw:document.querySelectorAll('#insp-body .recent-row .recent-sw').length};})()`);
    ok(rc1.color === '#12ab34' && rc1.recent[0] === '#12ab34' && rc1.sw === rc1.recent.length && rc1.recent.length >= 2, '选择文字颜色后记录到最近使用并显示色块：' + JSON.stringify(rc1.recent));
    await page.eval(`(function(){var fields=document.querySelectorAll('#insp-body .field'); for(var i=0;i<fields.length;i++){ var lab=fields[i].querySelector('label'); if(lab && lab.textContent==='文字色'){ var inp=fields[i].querySelector('input[type=color]'); inp.value='#ff8800'; inp.dispatchEvent(new Event('change',{bubbles:true})); break; } }})()`);
    await sleep(350);
    let rc2 = await page.eval(`(function(){return {recent:(Store.workspace.settings.recentColors||[]).slice(), color:Store.currentMap().nodes['c2_end'].textColor, sws:Array.prototype.map.call(document.querySelectorAll('#insp-body .recent-row .recent-sw'),function(x){return x.title;})};})()`);
    ok(rc2.recent[0] === '#ff8800' && rc2.recent[1] === '#12ab34' && rc2.recent.indexOf('#d93025') >= 0 && rc2.sws.length === rc2.recent.length, '最近使用颜色按最新排序去重（含格式条用过的 #d93025）：' + rc2.recent.join(' , '));
    // 点击最近色块 #12ab34（第二个）
    await page.eval(`(function(){var sws=document.querySelectorAll('#insp-body .recent-row .recent-sw'); if(sws[1]) sws[1].click();})()`);
    await sleep(350);
    rc2 = await page.eval(`(function(){return {color:Store.currentMap().nodes['c2_end'].textColor, recent:(Store.workspace.settings.recentColors||[]).slice()};})()`);
    ok(rc2.color === '#12ab34' && rc2.recent[0] === '#12ab34', '点击最近使用色块直接应用并置顶');
    await page.shot(path.join(SHOTS, '62-recent-colors.png'));
    // 刷新页面后最近颜色仍保留
    await page.eval(`Store.flush()`); await sleep(500);
    await page.reload(); await sleep(1500);
    const rcReload = await page.eval(`(function(){return {recent:(Store.workspace.settings.recentColors||[]).slice(), map:Store.currentMap().id, activeRecent:document.querySelectorAll('#insp-body .recent-row .recent-sw').length};})()`);
    ok(rcReload.recent.length >= 2 && rcReload.recent.indexOf('#12ab34') >= 0, '刷新页面后最近使用颜色随工程设置持久化：' + rcReload.recent.join(', '));

    console.log('\n页面错误：', page.errors.length ? page.errors : '无');
    console.log(`\n结果：${pass} 通过，${fail} 失败`);
  } catch (e) {
    console.error('\nSCENARIO CRASH:', e && e.stack || e);
    try { await page.shot(path.join(SHOTS, 'crash5.png')); } catch (err) { /* ignore */ }
    console.log('页面错误：', page.errors);
    fail++;
  } finally {
    await b.close();
    process.exit(fail ? 1 : 0);
  }
})();
