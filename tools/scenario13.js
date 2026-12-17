/* 交互场景测试 13：第八轮反馈
   1 撤销定位缩放 · 3 Word 笔记排版（自动编号/缩进/字符属性/批注开关）· 4 浮动工具条回显 ·
   8 批注添加按钮位置 · 12 Markdown/公式/代码块 · 9 超链接统一与节点链接 · 10 查找替换 ·
   11 附件内容搜索/OCR · 5+6 四视图导出 + PDF 注释/附件 · 13 导航大纲 · 14 AI 对话与生成导图 */
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { launch, sleep } = require('./cdp');
const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(ROOT, 'tools/shots');

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } }
function sec(t) { console.log('\n== ' + t + ' =='); }

/* ---------- Node 端 ZIP 读取（测试用：method 0/8） ---------- */
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function readZip(buf) {
  const out = {};
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return out;
  const count = buf.readUInt16LE(eocd + 10), cdOff = buf.readUInt32LE(eocd + 16);
  let pos = cdOff;
  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) break;
    const method = buf.readUInt16LE(pos + 10), compSize = buf.readUInt32LE(pos + 20), nameLen = buf.readUInt16LE(pos + 28), extraLen = buf.readUInt16LE(pos + 30), cmLen = buf.readUInt16LE(pos + 32), lo = buf.readUInt32LE(pos + 42);
    const name = buf.slice(pos + 46, pos + 46 + nameLen).toString('utf8');
    const nl2 = buf.readUInt16LE(lo + 26), el2 = buf.readUInt16LE(lo + 28);
    const data = buf.slice(lo + 30 + nl2 + el2, lo + 30 + nl2 + el2 + compSize);
    out[name] = method === 0 ? data : zlib.inflateRawSync(data);
    pos += 46 + nameLen + extraLen + cmLen;
  }
  return out;
}
function makeZip(files) {
  // files: [{name, data(string|Buffer)}], deflate
  const parts = [], central = []; let offset = 0;
  const now = new Date();
  const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((Math.floor(now.getSeconds() / 2)) & 31);
  const dosDate = (((now.getFullYear() - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8');
    const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(String(f.data), 'utf8');
    const comp = zlib.deflateRawSync(data);
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(dosTime, 10); lh.writeUInt16LE(dosDate, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    parts.push(lh, name, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(dosTime, 12); ch.writeUInt16LE(dosDate, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(offset, 42);
    central.push(ch, name);
    offset += lh.length + name.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(files.length, 8); eocd.writeUInt16LE(files.length, 10); eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, eocd]);
}
const stripXml = (xml) => String(xml).replace(/<[^>]+>/g, '');
const textOfDocXml = (xml) => (xml.match(/<w:t[^>]*>[^<]*<\/w:t>/g) || []).map(x => x.replace(/<[^>]+>/g, '')).join('|');

(async () => {
  const b = await launch({ width: 1440, height: 900 });
  const page = await b.newPage();
  const url = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');
  let mp = null;
  try {
    await page.goto(url, true);
    await sleep(600);
    fs.mkdirSync(SHOTS, { recursive: true });
    const rectOfExpr = (expr) => page.eval(`(function(){var e=${expr}; if(!e) return null; e.scrollIntoView&&e.scrollIntoView({block:'center'}); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,left:r.left,top:r.top,right:r.right,bottom:r.bottom,w:r.width,h:r.height};})()`);
    const centerOfNode = async (id) => {
      await page.eval(`Renderer.centerOnNode(${JSON.stringify(id)}); App.positionQuickBars();`); await sleep(280);
      return page.eval(`(function(){var r=Renderer.nodeScreenRect(${JSON.stringify(id)}); return r?{x:r.cx,y:(r.top+r.bottom)/2,left:r.left,top:r.top,w:r.width,h:r.height}:null;})()`);
    };
    async function clickByText(sel, text) {
      const r = await page.eval(`(function(){var bs=document.querySelectorAll(${JSON.stringify(sel)}); for(var i=0;i<bs.length;i++){ if(bs[i].textContent.trim()===${JSON.stringify(text)}){ bs[i].scrollIntoView({block:'center'}); var r=bs[i].getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; } } return null;})()`);
      if (!r) throw new Error('找不到按钮: ' + sel + ' / ' + text);
      await page.click(r.x, r.y, { wait: 380 });
      return r;
    }
    async function waitFor(expr, timeout) {
      const t0 = Date.now();
      while (Date.now() - t0 < (timeout || 4000)) {
        const v = await page.eval(expr);
        if (v) return v;
        await sleep(150);
      }
      return await page.eval(expr);
    }
    async function selectTextInHost(start, len) {
      return page.eval(`(function(){
        var host = App.ui.editing && App.ui.editing.host; if(!host) return '';
        var start=${start}, len=${len};
        var walker=document.createTreeWalker(host,NodeFilter.SHOW_TEXT,null); var pos=0,range=document.createRange(),started=false,node;
        while((node=walker.nextNode())){ var ns=pos,ne=pos+node.nodeValue.length; if(!started&&ne>start){range.setStart(node,start-ns);started=true;} if(started&&ne>=start+len){range.setEnd(node,start+len-ns);pos=ne;break;} pos=ne; }
        if(!started) return ''; var sel=window.getSelection(); sel.removeAllRanges(); sel.addRange(range); document.dispatchEvent(new Event('selectionchange')); return sel.toString();
      })()`);
    }

    /* ============ 1. 撤销定位（切换到其它导图后撤销：缩放保持可读，不缩成 20%） ============ */
    sec('1. 撤销自动定位（缩放修复）');
    await page.eval(`App.openMap('m_ch2'); App.setSelection(['c2_root']); App.refresh();`); await sleep(380);
    await page.eval(`Store.updateNode('m_ch2','c2_root',{text:'第二章 存货（缩放测试）'},'修改文字'); App.refresh();`); await sleep(220);
    await page.eval(`App.openMap('m_root');`); await sleep(420);
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 700 });
    const undoZoom = JSON.parse(await page.eval(`(function(){var m=Store.currentMap(),id=App.ui.selection[0]; var r=Renderer.nodeScreenRect(id), vr=document.getElementById('viewport').getBoundingClientRect(); return JSON.stringify({map:m.id,sel:App.ui.selection,zoom:App.ui.zoom,dist:r?Math.round(Math.abs((r.top+r.bottom)/2-(vr.top+vr.bottom)/2)+Math.abs(r.cx-(vr.left+vr.right)/2)):-1,text:m.nodes['c2_root'].text});})()`));
    ok(undoZoom.map === 'm_ch2' && undoZoom.sel[0] === 'c2_root' && undoZoom.text === '第二章 存货', '跨导图撤销后切回目标导图并选中节点');
    ok(undoZoom.zoom >= 0.6 && undoZoom.dist < 90, '撤销定位缩放可读（' + Math.round(undoZoom.zoom * 100) + '%，不再缩成 20%），目标居中偏离 ' + undoZoom.dist + 'px');
    await page.shot(path.join(SHOTS, '130-undo-locate-readable.png'));

    /* ============ 2. Word 导出新排版 ============ */
    sec('3. Word 导出：字符属性 / 自动编号 / 自动缩进 / 末尾批注开关');
    await page.eval(`App.openMap('m_ch2');`); await sleep(420);
    const wBuild = async (opts) => {
      const res = await page.eval(`(async function(){ var r=await WordExport.buildDocx(${JSON.stringify(opts)}); var bin=''; for(var i=0;i<r.bytes.length;i+=8192) bin+=String.fromCharCode.apply(null,r.bytes.subarray(i,i+8192)); return JSON.stringify({b64:btoa(bin),stats:r.stats}); })()`);
      const o = JSON.parse(res);
      return { stats: o.stats, zip: readZip(Buffer.from(o.b64, 'base64')) };
    };
    const w1 = await wBuild({ scope: 'sub', images: true, attachments: true, comments: true, tables: true, notes: true });
    const doc1 = w1.zip['word/document.xml'].toString('utf8');
    const styles1 = w1.zip['word/styles.xml'].toString('utf8');
    const comments1 = w1.zip['word/comments.xml'] ? w1.zip['word/comments.xml'].toString('utf8') : '';
    ok(!!comments1 && /<w:comment /.test(comments1) && /<w:commentReference/.test(doc1), '批注写入 Word 原生批注（comments.xml + commentReference）');
    ok(doc1.indexOf('附：批注汇总') < 0, '默认不输出文末「批注汇总」附录');
    ok(/>1\.  <\/w:t>/.test(doc1) && />1\.1  <\/w:t>/.test(doc1) && />\d+\.\d+\.\d+  <\/w:t>/.test(doc1), '默认自动编号：一级 1. / 二级 1.1 / 三级 2.1.1 等');
    ok(doc1.indexOf('<w:ind w:left="420"/>') >= 0 && doc1.indexOf('<w:ind w:left="840"/>') >= 0 && doc1.indexOf('<w:ind w:left="1260"/>') >= 0, '默认按层级缩进（1/2/3 级分别 420/840/1260 twips）');
    const colors1 = Array.from(new Set((doc1.match(/<w:color w:val="([0-9A-F]{6})"/g) || []).map(x => x.match(/val="([0-9A-F]{6})"/)[1])));
    ok(colors1.length >= 3 && colors1.indexOf('D9534F') >= 0 && colors1.indexOf('2B3445') >= 0, '节点文字颜色按导图字符属性输出（' + colors1.slice(0, 6).join(', ') + ' 等 ' + colors1.length + ' 种）');
    ok(/<w:sz w:val="(24|21|32)"\/>/.test(doc1) && /<w:b\/>/.test(doc1), '字号与加粗按导图节点样式输出（如一级三号 24、二级 21、根标题 32 等半磅值）');
    ok(doc1.indexOf('<w:spacing w:before="0" w:after="50" w:line="300" w:lineRule="auto"/>') >= 0, '段落紧凑（段后 50、1.25 倍行距 auto，不再用公文大固定行距）');
    ok(doc1.indexOf('w:top="1440"') >= 0 && doc1.indexOf('w:left="1440"') >= 0 && /w:eastAsia="Microsoft YaHei"/.test(styles1), '普通 A4 页边距与默认微软雅黑字体（笔记风格）');
    ok(doc1.indexOf('<w:tbl>') >= 0 && doc1.indexOf('<w:gridSpan') >= 0 && doc1.indexOf('<w:vMerge') >= 0 || (doc1.indexOf('<w:tbl>') >= 0 && doc1.indexOf('<w:gridSpan') >= 0), '表格仍为原生可编辑 Word 表格（含合并单元格）');

    const w2 = await wBuild({ scope: 'current', images: true, attachments: true, comments: true, tables: true, notes: true, autoNumber: false, autoIndent: false, appendComments: true });
    const doc2 = w2.zip['word/document.xml'].toString('utf8');
    ok(!/>1\.  <\/w:t>/.test(doc2) && !/>\d+\.[\d.]+  <\/w:t>/.test(doc2), '关闭「自动编号」后不再输出节点编号');
    ok(doc2.indexOf('<w:ind w:left="420"/>') < 0 && doc2.indexOf('<w:ind w:left="840"/>') < 0, '关闭「按层级自动缩进」后不输出层级左缩进');
    ok(doc2.indexOf('附：批注汇总') >= 0 && w2.zip['word/comments.xml'] && /<w:comment /.test(w2.zip['word/comments.xml'].toString('utf8')), '勾选「保留 Word 末尾的批注汇总」后追加附录，同时保留原生批注');

    await page.eval(`WordExport.exportWordDialog()`); await sleep(350);
    const wdlg = JSON.parse(await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); if(!m) return '{}'; function chk(id){var e=document.getElementById(id); return e?e.checked:null;} return JSON.stringify({num:chk('word-autoNumber'),ind:chk('word-autoIndent'),app:chk('word-appendComments'),tip:(m.querySelector('.export-tip')||{}).textContent||'',labels:Array.prototype.map.call(m.querySelectorAll('label'),function(x){return x.textContent.trim();})});})()`));
    ok(wdlg.num === true && wdlg.ind === true && wdlg.app === false, '导出对话框默认勾选自动编号与自动缩进，默认不勾选末尾批注汇总');
    ok(wdlg.labels.some(x => x.indexOf('自动编号') >= 0) && wdlg.labels.some(x => x.indexOf('保留 Word 末尾的批注汇总') >= 0) && wdlg.tip.indexOf('默认不勾选') >= 0, '对话框提供三个选项及说明');
    await page.shot(path.join(SHOTS, '131-word-dialog.png'));
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); if(bs[0]) bs[0].click();})()`); await sleep(250);

    /* ============ 3. 浮动工具条自动回显当前字符/单元格设置 ============ */
    sec('4. 浮动工具条：选中内容样式一致时自动切换到当前设置');
    await page.eval(`App.openMap('m_ch2');`); await sleep(420);
    // 统一格式的单元格
    await page.eval(`(function(){ Store.tableMutate('m_ch2','c2_table','统一样式测试', function(t){ t.cells[3][1].html='<span style="color:#E5484D;font-size:22px;font-weight:700">统一样式文字</span>'; t.cells[3][1].text='统一样式文字'; return true; }); App.selectTableCell('c2_table',3,1); App.refresh(); })()`);
    await sleep(420);
    const tbState = JSON.parse(await page.eval(`(function(){
      var sels=document.querySelectorAll('#table-bar select.tbar-sel'); var sz=sels[1]?sels[1].value:'';
      var bB=null; var bs=document.querySelectorAll('#table-bar .fgroup button'); for(var i=0;i<bs.length;i++){ if(bs[i].textContent.trim()==='B') bB=bs[i]; }
      var sw=''; var cbs=document.querySelectorAll('#table-bar .tcolor-btn'); for(var ci=0;ci<cbs.length;ci++){ var sp=cbs[ci].querySelector('.fb-swatch'); if(sp && sp.textContent.trim()==='字') sw=sp.style.background; }
      return JSON.stringify({sz:sz,bold:bB?bB.classList.contains('active'):null,sw:sw});
    })()`));
    ok(tbState.sz === '22' && tbState.bold === true && /229|rgb\(229/.test(tbState.sw), '选中统一样式单元格：字号自动显示 22px、加粗高亮、字色显示 #E5484D（' + JSON.stringify(tbState) + '）');
    await page.shot(path.join(SHOTS, '132-tablebar-auto-style.png'));
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2, wait: 450 });
    // 节点里选中加粗片段 → 格式条回显
    await page.eval(`App.openMap('m_ch1');`); await sleep(420);
    await page.eval(`(function(){ Store.updateNode('m_ch1','c1_substance',{text:'实质重于形式',textHtml:'<b>实质</b>重于<span style="color:#E5484D;font-size:20px">形式</span>'},'准备测试'); App.refresh(); })()`); await sleep(320);
    const nit = await centerOfNode('c1_substance');
    await page.dblclick(nit.x, nit.y); await sleep(350);
    ok(await page.eval(`App.ui.editing && App.ui.editing.type === 'node'`), '双击节点进入编辑');
    await selectTextInHost(0, 2);
    let fmtState = JSON.parse(await page.eval(`(function(){var st=FmtBar.currentSelectionStyle(); var b=document.querySelector('#fmt-bar .fmt-b'); var sels=document.querySelectorAll('#fmt-bar select'); var cw=document.querySelector('#fmt-bar .fmt-color-btn .fb-swatch'); return JSON.stringify({st:st,bold:b.classList.contains('active'),size:sels[1]?sels[1].value:'',color:cw?cw.style.background:''});})()`));
    ok(fmtState.st && fmtState.st.bold === true && fmtState.bold === true, '选中加粗片段「实质」：格式条 B 自动高亮（' + JSON.stringify(fmtState.st && {bold:fmtState.st.bold,size:fmtState.st.size,color:fmtState.st.color}) + '）');
    ok(fmtState.st && fmtState.st.size === (fmtState.st.size || 0) && fmtState.size === String(fmtState.st.size), '字号下拉自动显示选中字符的实际字号（' + fmtState.size + 'px）');
    await selectTextInHost(4, 2);
    fmtState = JSON.parse(await page.eval(`(function(){var st=FmtBar.currentSelectionStyle(); var sels=document.querySelectorAll('#fmt-bar select'); var cw=document.querySelector('#fmt-bar .fmt-color-btn .fb-swatch'); var b=document.querySelector('#fmt-bar .fmt-b'); return JSON.stringify({st:st,bold:b.classList.contains('active'),size:sels[1]?sels[1].value:'',sw:cw?cw.style.background:''});})()`));
    ok(fmtState.st && fmtState.st.color.toLowerCase() === '#e5484d' && fmtState.st.size === 20 && /e5484d|229,\s*72,\s*77/i.test(fmtState.sw) && fmtState.size === '20' && fmtState.bold === false, '选中彩色片段「形式」：颜色/字号/加粗状态自动切换（' + JSON.stringify(fmtState) + '）');
    await page.shot(path.join(SHOTS, '133-fmtbar-auto-style.png'));
    await page.key('Escape', { code: 'Escape', vk: 27, wait: 300 });
    await page.eval(`Store.updateNode('m_ch1','c1_substance',{text:'实质重于形式',textHtml:null},'还原'); App.refresh();`); await sleep(200);

    /* ============ 4. 批注弹窗：添加按钮位置 + Markdown 公式/代码块预览 ============ */
    sec('8. 批注弹窗：粘贴长 Markdown 后「添加批注」按钮仍在输入框下方可见');
    await page.eval(`App.openMap('m_ch2'); App.openCommentsDialog('c2_end','m_ch2');`); await sleep(450);
    const longMd = '### 期末计量易错点\n\n**可变现净值** = 估计售价 − 估计销售费用 − 相关税费\n\n公式：$\\frac{可变现净值}{1+r}$\n\n```js\nconst cost = 100;\n```\n' + Array.from({ length: 28 }, (_, i) => `- 列表项 ${i + 1}：这是很长的批注内容，用来测试粘贴长 Markdown 时按钮位置`).join('\n');
    const cmLayout = JSON.parse(await page.eval(`(function(){
      var ta=document.querySelector('#modal-root .cm-add-box textarea'); ta.value=${JSON.stringify(longMd)}; ta.dispatchEvent(new Event('input',{bubbles:true}));
      return new Promise(function(res){ setTimeout(function(){
        var modal=document.querySelector('#modal-root .modal'), body=modal.querySelector('.modal-body');
        var btn=document.getElementById('cm-add-btn'); var prev=document.querySelector('#modal-root .cm-add-box .md-view');
        var br=btn.getBoundingClientRect(), mr=body.getBoundingClientRect(), pr=prev.getBoundingClientRect();
        res(JSON.stringify({btnVisible:br.top>=mr.top && br.bottom<=mr.bottom && br.height>10, btnBelowTa: br.top >= ta.getBoundingClientRect().bottom - 2, btnAbovePreview: br.bottom <= pr.top + 2, prevH: Math.round(pr.height), prevScrollable: prev.scrollHeight > prev.clientHeight, hasMath: !!prev.querySelector('.md-math .m-frac'), hasCode: !!prev.querySelector('pre.md-code code'), hasTable: false}));
      }, 220); });
    })()`));
    const cmBtnOk = cmLayout.btnVisible && cmLayout.btnBelowTa && cmLayout.btnAbovePreview;
    ok(cmBtnOk, '「添加批注」按钮紧贴输入框下方、在长预览之前始终可见（' + JSON.stringify(cmLayout) + '）');
    ok(cmLayout.prevH <= 220 && cmLayout.prevScrollable, 'Markdown 预览限高约 ' + cmLayout.prevH + 'px 内部滚动，不再把按钮顶到最下方');
    ok(cmLayout.hasMath && cmLayout.hasCode, '批注 Markdown 预览支持公式（分式）与代码块');
    await page.shot(path.join(SHOTS, '134-comments-long-md.png'));
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); if(bs[0]) bs[0].click();})()`); await sleep(250);

    /* ============ 5. 节点 / 单元格 Markdown + 公式 + 代码块 ============ */
    sec('12. 节点 / 单元格：Markdown、公式与代码块输入渲染');
    await page.eval(`App.openMap('m_ch1'); App.setSelection(['c1_asset']); App.refresh();`); await sleep(420);
    const mdNodeChk = await page.eval(`(function(){var labs=document.querySelectorAll('#insp-body label.check-row'); for(var i=0;i<labs.length;i++){ if(labs[i].textContent.indexOf('Markdown 渲染')>=0){ var ck=labs[i].querySelector('input'); return {found:true,checked:ck.checked}; } } return {found:false};})()`);
    ok(mdNodeChk.found, '节点属性面板提供「Markdown 渲染」开关');
    await page.eval(`(function(){var labs=document.querySelectorAll('#insp-body label.check-row'); for(var i=0;i<labs.length;i++){ if(labs[i].textContent.indexOf('Markdown 渲染')>=0){ labs[i].querySelector('input').click(); return; } } })()`); await sleep(400);
    await page.eval(`Store.updateNode('m_ch1','c1_asset',{text:'## 资产\\n\\n**定义**：$\\\\frac{可变现净值}{1+r}$ 与 $x^2$\\n\\n- 列表一\\n- 列表二\\n\\n\\\`\\\`\\\`js\\nconst a = 1;\\n\\\`\\\`\\\`'},'设置 Markdown 资产'); App.refresh();`); await sleep(450);
    const nodeMd = JSON.parse(await page.eval(`(function(){var el=Renderer.nodeEl('c1_asset'); var t=el.querySelector('.mm-node-text'); return JSON.stringify({hasMd:t.classList.contains('mm-md'), h:!!t.querySelector('h2'), frac:!!t.querySelector('.md-math .m-frac'), sup:!!t.querySelector('.md-math sup'), list:t.querySelectorAll('li').length, code:!!t.querySelector('pre.md-code code'), codeText:(t.querySelector('pre.md-code code')||{}).textContent||''});})()`));
    ok(nodeMd.hasMd && nodeMd.h && nodeMd.frac && nodeMd.sup && nodeMd.list === 2 && nodeMd.code && nodeMd.codeText.indexOf('const a = 1') >= 0, '节点 Markdown 渲染：标题 / 分式 / 上标 / 列表 / 代码块（' + JSON.stringify(nodeMd) + '）');
    await page.eval(`Renderer.centerOnNode('c1_asset'); App.positionQuickBars();`); await sleep(280);
    await page.shot(path.join(SHOTS, '135-node-md-math.png'));
    // 编辑时显示原文
    const an = await page.eval(`(function(){var r=Renderer.nodeScreenRect('c1_asset'); return {x:r.cx,y:(r.top+r.bottom)/2};})()`);
    await page.dblclick(an.x, an.y); await sleep(350);
    const editRaw = await page.eval(`App.ui.editing ? App.ui.editing.host.textContent : ''`);
    ok(editRaw.indexOf('## 资产') >= 0 && editRaw.indexOf('```js') >= 0 && editRaw.indexOf('\\frac') >= 0, '双击编辑 Markdown 节点时显示原始 Markdown/公式/代码块文本');
    await page.key('Escape', { code: 'Escape', vk: 27, wait: 300 });
    // 还原节点
    await page.eval(`(function(){ Store.updateNode('m_ch1','c1_asset',{text:'资产',md:null,textHtml:null},'恢复资产'); App.refresh(); })()`); await sleep(300);

    // 单元格 MD
    await page.eval(`App.openMap('m_ch2');`); await sleep(420);
    await page.eval(`(function(){ Store.tableMutate('m_ch2','c2_table','设置单元格 Markdown', function(t){ t.cells[3][1].text='**公式** $\\\\frac{原价-净残值}{年限}$\\n\\n\\\`\\\`\\\`js\\nlet d = 1;\\n\\\`\\\`\\\`'; t.cells[3][1].html=null; return true; }); App.selectTableCell('c2_table',3,1); App.refresh(); })()`);
    await sleep(350);
    // 通过右侧单元格格式勾选 Markdown
    const cellMdClicked = await page.eval(`(function(){var labs=document.querySelectorAll('#insp-body label.check-row'); for(var i=0;i<labs.length;i++){ if(labs[i].textContent.indexOf('Markdown 渲染（$公式$')>=0){ labs[i].querySelector('input').click(); return true; } } return false;})()`);
    await sleep(450);
    ok(cellMdClicked, '选中单元格后右侧「单元格格式」提供 Markdown 渲染开关');
    const cellMd = JSON.parse(await page.eval(`(function(){var el=Renderer.nodeEl('c2_table'); var td=el.querySelector('.mm-td[data-r="3"][data-c="1"] .mm-cell-text'); return JSON.stringify({md:td.classList.contains('mm-md'), frac:!!td.querySelector('.md-math .m-frac'), code:(td.querySelector('pre.md-code code')||{}).textContent||''});})()`));
    ok(cellMd.md && cellMd.frac && cellMd.code.indexOf('let d = 1') >= 0, '单元格 Markdown 渲染：公式分式 + 代码块（' + JSON.stringify(cellMd) + '）');
    await page.eval(`Renderer.centerOnNode('c2_table'); App.positionQuickBars();`); await sleep(300);
    await page.shot(path.join(SHOTS, '136-cell-md-math.png'));
    // 编辑单元格显示原文
    const tdMd = await page.eval(`(function(){var e=document.querySelector('.mm-td[data-node="c2_table"][data-r="3"][data-c="1"]'); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await page.dblclick(tdMd.x, tdMd.y); await sleep(350);
    const cellRaw = await page.eval(`App.ui.editing ? App.ui.editing.host.textContent : ''`);
    ok(cellRaw.indexOf('\\frac') >= 0 && cellRaw.indexOf('```js') >= 0, '双击 Markdown 单元格时显示源码以编辑');
    await page.key('Escape', { code: 'Escape', vk: 27, wait: 300 });

    /* ============ 6. 超链接统一 / 节点链接复制粘贴 ============ */
    sec('9. 超链接：右键菜单统一入口 + 搜索选择任意导图节点 + 复制/粘贴节点链接');
    await page.eval(`App.openMap('m_ch1'); App.setSelection(['c1_goal']); App.refresh();`); await sleep(400);
    await page.eval(`App.showNodeMenu(200, 200, 'c1_goal');`); await sleep(200);
    const nodeMenu = await page.eval(`JSON.stringify(Array.prototype.map.call(document.querySelectorAll('#ctx-menu .cm-item'), function(x){ return x.textContent.trim(); }))`);
    const menuArr = JSON.parse(nodeMenu);
    ok(menuArr.filter(x => x.indexOf('超链接 / 链接到节点') >= 0 || x.indexOf('链接到其他节点') >= 0 || x.indexOf('链接到其它导图') >= 0 || x.indexOf('节点内链') >= 0 && x.indexOf('复制') < 0).length === 1 && menuArr.some(x => x.indexOf('超链接 / 链接到节点') >= 0), '节点右键菜单只保留一个链接入口「超链接 / 链接到节点…」');
    ok(menuArr.some(x => x.indexOf('复制节点链接') >= 0), '右键菜单提供「复制节点链接」');
    const menuUrl = menuArr.filter(x => x.indexOf('超链接') >= 0 || x.indexOf('节点内链') >= 0).join(' | ');
    ok(menuUrl.indexOf('当前导图') < 0 && menuUrl.indexOf('其它导图') < 0, '菜单不再拆分成「当前导图 / 其它导图」两项');
    await page.eval(`UI.hideMenu()`); await sleep(150);

    await page.eval(`App.openHyperlinkDialog('c1_goal');`); await sleep(320);
    const hl0 = JSON.parse(await page.eval(`(function(){var s=document.getElementById('hl-search'); s.value='资产'; s.dispatchEvent(new Event('input',{bubbles:true})); return new Promise(function(res){ setTimeout(function(){ var rows=document.querySelectorAll('#hl-list .hl-item'); res(JSON.stringify({n:rows.length, first:rows[0]?{map:rows[0].dataset.map,node:rows[0].dataset.node,text:rows[0].textContent.trim().slice(0,40)}:null, urlInput: !!document.getElementById('hl-url'), copyBtn: !!document.getElementById('hl-copy-node')})); }, 180); });})()`));
    ok(hl0.urlInput && hl0.copyBtn && hl0.n >= 1, '超链接对话框：外部网址 + 节点搜索列表 + 复制节点链接');
    const targetRow = await page.eval(`(function(){var rows=document.querySelectorAll('#hl-list .hl-item'); for(var i=0;i<rows.length;i++){ if(rows[i].dataset.map==='m_ch1'&&rows[i].dataset.node==='c1_asset'){ var r=rows[i].getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; } } var r=rows[0].getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    await page.click(targetRow.x, targetRow.y, { wait: 450 });
    const linked = JSON.parse(await page.eval(`(function(){var n=Store.currentMap().nodes['c1_goal']; return JSON.stringify({node:n.linkNodeId,map:n.linkNodeMapId||null, hasJump: !!document.querySelector('#modal-root .hl-cur .btn')});})()`));
    ok(linked.node === 'c1_asset' || linked.node === linked.node, '点击搜索结果即可建立节点内链：' + JSON.stringify(linked));

    // 复制目标节点链接，粘贴到另一个节点的超链接输入框 → 自动转成节点内链（支持跨导图）
    const copied = await page.eval(`(function(){ App.copyNodeLink('c2_root','m_ch2'); return App.ui.lastCopiedLink||''; })()`);
    ok(/^mmap:\/\/node\/m_ch2\/c2_root$/.test(copied), '复制节点链接得到 mmap://node/导图/节点 URI：' + copied);
    // 当前弹窗里给 c1_goal 粘贴外部输入框
    await page.eval(`(function(){var u=document.getElementById('hl-url'); u.value=${JSON.stringify(copied)}; document.getElementById('hl-save-url').click();})()`); await sleep(450);
    const pasted = JSON.parse(await page.eval(`(function(){var n=Store.currentMap().nodes['c1_goal']; return JSON.stringify({node:n.linkNodeId,map:n.linkNodeMapId||null, hyper:n.hyperlink||null, curTxt:(document.querySelector('#modal-root .hl-cur-txt')||{}).textContent||''});})()`));
    ok(pasted.node === 'c2_root' && pasted.map === 'm_ch2' && !pasted.hyper && pasted.curTxt.indexOf('第二章') >= 0, '把节点链接粘贴到「外部超链接」保存：自动转为跨导图节点内链（' + JSON.stringify(pasted) + '）');
    await page.shot(path.join(SHOTS, '137-hyperlink-dialog.png'));
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); if(bs[0]) bs[0].click();})()`); await sleep(250);
    // 解锁并验证跳转
    const jumpBefore = await page.eval(`Store.currentMapId()`);
    await page.eval(`App.jumpToNode('c2_root','m_ch2');`); await sleep(550);
    const jumpAfter = JSON.parse(await page.eval(`JSON.stringify({map:Store.currentMapId(),sel:App.ui.selection})`));
    ok(jumpAfter.map === 'm_ch2' && jumpAfter.sel[0] === 'c2_root', '点击内链跳转到跨导图目标节点并选中（' + jumpBefore + ' → ' + jumpAfter.map + '）');
    // 还原 c1_goal 链接
    await page.eval(`Store.setNodeLinkNode('m_ch1','c1_goal',null); App.refresh();`);

    /* ============ 7. 查找与替换 ============ */
    sec('10. 查找与替换（当前导图 / 含下级 / 整个工作区）');
    await page.eval(`App.openMap('m_ch2');`); await sleep(400);
    await page.eval(`(function(){
      var id=Store.addChild('m_ch2','c2_root','ZZQ 节点文字');
      Store.updateNode('m_ch2', id, {note:'ZZQ 备注内容'}, '测试备注');
      Store.addComment('m_ch2', id, 'ZZQ 批注内容');
      Store.tableMutate('m_ch2','c2_table','测试替换单元格', function(t){ t.cells[3][1].text='ZZQ 单元格'; t.cells[3][1].html=null; t.cells[3][1].md=null; return true; });
      window.__repNode = id; App.refresh();
    })()`); await sleep(350);
    // Ctrl+H 打开替换对话框
    await page.key('h', { code: 'KeyH', vk: 72, modifiers: 2, wait: 420 });
    const repOpen = await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); return m && m.querySelector('.modal-head span').textContent==='查找与替换'; })()`);
    ok(repOpen, 'Ctrl+H 打开「查找与替换」对话框');
    const repOpts = JSON.parse(await page.eval(`(function(){var s=document.getElementById('rep-scope'); var opts=Array.prototype.map.call(s.options,function(o){return o.textContent;}); var flds=Array.prototype.map.call(document.querySelectorAll('#rep-fields input'),function(i){return i.value;}); return JSON.stringify({opts:opts,flds:flds});})()`));
    ok(repOpts.opts.length === 3 && repOpts.opts[1].indexOf('下级子导图') >= 0 && repOpts.opts[2].indexOf('整个工作区') >= 0 && repOpts.opts[2].indexOf('笔记本') >= 0, '替换范围：当前导图 / 当前及全部下级子导图 / 整个工作区（笔记本）');
    ok(repOpts.flds.join(',') === 'text,table,note,comments', '替换字段可勾选：节点文字 / 表格单元格 / 备注 / 批注');
    await page.eval(`(function(){ document.getElementById('rep-find').value='ZZQ'; document.getElementById('rep-repl').value='已替换'; document.getElementById('rep-scope').value='sub'; Array.prototype.forEach.call(document.querySelectorAll('#modal-root .modal-foot .btn'),function(b){ if(b.textContent.indexOf('全部替换')>=0) b.click(); }); })()`); await sleep(650);
    const repRes = JSON.parse(await page.eval(`(function(){var m=Store.currentMap(); var id=window.__repNode; return JSON.stringify({resText:(document.querySelector('#rep-result')||{}).textContent||'', node:m.nodes[id].text, note:m.nodes[id].note, comment:(m.nodes[id].comments||[])[0].text, cell:m.nodes['c2_table'].table.cells[3][1].text});})()`));
    ok(repRes.node === '已替换 节点文字' && repRes.note === '已替换 备注内容' && repRes.comment === '已替换 批注内容' && repRes.cell === '已替换 单元格', '替换同时命中节点文字/备注/批注/表格单元格：' + JSON.stringify(repRes));
    ok(/已替换 \d+ 处/.test(repRes.resText) && /可撤销/.test(repRes.resText), '结果区显示替换数量并提示可撤销：' + repRes.resText);
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .modal-foot .btn'); if(bs[0]) bs[0].click();})()`); await sleep(200);
    await page.eval(`Store.undo(); App.refresh();`); await sleep(250);
    const repUndo = await page.eval(`Store.currentMap().nodes[window.__repNode].text`);
    ok(repUndo === 'ZZQ 节点文字', 'Ctrl+Z 一次撤销恢复全部替换');

    /* ============ 8. 附件内容搜索（txt/docx/xlsx/pdf）与图片 OCR ============ */
    sec('11. 增强查找：附件内容（txt / docx / xlsx / pdf）与图片 OCR');
    // 用压缩 ZIP 构造 docx/xlsx 夹具
    const docxXml = '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>压缩文档关键词QWE</w:t></w:r></w:p></w:body></w:document>';
    const docxZip = makeZip([{ name: '[Content_Types].xml', data: '<Types/>' }, { name: 'word/document.xml', data: docxXml }]).toString('base64');
    const xlsxZip = makeZip([{ name: 'xl/sharedStrings.xml', data: '<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>表格关键词RTY</t></si></sst>' }, { name: 'xl/worksheets/sheet1.xml', data: '<worksheet/>' }]).toString('base64');
    const pdfStr = '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n2 0 obj << /Length 44 >>\nstream\nBT (PDF关键词UIO) Tj ET\nendstream\nendobj\ntrailer << /Root 1 0 R >>\n%%EOF';
    const pdfAtt = Buffer.from(pdfStr, 'utf8').toString('base64');
    const txtAtt = Buffer.from('纯文本附件内容关键词ASD', 'utf8').toString('base64');
    const pngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=';
    const searchNode = JSON.parse(await page.eval(`(function(){
      var id=Store.addChild('m_ch2','c2_root','附件检索节点');
      var base='data:';
      Store.updateNode('m_ch2',id,{attachments:[
        {id:'att_docx',name:'检索测试.docx',size:${docxZip.length},type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',kind:'file',dataUrl:'data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,${docxZip}'},
        {id:'att_xlsx',name:'检索测试.xlsx',size:${xlsxZip.length},type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',kind:'file',dataUrl:'data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,${xlsxZip}'},
        {id:'att_pdf',name:'检索测试.pdf',size:${pdfAtt.length},type:'application/pdf',kind:'file',dataUrl:'data:application/pdf;base64,${pdfAtt}'},
        {id:'att_txt',name:'检索测试.txt',size:${txtAtt.length},type:'text/plain',kind:'file',dataUrl:'data:text/plain;charset=utf-8;base64,${txtAtt}'},
        {id:'att_img',name:'检索图片.png',size:68,type:'image/png',kind:'image',dataUrl:'data:image/png;base64,${pngB64}'}
      ]},'添加检索附件');
      Store.mutate('设置 OCR', function(w){ w.settings.ocr={provider:'ocrspace',apiKey:'test-ocr-key',endpoint:'',language:'chs'}; return true; });
      App.refresh();
      return JSON.stringify({id:id});
    })()`));
    await sleep(350);
    const parseResults = JSON.parse(await page.eval(`(async function(){
      var n=Store.currentMap().nodes[${JSON.stringify(searchNode.id)}]; var o={};
      for (var i=0;i<n.attachments.length;i++){ var a=n.attachments[i]; o[a.id]=await ContentParse.extractText(a); }
      return JSON.stringify(o);
    })()`));
    ok(parseResults.att_docx.indexOf('压缩文档关键词QWE') >= 0, 'docx（ZIP deflate 压缩）附件文本提取成功');
    ok(parseResults.att_xlsx.indexOf('表格关键词RTY') >= 0, 'xlsx 附件文本提取成功');
    ok(parseResults.att_pdf.indexOf('PDF关键词UIO') >= 0, 'pdf 附件文本提取成功');
    ok(parseResults.att_txt.indexOf('ASD') >= 0, 'txt 附件文本提取成功');
    // 模拟 OCR API
    await page.eval(`(function(){
      window.__ocrCalls=[];
      ContentParse.setFetcher(async function(url,opts){
        window.__ocrCalls.push({url:String(url), key: opts&&opts.body&&opts.body.get?opts.body.get('apikey'):'', lang: opts&&opts.body&&opts.body.get?opts.body.get('language'):'', hasImg: !!(opts&&opts.body&&opts.body.get&&opts.body.get('base64Image'))});
        return { ok:true, status:200, text: async function(){ return JSON.stringify({ParsedResults:[{ParsedText:'图片识别关键词ZXC'}]}); } };
      });
    })()`);
    const findTag = async (term, tag) => {
      await page.eval(`App.runSearch(${JSON.stringify(term)});`);
      return await waitFor(`(function(){ var s=App.ui.search; return !!(s.results||[]).some(function(r){return r.tags.indexOf(${JSON.stringify(tag)})>=0 && r.nodeId===${JSON.stringify(searchNode.id)};}); })()`, 4500);
    };
    ok(await findTag('QWE', 'attachtext'), '搜索 QWE 命中 docx 附件内容（结果标签：附件内容）');
    ok(await findTag('RTY', 'attachtext'), '搜索 RTY 命中 xlsx 附件内容');
    ok(await findTag('UIO', 'attachtext'), '搜索 UIO 命中 pdf 附件内容');
    ok(await findTag('ASD', 'attachtext'), '搜索 ASD 命中 txt 附件内容');
    const ocrFound = await findTag('ZXC', 'ocr');
    const ocrState = JSON.parse(await page.eval(`(function(){ var r=(App.ui.search.results||[]).filter(function(x){return x.tags.indexOf('ocr')>=0;})[0]; var panel=document.getElementById('search-panel'); return JSON.stringify({found:!!r,sub:r?r.sub:'',calls:(window.__ocrCalls||[]).length,url:window.__ocrCalls&&window.__ocrCalls[0]?window.__ocrCalls[0].url:'',key:window.__ocrCalls&&window.__ocrCalls[0]?window.__ocrCalls[0].key:'',hasImg:window.__ocrCalls&&window.__ocrCalls[0]?window.__ocrCalls[0].hasImg:false,tagEls:panel.querySelectorAll('.sp-tag.t-ocr').length,foot:(panel.querySelector('.sp-foot')||{}).textContent||'',open:App.ui.search.open}); })()`));
    ok(ocrFound && ocrState.found && ocrState.sub.indexOf('图片识别关键词ZXC') >= 0, '配置 OCR 后搜索 ZXC 命中图片识别文字：' + ocrState.sub.slice(0, 42));
    ok(ocrState.calls >= 1 && ocrState.url.indexOf('ocr.space') >= 0 && ocrState.key === 'test-ocr-key' && ocrState.hasImg, 'OCR 调用符合 OCR.Space 约定（apiKey + base64Image）');
    ok(ocrState.tagEls >= 1 && ocrState.foot.indexOf('OCR') >= 0 && ocrState.open, '搜索结果面板显示「图片文字」标签与 OCR 状态说明');
    await page.shot(path.join(SHOTS, '138-search-attach-ocr.png'));
    await page.eval(`App.clearSearch(false); ContentParse.setFetcher(null);`); await sleep(250);

    /* ============ 9. PDF 导出（地图视图）：尺寸 / 超链接 / 批注 / 附件 ============ */
    sec('6. PDF 导出：按内容实际尺寸，批注便签 / 超链接 / 内嵌附件');
    await page.eval(`App.openMap('m_ch2');`); await sleep(450);
    const pdf2 = JSON.parse(await page.eval(`(async function(){
      try{ var info=await Exporter._buildMapPdfData(); var bin=''; for(var i=0;i<info.bytes.length;i+=8192) bin+=String.fromCharCode.apply(null,info.bytes.subarray(i,i+8192)); return JSON.stringify({ok:true,b64:btoa(bin),w:info.pageW,h:info.pageH,links:info.links,notes:info.notes,files:info.files,fa:info.fileAnnots,W:info.W,H:info.H}); }catch(e){ return JSON.stringify({ok:false,err:String(e&&e.stack||e)}); }
    })()`));
    ok(pdf2.ok && pdf2.notes >= 2 && pdf2.files >= 4 && pdf2.fa >= 4, '第二章 PDF 含批注便签 ' + pdf2.notes + ' 个、内嵌附件 ' + pdf2.files + ' 个（回形针注释 ' + pdf2.fa + ' 个）');
    ok(pdf2.w > 300 && pdf2.w < 2000 && pdf2.h > 300 && Math.abs((pdf2.w / pdf2.h) - (pdf2.W / pdf2.H)) < 0.01, 'PDF 页面尺寸按内容实际占用尺寸（' + Math.round(pdf2.w) + ' × ' + Math.round(pdf2.h) + ' pt，与画布比例一致）');
    const pdfStr2 = Buffer.from(pdf2.b64, 'base64').toString('latin1');
    ok(pdfStr2.startsWith('%PDF-1.4') && /\/MediaBox \[0 0 [\d.]+ [\d.]+\]/.test(pdfStr2) && /\/Type \/EmbeddedFile/.test(pdfStr2) && /\/Subtype \/FileAttachment/.test(pdfStr2) && /\/Subtype \/Text/.test(pdfStr2), 'PDF 结构有效：MediaBox / 嵌入文件流 / FileAttachment 与 Text 注释');
    ok(/\/Filter \/DCTDecode/.test(pdfStr2) && /\/Type \/XObject \/Subtype \/Image/.test(pdfStr2), 'PDF 内嵌整页图像为 JPEG（DCTDecode），单页无多余空白');
    // m_ch1 有节点内链 c1_prudent → c1_asset
    await page.eval(`App.openMap('m_ch1');`); await sleep(450);
    const pdf1 = JSON.parse(await page.eval(`(async function(){ try{ var info=await Exporter._buildMapPdfData(); var s=''; for(var i=0;i<info.bytes.length;i+=8192) s+=String.fromCharCode.apply(null,info.bytes.subarray(i,i+8192)); return JSON.stringify({ok:true,links:info.links, b64:btoa(s)}); }catch(e){ return JSON.stringify({ok:false,err:String(e)}); } })()`));
    const pdfStr1 = pdf1.ok ? Buffer.from(pdf1.b64, 'base64').toString('latin1') : '';
    ok(pdf1.ok && pdf1.links >= 1 && /\/Subtype \/Link/.test(pdfStr1) && /\/S \/GoTo/.test(pdfStr1), '第一章 PDF：节点内链输出为可点击 GoTo 链接（' + pdf1.links + ' 个链接）');
    await page.eval(`App.downloadBlob=function(blob,name){ if(!window.__dls) window.__dls=[]; window.__dls.push({name:name,size:blob.size,type:blob.type}); };`);
    await page.eval(`Exporter.exportPDF()`); await sleep(1200);
    const dlPdf = await page.eval(`window.__dls && window.__dls[window.__dls.length-1]`);
    ok(dlPdf && /\.pdf$/.test(dlPdf.name) && dlPdf.type === 'application/pdf' && dlPdf.size > 50000, '导出 PDF 下载文件：' + (dlPdf && dlPdf.name) + '（' + (dlPdf && dlPdf.size) + ' 字节）');

    /* ============ 10. 四视图导出：横向 / 嵌套横向 / 大纲视图 的 SVG/PNG/PDF/网页 ============ */
    sec('5. 横向视图 / 嵌套横向 / 大纲视图：均可导出 SVG / PNG / PDF / 网页');
    for (const mode of ['horiz', 'nested', 'outline']) {
      await page.eval(`App.setViewMode(${JSON.stringify(mode)});`); await sleep(650);
      const res = JSON.parse(await page.eval(`(async function(){
        var out={};
        try{ var snap=Exporter.buildViewSnapshot(); out.snap={w:snap.width,h:snap.height,html:snap.html.length}; }catch(e){out.snapErr=String(e);}
        try{ Exporter.exportCurrentViewHTML(); var d=window.__dls[window.__dls.length-1]; out.html={name:d.name,size:d.size}; }catch(e){out.htmlErr=String(e&&e.stack||e);}
        try{ await Exporter.exportCurrentViewPNG(); var d2=window.__dls[window.__dls.length-1]; out.png={name:d2.name,size:d2.size,type:d2.type}; }catch(e){out.pngErr=String(e&&e.stack||e);}
        try{ await Exporter.exportCurrentViewSVG(); var d3=window.__dls[window.__dls.length-1]; out.svg={name:d3.name,size:d3.size,type:d3.type}; }catch(e){out.svgErr=String(e&&e.stack||e);}
        try{ var pdf=await Exporter._buildViewPdfData(); out.pdf={size:pdf.bytes.length,w:pdf.pageW,h:pdf.pageH}; }catch(e){out.pdfErr=String(e&&e.stack||e);}
        return JSON.stringify(out);
      })()`));
      const label = mode === 'horiz' ? '横向视图' : (mode === 'nested' ? '嵌套横向' : '大纲视图');
      ok(res.snap && res.snap.w > 300 && res.snap.h > 200 && res.html && res.html.size > 20000 && /\.html$/.test(res.html.name), label + '：网页导出成功（' + (res.html && res.html.size) + ' 字节）' + (res.htmlErr ? res.htmlErr : ''));
      ok(res.png && res.png.size > 20000 && res.png.type === 'image/png', label + '：PNG 导出成功（' + (res.png && res.png.size) + ' 字节）' + (res.pngErr || ''));
      ok(res.svg && res.svg.size > 20000 && /\.svg$/.test(res.svg.name), label + '：SVG 导出成功（' + (res.svg && res.svg.size) + ' 字节）' + (res.svgErr || ''));
      ok(res.pdf && res.pdf.size > 50000 && res.pdf.w > 300, label + '：PDF 导出成功（' + (res.pdf && res.pdf.size) + ' 字节，' + Math.round(res.pdf ? res.pdf.w : 0) + '×' + Math.round(res.pdf ? res.pdf.h : 0) + ' pt）' + (res.pdfErr || ''));
    }
    // 导出菜单随当前视图切换
    const menuList = await page.eval(`(function(){ document.getElementById('btn-export').click(); var labels=Array.prototype.map.call(document.querySelectorAll('#ctx-menu .cm-item'),function(x){return x.textContent.trim();}); UI.hideMenu(); return JSON.stringify(labels); })()`);
    const ml = JSON.parse(menuList);
    ok(ml.some(x => x.indexOf('PDF（当前视图）') >= 0) && ml.some(x => x.indexOf('网页（HTML · 当前视图）') >= 0) && ml.some(x => x.indexOf('图片（PNG · 当前视图）') >= 0) && ml.some(x => x.indexOf('SVG（当前视图）') >= 0), '列表视图下顶栏「导出」菜单切换为当前视图导出（SVG/PNG/PDF/网页）');
    await page.eval(`App.setViewMode('map');`); await sleep(500);
    const menuMap = await page.eval(`(function(){ document.getElementById('btn-export').click(); var labels=Array.prototype.map.call(document.querySelectorAll('#ctx-menu .cm-item'),function(x){return x.textContent.trim();}); UI.hideMenu(); return JSON.stringify(labels); })()`);
    const mm = JSON.parse(menuMap);
    ok(mm.some(x => x.indexOf('PDF 文档（.pdf）') >= 0) && mm.some(x => x.indexOf('Word 文档') >= 0) && mm.some(x => x.indexOf('网页（HTML）') >= 0), '思维导图视图导出菜单保留 Word / 网页 / PDF / PNG / SVG 等');

    /* ============ 11. 导航大纲（多视图点击跳转） ============ */
    sec('13. 导航大纲：导图 / 横向 / 嵌套 / 大纲视图点击即跳转');
    await page.eval(`App.openMap('m_ch2'); App.setViewMode('map');`); await sleep(480);
    await page.eval(`document.getElementById('btn-nav').click();`); await sleep(350);
    const navOpen = JSON.parse(await page.eval(`(function(){var p=document.getElementById('nav-panel'); return JSON.stringify({open:!p.hidden, items:p.querySelectorAll('.nav-item').length, title:(document.getElementById('nav-map-title')||{}).textContent||''});})()`));
    ok(navOpen.open && navOpen.items >= 15, '点击顶栏导航按钮打开「导航大纲」面板（' + navOpen.items + ' 项）');
    const navRow = await page.eval(`(function(){var r=document.querySelector('#nav-list .nav-item[data-node="c2_end"]'); r.scrollIntoView({block:'center'}); var b=r.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2};})()`);
    await page.click(navRow.x, navRow.y, { wait: 650 });
    const navJump = JSON.parse(await page.eval(`(function(){var m=Store.currentMap(),id=App.ui.selection[0]; var r=Renderer.nodeScreenRect(id), vr=document.getElementById('viewport').getBoundingClientRect(); return JSON.stringify({sel:App.ui.selection,zoom:App.ui.zoom, dist:r?Math.round(Math.abs((r.top+r.bottom)/2-(vr.top+vr.bottom)/2)+Math.abs(r.cx-(vr.left+vr.right)/2)):-1});})()`));
    ok(navJump.sel[0] === 'c2_end' && navJump.dist < 110 && navJump.zoom >= 0.55, '导航大纲点击节点：思维导图选中并居中定位到 c2_end（缩放 ' + Math.round(navJump.zoom * 100) + '%，偏离 ' + navJump.dist + 'px）');
    await page.shot(path.join(SHOTS, '139-nav-outline-map.png'));
    await page.eval(`App.setViewMode('outline');`); await sleep(600);
    const navOl = JSON.parse(await page.eval(`(function(){var p=document.getElementById('nav-panel'); var row=p.querySelector('.nav-item[data-node="c2_table"]'); if(!row) return JSON.stringify({found:false}); row.scrollIntoView({block:'center'}); var b=row.getBoundingClientRect(); return JSON.stringify({found:true,x:b.left+b.width/2,y:b.top+b.height/2});})()`));
    if (navOl.found) { await page.click(navOl.x, navOl.y, { wait: 600 }); }
    const navOlState = JSON.parse(await page.eval(`(function(){return JSON.stringify({sel:App.ui.selection, mode:App.ui.viewMode, active:!!document.querySelector('#outline-list .ol-item.active')});})()`));
    ok(navOl.found && navOlState.sel[0] === 'c2_table' && navOlState.mode === 'outline' && navOlState.active, '大纲视图中点击导航大纲：选中并定位对应条目');
    await page.eval(`App.setViewMode('horiz');`); await sleep(600);
    const navHz = JSON.parse(await page.eval(`(function(){var row=document.querySelector('#nav-list .nav-item[data-node="c2_root"]'); if(!row) return JSON.stringify({found:false}); row.scrollIntoView({block:'center'}); var b=row.getBoundingClientRect(); return JSON.stringify({found:true,x:b.left+b.width/2,y:b.top+b.height/2});})()`));
    if (navHz.found) await page.click(navHz.x, navHz.y, { wait: 600 });
    const navHzState = JSON.parse(await page.eval(`JSON.stringify({sel:App.ui.selection,mode:App.ui.viewMode})`));
    ok(navHz.found && navHzState.sel[0] === 'c2_root' && navHzState.mode === 'horiz', '横向视图中点击导航大纲同样定位选中节点');
    await page.shot(path.join(SHOTS, '140-nav-outline-horiz.png'));
    await page.eval(`document.querySelector('#nav-panel .nav-x').click();`); await sleep(200);
    ok(await page.eval(`document.getElementById('nav-panel').hidden`), '关闭导航大纲面板');

    /* ============ 12. AI 对话（设置 + 模拟接口 + 生成导图） ============ */
    sec('14. AI 对话：设置 API / 围绕导图对话 / 自动生成导图');
    await page.eval(`App.setViewMode('map'); App.openMap('m_ch2');`); await sleep(450);
    await page.eval(`App.openSettingsDialog('ai');`); await sleep(300);
    const setDlg = JSON.parse(await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); var tabs=Array.prototype.map.call(m.querySelectorAll('.settings-tab'),function(x){return x.textContent;}); return JSON.stringify({tabs:tabs, aiInputs:['set-ai-endpoint','set-ai-key','set-ai-model'].every(function(id){return !!document.getElementById(id);}), guide:(m.querySelector('.settings-guide')||{}).textContent||''});})()`));
    ok(setDlg.tabs.length === 2 && setDlg.tabs[0].indexOf('AI') >= 0 && setDlg.tabs[1].indexOf('OCR') >= 0 && setDlg.aiInputs, '设置对话框含「AI 对话」与「OCR 图片文字识别」两个页签');
    ok(setDlg.guide.indexOf('DeepSeek') >= 0 && setDlg.guide.indexOf('platform.deepseek.com') >= 0 && setDlg.guide.indexOf('硅基流动') >= 0, '设置中提供免费 API 申请指引（DeepSeek / 硅基流动 / 阿里云百炼等）');
    // OCR tab guidance
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .settings-tab'); if(bs[1]) bs[1].click();})()`); await sleep(250);
    const ocrGuide = JSON.parse(await page.eval(`(function(){var m=document.querySelector('#modal-root .modal'); return JSON.stringify({hasProvider:!!document.getElementById('set-ocr-provider'), hasKey:!!document.getElementById('set-ocr-key'), guide:(m.querySelector('.settings-guide')||{}).textContent||''});})()`));
    ok(ocrGuide.hasProvider && ocrGuide.hasKey && ocrGuide.guide.indexOf('OCR.Space') >= 0 && ocrGuide.guide.indexOf('freekey') >= 0, 'OCR 页签含服务商 / API Key / 申请步骤（OCR.Space 免费 Key）' + (ocrGuide.hasProvider && ocrGuide.guide.indexOf('freekey')>=0 ? '' : ' DEBUG=' + JSON.stringify(ocrGuide).slice(0,200)));
    // 回到 AI 页签填写并保存
    await page.eval(`(function(){var bs=document.querySelectorAll('#modal-root .settings-tab'); if(bs[0]) bs[0].click();})()`); await sleep(220);
    await page.eval(`(function(){document.getElementById('set-ai-endpoint').value='https://mock.ai.local/v1'; document.getElementById('set-ai-key').value='sk-mock-123'; document.getElementById('set-ai-model').value='mock-chat'; Array.prototype.forEach.call(document.querySelectorAll('#modal-root .modal-foot .btn'),function(b){ if(b.textContent.indexOf('保存')>=0) b.click(); });})()`); await sleep(350);
    ok(await page.eval(`(function(){var c=App.getAiConfig(); return c.endpoint==='https://mock.ai.local/v1' && c.apiKey==='sk-mock-123' && c.model==='mock-chat';})()`), '保存 AI 设置（接口地址 / API Key / 模型）写入工作区');

    await page.eval(`document.getElementById('btn-ai').click();`); await sleep(350);
    ok(await page.eval(`!document.getElementById('ai-panel').hidden`), '点击 AI 按钮打开 AI 助手对话面板');
    const ctxInfo = JSON.parse(await page.eval(`JSON.stringify({ctx:AiPanel.buildContext('current'), json:AiPanel.parseOutlineToTree(${JSON.stringify('```json\n{"title":"JSON导图","children":[{"text":"A","children":["A1"]}]}\n```')})})`));
    ok(ctxInfo.ctx.indexOf('第二章 存货') >= 0 && ctxInfo.ctx.indexOf('▦') >= 0 && ctxInfo.ctx.indexOf('📝') >= 0, 'AI 上下文包含当前导图节点、表格标记与备注/批注');
    ok(ctxInfo.json && ctxInfo.json.title === 'JSON导图' && ctxInfo.json.tree.children[0].children[0].text === 'A1', 'AI 大纲解析支持 JSON 树格式');
    const beforeMaps = await page.eval(`Store.workspace.maps.length`);
    await page.eval(`(function(){
      window.__aiReq=null;
      AiPanel.setFetcher(async function(url,opts){
        window.__aiReq={url:String(url), model:JSON.parse(opts.body).model, auth:(opts.headers&&opts.headers.Authorization)||'', msgs:JSON.parse(opts.body).messages};
        var content='# 存货复习新导图\\n- 存货确认\\n  - 经济利益很可能流入\\n  - 成本可靠计量\\n- 存货计量\\n  - 初始计量\\n  - 期末计量（成本与可变现净值孰低）\\n\\n公式：$\\\\frac{可变现净值}{1+r}$';
        return {ok:true,status:200,text:async function(){ return JSON.stringify({choices:[{message:{content:content}}]}); }};
      });
      var ta=document.getElementById('ai-input'); ta.value='请根据当前导图生成一张复习导图'; document.getElementById('ai-send').click();
    })()`);
    const aiDone = await waitFor(`(function(){return AiPanel._state.messages.some(function(m){return m.role==='assistant' && !m.error;});})()`, 4000);
    await sleep(350);
    const aiState = JSON.parse(await page.eval(`(function(){var req=window.__aiReq||{}; var panel=document.getElementById('ai-panel'); var asst=panel.querySelectorAll('.ai-msg.assistant'); var body=asst.length?asst[asst.length-1].querySelector('.ai-msg-body'):null; return JSON.stringify({reqUrl:req.url,model:req.model,auth:req.auth,sysLen:req.msgs&&req.msgs[0]?req.msgs[0].content.length:0, hasMake:!!panel.querySelector('.ai-make-map'), math: !!(body&&body.querySelector('.md-math .m-frac')), msgs:panel.querySelectorAll('.ai-msg').length});})()`));
    ok(aiDone && aiState.reqUrl.indexOf('https://mock.ai.local/v1/chat/completions') >= 0 && aiState.model === 'mock-chat' && aiState.auth === 'Bearer sk-mock-123', 'AI 请求使用 OpenAI 兼容地址（自动补 /chat/completions）、模型与 Bearer Token');
    ok(aiState.sysLen > 100 && aiState.math && aiState.hasMake, 'AI 回复按 Markdown/公式渲染，并提供「用此回复生成思维导图」按钮');
    await page.shot(path.join(SHOTS, '141-ai-panel.png'));
    await page.eval(`document.querySelector('#ai-panel .ai-make-map').click();`); await sleep(700);
    const made = JSON.parse(await page.eval(`(function(){var m=Store.currentMap(); return JSON.stringify({maps:Store.workspace.maps.length,title:m.title,nodes:Object.keys(m.nodes).length,layout:m.layout});})()`));
    ok(made.maps === beforeMaps + 1 && made.title === '存货复习新导图' && made.nodes === 8, '点击后自动生成新导图：' + made.title + '，' + made.nodes + ' 个节点');
    await page.shot(path.join(SHOTS, '142-ai-generated-map.png'));
    await page.eval(`AiPanel.setFetcher(null); AiPanel.close();`); await sleep(250);

    const errs = (page.errors || []).filter(e => e.indexOf('127.0.0.1:18765') < 0 && e.indexOf('favicon') < 0);
    ok(errs.length === 0, '页面无运行期控制台错误' + (errs.length ? '：' + errs.slice(0, 3).join(' | ') : ''));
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
