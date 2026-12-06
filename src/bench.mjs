import {graph, remnants} from './paper.mjs';

export function newBand(serial = globalThis.crypto.randomUUID()) {
  if (typeof serial !== 'string' || !serial.trim()) throw new TypeError('纸号不能为空。');
  return {serial, sectors: [], join: null, cuts: []};
}

export function attach(band, sector) {
  if (band.join || !Number.isInteger(sector) || sector !== band.sectors.length || sector > 3) {
    throw new RangeError('请按原架次序接下一段。');
  }
  return {...band, sectors: [...band.sectors, sector]};
}

export function closeBand(band, join) {
  if (band.join || band.sectors.length !== 4) throw new RangeError('须实际接齐四段才能合口。');
  graph(join);
  return {...band, join};
}

export function slit(band, mark) {
  const link = graph(band.join).find(row => row.id === mark);
  if (!link || link.kind === 'glue' || band.cuts.includes(mark)) throw new RangeError('该刀位不能再切。');
  return {...band, cuts: [...band.cuts, mark]};
}

export function readBand(band) {
  return band.join ? remnants(band.join, band.cuts) : [];
}

export function oldCounts(band) {
  return {sides: band.sectors.length, lanes: 4, cells: band.sectors.length * 4, cuts: band.cuts.length};
}

export function sealBand(band) {
  if (band.join !== 'twist' || band.cuts.length) throw new RangeError('请交完整的半扭带。');
  return {...band, sectors: [...band.sectors], cuts: [], seal: `${band.serial}/HT`};
}

export function cutLog(band) {
  if (!band.join) return [];
  return band.cuts.map((mark, index) => {
    const pair = graph(band.join).find(row => row.id === mark);
    const pieces = remnants(band.join, band.cuts.slice(0, index + 1));
    return {index: index + 1, mark, a: pair.a, b: pair.b, sizes: pieces.map(piece => piece.length)};
  });
}
