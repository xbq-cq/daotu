/* 交互场景测试 2：导出的单文件 HTML 查看器（折叠/展开、下钻/上钻、批注/附件查看、导图切换） */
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
    await sleep(600);
    const rectOf = (expr) => page.eval(`(function(){var e=${expr}; if(!e) return null; var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,left:r.left,top:r.top,w:r.width,h:r.height};})()`);
    const vinfo = () => page.eval(`(function(){ if(typeof APP_STATE==='object'){} var stage=document.getElementById('mmv-stage'); return {map:document.getElementById('mmv-map-select').value, title:document.getElementById('mmv-title').textContent, nodes:document.querySelectorAll('#mmv-nodes .mm-node').length, opts:document.getElementById('mmv-map-select').options.length, sel:document.querySelectorAll('#mmv-nodes .mm-node.mmv-selected').length, infoHidden:document.getElementById('mmv-info').hidden, crumb:document.getElementById('mmv-crumb').textContent, zoom:document.getElementById('mmv-zoom-label').textContent, toggles:document.querySelectorAll('#mmv-nodes .mm-toggle').length}; })()`);

    sec('查看器加载');
    let v = await vinfo();
    console.log('   ', JSON.stringify(v));
    ok(v.nodes > 0 && v.toggles > 0, '查看器渲染出节点与折叠按钮');
    ok(v.opts === 6, '导图切换下拉包含 6 张导图，实际 ' + v.opts);
    ok(v.map === 'm_root', '默认打开导出时的当前导图 m_root，实际 ' + v.map);
    await page.shot(path.join(SHOTS, '20-viewer-root.png'));

    sec('切换导图 → 第二章 存货（表格）');
    await page.eval(`(function(){var s=document.getElementById('mmv-map-select'); s.value='m_ch2'; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(500);
    v = await vinfo();
    ok(v.map === 'm_ch2' && v.nodes >= 15, '切换到 m_ch2 并渲染节点 ' + v.nodes);
    const tinfo = await page.eval(`(function(){var tds=document.querySelectorAll('#mmv-nodes .mm-td'); var spans=0,aligned=0,merged=0; for(var i=0;i<tds.length;i++){ if(tds[i].rowSpan>1||tds[i].colSpan>1) merged++; var cs=getComputedStyle(tds[i]); if(cs.textAlign==='center') aligned++; } return {tds:tds.length, merged:merged, aligned:aligned, tableWrap:document.querySelectorAll('#mmv-nodes .mm-table-wrap').length};})()`);
    console.log('    table:', JSON.stringify(tinfo));
    ok(tinfo.tableWrap >= 1 && tinfo.tds > 15, '表格节点渲染为 table 单元格 ' + tinfo.tds);
    ok(tinfo.merged >= 1, '合并单元格（colspan/rowspan）保留，数量 ' + tinfo.merged);
    await page.shot(path.join(SHOTS, '21-viewer-ch2.png'));

    sec('点击节点查看备注 / 批注 / 附件');
    const rEnd = await rectOf(`document.querySelector('#mmv-nodes .mm-node[data-id="c2_end"]')`);
    ok(!!rEnd, '节点 c2_end 存在');
    await page.click(rEnd.x, rEnd.y, { wait: 350 });
    v = await vinfo();
    ok(v.infoHidden === false, '点击带批注/备注的节点后信息面板打开');
    const info1 = await page.eval(`(function(){var p=document.getElementById('mmv-info'); return {html:p.innerText.slice(0,300), hasComment:p.innerText.indexOf('界面测试批注')>=0 || p.innerText.indexOf('批注')>=0, secs:p.querySelectorAll('.mmv-sec').length};})()`);
    ok(info1.secs >= 1 && info1.html.indexOf('批注') >= 0, '信息面板显示批注区块（sections=' + info1.secs + '）');
    console.log('    面板内容:', JSON.stringify(info1.html.slice(0, 90)));
    await page.shot(path.join(SHOTS, '22-viewer-info.png'));

    const rRootCh2 = await rectOf(`document.querySelector('#mmv-nodes .mm-node[data-id="c2_root"]')`);
    await page.click(rRootCh2.x, rRootCh2.y, { wait: 350 });
    const attInfo = await page.eval(`(function(){var p=document.getElementById('mmv-info'); var a=p.querySelector('a.mmv-att'); return {hidden:p.hidden, atts:p.querySelectorAll('a.mmv-att').length, href:a? a.getAttribute('href').slice(0,30):'', dl:a? a.getAttribute('download'):''};})()`);
    ok(attInfo.hidden === false && attInfo.atts === 1, '根节点附件显示为可下载链接（' + attInfo.dl + '，href ' + attInfo.href + '…）');
    await page.shot(path.join(SHOTS, '23-viewer-attachment.png'));
    await page.key('Escape', { code: 'Escape', vk: 27, wait: 250 });
    v = await vinfo();
    ok(v.infoHidden === true, 'Esc 关闭信息面板');

    sec('折叠 / 展开');
    const beforeNodes = (await vinfo()).nodes;
    const totalCh2 = await page.eval(`(function(){var ws=window.__MM_DATA__.workspace; var m=ws.maps.filter(function(x){return x.id==='m_ch2';})[0]; return Object.keys(m.nodes).length;})()`);
    const tog = await rectOf(`document.querySelector('#mmv-nodes .mm-node[data-id="c2_end"] .mm-toggle')`);
    ok(!!tog, 'c2_end 有折叠按钮');
    await page.click(tog.x, tog.y, { wait: 400 });
    v = await vinfo();
    ok(v.nodes === beforeNodes - 8, `折叠 c2_end 后节点 ${beforeNodes} → ${v.nodes}（隐藏 8 个下级）`);
    const toggleTxt = await page.eval(`document.querySelector('#mmv-nodes .mm-node[data-id="c2_end"] .mm-toggle').textContent`);
    ok(toggleTxt === '10', '折叠按钮显示隐藏的下级总数 10（含内部已折叠的 2 个），实际 ' + toggleTxt);
    await page.shot(path.join(SHOTS, '24-viewer-collapsed.png'));
    const tog2 = await rectOf(`document.querySelector('#mmv-nodes .mm-node[data-id="c2_end"] .mm-toggle')`);
    await page.click(tog2.x, tog2.y, { wait: 400 });
    v = await vinfo();
    ok(v.nodes === beforeNodes, '再次点击展开，节点数恢复 ' + v.nodes);

    sec('全部折叠 / 全部展开 / 缩放');
    const rCol = await rectOf(`document.getElementById('mmv-collapse')`);
    await page.click(rCol.x, rCol.y, { wait: 400 });
    const collapsedCnt = await page.eval(`document.querySelectorAll('#mmv-nodes .mm-node').length`);
    ok(collapsedCnt < beforeNodes, '「折叠全部」后仅剩一级分支：' + collapsedCnt + ' 个节点');
    await page.shot(path.join(SHOTS, '25-viewer-collapse-all.png'));
    const rExp = await rectOf(`document.getElementById('mmv-expand')`);
    await page.click(rExp.x, rExp.y, { wait: 400 });
    v = await vinfo();
    ok(v.nodes === totalCh2, '「展开全部」恢复全部节点，实际 ' + v.nodes + ' / ' + totalCh2);
    const zoomBefore = parseInt((await vinfo()).zoom, 10);
    const rZi = await rectOf(`document.getElementById('mmv-zi')`);
    await page.click(rZi.x, rZi.y, { wait: 250 });
    await page.click(rZi.x, rZi.y, { wait: 250 });
    const zoomTxt = (await vinfo()).zoom;
    ok(parseInt(zoomTxt, 10) > zoomBefore, '放大两次后缩放比例 ' + zoomBefore + '% → ' + zoomTxt);
    const rFit = await rectOf(`document.getElementById('mmv-fit')`);
    await page.click(rFit.x, rFit.y, { wait: 300 });

    sec('下钻 / 上钻（导出的网页内）');
    await page.eval(`(function(){var s=document.getElementById('mmv-map-select'); s.value='m_root'; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(450);
    const chip = await rectOf(`document.querySelector('#mmv-nodes .mm-node[data-id="ch1"] .mm-drill-chip')`);
    ok(!!chip, '总导图上 ch1 带「下钻」标签');
    await page.click(chip.x, chip.y, { wait: 500 });
    v = await vinfo();
    ok(v.map === 'm_ch1', '点击下钻进入 m_ch1，实际 ' + v.map);
    ok(v.crumb.indexOf('上钻') >= 0 && v.crumb.indexOf('第一章 总论') >= 0, '面包屑出现「上钻」与「第一章 总论」：' + v.crumb);
    await page.shot(path.join(SHOTS, '26-viewer-drilled.png'));
    const up = await rectOf(`document.querySelector('#mmv-crumb .mmv-up')`);
    ok(!!up, '存在上钻按钮');
    await page.click(up.x, up.y, { wait: 500 });
    v = await vinfo();
    ok(v.map === 'm_root', '点击上钻返回 m_root');
    ok(v.sel >= 1, '返回后自动选中上级节点（ch1）');
    await page.shot(path.join(SHOTS, '27-viewer-drillup.png'));

    sec('Alt+↓ / Alt+↑ 键盘下钻上钻');
    const chip2 = await rectOf(`document.querySelector('#mmv-nodes .mm-node[data-id="ch2"] .mm-drill-chip')`);
    await page.click(chip2.x, chip2.y, { wait: 450 });
    v = await vinfo();
    ok(v.map === 'm_ch2', '下钻到 m_ch2');
    await page.key('ArrowUp', { code: 'ArrowUp', vk: 38, modifiers: 1, wait: 450 });
    v = await vinfo();
    ok(v.map === 'm_root', 'Alt+↑ 返回 m_root');

    sec('深色主题导图与树形图导图渲染');
    await page.eval(`(function(){var s=document.getElementById('mmv-map-select'); s.value='m_ch6'; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(500);
    v = await vinfo();
    ok(v.map === 'm_ch6' && v.nodes >= 10, '商务主题紧凑布局导图渲染 ' + v.nodes + ' 个节点');
    await page.shot(path.join(SHOTS, '28-viewer-ch6.png'));

    console.log('\n页面错误：', page.errors.length ? page.errors : '无');
    console.log(`\n结果：${pass} 通过，${fail} 失败`);
  } catch (e) {
    console.error('\nSCENARIO CRASH:', e && e.stack || e);
    try { await page.shot(path.join(SHOTS, 'crash-viewer.png')); } catch (err) { /* ignore */ }
    console.log('页面错误：', page.errors);
    fail++;
  } finally {
    await b.close();
    process.exit(fail ? 1 : 0);
  }
})();
