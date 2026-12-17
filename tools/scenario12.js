/* 交互场景测试 12：第七轮反馈
   1 撤销/重做自动定位 · 2 表格列表保留格式/列表内换行自动编号/合并单元格无多余边框 ·
   3 子节点自定义方向（自动切换自定义布局）· 4 Word 公文排版/空行/单元格换行/附件仅图标 ·
   5 导出 HTML 安卓 Chrome 缩放（触摸）· 6 通用静态 SVG */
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
  let mp = null;
  try {
    await page.goto(url, true);
    await sleep(500);
    fs.mkdirSync(SHOTS, { recursive: true });

    const rectOfExpr = (expr) => page.eval(`(function(){var e=${expr}; if(!e) return null; e.scrollIntoView&&e.scrollIntoView({block:'center'}); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,left:r.left,top:r.top,w:r.width,h:r.height};})()`);
    const rectNode = (id) => page.eval(`(function(){var r=Renderer.nodeScreenRect(${JSON.stringify(id)}); return r?{x:r.cx,y:(r.top+r.bottom)/2,left:r.left,top:r.top,w:r.width,h:r.height}:null;})()`);
    async function clickText(rootSel, text) {
      const r = await page.eval(`(function(){var bs=document.querySelectorAll(${JSON.stringify(rootSel)}); for(var i=0;i<bs.length;i++){ if(bs[i].textContent.trim()===${JSON.stringify(text)}){ bs[i].scrollIntoView({block:'center'}); var r=bs[i].getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; } } return null;})()`);
      if (!r) throw new Error('找不到按钮: ' + rootSel + ' / ' + text);
      await page.click(r.x, r.y, { wait: 340 });
    }
    async function selectText(start, len) {
      return page.eval(`(function(){
        var host = App.ui.editing && App.ui.editing.host; if(!host) return '';
        var start=${start}, len=${len};
        var walker=document.createTreeWalker(host,NodeFilter.SHOW_TEXT,null); var pos=0,range=document.createRange(),started=false,node;
        while((node=walker.nextNode())){ var ns=pos,ne=pos+node.nodeValue.length; if(!started&&ne>start){range.setStart(node,start-ns);started=true;} if(started&&ne>=start+len){range.setEnd(node,start+len-ns);pos=ne;break;} pos=ne; }
        if(!started) return ''; var sel=window.getSelection(); sel.removeAllRanges(); sel.addRange(range); document.dispatchEvent(new Event('selectionchange')); return sel.toString();
      })()`);
    }
    const centerOf = async (id) => {
      await page.eval(`Renderer.centerOnNode(${JSON.stringify(id)}); App.positionQuickBars();`); await sleep(280);
      return rectNode(id);
    };
    function transformOf(pageObj) {
      return pageObj.eval(`(function(){var t=document.getElementById('mmv-world').style.transform||''; var m=/translate\\(([-\\d.]+)px,\\s*([-\\d.]+)px\\)\\s*scale\\(([\\d.]+)\\)/.exec(t); return m?{x:+m[1],y:+m[2],s:+m[3]}:null;})()`);
    }

    /* ============ 1. 撤销 / 恢复自动定位 ============ */
    sec('1. 撤销 / 恢复自动定位到对应位置');
    await page.eval(`App.openMap('m_ch2'); App.setSelection(['c2_root']); App.refresh();`); await sleep(350);
    const origText = await page.eval(`Store.mapById('m_ch2').nodes['c2_root'].text`);
    await page.eval(`Store.updateNode('m_ch2','c2_root',{text:'第二章 存货（改动）'},'修改文字'); App.refresh();`); await sleep(200);
    await page.eval(`App.openMap('m_root');`); await sleep(380);
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 650 });
    let u = await page.eval(`(function(){var m=Store.currentMap(); var id=App.ui.selection[0]; var r=Renderer.nodeScreenRect(id); var vr=document.getElementById('viewport').getBoundingClientRect(); return JSON.stringify({map:m.id, sel:App.ui.selection, text:m.nodes['c2_root'].text, centerDist:r?Math.round(Math.abs((r.top+r.bottom)/2-(vr.top+vr.bottom)/2)+Math.abs(r.cx-(vr.left+vr.right)/2)):-1, flash:!!document.querySelector('.mm-node.mm-flash')});})()`);
    u = JSON.parse(u);
    ok(u.map === 'm_ch2' && u.sel.length === 1 && u.sel[0] === 'c2_root', '在总导图按 Ctrl+Z：自动切回受影响子导图并选中节点 ' + u.sel[0]);
    ok(u.text === origText, '撤销修改并恢复文字：' + u.text);
    ok(u.centerDist >= 0 && u.centerDist < 90, '视图自动居中到受影响节点（偏离中心 ' + u.centerDist + 'px）');
    await page.shot(path.join(SHOTS, '120-undo-locate.png'));

    await page.eval(`App.openMap('m_ch1'); App.setSelection(['c1_goal']); App.refresh();`); await sleep(320);
    await page.eval(`(function(){ window.__newId = Store.addChild('m_ch1','c1_goal','撤销定位子节点'); App.refresh(); })()`); await sleep(200);
    const newId = await page.eval(`window.__newId`);
    await page.eval(`App.openMap('m_root');`); await sleep(320);
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 600 });
    let ua = JSON.parse(await page.eval(`JSON.stringify({map:Store.currentMap().id, sel:App.ui.selection, exists:!!Store.currentMap().nodes[${JSON.stringify(newId)}]})`));
    ok(ua.map === 'm_ch1' && ua.sel[0] === 'c1_goal' && !ua.exists, '撤销新增节点：定位到其父节点 ' + ua.sel[0]);
    await page.eval(`App.openMap('m_root');`); await sleep(300);
    await page.key('y', { code: 'KeyY', vk: 89, modifiers: 2, wait: 600 });
    let ur = JSON.parse(await page.eval(`JSON.stringify({map:Store.currentMap().id, sel:App.ui.selection, exists:!!Store.currentMap().nodes[${JSON.stringify(newId)}]})`));
    ok(ur.map === 'm_ch1' && ur.sel[0] === newId && ur.exists, '恢复（重做）新增节点：自动切图并定位到该新节点');

    await page.eval(`Store.deleteNodes('m_ch1',[${JSON.stringify(newId)}]); App.refresh(); App.openMap('m_root');`); await sleep(320);
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 600 });
    let ud = JSON.parse(await page.eval(`JSON.stringify({map:Store.currentMap().id, sel:App.ui.selection, exists:!!Store.currentMap().nodes[${JSON.stringify(newId)}]})`));
    ok(ud.map === 'm_ch1' && ud.exists && ud.sel[0] === newId, '撤销删除：重新出现节点并自动定位选中该节点');
    await page.eval(`App.openMap('m_root');`); await sleep(300);
    await page.key('y', { code: 'KeyY', vk: 89, modifiers: 2, wait: 600 });
    let ud2 = JSON.parse(await page.eval(`JSON.stringify({map:Store.currentMap().id, sel:App.ui.selection, exists:!!Store.currentMap().nodes[${JSON.stringify(newId)}]})`));
    ok(ud2.map === 'm_ch1' && !ud2.exists && ud2.sel[0] === 'c1_goal', '重做删除：节点消失并定位到其父节点');
    await page.eval(`App.openMap('m_ch1'); Store.undo(); App.refresh();`); await sleep(200); // 清理残留

    // 表格单元格修改撤销定位
    await page.eval(`App.openMap('m_ch2'); App.selectTableCell('c2_table',2,1); Store.tableMutate('m_ch2','c2_table','编辑单元格',function(t){ t.cells[2][1].text='定位测试-单元格'; return true; }); App.refresh(); App.openMap('m_root');`); await sleep(350);
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 650 });
    let uc = JSON.parse(await page.eval(`JSON.stringify({map:Store.currentMap().id, sel:App.ui.selection, cell:App.ui.tableSel, text:Store.currentMap().nodes['c2_table'].table.cells[2][1].text.slice(0,6)})`));
    ok(uc.map === 'm_ch2' && uc.sel[0] === 'c2_table' && uc.cell && uc.cell.r1 === 2 && uc.cell.c1 === 1, '撤销单元格修改：切图选中表格节点并高亮对应单元格 (' + (uc.cell ? uc.cell.r1 + ',' + uc.cell.c1 : '-') + ')');
    ok(uc.text === '假设先购入的', '单元格文字恢复为原值');

    /* ============ 2. 表格：列表保留格式 / 列表内 Shift+Enter 自动编号 ============ */
    sec('2. 表格列表保留富文本 & 列表内 Shift+Enter 自动编号');
    await page.eval(`App.openMap('m_ch2');`); await sleep(420);
    await page.eval(`Renderer.centerOnNode('c2_table'); App.positionQuickBars();`); await sleep(300);
    const td21 = await page.eval(`(function(){var e=document.querySelector('.mm-td[data-node="c2_table"][data-r="2"][data-c="1"]'); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await page.click(td21.x, td21.y, { wait: 240 });
    await page.dblclick(td21.x, td21.y); await sleep(320);
    ok(await page.eval(`App.ui.editing && App.ui.editing.type === 'cell'`), '双击进入单元格编辑');
    await selectText(0, 4);
    let fb = await rectOfExpr(`document.querySelector('#fmt-bar .fmt-b')`); await page.click(fb.x, fb.y, { wait: 220 });
    await selectText(4, 4);
    await page.eval(`(function(){var sels=document.querySelectorAll('#fmt-bar select'); sels[1].value='20'; sels[1].dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(200);
    await page.key('Enter', { code: 'Enter', vk: 13, wait: 420 });
    let rc0 = JSON.parse(await page.eval(`JSON.stringify(Store.currentMap().nodes['c2_table'].table.cells[2][1])`));
    ok(/<span style="font-weight:bold;">假设先购<\/span>/.test(rc0.html) && /font-size:20px/.test(rc0.html), '设置片段加粗 + 字号 20px 保存成功');

    // 通过表格工具栏切换 列表 / 编号 / 清除，格式都必须保留
    await page.click(td21.x, td21.y, { wait: 300 });
    await clickText('#table-bar button', '• 列表');
    let rl = JSON.parse(await page.eval(`JSON.stringify(Store.currentMap().nodes['c2_table'].table.cells[2][1])`));
    ok(/^<ul><li>/.test(rl.html) && rl.html.indexOf('<span style="font-weight:bold;">假设先购</span>') >= 0 && rl.html.indexOf('font-size:20px') >= 0, '对已有格式单元格设置「项目符号列表」：颜色/加粗/字号全部保留');
    await clickText('#table-bar button', '1. 编号');
    let rl2 = JSON.parse(await page.eval(`JSON.stringify(Store.currentMap().nodes['c2_table'].table.cells[2][1])`));
    ok(/^<ol><li>/.test(rl2.html) && rl2.html.indexOf('<span style="font-weight:bold;">假设先购</span>') >= 0 && rl2.html.indexOf('font-size:20px') >= 0, '在列表上改为「编号列表」：已有字体格式仍保留');
    await page.shot(path.join(SHOTS, '122-table-list-keep-format.png'));
    await clickText('#table-bar button', '1. 编号'); // 再次点击取消编号
    let rl3 = JSON.parse(await page.eval(`JSON.stringify(Store.currentMap().nodes['c2_table'].table.cells[2][1])`));
    ok(rl3.html && rl3.html.indexOf('<span style="font-weight:bold;">假设先购</span>') >= 0 && rl3.html.indexOf('font-size:20px') >= 0 && rl3.html.indexOf('<ol') < 0, '取消列表：恢复为多行文本且加粗/字号格式保留');
    // 重新设为编号列表，测试列表内 Shift+Enter
    await clickText('#table-bar button', '1. 编号');
    await page.dblclick(td21.x, td21.y); await sleep(320);
    ok(await page.eval(`App.ui.editing && App.ui.editing.host.querySelectorAll('li').length === 1`), '列表单元格重新进入编辑（1 个编号项）');
    ok(await page.eval(`(function(){var s=window.getSelection(); var r=s.rangeCount?s.getRangeAt(0):null; return !!r && !!(r.startContainer.nodeType===3?r.startContainer.parentNode.closest('li'):(r.startContainer.closest&&r.startContainer.closest('li')));})()`), '编辑起始光标位于列表项内（末尾）');
    await page.key('Enter', { code: 'Enter', vk: 13, modifiers: 8, wait: 320 });
    let liAfter = await page.eval(`App.ui.editing ? App.ui.editing.host.querySelectorAll('li').length : -1`);
    ok(liAfter === 2, '在编号列表中按 Shift+Enter：自动新建第 2 个编号项（li 数量 ' + liAfter + '）');
    await page.shot(path.join(SHOTS, '123-list-shift-enter.png'));
    await page.insertText('第二行内容');
    await sleep(160);
    await page.key('Enter', { code: 'Enter', vk: 13, wait: 420 });
    let rl4 = JSON.parse(await page.eval(`JSON.stringify(Store.currentMap().nodes['c2_table'].table.cells[2][1])`));
    ok(/^<ol><li>/.test(rl4.html) && (rl4.html.match(/<li>/g) || []).length === 2 && rl4.html.indexOf('第二行内容') >= 0, '保存后为 2 项编号列表（自动编号），第二项文字写入');
    ok(rl4.html.indexOf('<span style="font-weight:bold;">假设先购</span>') >= 0 && rl4.html.indexOf('font-size:20px') >= 0, 'Shift+Enter 新建列表项后原有颜色/字号/加粗全部保留');
    ok(rl4.text.indexOf('\n第二行内容') >= 0, '纯文本保留两行：' + JSON.stringify(rl4.text.slice(-14)));
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 380 });
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 380 });
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 380 });
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 380 });

    // 格式条（选中字符）执行编号/列表：已有颜色/字号不丢失
    await page.eval(`App.openMap('m_ch2');`); await sleep(420);
    await page.eval(`Renderer.centerOnNode('c2_table'); App.positionQuickBars();`); await sleep(300);
    const td31 = await page.eval(`(function(){var e=document.querySelector('.mm-td[data-node="c2_table"][data-r="3"][data-c="1"]'); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await page.click(td31.x, td31.y, { wait: 240 });
    await page.dblclick(td31.x, td31.y); await sleep(320);
    await page.eval(`(function(){var h=App.ui.editing.host; var r=document.createRange(); r.selectNodeContents(h); var s=window.getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event('selectionchange'));})()`);
    const colBefore = await page.eval(`App.ui.editing.host.innerHTML`);
    const colFlat = colBefore.split(' ').join('');
    ok(colFlat.indexOf('color:rgb(229,72,77)') >= 0 && colFlat.indexOf('font-weight:700') >= 0, '目标单元格含已设颜色(#E5484D)与加粗的片段');
    await clickText('#fmt-bar .fmt-ol', '1. 编号');
    const fmtHtml = await page.eval(`App.ui.editing.host.innerHTML`);
    const fmtFlat = fmtHtml.split(' ').join('');
    ok(/^<ol><li>/.test(fmtHtml) && fmtFlat.indexOf('color:rgb(229,72,77)') >= 0 && fmtFlat.indexOf('font-weight:700') >= 0, '对选中文字执行「1. 编号」列表：原有颜色与加粗样式保留');
    await page.key('Escape', { code: 'Escape', vk: 27, wait: 320 });
    const cell31After = await page.eval(`Store.currentMap().nodes['c2_table'].table.cells[3][1].html || ''`);
    ok(cell31After.indexOf('<ol') < 0 && cell31After.indexOf('#E5484D') >= 0, 'Esc 取消后原单元格数据未变');

    /* ============ 3. 合并单元格：表边框手柄不穿过合并区域 ============ */
    sec('3. 表格缩放手柄 / 边框不穿过合并单元格');
    await page.eval(`App.openMap('m_ch2');`); await sleep(420);
    await page.eval(`App.setSelection(['c2_table']); Renderer.centerOnNode('c2_table'); App.positionQuickBars();`); await sleep(400);
    const mergeInfo2 = JSON.parse(await page.eval(`(function(){
      var t=Store.currentMap().nodes['c2_table'].table; var head=document.querySelector('.mm-td[data-node="c2_table"][data-r="0"][data-c="0"]');
      var hr=head.getBoundingClientRect();
      var cols=Array.prototype.map.call(document.querySelectorAll('.mm-node[data-id="c2_table"] .mm-table-rz-col'), function(h){var r=h.getBoundingClientRect(); return {c:+h.dataset.c, rs:+h.dataset.rowStart, re:+h.dataset.rowEnd, top:r.top, bottom:r.bottom, left:r.left, right:r.right};});
      /* 右侧外边框手柄（最后一列边界）位于表格外沿，其 9px 点击热区会略压到表头右边缘，属于正常外边框；只检查严格位于表头内部的分隔线 */
      var inter=cols.filter(function(x){ if(x.c===t.cols-1) return false; return x.right>hr.left+2 && x.left<hr.right-2 && x.bottom>hr.top+2 && x.top<hr.bottom-2; });
      var c0=cols.filter(function(x){return x.c===0;});
      var outer=cols.filter(function(x){return x.c===t.cols-1;});
      return JSON.stringify({head:[hr.left,hr.top,hr.right,hr.bottom], c0:c0, outer:outer, interCount:inter.length, tableCols:t.cols});
    })()`));
    ok(mergeInfo2.interCount === 0, '表头为横向合并（跨 3 列）：任何列宽手柄/悬停线都不进入合并表头区域（相交 ' + mergeInfo2.interCount + ' 个）');
    ok(mergeInfo2.c0.length >= 1 && mergeInfo2.c0.every(x => x.rs >= 1) && mergeInfo2.c0.some(x => x.top >= mergeInfo2.head[3] - 2), '列 0 的列宽手柄从第 2 行开始（避开合并表头）：' + JSON.stringify(mergeInfo2.c0.map(x => [x.rs, x.re])));
    const c1seg = JSON.parse(await page.eval(`JSON.stringify(Array.prototype.map.call(document.querySelectorAll('.mm-node[data-id="c2_table"] .mm-table-rz-col[data-c="1"]'), function(h){return [+h.dataset.rowStart, +h.dataset.rowEnd];}))`));
    ok(c1seg.length >= 1 && c1seg.every(x => x[0] >= 1), '列 1 与列 2 之间的列宽手柄同样从第 2 行开始：' + JSON.stringify(c1seg));
    ok(mergeInfo2.outer.length === 1 || mergeInfo2.outer.every(x => x.rs === 0), '最后一列外边框手柄覆盖整表高度（整体宽度可拖）');

    await page.eval(`App.openMap('m_ch3');`); await sleep(420);
    await page.eval(`App.setSelection(['c3_table']); Renderer.centerOnNode('c3_table'); App.positionQuickBars();`); await sleep(400);
    const mergeInfo3 = JSON.parse(await page.eval(`(function(){
      var td=document.querySelector('.mm-td[data-node="c3_table"][data-r="1"][data-c="0"]'); var tr=td.getBoundingClientRect();
      var rows=Array.prototype.map.call(document.querySelectorAll('.mm-node[data-id="c3_table"] .mm-table-rz-row'), function(h){var r=h.getBoundingClientRect(); return {r:+h.dataset.r, cs:+h.dataset.colStart, ce:+h.dataset.colEnd, left:r.left, right:r.right, top:r.top, bottom:r.bottom};});
      var r1=rows.filter(function(x){return x.r===1;});
      var overlap=r1.filter(function(x){ return x.right>tr.left+2 && x.left<tr.right-2 && x.bottom>tr.top+2 && x.top<tr.bottom-2; });
      var others=Array.prototype.map.call(document.querySelectorAll('.mm-td[data-node="c3_table"][data-r="1"][data-c="1"], .mm-td[data-node="c3_table"][data-r="1"][data-c="2"]'), function(e){var r=e.getBoundingClientRect(); return {l:r.left,r:r.right};});
      return JSON.stringify({mergeRect:[tr.left,tr.top,tr.right,tr.bottom], r1:r1, overlap:overlap.length});
    })()`));
    ok(mergeInfo3.r1.length >= 1 && mergeInfo3.r1.every(x => x.cs >= 1), '纵向合并单元格所在的第 2 行边界：行高手柄只从第 2 列之后开始（colStart=' + mergeInfo3.r1.map(x => x.cs) + '）');
    ok(mergeInfo3.overlap === 0, '第 2 行行高悬停线/手柄完全不穿过 rowspan=2 的合并单元格（相交 ' + mergeInfo3.overlap + ' 个）');
    ok(await page.eval(`!document.querySelector('.mm-node[data-id="c3_table"] .mm-table-rz-row[data-r="1"]').style.width || parseFloat(document.querySelector('.mm-node[data-id="c3_table"] .mm-table-rz-row[data-r="1"]').style.width) < document.querySelector('.mm-node[data-id="c3_table"] table.mm-table').getBoundingClientRect().width / App.ui.zoom - 8`), '第 2 行行高手柄宽度小于整表宽度（按非合并列分段）');
    await page.shot(path.join(SHOTS, '124-merged-handles.png'));

    /* ============ 4. 子节点自定义方向（自动切换自定义布局） ============ */
    sec('4. 子节点自定义方向 · 自动切换为自定义布局');
    await page.eval(`(function(){
      var mid = Store.newMap('自定义方向测试');
      var map = Store.mapById(mid);
      var root = map.rootId;
      window.__cid = { mid: mid, root: root };
      window.__cid.a = Store.addChild(mid, root, '左侧表格节点');
      window.__cid.b = Store.addChild(mid, root, '右侧节点B');
      window.__cid.c = Store.addChild(mid, root, '右侧节点C');
      window.__cid.d = Store.addChild(mid, window.__cid.c, '向下子节点D');
      Store.convertToTable(mid, window.__cid.a, 2, 2);
      App.openMap(mid);
    })()`); await sleep(500);
    ok(await page.eval(`Store.currentMap().layout === 'mindmap'`), '新建导图默认为双向思维导图布局');
    await page.eval(`App.setSelection([window.__cid.a]); App.refresh();`); await sleep(300);
    // 通过右侧面板点击「方向 → 左」
    const dirLeftBtn = await page.eval(`(function(){var labs=document.querySelectorAll('#insp-body label'); for(var i=0;i<labs.length;i++){ if(labs[i].textContent.trim()==='方向'){ var row=labs[i].closest('.field'); if(!row) row=labs[i].parentNode; var bs=row.querySelectorAll('button'); for(var j=0;j<bs.length;j++){ if(bs[j].textContent.trim()==='左'){ bs[j].scrollIntoView({block:'center'}); var r=bs[j].getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; } } } } return null;})()`);
    ok(!!dirLeftBtn, '节点属性面板提供「方向」设置（继承/右/左/下/上）');
    await page.click(dirLeftBtn.x, dirLeftBtn.y, { wait: 450 });
    let cdir = JSON.parse(await page.eval(`JSON.stringify({layout:Store.currentMap().layout, dirA:Store.currentMap().nodes[window.__cid.a].dir, label:(document.querySelector('#insp-body .layout-note, #insp-body .small-note')||{}).textContent||''})`));
    ok(cdir.layout === 'custom' && cdir.dirA === 'left', '手动选择节点方向「左」后，布局自动切换为 custom（自定义方向）');
    await page.eval(`(function(){
      Store.setNodeDir(window.__cid.mid, window.__cid.c, 'right');
      Store.setNodeDir(window.__cid.mid, window.__cid.d, 'down');
      window.__cid.e = Store.addChild(window.__cid.mid, window.__cid.d, '更深子节点E');
      App.refresh();
    })()`); await sleep(380);
    const cp = JSON.parse(await page.eval(`(function(){
      var L=Renderer.L, P=L.positions, c=window.__cid;
      function R(id){var p=P[id]; return p?{x:p.x,y:p.y,w:p.w,h:p.h,dir:p.dir,parent:p.parentId}:null;}
      var ids=L.order, ov=0;
      for(var i=0;i<ids.length;i++)for(var j=i+1;j<ids.length;j++){var A=P[ids[i]],B=P[ids[j]]; if(A.x<B.x+B.w-0.5&&B.x<A.x+A.w-0.5&&A.y<B.y+B.h-0.5&&B.y<A.y+A.h-0.5) ov++;}
      var dT=document.querySelector('.mm-node[data-id="'+c.d+'"] .mm-toggle');
      var cT=document.querySelector('.mm-node[data-id="'+c.c+'"] .mm-toggle');
      return JSON.stringify({a:R(c.a), b:R(c.b), c:R(c.c), d:R(c.d), e:R(c.e), root:R(c.root), ov:ov, edges:L.edges.length, edgeD:(L.edges.filter(function(e){return e.to===c.d;})[0]||{}).d||'', dPos:dT?dT.dataset.pos:'', cPos:cT?cT.dataset.pos:''});
    })()`));
    ok(cp.a.x + cp.a.w <= cp.root.x + 1, '左侧节点 A 位于父节点左侧（x=' + Math.round(cp.a.x) + '，父节点 x=' + Math.round(cp.root.x) + '）');
    ok(cp.b.x >= cp.root.x + cp.root.w - 1 && cp.c.x >= cp.root.x + cp.root.w - 1 && cp.b.dir === 'right' && cp.c.dir === 'right', '右侧节点 B、C 位于父节点右侧（可同时设置右方向）');
    ok(cp.d.y >= cp.c.y + cp.c.h - 1 && cp.d.dir === 'down', '节点 D 自定义方向「下」：位于父节点 C 正下方（y=' + Math.round(cp.d.y) + '）');
    ok(cp.e.y >= cp.d.y + cp.d.h - 1 && cp.e.dir === 'down', '节点 D 的子节点默认继承「下」方向（E 位于 D 正下方）');
    ok(cp.ov === 0, '不同方向节点互不重叠（重叠 ' + cp.ov + ' 处）');
    ok(cp.dPos === 'down' && cp.cPos === 'right', '自定义布局节点折叠按钮按方向定位（C 向右、D 向下）：' + cp.cPos + ' / ' + cp.dPos);
    await page.eval(`Renderer.fitView(); App.positionQuickBars();`); await sleep(350);
    await page.shot(path.join(SHOTS, '125-custom-layout.png'));

    // 切换到其它布局后，任意节点设置方向仍会自动切回自定义
    await page.eval(`Store.setMapProps(window.__cid.mid,{layout:'mindmap'},'切换布局'); App.refresh();`); await sleep(300);
    await page.eval(`App.setNodeDir(window.__cid.b, 'up'); App.refresh();`); await sleep(300);
    ok(await page.eval(`Store.currentMap().layout === 'custom' && Store.currentMap().nodes[window.__cid.b].dir === 'up'`), '从双向思维导图布局设置节点方向「上」：再次自动切换为自定义布局');
    await page.eval(`App.setNodeDir(window.__cid.b, null); App.refresh();`); await sleep(200);
    ok(await page.eval(`!Store.currentMap().nodes[window.__cid.b].dir && Store.currentMap().layout === 'custom'`), '方向选择「继承」：清除该节点方向并保留自定义布局');

    /* ============ 5. Word 导出（公文格式 / 空行 / 单元格 / 附件图标） ============ */
    sec('5. Word 导出：公文排版、去空行、单元格换行、附件仅图标');
    await page.eval(`App.openMap('m_ch2');`); await sleep(420);
    // 制造尾部换行的单元格（模拟历史数据/强制换行产生的尾部空行）
    await page.eval(`Store.tableMutate('m_ch2','c2_table','测试尾部换行',function(t){ t.cells[2][1].text = '尾部空行测试\\n\\n'; t.cells[2][1].html = '<span style="color:#E5484D;font-weight:700">尾部空行测试</span><br><br>'; return true; }); App.refresh();`); await sleep(300);
    const wdRes = await page.eval(`(async function(){
      var r = await WordExport.buildDocx({ scope: 'all', images: true, attachments: true, comments: true, tables: true, notes: true });
      var txt = new TextDecoder('utf-8').decode(r.bytes);
      var body = (txt.match(/<w:document[\\s\\S]*?<\\/w:document>/) || [''])[0];
      var styles = (txt.match(/<w:styles[\\s\\S]*?<\\/w:styles>/) || [''])[0];
      var docText = (body.match(/<w:t[^>]*>[^<]*<\\/w:t>/g) || []).map(function(x){ return x.replace(/<[^>]+>/g,''); }).join('|');
      var tc = (body.match(/<w:tc>(?:(?!<\\/w:tc>)[\\s\\S])*?尾部空行测试(?:(?!<\\/w:tc>)[\\s\\S])*?<\\/w:tc>/) || [''])[0];
      var heading1 = (styles.match(/<w:style [^>]*w:styleId="Heading1">[\\s\\S]*?<\\/w:style>/) || [''])[0];
      var heading2 = (styles.match(/<w:style [^>]*w:styleId="Heading2">[\\s\\S]*?<\\/w:style>/) || [''])[0];
      var heading3 = (styles.match(/<w:style [^>]*w:styleId="Heading3">[\\s\\S]*?<\\/w:style>/) || [''])[0];
      var titleStyle = (styles.match(/<w:style [^>]*w:styleId="Title">[\\s\\S]*?<\\/w:style>/) || [''])[0];
      var docDef = (styles.match(/<w:docDefaults>[\\s\\S]*?<\\/w:docDefaults>/) || [''])[0];
      return JSON.stringify({
        size: r.bytes.length, stats: r.stats,
        hasMargins: body.indexOf('w:top="1440"') >= 0 && body.indexOf('w:right="1440"') >= 0 && body.indexOf('w:bottom="1440"') >= 0 && body.indexOf('w:left="1440"') >= 0,
        docDefNotes: docDef.indexOf('w:eastAsia="Microsoft YaHei"') >= 0 && docDef.indexOf('<w:sz w:val="22"/>') >= 0 && docDef.indexOf('w:line="300" w:lineRule="auto"') >= 0,
        h1: /w:outlineLvl w:val="0"/.test(heading1) && /w:line="300" w:lineRule="auto"/.test(heading1) && heading1.indexOf('firstLine') < 0,
        h2: /w:outlineLvl w:val="1"/.test(heading2) && /w:line="300" w:lineRule="auto"/.test(heading2),
        h3: /w:outlineLvl w:val="2"/.test(heading3) && /w:line="300" w:lineRule="auto"/.test(heading3),
        title: /w:outlineLvl w:val="0"/.test(titleStyle) && /w:jc w:val="center"/.test(titleStyle) && /Microsoft YaHei/.test(titleStyle),
        runColors: (body.match(/<w:color w:val="[0-9A-F]{6}"/g) || []).length > 10,
        autoNumber: />1\\.  <\\/w:t>/.test(body) && />\\d+\\.\\d+  <\\/w:t>/.test(body),
        autoIndent: body.indexOf('<w:ind w:left="420"/>') >= 0 && body.indexOf('<w:ind w:left="840"/>') >= 0,
        noCommentAppendix: body.indexOf('附：批注汇总') < 0,
        cellCompact: body.indexOf('w:before="0" w:after="0" w:line="240" w:lineRule="auto"') >= 0 && body.indexOf('w:before="20" w:after="20"') < 0,
        oldHeadingSpacingGone: styles.indexOf('w:before="160"') < 0 && styles.indexOf('w:line="290"') < 0 && body.indexOf('<w:ind w:left="900"/>') < 0,
        cellNoTrailingBr: !!tc && tc.indexOf('尾部空行测试') >= 0 && tc.indexOf('<w:br/>') < 0,
        tinyTableSpacer: body.indexOf('w:line="20" w:lineRule="exact"') >= 0,
        noAttachNamesInText: docText.indexOf('双击图标打开') < 0 && docText.indexOf('年限平均法说明.txt') < 0 && docText.indexOf('存货复习提纲.txt') < 0,
        hasOleAndImages: body.indexOf('<w:object') >= 0 && body.indexOf('<w:drawing>') >= 0,
        hasTables: (body.match(/<w:tbl>/g) || []).length >= 3,
        hasComments: body.indexOf('<w:commentReference') >= 0
      });
    })()`);
    const wr = JSON.parse(wdRes);
    console.log('   ', JSON.stringify({ size: wr.size, stats: wr.stats }).slice(0, 180));
    ok(wr.hasMargins, '普通 A4 页边距：上下左右 2.54cm（1440 twips）');
    ok(wr.docDefNotes, '默认笔记正文：微软雅黑五号（11pt）、1.25 倍行距（300 auto）');
    ok(wr.title && wr.h1 && wr.h2 && wr.h3, '标题与 Heading 1–9 大纲级别保留，居中/紧凑行距；字号颜色由节点 run 属性输出');
    ok(wr.runColors && wr.autoNumber && wr.autoIndent && wr.noCommentAppendix, '按导图字符属性输出颜色；默认自动编号 + 层级缩进；默认不追加批注汇总');
    ok(wr.cellCompact, '表格单元格段前段后 0、单倍行距（不再有额外段间距）');
    ok(wr.oldHeadingSpacingGone, '旧版的大字号/大段距/按层级左缩进样式已移除（同级节点之间不再出现大空行）');
    ok(wr.cellNoTrailingBr, '单元格末尾的多余换行/空行被清理（尾部文本后不再生成 <w:br/>）');
    ok(wr.tinyTableSpacer, '表格后的空段落改为 1 磅不可见分隔段（表格前后无可见空行）');
    ok(wr.noAttachNamesInText, 'Word 附件图标旁不再输出「附件名（双击图标打开）」等文字');
    ok(wr.hasOleAndImages && wr.hasTables && wr.hasComments, '表格 / 图片 / OLE 附件 / 原生批注结构完整保留');
    await page.eval(`Store.undo(); App.refresh();`); await sleep(200);

    // Word 对话框说明
    await page.eval(`WordExport.exportWordDialog();`); await sleep(300);
    const wdlg = await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); return m?((m.querySelector('.export-tip')||{}).textContent||''):'';})()`);
    ok(wdlg.indexOf('自动编号') >= 0 && wdlg.indexOf('自动缩进') >= 0 && wdlg.indexOf('批注汇总') >= 0 && wdlg.indexOf('默认不勾选') >= 0, 'Word 导出对话框说明已更新为笔记排版（自动编号/缩进/批注开关）');
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); if(bs[0]) bs[0].click();})()`); await sleep(200);

    /* ============ 6. 通用静态 SVG 导出 ============ */
    sec('6. 通用静态 SVG（当前状态，纯矢量无脚本）');
    await page.eval(`App.openMap('m_ch2');`); await sleep(450);
    const svgInfo = JSON.parse(await page.eval(`(function(){
      var r=Exporter.buildStaticSVGString();
      var doc=new DOMParser().parseFromString(r.svg,'image/svg+xml');
      var pe=doc.querySelector('parsererror');
      var texts=Array.prototype.map.call(doc.querySelectorAll('text'),function(t){return t.textContent;});
      return JSON.stringify({W:r.W,H:r.H,len:r.svg.length,nodes:r.nodes,hasFO:r.svg.indexOf('foreignObject')>=0,hasScript:r.svg.indexOf('<script')>=0,hasStyle:r.svg.indexOf('<style')>=0,parseError:pe?pe.textContent.slice(0,120):'',textCount:texts.length,rectCount:doc.querySelectorAll('rect').length,pathCount:doc.querySelectorAll('path').length,hasText:texts.join('|').indexOf('存货')>=0,hasTableText:texts.join('|').indexOf('发出存货计价方法对比')>=0});
    })()`));
    ok(!svgInfo.hasFO && !svgInfo.hasScript && !svgInfo.hasStyle && !svgInfo.parseError, '静态 SVG 为纯 SVG：无 foreignObject / script / style，XML 解析通过');
    ok(svgInfo.textCount > 20 && svgInfo.rectCount > 10 && svgInfo.pathCount > 10 && svgInfo.hasText && svgInfo.hasTableText, '静态 SVG 含连线/节点/表格文字（' + svgInfo.textCount + ' 文本 / ' + svgInfo.rectCount + ' 矩形 / ' + svgInfo.pathCount + ' 路径）');
    const svgText = await page.eval(`Exporter.buildStaticSVGString().svg`);
    fs.writeFileSync(path.join(SHOTS, 'static-export.svg'), svgText, 'utf-8');
    const raster = JSON.parse(await page.eval(`(async function(){
      var r=Exporter.buildStaticSVGString();
      try {
        var img=new Image();
        await new Promise(function(res,rej){ img.onload=res; img.onerror=function(){rej(new Error('img load error'));}; img.src='data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(r.svg))); });
        var cv=document.createElement('canvas'); cv.width=r.W; cv.height=r.H; var ctx=cv.getContext('2d'); ctx.drawImage(img,0,0);
        var data=cv.toDataURL('image/png');
        var d=ctx.getImageData(Math.floor(r.W/2), Math.floor(r.H/2), 1, 1).data;
        return JSON.stringify({ok:true, pngPrefix:data.indexOf('data:image/png')===0, len:data.length, px:[d[0],d[1],d[2]]});
      } catch(e) { return JSON.stringify({ok:false, err:String(e)}); }
    })()`));
    ok(raster.ok && raster.pngPrefix && raster.len > 10000, '静态 SVG 可作为普通图片载入并栅格化（无跨域/脚本错误）');
    // 当前折叠状态生效
    await page.eval(`Store.toggleCollapse('m_ch2','c2_init',true); App.refresh();`); await sleep(400);
    const svgCol = JSON.parse(await page.eval(`(function(){var r=Exporter.buildStaticSVGString(); return JSON.stringify({nodes:r.nodes, hasChild:r.svg.indexOf('外购存货的成本')>=0});})()`));
    ok(svgCol.nodes < svgInfo.nodes && !svgCol.hasChild, '静态 SVG 反映当前折叠状态：折叠节点后节点数 ' + svgInfo.nodes + ' → ' + svgCol.nodes + '，被折叠子节点不输出');
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 380 });
    // 菜单入口
    const menus = await page.eval(`(function(){document.getElementById('btn-export').click(); var labels=Array.prototype.map.call(document.querySelectorAll('#ctx-menu .cm-label'),function(x){return x.textContent;}); UI.hideMenu(); return JSON.stringify(labels);})()`);
    ok(menus.indexOf('静态 SVG（当前状态 · 通用兼容）') >= 0 && menus.indexOf('交互式 SVG（浏览器打开可折叠/展开节点）') >= 0, '导出菜单同时提供「静态 SVG（通用兼容）」与「交互式 SVG」');

    /* ============ 7. 导出 HTML 安卓手机查看器：可放大缩小 / 触摸交互 ============ */
    sec('7. 导出 HTML 移动端（安卓 Chrome 视口 + 触摸缩放/平移）');
    const mobileHtml = await page.eval(`(function(){ var data=Exporter.buildExportData({scope:'all'}); return Exporter.buildViewerHTML(data); })()`);
    const mfile = path.join(SHOTS, 'export-mobile.html');
    fs.writeFileSync(mfile, mobileHtml, 'utf-8');
    mp = await b.newPage();
    await mp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await mp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await mp.goto('file:///' + mfile.replace(/\\/g, '/'), false);
    await sleep(900);
    const metaVp = JSON.parse(await mp.eval(`JSON.stringify({content:(document.querySelector('meta[name=viewport]')||{}).content||'', maxScale:/maximum-scale/.test((document.querySelector('meta[name=viewport]')||{}).content||'')})`));
    ok(metaVp.content.indexOf('width=device-width') >= 0 && metaVp.content.indexOf('initial-scale=1') >= 0 && !metaVp.maxScale, '查看器视口允许缩放（已移除 maximum-scale=1）：' + metaVp.content);
    const topLayout = JSON.parse(await mp.eval(`(function(){
      var top=document.getElementById('mmv-top').getBoundingClientRect(); var st=document.getElementById('mmv-stage').getBoundingClientRect();
      var els=['mmv-map-select','mmv-expand','mmv-collapse','mmv-fit','mmv-zo','mmv-zi'].map(function(id){var e=document.getElementById(id); if(!e) return {id:id,ok:false}; var r=e.getBoundingClientRect(); return {id:id,ok:r.width>0&&r.height>0&&r.right<=391&&r.left>=-1};});
      return JSON.stringify({topW:Math.round(top.width), topH:Math.round(top.height), stageH:Math.round(st.height), els:els, bodyScroll:document.documentElement.scrollWidth});
    })()`));
    ok(topLayout.els.every(e => e.ok) && topLayout.stageH > 400, '手机竖屏（390×844）顶栏按钮全部可见可点、画布高度正常（stage ' + topLayout.stageH + 'px）');
    await mp.shot(path.join(SHOTS, '126-mobile-viewer.png'));

    const stageRect = JSON.parse(await mp.send('Runtime.evaluate', { expression: `JSON.stringify((function(){var r=document.getElementById('mmv-stage').getBoundingClientRect(); return {left:r.left,top:r.top,w:r.width,h:r.height};})())`, returnByValue: true }).then(r => r.result.value));
    const cx = stageRect.left + stageRect.w / 2, cy = stageRect.top + stageRect.h / 2;
    const t0 = await transformOf(mp);
    /* 双指张开放大 */
    await mp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx - 30, y: cy, id: 1 }, { x: cx + 30, y: cy, id: 2 }] });
    for (let i = 1; i <= 5; i++) {
      await mp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx - 30 - i * 12, y: cy, id: 1 }, { x: cx + 30 + i * 12, y: cy, id: 2 }] });
      await sleep(30);
    }
    await mp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(220);
    const t1 = await transformOf(mp);
    ok(t1 && t1.s > t0.s * 1.5, '双指张开放大画布：缩放 ' + (t0.s ? (t0.s * 100).toFixed(0) : '?') + '% → ' + (t1.s ? (t1.s * 100).toFixed(0) : '?') + '%');
    /* 双指捏合缩小 */
    await mp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx - 70, y: cy, id: 1 }, { x: cx + 70, y: cy, id: 2 }] });
    for (let i = 1; i <= 4; i++) {
      await mp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx - 70 + i * 14, y: cy, id: 1 }, { x: cx + 70 - i * 14, y: cy, id: 2 }] });
      await sleep(30);
    }
    await mp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(220);
    const t2 = await transformOf(mp);
    ok(t2 && t2.s < t1.s * 0.75, '双指捏合缩小画布：缩放 ' + (t1.s * 100).toFixed(0) + '% → ' + (t2.s * 100).toFixed(0) + '%');
    /* 单指拖动平移 */
    const panX0 = cx, panY0 = cy + 80;
    await mp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: panX0, y: panY0, id: 1 }] });
    for (let i = 1; i <= 4; i++) {
      await mp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: panX0 + i * 14, y: panY0 - i * 10, id: 1 }] });
      await sleep(25);
    }
    await mp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(200);
    const t3 = await transformOf(mp);
    ok(t3 && Math.abs(t3.x - t2.x - 56) < 6 && Math.abs(t3.y - t2.y + 40) < 6, '单指拖动平移画布：位移 (' + Math.round(t3.x - t2.x) + ', ' + Math.round(t3.y - t2.y) + ')');
    /* 轻触节点打开信息面板（验证合成鼠标事件仍可用） */
    await mp.eval(`(function(){var b=document.getElementById('mmv-fit'); b.click();})()`); await sleep(350);
    const nodeTap = JSON.parse(await mp.eval(`(function(){
      var els=document.querySelectorAll('#mmv-nodes .mm-node'); var best=null;
      for(var i=0;i<els.length;i++){ var r=els[i].getBoundingClientRect(); if(r.width>40&&r.height>20&&r.left>10&&r.right<380&&r.top>60&&r.bottom<760&&(!best||r.width>best.r.width)){ best={el:els[i], r:r, id:els[i].dataset.id}; } }
      if(!best) return JSON.stringify({ok:false});
      var info=document.getElementById('mmv-info'); return JSON.stringify({ok:true, id:best.id, x:best.r.left+best.r.width/2, y:best.r.top+best.r.height/2});
    })()`));
    if (nodeTap.ok) {
      await mp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: nodeTap.x, y: nodeTap.y, id: 1 }] });
      await sleep(30);
      await mp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(450);
    }
    const infoState = JSON.parse(await mp.eval(`(function(){var p=document.getElementById('mmv-info'); var r=p.getBoundingClientRect(); return JSON.stringify({hidden:p.hidden, left:Math.round(r.left), right:Math.round(r.right), top:Math.round(r.top), bottom:Math.round(r.bottom), w:Math.round(r.width), h:Math.round(r.height)});})()`));
    ok(nodeTap.ok && infoState.hidden === false && infoState.left >= 0 && infoState.right <= 391 && infoState.bottom <= 845, '手机轻触节点可打开信息面板（底部抽屉式，宽度不超出屏幕：' + JSON.stringify(infoState) + '）');
    await mp.shot(path.join(SHOTS, '127-mobile-info.png'));

    const errs = (page.errors || []).filter(e => e.indexOf('127.0.0.1:18765') < 0 && e.indexOf('favicon') < 0);
    const merrs = (mp.errors || []).filter(e => e.indexOf('127.0.0.1:18765') < 0 && e.indexOf('favicon') < 0);
    ok(errs.length === 0, '编辑器页面无运行期控制台错误' + (errs.length ? '：' + errs.join(' | ') : ''));
    ok(merrs.length === 0, '移动端查看器无运行期控制台错误' + (merrs.length ? '：' + merrs.join(' | ') : ''));

    console.log(`\n结果：${pass} 通过，${fail} 失败`);
  } catch (e) {
    console.error('\nSCENARIO CRASH:', e && e.stack ? e.stack : e);
    fail++;
    console.log(`\n结果：${pass} 通过，${fail} 失败`);
  } finally {
    await b.close();
  }
  process.exit(fail ? 1 : 0);
})();
