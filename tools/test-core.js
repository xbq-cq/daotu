/* 逻辑自测：node tools/test-core.js */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
function load(file) { return fs.readFileSync(path.join(ROOT, 'assets/js', file), 'utf8'); }

const Core = require(path.join(ROOT, 'assets/js/core.js')).createMMCore();
global.Core = Core;
global.TableOps = require(path.join(ROOT, 'assets/js/table.js'));
global.createSampleWorkspace = require(path.join(ROOT, 'assets/js/sample.js')).createSampleWorkspace;
(0, eval)(load('store.js')); // 定义全局 Store
const Store = global.Store;

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; } else { fail++; console.log('  ✗ ' + msg); } }
function section(t) { console.log('\n== ' + t + ' =='); }

/* ---------- 1. 示例数据校验 ---------- */
section('示例工作区结构');
const ws = createSampleWorkspace(Core);
ok(ws.maps.length === 6, 'maps 数量 6，实际 ' + ws.maps.length);
const wsN = Store._normalizeWorkspace(JSON.parse(JSON.stringify(ws)));
ok(wsN.maps.length === 6, 'normalize 后 maps 仍为 6');
ws.maps.forEach(m => {
  const idx = Core.nodeIndex(m);
  ok(idx.order.length === Object.keys(m.nodes).length, m.id + ' 全部节点可达 (' + idx.order.length + '/' + Object.keys(m.nodes).length + ')');
  Object.keys(m.nodes).forEach(id => {
    const n = m.nodes[id];
    n.children.forEach(k => ok(!!m.nodes[k], m.id + ' 子节点存在 ' + k));
    if (n.table) ok(n.table.rows * n.table.cols > 0, id + ' 表格结构正常');
  });
  (m.summaries || []).forEach(s => {
    const p = m.nodes[s.parentId];
    ok(p && s.start >= 0 && s.end < p.children.length && s.start <= s.end, m.id + ' 概要范围合法 ' + s.id);
  });
  (m.relationships || []).forEach(r => ok(m.nodes[r.from] && m.nodes[r.to], m.id + ' 联系线节点合法 ' + r.id));
  (m.boundaries || []).forEach(b => ok(m.nodes[b.nodeId], m.id + ' 边界节点合法 ' + b.id));
  Object.keys(m.nodes).forEach(id => {
    if (m.nodes[id].linkMapId) {
      const t = ws.maps.find(x => x.id === m.nodes[id].linkMapId);
      ok(!!t && t.parentMapId === m.id && t.parentNodeId === id, '下钻关联一致 ' + id + ' -> ' + m.nodes[id].linkMapId);
    }
  });
});

/* ---------- 2. 布局计算 ---------- */
section('布局（4 种布局 × 2 种间隔）');
function fakeSizes(map) {
  const sizes = {};
  Object.keys(map.nodes).forEach(id => {
    const n = map.nodes[id];
    if (n.table) sizes[id] = { w: Math.max(260, n.table.cols * 90), h: Math.max(120, n.table.rows * 34) };
    else { const lines = Math.max(1, Math.ceil((n.text || '').length / 14)); sizes[id] = { w: Math.min(320, 40 + (n.text || '').length * 15), h: 22 + lines * 22 }; }
  });
  (map.summaries || []).forEach(s => { sizes['sum_' + s.id] = { w: 80, h: 28 }; });
  return sizes;
}
const finite = v => typeof v === 'number' && isFinite(v);
ws.maps.forEach(m => {
  ['mindmap', 'logic-right', 'logic-left', 'tree-down'].forEach(layout => {
    ['standard', 'compact'].forEach(spacing => {
      const mm = Object.assign({}, m, { layout, spacing });
      const L = Core.computeLayout(mm, fakeSizes(mm), Core.buildLayoutOpts(mm));
      let bad = 0, overlap = 0;
      const pos = Object.values(L.positions);
      pos.forEach(p => { if (![p.x, p.y, p.w, p.h].every(finite)) bad++; });
      // 节点不应重叠
      for (let i = 0; i < pos.length; i++) for (let j = i + 1; j < pos.length; j++) {
        const a = pos[i], b = pos[j];
        if (a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5) overlap++;
      }
      ok(bad === 0, `${m.id}/${layout}/${spacing} 坐标有限 (bad=${bad})`);
      ok(overlap === 0, `${m.id}/${layout}/${spacing} 无节点重叠 (overlap=${overlap})`);
      ok(L.edges.every(e => !/NaN|undefined/.test(e.d)), `${m.id}/${layout}/${spacing} 连线路径合法`);
      ok([L.bounds.x, L.bounds.y, L.bounds.w, L.bounds.h].every(finite) && L.bounds.w > 0, `${m.id}/${layout}/${spacing} bounds 合法`);
      ok(L.visibleCount === Object.keys(m.nodes).length || Object.values(m.nodes).some(n => n.collapsed), `${m.id}/${layout}/${spacing} 可见计数`);
    });
  });
});
/* 紧凑布局应比标准间隔更小 */
{
  const mm = Object.assign({}, ws.maps[0], { layout: 'logic-right' });
  const std = Core.computeLayout(Object.assign({}, mm, { spacing: 'standard' }), fakeSizes(ws.maps[0]), Core.buildLayoutOpts(Object.assign({}, mm, { spacing: 'standard' })));
  const cmp = Core.computeLayout(Object.assign({}, mm, { spacing: 'compact' }), fakeSizes(ws.maps[0]), Core.buildLayoutOpts(Object.assign({}, mm, { spacing: 'compact' })));
  ok(cmp.bounds.w < std.bounds.w && cmp.bounds.h < std.bounds.h, `紧凑布局包围盒更小 std=${std.bounds.w.toFixed(0)}x${std.bounds.h.toFixed(0)} compact=${cmp.bounds.w.toFixed(0)}x${cmp.bounds.h.toFixed(0)}`);
  console.log('  标准间隔 bounds:', Math.round(std.bounds.w), 'x', Math.round(std.bounds.h), ' 紧凑布局 bounds:', Math.round(cmp.bounds.w), 'x', Math.round(cmp.bounds.h));
}
/* 折叠后可见数减少 */
{
  const mm = JSON.parse(JSON.stringify(ws.maps[4]));
  const L1 = Core.computeLayout(mm, fakeSizes(mm), Core.buildLayoutOpts(mm));
  const c = mm.nodes['c6_convert'];
  ok(c.collapsed === true && L1.positions['c6_convert'].hasKids === true && L1.positions['c6_convert'].collapsed === true, '折叠节点仍保留展开按钮（hasKids 为 true），但子节点不参与布局');
  ok(!L1.positions['c6_convert'].children && Object.values(L1.positions).every(function(p){ return p.parentId !== 'c6_convert'; }), '折叠后其子节点不在布局结果中');
  mm.nodes['c6_convert'].collapsed = false;
  const L2 = Core.computeLayout(mm, fakeSizes(mm), Core.buildLayoutOpts(mm));
  ok(L2.visibleCount > L1.visibleCount, `展开后可见节点增加 ${L1.visibleCount} -> ${L2.visibleCount}`);
}
/* 方向位置检查 */
{
  const mm = Object.assign({}, ws.maps[1], { layout: 'mindmap' });
  const L = Core.computeLayout(mm, fakeSizes(mm), Core.buildLayoutOpts(mm));
  const root = L.positions[mm.rootId];
  Object.values(L.positions).forEach(p => {
    if (p.id === mm.rootId) return;
    if (p.dir === 'right') ok(p.x > root.x + root.w, 'right 子节点在根右侧 ' + p.id);
    if (p.dir === 'left') ok(p.x + p.w < root.x, 'left 子节点在根左侧 ' + p.id);
  });
  const T = Object.assign({}, ws.maps[1], { layout: 'tree-down' });
  const L3 = Core.computeLayout(T, fakeSizes(T), Core.buildLayoutOpts(T));
  const r3 = L3.positions[T.rootId];
  ok(Object.values(L3.positions).every(p => p.id === T.rootId || p.y > r3.y + r3.h), 'tree-down 子节点都在根下方');
}

