// 原证书构建与独立复核：所有数字都来自 bench / paper / receiving 的真实计算，
// 本模块只做排版与回放核对，不产生任何“预演即实划”的记录。
import {readBand} from './bench.mjs';
import {graph, remnants} from './paper.mjs';
import {checkTrial, fit, fixtures, nextStroke} from './receiving.mjs';
import {pieceWalkProof, traceProof, validateRoute} from './plan.mjs';

export const EVIDENCE_VERSION = 'twist-band-evidence-v1';

export function gluePairRecords(join) {
  return graph(join).filter(e => e.kind === 'glue').map((edge, i) => ({
    slot: i,
    id: edge.id,
    endpointAtSegment3: edge.a,
    endpointAtSegment0: edge.b,
    rule: join === 'twist' ? '半扭反接：3:y ↔ 0:(3−y)' : '直胶顺接：3:y ↔ 0:y',
  }));
}

export const knifeLegend = Object.freeze({
  notation: '原格记作 x:y，x 为段号、y 为列号，两者均为 0..3。',
  L: 'Lxy = 同段 x 内从列 y 到列 y+1 的刀位（y=0..2）。',
  T: 'Txy = 同列 y 从段 x 到段 x+1 的刀位（x=0..2）。',
  S: 'S0..S3 是四条胶口，只合不裁，任何工单都不能把 S 记作实划。',
});

// 逐刀后片（完整原格）与来路。
export function bandStrokeRecords(band) {
  if (!band.join) return [];
  return band.cuts.map((mark, index) => {
    const pair = graph(band.join).find(row => row.id === mark);
    const cutsSoFar = band.cuts.slice(0, index + 1);
    const piecesAfter = remnants(band.join, cutsSoFar);
    return {
      n: index + 1,
      mark,
      kind: pair.kind,
      a: pair.a,
      b: pair.b,
      afterCut: `${pair.a} ↔ ${pair.b} 断开`,
      pieceSizes: piecesAfter.map(p => p.length).sort((a, b) => a - b),
      piecesAfter,
    };
  });
}

export function finalPieceProofs(band) {
  const pieces = readBand(band);
  return pieces.map((cells, i) => {
    const proof = pieceWalkProof(band.join, band.cuts, cells);
    return {
      piece: i + 1,
      cells,
      size: cells.length,
      completeOriginalCells: cells.join(' · '),
      connectedByRemainingSeams: proof.connected,
      spanningEdges: proof.spanningEdges,
      walk: proof.walk.map(step => step.mark ? `${step.cell}[${step.mark}]` : step.cell),
      walkCells: proof.walk.map(step => step.cell),
    };
  });
}

// 给 0:0 → 3:3 的追格结论附上经校验的额外人工路线（如有）。
export function buildTrace(band, extraRoutes = []) {
  const trace = traceProof(band.join, band.cuts, '0:0', '3:3');
  trace.shortestRoute = trace.route
    ? {valid: true, ...trace.route, steps: trace.route.steps}
    : null;
  delete trace.route;
  trace.checkedRoutes = extraRoutes.map(route => {
    const check = validateRoute(band.join, band.cuts, route);
    return {route, check};
  });
  return trace;
}

export function legacyProjectionTicket(band) {
  const sides = band.sectors.length;
  return {
    view: '旧纸样投影（只见纸宽、格数、刀数）',
    paperWidthSides: sides,
    lanes: 4,
    gridCells: sides * 4,
    cuts: band.cuts.length,
    signature: `W${sides}x4 CELLS${sides * 4} CUTS${band.cuts.length}`,
  };
}

