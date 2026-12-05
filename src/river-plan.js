import { DISTRICT_SIZE, mosaicCellAt, mosaicDistrictAt, mosaicBaseRoadOpen, reservoirDistance } from './mosaic-layout.js?v=procedural-2';
import { REGION_SIZE, cellUplift, worldAtRegion } from './region-warp.js?v=procedural-2';
import { noise, saltedRandom } from './terrain-noise.js?v=procedural-2';

// Rivers are planned from the cell layout alone, before the land is shaped, and the land is then
// shaped round them. Each runs downhill from a source (a lake's outlet, a spring in the hills, or a
// lake held high in a big mountain) to a lower lake, finding its own way between the mountains and
// crossing the highways on bridges, square to the road and clear of the junctions.

const INDEX_SIZE = 64;
// How far from the water a river shapes the ground: its channel and banks, and the valley it has
// worn between the mountains.
const CHANNEL_REACH = 420;
export const RIVER_SURFACE_OVERLAP = 1.3;
export const RIVER_HALF_WIDTH = 17;
// The route search steps an eighth of a cell, about 144 m.
const GRID = 8;
const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = t => Math.max(0, Math.min(1, t));
const tile = value => Math.floor(value / INDEX_SIZE);
// The valley floor the land settles to, as in the terrain.
const landFloor = (u, v, seed) => 17 + 35 * noise(u / 3, v / 3, seed ^ 0x2fc14);

// The world is planned in basins of 4×4 districts (12 cells, about 14 km). Each basin plans its
// own rivers from its own layout, keeping them inside its borders, so a basin always comes out the
// same whichever way the world is explored, and is planned only when something first asks about
// it: the terrain ahead of the player, the map, or a town choosing its site.
export const BASIN_CELLS = 4 * DISTRICT_SIZE;
// Rivers keep this far (in cells) inside their basin's border, clear of the next basin's.
const BASIN_MARGIN = 0.2;
const MAX_BASIN_RIVERS = 6;
// A chain links at most this many lakes: a lake's river may run on from the lake it fills.
const MAX_CHAIN = 3;
const basinsBySeed = new Map();

export function basinRivers(bu, bv, seed) {
  let basins = basinsBySeed.get(seed);
  if (!basins) {
    if (basinsBySeed.size >= 4) basinsBySeed.clear();
    basins = new Map();
    basinsBySeed.set(seed, basins);
  }
  const key = (bu + 32768) * 65536 + bv + 32768;
  let rivers = basins.get(key);
  if (!rivers) {
    rivers = planBasin(bu, bv, seed);
    if (basins.size >= 256) basins.delete(basins.keys().next().value);
    basins.set(key, rivers);
  }
  return rivers;
}

// The rivers of every basin that reaches into a box of region space.
export function riversInRegion(minU, minV, maxU, maxV, seed) {
  const rivers = [];
  for (let bv = Math.floor(minV / BASIN_CELLS); bv <= Math.floor(maxV / BASIN_CELLS); bv++) {
    for (let bu = Math.floor(minU / BASIN_CELLS); bu <= Math.floor(maxU / BASIN_CELLS); bu++) {
      for (const river of basinRivers(bu, bv, seed)) {
        const { minU: left, maxU: right, minV: top, maxV: bottom } = river.bounds;
        if (right >= minU && left <= maxU && bottom >= minV && top <= maxV) rivers.push(river);
      }
    }
  }
  return rivers;
}

// The same, but only from basins already planned, for a map that must not stall: `missing` is
// the basin nearest the middle of the box that still needs planning, for `basinRivers` to plan
// when there is time.
export function plannedRiversInRegion(minU, minV, maxU, maxV, seed) {
  const basins = basinsBySeed.get(seed);
  const rivers = [];
  let missing = null;
  let best = Infinity;
  const midU = (minU + maxU) / 2 / BASIN_CELLS - 0.5, midV = (minV + maxV) / 2 / BASIN_CELLS - 0.5;
  for (let bv = Math.floor(minV / BASIN_CELLS); bv <= Math.floor(maxV / BASIN_CELLS); bv++) {
    for (let bu = Math.floor(minU / BASIN_CELLS); bu <= Math.floor(maxU / BASIN_CELLS); bu++) {
      const planned = basins?.get((bu + 32768) * 65536 + bv + 32768);
      if (planned) rivers.push(...planned);
      else if (Math.hypot(bu - midU, bv - midV) < best) {
        best = Math.hypot(bu - midU, bv - midV);
        missing = [bu, bv];
      }
    }
  }
  return { rivers, missing };
}

