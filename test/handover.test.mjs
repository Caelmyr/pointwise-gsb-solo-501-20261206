import test from 'node:test';
import assert from 'node:assert/strict';
import {graph, remnants} from '../src/paper.mjs';
import {attach, closeBand, newBand, slit} from '../src/bench.mjs';
import {readOrder} from '../src/order.mjs';
import {fit, nextStroke} from '../src/receiving.mjs';
import {trialReceipt} from '../src/app.mjs';
import {
  evaluateCutSet, planCatalog, findRoute, validateRoute, traceProof, pieceWalkProof,
} from '../src/plan.mjs';
import {buildPaperEvidence, replayFixtureDocument} from '../src/evidence.mjs';

const freshTwist = (serial = 'TEST-PLAN') =>
  closeBand([0, 1, 2, 3].reduce(attach, newBand(serial)), 'twist');
const half = () => slit(freshTwist(), 'L00');
const central = ['L01', 'L11', 'L21', 'L31'];
const few = ['L00', 'L32', 'T00', 'T23'];
const area = ['L00', 'L02', 'L10', 'L12', 'L20', 'L22', 'L30', 'L32'];
const sizes = pieces => pieces.map(p => p.length).sort((a, b) => a - b);

test('plan | bitmask evaluator agrees with canonical remnants on random cut sets', () => {
  const ids = graph('twist').filter(e => e.kind !== 'glue').map(e => e.id);
  let seed = 42;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let t = 0; t < 400; t++) {
    const k = Math.floor(rand() * ids.length);
    const set = [...ids].sort(() => rand() - 0.5).slice(0, k);
    const canonical = remnants('twist', set).map(p => p.join('|')).sort();
    const fast = evaluateCutSet('twist', set).pieces.map(p => p.join('|')).sort();
    assert.deepEqual(fast, canonical);
  }
});

test('plan | the two adopted tradeoff groups satisfy the real signing goal', () => {
  const fewEval = evaluateCutSet('twist', few);
  assert.deepEqual(fewEval.sizes, [2, 14]);
  assert.equal(fewEval.goal, true);
  assert.deepEqual(fewEval.aPiece.sort(), ['0:0', '3:3']);
  const areaEval = evaluateCutSet('twist', area);
  assert.deepEqual(areaEval.sizes, [8, 8]);
  assert.equal(areaEval.goal, true);
  assert.ok(areaEval.aPiece.includes('0:0') && areaEval.aPiece.includes('3:3'));
  assert.ok(!areaEval.aPiece.includes('0:1'));
});

test('plan | tight order 7 cuts / min 7 / guard T00 has no signable group from L00', () => {
  const cat = planCatalog(half(), readOrder({maxCuts: 7, minPiece: 7, guard: 'T00'}));
  assert.equal(cat.admissible.length, 0);
  assert.match(cat.blocked, /无同时满足/);
  const cost7 = cat.costTable.find(row => row.totalCuts === 7);
  assert.equal(cost7.bestSmall, 5);
  assert.deepEqual(cost7.bestGroups.map(g => g.small).sort(), [5, 5]);
  for (const group of cat.pareto) assert.ok(!group.cuts.includes('T00'), 'guard must exclude T00 from every candidate');
  // 8/8 对称组在 7 刀（缺最后 L32）时仍是一整片
  const seven = area.filter(id => id !== 'L32');
  assert.deepEqual(evaluateCutSet('twist', seven).sizes, [16]);
});

test('plan | relaxing the cap to 8 with min 7 and guard T00 admits exactly the 8/8 group', () => {
  const cat = planCatalog(half(), readOrder({maxCuts: 8, minPiece: 7, guard: 'T00'}));
  assert.equal(cat.admissible.length, 1);
  assert.deepEqual(cat.admissible[0].cuts, area);
  assert.equal(cat.admissible[0].small, 8);
});

