/* 交互场景测试 8：导出网页查看器第三轮增强
   跨导图节点内链跳转 · 单元格字体/字号/颜色样式 · 图片灯箱放大缩小 · 附件「打开」按钮 */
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
  const vpage = await b.newPage();
  try {
    await page.goto('file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/'), true);
    await sleep(600);

    // 准备测试数据：跨导图内链 + 单元格字体样式
    await page.eval(`(function(){
      Store.setNodeLinkNode('m_ch1','c1_goal','c2_end','m_ch2');
      Store.tableMutate('m_ch2','c2_table','测试单元格格式', function(t){
        TableOps.setProp(t, {r1:1,c1:0,r2:1,c2:0}, 'fontSize', 17);
        TableOps.setProp(t, {r1:1,c1:0,r2:1,c2:0}, 'color', '#d93025');
        TableOps.setProp(t, {r1:1,c1:0,r2:1,c2:0}, 'underline', true);
        return true;
      });
    })()`);
    await sleep(250);
    const html = await page.eval(`(async function(){
      var orig = App.downloadBlob, cap = null;
      App.downloadBlob = function(blob){ cap = blob; };
      try { Exporter.exportHTML({ scope: 'all', notes: true, comments: true, attachments: true }); }
      finally { App.downloadBlob = orig; }
      return await cap.text();
    })()`);
    const outFile = path.join(SHOTS, 'export-test-new.html');
    fs.writeFileSync(outFile, html, 'utf8');
    ok(html.length > 100000 && html.indexOf('createViewerRuntime') >= 0, '生成含新功能的导出网页：' + Math.round(html.length / 1024) + ' KB');

    const vurl = 'file:///' + outFile.replace(/\\/g, '/');
    await vpage.goto(vurl, false);
    await sleep(700);
    const rectOf = (expr) => vpage.eval(`(function(){var e=${expr}; if(!e) return null; var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,left:r.left,top:r.top,w:r.width,h:r.height};})()`);
    const switchMap = async (id) => {
      await vpage.eval(`(function(){var s=document.getElementById('mmv-map-select'); s.value=${JSON.stringify(id)}; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await sleep(520);
    };

    sec('查看器：跨导图节点内链');
    await switchMap('m_ch1');
    const lb = await vpage.eval(`(function(){var b=document.querySelector('#mmv-nodes .mm-node[data-id="c1_goal"] .mm-badge[data-mmv-link-map]'); return b?{map:b.dataset.mmvLinkMap, target:b.dataset.mmvLinkNode, title:b.title}:null;})()`);
    ok(lb && lb.map === 'm_ch2' && lb.target === 'c2_end', '节点 c1_goal 的 ↪ 角标带跨导图目标信息：' + JSON.stringify(lb));
    const lbr = await rectOf(`document.querySelector('#mmv-nodes .mm-node[data-id="c1_goal"] .mm-badge[data-mmv-link-node]')`);
    await vpage.click(lbr.x, lbr.y, { wait: 900 });
    const afterJump = await vpage.eval(`(function(){return {map:document.getElementById('mmv-map-select').value, sel:Array.prototype.map.call(document.querySelectorAll('#mmv-nodes .mmv-selected'),function(x){return x.dataset.id;}), infoHidden:document.getElementById('mmv-info').hidden, infoTitle:(document.querySelector('#mmv-info .mmv-info-head b')||{}).textContent||''};})()`);
    console.log('   ', JSON.stringify(afterJump));
    ok(afterJump.map === 'm_ch2' && afterJump.sel.indexOf('c2_end') >= 0, '点击 ↪ 角标跨导图跳转到《第二章 存货》并选中目标节点');
    ok(afterJump.infoHidden === false && afterJump.infoTitle.indexOf('存货的期末计量') >= 0, '跳转后自动打开目标节点信息面板（含批注 Markdown）');
    await vpage.shot(path.join(SHOTS, '90-viewer-cross-map.png'));

    sec('查看器：单元格字体 / 字号 / 颜色');
    const cstyle = await vpage.eval(`(function(){var td=document.querySelector('#mmv-nodes .mm-node[data-id="c2_table"] .mm-td[data-r="1"][data-c="0"]'); var cd=td?td.querySelector('.mm-cell-text'):null; return {tdColor:td?td.style.color:'', cdStyle:cd?cd.getAttribute('style'):''};})()`);
    console.log('   ', JSON.stringify(cstyle));
    ok(/font-size:\s*17px/.test(cstyle.cdStyle) && /text-decoration:\s*underline/.test(cstyle.cdStyle) && /rgb\(217,\s*48,\s*37\)/.test(cstyle.tdColor), '单元格字号 / 下划线 / 文字颜色在查看器同步呈现');

    sec('查看器：图片灯箱放大缩小 + 拖动');
    await switchMap('m_ch2');
    const ib = await rectOf(`document.querySelector('#mmv-nodes .mm-node[data-id="c2_root"] .mm-badge[data-mmv-badge="image"]')`);
    await vpage.click(ib.x, ib.y, { wait: 600 });
    const lb0 = await vpage.eval(`(function(){var lb=document.querySelector('.mmv-lightbox'); return {open:!!lb, zoomBtns:lb?lb.querySelectorAll('.mmv-lb-zbtn').length:0, pct:(lb?lb.querySelector('.mmv-lb-pct'):{}).textContent||'', dl:lb?!!lb.querySelector('a[download]'):false};})()`);
    ok(lb0.open && lb0.zoomBtns === 4 && lb0.dl, '图片灯箱包含放大 / 缩小 / 适应 / 1:1 控件（' + lb0.zoomBtns + ' 个按钮）');
    const zin = await rectOf(`document.querySelector('.mmv-lb-zbtn[data-lbz="in"]')`);
    await vpage.click(zin.x, zin.y, { wait: 220 }); await vpage.click(zin.x, zin.y, { wait: 220 });
    const lb1 = await vpage.eval(`(function(){var lb=document.querySelector('.mmv-lightbox'); var img=lb.querySelector('.mmv-lightbox-body img'); return {pct:lb.querySelector('.mmv-lb-pct').textContent, tf:img.style.transform};})()`);
    ok(parseInt(lb1.pct, 10) > parseInt(lb0.pct, 10) && /scale\(/.test(lb1.tf), `灯箱点击放大：${lb0.pct} → ${lb1.pct}`);
    const zbody = await rectOf(`document.querySelector('.mmv-lightbox-body')`);
    await vpage.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: zbody.x, y: zbody.y, deltaX: 0, deltaY: -240 }); await sleep(300);
    const lb2 = await vpage.eval(`document.querySelector('.mmv-lb-pct').textContent`);
    ok(parseInt(lb2, 10) > parseInt(lb1.pct, 10), '灯箱滚轮缩放：' + lb1.pct + ' → ' + lb2);
    const one = await rectOf(`document.querySelector('.mmv-lb-zbtn[data-lbz="one"]')`);
    await vpage.click(one.x, one.y, { wait: 220 });
    ok((await vpage.eval(`document.querySelector('.mmv-lb-pct').textContent`)) === '100%', '灯箱点击 1:1 恢复 100%');
    await vpage.shot(path.join(SHOTS, '91-viewer-lightbox-zoom.png'));
    const fit = await rectOf(`document.querySelector('.mmv-lb-zbtn[data-lbz="fit"]')`);
    await vpage.click(fit.x, fit.y, { wait: 220 });
    const lbFit = await vpage.eval(`document.querySelector('.mmv-lb-pct').textContent`);
    ok(parseInt(lbFit, 10) <= 100, '灯箱点击适应窗口：' + lbFit);
    await vpage.key('Escape', { code: 'Escape', vk: 27, wait: 250 });
    ok(await vpage.eval(`!document.querySelector('.mmv-lightbox')`), 'Esc 关闭灯箱');

    sec('查看器：附件「打开」按钮');
    const ab = await rectOf(`document.querySelector('#mmv-nodes .mm-node[data-id="c2_root"] .mm-badge[data-mmv-badge="attachments"]')`);
    await vpage.click(ab.x, ab.y, { wait: 450 });
    const attBtn = await vpage.eval(`(function(){var p=document.getElementById('mmv-info'); return {open:!p.hidden, opens:p.querySelectorAll('.mmv-att-open').length, dl:p.querySelectorAll('a.mmv-att[download]').length};})()`);
    ok(attBtn.open && attBtn.opens === 1 && attBtn.dl === 1, '信息面板附件同时提供「打开」按钮与原下载链接');
    await vpage.eval(`(function(){window.__vopened=null; window.__origOpen=window.open; window.open=function(u){window.__vopened=String(u).slice(0,5); return {focus:function(){}};};})()`);
    const ob = await rectOf(`document.querySelector('#mmv-info .mmv-att-open')`);
    await vpage.click(ob.x, ob.y, { wait: 350 });
    const od = await vpage.eval(`(function(){window.open=window.__origOpen; var t=document.querySelector('.mmv-toast'); return {opened:window.__vopened, toast:t?t.textContent:''};})()`);
    ok(od.opened === 'blob:' && od.toast.indexOf('存货复习提纲.txt') >= 0, '点击附件「打开」用浏览器新标签打开可查看格式：' + od.toast.slice(0, 40));
    await vpage.shot(path.join(SHOTS, '92-viewer-attachment-open.png'));

    ok(vpage.errors.length === 0, '查看器运行期间无控制台错误' + (vpage.errors.length ? '：' + vpage.errors.join(' | ') : ''));
  } catch (e) {
    fail++;
    console.error('SCENARIO CRASH:', e && e.stack ? e.stack : e);
  } finally {
    await b.close();
  }
  console.log(`\n结果：${pass} 通过，${fail} 失败`);
  process.exit(fail ? 1 : 0);
})();
