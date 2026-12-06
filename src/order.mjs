import {slit, readBand} from './bench.mjs';
import {graph} from './paper.mjs';

export function readOrder({maxCuts = 9, minPiece = 1, guard = ''} = {}) {
  if (!Number.isInteger(maxCuts) || maxCuts < 1 || maxCuts > 24) throw new RangeError('总刀数须为 1 至 24。');
  if (!Number.isInteger(minPiece) || minPiece < 1 || minPiece > 8) throw new RangeError('小片门槛须为 1 至 8。');
  if (guard && !graph('twist').some(({id, kind}) => id === guard && kind !== 'glue')) throw new RangeError('请选择真实可保护的刀口。');
  return {maxCuts, minPiece, guard};
}

export function afterStroke(band, mark, order) {
  if (mark === order.guard) throw new RangeError('工单规定此处不能再划。');
  if (band.cuts.length >= order.maxCuts) throw new RangeError('这张工单已用尽总刀数。');
  return slit(band, mark);
}

export function checkOrder(band, order) {
  const pieces = readBand(band);
  const small = pieces.length ? Math.min(...pieces.map(piece => piece.length)) : 0;
  const position = pieces.findIndex(piece => piece.includes('0:0'));
  const sameSheet = position >= 0 && pieces[position].includes('3:3');
  const splitAB = position >= 0 && !pieces[position].includes('0:1');
  const ready = band.join === 'twist' && band.cuts.includes('L00') && band.cuts.length <= order.maxCuts &&
    pieces.length === 2 && sameSheet && splitAB && small >= order.minPiece;
  return {pieces, small, splitAB, sameSheet, ready, count: band.cuts.length};
}