// The rivers round the start, two basins each way: enough for the states and the tests.
export function riverPlans(seed) {
  return riversInRegion(-2 * BASIN_CELLS, -2 * BASIN_CELLS, 2 * BASIN_CELLS - 1e-9, 2 * BASIN_CELLS - 1e-9, seed);
}

function planBasin(bu, bv, seed) {
  const rivers = [];
  const box = {
    minU: bu * BASIN_CELLS + BASIN_MARGIN, maxU: (bu + 1) * BASIN_CELLS - BASIN_MARGIN,
    minV: bv * BASIN_CELLS + BASIN_MARGIN, maxV: (bv + 1) * BASIN_CELLS - BASIN_MARGIN,
  };
  const { lakes, sources } = waterSources(bu, bv, seed);
  const occupied = new Set();
  // How many lakes the chain ending at each lake already links, and how many rivers fill it.
  const chain = new Map(lakes.map(lake => [lake, 1]));
  const inlets = new Map();
  const outlets = new Set();
  for (const source of sources) {
    if (rivers.length >= MAX_BASIN_RIVERS) break;
    if (source.lake && (outlets.has(source.lake) || (chain.get(source.lake) ?? 1) >= MAX_CHAIN)) continue;
    const mouths = lakes
      .filter(lake => lake !== source.lake && lake.level < source.level - 4 && (inlets.get(lake) ?? 0) < 2)
      .map(lake => {
        const distance = Math.hypot(lake.u - source.u, lake.v - source.v);
        const [near, far, best] = source.summit ? [1.6, 6, 3.5] : [2, 8, 4.5];
        if (distance < near || distance > far) return null;
        return { lake, score: Math.abs(distance - best) + 2 * saltedRandom(lake.cellU, lake.cellV, seed, source.salt) };
      })
      .filter(Boolean)
      .sort((a, b) => a.score - b.score)
      .slice(0, 3);
    for (const { lake: mouth } of mouths) {
      const path = routeRiver(seed, source, mouth, occupied, box);
      if (!path) continue;
      const river = buildCourse(seed, source, mouth, path);
      if (!river) continue;
      rivers.push(river);
      if (source.lake) outlets.add(source.lake);
      chain.set(mouth, Math.max(chain.get(mouth) ?? 1, (source.lake && !source.summit ? chain.get(source.lake) ?? 1 : 0) + 1));
      inlets.set(mouth, (inlets.get(mouth) ?? 0) + 1);
      for (const point of river.points) {
        // Keep later rivers apart from this one, except where they share a lake.
        if (reservoirDistance(point.u, point.v, mouth, seed) < 1.6) continue;
        if (source.lake && reservoirDistance(point.u, point.v, source.lake, seed) < 1.6) continue;
        const i = Math.floor(point.u * GRID), j = Math.floor(point.v * GRID);
        for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) occupied.add(nodeKey(i + di, j + dj));
      }
      break;
    }
  }
  return rivers;
}

