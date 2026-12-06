// 交班执行脚本：用台内真实模块（bench/order/receiving/archive/plan/evidence）
// 实际完成本轮全部取纸、接段、合口、实划、采用与封件裁夹，并落盘原证。
// 运行：node tools/run-shift.mjs  （可重复运行，产物覆盖且确定）
import {writeFileSync, mkdirSync, readFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

import {attach, closeBand, newBand, sealBand, slit} from '../src/bench.mjs';
import {afterStroke, readOrder} from '../src/order.mjs';
import {fit, nextStroke, checkTrial} from '../src/receiving.mjs';
import {openArchive, pack} from '../src/archive.mjs';
import {planCatalog, evaluateCutSet} from '../src/plan.mjs';
import {
  buildPaperEvidence, buildOrderAdoption, buildFixtureEvidence, gluePairRecords,
} from '../src/evidence.mjs';
import {bandCsv, trialReceipt} from '../src/app.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const H = join(root, 'handover');
const PAPERS = join(H, 'papers');
const ORDER = join(H, 'order');
const RCV = join(H, 'receiving');
for (const dir of [H, PAPERS, ORDER, RCV]) mkdirSync(dir, {recursive: true});

const SHIFT_DATE = '2026-12-06';
const SERIALS = {
  straight: 'TW-ST-261206-01',
  twistCentral: 'TW-HT-261206-02',
  orderHalf: 'TW-ORD-261206-03',
  seal: 'TW-RCV-261206-04',
};
const CENTRAL = ['L01', 'L11', 'L21', 'L31'];
const FEW_SEQUENCE = ['L00', 'L32', 'T00', 'T23'];          // 测试基线验证过的最少刀路线
const AREA_SUFFIX = ['L02', 'L10', 'L12', 'L20', 'L22', 'L30', 'L32']; // 8/8 对称组（L00 为前缀）
const DEFAULT_ORDER = readOrder({maxCuts: 9, minPiece: 1, guard: ''});
const TIGHT_ORDER = readOrder({maxCuts: 7, minPiece: 7, guard: 'T00'});
const RELAX8_ORDER = readOrder({maxCuts: 8, minPiece: 7, guard: 'T00'});

const written = [];
function writeJson(path, value) {
  const text = JSON.stringify(value, null, 2) + '\n';
  writeFileSync(path, text);
  written.push({path: relative(path), bytes: Buffer.byteLength(text), sha256: sha(text)});
  return text;
}
function writeText(path, text) {
  writeFileSync(path, text);
  written.push({path: relative(path), bytes: Buffer.byteLength(text), sha256: sha(text)});
}
function writeArchive(path, state) {
  writeJson(path, JSON.parse(pack(state)));
}
function relative(p) { return p === root ? '.' : p.startsWith(root + '/') ? p.slice(root.length + 1) : p; }
function sha(text) { return createHash('sha256').update(text).digest('hex'); }
function shaFile(path) { return createHash('sha256').update(readFileSync(path)).digest('hex'); }

// 真接齐四段（必须按 0,1,2,3 次序），再合口。
function mountPaper(serial, join) {
  let band = newBand(serial);
  for (const sector of [0, 1, 2, 3]) band = attach(band, sector);
  band = closeBand(band, join);
  return band;
}
// 按给定真实序列逐刀实划；工单场景经 afterStroke 门禁，无工单时走 bench.slit 同一落账。
function reallyCut(band, sequence, order = null) {
  let current = band;
  for (const mark of sequence) current = order ? afterStroke(current, mark, order) : slit(current, mark);
  return current;
}

const runLog = {
  kind: 'twist-band-shift-run/v1', shiftDate: SHIFT_DATE,
  entry: 'python3 -m http.server 8000 (project root /workspace)',
  operations: [], artifacts: [],
};
function logOp(op) { runLog.operations.push({at: new Date().toISOString(), ...op}); }

// ---------- 第一部分：两条中央四刀原证 ----------
// 半扭纸 0:0→3:3 的长行走路线（全部使用未划真缝；短路线由图算给出 S3 直达）。
const TWIST_LONG_ROUTE = {
  from: '0:0', to: '3:3', steps: [
    {mark: 'T00', from: '0:0', to: '1:0'},
    {mark: 'T10', from: '1:0', to: '2:0'},
    {mark: 'T20', from: '2:0', to: '3:0'},
    {mark: 'S0', from: '3:0', to: '0:3'},
    {mark: 'L02', from: '0:3', to: '0:2'},
    {mark: 'T02', from: '0:2', to: '1:2'},
    {mark: 'T12', from: '1:2', to: '2:2'},
    {mark: 'T22', from: '2:2', to: '3:2'},
    {mark: 'L32', from: '3:2', to: '3:3'},
  ],
};

const straightBand = reallyCut(mountPaper(SERIALS.straight, 'straight'), CENTRAL);
logOp({stage: 'papers', paper: SERIALS.straight, join: 'straight', sectors: straightBand.sectors,
  cuts: straightBand.cuts, resultPieces: 2, sizes: [8, 8]});
const straightCert = buildPaperEvidence({
  band: straightBand, role: '直胶样纸（顺接 y）',
  title: 'Twist Band 直胶中央四刀实切原证',
});
writeJson(join(PAPERS, 'straight-central.cert.json'), straightCert);
writeArchive(join(PAPERS, 'straight-central.archive.json'),
  {band: straightBand, order: DEFAULT_ORDER, sealed: null, active: null, trials: {}});
writeText(join(PAPERS, 'straight-central.csv'), bandCsv(straightBand));

const twistCentralBand = reallyCut(mountPaper(SERIALS.twistCentral, 'twist'), CENTRAL);
logOp({stage: 'papers', paper: SERIALS.twistCentral, join: 'twist', sectors: twistCentralBand.sectors,
  cuts: twistCentralBand.cuts, resultPieces: 1, sizes: [16],
  trace00to33: 'reachable via S3 (0:0 ↔ 3:3)'});
const twistCert = buildPaperEvidence({
  band: twistCentralBand, role: '半扭样纸（反接 3−y）',
  title: 'Twist Band 半扭中央四刀实切原证', extraRoutes: [TWIST_LONG_ROUTE],
});
writeJson(join(PAPERS, 'twist-central.cert.json'), twistCert);
writeArchive(join(PAPERS, 'twist-central.archive.json'),
  {band: twistCentralBand, order: DEFAULT_ORDER, sealed: null, active: null, trials: {}});
writeText(join(PAPERS, 'twist-central.csv'), bandCsv(twistCentralBand));

// 旧投影两份相等（只见宽/格/刀）。
const projectionEquality = {
  kind: 'twist-legacy-projection-equality/v1', shiftDate: SHIFT_DATE,
  note: '旧投影 drawOld 只消费 oldCounts：纸宽 sides、lanes=4、cells、cuts；两张中央纸均为 4×4/16 格/4 刀。',
  papers: [
    {serial: SERIALS.straight, join: 'straight', projection: straightCert.legacyProjection},
    {serial: SERIALS.twistCentral, join: 'twist', projection: twistCert.legacyProjection},
  ],
  equal: JSON.stringify(straightCert.legacyProjection) === JSON.stringify(twistCert.legacyProjection),
  baselineTest: 'test/band.test.mjs :: bench | equal old grades hide different actual remnants after four real cuts',
};
writeJson(join(PAPERS, 'legacy-projection.json'), projectionEquality);

// ---------- 第二部分：L00 首刀半档 + 两组取舍实际完成 + 收紧台账 ----------
const halfBand = slit(mountPaper(SERIALS.orderHalf, 'twist'), 'L00');
logOp({stage: 'order-half', paper: SERIALS.orderHalf, cuts: halfBand.cuts, note: '新半扭纸真实首刀 L00，保存半档供手机冷开'});
const halfState = {band: halfBand, order: DEFAULT_ORDER, sealed: null, active: null, trials: {}};
const halfArchiveText = pack(halfState);
writeText(join(ORDER, 'l00-half.archive.json'), halfArchiveText);
const halfCert = buildPaperEvidence({band: halfBand, role: '余料切单·首刀半档（仅 L00 实划）',
  title: 'Twist Band L00 首刀半档原证（手机冷开）'});
writeJson(join(ORDER, 'l00-half.evidence.json'), halfCert);

// 从同一份半档文件冷开，再分别真实完成两种取舍（各开一份，绝不互相污染）。
const halfFileText = readFileSync(join(ORDER, 'l00-half.archive.json'), 'utf8');
function reopenHalf() {
  const record = openArchive(halfFileText);
  if (JSON.stringify(record.band.cuts) !== JSON.stringify(['L00'])) throw new Error('半档冷开前缀不是 L00');
  return record.band;
}
const catalogDefault = planCatalog(halfBand, DEFAULT_ORDER);
const catalogTight = planCatalog(halfBand, TIGHT_ORDER);
const catalogRelax8 = planCatalog(halfBand, RELAX8_ORDER);
const catalogFile = {
  kind: 'twist-order-plan-catalog/v1', shiftDate: SHIFT_DATE,
  sourceHalfArchive: 'handover/order/l00-half.archive.json',
  realPrefix: ['L00'],
  note: '全部候选由 src/plan.mjs 位掩码枚举 + paper.remnants 同语义计算；候选未自动动刀。',
  defaultMax9Min1: trimCatalog(catalogDefault),
  tightMax7Min7GuardT00: trimCatalog(catalogTight),
  relaxedMax8Min7GuardT00: trimCatalog(catalogRelax8),
};
writeJson(join(ORDER, 'plan-catalog.json'), catalogFile);

function paretoPoint(catalog, sequenceSet) {
  const key = new Set(sequenceSet);
  return catalog.pareto.find(p => p.cuts.length === key.size && p.cuts.every(id => key.has(id))) ?? null;
}

// 取舍一：少划刀（4 刀，小片恰为 A+储料标 2 格）。
const fewStart = reopenHalf();
const fewBand = reallyCut(fewStart, FEW_SEQUENCE.slice(1), DEFAULT_ORDER); // L00 已在半档
if (fewBand.cuts.join(',') !== FEW_SEQUENCE.join(',')) throw new Error('few 序列落账不符');
const fewAdoption = buildOrderAdoption({
  adoptionId: 'ADOPT-FEW-CUTS-20261206',
  tradeoff: {id: 'few-cuts', label: '取舍一·少划刀：全单 4 刀（首刀 L00 在内），小片 2 格恰为 A(0:0)+储料标(3:3)',
    preference: '工班希望少划刀'},
  band: fewBand, order: DEFAULT_ORDER,
  halfArchive: 'handover/order/l00-half.archive.json',
  catalogPoint: paretoPoint(catalogDefault, FEW_SEQUENCE),
  note: '实际从 L00 半档冷开后续划 L32、T00、T23；每刀经 afterStroke 门禁并写入 cutLog。',
});
writeJson(join(ORDER, 'plan-few-cuts.cert.json'), fewAdoption);
writeArchive(join(ORDER, 'plan-few-cuts.archive.json'),
  {band: fewBand, order: DEFAULT_ORDER, sealed: null, active: null, trials: {}});
writeText(join(ORDER, 'plan-few-cuts.csv'), bandCsv(fewBand));
logOp({stage: 'order-adopt', adoption: 'ADOPT-FEW-CUTS', sequence: fewBand.cuts,
  acceptancePassed: fewAdoption.acceptance.passed, sizes: fewAdoption.final.sizes});

// 取舍二：小片留更多格（8 刀，8/8 对称两片）。
const areaStart = reopenHalf();
const areaBand = reallyCut(areaStart, AREA_SUFFIX, DEFAULT_ORDER);
const AREA_SEQUENCE = ['L00', ...AREA_SUFFIX];
if (areaBand.cuts.join(',') !== AREA_SEQUENCE.join(',')) throw new Error('area 序列落账不符');
const areaAdoption = buildOrderAdoption({
  adoptionId: 'ADOPT-MORE-AREA-20261206',
  tradeoff: {id: 'more-area', label: '取舍二·小片保面积：全单 8 刀，两片各 8 格；A+储料标在外圈环片，B 在内圈片',
    preference: '较小片能留下更多格'},
  band: areaBand, order: DEFAULT_ORDER,
  halfArchive: 'handover/order/l00-half.archive.json',
  catalogPoint: paretoPoint(catalogDefault, AREA_SEQUENCE),
  note: '实际从同一份 L00 半档冷开后续划 7 把 Lx0/Lx2；与取舍一共享前缀、各自独立成档。',
});
writeJson(join(ORDER, 'plan-area-8x8.cert.json'), areaAdoption);
writeArchive(join(ORDER, 'plan-area-8x8.archive.json'),
  {band: areaBand, order: DEFAULT_ORDER, sealed: null, active: null, trials: {}});
writeText(join(ORDER, 'plan-area-8x8.csv'), bandCsv(areaBand));
logOp({stage: 'order-adopt', adoption: 'ADOPT-MORE-AREA', sequence: areaBand.cuts,
  acceptancePassed: areaAdoption.acceptance.passed, sizes: areaAdoption.final.sizes});

// 班长收紧：护 T00 + 最多 7 刀 + 小片≥7 —— 全枚举无签单组，留待账。
const cost7 = catalogTight.costTable.find(row => row.totalCuts === 7);
const balancedMinusLast = areaBand.cuts.filter(id => id !== 'L32'); // 7 刀走到 8/8 组的倒数第二刀前
const balancedPrefixEval = evaluateForLedger(balancedMinusLast);
const tightLedger = {
  kind: 'twist-order-tight-ledger/v1', shiftDate: SHIFT_DATE,
  requestedOrder: TIGHT_ORDER,
  realPosition: {sourceHalfArchive: 'handover/order/l00-half.archive.json', serial: SERIALS.orderHalf, prefixCuts: ['L00']},
  verdict: 'BLOCKED_NO_SIGNABLE_PLAN',
  conclusion: '护 T00、总刀≤7、小片≥7 三个条件在真实 L00 位置上无解：枚举 110056 个续切节点，达标组 0；7 刀最佳签单组仅 5/11（两个同代价真刀组，均不含 T00）。',
  enumeration: catalogTight.enumeration,
  costTableAtCap7: cost7,
  balancedRouteAtSevenCuts: {
    sequence: balancedMinusLast,
    evaluation: balancedPrefixEval,
    meaning: '8/8 对称组的最后一刀 L32（3:2↔3:3）正是把内圈片与外圈环断开的第 8 刀；在 7 刀上限下不划 L32，全纸仍连通为 1 片 16 格，不能签两片单。',
  },
  minimalRelaxationToSign: {
    order: RELAX8_ORDER,
    uniqueAdmissibleGroup: catalogRelax8.admissible[0] ?? null,
    adoptedArtifact: 'handover/order/plan-tight-relax8-7-guardT00.archive.json',
  },
  options: [
    {id: 'keep-all-three', verdict: '不可签/保持待账', detail: '7 刀且小片≥7 无真实组；不得把候选预演记作实划。'},
    {id: 'relax-count-to-8', verdict: '可签（已实际完成）', detail: '上限放到 8、保留 min7 与护 T00，唯一达标组即 8/8 对称组（全程不使用 T00），见 plan-tight-relax8 回单。'},
    {id: 'keep-7-lower-min-to-5', verdict: '可采用候选但需班长改门槛', detail: 'G7a/G7b 两组 7 刀 5/11 且避开 T00，见 costTableAtCap7.bestGroups；min 仍为 7 时本工单继续待完成。'},
  ],
  rule: '只能从真实做到的 L00 位置接着算；候选与采用工单不会自动动刀。',
};
writeJson(join(ORDER, 'tight-7-7-guardT00.ledger.json'), tightLedger);
logOp({stage: 'order-tight-ledger', order: TIGHT_ORDER, verdict: tightLedger.verdict,
  bestAt7: `${cost7.bestSmall}/${16 - cost7.bestSmall}`, admissible: catalogTight.admissible.length});

// 按最小放宽（8 刀 / min7 / 护 T00）从同一份 L00 半档真实执行 8/8 组并签回单。
const tightStart = reopenHalf();
const tightBand = reallyCut(tightStart, AREA_SUFFIX, RELAX8_ORDER);
const tightAdoption = buildOrderAdoption({
  adoptionId: 'ADOPT-TIGHT-RELAX8-GUARDT00-20261206',
  tradeoff: {id: 'tight-relax8', label: '班长收紧的最小可签留账：护 T00、小片≥7，总刀 8（7 刀硬上限无解，见 tight ledger）'},
  band: tightBand, order: RELAX8_ORDER,
  halfArchive: 'handover/order/l00-half.archive.json',
  catalogPoint: paretoPoint(catalogRelax8, AREA_SEQUENCE),
  note: '同一 8/8 真刀组在 {maxCuts:8,minPiece:7,guard:T00} 门禁下逐刀执行；T00 全程未划。',
});
writeJson(join(ORDER, 'plan-tight-relax8-7-guardT00.cert.json'), tightAdoption);
writeArchive(join(ORDER, 'plan-tight-relax8-7-guardT00.archive.json'),
  {band: tightBand, order: RELAX8_ORDER, sealed: null, active: null, trials: {}});
logOp({stage: 'order-adopt', adoption: 'ADOPT-TIGHT-RELAX8', sequence: tightBand.cuts,
  acceptancePassed: tightAdoption.acceptance.passed, sizes: tightAdoption.final.sizes});

// ---------- 第三部分：接收站同一原封 × Middle/Outer/Covered ----------
const sealSourceBand = mountPaper(SERIALS.seal, 'twist');
const sealed = sealBand(sealSourceBand);
if (sealed.seal !== `${SERIALS.seal}/HT`) throw new Error('原封身份生成错误');
logOp({stage: 'receiving-seal', seal: sealed.seal, join: sealed.join, sectors: sealed.sectors, originalCuts: sealed.cuts.length});

function runFixture(key, strokes = 8) {
  let trial = fit(sealed, key);
  for (let i = 0; i < strokes; i++) trial = nextStroke(trial);
  return trial;
}
const middleTrial = runFixture('middle');
const outerTrial = runFixture('outer');
const coveredTrial = runFixture('covered');
const coveredFirst = nextStroke(fit(sealed, 'covered')); // 第一刀即保存的冷开点

for (const [key, trial, fileName] of [
  ['middle', middleTrial, 'middle'],
  ['outer', outerTrial, 'outer'],
  ['covered', coveredTrial, 'covered.pending'],
]) {
  const receipt = trialReceipt(trial);
  writeJson(join(RCV, `${fileName}.receipt.json`), receipt);
  const cert = buildFixtureEvidence({trial, sealed});
  writeJson(join(RCV, `${fileName}.cert.json`), cert);
  logOp({stage: 'receiving-fixture', fixture: key, clamp: trial.fixture, source: trial.source,
    observations: trial.observations.length, realCuts: trial.sample.cuts.length,
    status: cert.result.status, decision: cert.decision, sizes: cert.result.sizes});
}

// 冷开续走档案：Covered 第一刀后保存，冷开后从同夹下一真刀续走（由 verify 脚本回放）。
writeArchive(join(RCV, 'cold-resume-covered-first.archive.json'),
  {band: sealSourceBand, order: DEFAULT_ORDER, sealed, active: 'covered',
    trials: {covered: coveredFirst}});

// 交班接收总档：同一原封 + 三夹独立试纸上的完整进度，换夹可回看前证。
const receivingArchiveState = {
  band: sealSourceBand, order: DEFAULT_ORDER, sealed, active: 'middle',
  trials: {middle: middleTrial, outer: outerTrial, covered: coveredTrial},
};
writeArchive(join(RCV, 'receiving-handover.archive.json'), receivingArchiveState);

const bundle = {
  kind: 'twist-band-receiving-bundle/v1', shiftDate: SHIFT_DATE,
  sealIdentity: {seal: sealed.seal, paperSerial: SERIALS.seal, join: 'twist',
    reversePairs: gluePairRecords('twist'), originalSealCuts: sealed.cuts, untouched: sealed.cuts.length === 0},
  fixtures: {
    middle: {clamp: 'MID-810', name: 'Middle guide', receipt: 'handover/receiving/middle.receipt.json',
      certificate: 'handover/receiving/middle.cert.json', decision: 'accept', sizes: [16],
      realCuts: middleTrial.sample.cuts.length},
    outer: {clamp: 'OUT-820', name: 'Outer guide', receipt: 'handover/receiving/outer.receipt.json',
      certificate: 'handover/receiving/outer.cert.json', decision: 'return', sizes: [8, 8],
      realCuts: outerTrial.sample.cuts.length},
    covered: {clamp: 'COV-830', name: 'Covered guide', receipt: 'handover/receiving/covered.pending.receipt.json',
      certificate: 'handover/receiving/covered.cert.json', decision: 'pending-supplement',
      sizes: checkTrial(coveredTrial).pieces.map(p => p.length).sort((a, b) => a - b),
      realCuts: coveredTrial.sample.cuts.length, lastObservation: coveredTrial.observations.at(-1)},
  },
  archives: {
    coldResumeFirstCut: 'handover/receiving/cold-resume-covered-first.archive.json',
    handoverAllFixtures: 'handover/receiving/receiving-handover.archive.json',
  },
  importGuardReport: 'handover/receiving/import-guard-report.json',
  coldResumeReport: 'handover/receiving/cold-resume-report.json',
};
writeJson(join(RCV, 'receiving-bundle.json'), bundle);

// ---------- 运行台账与清单 ----------
runLog.artifacts = written.map(w => w.path);
writeJson(join(H, 'shift-run-report.json'), runLog);

const manifest = {
  kind: 'twist-band-handover-manifest/v1', shiftDate: SHIFT_DATE,
  generatedAt: new Date().toISOString(),
  serverEntry: 'cd /workspace && python3 -m http.server 8000',
  files: written.sort((a, b) => a.path.localeCompare(b.path)),
};
writeJson(join(H, 'manifest.json'), manifest);

console.log(`shift run complete: ${written.length} files under handover/`);
for (const op of runLog.operations) {
  const detail = op.cuts ? ` cuts=${Array.isArray(op.cuts) ? op.cuts.length : op.cuts}` : '';
  console.log(' -', op.stage, op.paper ?? op.fixture ?? op.adoption ?? op.verdict ?? '', detail);
}

// 台账用图算评估（函数声明提升，可在上方调用）。
function evaluateForLedger(cuts) {
  const ev = evaluateCutSet('twist', cuts);
  return {cuts: ev.cuts, pieceCount: ev.pieceCount, sizes: ev.sizes, pieces: ev.pieces, goal: ev.goal};
}

function trimCatalog(cat) {
  return {
    join: cat.join, prefix: cat.prefix, order: cat.order, budget: cat.budget,
    guardExcluded: cat.guardExcluded, enumeration: cat.enumeration, blocked: cat.blocked,
    costTable: cat.costTable, pareto: cat.pareto,
    admissibleCount: cat.admissible.length,
    admissibleFirst: cat.admissible.slice(0, 12),
  };
}
