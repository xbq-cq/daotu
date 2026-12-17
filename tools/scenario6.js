/* 交互场景测试 6：导出网页查看器的新功能（根折叠、富文本、节点图片灯箱、节点内链跳转、单元格附件、Markdown 批注） */
const path = require('path');
const { launch, sleep } = require('./cdp');
const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(ROOT, 'tools/shots');
const FILE = 'file:///' + path.join(SHOTS, 'export-test.html').replace(/\\/g, '/');

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } }
function sec(t) { console.log('\n== ' + t + ' =='); }

(async () => {
  const b = await launch({ width: 1440, height: 900 });
  const page = await b.newPage();
  try {
    await page.goto(FILE, false);
    await sleep(700);
    const rectOf = (expr) => page.eval(`(function(){var e=${expr}; if(!e) return null; var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,left:r.left,top:r.top,w:r.width,h:r.height};})()`);
    const switchMap = async (id) => {
      await page.eval(`(function(){var s=document.getElementById('mmv-map-select'); s.value=${JSON.stringify(id)}; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await sleep(520);
    };
    const vinfo = () => page.eval(`(function(){return {map:document.getElementById('mmv-map-select').value, nodes:document.querySelectorAll('#mmv-nodes .mm-node').length, sel:Array.prototype.map.call(document.querySelectorAll('#mmv-nodes .mmv-selected'),function(x){return x.dataset.id;}), infoHidden:document.getElementById('mmv-info').hidden, toggles:document.querySelectorAll('#mmv-nodes .mm-toggle').length};})()`);

    sec('查看器：根节点折叠 / 展开');
    await switchMap('m_root');
    let v = await vinfo();
    const v0 = v.nodes;
    ok(v0 >= 16, '总导图加载：' + v0 + ' 个节点');
    const rt = await rectOf(`document.querySelector('#mmv-nodes .mm-node[data-id="root_acc"] .mm-toggle')`);
    ok(!!rt, '查看器根节点有折叠按钮');
    await page.click(rt.x, rt.y, { wait: 420 });
    v = await vinfo();
    const rtxt = await page.eval(`document.querySelector('#mmv-nodes .mm-node[data-id="root_acc"] .mm-toggle').textContent`);
    ok(v.nodes === 1 && rtxt === String(v0 - 1), '折叠根节点后仅剩根，按钮显示隐藏总数 ' + (v0 - 1) + '（' + v.nodes + ' / ' + rtxt + '）');
    await page.shot(path.join(SHOTS, '70-viewer-root-collapsed.png'));
    const rt2 = await rectOf(`document.querySelector('#mmv-nodes .mm-node[data-id="root_acc"] .mm-toggle')`);
    await page.click(rt2.x, rt2.y, { wait: 420 });
    v = await vinfo();
    ok(v.nodes > 10, '再次点击展开恢复分支（' + v.nodes + ' 个节点）');

    sec('查看器：节点内链跳转 + 富文本节点');
    await switchMap('m_ch1');
    await sleep(300);
    const nl = await rectOf(`document.querySelector('#mmv-nodes .mm-node[data-id="c1_prudent"] .mm-badge[data-mmv-link-node]')`);
    ok(!!nl, '示例节点「谨慎性」带节点内链角标');
    await page.click(nl.x, nl.y, { wait: 450 });
    v = await vinfo();
    ok(v.sel[0] === 'c1_asset', '点击内链角标跳转到「资产」并高亮：' + JSON.stringify(v.sel));
    // 直接跳转目标节点可能没有附加信息；此处检查选中状态即可
    const richInViewer = await page.eval(`document.querySelectorAll('#mmv-nodes .mm-node-text span[style]').length`);
    console.log('   查看器 m_ch1 富文本 span 数:', richInViewer);

    sec('查看器：节点图片（图标 → 灯箱预览）');
    await switchMap('m_ch2');
    await sleep(300);
    const hasInlineImg = await page.eval(`document.querySelectorAll('#mmv-nodes .mm-img').length`);
    ok(hasInlineImg === 0, '查看器不内联渲染节点大图（避免撑大节点）');
    const ib = await rectOf(`document.querySelector('#mmv-nodes .mm-node[data-id="c2_root"] .mm-badge[data-mmv-badge="image"]')`);
    ok(!!ib, '节点 c2_root 带 🖼 图片角标');
    await page.click(ib.x, ib.y, { wait: 380 });
    let lb = await page.eval(`(function(){var lb=document.querySelector('.mmv-lightbox'); var img=lb?lb.querySelector('.mmv-lightbox-body img'):null; var dl=lb?lb.querySelector('a[download]'):null; return {open:!!lb, img:img?img.getAttribute('src').slice(0,26):'', dl:dl?dl.getAttribute('download'):''};})()`);
    console.log('   ', JSON.stringify(lb));
    ok(lb.open && lb.img.indexOf('data:image/svg+xml') === 0 && lb.dl === '存货核算流程图.svg', '点击 🖼 图标打开灯箱预览，含下载原图链接');
    await page.shot(path.join(SHOTS, '71-viewer-lightbox.png'));
    await page.key('Escape', { code: 'Escape', vk: 27, wait: 250 });
    ok(await page.eval(`!document.querySelector('.mmv-lightbox')`), 'Esc 关闭灯箱');

    sec('查看器：富文本表格与 Markdown 批注');
    const richTable = await page.eval(`(function(){var td=document.querySelector('.mm-td[data-r="3"][data-c="1"]'); var spans=td?td.querySelectorAll('.mm-cell-text span').length:0; var nodeRich=document.querySelectorAll('#mmv-nodes .mm-node-text span[style]').length; return {cellSpans:spans, nodeRich:nodeRich};})()`);
    console.log('   ', JSON.stringify(richTable));
    ok(richTable.cellSpans >= 1, '表格单元格富文本片段样式在查看器中保留（span 数 ' + richTable.cellSpans + '）');
    ok(richTable.nodeRich >= 1, '节点富文本片段样式在查看器中保留（span 数 ' + richTable.nodeRich + '）');
    const rEnd = await rectOf(`document.querySelector('#mmv-nodes .mm-node[data-id="c2_end"]')`);
    await page.click(rEnd.x, rEnd.y, { wait: 380 });
    const info = await page.eval(`(function(){var p=document.getElementById('mmv-info'); return {hidden:p.hidden, md:p.querySelectorAll('.mmv-md').length, h3:p.querySelectorAll('.mmv-md h3').length, strong:p.querySelectorAll('.mmv-md strong').length, li:p.querySelectorAll('.mmv-md li').length, badges:p.querySelectorAll('.mmv-sec').length};})()`);
    console.log('   ', JSON.stringify(info));
    ok(info.hidden === false && info.md >= 1 && info.h3 >= 1 && info.strong >= 1 && info.li >= 1, '查看器信息面板按 Markdown 渲染批注（h3/strong/列表）');
    await page.shot(path.join(SHOTS, '72-viewer-md-comments.png'));
    await page.key('Escape', { code: 'Escape', vk: 27, wait: 250 });

    sec('查看器：表格单元格附件角标（点击下载 → 用本机默认软件打开）');
    await switchMap('m_ch3');
    await sleep(350);
    const ex = await rectOf(`document.querySelector('#mmv-nodes .mm-cell-extra')`);
    ok(!!ex, '第三章折旧表存在单元格附件角标 📎');
    await page.click(ex.x, ex.y, { wait: 450 });
    const toastTxt = await page.eval(`(function(){var t=document.querySelector('.mmv-toast'); return t?t.textContent:'';})()`);
    console.log('    toast:', toastTxt);
    ok(toastTxt.indexOf('年限平均法说明.txt') >= 0 && (toastTxt.indexOf('新标签页') >= 0 || toastTxt.indexOf('默认软件') >= 0), '点击附件角标：可预览的文本/PDF 在新标签页打开，其它格式下载后提示用默认软件打开');
    await page.shot(path.join(SHOTS, '73-viewer-cell-attach.png'));

    sec('查看器：富文本 + 表格 HTML 完整渲染');
    const tableCells = await page.eval(`document.querySelectorAll('#mmv-nodes .mm-td').length`);
    ok(tableCells === 13, '第三章表格渲染单元格 ' + tableCells + ' 个（15 格含 2 个纵向合并覆盖）');

    console.log('\n页面错误：', page.errors.length ? page.errors : '无');
    console.log(`\n结果：${pass} 通过，${fail} 失败`);
  } catch (e) {
    console.error('\nSCENARIO CRASH:', e && e.stack || e);
    try { await page.shot(path.join(SHOTS, 'crash6.png')); } catch (err) { /* ignore */ }
    console.log('页面错误：', page.errors);
    fail++;
  } finally {
    await b.close();
    process.exit(fail ? 1 : 0);
  }
})();
