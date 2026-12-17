/*!
 * 思图 · Word 导出 wordexport.js（零依赖 .docx 生成）
 * 特点：
 *  - 大纲层级：按节点深度使用 标题 1–9 + 大纲级别，Word 导航窗格 / 大纲视图可直接展开层级
 *  - 表格：原生 Word 表格（可继续编辑），保留合并单元格、底色、对齐、字体字号、加粗斜体下划线、单元格图片/附件
 *  - 图片：嵌入原始分辨率数据（不压缩），在文档中显示为小图标尺寸，可在 Word 中另存/放大查看原图
 *  - 附件：以 OLE Package 对象嵌入（word/embeddings/oleObjectN.bin），Word 中显示图标 + 文件名，双击即可用默认程序打开
 *  - 批注：写入 Word 原生批注（审阅 → 批注），Markdown 转换为带格式的批注文字；文末另附批注汇总
 *  - 备注、超链接、节点内链（Word 书签超链接）、下钻子导图引用
 */
var WordExport = (function () {
  'use strict';

  var NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  var NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  /* ============================== 基础编码工具 ============================== */
  function enc(s) { return new TextEncoder().encode(String(s == null ? '' : s)); }
  function escXml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c];
    });
  }
  function escAttr(s) { return escXml(s).replace(/\r?\n/g, ' '); }
  function b64ToBytes(b64) {
    var bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function dataUrlParts(dataUrl) {
    var m = /^data:([^,]*),([\s\S]*)$/.exec(String(dataUrl || ''));
    if (!m) return null;
    var meta = m[1] || '', body = m[2] || '';
    var mime = (meta.split(';')[0] || 'application/octet-stream').trim().toLowerCase();
    var isB64 = /;base64/i.test(meta);
    try {
      if (isB64) return { mime: mime, bytes: b64ToBytes(body) };
      return { mime: mime, bytes: enc(decodeURIComponent(body)) };
    } catch (e) { return null; }
  }
  function bytesToB64(u8) {
    var s = '', chunk = 0x8000;
    for (var i = 0; i < u8.length; i += chunk) s += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
    return btoa(s);
  }
  function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
  function u16(v) { return [v & 255, (v >>> 8) & 255]; }

  /* CRC32 */
  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(u8) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  /* ============================== ZIP（Store 方式，无需压缩库） ============================== */
  function makeZip(files) {
    var now = new Date();
    var dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((Math.floor(now.getSeconds() / 2)) & 31);
    var dosDate = (((now.getFullYear() - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);
    var parts = [], central = [], offset = 0;
    function pushBytes(arr, u8) { for (var i = 0; i < u8.length; i++) arr.push(u8[i]); }
    files.forEach(function (f) {
      var nameBytes = enc(f.name);
      var data = f.data instanceof Uint8Array ? f.data : enc(f.data);
      var crc = crc32(data);
      var lh = [];
      pushBytes(lh, u32(0x04034b50)); pushBytes(lh, u16(20)); pushBytes(lh, u16(0x0800)); pushBytes(lh, u16(0));
      pushBytes(lh, u16(dosTime)); pushBytes(lh, u16(dosDate)); pushBytes(lh, u32(crc));
      pushBytes(lh, u32(data.length)); pushBytes(lh, u32(data.length));
      pushBytes(lh, u16(nameBytes.length)); pushBytes(lh, u16(0));
      var lhBytes = new Uint8Array(lh);
      parts.push(lhBytes, nameBytes, data);
      var ch = [];
      pushBytes(ch, u32(0x02014b50)); pushBytes(ch, u16(20)); pushBytes(ch, u16(20)); pushBytes(ch, u16(0x0800)); pushBytes(ch, u16(0));
      pushBytes(ch, u16(dosTime)); pushBytes(ch, u16(dosDate)); pushBytes(ch, u32(crc));
      pushBytes(ch, u32(data.length)); pushBytes(ch, u32(data.length));
      pushBytes(ch, u16(nameBytes.length)); pushBytes(ch, u16(0)); pushBytes(ch, u16(0));
      pushBytes(ch, u16(0)); pushBytes(ch, u16(0)); pushBytes(ch, u32(0)); pushBytes(ch, u32(offset));
      var chBytes = new Uint8Array(ch);
      central.push(chBytes, nameBytes);
      offset += lhBytes.length + nameBytes.length + data.length;
    });
    var centralSize = 0;
    central.forEach(function (c) { centralSize += c.length; });
    var eocd = [];
    pushBytes(eocd, u32(0x06054b50)); pushBytes(eocd, u16(0)); pushBytes(eocd, u16(0));
    pushBytes(eocd, u16(files.length)); pushBytes(eocd, u16(files.length));
    pushBytes(eocd, u32(centralSize)); pushBytes(eocd, u32(offset)); pushBytes(eocd, u16(0));
    var all = parts.concat(central, [new Uint8Array(eocd)]);
    var total = 0;
    all.forEach(function (p) { total += p.length; });
    var out = new Uint8Array(total), pos = 0;
    all.forEach(function (p) { out.set(p, pos); pos += p.length; });
    return out;
  }

  /* ============================== OLE Package（CFB + CompObj + Ole10Native + ObjInfo） ============================== */
  /* 参考 Word 本机生成的 Package 嵌入对象结构：
     - \x01CompObj：声明对象类型为 Package（缺它时 Word 双击会报“用于创建此对象的程序是 Package……无法打开”）
     - \x01Ole10Native：parsed(Package2) 格式，主字段用 ASCII 安全文件名（兼容按系统 ANSI 解码的旧版实现），
       末尾追加 UTF-16LE 的 command2 / label2 / fileName2，供新版 Package 还原中文原文件名
     - \x03ObjInfo：固定 6 字节对象信息
     主字段若直接写 UTF-8 中文，在中文 Windows 上会被按 GBK 解码成非法路径而打不开，所以这里主字段只用 ASCII。 */
  var OLE_COMPOBJ = new Uint8Array([
    0x01, 0x00, 0xfe, 0xff, 0x03, 0x0a, 0x00, 0x00, 0xff, 0xff, 0xff, 0xff, 0x0c, 0x00, 0x03, 0x00,
    0x00, 0x00, 0x00, 0x00, 0xc0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46,
    0x0c, 0x00, 0x00, 0x00, 0x4f, 0x4c, 0x45, 0x20, 0x50, 0x61, 0x63, 0x6b, 0x61, 0x67, 0x65, 0x00,
    0x00, 0x00, 0x00, 0x00,
    0x08, 0x00, 0x00, 0x00, 0x50, 0x61, 0x63, 0x6b, 0x61, 0x67, 0x65, 0x00,
    0xf4, 0x39, 0xb2, 0x71, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00
  ]);
  var OLE_OBJINFO = new Uint8Array([0x40, 0x00, 0x03, 0x00, 0x01, 0x00]);
  function asciiSafeName(fileName) {
    var s = String(fileName || '');
    var dot = s.lastIndexOf('.');
    var ext = dot > 0 ? s.slice(dot + 1) : '';
    if (!/^[A-Za-z0-9]{1,8}$/.test(ext)) ext = '';
    var base = s.slice(0, dot > 0 ? dot : s.length).replace(/[^\x20-\x7E]/g, '').replace(/[\\/:*?"<>|]/g, '_').replace(/_+/g, '_').trim();
    if (!base || !/[A-Za-z0-9]/.test(base)) base = 'attachment';
    return base.slice(0, 40) + (ext ? '.' + ext : '');
  }
  function utf16leBytes(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) { var c = str.charCodeAt(i); out.push(c & 255, (c >>> 8) & 255); }
    return out;
  }
  function encAscii(s) {
    var b = [];
    for (var i = 0; i < s.length; i++) b.push(s.charCodeAt(i) & 0x7f);
    return b;
  }
  function makeOlePackage(fileBytes, fileName) {
    var orig = String(fileName || '附件');
    var asciiOnly = /^[\x20-\x7E]+$/.test(orig);
    var safe = asciiOnly ? orig : asciiSafeName(orig);
    var labelB = encAscii(safe), fileB = encAscii(safe), cmdB = encAscii(safe);
    // Ole10Native parsed 模式（Package2：末尾带 UTF-16 原始名称）
    var payload = [];
    payload.push(0x02, 0x00); // flags1 = 2
    labelB.forEach(function (b) { payload.push(b); }); payload.push(0);
    fileB.forEach(function (b) { payload.push(b); }); payload.push(0);
    payload.push(0x00, 0x00); // flags2 = 0
    payload.push(0x03, 0x00); // unknown1 = 3
    pushIntLE(payload, cmdB.length + 1);
    cmdB.forEach(function (b) { payload.push(b); }); payload.push(0);
    pushIntLE(payload, fileBytes.length);
    for (var i = 0; i < fileBytes.length; i++) payload.push(fileBytes[i]);
    /* Package2 扩展：UTF-16LE 原始 command / label / filename（保留中文名） */
    [orig, orig, orig].forEach(function (s) {
      pushIntLE(payload, s.length);
      var u = utf16leBytes(s);
      for (var k = 0; k < u.length; k++) payload.push(u[k]);
    });
    var nativeStream = new Uint8Array(4 + payload.length);
    var totalSize = payload.length;
    nativeStream[0] = totalSize & 255; nativeStream[1] = (totalSize >>> 8) & 255; nativeStream[2] = (totalSize >>> 16) & 255; nativeStream[3] = (totalSize >>> 24) & 255;
    nativeStream.set(payload, 4);
    return writeCfb([
      { name: '\u0001CompObj', data: OLE_COMPOBJ },
      { name: '\u0001Ole10Native', data: nativeStream },
      { name: '\u0003ObjInfo', data: OLE_OBJINFO }
    ]);
  }
  function pushIntLE(arr, v) { arr.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255); }

  function writeCfb(streams) {
    var SEC = 512, MINI = 64, CUTOFF = 4096;
    var END = 0xFFFFFFFE, FREE = 0xFFFFFFFF, FATSECT = 0xFFFFFFFD, NOSTREAM = 0xFFFFFFFF;
    var miniChunks = [], miniFat = [], miniCount = 0;
    var regular = []; // {stream, start}
    /* 规划 mini stream 与普通流 */
    streams.forEach(function (st) {
      var d = st.data, sz = d.length;
      st.size = sz;
      if (sz === 0) { st.start = END; st.mini = false; return; }
      if (sz < CUTOFF) {
        var n = Math.ceil(sz / MINI);
        st.mini = true; st.start = miniCount;
        for (var i = 0; i < n; i++) {
          miniFat.push(i === n - 1 ? END : miniCount + i + 1);
          var sec = new Uint8Array(MINI);
          var from = i * MINI;
          for (var j = 0; j < MINI; j++) sec[j] = (from + j < sz) ? d[from + j] : 0;
          miniChunks.push(sec);
        }
        miniCount += n;
      } else {
        st.mini = false;
      }
    });
    var miniBytesLen = miniCount * MINI;
    var miniData = new Uint8Array(miniBytesLen);
    for (var mi = 0; mi < miniCount; mi++) miniData.set(miniChunks[mi], mi * MINI);

    var sectors = [], fat = [];
    function allocSectors(bytes) {
      var n = Math.ceil(bytes.length / SEC);
      if (n < 1) n = 1;
      var start = sectors.length;
      for (var i = 0; i < n; i++) {
        var sec = new Uint8Array(SEC);
        var from = i * SEC;
        for (var j = 0; j < SEC; j++) sec[j] = (from + j < bytes.length) ? bytes[from + j] : 0;
        sectors.push(sec);
        fat.push(i === n - 1 ? END : start + i + 1);
      }
      return { start: start, n: n };
    }
    /* 普通流（>= 4096 字节） */
    streams.forEach(function (st) {
      if (!st.mini && st.size > 0) st.start = allocSectors(st.data).start;
    });
    /* mini stream 容器（由根条目持有） */
    var miniStart = END;
    if (miniCount > 0) miniStart = allocSectors(miniData).start;
    /* MiniFAT */
    var miniFatStart = END, miniFatSectors = 0;
    if (miniFat.length) {
      var mfBytes = new Uint8Array(miniFat.length * 4 + ((miniFat.length % 128) ? (128 - miniFat.length % 128) * 4 : 0));
      for (var fi = 0; fi < mfBytes.length / 4; fi++) {
        var v = fi < miniFat.length ? miniFat[fi] : FREE;
        mfBytes[fi * 4] = v & 255; mfBytes[fi * 4 + 1] = (v >>> 8) & 255; mfBytes[fi * 4 + 2] = (v >>> 16) & 255; mfBytes[fi * 4 + 3] = (v >>> 24) & 255;
      }
      var mfAlloc = allocSectors(mfBytes);
      miniFatStart = mfAlloc.start; miniFatSectors = mfAlloc.n;
    }
    /* Directory 条目 */
    var entries = [];
    var rootEntry = { name: 'Root Entry', type: 5, start: miniStart, size: miniBytesLen, left: NOSTREAM, right: NOSTREAM, child: NOSTREAM };
    entries.push(rootEntry);
    var streamEntries = streams.map(function (st) {
      var e = { name: st.name, type: 2, start: st.start, size: st.size, left: NOSTREAM, right: NOSTREAM, child: NOSTREAM };
      entries.push(e);
      return e;
    });
    function cfbCmp(a, b) {
      if (a.name.length !== b.name.length) return a.name.length - b.name.length;
      var ua = a.name.toUpperCase(), ub = b.name.toUpperCase();
      return ua < ub ? -1 : (ua > ub ? 1 : 0);
    }
    var sorted = streamEntries.slice().sort(cfbCmp);
    function buildTree(lo, hi) {
      if (lo > hi) return NOSTREAM;
      var mid = (lo + hi) >> 1;
      var idx = entries.indexOf(sorted[mid]);
      sorted[mid].left = buildTree(lo, mid - 1);
      sorted[mid].right = buildTree(mid + 1, hi);
      return idx;
    }
    rootEntry.child = buildTree(0, sorted.length - 1);
    var dirBytes = new Uint8Array(entries.length * 128);
    entries.forEach(function (e, i) {
      var off = i * 128;
      var nameU16 = [];
      for (var k = 0; k < e.name.length; k++) { var code = e.name.charCodeAt(k); nameU16.push(code & 255, (code >>> 8) & 255); }
      nameU16.push(0, 0);
      if (nameU16.length > 64) nameU16 = nameU16.slice(0, 62).concat([0, 0]);
      for (var b = 0; b < nameU16.length; b++) dirBytes[off + b] = nameU16[b];
      dirBytes[off + 64] = nameU16.length & 255; dirBytes[off + 65] = (nameU16.length >>> 8) & 255;
      dirBytes[off + 66] = e.type; dirBytes[off + 67] = 1; // black
      writeU32(dirBytes, off + 68, e.left); writeU32(dirBytes, off + 72, e.right); writeU32(dirBytes, off + 76, e.child);
      writeU32(dirBytes, off + 116, e.start);
      writeU32(dirBytes, off + 120, e.size); writeU32(dirBytes, off + 124, 0);
    });
    var dirAlloc = allocSectors(dirBytes);
    /* FAT 扇区数量 */
    var dataSectors = sectors.length;
    var fatCount = 1;
    while (Math.ceil((dataSectors + fatCount) / 128) > fatCount) fatCount++;
    var totalSectors = dataSectors + fatCount;
    var fatArr = new Uint32Array(fatCount * 128);
    for (var z = 0; z < fatArr.length; z++) fatArr[z] = FREE;
    for (var q = 0; q < fat.length; q++) fatArr[q] = fat[q];
    for (var fsIdx = 0; fsIdx < fatCount; fsIdx++) fatArr[dataSectors + fsIdx] = FATSECT;
    var fatBytes = new Uint8Array(fatCount * SEC);
    for (var t = 0; t < fatArr.length; t++) writeU32(fatBytes, t * 4, fatArr[t]);
    for (var fsec = 0; fsec < fatCount; fsec++) sectors.push(fatBytes.subarray(fsec * SEC, (fsec + 1) * SEC));
    /* Header */
    var header = new Uint8Array(SEC);
    var sig = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
    for (var s = 0; s < sig.length; s++) header[s] = sig[s];
    header[24] = 0x3E; header[25] = 0x00;
    header[26] = 0x03; header[27] = 0x00;
    header[28] = 0xFE; header[29] = 0xFF;
    header[30] = 0x09; header[31] = 0x00;
    header[32] = 0x06; header[33] = 0x00;
    writeU32(header, 40, 0);
    writeU32(header, 44, fatCount);
    writeU32(header, 48, dirAlloc.start);
    writeU32(header, 52, 0);
    writeU32(header, 56, CUTOFF);
    writeU32(header, 60, miniFatStart);
    writeU32(header, 64, miniFatSectors);
    writeU32(header, 68, END);
    writeU32(header, 72, 0);
    for (var d = 0; d < 109; d++) writeU32(header, 76 + d * 4, d < fatCount ? dataSectors + d : FREE);
    var out = new Uint8Array(SEC + totalSectors * SEC);
    out.set(header, 0);
    for (var secIdx = 0; secIdx < totalSectors; secIdx++) out.set(sectors[secIdx], SEC + secIdx * SEC);
    return out;
  }
  function writeU32(buf, off, v) { buf[off] = v & 255; buf[off + 1] = (v >>> 8) & 255; buf[off + 2] = (v >>> 16) & 255; buf[off + 3] = (v >>> 24) & 255; }

  /* ============================== 颜色 / 字体 / 样式工具 ============================== */
  function toHexColor(c) {
    if (typeof c !== 'string') return null;
    var s = c.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.slice(1).toUpperCase();
    if (/^#[0-9a-fA-F]{3}$/.test(s)) return (s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toUpperCase();
    if (/^[0-9a-fA-F]{6}$/.test(s)) return s.toUpperCase();
    var m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
    if (m) {
      function h(n) { var v = Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16); return v.length < 2 ? '0' + v : v; }
      return (h(m[1]) + h(m[2]) + h(m[3])).toUpperCase();
    }
    return null;
  }
  function fontName(css) {
    if (!css) return null;
    var l = String(css).toLowerCase();
    if (/yahei|微软雅黑/.test(l)) return 'Microsoft YaHei';
    if (/simsun|宋体/.test(l)) return 'SimSun';
    if (/simhei|黑体/.test(l)) return 'SimHei';
    if (/kaiti|楷体/.test(l)) return 'KaiTi';
    if (/fangsong|仿宋/.test(l)) return 'FangSong';
    if (/dengxian|等线/.test(l)) return 'DengXian';
    if (/georgia/.test(l)) return 'Georgia';
    if (/arial/.test(l)) return 'Arial';
    if (/consolas|menlo|monospace/.test(l)) return 'Consolas';
    if (/times/.test(l)) return 'Times New Roman';
    var first = String(css).split(',')[0].replace(/["']/g, '').trim();
    return first || null;
  }
  function pxToHalfPt(px) { return Math.max(8, Math.round(Number(px) * 1.5)); }
  function normalizeRunStyle(st) {
    st = st || {};
    var o = {};
    if (st.bold) o.bold = true;
    if (st.italic) o.italic = true;
    if (st.underline) o.underline = true;
    if (st.strike) o.strike = true;
    if (st.color) { var h = toHexColor(st.color); if (h) o.color = h; }
    if (st.font) o.font = st.font;
    if (st.fontSize) o.fontSize = Number(st.fontSize);
    if (st.rStyle) o.rStyle = st.rStyle;
    if (st.shading) { var sh = toHexColor(st.shading); if (sh) o.shading = sh; }
    return o;
  }
  function rPrXml(st) {
    if (!st) return '';
    var s = '';
    if (st.rStyle) s += '<w:rStyle w:val="' + escAttr(st.rStyle) + '"/>';
    if (st.font) s += '<w:rFonts w:ascii="' + escAttr(st.font) + '" w:hAnsi="' + escAttr(st.font) + '" w:eastAsia="' + escAttr(st.font) + '" w:cs="' + escAttr(st.font) + '"/>';
    if (st.bold) s += '<w:b/><w:bCs/>';
    if (st.italic) s += '<w:i/><w:iCs/>';
    if (st.strike) s += '<w:strike/>';
    if (st.color) s += '<w:color w:val="' + st.color + '"/>';
    if (st.fontSize) { var hp = pxToHalfPt(st.fontSize); s += '<w:sz w:val="' + hp + '"/><w:szCs w:val="' + hp + '"/>'; }
    if (st.underline) s += '<w:u w:val="single"/>';
    if (st.shading) s += '<w:shd w:val="clear" w:color="auto" w:fill="' + st.shading + '"/>';
    return s ? '<w:rPr>' + s + '</w:rPr>' : '';
  }
  function runXml(text, st) {
    var s = st ? normalizeRunStyle(st) : null;
    var rPr = rPrXml(s);
    var parts = String(text == null ? '' : text).split('\n');
    var body = '';
    parts.forEach(function (p, i) {
      if (i) body += '<w:br/>';
      if (p !== '') body += '<w:t xml:space="preserve">' + escXml(p) + '</w:t>';
    });
    if (!body) return '';
    return '<w:r>' + rPr + body + '</w:r>';
  }
  /* 去掉末尾多余的空换行 run（<w:br/>），避免表格/段落末尾出现空行 */
  function stripTrailingBreaks(xml) {
    var x = String(xml || '');
    var re = /<w:r>(?:<w:rPr>(?:(?!<\/w:rPr>)[\s\S])*<\/w:rPr>)?<w:br\/><\/w:r>$/;
    var guard = 0;
    while (re.test(x) && guard++ < 200) x = x.replace(re, '');
    return x;
  }
  /* 清理首尾空行后的纯文本 */
  function cleanBlockText(s) {
    return String(s == null ? '' : s).replace(/\r/g, '').replace(/^\n+/, '').replace(/\n+$/, '');
  }
  /* Markdown → 可用于 Word 的纯文本（去标记但保留换行） */
  function mdPlain(s) {
    return String(s == null ? '' : s)
      .replace(/\r\n?/g, '\n')
      .replace(/```[^\n]*\n([\s\S]*?)```/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/~~([^~]+)~~/g, '$1')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/^\s*>\s?/gm, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  }
  function wordColorOf(c, fallback) {
    var h = toHexColor(c);
    if (!h) return fallback || '1F2937';
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    var lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (lum > 0.84) return fallback || '1F2937';
    return h;
  }
  /* 富文本 HTML → Word runs */
  function richRuns(html, baseSt) {
    var host = document.createElement('div');
    host.innerHTML = Core.sanitizeRich(html || '');
    var out = '';
    function mergeSt(st, el) {
      var ns = {};
      Object.keys(st).forEach(function (k) { ns[k] = st[k]; });
      var tag = el.tagName.toUpperCase();
      if (tag === 'B' || tag === 'STRONG') ns.bold = true;
      if (tag === 'I' || tag === 'EM') ns.italic = true;
      if (tag === 'U') ns.underline = true;
      if (el.style) {
        var fw = (el.style.fontWeight || '').toLowerCase();
        if (fw) { if (fw === 'bold' || fw === 'bolder' || parseInt(fw, 10) >= 600) ns.bold = true; else if (fw === 'normal' || fw === 'lighter' || parseInt(fw, 10) < 600) ns.bold = false; }
        var fs = (el.style.fontStyle || '').toLowerCase();
        if (fs === 'italic' || fs === 'oblique') ns.italic = true; else if (fs === 'normal') ns.italic = false;
        var td = (el.style.textDecoration || el.style.textDecorationLine || '').toLowerCase();
        if (td.indexOf('underline') >= 0) ns.underline = true;
        if (td.indexOf('line-through') >= 0) ns.strike = true;
        if (el.style.color) { var h = toHexColor(el.style.color); if (h) ns.color = h; }
        if (el.style.backgroundColor) { var bh = toHexColor(el.style.backgroundColor); if (bh) ns.shading = bh; }
        if (el.style.fontSize) { var fsz = parseFloat(el.style.fontSize); if (fsz > 0) ns.fontSize = fsz; }
        if (el.style.fontFamily) { var fn = fontName(el.style.fontFamily); if (fn) ns.font = fn; }
      }
      return ns;
    }
    function walk(node, st) {
      for (var n = node.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3) { out += runXml(n.nodeValue, st); }
        else if (n.nodeType === 1) {
          var tag = n.tagName.toUpperCase();
          if (tag === 'BR') { out += '<w:r>' + rPrXml(normalizeRunStyle(st)) + '<w:br/></w:r>'; continue; }
          var ns = mergeSt(st, n);
          if (tag === 'UL' || tag === 'OL') {
            var ordered = tag === 'OL', liNo = 1, first = true;
            if (out && !/<w:br\/>$/.test(out)) out += '<w:r>' + rPrXml(normalizeRunStyle(st)) + '<w:br/></w:r>';
            for (var li = n.firstChild; li; li = li.nextSibling) {
              if (li.nodeType === 1 && li.tagName && li.tagName.toUpperCase() === 'LI') {
                if (!first && out) out += '<w:r>' + rPrXml(normalizeRunStyle(st)) + '<w:br/></w:r>';
                first = false;
                out += runXml((ordered ? (liNo++ + '. ') : '• '), st);
                walk(li, ns);
              }
            }
            continue;
          }
          if (tag === 'DIV' || tag === 'P') {
            if (out && !/<w:br\/>$/.test(out)) out += '<w:r>' + rPrXml(normalizeRunStyle(st)) + '<w:br/></w:r>';
            walk(n, ns);
            continue;
          }
          walk(n, ns);
        }
      }
    }
    walk(host, baseSt || {});
    return stripTrailingBreaks(out);
  }

  /* ============================== Markdown → Word 段落（批注 / 汇总用） ============================== */
  function mdInlineToRuns(line, baseSt) {
    var st = normalizeRunStyle(baseSt || {});
    var out = '', i = 0, buf = '';
    function flush() { if (buf) { out += runXml(buf, st); buf = ''; } }
    while (i < line.length) {
      var rest = line.slice(i);
      var m;
      if (rest[0] === '`') {
        m = /^`([^`]+)`/.exec(rest);
        if (m) { flush(); var cs = Object.assign({}, st, { font: 'Consolas', shading: 'F1F3F7' }); out += runXml(m[1], cs); i += m[0].length; continue; }
      }
      if (rest.slice(0, 2) === '**') {
        m = /^\*\*([^*]+)\*\*/.exec(rest);
        if (m) { flush(); var bs = Object.assign({}, st, { bold: true }); out += runXml(m[1], bs); i += m[0].length; continue; }
      }
      if (rest.slice(0, 2) === '__') {
        m = /^__([^_]+)__/.exec(rest);
        if (m) { flush(); var bs2 = Object.assign({}, st, { bold: true }); out += runXml(m[1], bs2); i += m[0].length; continue; }
      }
      if (rest.slice(0, 2) === '~~') {
        m = /^~~([^~]+)~~/.exec(rest);
        if (m) { flush(); var ss = Object.assign({}, st, { strike: true }); out += runXml(m[1], ss); i += m[0].length; continue; }
      }
      if (rest[0] === '*') {
        m = /^\*([^*\n]+)\*/.exec(rest);
        if (m) { flush(); var is = Object.assign({}, st, { italic: true }); out += runXml(m[1], is); i += m[0].length; continue; }
      }
      if (rest[0] === '[') {
        m = /^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/.exec(rest);
        if (m) { flush(); out += runXml(m[1] + ' (' + m[2] + ')', Object.assign({}, st, { color: '0563C1', underline: true })); i += m[0].length; continue; }
      }
      buf += line[i]; i++;
    }
    flush();
    return out;
  }
  function mdToParagraphs(md, pPrExtra, baseSt) {
    var src = String(md == null ? '' : md).replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
    var lines = src.split('\n');
    var out = '', i = 0;
    function p(runs, extra) {
      out += '<w:p><w:pPr><w:pStyle w:val="CommentText"/>' + (pPrExtra || '') + (extra || '') + '</w:pPr>' + runs + '</w:p>';
    }
    while (i < lines.length) {
      var line = lines[i], m;
      if (/^\s*```/.test(line)) {
        i++;
        var code = [];
        while (i < lines.length && !/^\s*```/.test(lines[i])) { code.push(lines[i]); i++; }
        i++;
        code.forEach(function (l) { p(runXml(l || ' ', Object.assign({}, baseSt || {}, { font: 'Consolas', shading: 'F3F5FA', fontSize: (baseSt && baseSt.fontSize) || 10.5 }))); });
        continue;
      }
      if (!line.trim()) { i++; continue; }
      if ((m = /^(#{1,6})\s+(.*)$/.exec(line))) {
        p(mdInlineToRuns(m[2].trim(), Object.assign({}, baseSt || {}, { bold: true, fontSize: 13.5 })));
        i++; continue;
      }
      if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
        p('<w:r><w:br/></w:r>'); i++; continue;
      }
      if (/^\s*>\s?/.test(line)) {
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          var q = lines[i].replace(/^\s*>\s?/, '');
          p(mdInlineToRuns(q, Object.assign({}, baseSt || {}, { italic: true, color: '4B5563' })));
          i++;
        }
        continue;
      }
      if (/^\s*[-*+]\s+/.test(line)) {
        p(runXml('• ', baseSt) + mdInlineToRuns(line.replace(/^\s*[-*+]\s+/, ''), baseSt));
        i++; continue;
      }
      if (/^\s*\d+[.)]\s+/.test(line)) {
        var mm = /^(\s*\d+[.)])\s+(.*)$/.exec(line);
        p(runXml(mm[1] + ' ', baseSt) + mdInlineToRuns(mm[2], baseSt));
        i++; continue;
      }
      p(mdInlineToRuns(line, baseSt));
      i++;
    }
    if (!out) p(runXml('（空批注）', baseSt));
    return out;
  }

  /* ============================== 图片 / 图标资源管理 ============================== */
  function loadImage(dataUrl) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = dataUrl;
    });
  }
  function imageBytesToPng(img, w, h) {
    var cv = document.createElement('canvas');
    cv.width = Math.max(1, w || img.naturalWidth || 200);
    cv.height = Math.max(1, h || img.naturalHeight || 160);
    var ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    var url = cv.toDataURL('image/png');
    var p = dataUrlParts(url);
    return p ? p.bytes : null;
  }
  function extFromMime(mime, name) {
    var m = String(mime || '').toLowerCase();
    if (/png/.test(m)) return 'png';
    if (/jpe?g/.test(m)) return 'jpeg';
    if (/gif/.test(m)) return 'gif';
    if (/bmp/.test(m)) return 'bmp';
    if (/svg/.test(m)) return 'svg';
    if (/webp/.test(m)) return 'webp';
    var n = String(name || '').toLowerCase();
    if (/\.png$/.test(n)) return 'png';
    if (/\.jpe?g$/.test(n)) return 'jpeg';
    if (/\.gif$/.test(n)) return 'gif';
    if (/\.bmp$/.test(n)) return 'bmp';
    return 'png';
  }
  function extLabelOf(name, mime) {
    var m = /\.([a-z0-9]{1,5})$/i.exec(String(name || ''));
    if (m) return m[1].toUpperCase();
    var t = String(mime || '');
    if (/pdf/.test(t)) return 'PDF';
    if (/word|doc/.test(t)) return 'DOC';
    if (/sheet|excel/.test(t)) return 'XLS';
    if (/presentation|powerpoint/.test(t)) return 'PPT';
    if (/zip|rar/.test(t)) return 'ZIP';
    if (/text/.test(t)) return 'TXT';
    if (/image/.test(t)) return 'IMG';
    return 'FILE';
  }
  function iconColor(label) {
    if (label === 'PDF') return '#DC2626';
    if (label === 'DOC' || label === 'DOCX' || label === 'WPS') return '#2563EB';
    if (label === 'XLS' || label === 'XLSX' || label === 'CSV') return '#15803D';
    if (label === 'PPT' || label === 'PPTX') return '#EA580C';
    if (label === 'ZIP' || label === 'RAR' || label === '7Z') return '#7C3AED';
    if (label === 'TXT' || label === 'MD') return '#475569';
    if (label === 'IMG' || label === 'PNG' || label === 'JPG' || label === 'JPEG' || label === 'SVG') return '#0E7490';
    return '#64748B';
  }
  function makeIconPng(label) {
    var cv = document.createElement('canvas');
    cv.width = 64; cv.height = 64;
    var c = cv.getContext('2d');
    var col = iconColor(label);
    function rr(x, y, w, h, r) {
      c.beginPath();
      c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
      c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
    }
    c.fillStyle = col; rr(6, 4, 52, 56, 8); c.fill();
    c.fillStyle = 'rgba(255,255,255,.22)'; rr(6, 4, 52, 14, 8); c.fill();
    c.fillStyle = '#fff';
    c.font = 'bold ' + (label.length >= 4 ? 17 : 21) + 'px "Segoe UI", Arial, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(label.slice(0, 4), 32, 37);
    var url = cv.toDataURL('image/png');
    var p = dataUrlParts(url);
    return p ? p.bytes : null;
  }

  /* ============================== 构建 .docx ============================== */
  function isoNow() { return new Date().toISOString().replace(/\.\d+Z$/, 'Z'); }
  function dateWord(ts) {
    var d = new Date(ts || Date.now());
    function p2(n) { return n < 10 ? '0' + n : '' + n; }
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()) + 'Z';
  }

  function selectMaps(opts) {
    var ws = Store.workspace, cur = Store.currentMap();
    var scope = opts.scope || 'sub';
    if (scope === 'current') return [cur];
    if (scope === 'all') return ws.maps.slice();
    /* 当前导图 + 全部下级子导图（按导图树顺序） */
    var byId = {}; ws.maps.forEach(function (m) { byId[m.id] = m; });
    var children = {};
    ws.maps.forEach(function (m) { if (m.parentMapId && byId[m.parentMapId] && m.parentMapId !== m.id) (children[m.parentMapId] = children[m.parentMapId] || []).push(m); });
    var out = [];
    (function walk(m) { out.push(m); (children[m.id] || []).forEach(walk); })(cur);
    return out;
  }

  function buildDocx(opts) {
    opts = opts || {};
    if (App.ui && App.ui.editing) App.commitActiveEdit();
    var ws = Store.workspace;
    var maps = selectMaps(opts);
    if (!maps.length) return Promise.reject(new Error('当前没有可导出的导图'));
    var exportMapSet = {};
    maps.forEach(function (m) { exportMapSet[m.id] = 1; });

    /* 资源管理：rels / media / embeddings / comments */
    var rels = [];
    var files = [];
    var images = []; // {file, ext, bytes}
    var oleFiles = [];
    var mediaByKey = {}; // key -> {relId, w, h, ext, file}
    var iconMediaByLabel = {};
    var oleByAtt = new Map();
    var comments = [];
    var docPrSeq = 100;
    var shapeSeq = 1000;
    var bmMap = {};
    var bmSeq = 0;
    maps.forEach(function (m) {
      Object.keys(m.nodes).forEach(function (nid) { bmMap[m.id + '|' + nid] = 'b_' + (++bmSeq); });
    });
    function addRel(type, target, external, asFile) {
      var id = 'rId' + (rels.length + 1);
      var fullType = type.indexOf('http') === 0 ? type : 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/' + type;
      rels.push({ id: id, type: fullType, target: target, external: !!external });
      if (asFile) files.push(asFile);
      return id;
    }
    /* styles / settings / comments 固定关系（先占 rId1-3 由最后统一生成） */
    var rIdStyles = addRel('styles', 'styles.xml');
    var rIdSettings = addRel('settings', 'settings.xml');
    var rIdComments = addRel('comments', 'comments.xml');

    function registerImageBytes(key, bytes, ext, w, h) {
      if (mediaByKey[key]) return mediaByKey[key];
      var idx = images.length + 1;
      var file = 'word/media/image' + idx + '.' + ext;
      var m = { w: w || 100, h: h || 100, ext: ext, file: file, relId: null };
      m.relId = addRel('image', 'media/image' + idx + '.' + ext);
      images.push({ file: file, bytes: bytes });
      mediaByKey[key] = m;
      return m;
    }
    function registerIcon(label) {
      if (iconMediaByLabel[label]) return iconMediaByLabel[label];
      var bytes = makeIconPng(label);
      var m = registerImageBytes('icon:' + label, bytes, 'png', 64, 64);
      iconMediaByLabel[label] = m;
      return m;
    }
    /* 收集所有需要异步解码 / 转换的图片，并注册媒体 */
    var tasks = [];
    var deferred = []; // function(ctx) called after media ready
    function queueImage(dataUrl, name, type, callback) {
      var key = String(dataUrl || '');
      if (!key) { callback(null); return; }
      if (mediaByKey[key]) { callback(mediaByKey[key]); return; }
      /* 先占位，防止同一图片重复排队 */
      mediaByKey[key] = { pending: true, w: 100, h: 100, relId: null, file: null };
      deferred.push(function () { callback(mediaByKey[key]); });
      tasks.push((async function () {
        var parts = dataUrlParts(dataUrl);
        var mime = (type || (parts && parts.mime) || '').toLowerCase();
        var ext0 = extFromMime(mime, name);
        var bytes = null, w = 200, h = 160;
        if (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/gif' || mime === 'image/bmp' || (parts && /^(png|jpeg|gif|bmp)$/.test(ext0) && /^image\//.test(mime))) {
          /* 原始位图直接保留原始字节，不重新编码、不压缩 */
          if (parts) {
            bytes = parts.bytes;
            var img0 = await loadImage(dataUrl);
            if (img0) { w = img0.naturalWidth || w; h = img0.naturalHeight || h; }
            if (ext0 === 'jpeg' && mime !== 'image/jpeg' && mime !== 'image/jpg') ext0 = 'jpeg';
          }
        }
        if (!bytes) {
          /* SVG / WebP 等：用浏览器渲染为 PNG 位图（保留原始分辨率） */
          var img = await loadImage(dataUrl);
          if (img) {
            w = img.naturalWidth || 260; h = img.naturalHeight || 160;
            var png = imageBytesToPng(img, w, h);
            if (png) { bytes = png; ext0 = 'png'; }
          } else if (parts) { bytes = parts.bytes; ext0 = extFromMime(mime, name); }
        }
        if (!bytes) { delete mediaByKey[key]; return; }
        delete mediaByKey[key];
        registerImageBytes(key, bytes, ext0, w, h);
      })());
    }

    /* 预扫描：节点图片 / 附件图片 / 单元格图片 / SVG 等 */
    maps.forEach(function (map) {
      Object.keys(map.nodes).forEach(function (nid) {
        var node = map.nodes[nid];
        if (node.image && node.image.dataUrl) queueImage(node.image.dataUrl, node.image.name, node.image.type, function () {});
        if (node.attachments) node.attachments.forEach(function (att) { if (att && att.dataUrl && att.kind === 'image') queueImage(att.dataUrl, att.name, att.type, function () {}); });
        if (node.table) {
          for (var r = 0; r < node.table.rows; r++) for (var c = 0; c < node.table.cols; c++) {
            var cell = node.table.cells[r] && node.table.cells[r][c];
            if (cell && cell.attachments) cell.attachments.forEach(function (att) {
              if (att && att.dataUrl && att.kind === 'image') queueImage(att.dataUrl, att.name, att.type, function () {});
            });
          }
        }
      });
    });
    void deferred;

    return Promise.all(tasks).then(function () {
      /* ====================== 构建 document body ====================== */
      var bodyXml = [];
      function drawingXml(media, descr, smallBox) {
        var box = smallBox || 228600; // 0.62cm 图标大小（完整分辨率数据已嵌入）
        var ratio = (media.w && media.h) ? (media.w / media.h) : 1;
        var cx, cy;
        if (ratio >= 1) { cx = box; cy = Math.max(Math.round(box * 0.35), Math.round(box / ratio)); }
        else { cy = box; cx = Math.max(Math.round(box * 0.35), Math.round(box * ratio)); }
        var id = ++docPrSeq;
        return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">' +
          '<wp:extent cx="' + cx + '" cy="' + cy + '"/>' +
          '<wp:docPr id="' + id + '" name="图片 ' + id + '" descr="' + escAttr(descr || '图片') + '"/>' +
          '<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>' +
          '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
          '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
          '<pic:nvPicPr><pic:cNvPr id="' + id + '" name="' + escAttr(descr || '图片') + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
          '<pic:blipFill><a:blip r:embed="' + media.relId + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
          '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
          '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
      }
      function imageRunFor(dataUrl, name, type, descr) {
        var media = mediaByKey[String(dataUrl || '')];
        if (!media || media.pending || !media.relId) return '';
        return drawingXml(media, (descr || '') + (name ? '（原图：' + name + '）' : ''));
      }
      function oleXml(info) {
        var sid = '_x0000_i' + (++shapeSeq);
        return '<w:r><w:object w:dxaOrig="320" w:dyaOrig="320">' +
          '<v:shape id="' + sid + '" type="#_x0000_t75" style="width:20pt;height:20pt" o:ole="" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">' +
          '<v:imagedata r:id="' + info.iconRel + '" o:title="' + escAttr(info.name) + '"/>' +
          '</v:shape>' +
          '<o:OLEObject xmlns:o="urn:schemas-microsoft-com:office:office" Type="Embed" ProgID="Package" ShapeID="' + sid + '" DrawAspect="Icon" ObjectID="_' + Date.now() + '_' + shapeSeq + '" r:id="' + info.oleRel + '"/>' +
          '</w:object></w:r>';
      }
      function prepareOle(att) {
        if (!att || !att.dataUrl) return null;
        if (oleByAtt.has(att)) return oleByAtt.get(att);
        var parts = dataUrlParts(att.dataUrl);
        if (!parts || !parts.bytes) { oleByAtt.set(att, null); return null; }
        var fileName = att.name || '附件';
        var idx = oleFiles.length + 1;
        var cfb = makeOlePackage(parts.bytes, fileName);
        var target = 'embeddings/oleObject' + idx + '.bin';
        var oleRel = addRel('oleObject', target, false, { file: 'word/' + target, bytes: cfb });
        oleFiles.push(target);
        var label = extLabelOf(fileName, att.type || parts.mime);
        var iconMedia = registerIcon(label);
        var info = { oleRel: oleRel, iconRel: iconMedia.relId, name: fileName };
        oleByAtt.set(att, info);
        return info;
      }
      function attachmentInlineRuns(att) {
        if (!att || !att.dataUrl) return '';
        if (att.kind === 'image') return imageRunFor(att.dataUrl, att.name, att.type, '图片');
        var info = prepareOle(att);
        if (!info) return '';
        return oleXml(info);
      }
      function nodeLinkRun(map, node) {
        if (!node.linkNodeId) return '';
        var tm = (node.linkNodeMapId && node.linkNodeMapId !== map.id) ? Store.mapById(node.linkNodeMapId) : map;
        if (!tm || !tm.nodes[node.linkNodeId]) return '';
        var tn = tm.nodes[node.linkNodeId];
        var label = '↪ ' + (tm.id !== map.id ? '《' + tm.title + '》' : '') + Core.truncate((tn.text || '未命名').replace(/\s+/g, ' '), 30);
        if (exportMapSet[tm.id] && bmMap[tm.id + '|' + tn.id]) {
          return '<w:hyperlink w:anchor="' + bmMap[tm.id + '|' + tn.id] + '" w:history="1"><w:r><w:rPr><w:rStyle w:val="Hyperlink"/></w:rPr><w:t xml:space="preserve">' + escXml(label) + '</w:t></w:r></w:hyperlink>';
        }
        return runXml('  ' + label, { color: '4F6BF6', underline: true });
      }
      function nodeHyperlinkRun(node) {
        if (!node.hyperlink) return '';
        var rid = addRel('hyperlink', node.hyperlink, true);
        return '<w:r><w:t xml:space="preserve">  🔗 </w:t></w:r><w:hyperlink r:id="' + rid + '" w:history="1"><w:r><w:rPr><w:rStyle w:val="Hyperlink"/></w:rPr><w:t xml:space="preserve">' + escXml(node.hyperlink) + '</w:t></w:r></w:hyperlink>';
      }
      function cellParagraphXml(r, c, cell, t, theme, branchColor) {
        var base = { bold: (t.headerRow !== false && r === 0 && cell.bold !== false), italic: !!cell.italic, underline: !!cell.underline, font: 'Microsoft YaHei', fontSize: 14 };
        if (cell.bold === false) base.bold = false;
        if (cell.color) base.color = wordColorOf(cell.color, '1F2937');
        if (cell.fontSize) base.fontSize = cell.fontSize;
        if (cell.fontFamily) { var fn = fontName(cell.fontFamily); if (fn) base.font = fn; }
        var runs = '';
        if (cell.md) runs += runXml(mdPlain(cleanBlockText(cell.text)), base);
        else if (cell.html) runs += richRuns(cell.html, base);
        var plainCell = cleanBlockText(cell.text);
        if (!runs && plainCell) runs += runXml(cell.md ? mdPlain(plainCell) : plainCell, base);
        (cell.attachments || []).forEach(function (att) {
          var ar = attachmentInlineRuns(att);
          if (!ar) return;
          runs += (runs ? runXml(' ', base) : '') + ar;
        });
        runs = stripTrailingBreaks(runs);
        /* 表格内文字：紧凑行距、段前段后 0，避免单元格被撑出空白行 */
        var pPr = '<w:pPr><w:pStyle w:val="TableCellText"/><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>';
        if (cell.h === 'center') pPr += '<w:jc w:val="center"/>';
        else if (cell.h === 'right') pPr += '<w:jc w:val="right"/>';
        else pPr += '<w:jc w:val="left"/>';
        pPr += '</w:pPr>';
        return '<w:p>' + pPr + runs + '</w:p>';
      }
      function tableXml(node, theme, branchColor) {
        var t = node.table, rows = t.rows, cols = t.cols;
        if (!rows || !cols) return '';
        var gridW = Math.max(1200, Math.floor(9200 / cols));
        var colWs = [];
        for (var wi = 0; wi < cols; wi++) {
          var cwpx = Array.isArray(t.colWidths) ? Number(t.colWidths[wi]) : 0;
          colWs.push((cwpx >= 30 && cwpx <= 2000) ? Math.round(cwpx * 15) : gridW);
        }
        function colWidthTwips(start, count) {
          var sum = 0;
          for (var k = start; k < start + count && k < cols; k++) sum += colWs[k];
          return sum || (gridW * count);
        }
        var hasFixedW = Array.isArray(t.colWidths) && t.colWidths.some(function (x) { return Number(x) >= 30; });
        var totalTw = 0; for (var ti = 0; ti < cols; ti++) totalTw += colWs[ti];
        var xml = '<w:tbl><w:tblPr><w:tblW w:w="' + (hasFixedW ? totalTw : 0) + '" w:type="' + (hasFixedW ? 'dxa' : 'auto') + '"/><w:tblLayout w:type="' + (hasFixedW ? 'fixed' : 'autofit') + '"/>' +
          '<w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="B9C3D3"/><w:left w:val="single" w:sz="4" w:space="0" w:color="B9C3D3"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="B9C3D3"/><w:right w:val="single" w:sz="4" w:space="0" w:color="B9C3D3"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="C8D0DD"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="C8D0DD"/></w:tblBorders>' +
          '<w:tblCellMar><w:top w:w="20" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="20" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar>' +
          '<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>';
        for (var g = 0; g < cols; g++) xml += '<w:gridCol w:w="' + colWs[g] + '"/>';
        xml += '</w:tblGrid>';
        var headerTint = Core.headerTint(theme, branchColor || theme.palette[0]);
        for (var r = 0; r < rows; r++) {
          var rhpx = Array.isArray(t.rowHeights) ? Number(t.rowHeights[r]) : 0;
          if (rhpx >= 24 && rhpx <= 1600) xml += '<w:tr><w:trPr><w:trHeight w:val="' + Math.round(rhpx * 15) + '" w:hRule="atLeast"/></w:trPr>';
          else xml += '<w:tr>';
          var c = 0;
          while (c < cols) {
            var cell = t.cells[r] && t.cells[r][c];
            if (cell && typeof cell === 'object') {
              var rs = Math.max(1, Math.min(parseInt(cell.rs, 10) || 1, rows - r));
              var cs = Math.max(1, Math.min(parseInt(cell.cs, 10) || 1, cols - c));
              var tcPr = '<w:tcPr><w:tcW w:w="' + colWidthTwips(c, cs) + '" w:type="dxa"/>';
              if (cs > 1) tcPr += '<w:gridSpan w:val="' + cs + '"/>';
              if (rs > 1) tcPr += '<w:vMerge w:val="restart"/>';
              var bg = cell.bg ? toHexColor(cell.bg) : null;
              if (!bg && t.headerRow !== false && r === 0) bg = toHexColor(headerTint);
              if (bg) tcPr += '<w:shd w:val="clear" w:color="auto" w:fill="' + bg + '"/>';
              if (cell.v === 'middle') tcPr += '<w:vAlign w:val="center"/>';
              else if (cell.v === 'bottom') tcPr += '<w:vAlign w:val="bottom"/>';
              else if (cell.v === 'top') tcPr += '<w:vAlign w:val="top"/>';
              tcPr += '</w:tcPr>';
              xml += '<w:tc>' + tcPr + cellParagraphXml(r, c, cell, t, theme, branchColor) + '</w:tc>';
              c += cs;
            } else {
              /* 被上方合并覆盖的续接单元格 */
              var anchor = TableOps.anchorAt(t, r, c);
              if (anchor && anchor.r < r) {
                var acs = Math.max(1, Math.min(parseInt(anchor.cell.cs, 10) || 1, cols - anchor.c));
                var contPr = '<w:tcPr><w:tcW w:w="' + colWidthTwips(c, acs) + '" w:type="dxa"/>';
                if (acs > 1) contPr += '<w:gridSpan w:val="' + acs + '"/>';
                contPr += '<w:vMerge/></w:tcPr>';
                xml += '<w:tc>' + contPr + '<w:p><w:pPr><w:pStyle w:val="TableCellText"/></w:pPr></w:p></w:tc>';
                c += acs;
              } else {
                xml += '<w:tc><w:tcPr><w:tcW w:w="' + colWidthTwips(c, 1) + '" w:type="dxa"/></w:tcPr><w:p/></w:tc>';
                c += 1;
              }
            }
          }
          xml += '</w:tr>';
        }
        xml += '</w:tbl>';
        /* 表格后补一个 1 磅高的不可见分隔段：满足 OOXML「表格后需有段落」的要求，同时不产生可见空行 */
        return xml + '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr></w:pPr></w:p>';
      }

      function emitMap(map, mapIndex) {
        var theme = Core.THEMES[map.theme] || Core.THEMES.fresh;
        var idx = Core.nodeIndex(map);
        var palette = theme.palette;
        var counters = [];
        function nextNumber(depth) {
          if (depth <= 0) return '';
          counters[depth] = (counters[depth] || 0) + 1;
          for (var d = depth + 1; d < counters.length; d++) counters[d] = 0;
          var parts = [];
          for (var k = 1; k <= depth; k++) parts.push(counters[k] || 1);
          return depth === 1 ? (parts[0] + '.') : parts.join('.');
        }
        if (mapIndex > 0) bodyXml.push('<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr></w:pPr><w:r><w:br w:type="page"/></w:r></w:p>');
        function branchColorOf(id) {
          var bIdx = idx.branchOf[id];
          return palette[((bIdx % palette.length) + palette.length) % palette.length];
        }
        function emitNode(id, depth) {
          var node = map.nodes[id];
          if (!node) return;
          var lvl = Math.min(9, depth + 1);
          var bColor = branchColorOf(id);
          /* 按导图中节点的字符属性（字号 / 颜色 / 加粗 / 斜体 / 下划线）输出，笔记更直观 */
          var nst = Core.resolveNodeStyle(node, { depth: depth, branchColor: bColor, theme: theme, compact: false });
          var baseSt = {
            font: 'Microsoft YaHei',
            fontSize: nst.fontSize || 14,
            color: depth === 0 ? wordColorOf(theme.accent || '#4F46E5', '1F2937') : wordColorOf(nst.color || theme.text, '1F2937'),
            bold: (nst.fontWeight >= 600),
            italic: (nst.fontStyle === 'italic' || nst.fontStyle === 'oblique'),
            underline: !!(nst.textDecoration && nst.textDecoration.indexOf('underline') >= 0)
          };
          if (node.fontFamily) { var nf0 = fontName(node.fontFamily); if (nf0) baseSt.font = nf0; }
          /* 批注（Word 原生批注） */
          var cmIds = [];
          if (opts.comments !== false && node.comments && node.comments.length) {
            node.comments.forEach(function (c) {
              var cid = comments.length;
              comments.push({ id: cid, author: c.author || '我', date: dateWord(c.createdAt), text: c.text || '', nodeText: node.text || '' });
              cmIds.push(cid);
            });
          }
          var runXmls = '';
          cmIds.forEach(function (cid) { runXmls += '<w:commentRangeStart w:id="' + cid + '"/>'; });
          if (node.markers && node.markers.length) {
            var mkTxt = node.markers.map(function (mid) { return Core.MARKER_MAP[mid] ? Core.MARKER_MAP[mid].icon : ''; }).join(' ');
            if (mkTxt) runXmls += runXml(mkTxt + ' ', Object.assign({}, baseSt, { bold: false }));
          }
          if (node.md) runXmls += runXml(mdPlain(cleanBlockText(depth === 0 ? (node.text || map.title || '思维导图') : node.text)), baseSt);
          else if (node.textHtml) runXmls += richRuns(node.textHtml, baseSt);
          else if (node.text) runXmls += runXml(cleanBlockText(depth === 0 ? (node.text || map.title || '思维导图') : node.text), baseSt);
          if (node.image && node.image.dataUrl) {
            runXmls += runXml(' ', {});
            runXmls += imageRunFor(node.image.dataUrl, node.image.name, node.image.type, '节点图片：' + (node.image.name || ''));
          }
          runXmls += nodeLinkRun(map, node);
          runXmls += nodeHyperlinkRun(node);
          if (node.linkMapId) {
            var lm = Store.mapById(node.linkMapId);
            if (lm) {
              var lmLabel = '  ↘ 下钻子导图：《' + (lm.title || '子导图') + '》';
              if (exportMapSet[lm.id] && bmMap[lm.id + '|' + lm.rootId]) {
                runXmls += ' <w:hyperlink w:anchor="' + bmMap[lm.id + '|' + lm.rootId] + '" w:history="1"><w:r><w:rPr><w:rStyle w:val="Hyperlink"/></w:rPr><w:t xml:space="preserve">' + escXml(lmLabel.trim()) + '</w:t></w:r></w:hyperlink>';
              } else runXmls += runXml(lmLabel, { color: '4F6BF6' });
            }
          }
          cmIds.slice().reverse().forEach(function (cid) {
            runXmls += '<w:commentRangeEnd w:id="' + cid + '"/><w:r><w:rPr><w:rStyle w:val="CommentReference"/></w:rPr><w:commentReference w:id="' + cid + '"/></w:r>';
          });
          if (depth === 0 && !node.text && !node.textHtml && !runXmls) runXmls = runXml(map.title || '思维导图', baseSt);
          runXmls = stripTrailingBreaks(runXmls);
          var bm = bmMap[map.id + '|' + id];
          var styleId = depth === 0 ? 'Title' : ('Heading' + Math.min(9, Math.max(1, depth)));
          /* 无任何可见内容的节点（例如仅作为容器的空节点）不生成空白段落，避免同级节点之间出现空行 */
          var hasVisible = depth === 0 || !!(node.text && String(node.text).replace(/[\s\u00a0\u200b-\u200d]+/g, '')) || !!node.textHtml || (node.markers && node.markers.length) || node.image || node.linkNodeId || node.hyperlink || node.linkMapId || cmIds.length;
          if (hasVisible) {
            /* 自动编号：1 / 1.1 / 1.1.1（默认开启，可在导出对话框关闭） */
            var numRun = '';
            if (opts.autoNumber !== false && depth > 0) {
              var no = nextNumber(depth);
              if (no) numRun = runXml(no + '  ', Object.assign({}, baseSt, { bold: true }));
            }
            var pPr = '<w:pPr><w:pStyle w:val="' + styleId + '"/><w:keepNext/><w:keepLines/>';
            if (depth === 0) {
              pPr += '<w:spacing w:before="0" w:after="' + (opts.wordSpacing === false ? 0 : 140) + '" w:line="380" w:lineRule="auto"/><w:jc w:val="center"/>';
            } else {
              pPr += '<w:spacing w:before="0" w:after="' + (opts.wordSpacing === false ? 0 : 50) + '" w:line="300" w:lineRule="auto"/>';
              if (opts.autoIndent !== false) pPr += '<w:ind w:left="' + (depth * 420) + '"/>';
              var al = nst.textAlign === 'center' ? 'center' : (nst.textAlign === 'right' ? 'right' : 'left');
              pPr += '<w:jc w:val="' + al + '"/>';
            }
            pPr += '<w:outlineLvl w:val="' + Math.min(8, depth) + '"/></w:pPr>';
            bodyXml.push('<w:p>' + pPr + (bm ? '<w:bookmarkStart w:id="' + (++bmSeq) + '" w:name="' + bm + '"/>' : '') + numRun + runXmls + (bm ? '<w:bookmarkEnd w:id="' + bmSeq + '"/>' : '') + '</w:p>');
          }

          /* 表格：紧接在表格节点标题之后，避免中间夹入备注/空行 */
          if (node.table && opts.tables !== false) {
            bodyXml.push(tableXml(node, theme, bColor));
          }

          /* 备注（紧凑小字，不增加段前段后） */
          if (opts.notes !== false && node.note && String(node.note).trim()) {
            var noteLines = String(node.note).replace(/\r\n?/g, '\n').split('\n');
            while (noteLines.length && noteLines[noteLines.length - 1].trim() === '') noteLines.pop();
            var noteInd = (opts.autoIndent !== false ? depth * 420 : 0) + 280;
            noteLines.forEach(function (line2, li) {
              bodyXml.push('<w:p><w:pPr><w:pStyle w:val="NoteText"/><w:spacing w:before="0" w:after="0" w:line="280" w:lineRule="auto"/><w:ind w:left="' + noteInd + '"/></w:pPr>' +
                runXml((li === 0 ? '📝 备注：' : '') + line2, { fontSize: 13, color: '6B7280', font: 'Microsoft YaHei' }) + '</w:p>');
            });
          }
          /* 节点附件：仅显示嵌入对象图标（图片附件直接嵌入图片），不再附加文件名文字 */
          if (opts.attachments !== false && node.attachments && node.attachments.length) {
            var attRuns = '';
            node.attachments.forEach(function (att) {
              if (!att || !att.dataUrl) return;
              if (att.kind === 'image' && opts.images !== false) {
                var ir = imageRunFor(att.dataUrl, att.name, att.type, '附件图片：' + (att.name || ''));
                if (ir) { if (attRuns) attRuns += runXml('  ', { fontSize: 16 }); attRuns += ir; }
                return;
              }
              var info = prepareOle(att);
              if (info) {
                if (attRuns) attRuns += runXml('  ', { fontSize: 16 });
                attRuns += oleXml(info);
              }
            });
            if (attRuns) {
              var attInd = (opts.autoIndent !== false ? depth * 420 : 0) + 280;
              bodyXml.push('<w:p><w:pPr><w:pStyle w:val="NoteText"/><w:spacing w:before="30" w:after="20" w:line="240" w:lineRule="auto"/><w:ind w:left="' + attInd + '"/></w:pPr>' + attRuns + '</w:p>');
            }
          }
          /* 子节点 */
          var kids = (idx.byId[id] && idx.byId[id].children) || [];
          kids.forEach(function (cid2) { if (map.nodes[cid2]) emitNode(cid2, depth + 1); });
        }
        if (map.nodes[map.rootId]) emitNode(map.rootId, 0);
      }
      maps.forEach(function (m, i) { emitMap(m, i); });

      /* 附件：即使 opts.attachments===false 也不调用 prepareOle；正常已收集在 oleFiles/images 中 */
      /* 批注汇总（附录）：默认不输出；仅在导出对话框勾选「保留 Word 末尾的批注汇总」时追加（正常情况只保留 Word 原生批注） */
      if (comments.length && opts.comments !== false && opts.appendComments === true) {
        bodyXml.push('<w:p><w:pPr><w:pStyle w:val="AppendixTitle"/><w:spacing w:before="160" w:after="80" w:line="340" w:lineRule="auto"/></w:pPr>' + runXml('附：批注汇总（Word 原生批注已同步，可在「审阅 → 批注」中查看 / 回复 / 解决）', { bold: true, fontSize: 14, color: '000000', font: 'Microsoft YaHei' }) + '</w:p>');
        comments.forEach(function (c, i) {
          bodyXml.push('<w:p><w:pPr><w:spacing w:before="60" w:after="0" w:line="480" w:lineRule="exact"/></w:pPr>' +
            runXml('[' + (i + 1) + '] ', { bold: true, color: '000000' }) +
            runXml((c.author || '我') + ' · ' + (c.date || '') + ' · 批注于「' + Core.truncate((c.nodeText || '节点').replace(/\s+/g, ' '), 30) + '」', { bold: true, color: '404040' }) + '</w:p>');
          bodyXml.push(mdToParagraphs(c.text, '<w:ind w:left="280"/>', { color: '404040' }));
        });
      }

      var docXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        '<w:document xmlns:w="' + NS_W + '" xmlns:r="' + NS_R + '" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w10="urn:schemas-microsoft-com:office:word">' +
        '<w:body>' + bodyXml.join('') +
        '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>' +
        '</w:body></w:document>';

      /* comments.xml */
      var commentsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:comments xmlns:w="' + NS_W + '" xmlns:r="' + NS_R + '">' +
        comments.map(function (c) {
          var initials = (c.author || '我').slice(0, 2);
          return '<w:comment w:id="' + c.id + '" w:author="' + escAttr(c.author) + '" w:date="' + c.date + '" w:initials="' + escAttr(initials) + '">' +
            mdToParagraphs(c.text, '', {}) + '</w:comment>';
        }).join('') + '</w:comments>';

      var stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="' + NS_W + '">' +
        /* 笔记风格：默认字体微软雅黑、五号左右；字号/颜色/加粗等由每个节点的字符属性（run 级别）决定 */
        '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Microsoft YaHei" w:hAnsi="Microsoft YaHei" w:eastAsia="Microsoft YaHei" w:cs="Microsoft YaHei"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:color w:val="1F2937"/><w:lang w:val="en-US" w:eastAsia="zh-CN"/></w:rPr></w:rPrDefault>' +
        '<w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="40" w:line="300" w:lineRule="auto"/><w:jc w:val="left"/></w:pPr></w:pPrDefault></w:docDefaults>' +
        '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="0" w:after="40" w:line="300" w:lineRule="auto"/><w:jc w:val="left"/></w:pPr><w:rPr><w:rFonts w:ascii="Microsoft YaHei" w:hAnsi="Microsoft YaHei" w:eastAsia="Microsoft YaHei" w:cs="Microsoft YaHei"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:color w:val="1F2937"/></w:rPr></w:style>' +
        '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
        '<w:pPr><w:keepNext/><w:spacing w:before="0" w:after="140" w:line="380" w:lineRule="auto"/><w:jc w:val="center"/><w:outlineLvl w:val="0"/></w:pPr>' +
        '<w:rPr><w:rFonts w:ascii="Microsoft YaHei" w:hAnsi="Microsoft YaHei" w:eastAsia="Microsoft YaHei" w:cs="Microsoft YaHei"/><w:b/><w:bCs/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style>' +
        (function () {
          var s = '';
          for (var lv = 1; lv <= 9; lv++) {
            s += '<w:style w:type="paragraph" w:styleId="Heading' + lv + '"><w:name w:val="heading ' + lv + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
              '<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="0" w:after="50" w:line="300" w:lineRule="auto"/><w:outlineLvl w:val="' + (lv - 1) + '"/></w:pPr>' +
              '<w:rPr><w:rFonts w:ascii="Microsoft YaHei" w:hAnsi="Microsoft YaHei" w:eastAsia="Microsoft YaHei" w:cs="Microsoft YaHei"/><w:color w:val="1F2937"/></w:rPr></w:style>';
          }
          return s;
        })() +
        '<w:style w:type="paragraph" w:styleId="NoteText"><w:name w:val="Note Text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="0" w:after="0" w:line="280" w:lineRule="auto"/><w:jc w:val="left"/></w:pPr><w:rPr><w:rFonts w:ascii="Microsoft YaHei" w:hAnsi="Microsoft YaHei" w:eastAsia="Microsoft YaHei" w:cs="Microsoft YaHei"/><w:color w:val="6B7280"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style>' +
        '<w:style w:type="paragraph" w:styleId="AppendixTitle"><w:name w:val="Appendix Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="0" w:after="80" w:line="340" w:lineRule="auto"/><w:jc w:val="left"/></w:pPr><w:rPr><w:rFonts w:ascii="Microsoft YaHei" w:hAnsi="Microsoft YaHei" w:eastAsia="Microsoft YaHei" w:cs="Microsoft YaHei"/><w:b/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr></w:style>' +
        '<w:style w:type="paragraph" w:styleId="TableCellText"><w:name w:val="Table Cell Text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="0" w:after="0" w:line="260" w:lineRule="auto"/><w:jc w:val="left"/></w:pPr><w:rPr><w:rFonts w:ascii="Microsoft YaHei" w:hAnsi="Microsoft YaHei" w:eastAsia="Microsoft YaHei" w:cs="Microsoft YaHei"/><w:color w:val="1F2937"/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr></w:style>' +
        '<w:style w:type="paragraph" w:styleId="CommentText"><w:name w:val="annotation text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="0" w:after="20" w:line="260" w:lineRule="auto"/><w:jc w:val="left"/></w:pPr><w:rPr><w:rFonts w:ascii="Microsoft YaHei" w:hAnsi="Microsoft YaHei" w:eastAsia="Microsoft YaHei" w:cs="Microsoft YaHei"/><w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr></w:style>' +
        '<w:style w:type="character" w:styleId="CommentReference"><w:name w:val="annotation reference"/><w:rPr><w:sz w:val="16"/><w:szCs w:val="16"/></w:rPr></w:style>' +
        '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="4F6BF6"/><w:u w:val="single"/></w:rPr></w:style>' +
        '</w:styles>';

      var settingsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:settings xmlns:w="' + NS_W + '">' +
        '<w:zoom w:percent="100"/><w:defaultTabStop w:val="420"/><w:characterSpacingControl w:val="compressPunctuation"/>' +
        '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>';

      /* 关系文件 */
      var docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        rels.map(function (r) {
          return '<Relationship Id="' + r.id + '" Type="' + escAttr(r.type) + '" Target="' + escAttr(r.target) + '"' + (r.external ? ' TargetMode="External"' : '') + '/>';
        }).join('') + '</Relationships>';
      var rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';

      var exts = {};
      images.forEach(function (im) { var m = /\.([a-z0-9]+)$/i.exec(im.file); if (m) exts[m[1].toLowerCase()] = true; });
      exts['png'] = true;
      var ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        Object.keys(exts).map(function (e) {
          var mime = e === 'jpg' || e === 'jpeg' ? 'image/jpeg' : (e === 'gif' ? 'image/gif' : (e === 'bmp' ? 'image/bmp' : 'image/png'));
          return '<Default Extension="' + e + '" ContentType="' + mime + '"/>';
        }).join('') +
        '<Default Extension="bin" ContentType="application/vnd.openxmlformats-officedocument.oleObject"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
        '<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>' +
        '</Types>';

      var zipFiles = [
        { name: '[Content_Types].xml', data: ct },
        { name: '_rels/.rels', data: rootRels },
        { name: 'word/document.xml', data: docXml },
        { name: 'word/styles.xml', data: stylesXml },
        { name: 'word/settings.xml', data: settingsXml },
        { name: 'word/comments.xml', data: commentsXml },
        { name: 'word/_rels/document.xml.rels', data: docRels }
      ];
      /* files 是 addRel 时追加的（OLE 等）；images 单独加 */
      files.forEach(function (f) { zipFiles.push({ name: f.file, data: f.bytes }); });
      images.forEach(function (im) { zipFiles.push({ name: im.file, data: im.bytes }); });
      var zipBytes = makeZip(zipFiles);
      var blob = new Blob([zipBytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
      var wsName = ws.name || '思维导图';
      var fname;
      if (opts.scope === 'all') fname = wsName + '-全部导图.docx';
      else if (opts.scope === 'current') fname = wsName + '-' + (Store.currentMap().title || '导图') + '.docx';
      else fname = wsName + '-' + (Store.currentMap().title || '导图') + '-含子导图.docx';
      return {
        blob: blob, bytes: zipBytes,
        filename: App.safeFilename(fname),
        stats: { maps: maps.length, images: images.length, oleObjects: oleFiles.length, comments: comments.length, rels: rels.length }
      };
    });
  }

  function exportWord(opts) {
    return buildDocx(opts).then(function (res) {
      App.downloadBlob(res.blob, res.filename);
      UI.toast('已导出 Word 文档：' + res.filename + '（含 ' + res.stats.maps + ' 张导图 · ' + res.stats.images + ' 张图片 · ' + res.stats.oleObjects + ' 个可双击打开的附件 · ' + res.stats.comments + ' 条批注）', 'success', 4200);
      return res;
    }).catch(function (e) {
      console.error('[WordExport]', e);
      UI.toast('导出 Word 失败：' + (e && e.message ? e.message : e), 'error', 3800);
      throw e;
    });
  }

  function exportWordDialog() {
    if (App.ui.editing) App.commitActiveEdit();
    var map = Store.currentMap();
    if (!map) return;
    var ws = Store.workspace;
    var kids = ws.maps.filter(function (m) { return m.parentMapId === map.id; }).length;
    var st = { scope: 'sub', notes: true, comments: true, attachments: true, images: true, tables: true, autoNumber: true, autoIndent: true, appendComments: false };
    var body = UI.el('div');
    body.appendChild(UI.el('div', { class: 'form-row' }, [UI.el('label', { text: '导出范围' })]));
    var rowScope = UI.el('div', { class: 'radio-row' });
    function radioCard(val, title, desc) {
      var lab = UI.el('label', { class: 'radio-card' + (st.scope === val ? ' active' : '') });
      var inp = UI.el('input', { type: 'radio', name: 'word-scope', value: val, checked: st.scope === val });
      lab.appendChild(inp);
      lab.appendChild(UI.el('div', {}, [UI.el('b', { text: title }), UI.el('span', { text: desc })]));
      inp.addEventListener('change', function () {
        st.scope = val;
        Array.prototype.forEach.call(rowScope.querySelectorAll('.radio-card'), function (x) { x.classList.toggle('active', x === lab); });
      });
      rowScope.appendChild(lab);
      return lab;
    }
    radioCard('current', '仅当前导图', '只导出《' + Core.truncate(map.title, 18) + '》');
    radioCard('sub', '当前导图及下级子导图（推荐）', '当前导图' + (kids ? ' + 下钻关联的 ' + kids + ' 张子导图' : '（暂无下级子导图）') + '，每张导图另起一页');
    radioCard('all', '整个工作区', '全部 ' + ws.maps.length + ' 张导图');
    body.appendChild(rowScope);

    body.appendChild(UI.el('div', { class: 'form-row', style: { marginTop: '14px', marginBottom: '4px' } }, [UI.el('label', { text: '包含内容' })]));
    var optRow = UI.el('div', { style: { display: 'flex', gap: '12px', flexWrap: 'wrap', marginLeft: '2px' } });
    [['images', '图片（原图精度，显示为图标大小）'], ['attachments', '附件（OLE 对象，可双击打开）'], ['comments', '批注（Word 原生批注，审阅 → 批注）'], ['notes', '备注'], ['tables', '表格（Word 原生可编辑表格）']].forEach(function (it) {
      var lab = UI.el('label', { class: 'check-row', style: { margin: '0' } });
      var ck = UI.el('input', { type: 'checkbox', checked: !!st[it[0]] });
      ck.addEventListener('change', function () { st[it[0]] = ck.checked; });
      lab.appendChild(ck); lab.appendChild(UI.el('span', { text: it[1] }));
      optRow.appendChild(lab);
    });
    body.appendChild(optRow);

    body.appendChild(UI.el('div', { class: 'form-row', style: { marginTop: '12px', marginBottom: '4px' } }, [UI.el('label', { text: '版式选项' })]));
    var fmtRow = UI.el('div', { style: { display: 'flex', gap: '14px', flexWrap: 'wrap', marginLeft: '2px' } });
    [['autoNumber', '自动编号（1 / 1.1 / 1.1.1）', '导出每个节点前自动加层级编号'], ['autoIndent', '按层级自动缩进', '按节点层级逐级向右缩进'], ['appendComments', '保留 Word 末尾的批注汇总（默认不勾选）', '默认不勾选：Word 只保留原生批注，不在文末额外追加批注汇总']].forEach(function (it) {
      var lab = UI.el('label', { class: 'check-row', style: { margin: '0' }, title: it[2] });
      var ck = UI.el('input', { type: 'checkbox', id: 'word-' + it[0], 'data-word-opt': it[0] });
      ck.checked = !!st[it[0]];
      ck.addEventListener('change', function () { st[it[0]] = ck.checked; });
      lab.appendChild(ck); lab.appendChild(UI.el('span', { text: it[1] }));
      fmtRow.appendChild(lab);
    });
    body.appendChild(fmtRow);

    body.appendChild(UI.el('div', { class: 'export-tip', style: { marginTop: '12px' }, text: 'Word 导出说明（笔记排版，参考导图字符样式）：\n• 文字属性：每个节点的字号、颜色、加粗、斜体、下划线与导图中设置的字符属性一致（深色底白色文字自动转为深色可读文字）；节点内选中片段的富文本颜色/字号/字体一并保留。\n• 自动编号（默认勾选）：每个节点前自动添加层级编号，形如 1 / 1.1 / 1.1.1（中心主题不编号）。\n• 自动缩进（默认勾选）：按节点层级逐级缩进。\n• 大纲层级：按节点层级使用「标题 1–9」+ 大纲级别，Word 的导航窗格 / 大纲视图可直接展开与折叠。\n• 表格：原生 Word 表格，保留合并单元格、底色、对齐与字体样式；表前表后与同级节点之间不留多余空行，可在 Word 中继续编辑。\n• 图片：嵌入原始分辨率数据（不压缩），文档中显示为图标大小，可放大或右键另存原图。\n• 附件：以 OLE Package 对象嵌入文档内部，仅显示文件类型图标，在 Word 中双击图标即可用电脑默认程序打开。\n• 批注：写入 Word 原生批注（审阅 → 批注），Markdown 已转换为可读格式；默认不勾选（Word 只保留原生批注，默认不在文末额外追加批注汇总），需要时可勾选上方「保留 Word 末尾的批注汇总」。' }));
    UI.modal({
      title: '导出 Word 文档（.docx）', width: 580, body: body, maskClose: false, resizable: true,
      buttons: [
        { text: '取消', onClick: function (a) { a.close(); } },
        { text: '导出 Word', kind: 'primary', onClick: function (a) {
            a.close();
            exportWord(st).catch(function () { /* toast already shown */ });
          } }
      ]
    });
  }

  return {
    buildDocx: buildDocx, exportWord: exportWord, exportWordDialog: exportWordDialog,
    _makeOlePackage: makeOlePackage, _makeZip: makeZip, _toHexColor: toHexColor
  };
})();
if (typeof window !== 'undefined') { window.WordExport = WordExport; }
if (typeof module !== 'undefined' && module.exports) { module.exports = WordExport; }
