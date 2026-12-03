import { DISTRICT_SIZE, mosaicCellAt, mosaicDistrictAt, mosaicRoadOpen } from './mosaic-layout.js?v=ridge-crossing-1';
import { projectRidgeRoad, ridgeRoadPlan } from './ridge-road.js?v=ridge-crossing-1';
import { REGION_SIZE, worldAtRegion } from './region-warp.js?v=ridge-crossing-1';

const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const samePoint = (a, b) => a.u === b.u && a.v === b.v;
const keyOf = ({ u, v }) => `${u},${v}`;
const manhattan = (a, b) => Math.abs(a.u - b.u) + Math.abs(a.v - b.v);

const alongCoordinate = (point, acrossX) => acrossX ? point.u : point.v;

function ridgeEdge(plan) {
  const a = plan.points[0];
  const b = plan.points.at(-1);
  return { a, b, length: plan.mapLength, edge: `ridge:${keyOf(a)}`, plan };
}

// Insert junctions where a ridge road branches off a highway. The regular highway
// remains available through both junctions.
function highwayEdges(u, v, acrossX, seed) {
  const du = Number(acrossX);
  const dv = Number(!acrossX);
  const midU = u + 0.5 * du;
  const midV = v + 0.5 * dv;
  if (!mosaicRoadOpen(midU, midV, acrossX, seed)) return [];
  const start = acrossX ? u : v;
  const stops = [{ u, v }];
  for (const side of [-0.1, 0.1]) {
    const { traverse } = mosaicCellAt(midU + side * dv, midV + side * du, seed);
    if (traverse?.acrossX !== acrossX) continue;
    const atStart = Math.floor(traverse.start) === start;
    if (!atStart && Math.floor(traverse.end) !== start) continue;
    const plan = ridgeRoadPlan(traverse, seed);
    const junction = atStart ? plan.points[0] : plan.points.at(-1);
    if ((acrossX ? junction.v : junction.u) !== (acrossX ? v : u)) continue;
    const existing = stops.find(stop => samePoint(stop, junction));
    if (existing) existing.plans.push(plan);
    else stops.push({ u: junction.u, v: junction.v, plans: [plan] });
  }
  stops.push({ u: u + du, v: v + dv });
  stops.sort((a, b) => alongCoordinate(a, acrossX) - alongCoordinate(b, acrossX));
  return stops.slice(0, -1).map((a, i) => {
    const b = stops[i + 1];
    return { a, b, length: manhattan(a, b), edge: `${keyOf(a)}:${keyOf(b)}` };
  });
}

function roadsNear(point, seed) {
  const roads = [];
  const column = Math.floor(point.u);
  const row = Math.floor(point.v);
  for (let v = row - 1; v <= row + 1; v++) {
    for (let u = column - 1; u <= column + 1; u++) {
      for (const acrossX of [true, false]) {
        for (const road of highwayEdges(u, v, acrossX, seed)) {
          const relative = (alongCoordinate(point, acrossX) - alongCoordinate(road.a, acrossX)) / road.length;
          const along = Math.max(0, Math.min(1, relative));
          const snap = { u: road.a.u + (road.b.u - road.a.u) * along, v: road.a.v + (road.b.v - road.a.v) * along };
          const offset = Math.hypot(point.u - snap.u, point.v - snap.v);
          roads.push({ ...road, snap, offset, along });
        }
      }
    }
  }
  let world;
  for (let dz = Math.floor((row - 1) / DISTRICT_SIZE); dz <= Math.floor((row + 1) / DISTRICT_SIZE); dz++) {
    for (let dx = Math.floor((column - 1) / DISTRICT_SIZE); dx <= Math.floor((column + 1) / DISTRICT_SIZE); dx++) {
      const { traverse } = mosaicDistrictAt(dx, dz, seed);
      if (!traverse) continue;
      world ??= worldAtRegion(point.u, point.v, seed);
      const plan = ridgeRoadPlan(traverse, seed);
      const hit = projectRidgeRoad(plan, world.x, world.z, point.u, point.v, 24);
      if (hit) roads.push({ ...ridgeEdge(plan), snap: { u: hit.u, v: hit.v }, offset: hit.distance / REGION_SIZE,
        along: hit.mapAlong / plan.mapLength });
    }
  }
  return roads;
}

function roadLinks(node, seed) {
  const { u, v } = node;
  const intU = Number.isInteger(u);
  const intV = Number.isInteger(v);
  if (intU && intV) {
    return directions.flatMap(([du, dv]) => highwayEdges(u + Math.min(0, du),
      v + Math.min(0, dv), du !== 0, seed).filter(road => samePoint(road.a, node) || samePoint(road.b, node)));
  }
  const nearby = highwayEdges(Math.floor(u), Math.floor(v), intV, seed);
  const edges = nearby.filter(road => samePoint(road.a, node) || samePoint(road.b, node));
  const plans = new Set();
  for (const road of edges) {
    const junction = samePoint(road.a, node) ? road.a : road.b;
    for (const plan of junction.plans ?? []) plans.add(plan);
  }
  return [...edges, ...Array.from(plans, ridgeEdge)];
}

