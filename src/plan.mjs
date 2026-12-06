// 实切工单规划器：只依当前真实纸图（paper.mjs 的同一套边与连通语义）计算候选，
// 本身绝不划刀、不修改 band。候选是否可签由 order.checkOrder / 实跑 slit 后复核。
import {cells, graph, remnants} from './paper.mjs';

export const CELL_COUNT = cells.length;
export const cellIndex = new Map(cells.map((id, index) => [id, index]));
export const A_CELL = cellIndex.get('0:0');
export const B_CELL = cellIndex.get('0:1');
export const RESERVE_CELL = cellIndex.get('3:3');

const popcount = mask => {
  let n = 0;
  while (mask) { mask &= mask - 1; n++; }
  return n;
};

// 把一张合口带的全部边编译成位掩码邻接结构。
// cutEdges 只含可裁刀位（L/T），胶口 S 永远是常通边。
export function buildGraphBits(join) {
  const all = graph(join);
  const cutEdges = all.filter(edge => edge.kind !== 'glue');
  const cutIndex = new Map(cutEdges.map((edge, i) => [edge.id, i]));
  const incident = Array.from({length: CELL_COUNT}, () => []);
  for (const edge of all) {
    const a = cellIndex.get(edge.a);
    const b = cellIndex.get(edge.b);
    const ei = edge.kind === 'glue' ? -1 : cutIndex.get(edge.id);
    incident[a].push({ei, other: b, id: edge.id, kind: edge.kind});
    incident[b].push({ei, other: a, id: edge.id, kind: edge.kind});
  }
  return {join, all, cutEdges, cutIndex, incident};
}

// 给定已切刀位掩码（cutEdges 的位），返回各连通片的单元格位掩码。
// 语义必须与 remnants() 完全一致：被切的 L/T 边断开，S 胶口保留。
export function componentMasks(join, cutMask = 0) {
  return componentsOfGraph(buildGraphBits(join), cutMask);
}

// 热路径：规划枚举时图结构只编译一次。
function componentsOfGraph(g, cutMask = 0) {
  const {incident} = g;
  const components = [];
  let seen = 0;
  for (let start = 0; start < CELL_COUNT; start++) {
    const startBit = 1 << start;
    if (seen & startBit) continue;
    let visited = 0;
    let frontier = startBit;
    while (frontier) {
      visited |= frontier;
      let next = 0;
      let f = frontier;
      while (f) {
        const bit = f & -f;
        const v = 31 - Math.clz32(bit);
        f -= bit;
        for (const step of incident[v]) {
          if (step.ei >= 0 && (cutMask & (1 << step.ei))) continue;
          next |= 1 << step.other;
        }
      }
      frontier = next & ~visited;
    }
    components.push(visited);
    seen |= visited;
  }
  return components;
}

export function masksToPieces(masks) {
  return masks.map(mask => cells.filter((_, i) => mask & (1 << i))).map(piece => piece.sort());
}

export function cutsToMask(join, cuts) {
  const {cutIndex} = buildGraphBits(join);
  return cuts.reduce((mask, id) => {
    const i = cutIndex.get(id);
    if (i === undefined) throw new RangeError(`未知刀位 ${id}`);
    return mask | (1 << i);
  }, 0);
}

// 与 order.checkOrder 的签收口径一致，但直接返回图算结果（不依赖工单门槛）。
export function evaluateCutSet(join, cuts) {
  const g = buildGraphBits(join);
  const mask = cuts.reduce((m, id) => {
    const i = g.cutIndex.get(id);
    if (i === undefined) throw new RangeError(`未知刀位 ${id}`);
    return m | (1 << i);
  }, 0);
  const masks = componentsOfGraph(g, mask);
  const pieces = masksToPieces(masks);
  const sizes = pieces.map(piece => piece.length).sort((a, b) => a - b);
  const aMask = masks.find(m => m & (1 << A_CELL));
  const aPiece = pieces[ masks.indexOf(aMask) ];
  const splitAB = !(aMask & (1 << B_CELL));
  const sameReserve = Boolean(aMask & (1 << RESERVE_CELL));
  return {
    cuts: [...cuts], count: cuts.length, pieces, aPiece, sizes,
    small: sizes[0] ?? 0, large: sizes[sizes.length - 1] ?? 0,
    pieceCount: pieces.length,
    twoSheets: pieces.length === 2,
    splitAB, sameReserve,
    goal: pieces.length === 2 && splitAB && sameReserve,
  };
}