// The lakes rivers can end in, and the places they can start: lake outlets, summit lakes and
// springs, inside one basin. Lakes are tried from the highest down, so a lake filled by one river
// can send the next on down the chain.
function waterSources(bu, bv, seed) {
  const lakes = [];
  const sources = [];
  const inside = (u, v) => u > bu * BASIN_CELLS + 0.5 && u < (bu + 1) * BASIN_CELLS - 0.5 &&
    v > bv * BASIN_CELLS + 0.5 && v < (bv + 1) * BASIN_CELLS - 0.5;
  const districts = BASIN_CELLS / DISTRICT_SIZE;
  for (let dz = bv * districts; dz < (bv + 1) * districts; dz++) {
    for (let dx = bu * districts; dx < (bu + 1) * districts; dx++) {
      const { lake, massif, ridges, types } = mosaicDistrictAt(dx, dz, seed);
      if (lake && inside(lake.u, lake.v)) {
        lakes.push(lake);
        sources.push({ lake, u: lake.u, v: lake.v, level: lake.level, salt: 0x1b07 });
      }
      if (massif?.summitLake && inside(massif.summitLake.u, massif.summitLake.v)) {
        const summitLake = massif.summitLake;
        sources.push({ lake: summitLake, massif, summit: true, u: summitLake.u, v: summitLake.v,
          level: summitLake.level, salt: 0x2c18 });
      }
      // Springs rise in the hills: a single hill or a two-cell ridge.
      for (let i = 0; i < types.length; i++) {
        const cellU = dx * DISTRICT_SIZE + (i % DISTRICT_SIZE);
        const cellV = dz * DISTRICT_SIZE + Math.floor(i / DISTRICT_SIZE);
        const hill = types[i] === 0 || (types[i] === 1 && ridges.some(ridge => !ridge.pass && !ridge.traverse &&
          cellU >= ridge.cellU && cellV >= ridge.cellV && cellU <= ridge.cellU + 1 && cellV <= ridge.cellV + 1));
        if (!hill || saltedRandom(cellU, cellV, seed, 0x6d4f2) >= 0.16) continue;
        const u = cellU + 0.3 + 0.4 * saltedRandom(cellU, cellV, seed, 0x1e5a3);
        const v = cellV + 0.3 + 0.4 * saltedRandom(cellU, cellV, seed, 0x4b2c9);
        if (!inside(u, v)) continue;
        sources.push({ spring: true, u, v, level: landFloor(u, v, seed) + 2 + 8 * cellUplift(cellU, cellV, seed),
          salt: 0x3d29 });
      }
    }
  }
  // Summit lakes, then the other lakes, then springs: linking the waters comes before new
  // rivers from the hills.
  const order = source => source.summit ? 0 : source.lake ? 1 : 2;
  sources.sort((a, b) => order(a) - order(b) || b.level - a.level);
  return { lakes, sources };
}

const nodeKey = (i, j) => (i + 32768) * 65536 + j + 32768;

// A cheapest path over a grid of eighth-cell steps. Rivers keep to the open valleys and low
// country, stay off the big mountains, switchback roads and other lakes, and keep away from the
// highways except to cross one square on, between its junctions.
function routeRiver(seed, source, mouth, occupied, box) {
  // Within its basin, a little round the straight line from source to mouth.
  const pad = 3;
  const minI = Math.ceil(Math.max(box.minU, Math.min(source.u, mouth.u) - pad) * GRID);
  const maxI = Math.floor(Math.min(box.maxU, Math.max(source.u, mouth.u) + pad) * GRID) - 1;
  const minJ = Math.ceil(Math.max(box.minV, Math.min(source.v, mouth.v) - pad) * GRID);
  const maxJ = Math.floor(Math.min(box.maxV, Math.max(source.v, mouth.v) + pad) * GRID) - 1;
  const width = maxI - minI + 1;
  const count = width * (maxJ - minJ + 1);
  const index = (i, j) => (j - minJ) * width + (i - minI);
  const at = i => (i + 0.5) / GRID;
  const nodeCost = new Float32Array(count).fill(NaN);
  const costOf = (i, j) => {
    const k = index(i, j);
    if (!Number.isNaN(nodeCost[k])) return nodeCost[k];
    const u = at(i), v = at(j);
    let cost = Infinity;
    const cell = mosaicCellAt(u, v, seed);
    const inSource = source.lake && reservoirDistance(u, v, source.lake, seed) < 1.15;
    const inMouth = reservoirDistance(u, v, mouth, seed) < 1.15;
    const blocked = occupied.has(nodeKey(i, j)) ||
      (cell.massif && !(source.summit && cell.massif === source.massif)) ||
      cell.pass || cell.traverse || (cell.lake && cell.lake !== mouth && cell.lake !== source.lake);
    if (!blocked) {
      cost = 1;
      // Away from the roads, except to cross them.
      const nearU = Math.abs(u - Math.round(u)), nearV = Math.abs(v - Math.round(v));
      if (nearU < 0.16 && mosaicBaseRoadOpen(Math.round(u), v, false, seed)) cost += 5 * (1 - nearU / 0.16);
      if (nearV < 0.16 && mosaicBaseRoadOpen(u, Math.round(v), true, seed)) cost += 5 * (1 - nearV / 0.16);
      // Low country, with a gentle wander.
      if (!cell.massif && !inSource && !inMouth) cost += 0.8 * cellUplift(Math.floor(u), Math.floor(v), seed);
      cost += 0.6 * noise(u * 2.3, v * 2.3, seed ^ 0x4e1c7);
      if (inSource || inMouth) cost = 0.3;
    }
    nodeCost[k] = cost;
    return cost;
  };
  const distance = new Float64Array(count).fill(Infinity);
  const parent = new Int32Array(count).fill(-1);
  const heap = [];
  const push = (k, d) => {
    heap.push([d, k]);
    let n = heap.length - 1;
    while (n > 0) {
      const up = (n - 1) >> 1;
      if (heap[up][0] <= heap[n][0]) break;
      [heap[up], heap[n]] = [heap[n], heap[up]];
      n = up;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let n = 0;
      for (;;) {
        const l = 2 * n + 1, r = l + 1;
        let m = n;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === n) break;
        [heap[m], heap[n]] = [heap[n], heap[m]];
        n = m;
      }
    }
    return top;
  };
  const startI = Math.floor(source.u * GRID), startJ = Math.floor(source.v * GRID);
  const start = index(startI, startJ);
  distance[start] = 0;
  push(start, 0);
  const goal = (i, j) => reservoirDistance(at(i), at(j), mouth, seed) < 0.55;
  const moves = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  let found = -1;
  while (heap.length) {
    const [d, k] = pop();
    if (d > distance[k]) continue;
    const i = minI + (k % width), j = minJ + Math.floor(k / width);
    if (goal(i, j)) { found = k; break; }
    for (const [di, dj] of moves) {
      const ni = i + di, nj = j + dj;
      if (ni < minI || ni > maxI || nj < minJ || nj > maxJ) continue;
      const step = costOf(ni, nj);
      if (step === Infinity) continue;
      let extra = 0;
      // Crossing a road line: only square on and clear of the junctions, where the road is open.
      const crossU = Math.floor(ni / GRID) !== Math.floor(i / GRID);
      const crossV = Math.floor(nj / GRID) !== Math.floor(j / GRID);
      if (crossU || crossV) {
        const lineU = Math.max(Math.floor(ni / GRID), Math.floor(i / GRID));
        const lineV = Math.max(Math.floor(nj / GRID), Math.floor(j / GRID));
        const openU = crossU && mosaicBaseRoadOpen(lineU, at(nj), false, seed);
        const openV = crossV && mosaicBaseRoadOpen(at(ni), lineV, true, seed);
        if (openU || openV) {
          if (crossU && crossV) continue;
          const other = openU ? at(nj) : at(ni);
          if (Math.abs(other - Math.round(other)) < 0.2) continue;
          extra = 4;
        }
      }
      const next = d + (di && dj ? Math.SQRT2 : 1) * (step + costOf(i, j)) / 2 + extra;
      const nk = index(ni, nj);
      if (next < distance[nk]) {
        distance[nk] = next;
        parent[nk] = k;
        push(nk, next);
      }
    }
  }
  if (found < 0) return null;
  const path = [];
  for (let k = found; k >= 0; k = parent[k]) path.push([at(minI + (k % width)), at(minJ + Math.floor(k / width))]);
  return path.reverse();
}

