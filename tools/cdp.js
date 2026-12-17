/* 极简 CDP 驱动：Node 22 内置 WebSocket/fetch + 无头 Chrome，用于本地自动化测试与截图 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const CHROME_PATHS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'
];
function chromePath() {
  for (const p of CHROME_PATHS) if (fs.existsSync(p)) return p;
  throw new Error('找不到 Chrome / Edge');
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Conn {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.listeners = [];
    ws.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.id && this.pending.has(m.id)) {
        const { res, rej } = this.pending.get(m.id); this.pending.delete(m.id);
        if (m.error) rej(new Error(m.error.message || JSON.stringify(m.error))); else res(m.result);
      } else {
        this.listeners.forEach((fn) => { try { fn(m); } catch (e) { /* ignore */ } });
      }
    });
  }
  send(method, params, sessionId) {
    return new Promise((res, rej) => {
      const id = ++this.id;
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params: params || {}, sessionId }));
    });
  }
}

async function launch(opts = {}) {
  const port = opts.port || 9333;
  const width = opts.width || 1440, height = opts.height || 900;
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'situ-cdp-'));
  const args = [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--disable-sync', '--mute-audio',
    '--remote-debugging-port=' + port, '--user-data-dir=' + profileDir,
    '--window-size=' + width + ',' + height, '--force-device-scale-factor=1',
    '--allow-file-access-from-files',
    'about:blank'
  ];
  const proc = spawn(chromePath(), args, { stdio: 'ignore' });
  let ver = null;
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch('http://127.0.0.1:' + port + '/json/version'); if (r.ok) { ver = await r.json(); break; } } catch (e) { /* retry */ }
    await sleep(150);
  }
  if (!ver) { try { proc.kill(); } catch (e) {} throw new Error('Chrome DevTools 未就绪'); }
  const ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', () => res()); ws.addEventListener('error', () => rej(new Error('WebSocket 连接失败'))); });
  const conn = new Conn(ws);

  async function newPage(url) {
    const { targetId } = await conn.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await conn.send('Target.attachToTarget', { targetId, flatten: true });
    const S = (m, p) => conn.send(m, p, sessionId);
    const errors = [], consoleMsgs = [];
    conn.listeners.push((m) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        errors.push('EXCEPTION: ' + (d.exception && d.exception.description ? d.exception.description : d.text) + ' @' + (d.url || '') + ':' + d.lineNumber);
      } else if (m.method === 'Runtime.consoleAPICalled') {
        const txt = m.params.args.map((a) => a.value !== undefined ? String(a.value) : (a.description || a.type)).join(' ');
        consoleMsgs.push(m.params.type + ': ' + txt);
        if (m.params.type === 'error') errors.push('CONSOLE: ' + txt);
      } else if (m.method === 'Log.entryAdded') {
        const e = m.params.entry;
        if (e.level === 'error') errors.push('LOG: ' + e.text + ' ' + (e.url || ''));
      }
    });
    await S('Page.enable'); await S('Runtime.enable'); await S('Log.enable');
    await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

    const page = {
      sessionId, errors, consoleMsgs, width, height,
      send: S,
      async eval(expr) {
        const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
        if (r.exceptionDetails) {
          const d = r.exceptionDetails;
          throw new Error('eval 异常: ' + (d.exception && d.exception.description ? d.exception.description : d.text));
        }
        return r.result ? r.result.value : undefined;
      },
      async goto(u, waitApp) {
        await S('Page.navigate', { url: u });
        for (let i = 0; i < 80; i++) {
          await sleep(100);
          try {
            const st = await page.eval('document.readyState');
            if (st === 'complete') break;
          } catch (e) { /* loading */ }
        }
        if (waitApp) {
          for (let i = 0; i < 60; i++) {
            try {
              const ok = await page.eval("typeof Store !== 'undefined' && !!Store.workspace && !!Renderer.L");
              if (ok) break;
            } catch (e) { /* not ready */ }
            await sleep(100);
          }
        }
        await sleep(250);
      },
      async reload() { await S('Page.reload', {}); await sleep(900); },
      async shot(file) {
        const r = await S('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
        return file;
      },
      async mouseMove(x, y, buttons) {
        await S('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: buttons ? 'left' : 'none', buttons: buttons || 0 });
      },
      async mouseDown(x, y, opts2 = {}) {
        await S('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: opts2.button || 'left', buttons: opts2.buttons != null ? opts2.buttons : 1, clickCount: 1, modifiers: opts2.modifiers || 0 });
      },
      async mouseUp(x, y, opts2 = {}) {
        await S('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: opts2.button || 'left', buttons: 0, clickCount: 1, modifiers: opts2.modifiers || 0 });
      },
      async click(x, y, opts2 = {}) {
        const mod = opts2.modifiers || 0;
        await page.mouseMove(x, y);
        await page.mouseDown(x, y, { modifiers: mod });
        await page.mouseUp(x, y, { modifiers: mod });
        await sleep(opts2.wait || 150);
      },
      async dblclick(x, y) {
        await page.mouseMove(x, y);
        await page.mouseDown(x, y); await page.mouseUp(x, y);
        await S('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 2 });
        await S('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 2 });
        await sleep(180);
      },
      async contextClick(x, y) {
        await page.mouseMove(x, y);
        await S('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'right', buttons: 2, clickCount: 1 });
        await S('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'right', buttons: 0, clickCount: 1 });
        await sleep(200);
      },
      async drag(x1, y1, x2, y2, steps = 8) {
        await page.mouseMove(x1, y1);
        await page.mouseDown(x1, y1);
        for (let i = 1; i <= steps; i++) {
          await page.mouseMove(x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * i / steps, 1);
          await sleep(25);
        }
        await page.mouseUp(x2, y2);
        await sleep(200);
      },
      async clickSel(selector) {
        const r = await page.eval("(function(){var e=document.querySelector(" + JSON.stringify(selector) + "); if(!e) return null; var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()");
        if (!r) throw new Error('找不到元素: ' + selector);
        await page.click(r.x, r.y);
      },
      async key(key, opts2 = {}) {
        const mods = opts2.modifiers || 0;
        const vk = opts2.code || key;
        const base = { key, code: vk, windowsVirtualKeyCode: opts2.vk || 0, nativeVirtualKeyCode: opts2.vk || 0, modifiers: mods };
        await S('Input.dispatchKeyEvent', Object.assign({ type: 'rawKeyDown' }, base));
        if (opts2.text) await S('Input.dispatchKeyEvent', Object.assign({ type: 'char', text: opts2.text }, base));
        await S('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
        await sleep(opts2.wait || 120);
      },
      async insertText(text) { await S('Input.insertText', { text }); await sleep(100); }
    };
    if (url) await page.goto(url);
    return page;
  }

  async function close() {
    try { await conn.send('Browser.close'); } catch (e) { /* ignore */ }
    await sleep(300);
    try { proc.kill(); } catch (e) { /* ignore */ }
    try { ws.close(); } catch (e) { /* ignore */ }
    setTimeout(() => { try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch (e) { /* ignore */ } }, 400);
  }
  return { newPage, close, conn };
}

module.exports = { launch, sleep, chromePath };
