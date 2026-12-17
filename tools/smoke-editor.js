/* 快速冒烟测试：加载 index.html，输出诊断并截图 */
const path = require('path');
const { launch, sleep } = require('./cdp');
const ROOT = path.resolve(__dirname, '..');

(async () => {
  const b = await launch({ width: 1440, height: 900 });
  try {
    const page = await b.newPage();
    const url = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');
    await page.goto(url, true);
    await sleep(500);
    const info = await page.eval(`(function(){
      try {
        var m = Store.currentMap();
        return {
          title: document.title, ready: !!m, map: m && m.title,
          nodes: m ? Object.keys(m.nodes).length : 0,
          maps: Store.workspace ? Store.workspace.maps.length : 0,
          L: !!Renderer.L, bounds: Renderer.L && Renderer.L.bounds,
          zoom: Math.round(App.ui.zoom*100)/100,
          domNodes: document.querySelectorAll('#node-layer .mm-node').length,
          sidebar: document.querySelectorAll('#map-list .map-item').length,
          inspChildren: document.getElementById('insp-body').children.length,
          save: document.querySelector('#save-status .txt').textContent,
          idb: Store.isUsingIdb(),
          nodeBarHidden: document.getElementById('node-bar').hidden,
          tableBarHidden: document.getElementById('table-bar').hidden,
          tableHintHidden: document.getElementById('table-hint').hidden
        };
      } catch(e) { return {err: e.message + ' ' + e.stack}; }
    })()`);
    console.log(JSON.stringify(info, null, 1));
    await page.shot(path.join(ROOT, 'tools/shots/01-editor.png'));
    console.log('errors:', page.errors.length ? page.errors : 'none');
    if (page.consoleMsgs.length) console.log('console:', page.consoleMsgs.slice(-8));
  } catch (e) {
    console.error('FAILED', e);
  } finally {
    await b.close();
  }
})();
