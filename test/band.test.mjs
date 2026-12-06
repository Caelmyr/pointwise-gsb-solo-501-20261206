import test from 'node:test';
import assert from 'node:assert/strict';
import {cells, graph, remnants} from '../src/paper.mjs';
import {attach, closeBand, cutLog, newBand, oldCounts, readBand, sealBand, slit} from '../src/bench.mjs';
import {afterStroke, checkOrder, readOrder} from '../src/order.mjs';
import {checkTrial, fit, fixtures, nextStroke} from '../src/receiving.mjs';
import {openArchive, pack} from '../src/archive.mjs';
import {bandCsv, trialReceipt} from '../src/app.mjs';

const cutAll = (band, ids) => ids.reduce(slit, band);
const central = ['L01','L11','L21','L31'];
const quick = ['L00','L32','T00','T23'];
const balanced = ['L00','L02','L10','L12','L20','L22','L30','L32'];
const sizes = pieces => pieces.map(piece => piece.length).sort((a,b)=>a-b);
const fresh = (join='twist',serial='TW-7') => closeBand([0,1,2,3].reduce(attach,newBand(serial)),join);
const full = (trial,n=8) => Array.from({length:n}).reduce(nextStroke,trial);
const store = (band, order=readOrder(), sealed=null, trials={}, active=null) => ({band,order,sealed,trials,active});

// Paper graph
test('paper | half-turn reverses all four true glued pairs', () => {
  assert.deepEqual(graph('twist').filter(x=>x.kind==='glue').map(x=>[x.a,x.b]),
    [['3:0','0:3'],['3:1','0:2'],['3:2','0:1'],['3:3','0:0']]);
});
test('paper | straight aligns all four glued pairs', () => {
  assert.deepEqual(graph('straight').filter(x=>x.kind==='glue').map(x=>x.b),['0:0','0:1','0:2','0:3']);
});
test('paper | every edge connects real cells and each mark is distinct', () => {
  const links=graph('twist');
  assert.equal(new Set(links.map(x=>x.id)).size,28);
  assert(links.every(x=>cells.includes(x.a)&&cells.includes(x.b)&&x.a!==x.b));
});
test('paper | every original uncut seam has one connected remnant', () => {
  for(const join of ['straight','twist']) assert.deepEqual(remnants(join,[]),[cells]);
});
test('paper | a glued pair cannot be cut even in a direct connectivity read', () => {
  assert.deepEqual(remnants('twist',['S0','S1','S2','S3',...balanced]),remnants('twist',balanced));
});

// Bench
test('bench | equal old grades hide different actual remnants after four real cuts', () => {
  const aligned=cutAll(fresh('straight'),central), reversed=cutAll(fresh(),central);
  assert.deepEqual(oldCounts(aligned),oldCounts(reversed));
  assert.deepEqual(sizes(readBand(aligned)),[8,8]);
  assert.deepEqual(sizes(readBand(reversed)),[16]);
});
test('bench | mounting requires every original sector in order', () => {
  const blank=newBand('TW-X');
  assert.throws(()=>attach(blank,1));
  assert.throws(()=>closeBand(attach(blank,0),'twist'));
  assert.equal(blank.sectors.length,0);
});
test('bench | a slit cannot be repeated or made through a glued pair', () => {
  const start=slit(fresh(),'L00');
  assert.throws(()=>slit(start,'L00'));
  assert.throws(()=>slit(start,'S3'));
  assert.deepEqual(start.cuts,['L00']);
});
test('bench | logs capture actual endpoints and pieces after each cut', () => {
  const rows=cutLog(cutAll(fresh(),quick));
  assert.deepEqual(rows[0],{index:1,mark:'L00',a:'0:0',b:'0:1',sizes:[16]});
  assert.deepEqual(sizes(readBand(cutAll(fresh(),quick))),[2,14]);
  assert.equal(rows.length,4);
});
test('bench | only the original intact half-turn can be sealed', () => {
  assert.equal(sealBand(fresh()).seal,'TW-7/HT');
  assert.throws(()=>sealBand(fresh('straight')));
  assert.throws(()=>sealBand(slit(fresh(),'L00')));
});

// Order
test('order | faster and better-area physical paths start with the same real cut', () => {
  const start=slit(fresh(),'L00');
  for (const [path,area,count] of [[quick,2,4],[balanced,8,8]]) {
    const result=checkOrder(cutAll(start,path.slice(1)),readOrder());
    assert.equal(result.ready,true);
    assert.equal(result.small,area);
    assert.equal(result.count,count);
  }
  assert.deepEqual(start.cuts,['L00']);
});
test('order | a protected stroke cannot be applied or counted', () => {
  const start=slit(fresh(),'L00');
  assert.throws(()=>afterStroke(start,'T00',readOrder({guard:'T00'})));
  assert.deepEqual(start.cuts,['L00']);
  assert.equal(afterStroke(start,'L10',readOrder({guard:'T00'})).cuts.length,2);
});
test('order | new limits preserve the actual realized result and invalidate its order', () => {
  const finished=cutAll(fresh(),quick);
  const check=checkOrder(finished,readOrder({maxCuts:3,minPiece:7}));
  assert.equal(check.ready,false);
  assert.equal(check.count,4);
  assert.equal(check.small,2);
});
test('order | area alone cannot sign a straight paper sample', () => {
  assert.equal(checkOrder(cutAll(fresh('straight'),central),readOrder()).ready,false);
});
test('order | invalid area or a glued guard is rejected', () => {
  assert.throws(()=>readOrder({minPiece:9}));
  assert.throws(()=>readOrder({maxCuts:0}));
  assert.throws(()=>readOrder({guard:'S3'}));
});