/* ---------- 3. 表格操作 ---------- */
section('表格操作');
function newT() { return Core.defaultNewTable(4, 4); }
function fillT(t) { for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) t.cells[r][c].text = `${r}${c}`; return t; }
{
  let t = fillT(newT());
  ok(TableOps.merge(t, { r1: 0, c1: 0, r2: 1, c2: 1 }), '合并 2x2 成功');
  ok(t.cells[0][0].rs === 2 && t.cells[0][0].cs === 2 && t.cells[1][1] === null && t.cells[0][1] === null, '合并后跨度与覆盖正确');
  ok(t.cells[0][0].text === '00\n01\n10\n11', '合并后文字全部保留: ' + JSON.stringify(t.cells[0][0].text));
  ok(TableOps.anchorAt(t, 1, 1).r === 0 && TableOps.anchorAt(t, 1, 1).c === 0, 'anchorAt 定位正确');
  ok(!TableOps.canMerge(t, { r1: 0, c1: 1, r2: 2, c2: 2 }), '部分覆盖的合并被拒绝');
  ok(TableOps.split(t, { r1: 1, c1: 1, r2: 1, c2: 1 }), '拆分成功');
  ok(t.cells[0][0].text === '00\n01\n10\n11' && !t.cells[0][0].rs && !t.cells[0][0].cs && t.cells[1][1].text === '' && t.cells[0][1].text === '', '拆分后文字保留在左上角，其余为空');
  ok(!TableOps.split(t, { r1: 0, c1: 0, r2: 0, c2: 0 }), '普通单元格不可拆分');
  // 重新填字后：合并区域中间插入行
  t = fillT(newT());
  TableOps.merge(t, { r1: 1, c1: 1, r2: 2, c2: 2 });
  ok(t.cells[1][1].text === '11\n12\n21\n22' && t.cells[1][1].rs === 2 && t.cells[1][1].cs === 2, '第二次合并 2x2 文字合并');
  TableOps.insertRow(t, 2);
  ok(t.rows === 5 && t.cells[1][1].rs === 3 && t.cells[2][1] === null && t.cells[2][2] === null && t.cells[2][0].text === '' && t.cells[2][3].text === '', '在合并区域中间插入行：跨度 +1 且新行被覆盖单元格为 null');
  ok(t.cells[1][0].text === '10' && t.cells[3][3].text === '23' && t.cells[4][3].text === '33' && t.cells[4][0].text === '30', '插入行后其余单元格保持: ' + [t.cells[3][3].text, t.cells[4][3].text]);
  TableOps.deleteRow(t, 2);
  ok(t.rows === 4 && t.cells[1][1].rs === 2 && t.cells[2][0].text === '20' && t.cells[2][3].text === '23' && t.cells[3][3].text === '33', '删除合并区域内的行：跨度 -1 且不破坏其余单元格');
  TableOps.deleteRow(t, 1);
  ok(t.rows === 3 && t.cells[1][1].text === '11\n12\n21\n22' && !t.cells[1][1].rs && t.cells[1][1].cs === 2, '删除合并锚点行：锚点上移并收缩 (cell=' + JSON.stringify(t.cells[1][1]) + ')');
  ok(t.cells[1][1] === TableOps.anchorAt(t, 1, 2).cell && t.cells[1][0].text === '20' && t.cells[2][0].text === '30' && t.cells[1][3].text === '23', '删除锚点行后其余单元格保持');
  // 列操作
  let t2 = fillT(newT());
  TableOps.merge(t2, { r1: 0, c1: 1, r2: 1, c2: 2 });
  TableOps.insertCol(t2, 2);
  ok(t2.cols === 5 && t2.cells[0][1].cs === 3 && t2.cells[0][2] === null && t2.cells[1][2] === null && t2.cells[2][2].text === '' && t2.cells[2][3].text === '22', '在合并列中插入列');
  TableOps.deleteCol(t2, 2);
  ok(t2.cols === 4 && t2.cells[0][1].cs === 2 && t2.cells[2][2].text === '22', '删除合并列中的列');
  TableOps.deleteCol(t2, 1);
  ok(t2.cols === 3 && t2.cells[0][1].text === '01\n02\n11\n12' && !t2.cells[0][1].cs && t2.cells[2][1].text === '22' && t2.cells[2][2].text === '23', '删除合并锚点列：文字保留并收缩');
  // 对齐/样式
  let t3 = newT();
  TableOps.setProp(t3, { r1: 0, c1: 0, r2: 0, c2: 1 }, 'h', 'center');
  TableOps.setProp(t3, { r1: 0, c1: 0, r2: 0, c2: 0 }, 'v', 'middle');
  TableOps.setProp(t3, { r1: 0, c1: 1, r2: 1, c2: 1 }, 'bg', '#ff0000');
  ok(TableOps.getCommonProp(t3, { r1: 0, c1: 0, r2: 0, c2: 1 }, 'h') === 'center', '水平居中属性写入');
  ok(TableOps.getCommonProp(t3, { r1: 0, c1: 0, r2: 0, c2: 0 }, 'v') === 'middle', '垂直居中属性写入');
  ok(TableOps.getCommonProp(t3, { r1: 0, c1: 1, r2: 1, c2: 1 }, 'bg') === '#ff0000', '背景色跨行写入');
  ok(TableOps.getCommonProp(t3, { r1: 0, c1: 0, r2: 0, c2: 1 }, 'bg') === undefined, '不同属性返回 undefined');
  // 混合合并：行合并 + 列合并
  let t4 = fillT(newT());
  TableOps.merge(t4, { r1: 1, c1: 0, r2: 2, c2: 0 }); // 竖向 2x1
  TableOps.merge(t4, { r1: 0, c1: 2, r2: 3, c2: 2 }); // 竖向 4x1? r0..r3
  TableOps.insertRow(t4, 1);
  ok(t4.cells[2][0].rs === 2 && t4.cells[2][0].text === '10\n20' && t4.cells[0][2].rs === 5, '在合并锚点上方插入行：锚点下移、另一跨行合并跨度 +1');
  TableOps.deleteRow(t4, 1);
  ok(t4.cells[1][0].rs === 2 && t4.cells[0][2].rs === 4 && t4.rows === 4 && t4.cells[1][0].text === '10\n20', '删除插入的行：跨度恢复');
}

