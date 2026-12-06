import {cutLog, newBand, readBand, slit} from './bench.mjs';

const guide = (gaps) => Array.from({length: 4}, (_, sector) => gaps.map(lane => `L${sector}${lane}`)).flat();
const middle = guide([0,1]);
export const fixtures = Object.freeze({
  middle: Object.freeze({serial:'MID-810', name:'Middle guide', marks:Object.freeze(middle)}),
  outer: Object.freeze({serial:'OUT-820', name:'Outer guide', marks:Object.freeze(guide([0,2]))}),
  covered: Object.freeze({serial:'COV-830', name:'Covered guide', marks:Object.freeze([...middle.slice(0,7), null])}),
});

export function fit(sealed, key) {
  if (!Object.hasOwn(fixtures, key)) throw new RangeError('请选择实际裁夹。');
  if (!sealed || sealed.seal !== `${sealed.serial}/HT` || sealed.join !== 'twist' ||
      sealed.sectors.join(',') !== '0,1,2,3' || sealed.cuts.length !== 0) throw new RangeError('需要真实、完整的半扭封件。');
  const sample = {...newBand(sealed.serial), sectors: [...sealed.sectors], join:sealed.join};
  return {source: sealed.seal, key, fixture: fixtures[key].serial, sample, observations: []};
}

export function nextStroke(trial) {
  const template = fixtures[trial.key];
  if (!template || trial.fixture !== template.serial || trial.observations.length >= template.marks.length) {
    throw new RangeError('此次实夹无后续刀位。');
  }
  const mark = template.marks[trial.observations.length];
  const sample = mark === null ? trial.sample : slit(trial.sample, mark);
  return {...trial, sample, observations: [...trial.observations, {mark, reason:mark === null ? '末位导槽遮住' : ''}]};
}

export function checkTrial(trial) {
  const pieces = readBand(trial.sample);
  const complete = trial.observations.length === 8 && trial.observations.every(row => row.mark !== null);
  return {status: complete ? (pieces.length === 1 ? 'accept' : 'reject') : 'pending',
    old: trial.sample.cuts.length === 8 && pieces.flat().length === 16 ? 'signed' : 'pending', pieces, log:cutLog(trial.sample)};
}