// Smooth the grid path into guide points, keeping each road crossing square: the points either
// side of a crossing stay where they are.
function pathGuides(path, seed) {
  const fixed = new Set();
  for (let i = 1; i < path.length; i++) {
    const [au, av] = path[i - 1], [bu, bv] = path[i];
    if (Math.floor(au) !== Math.floor(bu) || Math.floor(av) !== Math.floor(bv)) {
      for (const k of [i - 2, i - 1, i, i + 1]) if (k >= 0 && k < path.length) fixed.add(k);
    }
  }
  let points = path.map(([u, v]) => ({ u, v }));
  for (let pass = 0; pass < 3; pass++) {
    points = points.map((p, i) => {
      if (fixed.has(i) || i === 0 || i === points.length - 1) return p;
      const a = points[i - 1], b = points[i + 1];
      return { u: 0.25 * a.u + 0.5 * p.u + 0.25 * b.u, v: 0.25 * a.v + 0.5 * p.v + 0.25 * b.v };
    });
  }
  // Every other point, with a little meander across the flow away from the crossings.
  const guides = [];
  for (let i = 1; i < points.length - 1; i++) {
    if (!fixed.has(i) && i % 2) continue;
    const a = points[i - 1], b = points[i + 1];
    const du = b.u - a.u, dv = b.v - a.v;
    const length = Math.hypot(du, dv) || 1;
    const wander = fixed.has(i) ? 0 : 0.05 * (noise(points[i].u * 3.1, points[i].v * 3.1, seed ^ 0x92c0a) - 0.5);
    guides.push([points[i].u - dv / length * wander, points[i].v + du / length * wander]);
  }
  return guides;
}