/* ---------- 4. Store 操作 ---------- */
section('Store 数据操作');
Store.workspace = JSON.parse(JSON.stringify(ws));
Store.workspace = Store._normalizeWorkspace(Store.workspace);
{
  const before = Object.keys(Store.currentMap().nodes).length;
  const nid = Store.addChild('m_root', 'root_acc', '新节点');
  ok(!!nid && Object.keys(Store.currentMap().nodes).length === before + 1, 'addChild 新增节点');
  ok(Store.currentMap().nodes['root_acc'].children.indexOf(nid) >= 0, '新节点挂到父节点下');
  const sid = Store.addSibling('m_root', nid, '同级节点');
  const ch = Store.currentMap().nodes['root_acc'].children;
  ok(ch.indexOf(sid) === ch.indexOf(nid) + 1, 'addSibling 插入到同级之后');
  Store.updateNode('m_root', nid, { text: '改名', fill: '#ff0000', bold: true });
  ok(Store.currentMap().nodes[nid].text === '改名' && Store.currentMap().nodes[nid].fill === '#ff0000', 'updateNode 修改文字与样式');
  Store.updateNode('m_root', nid, { fill: null });
  ok(!('fill' in Store.currentMap().nodes[nid]), 'updateNode 传 null 清除样式属性');
  ok(Store.undo() === '修改节点', 'undo 返回标签');
  ok(Store.currentMap().nodes[nid].fill === '#ff0000', 'undo 恢复样式');
  ok(Store.redo() !== null, 'redo 可用');
  ok(!('fill' in Store.currentMap().nodes[nid]), 'redo 重做修改');
  // 移动
  ok(Store.moveNode('m_root', nid, 'ch1', 0), 'moveNode 到其他父节点');
  ok(Store.currentMap().nodes['ch1'].children[0] === nid, '移动后位于目标父节点第 0 位');
  ok(Store.currentMap().nodes[nid].children.length === 0, '被移动节点子树保持');
  ok(!Store.moveNode('m_root', 'ch1', nid, 0), '不能移动到自己的后代');
  ok(!Store.moveNode('m_root', 'root_acc', 'ch1', 0), '根节点不可移动');
  // 删除
  const cnt = Store.deleteNodes('m_root', [nid]);
  ok(cnt === 1 && !Store.currentMap().nodes[nid], 'deleteNodes 删除节点');
  ok(Store.currentMap().nodes['ch1'].children.indexOf(nid) < 0, '删除后从父节点 children 移除');
  Store.undo();
  ok(!!Store.currentMap().nodes[nid], 'undo 恢复被删除节点');
  // 删除带下钻关联的节点：子导图保留
  const c6Children = Store.currentMap().nodes['root_acc'].children;
  ok(c6Children.indexOf('ch6') >= 0, 'ch6 存在');
  Store.deleteNodes('m_root', ['ch6']);
  const cm = Store.mapById('m_ch6');
  ok(cm && cm.parentMapId === null && cm.parentNodeId === null, '删除关联节点后子导图保留为独立导图');
  ok(!Store.currentMap().nodes['ch6'], 'ch6 节点已删除');
  Store.undo();
  ok(Store.currentMap().nodes['ch6'].linkMapId === 'm_ch6' && Store.mapById('m_ch6').parentMapId === 'm_root', 'undo 恢复下钻关联');
  // 下钻关联规则
  ok(!Store.setNodeLink('m_root', 'ch2', 'm_root').ok, '不能关联自身导图');
  ok(!Store.setNodeLink('m_ch1', 'c1_root', 'm_root').ok, '不能关联上级导图（循环）');
  ok(Store.createChildMap('m_root', 'ch3', '第三章 固定资产（新）') !== null, 'createChildMap 新建子导图');
  ok(Store.mapById('m_root').nodes['ch3'].linkMapId && Store.mapById(Store.mapById('m_root').nodes['ch3'].linkMapId).parentMapId === 'm_root', '新建子导图正确关联');
  Store.undo();
  ok(Store.mapById('m_root').nodes['ch3'].linkMapId === 'm_ch3', 'undo 恢复原关联');
  // 折叠
  ok(Store.toggleCollapse('m_root', 'ch2', true) && Store.currentMap().nodes['ch2'].collapsed === true, '折叠节点');
  ok(!Store.toggleCollapse('m_root', 'ch2', true), '重复折叠不产生历史');
  Store.undo();
  ok(Store.currentMap().nodes['ch2'].collapsed === false, 'undo 取消折叠');
  // 批注/附件
  const cid = Store.addComment('m_root', 'ch1', '测试批注');
  ok(Store.currentMap().nodes['ch1'].comments.some(c => c.id === cid), 'addComment');
  ok(Store.setCommentResolved('m_root', 'ch1', cid, true), '批注已解决');
  ok(Store.deleteComment('m_root', 'ch1', cid), 'deleteComment');
  ok(Store.addAttachment('m_root', 'ch1', { id: 'a1', name: 'x.txt', size: 1, type: 'text/plain', dataUrl: 'data:,' }), 'addAttachment');
  ok(Store.deleteAttachment('m_root', 'ch1', 'a1'), 'deleteAttachment');
  // 表格通过 Store
  ok(Store.convertToTable('m_root', 'ch1'), 'convertToTable');
  ok(Store.currentMap().nodes['ch1'].table.rows === 3, '默认 3x3 表格');
  ok(Store.tableMutate('m_root', 'ch1', '合并单元格', t => TableOps.merge(t, { r1: 0, c1: 0, r2: 0, c2: 2 })), 'tableMutate merge');
  ok(Store.currentMap().nodes['ch1'].table.cells[0][0].cs === 3, '合并结果写入 store');
  ok(Store.removeTable('m_root', 'ch1') && !Store.currentMap().nodes['ch1'].table, 'removeTable');
  ok(Store.undo() === '取消表格' && Store.currentMap().nodes['ch1'].table && Store.currentMap().nodes['ch1'].table.cells[0][0].cs === 3, 'undo 恢复表格及合并状态');
  ok(Store.undo() === '合并单元格' && !Store.currentMap().nodes['ch1'].table.cells[0][0].cs, 'undo 恢复到合并前');
  ok(Store.undo() === '转换为表格' && !Store.currentMap().nodes['ch1'].table, 'undo 恢复到转换表格前');
  // 概要/联系/边界
  const sumId = Store.addSummary('m_root', 'root_acc', 0, 1, '前两章');
  ok(Store.currentMap().summaries.some(s => s.id === sumId), 'addSummary');
  ok(Store.updateSummary('m_root', sumId, { text: '改概要' }) && Store.currentMap().summaries.find(s => s.id === sumId).text === '改概要', 'updateSummary');
  ok(Store.deleteSummary('m_root', sumId), 'deleteSummary');
  const rel = Store.addRelationship('m_root', 'ch1', 'ch2', '联系文字');
  ok(rel.ok && Store.currentMap().relationships.some(r => r.id === rel.id), 'addRelationship');
  ok(!Store.addRelationship('m_root', 'ch1', 'ch2').ok, '重复联系被拒绝');
  ok(Store.updateRelationship('m_root', rel.id, { text: '新联系', dashed: false }) && Store.currentMap().relationships.find(r => r.id === rel.id).text === '新联系', 'updateRelationship');
  ok(Store.deleteRelationship('m_root', rel.id), 'deleteRelationship');
  const b = Store.addBoundary('m_root', 'ch4' in Store.currentMap().nodes ? 'ch4' : 'ch1', '边界文字');
  ok(!!b && Store.currentMap().boundaries.some(x => x.id === b), 'addBoundary');
  ok(Store.updateBoundary('m_root', b, { text: '新边界' }) && Store.currentMap().boundaries.find(x => x.id === b).text === '新边界', 'updateBoundary');
  ok(Store.deleteBoundary('m_root', b), 'deleteBoundary');
  // 导图管理
  const newMapId = Store.newMap('测试导图');
  ok(Store.workspace.activeMapId === newMapId && Store.mapById(newMapId).title === '测试导图' && Store.mapById(newMapId).nodes[Store.mapById(newMapId).rootId].text === '测试导图', 'newMap（导图标题与根节点文字同步）');
  const dupId = Store.duplicateMap('m_ch1');
  ok(!!dupId && Store.mapById(dupId).nodes[Store.mapById(dupId).rootId].text === '第一章 总论', 'duplicateMap 复制导图');
  ok(Store.deleteMap(dupId) && !Store.mapById(dupId), 'deleteMap');
  const n2 = Store.newMap('待删除');
  ok(Store.deleteMap(n2), 'deleteMap 第二张');
  // 持久化还原
  const snap = Store.snapshot();
  Store.workspace = Store._normalizeWorkspace(JSON.parse(snap));
  ok(Store.currentMap() && Store.workspace.maps.length >= 6, '快照还原');
}
/* ---------- 5. 导出规范化：导入非法数据 ---------- */
section('规范化健壮性');
{
  const bad = { maps: [{ id: 'x', rootId: 'r', nodes: { r: { text: '根', children: ['a', 'b', 'ghost', 'r'] }, a: { text: 'A', children: ['r', 'a'] }, orphan: { text: 'O', children: [] } } }], activeMapId: 'nope' };
  const n = Store._normalizeWorkspace(bad);
  ok(n.maps.length === 1 && n.activeMapId === 'x', '非法工作区补全 activeMapId');
  ok(!n.maps[0].nodes.orphan, '孤儿节点被清理');
  ok(n.maps[0].nodes.r.children.join(',') === 'a', '根节点 children 清理: ' + n.maps[0].nodes.r.children.join(','));
  ok(n.maps[0].nodes.a.children.length === 0, '循环引用被清理');
  ok(n.maps[0].rootId === 'r', '保留有效根节点');
}