// Receiving
test('receiving | both independent fixtures old-sign but actual cuts yield accept and reject', () => {
  const original=sealBand(fresh());
  const a=full(fit(original,'middle')),b=full(fit(original,'outer'));
  const ac=checkTrial(a), bc=checkTrial(b);
  assert.equal(a.source,b.source);
  assert.notEqual(a.fixture,b.fixture);
  assert.deepEqual([ac.old,bc.old],['signed','signed']);
  assert.deepEqual([ac.status,bc.status],['accept','reject']);
  assert.deepEqual([sizes(ac.pieces),sizes(bc.pieces)],[[16],[8,8]]);
  assert.deepEqual(original.cuts,[]);
});
test('receiving | last covered guide cannot create an eighth real stroke or a signature', () => {
  const trial=full(fit(sealBand(fresh()),'covered'));
  assert.equal(trial.sample.cuts.length,7);
  assert.equal(trial.observations.at(-1).mark,null);
  assert.match(trial.observations.at(-1).reason,/遮住/);
  assert.equal(checkTrial(trial).status,'pending');
});
test('receiving | independently loaded fixtures never share a material cut array', () => {
  const sealed=sealBand(fresh());
  const sample=nextStroke(fit(sealed,'middle'));
  assert.equal(sample.sample.cuts.length,1);
  assert.deepEqual(fit(sealed,'outer').sample.cuts,[]);
  assert.deepEqual(sealed.cuts,[]);
});
test('receiving | observed marks match each physical guide in order', () => {
  const trial=full(fit(sealBand(fresh()),'outer'));
  assert.deepEqual(trial.sample.cuts,fixtures.outer.marks);
  assert.deepEqual(trial.observations.map(x=>x.mark),fixtures.outer.marks);
});
test('receiving | before the last stroke even a connected sample stays pending', () => {
  const trial=full(fit(sealBand(fresh()),'middle'),7);
  assert.equal(checkTrial(trial).status,'pending');
  assert.throws(()=>nextStroke(full(fit(sealBand(fresh()),'middle'))));
});

// Archive
test('archive | the first real cut survives cold reopening before a different continuation', () => {
  const state=store(slit(fresh(),'L00'));
  const saved=openArchive(pack(state));
  assert.deepEqual(saved.band,state.band);
  assert.deepEqual(saved.band.cuts,['L00']);
  assert.equal(checkOrder(cutAll(saved.band,balanced.slice(1)),saved.order).ready,true);
});
test('archive | original seal and loaded fixture identities cannot be exchanged', () => {
  const band=fresh(),seal=sealBand(band), trial=nextStroke(fit(seal,'middle'));
  const state=store(band,readOrder(),seal,{middle:trial},'middle');
  assert.throws(()=>openArchive(pack({...state,trials:{middle:{...trial,source:'another/HT'}}})));
  assert.throws(()=>openArchive(pack({...state,trials:{middle:{...trial,fixture:fixtures.outer.serial}}})));
});
test('archive | two trials and real partial progress reopen independently', () => {
  const band=fresh(),seal=sealBand(band), trials={middle:full(fit(seal,'middle'),1),outer:full(fit(seal,'outer'),4)};
  const state=openArchive(pack(store(band,readOrder(),seal,trials,'outer')));
  assert.equal(state.active,'outer');
  assert.deepEqual(state.trials.middle.observations,trials.middle.observations);
  assert.deepEqual(state.trials.outer.sample.cuts,trials.outer.sample.cuts);
  assert.equal(checkTrial(full(state.trials.outer,4)).status,'reject');
});
test('archive | partial open restores a mounted sector and its exact next station', () => {
  const band=attach(newBand('TW-b'),0);
  assert.deepEqual(attach(openArchive(pack(store(band))).band,1).sectors,[0,1]);
});
test('archive | fixture replay refuses an imported hidden or fabricated stroke', () => {
  const band=fresh(),seal=sealBand(band),trial=full(fit(seal,'covered'));
  trial.observations.at(-1).mark='L31';
  assert.throws(()=>openArchive(pack(store(band,readOrder(),seal,{covered:trial},'covered'))));
});

// Evidence exports
test('app | original cut CSV keeps pre-cut identity, real endpoints and piece sizes', () => {
  const csv=bandCsv(cutAll(fresh('twist','TW"atlas'),quick));
  assert(csv.includes('"TW""atlas","twist","1","L00","0:0","0:1","16"'));
  assert(csv.includes('"T23","2:3","3:3","2/14"'));
});
test('app | the covered receipt exports null in place of the hidden eighth stroke', () => {
  const evidence=trialReceipt(full(fit(sealBand(fresh()),'covered')));
  assert.equal(evidence.observations.at(-1).mark,null);
  assert.equal(evidence.status,'pending');
  assert.equal(evidence.log.length,7);
});
test('app | actual fixture receipts share only the sealed origin and preserve independent evidence', () => {
  const original=sealBand(fresh());
  const receipts=['middle','outer'].map(key=>trialReceipt(full(fit(original,key))));
  assert.equal(receipts[0].source,receipts[1].source);
  assert.notDeepEqual(receipts[0].log,receipts[1].log);
  assert.deepEqual(receipts.map(result=>result.pieces.length),[1,2]);
});
test('app | the blank cutting table exports no fabricated stroke', () => {
  assert.equal(bandCsv(newBand('EMPTY')).trim(),'paper,join,stroke,mark,a,b,piece_sizes');
});
test('app | an archive keeps order guards and committed cut records separately', () => {
  const saved=openArchive(pack(store(slit(fresh(),'L00'),readOrder({maxCuts:7,minPiece:7,guard:'T00'}))));
  assert.equal(saved.order.guard,'T00');
  assert.equal(saved.order.minPiece,7);
  assert.equal(saved.band.cuts.length,1);
});