// The bridges: one wherever the course crosses an open highway. A crossing must be square enough
// and clear of the junctions, and the river must not run along a road anywhere else.
function findCrossings(points, seed) {
  const crossings = [];
  const near = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    for (const [axis, other, acrossX] of [['u', 'v', false], ['v', 'u', true]]) {
      if (Math.floor(a[axis]) === Math.floor(b[axis])) continue;
      const lane = Math.max(Math.floor(a[axis]), Math.floor(b[axis]));
      const t = (lane - a[axis]) / (b[axis] - a[axis]);
      const across = mix(a[other], b[other], t);
      const open = acrossX ? mosaicBaseRoadOpen(across, lane, true, seed) : mosaicBaseRoadOpen(lane, across, false, seed);
      if (!open) continue;
      const clearance = Math.abs(across - Math.round(across));
      const run = Math.abs(b[axis] - a[axis]);
      const angle = run / Math.hypot(b[other] - a[other], run);
      if (clearance < 0.15 || angle < 0.7) return null;
      crossings.push({ acrossX, lane, start: Math.floor(across), halfSpan: 53, approach: 100, along: b.along });
      near.push(i);
    }
  }
  for (const [i, p] of points.entries()) {
    if (near.some(k => Math.abs(k - i) < 14)) continue;
    const nearU = Math.abs(p.u - Math.round(p.u)), nearV = Math.abs(p.v - Math.round(p.v));
    if ((nearU < 0.07 && mosaicBaseRoadOpen(Math.round(p.u), p.v, false, seed)) ||
        (nearV < 0.07 && mosaicBaseRoadOpen(p.u, Math.round(p.v), true, seed))) return null;
  }
  return crossings;
}