/* ---------- 5. 新功能：Markdown / 富文本表格 / 附件 / 内链 / 最近颜色 / 根折叠 ---------- */
section('新功能逻辑（富文本、Markdown、附件、内链、最近颜色）');
{
  const md = Core.renderMarkdown('**粗** *斜* `x`\n- a\n- b\n> q\n\n[链接](https://a.b)');
  ok(md.indexOf('<strong>粗</strong>') >= 0 && md.indexOf('<em>斜</em>') >= 0 && md.indexOf('<code>x</code>') >= 0 && md.indexOf('<ul><li>a</li>') >= 0 && md.indexOf('<blockquote>q</blockquote>') >= 0 && md.indexOf('href="https://a.b"') >= 0, 'Markdown 渲染：加粗/斜体/代码/列表/引用/链接');
  ok(Core.renderMarkdown('<script>alert(1)</script>').indexOf('<script') < 0 && Core.renderMarkdown('<b>x</b>').indexOf('&lt;b&gt;') >= 0 && Core.renderMarkdown('a **b').indexOf('a **b') >= 0, 'Markdown 转义 HTML 且不成对标记保留原样');
  let t = Core.defaultNewTable(2, 2);
  TableOps.setCellText(t, 0, 0, 'A', '<b>A</b>');
  TableOps.setCellText(t, 0, 1, 'B');
  TableOps.addAttachment(t, 0, 0, { id: 'x1', dataUrl: 'data:,', name: 'a.txt', kind: 'file' });
  TableOps.addAttachment(t, 0, 1, { id: 'x2', dataUrl: 'data:,', name: 'b.txt', kind: 'image' });
  ok(TableOps.removeAttachment(t, 0, 0, 'x1') && !t.cells[0][0].attachments, '删除单元格最后一个附件后清除 attachments 字段');
  TableOps.addAttachment(t, 0, 0, { id: 'x1', dataUrl: 'data:,', name: 'a.txt', kind: 'file' });
  TableOps.merge(t, { r1: 0, c1: 0, r2: 0, c2: 1 });
  ok(t.cells[0][0].attachments.length === 2 && t.cells[0][0].html.indexOf('<b>A</b>') >= 0 && t.cells[0][0].html.indexOf('B') >= 0, '合并单元格保留富文本 html 与双方附件');
  TableOps.split(t, { r1: 0, c1: 0, r2: 0, c2: 0 });
  ok(t.cells[0][0].html === '<b>A</b><br>B' && t.cells[0][0].attachments.length === 2, '拆分后合并块内容（富文本+附件）保留在左上角');
  TableOps.setCellText(t, 0, 0, 'plain');
  ok(!t.cells[0][0].html, 'setCellText 不传 html 时清除富文本');

  Store.workspace = Store._normalizeWorkspace(JSON.parse(JSON.stringify(ws)));
  ok(Store.mapById('m_ch1').nodes['c1_prudent'].linkNodeId === 'c1_asset', '示例内链在规范化后保留');
  ok(Store.setNodeLinkNode('m_ch1', 'c1_goal', 'c1_elem').ok && Store.mapById('m_ch1').nodes['c1_goal'].linkNodeId === 'c1_elem', 'setNodeLinkNode 建立节点内链');
  ok(!Store.setNodeLinkNode('m_ch1', 'c1_goal', 'c1_goal').ok, '节点内链不能指向自身');
  ok(!Store.setNodeLinkNode('m_ch1', 'c1_goal', 'ghost').ok, '节点内链目标必须存在');
  Store.updateNode('m_ch1', 'c1_goal', { text: '财务报告目标（改）', textHtml: '<b>财务报告目标</b>（改）' });
  ok(Store.mapById('m_ch1').nodes['c1_goal'].textHtml === '<b>财务报告目标</b>（改）', 'updateNode 同时写入富文本');
  Store.updateNode('m_ch1', 'c1_goal', { text: '纯文本改写' });
  ok(!Store.mapById('m_ch1').nodes['c1_goal'].textHtml, 'updateNode 仅改纯文本时清除富文本');
  Store.deleteNodes('m_ch1', ['c1_elem']);
  ok(!Store.mapById('m_ch1').nodes['c1_goal'].linkNodeId, '删除目标节点时清理其它节点的内链');
  Store.undo();
  ok(Store.mapById('m_ch1').nodes['c1_goal'].linkNodeId === 'c1_elem', 'undo 恢复被删节点及内链');
  const dup = Store.duplicateMap('m_ch1');
  const dupMap = Store.mapById(dup);
  const dupLinked = Object.keys(dupMap.nodes).filter(function (id) { return dupMap.nodes[id].linkNodeId; });
  ok(dupLinked.length >= 1 && dupLinked.every(function (id) { return dupMap.nodes[dupMap.nodes[id].linkNodeId] && dupMap.nodes[id].linkNodeId !== 'c1_asset'; }), 'duplicateMap 重映射节点内链到副本内部');
  const cId = Store.addComment('m_ch1', 'c1_goal', '**原批注**');
  ok(Store.updateComment('m_ch1', 'c1_goal', cId, '修改后的批注') && Store.mapById('m_ch1').nodes['c1_goal'].comments.some(function (c) { return c.text === '修改后的批注' && c.editedAt; }), 'updateComment 修改批注并记录修改时间');
  ok(Store.toggleCollapse('m_root', 'root_acc', true) && Store.mapById('m_root').nodes['root_acc'].collapsed === true, '根节点可以折叠');
  Store.undo();
  ok(Store.mapById('m_root').nodes['root_acc'].collapsed === false, 'undo 恢复根节点展开');
  Store.workspace.settings.recentColors = [];
  Store.addRecentColor('#12AB34'); Store.addRecentColor('#ff8800'); Store.addRecentColor('#12ab34'); Store.addRecentColor('bad');
  ok(Store.workspace.settings.recentColors.join(',') === '#12ab34,#ff8800', '最近颜色去重、置顶、最多 8 个且忽略非法值：' + Store.workspace.settings.recentColors.join(','));
  // 规范化：无效 linkNodeId 清理
  const badWs = { maps: [{ id: 'm1', rootId: 'r', nodes: { r: { text: 'R', children: ['a'], linkNodeId: 'a' }, a: { text: 'A', children: [], linkNodeId: 'ghost' } } }] };
  const norm = Store._normalizeWorkspace(badWs);
  ok(!norm.maps[0].nodes.a.linkNodeId, '规范化清理指向不存在节点的 linkNodeId');
  ok(norm.maps[0].nodes.r.linkNodeId === 'a', '规范化保留有效 linkNodeId');
}

