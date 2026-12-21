import { costs } from '../blueprint/wilderness.js';
import { cell } from '../blueprint/mosaic.js';
import { pace } from './geography.js';

export const modes = ['Foot', 'Buggy', 'Road car'];
// Compare cell centers without slipping onto faster highway edges.
// Each cardinal leg covers half the terrain on either side of the boundary.
export function crossCountry(plan, from, to, mode) {
  const r = plan.records,
    index = modes.indexOf(mode),
    speed = [pace, 6, 6][index];
  function cost(t) {
    return t?.kind === 'cell' ? costs[t.terrain][index] : 0;
  }
  if (!cost(r[from]) || !cost(r[to])) return null;
  const frontier = new Map([[from, 0]]),
    best = new Map([[from, 0]]),
    parent = new Map();
  while (frontier.size) {
    let id,
      low = Infinity;
    for (const [key, value] of frontier)
      if (value < low) {
        id = key;
        low = value;
      }
    if (id === to) {
      const nodes = [];
      for (let point = id; point; point = parent.get(point)) nodes.unshift(point);
      return { nodes, metres: cell * (nodes.length - 1), seconds: Math.ceil((best.get(id) * cell) / speed) };
    }
    frontier.delete(id);
    const t = r[id];
    for (const [du, dv] of [
      [1, 0],
      [-1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const next = r['cell:' + (t.u + du) + ',' + (t.v + dv)];
      if (!cost(next)) continue;
      const effort = best.get(id) + (cost(t) + cost(next)) / 2;
      if (effort >= (best.get(next.id) ?? Infinity)) continue;
      best.set(next.id, effort);
      parent.set(next.id, id);
      frontier.set(next.id, effort + Math.abs(next.u - r[to].u) + Math.abs(next.v - r[to].v));
    }
  }
  return null;
}