function buildCourse(seed, source, mouth, path) {
  const guides = [[source.u, source.v], ...pathGuides(path, seed), [mouth.u, mouth.v]];
  const mountain = Boolean(source.summit);
  const points = [{ u: source.u, v: source.v, ...worldAtRegion(source.u, source.v, seed), along: 0 }];
  const curve = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * b - 3 * c + d - a)));
  for (let i = 0; i < guides.length - 1; i++) {
    const a = guides[Math.max(0, i - 1)];
    const b = guides[i];
    const c = guides[i + 1];
    const d = guides[Math.min(guides.length - 1, i + 2)];
    const steps = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) * REGION_SIZE / (mountain ? 8 : 14));
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const u = curve(a[0], b[0], c[0], d[0], t);
      const v = curve(a[1], b[1], c[1], d[1], t);
      const { x, z } = worldAtRegion(u, v, seed);
      const previous = points.at(-1);
      points.push({ u, v, x, z, along: previous.along + Math.hypot(x - previous.x, z - previous.z) });
    }
  }
  const crossings = findCrossings(points, seed);
  if (!crossings) return null;
  const outlet = source.lake ? points.findLast(p => reservoirDistance(p.u, p.v, source.lake, seed) < 0.93)?.along ?? 0 : 0;
  const mouthEntry = points.find(p => reservoirDistance(p.u, p.v, mouth, seed) < 0.93);
  if (!mouthEntry || mouthEntry.along - outlet < 1500) return null;
  const inlet = mouthEntry.along;

  // A mountain river falls through its massif in a gorge, over one or two falls, and leaves the
  // mountain near the valley floor.
  let mountainEnd = outlet;
  const waterfalls = [];
  if (mountain) {
    const exit = points.find(p => p.along > outlet && mosaicCellAt(p.u, p.v, seed).massif !== source.massif);
    if (!exit) return null;
    // The falls are all behind it before the first bridge, which crosses at the valley floor.
    const firstBridge = Math.min(...crossings.map(crossing => crossing.along));
    mountainEnd = Math.min(inlet - 600, exit.along + 250, firstBridge - 300);
    if (mountainEnd - outlet < 400) return null;
    const roll = salt => saltedRandom(Math.floor(source.u * 7), Math.floor(source.v * 7), seed, salt);
    const count = roll(0x1f3e) < 0.55 ? 2 : 1;
    const span = mountainEnd - outlet;
    const fractions = count === 2 ? [0.22 + 0.16 * roll(0x2a4b), 0.62 + 0.14 * roll(0x3b5c)] : [0.3 + 0.25 * roll(0x2a4b)];
    for (const [k, fraction] of fractions.entries()) {
      const share = k === 0 ? (count === 2 ? 0.34 : 0.45) : 0.2;
      waterfalls.push({ lipAlong: outlet + span * fraction, share, width: k === 0 ? 7 : 4, depth: k === 0 ? 2.6 : 1.4,
        spray: k === 0 ? 1 : 0.42, reach: k === 0 ? 670 : 260 });
    }
  }

  for (const [i, point] of points.entries()) {
    const before = points[Math.max(0, i - 3)];
    const after = points[Math.min(points.length - 1, i + 3)];
    const ax = point.x - before.x, az = point.z - before.z;
    const bx = after.x - point.x, bz = after.z - point.z;
    const turn = (ax * bz - az * bx) / (Math.hypot(ax, az) * Math.hypot(bx, bz) || 1);
    // Build shallows and deposits on the inside of turns. Smaller bars break up straight runs.
    const deposition = noise(point.along / 95, mouth.v, seed ^ 0x29a71);
    point.barSide = Math.max(-1, Math.min(1, 2.6 * turn + 0.8 * (deposition - 0.5)));
    // Alternating pools and shallower runs broaden and narrow the water gradually.
    const pool = noise(point.along / 185, source.u, seed ^ 0x2f91d);
    const shore = noise(point.along / 54, source.v, seed ^ 0x9a187);
    const side = 2 * noise(point.along / 110, mouth.u, seed ^ 0x2a43b) - 1;
    const gorge = mountain ? clamp01((mountainEnd - point.along) / 300) * clamp01((point.along - outlet) / 120) : 0;
    let extraWidth = 0;
    let extraDepth = 0;
    for (const fall of waterfalls) {
      const plunge = Math.exp(-(((point.along - fall.lipAlong - 30) / 22) ** 2));
      extraWidth += fall.width * plunge;
      extraDepth += fall.depth * plunge;
    }
    // A river grows as it goes: narrow near a spring, broader towards its mouth.
    const growth = source.spring ? 0.6 + 0.4 * clamp01(point.along / 4000) : 1;
    const width = (12.5 + 8 * pool + 2.4 * shore) * growth * (1 - 0.37 * gorge) + extraWidth;
    point.leftWidth = width + 3.2 * side;
    point.rightWidth = width - 3.2 * side;
    point.depth = (2.65 + 2.4 * pool) * (0.75 + 0.25 * growth) + extraDepth;
    point.riffle = (1 - pool) ** 2;
    const fromLake = clamp01(Math.min(point.along - outlet, inlet - point.along) / 85);
    point.flow = source.spring ? clamp01(0.45 + point.along / 900) * clamp01((inlet - point.along) / 85)
      : fromLake * fromLake * (3 - 2 * fromLake);
  }

  // The water level. Below the mountains the river keeps a little under the valley floor it runs
  // through and never climbs: where the floor rises it has cut its way down, where the floor falls
  // it follows at a gentle grade, and it eases down to its mouth's level well before the lake.
  const exitIndex = Math.max(0, points.findIndex(p => p.along >= mountainEnd));
  const exitLevel = mountain ? Math.min(source.level - 60, landFloor(points[exitIndex].u, points[exitIndex].v, seed) - 2)
    : source.level;
  if (exitLevel <= mouth.level + 1) return null;
  const grade = Math.max(0.0025, 1.3 * (exitLevel - mouth.level) / Math.max(1, inlet - mountainEnd));
  // Where the valley floor drops away faster, the river follows it down in rapids.
  const steep = Math.max(grade, 0.012);
  const levels = points.map(() => 0);
  for (const [i, point] of points.entries()) {
    if (point.along <= outlet) levels[i] = source.level;
    else if (point.along < mountainEnd) levels[i] = mountainLevel(point.along, outlet, mountainEnd, source.level, exitLevel, waterfalls);
    else {
      const previous = levels[i - 1];
      const step = point.along - points[i - 1].along;
      const target = Math.min(exitLevel, landFloor(point.u, point.v, seed) - 3);
      levels[i] = Math.max(Math.min(previous, target), previous - steep * step, mouth.level);
    }
  }
  for (const [i, point] of points.entries()) {
    const cap = mouth.level + grade * Math.max(0, inlet - point.along);
    if (point.along >= mountainEnd) levels[i] = Math.min(levels[i], cap);
    if (point.along >= inlet) levels[i] = mouth.level;
    point.level = levels[i];
  }
  if (points.some((p, i) => i && p.level > points[i - 1].level + 1e-6)) return null;
  // A river cannot run along the top of the land: below the mountains it keeps within a few metres
  // of the valley floor, or it would need an embankment and its bridges would stand on ramps.
  if (points.some(p => p.along > mountainEnd + 200 && p.along < inlet - 200 &&
    p.level > landFloor(p.u, p.v, seed) + 3)) return null;

  let foam = 0;
  for (const [i, point] of points.entries()) {
    const before = points[Math.max(0, i - 1)];
    const after = points[Math.min(points.length - 1, i + 1)];
    const slope = (before.level - after.level) / Math.max(1e-6, after.along - before.along);
    point.fall = mountain ? clamp01((slope - 0.15) / 0.70) : 0;
    point.current = point.flow * Math.min(4.1, 0.25 + 4.8 * Math.sqrt(Math.max(0, slope)));
    foam = Math.max(point.fall, foam * Math.exp(-(point.along - before.along) / 30));
    point.foam = foam;
  }
  // Segments are filed by coarse tiles here, and sorted into the fine tiles the terrain samples
  // only when a sample first lands in one, so a river far from the player costs little.
  const coarse = new Map();
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segment = { a, b, dx, dz, squaredLength: dx * dx + dz * dz,
      left: Math.min(a.x, b.x) - CHANNEL_REACH, right: Math.max(a.x, b.x) + CHANNEL_REACH,
      top: Math.min(a.z, b.z) - CHANNEL_REACH, bottom: Math.max(a.z, b.z) + CHANNEL_REACH };
    if (!segment.squaredLength) continue;
    for (let z = coarseTile(segment.top); z <= coarseTile(segment.bottom); z++) {
      for (let x = coarseTile(segment.left); x <= coarseTile(segment.right); x++) {
        const key = (x + 32768) * 65536 + z + 32768;
        if (!coarse.has(key)) coarse.set(key, []);
        coarse.get(key).push(segment);
      }
    }
  }
  const index = { coarse, fine: new Map() };
  const bounds = {
    left: Math.min(...points.map(p => p.x)), right: Math.max(...points.map(p => p.x)),
    top: Math.min(...points.map(p => p.z)), bottom: Math.max(...points.map(p => p.z)),
    minU: Math.min(...points.map(p => p.u)), maxU: Math.max(...points.map(p => p.u)),
    minV: Math.min(...points.map(p => p.v)), maxV: Math.max(...points.map(p => p.v)),
  };
  const falls = waterfalls.map(fall => ({
    ...fall,
    lip: points.find(point => point.along >= fall.lipAlong),
    pool: points.find(point => point.along >= fall.lipAlong + 30),
  }));
  return { points, bounds, source: source.lake ?? { u: source.u, v: source.v, level: source.level, spring: true },
    mouth, crossings, index, waterfalls: falls, mountain, spring: Boolean(source.spring) };
}

