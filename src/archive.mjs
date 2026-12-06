import {attach, closeBand, newBand, sealBand, slit} from './bench.mjs';
import {readOrder} from './order.mjs';
import {fit, nextStroke} from './receiving.mjs';

export function pack(state) {
  return JSON.stringify({version:1, band:state.band, order:state.order, sealed:state.sealed, active:state.active, trials:state.trials});
}

function restoreBand(record) {
  let band = newBand(record.serial);
  for (const sector of record.sectors) band = attach(band, sector);
  if (record.join) band = closeBand(band, record.join);
  for (const mark of record.cuts) band = slit(band, mark);
  return band;
}

export function openArchive(text) {
  const record = JSON.parse(text);
  if (record.version !== 1) throw new RangeError('未知档案格式。');
  const band = restoreBand(record.band);
  const order = readOrder(record.order);
  const sealed = record.sealed ? sealBand(restoreBand(record.sealed)) : null;
  if (sealed && sealed.seal !== record.sealed.seal) throw new RangeError('原封身份不符。');
  const trials = {};
  for (const [key, saved] of Object.entries(record.trials)) {
    let trial = fit(sealed, key);
    if (trial.source !== saved.source || trial.fixture !== saved.fixture || key !== saved.key) throw new RangeError('裁夹来路不符。');
    for (const observation of saved.observations) {
      trial = nextStroke(trial);
      if (trial.observations.at(-1).mark !== observation.mark) throw new RangeError('导槽与实际原证不符。');
    }
    trials[key] = trial;
  }
  if (record.active !== null && !Object.hasOwn(trials, record.active)) throw new RangeError('当前裁夹缺少原证。');
  return {band, order, sealed, active:record.active, trials};
}