// 在剩余真缝上求 from→to 的最短行走路线（BFS）。每条 step 都带真实刀/胶口编号与端点。
// 已划断的 L/T 不通行；S 胶口始终通行。
export function findRoute(join, cuts, from = '0:0', to = '3:3', {allowGlue = true} = {}) {
  const cut = new Set(cuts);
  const adj = new Map(cells.map(id => [id, []]));
  for (const edge of graph(join)) {
    if (edge.kind !== 'glue' && cut.has(edge.id)) continue;
    if (edge.kind === 'glue' && !allowGlue) continue;
    adj.get(edge.a).push({mark: edge.id, kind: edge.kind, a: edge.a, b: edge.b, to: edge.b});
    adj.get(edge.b).push({mark: edge.id, kind: edge.kind, a: edge.a, b: edge.b, to: edge.a});
  }
  if (!adj.has(from) || !adj.has(to)) return null;
  const prev = new Map([[from, null]]);
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const here = queue[head];
    if (here === to) break;
    for (const step of adj.get(here)) {
      if (!prev.has(step.to)) { prev.set(step.to, {from: here, step}); queue.push(step.to); }
    }
  }
  if (!prev.has(to)) return null;
  const steps = [];
  let cur = to;
  while (cur !== from) {
    const record = prev.get(cur);
    if (!record) return null;
    steps.unshift({mark: record.step.mark, kind: record.step.kind, a: record.step.a, b: record.step.b, from: record.from, to: cur});
    cur = record.from;
  }
  return {from, to, steps, seamCount: steps.length, glueSteps: steps.filter(s => s.kind === 'glue').length};
}

// 校验一条人工给出的路线：每一步必须是图上现存、未划断的真实边，且首尾相接。
export function validateRoute(join, cuts, route) {
  const cut = new Set(cuts);
  const edgeById = new Map(graph(join).map(e => [e.id, e]));
  let cursor = route.from;
  for (const step of route.steps) {
    const edge = edgeById.get(step.mark);
    if (!edge) return {ok: false, reason: `刀位 ${step.mark} 不在真实纸图上。`};
    if (edge.kind !== 'glue' && cut.has(step.mark)) return {ok: false, reason: `${step.mark} 已实划，不能作剩余真缝行走。`};
    const forward = edge.a === cursor && edge.b === step.to;
    const backward = edge.b === cursor && edge.a === step.to;
    if (!forward && !backward) return {ok: false, reason: `${step.mark} 的端点与路线衔接不符（${cursor}→${step.to}）。`};
    if (step.from !== cursor) return {ok: false, reason: `路线在 ${step.mark} 前断接。`};
    cursor = step.to;
  }
  if (cursor !== route.to) return {ok: false, reason: `路线终点应为 ${route.to}，实际到 ${cursor}。`};
  return {ok: true};
}

