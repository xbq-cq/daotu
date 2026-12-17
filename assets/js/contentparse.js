/*!
 * 思图 · 附件内容解析与图片 OCR  contentparse.js
 * 为「增强查找」提供能力（尽量离线、零依赖）：
 *  - 纯文本 / Markdown / CSV / JSON / 代码等：直接解码（UTF-8，乱码自动回退 GBK/GB18030）
 *  - Word(.docx) / Excel(.xlsx) / PPT(.pptx)：解析 ZIP（浏览器原生 DecompressionStream + 中央目录）读取 XML 文字
 *  - PDF：提取 FlateDecode 流里的文本绘制指令（简单文本 PDF 可检索；扫描件 / 特殊字体 PDF 可能提取不到）
 *  - 图片：调用「设置 → OCR 图片文字识别」中配置的 API（默认兼容 OCR.Space，免费 Key；也可自定义接口）
 */
var ContentParse = (function () {
  'use strict';

  var textCache = new Map();
  var ocrCache = new Map();
  var ocrFetcher = null; // 测试可替换
  function getFetch() { return ocrFetcher || (typeof fetch !== 'undefined' ? fetch.bind(window || globalThis) : null); }

  function dataUrlToBytes(dataUrl) {
    var s = String(dataUrl || '');
    var m = /^data:([^,]*),([\s\S]*)$/.exec(s);
    if (!m) return null;
    var meta = m[1] || '', body = m[2] || '';
    var mime = (meta.split(';')[0] || 'application/octet-stream').trim().toLowerCase();
    var isB64 = /;base64/i.test(meta);
    try {
      if (isB64) {
        var bin = atob(body), out = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return { mime: mime, bytes: out };
      }
      var txt = decodeURIComponent(body), u8 = new TextEncoder().encode(txt);
      return { mime: mime, bytes: u8 };
    } catch (e) { return null; }
  }
  function extOf(name) {
    var m = /\.([a-z0-9]{1,6})$/i.exec(String(name || '').trim());
    return m ? m[1].toLowerCase() : '';
  }
  function decodeWith(bytes, enc) {
    try { return new TextDecoder(enc, { fatal: false }).decode(bytes); } catch (e) { return null; }
  }
  function decodeTextBytes(bytes, mime) {
    if (!bytes || !bytes.length) return '';
    if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) return decodeWith(bytes.subarray(2), 'utf-16le') || '';
    if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) return decodeWith(bytes.subarray(2), 'utf-16be') || '';
    if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) return decodeWith(bytes.subarray(3), 'utf-8') || '';
    var s = decodeWith(bytes, 'utf-8') || '';
    /* UTF-8 解码出现大量替换符（�）时按 GB18030/GBK 再试 */
    var bad = (s.match(/\uFFFD/g) || []).length;
    if (bad > Math.max(2, s.length * 0.02)) {
      var gb = decodeWith(bytes, 'gb18030') || decodeWith(bytes, 'gbk');
      if (gb) {
        var badGb = (gb.match(/\uFFFD/g) || []).length;
        if (badGb < bad) s = gb;
      }
    }
    return s.replace(/\u0000/g, '');
  }
  function isTextLike(mime, name) {
    if (/^text\//.test(mime || '')) return true;
    if (/^(application\/(json|xml|javascript|xhtml\+xml|x-javascript|yaml|x-yaml|sql|rtf|csv)|image\/svg\+xml)/.test(mime || '')) return true;
    var ext = extOf(name);
    return ['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'jsonl', 'xml', 'html', 'htm', 'js', 'mjs', 'ts', 'css', 'scss', 'py', 'java', 'c', 'cpp', 'h', 'cs', 'go', 'rs', 'php', 'rb', 'sh', 'bat', 'ps1', 'sql', 'yaml', 'yml', 'ini', 'conf', 'cfg', 'log', 'tex', 'srt', 'vtt', 'properties', 'gradle', 'vue', 'jsx', 'tsx'].indexOf(ext) >= 0;
  }

  /* ---------------- ZIP（docx / xlsx / pptx） ---------------- */
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function zipDirectory(bytes) {
    var len = bytes.length;
    var eocd = -1;
    for (var i = len - 22; i >= Math.max(0, len - 22 - 65535); i--) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) { eocd = i; break; }
    }
    if (eocd < 0) return null;
    var count = u16(bytes, eocd + 10), cdOff = u32(bytes, eocd + 16);
    var entries = {}, pos = cdOff;
    for (var k = 0; k < count && pos + 46 <= len; k++) {
      if (!(bytes[pos] === 0x50 && bytes[pos + 1] === 0x4b && bytes[pos + 2] === 0x01 && bytes[pos + 3] === 0x02)) break;
      var method = u16(bytes, pos + 10), compSize = u32(bytes, pos + 20), nameLen = u16(bytes, pos + 28), extraLen = u16(bytes, pos + 30), cmLen = u16(bytes, pos + 32), lo = u32(bytes, pos + 42);
      var nameBytes = bytes.subarray(pos + 46, pos + 46 + nameLen);
      var name = decodeWith(nameBytes, 'utf-8') || '';
      entries[name] = { name: name, method: method, compSize: compSize, localOffset: lo };
      pos += 46 + nameLen + extraLen + cmLen;
    }
    return entries;
  }
  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('当前浏览器不支持解压 ZIP（需要较新的 Chrome / Edge）');
    var ds = new DecompressionStream('deflate-raw');
    var stream = new Blob([bytes]).stream().pipeThrough(ds);
    var buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  }
  async function zipRead(bytes, entries, name) {
    var e = entries[name];
    if (!e) return null;
    var lo = e.localOffset;
    if (!(bytes[lo] === 0x50 && bytes[lo + 1] === 0x4b && bytes[lo + 2] === 0x03 && bytes[lo + 3] === 0x04)) return null;
    var nl = u16(bytes, lo + 26), el = u16(bytes, lo + 28);
    var start = lo + 30 + nl + el;
    var data = bytes.subarray(start, start + e.compSize);
    if (e.method === 0) return data;
    if (e.method === 8) return await inflateRaw(data);
    return null;
  }
  function xmlToText(xml) {
    return String(xml || '')
      .replace(/<w:tab\b[^>]*\/>/g, '\t')
      .replace(/<w:br\b[^>]*\/>/g, '\n')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<\/a:p>/g, '\n')
      .replace(/<\/text:p>/g, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  }
  async function docxText(bytes) {
    var entries = zipDirectory(bytes); if (!entries) return '';
    var names = Object.keys(entries).filter(function (n) { return /^word\/(document\d*|header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(n) || /^word\/comments\.xml$/.test(n); });
    var parts = [];
    for (var i = 0; i < names.length; i++) {
      var data = await zipRead(bytes, entries, names[i]);
      if (data) parts.push(xmlToText(decodeWith(data, 'utf-8') || ''));
    }
    return parts.join('\n');
  }
  async function xlsxText(bytes) {
    var entries = zipDirectory(bytes); if (!entries) return '';
    var parts = [];
    var names = Object.keys(entries).filter(function (n) { return /^xl\/(sharedStrings\.xml|workbook\.xml|worksheets\/sheet\d+\.xml)$/.test(n); });
    for (var i = 0; i < names.length; i++) {
      var data = await zipRead(bytes, entries, names[i]);
      if (data) parts.push(xmlToText(decodeWith(data, 'utf-8') || ''));
    }
    return parts.join('\n');
  }
  async function pptxText(bytes) {
    var entries = zipDirectory(bytes); if (!entries) return '';
    var parts = [];
    var names = Object.keys(entries).filter(function (n) { return /^ppt\/(slides\/slide\d+\.xml|notesSlides\/notesSlide\d+\.xml)$/.test(n); });
    names.sort();
    for (var i = 0; i < names.length; i++) {
      var data = await zipRead(bytes, entries, names[i]);
      if (data) parts.push(xmlToText(decodeWith(data, 'utf-8') || ''));
    }
    return parts.join('\n');
  }

  /* ---------------- PDF 文本提取（尽力而为） ---------------- */
  function pdfLiteralToText(s) {
    return String(s || '').replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, function (m, g) {
      if (/^[0-7]+$/.test(g)) return String.fromCharCode(parseInt(g, 8));
      return { n: '\n', r: '\r', t: '\t', b: '', f: '', '(': '(', ')': ')', '\\': '\\' }[g] || g;
    });
  }
  function textFromPdfOps(str) {
    var out = '';
    var re = /\[((?:\\.|[^\]\\])*)\]\s*TJ|\(((?:\\.|[^()\\])*)\)\s*Tj|\(((?:\\.|[^()\\])*)\)\s*'/g, m;
    while ((m = re.exec(str))) {
      if (m[1] != null) {
        var arr = m[1], sub, re2 = /\(((?:\\.|[^()\\])*)\)/g, seg = '';
        while ((sub = re2.exec(arr))) seg += pdfLiteralToText(sub[1]);
        out += seg + ' ';
      } else out += pdfLiteralToText(m[2] != null ? m[2] : m[3]) + ' ';
    }
    return out;
  }
  async function pdfText(bytes) {
    var bin = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    var textParts = [], pos = 0;
    while (true) {
      var sIdx = bin.indexOf('stream', pos);
      if (sIdx < 0) break;
      var dataStart = sIdx + 6;
      if (bin.charAt(dataStart) === '\r') dataStart++;
      if (bin.charAt(dataStart) === '\n') dataStart++;
      var eIdx = bin.indexOf('endstream', dataStart);
      if (eIdx < 0) break;
      var dict = bin.slice(Math.max(0, sIdx - 400), sIdx);
      var raw = null;
      try {
        if (/FlateDecode/.test(dict)) raw = await inflateRaw(bytes.subarray(dataStart, eIdx));
        else raw = bytes.subarray(dataStart, eIdx);
      } catch (e) { raw = null; }
      if (raw) {
        var content = '';
        var cc = 0x8000;
        for (var j = 0; j < raw.length; j += cc) content += String.fromCharCode.apply(null, raw.subarray(j, j + cc));
        if (/(Tj|TJ)\b/.test(content)) {
          var t = textFromPdfOps(content);
          if (t.trim()) {
            /* PDF 文本操作符里的字节可能是 UTF-8（中文）或 Latin-1；尝试按 UTF-8 还原中文 */
            try {
              var lb = new Uint8Array(t.length);
              for (var ti = 0; ti < t.length; ti++) lb[ti] = t.charCodeAt(ti) & 0xFF;
              var dec = decodeTextBytes(lb, '');
              if (dec && (dec.match(/\uFFFD/g) || []).length <= (t.match(/\uFFFD/g) || []).length) t = dec;
            } catch (e) { /* ignore */ }
            textParts.push(t);
          }
        }
      }
      pos = eIdx + 9;
    }
    return textParts.join('\n');
  }

  function cacheKey(att) {
    var u = String(att && att.dataUrl || '');
    return (att && att.name || '') + '|' + u.length + '|' + u.slice(-48);
  }
  /* 提取附件可检索文本（结果缓存）；支持 txt/md/csv/代码、docx/xlsx/pptx、pdf 与部分 html/xml */
  function extractText(att) {
    if (!att || !att.dataUrl) return Promise.resolve('');
    var key = cacheKey(att);
    if (textCache.has(key)) return textCache.get(key);
    var p = (async function () {
      var parts = dataUrlToBytes(att.dataUrl);
      if (!parts) return '';
      var mime = (att.type || parts.mime || '').toLowerCase();
      var ext = extOf(att.name || '') || (mime === 'text/plain' ? 'txt' : '');
      var bytes = parts.bytes;
      if (ext === 'docx' || mime.indexOf('wordprocessingml') >= 0) return await docxText(bytes);
      if (ext === 'xlsx' || mime.indexOf('spreadsheetml') >= 0) return await xlsxText(bytes);
      if (ext === 'pptx' || mime.indexOf('presentationml') >= 0) return await pptxText(bytes);
      if (ext === 'pdf' || mime === 'application/pdf') return await pdfText(bytes);
      if (isTextLike(mime, att.name)) {
        var t = decodeTextBytes(bytes, mime);
        if (ext === 'html' || ext === 'htm' || mime === 'text/html') t = t.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
        return t;
      }
      return '';
    })().catch(function () { return ''; });
    textCache.set(key, p);
    return p;
  }
  function supportsText(att) {
    if (!att) return false;
    var mime = String(att.type || '').toLowerCase(), ext = extOf(att.name || '');
    return isTextLike(mime, att.name) || ['docx', 'xlsx', 'pptx', 'pdf'].indexOf(ext) >= 0 || /wordprocessingml|spreadsheetml|presentationml|pdf/.test(mime);
  }
  function supportsOcr(att) {
    if (!att) return false;
    var mime = String(att.type || '').toLowerCase(), ext = extOf(att.name || '');
    if (att.kind === 'image') return true;
    return /^image\//.test(mime) && ext !== 'svg';
  }

  /* ---------------- OCR 图片文字识别（可配置 API） ---------------- */
  function getOcrConfig() {
    try {
      var ws = (typeof Store !== 'undefined' && Store.workspace) ? Store.workspace : null;
      var cfg = ws && ws.settings && ws.settings.ocr;
      if (!cfg || typeof cfg !== 'object') return null;
      return {
        provider: cfg.provider || 'ocrspace',
        apiKey: String(cfg.apiKey || '').trim(),
        endpoint: String(cfg.endpoint || '').trim(),
        language: String(cfg.language || 'chs').trim() || 'chs'
      };
    } catch (e) { return null; }
  }
  function ocrReady(cfg) {
    cfg = cfg || getOcrConfig();
    if (!cfg || !cfg.apiKey) return false;
    if (cfg.provider === 'custom' && !cfg.endpoint) return false;
    return true;
  }
  async function ocrImage(dataUrl, cfg, fetchImpl) {
    cfg = cfg || getOcrConfig();
    if (!ocrReady(cfg)) throw new Error('尚未配置图片 OCR API（请在「文件 → 设置 → OCR 图片文字识别」中填写 API Key）');
    var f = fetchImpl || getFetch();
    if (!f) throw new Error('当前环境不支持网络请求');
    var text = '';
    if (cfg.provider === 'custom') {
      var res = await f(cfg.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.apiKey },
        body: JSON.stringify({ image: dataUrl, language: cfg.language || 'chs' })
      });
      var raw = await res.text();
      if (!res.ok) throw new Error('OCR 接口错误 ' + res.status + '：' + raw.slice(0, 120));
      try {
        var j = JSON.parse(raw);
        if (typeof j === 'string') text = j;
        else if (j.text) text = String(j.text);
        else if (j.result && typeof j.result === 'string') text = j.result;
        else if (j.result && j.result.text) text = String(j.result.text);
        else if (j.data && typeof j.data === 'string') text = j.data;
        else if (j.data && j.data.text) text = String(j.data.text);
        else if (Array.isArray(j.words_result)) text = j.words_result.map(function (w) { return w.words || ''; }).join('\n');
        else if (Array.isArray(j.words)) text = j.words.join(' ');
        else text = raw;
      } catch (e) { text = raw; }
      return String(text || '').trim();
    }
    /* OCR.Space（ocr.space/ocrapi 可免费申请 Key：每月 25,000 次） */
    var endpoint = cfg.endpoint || 'https://api.ocr.space/parse/image';
    var form = new FormData();
    form.append('apikey', cfg.apiKey);
    form.append('language', cfg.language || 'chs');
    form.append('isOverlayRequired', 'false');
    form.append('OCREngine', '2');
    form.append('scale', 'true');
    form.append('base64Image', dataUrl);
    var resp = await f(endpoint, { method: 'POST', body: form });
    var out = await resp.text();
    if (!resp.ok) throw new Error('OCR 请求失败 ' + resp.status + '：' + out.slice(0, 120));
    var json;
    try { json = JSON.parse(out); } catch (e) { throw new Error('OCR 返回不是 JSON：' + out.slice(0, 100)); }
    if (json.IsErroredOnProcessing) {
      var msg = Array.isArray(json.ErrorMessage) ? json.ErrorMessage.join('; ') : String(json.ErrorMessage || 'OCR 识别失败');
      throw new Error(msg);
    }
    var arr = json.ParsedResults || [];
    text = arr.map(function (r) { return r.ParsedText || ''; }).join('\n');
    return text.trim();
  }
  function extractImageText(att, cfg) {
    if (!att || !att.dataUrl || !supportsOcr(att)) return Promise.resolve('');
    cfg = cfg || getOcrConfig();
    if (!ocrReady(cfg)) return Promise.resolve('');
    var key = cacheKey(att) + '|' + cfg.provider + '|' + cfg.language + '|' + cfg.endpoint;
    if (ocrCache.has(key)) return ocrCache.get(key);
    var p = ocrImage(att.dataUrl, cfg).catch(function (e) { return { error: e && e.message ? e.message : String(e) }; });
    ocrCache.set(key, p);
    return p;
  }
  function clearCache() { textCache.clear(); ocrCache.clear(); }
  function setFetcher(fn) { ocrFetcher = fn || null; }

  return {
    dataUrlToBytes: dataUrlToBytes, decodeTextBytes: decodeTextBytes, isTextLike: isTextLike,
    extractText: extractText, supportsText: supportsText, supportsOcr: supportsOcr,
    ocrImage: ocrImage, ocrReady: ocrReady, getOcrConfig: getOcrConfig,
    extractImageText: extractImageText, clearCache: clearCache, setFetcher: setFetcher,
    _zipDirectory: zipDirectory, _zipRead: async function (att, name) {
      var p = dataUrlToBytes(att.dataUrl); if (!p) return null;
      var entries = zipDirectory(p.bytes); if (!entries) return null;
      var d = await zipRead(p.bytes, entries, name);
      return d ? new TextDecoder('utf-8').decode(d) : null;
    }
  };
})();
if (typeof window !== 'undefined') window.ContentParse = ContentParse;
if (typeof module !== 'undefined' && module.exports) module.exports = ContentParse;
