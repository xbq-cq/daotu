/*!
 * 思图 · 内置示例工作区 sample.js
 * 场景：注会《会计》多章节学习笔记 —— 总导图二级节点对应各章子导图（下钻/上钻）
 * 同时演示：表格（合并/拆分/对齐/底色）、批注、附件、备注、概要、联系线、边界、标记、折叠
 */
function createSampleWorkspace(Core) {
  'use strict';
  var NOW = Date.now();

  function T(text, opts, kids) {
    var o = { t: text };
    if (Array.isArray(opts)) { o.c = opts; return o; } // 支持 T('文字', [子节点...]) 简写
    if (opts) for (var k in opts) o[k] = opts[k];
    if (kids) o.c = kids;
    return o;
  }
  var attSeq = 0;
  function mkAtt(name, content, mime) {
    var type = mime || 'text/plain';
    var url = 'data:' + type + (type.indexOf('text/') === 0 || type.indexOf('svg') >= 0 ? ';charset=utf-8' : '') + ',' + encodeURIComponent(content);
    var size = (typeof Blob !== 'undefined') ? new Blob([content]).size : content.length;
    return { id: 'catt_' + (++attSeq), name: name, size: size, type: type, dataUrl: url, addedAt: NOW - 7200000, kind: type.indexOf('image/') === 0 ? 'image' : 'file' };
  }
  /* 表格构造：rows 为二维数组；字符串 → 普通单元格；{t,html,rs,cs,h,v,bg,bold,color,atts} → 带属性单元格；null → 被合并覆盖 */
  function tbl(rows, headerRow) {
    var cells = rows.map(function (row) {
      return row.map(function (it) {
        if (it == null) return null;
        if (typeof it === 'string') return { text: it };
        var cell = { text: it.t != null ? it.t : '' };
        if (it.html) cell.html = it.html;
        if (it.rs > 1) cell.rs = it.rs;
        if (it.cs > 1) cell.cs = it.cs;
        if (it.h) cell.h = it.h;
        if (it.v) cell.v = it.v;
        if (it.bg) cell.bg = it.bg;
        if (it.bold != null) cell.bold = it.bold;
        if (it.italic) cell.italic = true;
        if (it.color) cell.color = it.color;
        if (it.atts && it.atts.length) cell.attachments = it.atts.slice();
        return cell;
      });
    });
    return { rows: cells.length, cols: rows[0].length, cells: cells, headerRow: headerRow !== false };
  }
  function txtAttach(id, name, content) {
    var url = 'data:text/plain;charset=utf-8,' + encodeURIComponent(content);
    var size = (typeof Blob !== 'undefined') ? new Blob([content]).size : content.length;
    return { id: id, name: name, size: size, type: 'text/plain', dataUrl: url, addedAt: NOW - 86400000, kind: 'file' };
  }
  var SVG_IMG = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="260" height="132" viewBox="0 0 260 132"><rect width="260" height="132" rx="12" fill="#F5F7FF"/><rect x="16" y="44" width="66" height="38" rx="8" fill="#5B7CFA"/><rect x="98" y="44" width="66" height="38" rx="8" fill="#F2994A"/><rect x="180" y="44" width="64" height="38" rx="8" fill="#27AE60"/><path d="M82 63h16M164 63h16" stroke="#94A3B8" stroke-width="3" stroke-linecap="round"/><text x="49" y="68" font-size="14" fill="#fff" text-anchor="middle" font-family="Microsoft YaHei">固定资产</text><text x="131" y="68" font-size="14" fill="#fff" text-anchor="middle" font-family="Microsoft YaHei">累计折旧</text><text x="212" y="68" font-size="14" fill="#fff" text-anchor="middle" font-family="Microsoft YaHei">账面价值</text><text x="130" y="108" font-size="12" fill="#64748B" text-anchor="middle" font-family="Microsoft YaHei">示例图片：点击节点上的 🖼 图标预览</text></svg>');

  /* 把简写节点树转换为 map 对象 */
  function makeMap(cfg, prefix) {
    var counter = 0;
    var map = {
      id: cfg.id, title: cfg.title, rootId: null,
      parentMapId: cfg.parentMapId || null, parentNodeId: cfg.parentNodeId || null,
      layout: cfg.layout || 'mindmap', theme: cfg.theme || 'fresh', spacing: cfg.spacing || 'standard',
      lineStyle: cfg.lineStyle || { type: 'curve', width: 2.2 },
      rainbow: cfg.rainbow !== false,
      nodes: {}, relationships: [], summaries: [], boundaries: [],
      createdAt: NOW, updatedAt: NOW
    };
    function conv(spec) {
      var id = spec.id || (prefix + '_n' + (++counter));
      var node = { id: id, text: spec.t || '', children: [], collapsed: !!spec.collapsed };
      if (spec.tb) node.table = spec.tb;
      if (spec.link) node.linkMapId = spec.link;
      if (spec.linkNode) node.linkNodeId = spec.linkNode;
      if (spec.textHtml) node.textHtml = spec.textHtml;
      if (spec.img) node.image = spec.img;
      if (spec.note) node.note = spec.note;
      if (spec.markers) node.markers = spec.markers.slice();
      if (spec.fill) node.fill = spec.fill;
      if (spec.textColor) node.textColor = spec.textColor;
      if (spec.bold != null) node.bold = spec.bold;
      if (spec.italic) node.italic = true;
      if (spec.shape) node.shape = spec.shape;
      if (spec.fontSize) node.fontSize = spec.fontSize;
      if (spec.align) node.align = spec.align;
      if (spec.lineColor) node.lineColor = spec.lineColor;
      if (spec.borderColor) node.borderColor = spec.borderColor;
      if (spec.borderWidth != null) node.borderWidth = spec.borderWidth;
      if (spec.hyperlink) node.hyperlink = spec.hyperlink;
      if (spec.comment) {
        var list = Array.isArray(spec.comment) ? spec.comment : [spec.comment];
        node.comments = list.map(function (txt, i) {
          return { id: id + '_cm' + i, author: '我', text: txt, createdAt: NOW - 7200000 + i * 60000, resolved: false };
        });
      }
      if (spec.attach) node.attachments = spec.attach.slice();
      map.nodes[id] = node;
      if (spec.c) {
        for (var i = 0; i < spec.c.length; i++) node.children.push(conv(spec.c[i]));
      }
      if (spec.sum) {
        var sums = Array.isArray(spec.sum) ? spec.sum : [spec.sum];
        sums.forEach(function (s, i) {
          map.summaries.push({ id: id + '_sum' + i, parentId: id, start: s.from, end: s.to, text: s.text || '概要' });
        });
      }
      return id;
    }
    map.rootId = conv(cfg.root);
    (cfg.rels || []).forEach(function (r, i) {
      map.relationships.push({ id: 'rel_' + prefix + '_' + i, from: r.from, to: r.to, text: r.text || '', color: r.color || null, dashed: r.dashed !== false });
    });
    (cfg.bounds || []).forEach(function (b, i) {
      map.boundaries.push({ id: 'bnd_' + prefix + '_' + i, nodeId: b.node, text: b.text || '', color: b.color || null });
    });
    return map;
  }

  /* ===================== 1. 会计 · 总导图 ===================== */
  var mRoot = makeMap({
    id: 'm_root', title: '会计 · 总导图', layout: 'mindmap', theme: 'fresh', spacing: 'standard',
    root: T('注册会计师《会计》', {
      id: 'root_acc', markers: ['flag'],
      note: '总导图：每个二级节点对应一章，并下钻关联该章的独立子导图。\n\n· 点击节点上的「下钻」标签（或选中后按 Alt+↓）进入该章导图；\n· 在子导图中点击面包屑「↑ 上钻」（或按 Alt+↑）返回本图；\n· 右侧面板「下钻关联」可以为任意节点绑定已有导图或一键新建子导图。'
    }, [
      T('第一章 总论', { id: 'ch1', link: 'm_ch1', markers: ['check'], comment: '点击节点下方的「下钻」标签进入本章导图。' }, [
        T('会计基本假设'), T('会计信息质量要求'), T('会计要素与计量属性')
      ]),
      T('第二章 存货', { id: 'ch2', link: 'm_ch2', markers: ['fire'] }, [
        T('初始计量与发出计量'), T('期末计量：成本与可变现净值孰低')
      ]),
      T('第三章 固定资产', { id: 'ch3', link: 'm_ch3' }, [
        T('初始计量'), T('后续计量：折旧与后续支出'), T('处置')
      ]),
      T('第六章 长期股权投资与合营安排', { id: 'ch6', link: 'm_ch6', markers: ['star'] }, [
        T('范围与初始计量'), T('后续计量：成本法与权益法'), T('核算方法转换')
      ])
    ])
  }, 'ov');

  /* ===================== 2. 第一章 总论 ===================== */
  var mCh1 = makeMap({
    id: 'm_ch1', title: '第一章 总论', layout: 'logic-right', theme: 'fresh',
    parentMapId: 'm_root', parentNodeId: 'ch1',
    root: T('第一章 总论', { id: 'c1_root', markers: ['flag'], note: '本章属于基础理论，常考：会计基本假设、会计信息质量要求、会计要素计量属性。' }, [
      T('财务报告目标', { id: 'c1_goal', sum: { from: 0, to: 1, text: '两大目标' } }, [
        T('受托责任观'), T('决策有用观')
      ]),
      T('会计基本假设', {
        id: 'c1_assume',
        note: '会计主体：界定会计核算的空间范围；\n持续经营：界定会计核算的时间范围；\n会计分期：为分期结算账目和编制财务报告奠定基础；\n货币计量：以货币作为主要计量单位。'
      }, [
        T('会计主体', { note: '法律主体一定是会计主体；会计主体不一定是法律主体。' }),
        T('持续经营'), T('会计分期'), T('货币计量')
      ]),
      T('会计信息质量要求', { id: 'c1_quality', comment: '8 项质量要求常以单选/多选判断形式出现，注意区分「相关性」与「重要性」。' }, [
        T('可靠性'), T('相关性'), T('可理解性'), T('可比性'),
        T('实质重于形式', { id: 'c1_substance' }),
        T('重要性', { id: 'c1_material' }),
        T('谨慎性', { id: 'c1_prudent', markers: ['fire'], linkNode: 'c1_asset', comment: '谨慎性要求不应高估资产或者收益、不应低估负债或者费用，但不得设置秘密准备。\n\n**提示**：点击节点上的 `↪` 图标可跳转到「资产」节点。' }),
        T('及时性')
      ], ),
      T('会计要素', { id: 'c1_elem' }, [
        T('资产', { id: 'c1_asset' }), T('负债'), T('所有者权益'), T('收入'), T('费用'), T('利润')
      ]),
      T('会计计量属性', { id: 'c1_measure' }, [
        T('历史成本'), T('重置成本'), T('可变现净值'), T('现值'), T('公允价值')
      ])
    ]),
    summaries: null, rels: [
      { from: 'c1_prudent', to: 'c1_asset', text: '不高估资产或收益', color: '#E5484D' }
    ], bounds: [
      { node: 'c1_assume', text: '会计基本前提', color: '#5B7CFA' }
    ]
  }, 'c1');
  /* 会计信息质量要求下：实质重于形式 + 重要性 加概要 */
  mCh1.summaries.push({ id: 'c1_quality_grp', parentId: 'c1_quality', start: 4, end: 5, text: '常考·重点' });

  /* ===================== 3. 第二章 存货 ===================== */
  var mCh2 = makeMap({
    id: 'm_ch2', title: '第二章 存货', layout: 'logic-right', theme: 'classic',
    parentMapId: 'm_root', parentNodeId: 'ch2',
    root: T('第二章 存货', {
      id: 'c2_root', markers: ['flag'],
      note: '本章主线：确认 → 初始计量 → 发出计量 → 期末计量。',
      img: { name: '存货核算流程图.svg', dataUrl: SVG_IMG },
      attach: [txtAttach('att_c2_1', '存货复习提纲.txt',
        '第二章 存货 · 复习提纲\n\n1. 存货的确认条件：经济利益很可能流入、成本能够可靠计量。\n2. 初始计量：外购、加工、其他方式取得的成本构成；不计入存货成本的费用。\n3. 发出计量：先进先出法、月末一次加权平均法、移动加权平均法、个别计价法。\n4. 期末计量：成本与可变现净值孰低；跌价准备的计提与转回。\n5. 清查：盘盈冲减管理费用；盘亏区分管理不善与自然灾害。\n')]
    }, [
      T('存货的确认', [
        T('与该存货有关的经济利益很可能流入企业'),
        T('该存货的成本能够可靠地计量')
      ]),
      T('存货的初始计量', { id: 'c2_init' }, [
        T('外购存货的成本', [
          T('购买价款'), T('相关税费'), T('运输费、装卸费、保险费等'), T('其他可归属于存货采购成本的费用')
        ]),
        T('加工取得的存货成本', [
          T('采购成本'), T('加工成本'), T('其他成本')
        ]),
        T('其他方式取得的存货', [
          T('投资者投入'), T('非货币性资产交换'), T('债务重组'), T('企业合并')
        ]),
        T('不计入存货成本的费用', { markers: ['warn'] }, [
          T('非正常消耗的直接材料、直接人工和制造费用'),
          T('仓储费用（不包括在生产过程中为达到下一个生产阶段所必需的仓储费用）'),
          T('不能归属于使存货达到目前场所和状态的其他支出')
        ])
      ]),
      T('发出存货的计量', { id: 'c2_issue' }, [
        T('', {
          id: 'c2_table', tb: tbl([
            [{ t: '发出存货计价方法对比', cs: 3, h: 'center' }, null, null],
            ['方法', '特点', '适用情形'],
            ['先进先出法', '假设先购入的存货先发出，期末存货成本接近现行市场价', '存货收发业务较少、单价相对稳定'],
            ['月末一次加权平均法', { t: '月末一次计算加权平均单价，平时只登记数量不登记金额', html: '月末一次计算<span style="color:#E5484D;font-weight:700">加权平均单价</span>，平时只登记数量不登记金额' }, '收发业务较多、价格波动不大'],
            ['移动加权平均法', '每次进货后重新计算加权平均单价', '需要随时掌握结存成本'],
            ['个别计价法', '逐一辨认各批发出存货和期末存货的成本', '不能替代使用的存货、为特定项目专门购入或制造的存货']
          ]),
          comment: '易错：月末一次加权平均法平时只登记数量、不登记金额，月末才计算加权平均单价。',
          attach: null
        }),
        T('月末一次加权平均法的计算', {
          textHtml: '月末一次<span style="color:#E5484D;font-weight:700">加权平均</span>法的计算',
          note: '加权平均单价 =（月初结存成本 + 本月全部进货成本）÷（月初结存数量 + 本月全部进货数量）\n本月发出存货成本 = 本月发出存货数量 × 加权平均单价\n月末结存存货成本 = 月初结存成本 + 本月进货成本 − 本月发出存货成本'
        })
      ]),
      T('存货的期末计量', {
        id: 'c2_end', markers: ['fire'],
        comment: '### 存货期末计量 · 易错点\n\n**可变现净值** = 估计售价 − 估计的销售费用 − 相关税费；需要经过加工的存货，还要扣除至完工时估计将要发生的成本。\n\n- 计提跌价准备：借记 `资产减值损失`，贷记 `存货跌价准备`\n- 转回：只能在原已计提的金额内转回\n- 点击节点上的 💬 图标打开批注窗口，可查看 Markdown 预览、修改或删除批注'
      }, [
        T('成本与可变现净值孰低'),
        T('可变现净值的确定', [
          T('直接用于出售的存货'),
          T('需要经过加工的存货')
        ]),
        T('存货跌价准备的计提与转回', [
          T('计提：借记“资产减值损失”科目'),
          T('转回：在原已计提的存货跌价准备金额内转回')
        ]),
        T('存货的清查盘点', { collapsed: true }, [
          T('盘盈：冲减管理费用'),
          T('盘亏：管理不善等原因计入管理费用；自然灾害等非常损失计入营业外支出')
        ])
      ])
    ])
  }, 'c2');

  /* ===================== 4. 第三章 固定资产 ===================== */
  var mCh3 = makeMap({
    id: 'm_ch3', title: '第三章 固定资产', layout: 'logic-right', theme: 'warm',
    parentMapId: 'm_root', parentNodeId: 'ch3',
    root: T('第三章 固定资产', { id: 'c3_root', markers: ['flag'], note: '主线：确认与初始计量 → 折旧与后续支出 → 处置。' }, [
      T('固定资产的确认与初始计量', { id: 'c3_init' }, [
        T('外购固定资产', { id: 'c3_buy' }, [
          T('不需要安装：直接计入固定资产'),
          T('需要安装：先通过“在建工程”归集，达到预定可使用状态时转入固定资产')
        ]),
        T('自行建造固定资产', [
          T('自营方式建造'), T('出包方式建造')
        ]),
        T('投资者投入的固定资产'),
        T('存在弃置费用的固定资产', {
          markers: ['warn'],
          comment: '弃置费用的现值计入固定资产成本，同时确认预计负债；后续期间按实际利率法确认利息费用。'
        })
      ]),
      T('固定资产的后续计量', { id: 'c3_after' }, [
        T('固定资产折旧', { id: 'c3_dep', note: '除以下情况外，企业应当对所有固定资产计提折旧：\n① 已提足折旧仍继续使用的固定资产；\n② 单独计价入账的土地。' }, [
          T('年限平均法'), T('工作量法'),
          T('双倍余额递减法', { id: 'c3_ddb', comment: '双倍余额递减法：年折旧率 = 2 ÷ 预计使用寿命（年）× 100%；一般在最后两年改为年限平均法，并扣除预计净残值。' }),
          T('年数总和法')
        ]),
        T('', {
          id: 'c3_table', tb: tbl([
            ['类别', '方法', '要点'],
            [{ t: '直线法', rs: 2, v: 'middle', bold: true, bg: '#FDF1E5' }, { t: '年限平均法', atts: [mkAtt('年限平均法说明.txt', '年限平均法（直线法）：\n月折旧额 =（原价 − 预计净残值）÷ 预计使用年限 ÷ 12\n适用于各期使用程度大致均衡的固定资产。')] }, '（原价 − 预计净残值）÷ 预计使用年限'],
            [null, '工作量法', '单位工作量折旧额 × 该项固定资产当月工作量'],
            [{ t: '加速折旧法', rs: 2, v: 'middle', bold: true, bg: '#FDF1E5' }, '双倍余额递减法', '年折旧率 = 2 ÷ 预计使用年限 × 100%，最后两年改为年限平均法'],
            [null, '年数总和法', '年折旧率 = 尚可使用年限 ÷ 预计使用年限的年数总和']
          ])
        }),
        T('折旧的账务处理'),
        T('固定资产的后续支出', [
          T('资本化的后续支出（更新改造）'), T('费用化的后续支出（日常修理）')
        ])
      ]),
      T('固定资产的处置', { id: 'c3_dispose' }, [
        T('出售、转让'), T('报废'), T('盘亏（通过“待处理财产损溢”科目核算）')
      ])
    ]),
    rels: [
      { from: 'c3_buy', to: 'c3_dep', text: '入账价值影响折旧基数', color: '#DD6B20' }
    ],
    bounds: [
      { node: 'c3_dep', text: '重点：四种折旧方法计算', color: '#2F9E77' }
    ]
  }, 'c3');
  mCh3.summaries.push({ id: 'c3_dep_sum', parentId: 'c3_dep', start: 0, end: 3, text: '四种折旧方法' });
  /* 注：上面 makeMap 时 c3_dep 的 4 个方法节点尚未带 sum，这里直接补充 */

  /* ===================== 5. 第六章 长期股权投资与合营安排 ===================== */
  var mCh6 = makeMap({
    id: 'm_ch6', title: '第六章 长期股权投资与合营安排', layout: 'logic-right', theme: 'business', spacing: 'compact',
    parentMapId: 'm_root', parentNodeId: 'ch6',
    root: T('第六章 长期股权投资与合营安排', {
      id: 'c6_root', markers: ['flag'],
      note: '主线：范围 → 初始计量 → 后续计量 → 核算方法转换 → 合营安排。\n可在右侧「导图」面板对比「标准间隔」与「紧凑布局」。'
    }, [
      T('长期股权投资的范围', { id: 'c6_scope' }, [
        T('对子公司的投资（控制）'),
        T('对合营企业的投资（共同控制）'),
        T('对联营企业的投资（重大影响）', { markers: ['fire'] })
      ]),
      T('长期股权投资的初始计量', { id: 'c6_init' }, [
        T('企业合并形成的长期股权投资', { id: 'c6_merge' }, [
          T('同一控制下企业合并', { note: '以合并日取得被合并方所有者权益在最终控制方合并财务报表中的账面价值的份额作为初始投资成本。' }),
          T('非同一控制下企业合并', { note: '以购买日付出的对价（合并成本）的公允价值作为初始投资成本。' })
        ]),
        T('企业合并以外的其他方式', [
          T('以支付现金取得'), T('以发行权益性证券取得'), T('投资者投入')
        ])
      ]),
      T('长期股权投资的后续计量', { id: 'c6_after' }, [
        T('成本法', { id: 'c6_cost' }, [
          T('适用范围：对子公司的投资'),
          T('按初始投资成本计价，除追加或收回投资外一般不作调整'),
          T('被投资单位宣告发放现金股利时确认投资收益')
        ]),
        T('权益法', {
          id: 'c6_equity', markers: ['star'],
          comment: '初始投资成本小于取得投资时应享有被投资单位可辨认净资产公允价值份额的，差额计入营业外收入，同时调整长期股权投资的账面价值。'
        }, [
          T('适用范围：合营企业、联营企业'),
          T('初始投资成本的调整'),
          T('投资损益的确认'),
          T('其他综合收益的确认'),
          T('其他权益变动的确认')
        ]),
        T('', {
          id: 'c6_table', tb: tbl([
            ['对比维度', '成本法', '权益法'],
            ['适用范围', '对子公司的投资', '对合营企业、联营企业的投资'],
            ['初始计量', '按初始投资成本入账', '初始投资成本小于应享有可辨认净资产公允价值份额的，调增长期股权投资并计入营业外收入'],
            ['后续计量', '账面价值一般不变；被投资单位宣告发放现金股利时确认投资收益', '按应享有或应分担的被投资单位净损益份额调整账面价值']
          ])
        })
      ]),
      T('长期股权投资核算方法的转换', {
        id: 'c6_convert', collapsed: true,
        comment: '共 6 种转换情形，建议用表格对比各情形下原投资是否按公允价值重新计量。'
      }, [
        T('公允价值计量转权益法'), T('公允价值计量转成本法'), T('权益法转成本法'),
        T('成本法转权益法'), T('成本法转公允价值计量'), T('权益法转公允价值计量')
      ]),
      T('合营安排', { id: 'c6_jv' }, [
        T('共同经营'), T('合营企业')
      ])
    ]),
    rels: [
      { from: 'c6_cost', to: 'c6_equity', text: '后续计量的两种方法', color: '#2563EB' }
    ],
    bounds: [
      { node: 'c6_equity', text: '常考账务处理', color: '#0E7490' }
    ]
  }, 'c6');
  mCh6.summaries.push({ id: 'c6_main_sum', parentId: 'c6_root', start: 1, end: 2, text: '核算主线' });

  /* ===================== 6. 使用指南 ===================== */
  var mGuide = makeMap({
    id: 'm_guide', title: '使用指南', layout: 'logic-right', theme: 'fresh',
    root: T('使用指南', { id: 'g_root', markers: ['pin'], note: '这是一张独立的顶层导图，可以随时删除；它介绍了软件的主要功能与快捷操作。' }, [
      T('编辑与快捷键', { id: 'g_edit' }, [
        T('双击节点 / F2：编辑文字；Esc 取消，Enter 或点击空白保存'),
        T('Tab：新建子节点并直接输入；Enter：新建同级节点'),
        T('Delete：删除选中节点（Ctrl+Z 可撤销）'),
        T('Ctrl+C / Ctrl+X / Ctrl+V / Ctrl+D：复制、剪切、粘贴、创建副本'),
        T('Ctrl+Shift+↑ / Ctrl+Shift+↓：在同级节点中上移、下移'),
        T('按住 Ctrl 点击：多选节点；方向键可切换选中节点'),
        T('拖拽节点：拖到另一节点中部成为其子节点，拖到上/下边缘调整同级顺序'),
        T('节点边缘的 − / 数字 按钮：折叠或展开子节点；F4 折叠/展开选中节点')
      ]),
      T('下钻与上钻（多章节笔记）', { id: 'g_drill' }, [
        T('总导图的二级节点可关联一张独立子导图，例如每一章一张导图'),
        T('点击节点上的「下钻」标签或按 Alt+↓，进入关联的子导图'),
        T('在子导图中点击面包屑「↑ 上钻」或按 Alt+↑，返回上级导图并定位到对应节点'),
        T('右侧面板「下钻关联」：绑定已有导图、解除关联，或一键新建子导图'),
        T('导出网页时选择「整个工作区」，下钻与上钻在导出网页里同样可用')
      ]),
      T('表格', { id: 'g_table' }, [
        T('选中普通节点后，点击工具栏「插入 → 表格」即可变成表格节点'),
        T('双击单元格输入文字；按住鼠标拖动可框选多个单元格，Shift+点击扩展选区'),
        T('选中表格后出现表格工具栏：插入/删除行列、合并/拆分单元格'),
        T('对齐：水平（左/中/右）与垂直（上/中/下）均可独立设置'),
        T('还可设置单元格加粗、斜体、文字颜色、背景色、首行表头'),
        T('合并单元格时保留左上角样式，其余单元格文字换行并入，不会丢失')
      ]),
      T('批注、附件与备注', { id: 'g_extra' }, [
        T('右侧面板「批注」：添加批注、标记已解决、删除；节点上显示 💬 数量角标'),
        T('右侧面板「附件」：上传任意文件，随工程一起保存，可下载或删除'),
        T('右侧面板「备注」：写详细说明；节点上显示 📝 角标'),
        T('超链接与图片：在「内容」区域添加，图片会直接显示在节点内')
      ]),
      T('样式、主题与布局', { id: 'g_style' }, [
        T('右侧「节点」面板：形状、填充色、文字颜色、边框、字号、粗体/斜体/下划线、对齐、连线颜色、标记图标'),
        T('右侧「导图」面板：布局（双向思维导图 / 向右逻辑图 / 向左逻辑图 / 向下树形图）'),
        T('间隔：标准间隔 与 紧凑布局 一键切换，节点较多时用紧凑布局'),
        T('主题：清新 / 经典 / 商务 / 暖阳 / 暗夜；可关闭彩虹分支、切换线条样式与粗细'),
        T('工具栏「插入」：概要（括号归纳）、联系（节点间虚线箭头）、边界（虚线框）、图片、超链接')
      ]),
      T('保存、导出与备份', { id: 'g_export' }, [
        T('所有修改自动保存在浏览器本地（IndexedDB），界面会提示保存时间'),
        T('导出 → 网页（HTML）：单个文件、离线可用，支持折叠/展开、下钻/上钻、平移缩放、查看批注附件'),
        T('导出 → 图片（PNG）/ 矢量图（SVG）/ Markdown 大纲'),
        T('导出 → 工程文件（.mmap）：完整备份，可在「导入」中恢复'),
        T('浏览器本地数据可能被清理，重要内容请定期导出 .mmap 备份')
      ])
    ]),
    rels: [{ from: 'g_table', to: 'g_style', text: '表格也是节点，可单独设置样式', color: '#5B7CFA' }]
  }, 'g');

  return {
    version: 1, id: 'ws_sample', name: '注会《会计》学习笔记', settings: { userName: '我' },
    activeMapId: 'm_root', createdAt: NOW, updatedAt: NOW,
    maps: [mRoot, mCh1, mCh2, mCh3, mCh6, mGuide]
  };
}
if (typeof window !== 'undefined') { window.createSampleWorkspace = createSampleWorkspace; }
if (typeof module !== 'undefined' && module.exports) { module.exports = { createSampleWorkspace: createSampleWorkspace }; }
