export const dimensions = 4;
export const cells = Object.freeze(Array.from({length: 16}, (_, index) => `${Math.floor(index / 4)}:${index % 4}`));
export const tags = Object.freeze({'0:0': 'A', '0:1': 'B', '3:3': 'Reserve'});

const edge = (id, a, b, kind) => Object.freeze({id, a, b, kind});
export function graph(join) {
  if (!['straight', 'twist'].includes(join)) throw new RangeError('合口后才有闭带。');
  const links = [];
  for (let sector = 0; sector < dimensions; sector++) {
    for (let lane = 0; lane < dimensions - 1; lane++) {
      links.push(edge(`L${sector}${lane}`, `${sector}:${lane}`, `${sector}:${lane + 1}`, 'long'));
    }
    if (sector === dimensions - 1) continue;
    for (let lane = 0; lane < dimensions; lane++) {
      links.push(edge(`T${sector}${lane}`, `${sector}:${lane}`, `${sector + 1}:${lane}`, 'across'));
    }
  }
  for (let lane = 0; lane < dimensions; lane++) {
    const other = join === 'twist' ? dimensions - 1 - lane : lane;
    links.push(edge(`S${lane}`, `3:${lane}`, `0:${other}`, 'glue'));
  }
  return links;
}

export function remnants(join, cutIds) {
  const cuts = new Set(cutIds);
  const neighbors = new Map(cells.map(id => [id, []]));
  for (const {id, a, b, kind} of graph(join)) {
    if (kind !== 'glue' && cuts.has(id)) continue;
    neighbors.get(a).push(b);
    neighbors.get(b).push(a);
  }
  const unseen = new Set(cells);
  const pieces = [];
  for (const source of cells) {
    if (!unseen.delete(source)) continue;
    const group = [source];
    for (const here of group) {
      for (const found of neighbors.get(here)) if (unseen.delete(found)) group.push(found);
    }
    pieces.push(group.sort());
  }
  return pieces;
}