// 为每一片生成可沿现存邻边行走的证明：BFS 生成树边 + DFS 往返 walks（覆盖全片每个原格）。
export function pieceWalkProof(join, cuts, piece) {
  const member = new Set(piece);
  const cut = new Set(cuts);
  const adj = new Map(piece.map(id => [id, []]));
  for (const edge of graph(join)) {
    if (!member.has(edge.a) || !member.has(edge.b)) continue;
    if (edge.kind !== 'glue' && cut.has(edge.id)) continue;
    adj.get(edge.a).push(edge);
    adj.get(edge.b).push(edge);
  }
  const root = piece[0];
  const treeEdges = [];
  const seen = new Set([root]);
  const queue = [root];
  for (let head = 0; head < queue.length; head++) {
    const here = queue[head];
    for (const edge of adj.get(here)) {
      const other = edge.a === here ? edge.b : edge.a;
      if (seen.has(other)) continue;
      seen.add(other);
      treeEdges.push({mark: edge.id, kind: edge.kind, a: edge.a, b: edge.b});
      queue.push(other);
    }
  }
  if (seen.size !== piece.length) {
    return {connected: false, spanningEdges: treeEdges, walk: [], covered: [...seen]};
  }
  // 用生成树构造有序深度优先往返序列：相邻条目之间都有一条现存真缝。
  const treeAdj = new Map(piece.map(id => [id, []]));
  for (const e of treeEdges) {
    treeAdj.get(e.a).push({edge: e, to: e.b});
    treeAdj.get(e.b).push({edge: e, to: e.a});
  }
  const seq = [{cell: root, mark: null, kind: null}];
  const walkTree = (here, parent) => {
    for (const {edge, to} of treeAdj.get(here)) {
      if (to === parent) continue;
      seq.push({cell: to, mark: edge.id, kind: edge.kind});
      walkTree(to, here);
      seq.push({cell: here, mark: edge.id, kind: edge.kind});
    }
  };
  walkTree(root, null);
  return {connected: true, spanningEdges: treeEdges, walk: seq, cellsCovered: [...new Set(seq.map(s => s.cell))].sort()};
}

// 0:0 → 3:3 的现场追格分析：能走给路线；走不通给分片边界刀与“恢复哪一刀可接通”的刀证。
export function traceProof(join, cuts, from = '0:0', to = '3:3') {
  const pieces = remnants(join, cuts);
  const route = findRoute(join, cuts, from, to);
  const fromPiece = pieces.find(p => p.includes(from)) ?? null;
  const toPiece = pieces.find(p => p.includes(to)) ?? null;
  const cutSet = new Set(cuts);
  const edgeById = new Map(graph(join).map(e => [e.id, e]));
  const boundaryCuts = [];
  for (const id of cuts) {
    const edge = edgeById.get(id);
    if (!edge || edge.kind === 'glue') continue;
    const pa = pieces.find(p => p.includes(edge.a));
    const pb = pieces.find(p => p.includes(edge.b));
    if (pa !== pb) {
      boundaryCuts.push({mark: id, kind: edge.kind, a: edge.a, b: edge.b,
        aPiece: pieces.indexOf(pa) + 1, bPiece: pieces.indexOf(pb) + 1});
    }
  }
  const bridgeRestorations = [];
  if (!route) {
    for (const id of cuts) {
      const edge = edgeById.get(id);
      if (!edge || edge.kind === 'glue') continue;
      // 只恢复这一刀（其余已划刀仍断）：从 cuts 中去掉 id 后重算追格路线。
      const restored = cuts.filter(c => c !== id);
      const r = findRoute(join, restored, from, to);
      if (r) bridgeRestorations.push({mark: id, a: edge.a, b: edge.b, routeViaRestored: r.steps.map(s => s.mark)});
    }
  }
  return {
    from, to, reachable: Boolean(route), route,
    fromPieceCells: fromPiece, toPieceCells: toPiece,
    pieceCount: pieces.length,
    boundaryCuts,
    bridgeRestorations,
  };
}