// The level down a mountain river's gorge: rapids most of the way, and each fall dropping its
// share of the height over about 30 m with a rounded lip.
function mountainLevel(along, start, end, top, bottom, waterfalls) {
  const drop = top - bottom;
  const fallShare = waterfalls.reduce((sum, fall) => sum + fall.share, 0);
  let level = top - drop * (1 - fallShare) * clamp01((along - start) / (end - start));
  for (const fall of waterfalls) {
    const t = clamp01((along - fall.lipAlong) / 30);
    level -= drop * fall.share * t * t * (3 - 2 * t);
  }
  return level;
}

// The rivers whose water or valley may reach a world point. Region space is the world over
// REGION_SIZE, give or take the warp (under a fifth of a cell).
const WORLD_REACH = 0.2 + CHANNEL_REACH / REGION_SIZE;
const nearby = [];
function riversNearWorld(x, z, seed) {
  const u = x / REGION_SIZE, v = z / REGION_SIZE;
  nearby.length = 0;
  for (let bv = Math.floor((v - WORLD_REACH) / BASIN_CELLS); bv <= Math.floor((v + WORLD_REACH) / BASIN_CELLS); bv++) {
    for (let bu = Math.floor((u - WORLD_REACH) / BASIN_CELLS); bu <= Math.floor((u + WORLD_REACH) / BASIN_CELLS); bu++) {
      for (const river of basinRivers(bu, bv, seed)) nearby.push(river);
    }
  }
  return nearby;
}