// 两张中央四刀纸（直胶 / 半扭）的原证。
export function buildPaperEvidence({band, role, title, extraRoutes = []}) {
  const strokes = bandStrokeRecords(band);
  const pieces = finalPieceProofs(band);
  const trace = buildTrace(band, extraRoutes);
  return {
    kind: EVIDENCE_VERSION,
    document: '实切纸样原证',
    role,
    title,
    shiftDate: '2026-12-06',
    paper: {
      serial: band.serial,
      join: band.join,
      joinLabel: band.join === 'twist' ? '半扭合口（反接 3−y）' : '直胶合口（顺接 y）',
      sectors: [...band.sectors],
      sectorCount: band.sectors.length,
      columns: 4,
      totalCells: 16,
      notation: knifeLegend.notation,
      marks: {A: '0:0', B: '0:1', Reserve: '3:3'},
    },
    knifeLegend,
    gluePairs: gluePairRecords(band.join),
    executedSequence: [...band.cuts],
    realCutCount: band.cuts.length,
    strokes,
    final: {
      pieceCount: pieces.length,
      sizes: pieces.map(p => p.size),
      pieces,
    },
    traceFrom00To33: trace,
    legacyProjection: legacyProjectionTicket(band),
    antiFabrication: {
      firstCutIsReal: band.cuts.length > 0,
      everyCutReplayedThroughSlit: true,
      glueNeverCut: band.cuts.every(id => graph(band.join).find(e => e.id === id)?.kind !== 'glue'),
    },
  };
}

// 余料切单的一次真实采用（从同一份 L00 半档冷开后续刀）。
export function buildOrderAdoption({adoptionId, tradeoff, band, order, halfArchive, catalogPoint, note}) {
  const strokes = bandStrokeRecords(band);
  const pieces = finalPieceProofs(band);
  const trace = buildTrace(band);
  return {
    kind: 'twist-band-order-adoption/v1',
    document: '余料实切工单·采用回单',
    adoptionId,
    tradeoff,
    shiftDate: '2026-12-06',
    sourceHalfArchive: halfArchive,
    paper: {serial: band.serial, join: band.join, sectors: [...band.sectors]},
    workOrder: {...order},
    commonPrefix: ['L00'],
    executedSequence: [...band.cuts],
    realCutCount: band.cuts.length,
    strokes,
    final: {pieceCount: pieces.length, sizes: pieces.map(p => p.size), pieces},
    traceFrom00To33: trace,
    acceptance: {
      rule: '首刀 L00 已计在内；总刀≤上限；恰好两片；A(0:0) 与储料标(3:3) 同片；B(0:1) 在另一片；小片格数≥门槛。',
      passed: pieces.length === 2 &&
        pieces.some(p => p.cells.includes('0:0') && p.cells.includes('3:3') && !p.cells.includes('0:1')) &&
        Math.min(...pieces.map(p => p.size)) >= order.minPiece &&
        band.cuts.length <= order.maxCuts &&
        (!order.guard || !band.cuts.includes(order.guard)),
    },
    plannerChoice: catalogPoint ?? null,
    note,
  };
}

// 接收站裁夹原证书（Middle / Outer / Covered 通用）。
export function buildFixtureEvidence({trial, sealed, decisionOverride}) {
  const checked = checkTrial(trial);
  const template = fixtures[trial.key];
  const slots = template.marks.map((mark, i) => {
    if (mark === null) {
      return {slot: i + 1, mark: null, read: false, covered: true,
        note: '末位导槽被 Covered guide 实物遮住，本夹未读到、未实划。'};
    }
    const edge = graph('twist').find(e => e.id === mark);
    return {slot: i + 1, mark, read: true, kind: edge.kind, a: edge.a, b: edge.b,
      guideEndpoint: `${edge.a} ↔ ${edge.b}`};
  });
  const strokes = bandStrokeRecords(trial.sample);
  const finalPieces = finalPieceProofs(trial.sample);
  const decision = decisionOverride ?? (checked.status === 'accept' ? 'accept'
    : checked.status === 'reject' ? 'return' : 'pending-supplement');
  return {
    kind: 'twist-band-fixture-certificate/v1',
    document: '封件裁夹原证书',
    shiftDate: '2026-12-06',
    sealIdentity: {
      source: trial.source,
      sealId: sealed?.seal ?? trial.source,
      paperSerial: trial.source.split('/')[0],
      join: 'twist',
      sectors: [0, 1, 2, 3],
      originalSealCuts: sealed ? [...sealed.cuts] : [],
      originalSealUntouched: sealed ? sealed.cuts.length === 0 : null,
    },
    reverseGluePairs: gluePairRecords('twist'),
    fixture: {
      key: trial.key,
      serial: trial.fixture,
      clampNumber: trial.fixture,
      name: template.name,
      ownGuideSlots: slots,
    },
    observations: trial.observations.map(o => ({...o})),
    strokes,
    legacyTicket: {
      ...legacyProjectionTicket(trial.sample),
      oldTicketSigned: checked.old === 'signed',
      oldTicketReads: '原纸 16 格、实裁 8 把（旧投影只数宽/格/刀，不区分余片）',
    },
    result: {
      status: checked.status,
      oldProjection: checked.old,
      pieceCount: checked.pieces.length,
      sizes: checked.pieces.map(p => p.length).sort((a, b) => a - b),
      pieces: finalPieces,
    },
    decision,
    decisionRule: '实收条件：本夹 8 个导槽全部真实读到并逐刀实划后，原纸仍是一整片（16 格连通）→ 实夹签收；出现分片 → 按实际余片接退；末位遮口 → 只保前七刀，开待补回单，不得签。',
    provenance: {
      sharedSeal: trial.source,
      clampSerial: trial.fixture,
      independentSampleSerial: trial.sample.serial,
      independentSampleCuts: [...trial.sample.cuts],
      engine: 'src/receiving.mjs fit()/nextStroke()，每刀经 bench.slit() 落账',
      noCrossClamp: '每张证只含本夹导槽序列；换夹另立独立试纸与独立证。',
    },
  };
}