// 全量枚举从 band.cuts 真实前缀出发、在 order 约束内的所有续切组。
// 只计算，不执行。返回成本表、Pareto 取舍前沿与同代价真刀组。
export function planCatalog(band, order) {
  if (!band || band.join !== 'straight' && band.join !== 'twist') throw new RangeError('须先合口才有纸图。');
  const g = buildGraphBits(band.join);
  const prefix = [...band.cuts];
  for (const id of prefix) if (!g.cutIndex.has(id)) throw new RangeError(`前缀含非真实刀位 ${id}`);
  const prefixMask = prefix.reduce((m, id) => m | (1 << g.cutIndex.get(id)), 0);
  const guardIdx = order.guard ? g.cutIndex.get(order.guard) : -1;
  if (order.guard && guardIdx === undefined) throw new RangeError('保护刀位不是真实刀口。');
  const avail = g.cutEdges.map((_, i) => i)
    .filter(i => !(prefixMask & (1 << i)) && i !== guardIdx);
  const budget = order.maxCuts - prefix.length;
  if (budget < 0) {
    return {join: band.join, prefix, order: {...order}, budget, enumeration: {nodes: 0, goalGroups: []},
      costTable: [], pareto: [], admissible: [], blocked: '真实已划刀数已超过总刀上限，只能先交账。'};
  }

  const goalGroups = [];
  const distribution = new Map(); // totalCount -> Map(small -> count)
  let nodes = 0;
  const combo = [];

  const record = (comboMask) => {
    nodes++;
    const mask = prefixMask | comboMask;
    const masks = componentsOfGraph(g, mask);
    const pieces = masksToPieces(masks);
    const sizes = pieces.map(p => p.length).sort((a, b) => a - b);
    const aMask = masks.find(m => m & (1 << A_CELL));
    const goal = pieces.length === 2 && (aMask & (1 << RESERVE_CELL)) && !(aMask & (1 << B_CELL));
    if (!goal) return;
    const addedIds = combo.map(i => g.cutEdges[i].id);
    const canonicalCuts = g.cutEdges.filter((_, i) => mask & (1 << i)).map(e => e.id);
    const totalCount = prefix.length + combo.length;
    const small = sizes[0];
    const entry = {
      totalCuts: totalCount, addedCount: combo.length,
      cuts: canonicalCuts, added: addedIds,
      sizes, small, large: sizes[1],
      pieces,
      meetsMin: small >= order.minPiece,
      respectsGuard: !order.guard || !canonicalCuts.includes(order.guard),
    };
    goalGroups.push(entry);
    if (!distribution.has(totalCount)) distribution.set(totalCount, new Map());
    const bySmall = distribution.get(totalCount);
    bySmall.set(small, (bySmall.get(small) ?? 0) + 1);
  };

  const dfs = (start, comboMask) => {
    record(comboMask);
    if (combo.length === budget) return;
    for (let i = start; i < avail.length; i++) {
      combo.push(avail[i]);
      dfs(i + 1, comboMask | (1 << avail[i]));
      combo.pop();
    }
  };
  dfs(0, 0);

  const costTable = [...distribution.entries()].sort((a, b) => a[0] - b[0]).map(([count, bySmall]) => {
    const bestSmall = Math.max(...bySmall.keys());
    const bestGroups = goalGroups.filter(p => p.totalCuts === count && p.small === bestSmall);
    return {
      totalCuts: count,
      goalGroupCount: [...bySmall.values()].reduce((a, b) => a + b, 0),
      sizeDistribution: Object.fromEntries([...bySmall.entries()].sort((a, b) => a[0] - b[0])),
      bestSmall,
      bestGroups: bestGroups.map(summarizeGroup),
    };
  });

  // Pareto 前沿：刀数更少、小片更大者支配。
  const pareto = goalGroups
    .filter(p => !goalGroups.some(q => q.totalCuts <= p.totalCuts && q.small >= p.small &&
      (q.totalCuts < p.totalCuts || q.small > p.small)))
    .sort((a, b) => a.totalCuts - b.totalCuts || b.small - a.small)
    .map(summarizeGroup);

  const admissible = goalGroups.filter(p => p.meetsMin && p.respectsGuard)
    .sort((a, b) => a.totalCuts - b.totalCuts || b.small - a.small)
    .map(p => ({
      totalCuts: p.totalCuts, addedCount: p.addedCount,
      cuts: p.cuts, added: p.added,
      sizes: p.sizes, small: p.small, large: p.large, meetsMin: p.meetsMin,
    }));

  return {
    join: band.join, prefix: [...prefix], order: {...order}, budget,
    guardExcluded: order.guard || null,
    enumeration: {nodes, goalGroupCount: goalGroups.length, availableKnives: avail.length},
    costTable, pareto, admissible,
    blocked: admissible.length ? null :
      `在真实前缀 ${prefix.length} 刀上，${order.maxCuts} 刀上限与小片至少 ${order.minPiece} 格${order.guard ? `、护住 ${order.guard}` : ''} 无同时满足的两片签单组。`,
  };
}

function summarizeGroup(p) {
  return {
    totalCuts: p.totalCuts, addedCount: p.addedCount,
    cuts: p.cuts, added: p.added,
    sizes: p.sizes, small: p.small, large: p.large,
    meetsMin: p.meetsMin,
    pieces: p.pieces,
  };
}
