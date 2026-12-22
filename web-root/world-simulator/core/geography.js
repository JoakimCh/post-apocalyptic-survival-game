import { community } from '../blueprint/community.js';
// Metres east and south of the local origin, seconds since day one midnight.
export const day = 86400;
export const start = 7 * 3600;
export const pace = 1.25;

export function blueprint(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295)
    throw Error('Use a whole seed from 0 to 4294967295');
  let state = seed;
  function draw(n) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * n);
  }
  const name =
    ['Mara', 'Ada', 'Ira', 'Leo', 'Nora', 'Sol'][draw(6)] +
    ' ' +
    ['Reed', 'Vega', 'Pike', 'Vale', 'Moss', 'Bell'][draw(6)];
  const site = (id, name, x, y) => ({ id, name, x, y });
  const sites = {
    home: site('home', 'Homestead', 104 + draw(48), 190 + draw(75)),
    field: site('field', 'Crop field', 630 + draw(55), 125 + draw(56)),
    shop: site('shop', 'Trading post', 450 + draw(92), 350 + draw(38)),
    fork: site('fork', 'Crossroads', 325 + draw(75), 232 + draw(30)),
  };
  const resident = { id: 'resident:0', name, home: 'home', occupation: 'Farmer' };
  const roads = ['home', 'field', 'shop'].map((id) => [id, 'fork']);
  const plan = { seed, generation: 2, sites, roads, resident };
  return { ...plan, ...community(plan) };
}

// At a shared instant complete journeys before starting new ones.
const phase = { platform: 0, arrive: 0, finish: 1, depart: 2, plan: 2, board: 3 };
export function compare(a, b) {
  return (
    a.at - b.at ||
    phase[a.type] - phase[b.type] ||
    (a.subject < b.subject ? -1 : a.subject > b.subject ? 1 : a.seq - b.seq)
  );
}

export const historyLimit = 100;

// A* uses physical distance along traversable links. Containment never grants access.
export function metresBetween(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y, (b.z ?? 0) - (a.z ?? 0));
}
const graphs = new WeakMap();
export function route(plan, from, to, closed = [], mode = 'walk') {
  if (mode !== 'walk' || closed.includes(to)) return null;
  let graph = graphs.get(plan);
  if (!graph) {
    graph = new Map();
    for (const [a, b] of [...plan.streets, ...plan.links]) {
      for (const [u, v] of [
        [a, b],
        [b, a],
      ]) {
        if (!graph.has(u)) graph.set(u, []);
        graph.get(u).push(v);
      }
    }
    graphs.set(plan, graph);
  }
  if (!graph.has(from) || !graph.has(to)) return null;
  const townOf = (id) => plan.records[id].town ?? id;
  const startTown = townOf(from),
    endTown = townOf(to);
  const parents = new Map([[from, null]]),
    costs = new Map([[from, 0]]),
    open = new Map([[from, 0]]);
  const dist = (a, b) => metresBetween(plan.records[a], plan.records[b]);
  while (open.size) {
    let id,
      best = Infinity;
    for (const [key, score] of open)
      if (score < best) {
        id = key;
        best = score;
      }
    open.delete(id);
    if (id === to) break;
    for (const next of graph.get(id)) {
      if (closed.includes(next)) continue;
      // Settlement branches have a single grid gate. Enter only at a destination.
      if (
        plan.area?.crossings &&
        plan.records[next].gate &&
        next !== startTown &&
        next !== endTown &&
        plan.records[id].kind === 'crossing' &&
        !plan.records[to].anchor &&
        !plan.records[to].site
      )
        continue;
      const cost = costs.get(id) + dist(id, next);
      if (cost >= (costs.get(next) ?? Infinity)) continue;
      costs.set(next, cost);
      parents.set(next, id);
      open.set(next, cost + dist(next, to));
    }
  }
  if (!parents.has(to)) return null;
  const nodes = [];
  for (let id = to; id; id = parents.get(id)) nodes.unshift(id);
  return path(plan, nodes);
}

export function path(plan, nodes) {
  let length = 0;
  const legs = nodes.slice(1).map((id, i) => {
    const a = plan.records[nodes[i]],
      b = plan.records[id];
    const metres = metresBetween(a, b);
    length += metres;
    return { a, b, metres };
  });
  return { nodes, legs, length };
}