function appendSection(points, road, from, to, endpoint) {
  if (road.plan) {
    const start = Math.min(from, to) * road.length;
    const end = Math.max(from, to) * road.length;
    const interior = road.plan.points.filter(point => point.mapAlong > start + 1e-7 && point.mapAlong < end - 1e-7);
    if (to < from) interior.reverse();
    points.push(...interior.map(({ u, v }) => ({ u, v, bend: true })));
  }
  points.push({ u: endpoint.u, v: endpoint.v });
}

export function nearestRoad(point, seed) {
  return roadsNear(point, seed).reduce((best, road) => !best || road.offset < best.offset ? road : best, null);
}

export function waypointRoads(point, seed) {
  const roads = roadsNear(point, seed);
  const nearest = Math.min(...roads.map(road => road.offset));
  return roads.filter(road => road.offset <= nearest + 0.045);
}

class Frontier {
  items = [];

  push(node) {
    const items = this.items;
    let i = items.length;
    items.push(node);
    while (i > 0) {
      const parent = Math.floor((i - 1) / 2);
      if (!this.before(node, items[parent])) break;
      items[i] = items[parent];
      i = parent;
    }
    items[i] = node;
  }

  pop() {
    const items = this.items;
    const node = items[0];
    const last = items.pop();
    if (!items.length) return node;
    let i = 0;
    for (let left = 1; left < items.length; left = i * 2 + 1) {
      const right = left + 1;
      const child = right < items.length && this.before(items[right], items[left]) ? right : left;
      if (!this.before(items[child], last)) break;
      items[i] = items[child];
      i = child;
    }
    items[i] = last;
    return node;
  }

  before(a, b) {
    return a.priority < b.priority || (a.priority === b.priority && a.cost > b.cost);
  }
}

export function planRoadRoute(start, finishes, seed) {
  if (finishes.every(finish => manhattan(start.snap, finish.snap) > 800)) return null;
  const frontier = new Frontier();
  const nodes = new Map();
  const targets = new Map();
  let total = Infinity;
  let best;
  let landing;
  for (const finish of finishes) {
    for (const [point, partial] of [[finish.a, finish.along], [finish.b, 1 - finish.along]]) {
      const key = keyOf(point);
      const cost = partial * finish.length + finish.offset;
      if (!targets.has(key) || cost < targets.get(key).cost) targets.set(key, { point, cost, finish });
    }
    const direct = Math.abs(start.along - finish.along) * finish.length + finish.offset;
    if (start.edge === finish.edge && direct < total) {
      total = direct;
      landing = finish;
    }
  }
  function visit(point, cost, parent, via) {
    const key = keyOf(point);
    if (nodes.has(key) && nodes.get(key).cost <= cost) return;
    let estimate = Infinity;
    for (const target of targets.values()) estimate = Math.min(estimate, manhattan(point, target.point) + target.cost);
    const node = { u: point.u, v: point.v, key, cost, parent, via, priority: cost + estimate };
    nodes.set(key, node);
    frontier.push(node);
  }
  visit(start.a, start.along * start.length, null);
  visit(start.b, (1 - start.along) * start.length, null);
  let expanded = 0;
  // Navigation stays responsive when a waypoint is placed far outside the current states.
  while (frontier.items.length && expanded < 24000) {
    const node = frontier.pop();
    if (node !== nodes.get(node.key)) continue;
    if (node.priority >= total) break;
    expanded++;
    const target = targets.get(node.key);
    if (target && node.cost + target.cost < total) {
      total = node.cost + target.cost;
      best = node;
      landing = target.finish;
    }
    for (const road of roadLinks(node, seed)) {
      const next = samePoint(road.a, node) ? road.b : road.a;
      visit(next, node.cost + road.length, node, road);
    }
  }
  if (!landing) return null;
  const ordered = [start.snap];
  if (best) {
    const chain = [];
    for (let node = best; node; node = node.parent) chain.push(node);
    chain.reverse();
    appendSection(ordered, start, start.along, samePoint(start.a, chain[0]) ? 0 : 1, chain[0]);
    for (const node of chain.slice(1)) {
      const forward = samePoint(node.via.a, node.parent);
      appendSection(ordered, node.via, forward ? 0 : 1, forward ? 1 : 0, node);
    }
    appendSection(ordered, landing, samePoint(landing.a, best) ? 0 : 1, landing.along, landing.snap);
  } else appendSection(ordered, start, start.along, landing.along, landing.snap);
  return ordered.filter((p, i) => i === 0 || !samePoint(ordered[i - 1], p));
}

export function routeInstructions(points) {
  let distance = 0;
  let turn;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const du = b.u - a.u;
    const dv = b.v - a.v;
    const length = Math.hypot(du, dv);
    distance += length * REGION_SIZE;
    if (!turn && !b.bend && length > 0.0001 && i + 1 < points.length) {
      const c = points[i + 1];
      const cross = du * (c.v - b.v) - dv * (c.u - b.u);
      if (Math.abs(cross) > 0.000001) turn = { direction: cross > 0 ? 'right' : 'left', distance };
    }
  }
  return { distance, turn };
}