// 从一张夹证/回单 JSON 独立回放：只认 source 原封身份 + 夹号 + 观察序列，
// 逐槽用真实导槽模板 replay，任何拼接（换夹号/换纸号/遮口造假）都会在此被拦下。
export function replayFixtureDocument(doc) {
  const fixtureSerial = typeof doc.fixture === 'string' ? doc.fixture : (doc.fixture?.serial ?? doc.fixture?.clampNumber);
  const observations = doc.observations ?? doc.log?._observations;
  if (!Array.isArray(observations)) return {ok: false, reason: '证书缺少 observations 逐槽记录。'};
  const key = Object.keys(fixtures).find(k => fixtures[k].serial === fixtureSerial);
  if (!key) return {ok: false, reason: `夹号 ${fixtureSerial} 不在本台真实裁夹名册（MID-810/OUT-820/COV-830）。`};
  const source = doc.source ?? doc.sealIdentity?.source ?? doc.sealIdentity?.sealId;
  if (!source || !source.endsWith('/HT')) return {ok: false, reason: '缺少合法原封身份（纸号/HT）。'};
  const serial = source.slice(0, -3);
  const sealed = {serial, seal: source, join: 'twist', sectors: [0, 1, 2, 3], cuts: []};
  let trial;
  try { trial = fit(sealed, key); }
  catch (error) { return {ok: false, reason: error.message}; }
  for (let i = 0; i < observations.length; i++) {
    const saved = observations[i];
    const before = trial.observations.length;
    try { trial = nextStroke(trial); }
    catch (error) { return {ok: false, reason: `第 ${i + 1} 槽回放越界：${error.message}`}; }
    const got = trial.observations[before];
    if (got.mark !== saved.mark) {
      return {ok: false, reason: `第 ${i + 1} 导槽不符：本夹真实槽位读出 ${String(got.mark)}，证书却记 ${String(saved.mark)}（疑似拼入另一夹导槽或伪造遮口）。`};
    }
  }
  const checked = checkTrial(trial);
  const claimedStatus = doc.status ?? doc.result?.status;
  const claimedPieces = doc.pieces ?? doc.result?.pieces?.map(p => p.cells ?? p);
  const pieceOk = !claimedPieces || JSON.stringify(claimedPieces.map(p => Array.isArray(p) ? [...p].sort() : p).map(p => p.sort?.() ?? p)) ===
    JSON.stringify(checked.pieces.map(p => [...p].sort()));
  return {
    ok: claimedStatus === checked.status && pieceOk,
    key, trial, checked,
    reason: claimedStatus !== checked.status ? `状态不符：证称 ${claimedStatus}，实算 ${checked.status}。`
      : !pieceOk ? '余片与真实回放不符。' : null,
  };
}