test('proof | straight central paper blocks 0:0→3:3 with exactly the four Lx1 boundary knives', () => {
  const band = closeBand([0, 1, 2, 3].reduce(attach, newBand('TEST-ST')), 'straight');
  const cut = central.reduce((b, m) => slit(b, m), band);
  const trace = traceProof('straight', cut.cuts, '0:0', '3:3');
  assert.equal(trace.reachable, false);
  assert.deepEqual(trace.boundaryCuts.map(b => b.mark), ['L01', 'L11', 'L21', 'L31']);
  assert.deepEqual(trace.bridgeRestorations.map(b => b.mark).sort(), central.slice().sort());
  for (const piece of remnants('straight', cut.cuts)) {
    const proof = pieceWalkProof('straight', cut.cuts, piece);
    assert.equal(proof.connected, true);
    assert.equal(proof.spanningEdges.length, piece.length - 1);
    assert.deepEqual(proof.cellsCovered.sort(), [...piece].sort());
  }
});

test('proof | twist central paper walks 0:0 to 3:3 via the real S3 reverse glue and the long route validates', () => {
  const cut = central.reduce((b, m) => slit(b, m), freshTwist('TEST-HT'));
  const direct = findRoute('twist', cut.cuts, '0:0', '3:3');
  assert.deepEqual(direct.steps.map(s => s.mark), ['S3']);
  const longRoute = {from: '0:0', to: '3:3', steps: [
    {mark: 'T00', from: '0:0', to: '1:0'}, {mark: 'T10', from: '1:0', to: '2:0'},
    {mark: 'T20', from: '2:0', to: '3:0'}, {mark: 'S0', from: '3:0', to: '0:3'},
    {mark: 'L02', from: '0:3', to: '0:2'}, {mark: 'T02', from: '0:2', to: '1:2'},
    {mark: 'T12', from: '1:2', to: '2:2'}, {mark: 'T22', from: '2:2', to: '3:2'},
    {mark: 'L32', from: '3:2', to: '3:3'},
  ]};
  assert.deepEqual(validateRoute('twist', cut.cuts, longRoute), {ok: true});
  const evidence = buildPaperEvidence({band: cut, role: 'test', title: 't', extraRoutes: [longRoute]});
  assert.equal(evidence.final.pieceCount, 1);
  assert.equal(evidence.traceFrom00To33.checkedRoutes[0].check.ok, true);
  assert.deepEqual(evidence.gluePairs.map(g => [g.endpointAtSegment3, g.endpointAtSegment0]),
    [['3:0', '0:3'], ['3:1', '0:2'], ['3:2', '0:1'], ['3:3', '0:0']]);
});

test('evidence | a fixture receipt replays independently and a spliced clamp is rejected with a reason', () => {
  const sealed = (() => {
    const b = closeBand([0, 1, 2, 3].reduce(attach, newBand('TEST-SEAL')), 'twist');
    return {...b, seal: 'TEST-SEAL/HT'};
  })();
  let trial = fit(sealed, 'middle');
  for (let i = 0; i < 8; i++) trial = nextStroke(trial);
  const receipt = trialReceipt(trial);
  const ok = replayFixtureDocument(receipt);
  assert.equal(ok.ok, true);
  assert.equal(ok.checked.status, 'accept');
  const spliced = {...receipt, fixture: 'OUT-820'};
  const bad = replayFixtureDocument(spliced);
  assert.equal(bad.ok, false);
  assert.match(bad.reason, /第 2 导槽不符/);
  const fakeCovered = {
    source: 'TEST-SEAL/HT', fixture: 'COV-830', status: 'pending',
    observations: [
      ...['L00', 'L01', 'L10', 'L11', 'L20', 'L21', 'L30'].map(mark => ({mark, reason: ''})),
      {mark: 'L31', reason: ''},
    ],
  };
  const forged = replayFixtureDocument(fakeCovered);
  assert.equal(forged.ok, false);
  assert.match(forged.reason, /第 8 导槽不符|真实槽位/);
});