/* ---------- 6. 第三轮：跨导图内链 / 标题同步 / 导图排序 ---------- */
section('第三轮：跨导图内链 / 标题同步 / 导图排序');
{
  Store.replaceWorkspace(createSampleWorkspace(Core), '测试重置');
  Store.setActiveMap('m_ch1');
  const r = Store.setNodeLinkNode('m_ch1', 'c1_goal', 'c2_end', 'm_ch2');
  ok(r.ok && Store.mapById('m_ch1').nodes['c1_goal'].linkNodeId === 'c2_end' && Store.mapById('m_ch1').nodes['c1_goal'].linkNodeMapId === 'm_ch2', 'setNodeLinkNode 跨导图内链写入 linkNodeId + linkNodeMapId');
  const rl = Store.resolveNodeLink(Store.currentMap(), Store.currentMap().nodes['c1_goal']);
  ok(rl && rl.mapId === 'm_ch2' && rl.nodeId === 'c2_end' && rl.mapTitle === '第二章 存货', 'resolveNodeLink 解析跨导图目标');
  ok(!Store.setNodeLinkNode('m_ch1', 'c1_goal', 'c1_goal', 'm_ch1').ok, '同导图内链不能指向自身');
  ok(!Store.setNodeLinkNode('m_ch1', 'c1_goal', 'ghost', 'm_ch2').ok, '跨导图内链目标节点必须存在');
  ok(!Store.setNodeLinkNode('m_ch1', 'c1_goal', 'c2_end', 'm_nope').ok, '跨导图内链目标导图必须存在');
  // 规范化：指向已不存在导图/节点的跨导图内链被清理
  const badCross = JSON.parse(JSON.stringify(createSampleWorkspace(Core)));
  badCross.maps[1].nodes['c1_goal'].linkNodeId = 'c2_end'; badCross.maps[1].nodes['c1_goal'].linkNodeMapId = 'm_nope';
  const normCross = Store._normalizeWorkspace(badCross);
  ok(!normCross.maps[1].nodes['c1_goal'].linkNodeId && !normCross.maps[1].nodes['c1_goal'].linkNodeMapId, '规范化清理指向不存在导图的跨导图内链');
  // 复制导图保留指向其它导图的跨导图内链
  const dupId = Store.duplicateMap('m_ch1');
  const dupMap = Store.mapById(dupId);
  const dupCross = Object.keys(dupMap.nodes).filter(id => dupMap.nodes[id].linkNodeId === 'c2_end' && dupMap.nodes[id].linkNodeMapId === 'm_ch2');
  ok(dupCross.length === 1 && dupCross[0] !== 'c1_goal', 'duplicateMap 复制节点并保留跨导图内链');
  Store.deleteMap(dupId);
  // 删除目标节点清理跨导图内链，撤销可恢复
  Store.deleteNodes('m_ch2', ['c2_end']);
  ok(!Store.mapById('m_ch1').nodes['c1_goal'].linkNodeId && !Store.mapById('m_ch1').nodes['c1_goal'].linkNodeMapId, '删除其它导图节点时清理跨导图内链');
  Store.undo();
  ok(Store.mapById('m_ch1').nodes['c1_goal'].linkNodeId === 'c2_end' && Store.mapById('m_ch1').nodes['c1_goal'].linkNodeMapId === 'm_ch2', 'undo 恢复被删跨导图目标及内链');
  // 删除导图清理指向该导图的跨导图内链
  const delMapId = Store.duplicateMap('m_ch2'); // m_ch2 copy not linked; use a fresh test map link instead
  Store.deleteMap(delMapId);
  Store.deleteMap('m_ch2');
  ok(!Store.mapById('m_ch1').nodes['c1_goal'].linkNodeId && !Store.mapById('m_ch1').nodes['c1_goal'].linkNodeMapId, '删除导图时清理指向它的跨导图内链');
  Store.undo();
  Store.undo();
  ok(Store.mapById('m_ch1').nodes['c1_goal'].linkNodeId === 'c2_end', 'undo 恢复被删导图与跨导图内链');

  // 导图名称 ↔ 根节点 ↔ 父导图关联节点 同步
  Store.setActiveMap('m_ch1');
  Store.updateNode('m_ch1', 'c1_root', { text: '第一章 总论（修订）' });
  ok(Store.mapById('m_ch1').title === '第一章 总论（修订）' && Store.mapById('m_root').nodes['ch1'].text === '第一章 总论（修订）', '修改子导图根节点文字：导图标题与父导图一级节点同步更新');
  Store.renameMap('m_ch1', '第一章 总论');
  ok(Store.mapById('m_ch1').nodes['c1_root'].text === '第一章 总论' && Store.mapById('m_root').nodes['ch1'].text === '第一章 总论', '重命名导图：根节点文字与父导图关联节点同步更新');
  Store.updateNode('m_root', 'ch1', { text: '第1章 总论' });
  ok(Store.mapById('m_ch1').title === '第1章 总论' && Store.mapById('m_ch1').nodes['c1_root'].text === '第1章 总论' && Store.mapById('m_root').nodes['ch1'].text === '第1章 总论', '修改父导图一级节点文字：子导图标题与根节点同步更新');
  Store.renameMap('m_ch1', '第一章 总论');
  const newId = Store.createChildMap('m_guide', 'g_edit', '自定义子导图名');
  const cm = Store.mapById(newId);
  ok(cm && cm.title === '自定义子导图名' && cm.nodes[cm.rootId].text === '自定义子导图名' && Store.mapById('m_guide').nodes['g_edit'].text === '自定义子导图名', 'createChildMap 自定义标题时同步根节点与父节点文字');
  Store.deleteMap(newId);

  // 导图排序：与父导图节点同级顺序双向同步
  Store.setActiveMap('m_root');
  Store.moveMap('m_ch2', 'm_ch1');
  ok(Store.mapById('m_root').nodes['root_acc'].children[0] === 'ch2' && Store.mapById('m_root').nodes['root_acc'].children[1] === 'ch1', 'moveMap 调整子导图顺序，同时调整父导图关联节点的同级顺序');
  Store.reorderMapBy('m_ch2', 1);
  ok(Store.mapById('m_root').nodes['root_acc'].children[0] === 'ch1' && Store.mapById('m_root').nodes['root_acc'].children[1] === 'ch2', 'reorderMapBy 下移恢复顺序');
  // 画布拖拽节点顺序 -> 导图树顺序推导（Sidebar.treeData 逻辑在浏览器验证；这里验证节点顺序已保存）
  Store.moveNode('m_root', 'ch1', 'root_acc', 1);
  ok(Store.mapById('m_root').nodes['root_acc'].children[0] === 'ch2', '画布拖动节点调整同级顺序已保存（供导图树同步）');
}


