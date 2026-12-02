import { mosaicRoadOpen } from './mosaic-layout.js?v=city-lighting-lab-2';
import { REGION_SIZE } from './terrain.js?v=city-lighting-lab-2';

const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const samePoint = (a, b) => a.u === b.u && a.v === b.v;
const keyOf = ({ u, v }) => `${u},${v}`;
const manhattan = (a, b) => Math.abs(a.u - b.u) + Math.abs(a.v - b.v);

function roadsNear(point, seed) {
  const roads = [];
  const column = Math.floor(point.u);
  const row = Math.floor(point.v);
  for (let v = row - 1; v <= row + 1; v++) {
    for (let u = column - 1; u <= column + 1; u++) {
      for (const acrossX of [true, false]) {
        if (!mosaicRoadOpen(u + (acrossX ? 0.5 : 0), v + (acrossX ? 0 : 0.5), acrossX, seed)) continue;
        const along = Math.max(0, Math.min(1, acrossX ? point.u - u : point.v - v));
        const snap = { u: u + (acrossX ? along : 0), v: v + (acrossX ? 0 : along) };
        const offset = Math.hypot(point.u - snap.u, point.v - snap.v);
        roads.push({ snap, offset, along, edge: `${u},${v},${acrossX}`,
          a: { u, v }, b: { u: u + Number(acrossX), v: v + Number(!acrossX) } });
      }
    }
  }
  return roads;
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
      const cost = partial + finish.offset;
      if (!targets.has(key) || cost < targets.get(key).cost) targets.set(key, { point, cost, finish });
    }
    const direct = Math.abs(start.along - finish.along) + finish.offset;
    if (start.edge === finish.edge && direct < total) {
      total = direct;
      landing = finish;
    }
  }
  function visit(point, cost, parent) {
    const key = keyOf(point);
    if (nodes.has(key) && nodes.get(key).cost <= cost) return;
    let estimate = Infinity;
    for (const target of targets.values()) estimate = Math.min(estimate, manhattan(point, target.point) + target.cost);
    const node = { ...point, key, cost, parent, priority: cost + estimate };
    nodes.set(key, node);
    frontier.push(node);
  }
  visit(start.a, start.along, null);
  visit(start.b, 1 - start.along, null);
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
    for (const [du, dv] of directions) {
      if (mosaicRoadOpen(node.u + du / 2, node.v + dv / 2, du !== 0, seed)) {
        visit({ u: node.u + du, v: node.v + dv }, node.cost + 1, node);
      }
    }
  }
  if (!landing) return null;
  const reverse = [landing.snap];
  for (let node = best; node; node = node.parent) reverse.push({ u: node.u, v: node.v });
  reverse.push(start.snap);
  const ordered = reverse.reverse();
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
    if (!turn && length > 0.0001 && i + 1 < points.length) {
      const c = points[i + 1];
      const cross = du * (c.v - b.v) - dv * (c.u - b.u);
      if (Math.abs(cross) > 0.000001) turn = { direction: cross > 0 ? 'right' : 'left', distance };
    }
  }
  return { distance, turn };
}