// The nearest river's water, where several reach a spot (two rivers meeting in one lake).
export function riverAt(x, z, seed, includeCurrent = false) {
  let best = null;
  for (const river of riversNearWorld(x, z, seed)) {
    const hit = sampleRiver(river, x, z, includeCurrent);
    if (hit && (!best || hit.distance < best.distance)) best = hit;
  }
  return best;
}

const COARSE_SIZE = 512;
const coarseTile = value => Math.floor(value / COARSE_SIZE);
const segmentDistance = ({ a, dx, dz, squaredLength }, x, z) => {
  const t = clamp01(((x - a.x) * dx + (z - a.z) * dz) / squaredLength);
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
};
// The segments that can be nearest somewhere in a fine tile: a segment farther from the whole tile
// than another is from all of it never wins. The wide valley reach would otherwise leave a long
// list to search at every sample.
function tileSegments({ coarse, fine }, tx, tz) {
  const key = (tx + 32768) * 65536 + tz + 32768;
  if (fine.has(key)) return fine.get(key);
  const left = tx * INDEX_SIZE, top = tz * INDEX_SIZE;
  const right = left + INDEX_SIZE, bottom = top + INDEX_SIZE;
  const candidates = (coarse.get((coarseTile(left) + 32768) * 65536 + coarseTile(top) + 32768) ?? [])
    .filter(s => s.left <= right && s.right >= left && s.top <= bottom && s.bottom >= top);
  let segments = null;
  if (candidates.length) {
    const centre = [left + INDEX_SIZE / 2, top + INDEX_SIZE / 2];
    const halfDiagonal = INDEX_SIZE * Math.SQRT1_2;
    const fromCentre = candidates.map(segment => segmentDistance(segment, ...centre));
    const nearest = candidates[fromCentre.indexOf(Math.min(...fromCentre))];
    const bound = Math.max(...[[left, top], [right, top], [left, bottom], [right, bottom]]
      .map(([x, z]) => segmentDistance(nearest, x, z)));
    segments = candidates.filter((_, i) => fromCentre[i] - halfDiagonal <= Math.min(bound, CHANNEL_REACH));
    if (!segments.length) segments = null;
  }
  if (fine.size > 20000) fine.clear();
  fine.set(key, segments);
  return segments;
}

function sampleRiver(river, x, z, includeCurrent) {
  const { left, right, top, bottom } = river.bounds;
  if (x < left - CHANNEL_REACH || x > right + CHANNEL_REACH ||
      z < top - CHANNEL_REACH || z > bottom + CHANNEL_REACH) return null;
  const segments = tileSegments(river.index, tile(x), tile(z));
  if (!segments) return null;
  let closest = null;
  let best = CHANNEL_REACH ** 2;
  for (const { a, b, dx, dz, squaredLength } of segments) {
    const px = x - a.x;
    const pz = z - a.z;
    const t = clamp01((px * dx + pz * dz) / squaredLength);
    const distance = (px - dx * t) ** 2 + (pz - dz * t) ** 2;
    if (distance >= best) continue;
    best = distance;
    closest = { a, b, t, dx, dz, squaredLength, onLeft: dx * pz - dz * px >= 0 };
  }
  if (!closest) return null;
  const { a, b, t, dx, dz, squaredLength, onLeft } = closest;
  const shore = onLeft ? 'leftWidth' : 'rightWidth';
  const bar = (onLeft ? 1 : -1) * mix(a.barSide, b.barSide, t);
  const distance = Math.sqrt(best);
  const halfWidth = mix(a[shore], b[shore], t);
  if (includeCurrent) {
    const flowSpeed = mix(a.current, b.current, t) * Math.max(0, 1 - (distance / halfWidth) ** 3);
    const along = flowSpeed / Math.sqrt(squaredLength);
    return { distance, currentX: dx * along, currentZ: dz * along };
  }
  return {
    distance, level: mix(a.level, b.level, t),
    halfWidth, depth: mix(a.depth, b.depth, t),
    bar: Math.max(0, bar), flow: mix(a.flow, b.flow, t), mountain: river.mountain,
  };
}

// Allow for shelves and local roads when choosing settlement sites.
export function nearRiver(u, v, seed, reach) {
  return riversInRegion(u - reach, v - reach, u + reach, v + reach, seed).some(river => {
    const { minU, maxU, minV, maxV } = river.bounds;
    if (u < minU - reach || u > maxU + reach || v < minV - reach || v > maxV + reach) return false;
    return river.points.some(p => (p.u - u) ** 2 + (p.v - v) ** 2 < reach ** 2);
  });
}