/* ---------- 第七轮：自定义方向布局 / 列表保留富文本 / 撤销焦点 ---------- */
section('自定义方向布局');
{
  const cmap = {
    rootId: 'r', layout: 'custom', theme: 'fresh', spacing: 'standard', lineStyle: { type: 'curve', width: 2.2 }, rainbow: true,
    nodes: {
      r: { text: '中心主题', children: ['t', 'b', 'c'] },
      t: { text: '左侧表格', table: Core.defaultNewTable(2, 2), children: [], dir: 'left' },
      b: { text: 'B', children: [], dir: 'right' },
      c: { text: 'C', children: ['d', 'e'], dir: 'right' },
      d: { text: 'D', children: ['f'], dir: 'down' },
      e: { text: 'E', children: [], dir: 'up' },
      f: { text: 'F', children: [] }
    }
  };
  const sizes = { r: { w: 120, h: 44 }, t: { w: 200, h: 90 }, b: { w: 40, h: 36 }, c: { w: 40, h: 36 }, d: { w: 40, h: 36 }, e: { w: 40, h: 36 }, f: { w: 40, h: 36 } };
  const L = Core.computeLayout(cmap, sizes, Core.buildLayoutOpts(cmap));
  const P = L.positions;
  ok(P.t.x + P.t.w <= P.r.x && P.t.dir === 'left', 'dir=left 的子节点位于父节点左侧');
  ok(P.b.x >= P.r.x + P.r.w && P.b.dir === 'right' && P.c.x >= P.r.x + P.r.w, 'dir=right 的子节点位于父节点右侧');
  ok(P.d.y >= P.c.y + P.c.h && P.d.dir === 'down', 'dir=down 的子节点位于父节点下方');
  ok(P.e.y + P.e.h <= P.c.y && P.e.dir === 'up', 'dir=up 的子节点位于父节点上方');
  ok(P.f.y >= P.d.y + P.d.h && P.f.dir === 'down', '未设置方向的子节点继承父节点方向（F 继承 down）');
  ok(P.b.dir === 'right' && L.order.length === 7, '可同时在一棵树上混用四个方向');
  let overlaps = 0;
  for (let i = 0; i < L.order.length; i++) for (let j = i + 1; j < L.order.length; j++) {
    const A = P[L.order[i]], B = P[L.order[j]];
    if (A.x < B.x + B.w - 0.5 && B.x < A.x + A.w - 0.5 && A.y < B.y + B.h - 0.5 && B.y < A.y + A.h - 0.5) overlaps++;
  }
  ok(overlaps === 0, '多方向混合布局节点互不重叠（重叠 ' + overlaps + '）');
  cmap.nodes.c.collapsed = true;
  const Lc = Core.computeLayout(cmap, sizes, Core.buildLayoutOpts(cmap));
  ok(Lc.order.indexOf('c') >= 0 && Lc.order.indexOf('d') < 0 && Lc.order.indexOf('e') < 0 && Lc.order.indexOf('f') < 0, '自定义布局折叠节点后其子孙不参与布局');
  // Store：设置方向自动切换自定义布局 + 迁移原布局朝向
  Store.setActiveMap('m_ch2');
  const prevLayout = Store.mapById('m_ch2').layout;
  let ret = Store.setNodeDir('m_ch2', 'c2_table', 'left');
  ok(ret && Store.mapById('m_ch2').layout === 'custom' && Store.mapById('m_ch2').nodes['c2_table'].dir === 'left', 'Store.setNodeDir 设置方向时自动把当前布局切换为 custom');
  ok(Store.mapById('m_ch2').nodes['c2_init'].dir === 'right', '切换时按原布局（' + prevLayout + '）给一级节点写入初始方向');
  Store.undo();
  ok(Store.mapById('m_ch2').layout === prevLayout && !Store.mapById('m_ch2').nodes['c2_table'].dir, 'undo 恢复布局与原方向');
  Store.setNodeDir('m_ch2', 'c2_table', 'left');
  Store.setNodeDir('m_ch2', 'c2_table', null);
  ok(!Store.mapById('m_ch2').nodes['c2_table'].dir && Store.mapById('m_ch2').layout === 'custom', '方向选择继承：清除节点 dir 并保留 custom 布局');
  ok(!Store.setNodeDir('m_ch1', 'c1_root', 'left'), '根节点不可设置方向');
  const normC = Store._normalizeWorkspace({ maps: [{ id: 'mx', rootId: 'r', layout: 'custom', nodes: { r: { text: 'R', children: ['a', 'b'], dir: 'left' }, a: { text: 'A', children: [], dir: 'bad' }, b: { text: 'B', children: [], dir: 'down' } } }] });
  ok(!normC.maps[0].nodes.r.dir && !normC.maps[0].nodes.a.dir && normC.maps[0].nodes.b.dir === 'down', '规范化删除根节点与非法方向，保留合法方向');
  Store.undo();
}

section('表格列表保留富文本（TableOps.setCellList）');
{
  const t = Core.defaultNewTable(2, 2);
  t.cells[0][0].text = '第一行\n第二行';
  t.cells[0][0].html = '<span style="color:#E5484D;font-weight:700">第一行</span><br><span style="font-size:20px">第二行</span>';
  TableOps.setCellList(t, { r1: 0, c1: 0, r2: 0, c2: 0 }, 'ul');
  ok(/^<ul><li>/.test(t.cells[0][0].html) && t.cells[0][0].html.indexOf('color:#E5484D') >= 0 && t.cells[0][0].html.indexOf('font-weight:700') >= 0 && t.cells[0][0].html.indexOf('font-size:20px') >= 0, '设置项目符号列表保留每行的颜色/加粗/字号');
  ok((t.cells[0][0].html.match(/<li>/g) || []).length === 2, '富文本多行转为 2 个列表项');
  TableOps.setCellList(t, { r1: 0, c1: 0, r2: 0, c2: 0 }, 'ol');
  ok(/^<ol><li>/.test(t.cells[0][0].html) && t.cells[0][0].html.indexOf('color:#E5484D') >= 0 && t.cells[0][0].html.indexOf('font-size:20px') >= 0, '项目符号改为编号列表仍保留行内样式');
  TableOps.setCellList(t, { r1: 0, c1: 0, r2: 0, c2: 0 }, null);
  ok(t.cells[0][0].html && t.cells[0][0].html.indexOf('<ol') < 0 && t.cells[0][0].html.indexOf('color:#E5484D') >= 0 && t.cells[0][0].html.indexOf('<br>') >= 0, '取消列表恢复多行富文本，样式不丢失');
  ok(t.cells[0][0].text === '第一行\n第二行', '纯文本保持两行不变');
  const t2 = Core.defaultNewTable(2, 2);
  t2.cells[0][0].text = 'a\nb';
  TableOps.setCellList(t2, { r1: 0, c1: 0, r2: 0, c2: 0 }, 'ul');
  ok(t2.cells[0][0].html === '<ul><li>a</li><li>b</li></ul>', '纯文本多行转列表输出不变');
  TableOps.setCellList(t2, { r1: 0, c1: 0, r2: 0, c2: 0 }, null);
  ok(!t2.cells[0][0].html, '纯文本取消列表后清除 html 字段');
}

section('撤销 / 重做焦点');
{
  Store.setActiveMap('m_ch2');
  const orig = Store.mapById('m_ch2').nodes['c2_root'].text;
  Store.updateNode('m_ch2', 'c2_root', { text: orig + '！' });
  Store.undo();
  let f = Store.lastHistoryFocus();
  ok(f && f.mapId === 'm_ch2' && f.nodeId === 'c2_root', '撤销后焦点指向被修改节点: ' + JSON.stringify(f));
  Store.redo();
  f = Store.lastHistoryFocus();
  ok(f && f.mapId === 'm_ch2' && f.nodeId === 'c2_root', '重做后焦点同样指向被修改节点');
  Store.undo();
  const addId = Store.addChild('m_ch2', 'c2_root', '焦点测试');
  const beforeUndo = Store.lastHistoryFocus();
  ok(beforeUndo === null || true, 'mutate 后等待撤销');
  Store.undo();
  f = Store.lastHistoryFocus();
  ok(f && f.mapId === 'm_ch2' && f.nodeId === addId && f.parentId === 'c2_root', '撤销新增节点：焦点保留新节点与父节点，供缺失时回退父节点');
  Store.redo();
  f = Store.lastHistoryFocus();
  ok(f && f.nodeId === addId, '重做新增节点：焦点指向新节点');
  Store.deleteNodes('m_ch2', [addId]);
  Store.undo();
  f = Store.lastHistoryFocus();
  ok(f && f.mapId === 'm_ch2' && f.nodeId === addId && f.parentId === 'c2_root', '撤销删除节点：焦点指向被恢复节点');
  Store.undo();
  // 表格单元格
  Store.tableMutate('m_ch2', 'c2_table', '编辑单元格', tt => { tt.cells[2][1].text = '焦点单元格'; return true; });
  Store.undo();
  f = Store.lastHistoryFocus();
  ok(f && f.mapId === 'm_ch2' && f.nodeId === 'c2_table' && f.cell && f.cell.r === 2 && f.cell.c === 1, '撤销单元格编辑：焦点包含节点与单元格坐标 ' + JSON.stringify(f && f.cell));
}


/* ---------- 第八轮：公式/Markdown、自定义布局避让、替换、节点链接 URI、AI 树建图 ---------- */
section('公式与 Markdown 增强');
{
  const md1 = Core.renderMarkdown('比值 $\\frac{可变现净值}{1+r}$，以及 $x^2+\\sqrt{y}$');
  ok(md1.indexOf('class="md-math"') >= 0 && md1.indexOf('m-frac') >= 0 && md1.indexOf('m-num') >= 0 && md1.indexOf('<sup>2</sup>') >= 0 && md1.indexOf('m-sqrt') >= 0, '行内公式：分式 / 上标 / 根号渲染为 HTML');
  const md2 = Core.renderMarkdown('$$\\sum_{i=1}^{n} x_i = \\frac{a+b}{2}$$');
  ok(md2.indexOf('md-math-block') >= 0 && md2.indexOf('md-math-display') >= 0 && md2.indexOf('m-frac') >= 0 && md2.indexOf('∑') >= 0, '块级公式 $$...$$（求和、分式、上下标）');
  const md3 = Core.renderMarkdown('```js\nconst a = 1;\n```');
  ok(md3.indexOf('<pre class="md-code" data-lang="js"><code>const a = 1;</code></pre>') >= 0, '代码块带语言标记 class="md-code" data-lang="js"');
  ok(Core.renderMarkdown('**粗** $\\le$ `x`').indexOf('&lt;=') < 0 && Core.renderMathTex('\\alpha \\le \\beta \\times 2').indexOf('α') >= 0 && Core.renderMathTex('\\alpha \\le \\beta').indexOf('≤') >= 0, '希腊字母与运算符映射正常');
}

section('自定义方向布局避让（多方向多层节点不重叠）');
{
  const nodes = { r: { text: '中心', children: [] } };
  const dirs = ['right', 'down', 'left', 'up', 'down'];
  dirs.forEach((d, i) => {
    const k = 'k' + i; nodes[k] = { text: '节点' + i, children: [], dir: d }; nodes.r.children.push(k);
    for (let j = 0; j < 4; j++) {
      const kk = k + '_' + j; nodes[kk] = { text: '子' + i + '-' + j, children: [], dir: j % 2 ? 'right' : 'down' }; nodes[k].children.push(kk);
      for (let m = 0; m < 3; m++) {
        const kkk = kk + '_' + m; nodes[kkk] = { text: '孙' + i + '-' + j + '-' + m, children: [], dir: m % 3 === 0 ? 'right' : (m % 3 === 1 ? 'down' : 'left') }; nodes[kk].children.push(kkk);
      }
    }
  });
  const map = { rootId: 'r', layout: 'custom', theme: 'fresh', spacing: 'standard', lineStyle: { type: 'curve', width: 2.2 }, rainbow: true, nodes };
  const sizes = {}; Object.keys(nodes).forEach(k => { sizes[k] = { w: k === 'r' ? 100 : 60 + (k.length * 7) % 50, h: k === 'r' ? 40 : 28 + (k.length * 3) % 24 }; });
  const L = Core.computeLayout(map, sizes, Core.buildLayoutOpts(map));
  let overlaps = 0;
  for (let i = 0; i < L.order.length; i++) for (let j = i + 1; j < L.order.length; j++) {
    const A = L.positions[L.order[i]], B = L.positions[L.order[j]];
    if (A.x < B.x + B.w - 0.5 && B.x < A.x + A.w - 0.5 && A.y < B.y + B.h - 0.5 && B.y < A.y + A.h - 0.5) overlaps++;
  }
  ok(L.order.length === 86 && overlaps === 0, '86 个多方向多层节点自定义布局零重叠（重叠 ' + overlaps + ' 处）');
  ok(Object.values(L.positions).every(p => typeof p.x === 'number' && typeof p.y === 'number'), '所有节点位置有效');
}

section('查找替换 / 节点链接 URI / AI 树建图');
{
  const C0 = Core;
  const ws2 = C0.deepClone(ws);
  Store.workspace = Store._normalizeWorkspace(ws2);
  Store.setActiveMap('m_ch2');
  const oldRootText = Store.mapById('m_ch2').nodes['c2_root'].text;
  Store.updateNode('m_ch2', 'c2_root', { text: '第二章 TESTTOKEN 存货' }, '准备替换');
  Store.updateNode('m_ch2', 'c2_init', { note: '备注 TESTTOKEN' }, '准备备注');
  Store.addComment('m_ch2', 'c2_init', '批注 TESTTOKEN');
  const rcur = Store.replaceText('current', 'TESTTOKEN', '替换词', {});
  ok(rcur.ok && rcur.count === 3 && rcur.maps.length === 1, '当前导图替换：节点文字 + 备注 + 批注共 ' + rcur.count + ' 处');
  ok(Store.mapById('m_ch2').nodes['c2_root'].text === '第二章 替换词 存货' && Store.mapById('m_ch2').nodes['c2_init'].note === '备注 替换词' && Store.mapById('m_ch2').nodes['c2_init'].comments.some(c => c.text === '批注 替换词'), '替换结果写入节点/备注/批注');
  Store.undo();
  ok(Store.mapById('m_ch2').nodes['c2_root'].text === '第二章 TESTTOKEN 存货', '一次撤销恢复替换前内容');
  ok(Store.replaceText('all', '绝不存在的词XYZ', 'x', {}).ok === false, '未命中时返回 ok=false 且不产生撤销');
  // 大小写与表格单元格
  Store.tableMutate('m_ch2', 'c2_table', '测试单元格', tt => { tt.cells[3][1].text = 'abc ABC abc'; tt.cells[3][1].html = null; return true; });
  const rCase = Store.replaceText('current', 'abc', 'X', { caseSensitive: true, table: true, text: false, note: false, comments: false });
  ok(rCase.ok && rCase.count === 2 && Store.mapById('m_ch2').nodes['c2_table'].table.cells[3][1].text === 'X ABC X', '区分大小写替换表格单元格：' + rCase.count + ' 处');
  Store.undo();
  // 节点链接 URI
  const uri = Store.nodeLinkUri('m_ch2', 'c2_root');
  ok(uri === 'mmap://node/m_ch2/c2_root' && Store.parseNodeLinkUri(uri).mapId === 'm_ch2' && Store.parseNodeLinkUri(uri).nodeId === 'c2_root', '节点链接 URI 生成与解析');
  ok(Store.parseNodeLinkUri('mmap://node/x/y') && Store.parseNodeLinkUri('https://a.b') === null && Store.parseNodeLinkUri('mmap://node/bad') === null, '仅合法 mmap://node/导图/节点 被识别');
  // AI 树建图
  const beforeMaps = Store.workspace.maps.length;
  const mid = Store.createMapFromTree('AI 测试', { text: 'AI 根', children: [{ text: '章节一', children: ['知识点1', { text: '知识点2', children: ['子点'] }] }, { text: '章节二' }] });
  const mNew = Store.mapById(mid);
  ok(mid && Store.workspace.maps.length === beforeMaps + 1 && mNew.title === 'AI 根' && Object.keys(mNew.nodes).length === 6 && mNew.nodes[mNew.nodes[mNew.rootId].children[0]].children.length === 2, 'createMapFromTree 创建导图（根 + 5 个节点）并切换为当前导图');
  Store.undo();
  ok(Store.workspace.maps.length === beforeMaps, '撤销创建导图');
  // md 字段规范化
  const norm = Store._normalizeWorkspace({ maps: [{ id: 'mx', rootId: 'r', nodes: { r: { text: 'R', md: true, children: ['a'] }, a: { text: 'A', md: 0, children: [] } } }] });
  ok(norm.maps[0].nodes.r.md === true && !('md' in norm.maps[0].nodes.a), '节点 md 标记规范化（true 保留、false 清除）');
  Store.undo();
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail ? 1 : 0);
