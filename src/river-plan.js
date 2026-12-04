import { mosaicCellAt, mosaicDistrictAt, mosaicBaseRoadOpen, reservoirDistance } from './mosaic-layout.js?v=rivers-8';
import { REGION_SIZE, worldAtRegion } from './region-warp.js?v=rivers-8';
import { noise, saltedRandom } from './terrain-noise.js?v=rivers-8';
import { PILOT_BRIDGE_CROSSINGS, PILOT_CLOSED_ROAD, PILOT_RIVER_SEED } from './river-road-layout.js?v=rivers-8';
const INDEX_SIZE = 256;
const COURSE_CLEARANCE = 420;
const MAX_RIVERS = 2;
const CHANNEL_REACH = 72;
export const RIVER_HALF_WIDTH = 17;
const mix = (a, b, t) => a + (b - a) * t;
const tile = value => Math.floor(value / INDEX_SIZE);

// Guide points follow the low corridor between the source lake and the lower reservoir.
const pilotCourse = [
  [12.60, -11], [12.33, -10.97], [12.18, -10.87], [12.12, -10.73],
  [12.10, -10.52], [12.10, -10.27], [12.10, -10.07], [12.10, -9.96],
  [12.06, -9.81], [12.00, -9.61], [11.98, -9.42], [11.93, -9.28],
  [11.83, -9.16], [11.78, -9.03], [11.72, -8.89], [11.60, -8.68],
  [11.40, -8.56], [11.24, -8.51],
];

const plans = new Map();
export function riverPlans(seed) {
  if (plans.has(seed)) return plans.get(seed);

  const rivers = [];
  if (seed === PILOT_RIVER_SEED) {
    rivers.push(buildCourse(seed, {
      source: mosaicDistrictAt(4, -4, seed).lake,
      mouth: mosaicDistrictAt(3, -3, seed).lake,
      course: pilotCourse,
      crossings: PILOT_BRIDGE_CROSSINGS,
      closedRoad: PILOT_CLOSED_ROAD,
    }));
  }
  for (const candidate of courseCandidates(seed)) {
    if (rivers.length >= MAX_RIVERS) break;
    if (rivers.some(river => usesLake(river, candidate.source) || usesLake(river, candidate.mouth) ||
        nearbyRoadClosure(river.closedRoad, candidate.closedRoad))) continue;
    const route = buildCourse(seed, candidate);
    if (route && !rivers.some(river => coursesOverlap(river, route))) rivers.push(route);
  }
  if (plans.size >= 12) plans.delete(plans.keys().next().value);
  plans.set(seed, rivers);
  return rivers;
}

function usesLake({ source, mouth }, lake) {
  return [source, mouth].some(({ cellU, cellV }) => cellU === lake.cellU && cellV === lake.cellV);
}

// Parallel closures on the same block could remove one another's detours.
function nearbyRoadClosure(a, b) {
  return a && b && a.start === b.start && Math.abs(a.lane - b.lane) <= 1;
}

function coursesOverlap(a, b) {
  const { left, right, top, bottom } = b.bounds;
  const close = p => {
    if (p.x < left - COURSE_CLEARANCE || p.x > right + COURSE_CLEARANCE ||
        p.z < top - COURSE_CLEARANCE || p.z > bottom + COURSE_CLEARANCE) return false;
    return b.points.some(q => (p.x - q.x) ** 2 + (p.z - q.z) ** 2 < COURSE_CLEARANCE ** 2);
  };
  return a.points.some(close);
}

function courseCandidates(seed) {
  const lakes = [];
  for (let v = -4; v <= 4; v++) {
    for (let u = -4; u <= 4; u++) {
      if (u === 0 && v === 0) continue;
      const { lake } = mosaicDistrictAt(u, v, seed);
      if (lake) lakes.push(lake);
    }
  }
  const candidates = [];
  for (const source of lakes) {
    for (const mouth of lakes) {
      const run = mouth.v - source.v;
      const drop = source.level - mouth.level;
      if (run < 2 || run > 6 || drop < 4) continue;
      // North–south valleys with both lake centres on the same side of a highway.
      for (const side of [-1, 1]) {
        const lane = side > 0 ? Math.floor(Math.min(source.u, mouth.u)) : Math.ceil(Math.max(source.u, mouth.u));
        const offset = Math.max(Math.abs(source.u - lane), Math.abs(mouth.u - lane));
        if (offset > 0.5) continue;
        const roll = noise(source.u, mouth.v, seed ^ 0x45d3a);
        const bank = lane + side * (0.16 + 0.06 * roll);
        const score = 1.5 * run + 2 * offset - 0.04 * drop + roll;
        const closedRoad = chooseValleyRoad(seed, lane, source, mouth);
        const guides = closed => courseGuides(seed, source, mouth, lane, bank, closed);
        candidates.push({ source, mouth, course: guides(null), score });
        if (closedRoad) candidates.push({ source, mouth, course: guides(closedRoad), closedRoad, score: score - 0.06 });
      }
    }
  }
  return candidates.sort((a, b) => a.score - b.score);
}

function chooseValleyRoad(seed, lane, source, mouth) {
  let best = 0.48;
  let selected = null;
  for (let start = Math.ceil(source.v + 0.72); start + 1 <= mouth.v - 0.72; start++) {
    if (!mosaicBaseRoadOpen(lane, start + 0.5, false, seed)) continue;
    // Only replace a highway if traffic can use three sides of an adjacent cell.
    const detour = [-1, 1].some(side =>
      mosaicBaseRoadOpen(lane + side * 0.5, start, true, seed) &&
      mosaicBaseRoadOpen(lane + side, start + 0.5, false, seed) &&
      mosaicBaseRoadOpen(lane + side * 0.5, start + 1, true, seed));
    if (!detour) continue;
    const roll = saltedRandom(lane, start, seed, 0x81f4e);
    if (roll <= best) continue;
    best = roll;
    selected = { lane, start };
  }
  return selected;
}

function courseGuides(seed, source, mouth, lane, bank, closedRoad) {
  const course = [];
  for (let v = source.v + 0.25; v < mouth.v; v += 0.25) {
    const fromLake = Math.min(1, (v - source.v) / 0.58);
    const toLake = Math.min(1, (mouth.v - v) / 0.58);
    const meander = bank + 0.055 * (noise(v * 0.93, lane, seed ^ 0x92c0a) - 0.5);
    let u = mix(mix(source.u, meander, fromLake), mouth.u, 1 - toLake);
    if (closedRoad && v > closedRoad.start && v < closedRoad.start + 1) {
      // Approach the valley centre between junctions and return to the bank by the next crossing.
      u = mix(u, closedRoad.lane, Math.sin(Math.PI * (v - closedRoad.start)) ** 2);
    }
    course.push([u, v]);
  }
  return course;
}

export function riverClosesRoad(u, v, acrossX, seed) {
  if (acrossX) return false;
  return riverPlans(seed).some(({ closedRoad }) =>
    closedRoad && closedRoad.lane === Math.round(u) && closedRoad.start === Math.floor(v));
}

function findCrossings(points, seed, source, mouth, closedRoad) {
  const crossings = [];
  for (const [i, b] of points.entries()) {
    const { u, v } = b;
    const cell = mosaicCellAt(u, v, seed);
    if (cell.massif || cell.pass || cell.traverse || (cell.lake && cell.lake !== source && cell.lake !== mouth)) return null;
    if (Math.abs(u - Math.round(u)) < 0.06 && cell.lake !== source && cell.lake !== mouth &&
        !(closedRoad && Math.round(u) === closedRoad.lane && Math.floor(v) === closedRoad.start)) return null;
    const a = points[i - 1];
    if (!a) continue;
    const lane = Math.floor(b.v);
    if (a.v >= lane) continue;
    const cross = mix(a.u, b.u, (lane - a.v) / (b.v - a.v));
    if (!mosaicBaseRoadOpen(cross, lane, true, seed)) continue;
    const clearance = Math.abs(cross - Math.round(cross));
    const angle = Math.abs(b.v - a.v) / Math.hypot(b.u - a.u, b.v - a.v);
    if (clearance < 0.13 || angle < 0.7) return null;
    crossings.push({ lane, start: Math.floor(cross), halfSpan: 53, approach: 100 });
  }
  return crossings.length ? crossings : null;
}

function buildCourse(seed, { source, mouth, course, crossings, closedRoad = null }) {
  const guides = [[source.u, source.v], ...course, [mouth.u, mouth.v]];
  const points = [{ u: source.u, v: source.v, ...worldAtRegion(source.u, source.v, seed), along: 0 }];
  function curve(a, b, c, d, t) {
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * b - 3 * c + d - a)));
  }
  for (let i = 0; i < guides.length - 1; i++) {
    const a = guides[Math.max(0, i - 1)];
    const b = guides[i];
    const c = guides[i + 1];
    const d = guides[Math.min(guides.length - 1, i + 2)];
    const steps = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) * REGION_SIZE / 14);
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const u = curve(a[0], b[0], c[0], d[0], t);
      const v = curve(a[1], b[1], c[1], d[1], t);
      const { x, z } = worldAtRegion(u, v, seed);
      const previous = points.at(-1);
      points.push({ u, v, x, z, along: previous.along + Math.hypot(x - previous.x, z - previous.z) });
    }
  }
  crossings ??= findCrossings(points, seed, source, mouth, closedRoad);
  if (!crossings) return null;
  const outlet = points.findLast(p => reservoirDistance(p.u, p.v, source, seed) < 0.93).along;
  const inlet = points.find(p => reservoirDistance(p.u, p.v, mouth, seed) < 0.93).along;
  const index = new Map();
  for (const point of points) {
    // Match the lakes across the outlet and mouth. Only the stretch between them descends.
    const progress = Math.max(0, Math.min(1, (point.along - outlet) / (inlet - outlet)));
    point.level = mix(source.level, mouth.level, progress);
    // Alternating pools and shallower runs broaden and narrow the water gradually.
    const pool = noise(point.along / 185, source.u, seed ^ 0x2f91d);
    const shore = noise(point.along / 54, source.v, seed ^ 0x9a187);
    const side = 2 * noise(point.along / 110, mouth.u, seed ^ 0x2a43b) - 1;
    const width = 12.5 + 8 * pool + 2.4 * shore;
    point.leftWidth = width + 3.2 * side;
    point.rightWidth = width - 3.2 * side;
    point.depth = 2.65 + 2.4 * pool;
    point.barSide = side;
    point.riffle = (1 - pool) ** 2;
    const fromLake = Math.max(0, Math.min(1, Math.min(point.along - outlet, inlet - point.along) / 85));
    point.flow = fromLake * fromLake * (3 - 2 * fromLake);
  }
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segment = { a, b, dx, dz, squaredLength: dx * dx + dz * dz };
    for (let z = tile(Math.min(a.z, b.z) - CHANNEL_REACH); z <= tile(Math.max(a.z, b.z) + CHANNEL_REACH); z++) {
      for (let x = tile(Math.min(a.x, b.x) - CHANNEL_REACH); x <= tile(Math.max(a.x, b.x) + CHANNEL_REACH); x++) {
        const key = `${x},${z}`;
        if (!index.has(key)) index.set(key, []);
        index.get(key).push(segment);
      }
    }
  }
  const bounds = {
    left: Math.min(...points.map(p => p.x)), right: Math.max(...points.map(p => p.x)),
    top: Math.min(...points.map(p => p.z)), bottom: Math.max(...points.map(p => p.z)),
    minU: Math.min(...points.map(p => p.u)), maxU: Math.max(...points.map(p => p.u)),
    minV: Math.min(...points.map(p => p.v)), maxV: Math.max(...points.map(p => p.v)),
  };
  return { points, bounds, source, mouth, crossings, closedRoad, index };
}

export function riverAt(x, z, seed) {
  for (const river of riverPlans(seed)) {
    const hit = sampleRiver(river, x, z);
    if (hit) return hit;
  }
  return null;
}

function sampleRiver(river, x, z) {
  const { left, right, top, bottom } = river.bounds;
  if (x < left - CHANNEL_REACH || x > right + CHANNEL_REACH ||
      z < top - CHANNEL_REACH || z > bottom + CHANNEL_REACH) return null;
  const segments = river.index.get(`${tile(x)},${tile(z)}`);
  if (!segments) return null;
  let closest = null;
  let best = CHANNEL_REACH ** 2;
  for (const { a, b, dx, dz, squaredLength } of segments) {
    const px = x - a.x;
    const pz = z - a.z;
    const t = Math.max(0, Math.min(1, (px * dx + pz * dz) / squaredLength));
    const distance = (px - dx * t) ** 2 + (pz - dz * t) ** 2;
    if (distance >= best) continue;
    best = distance;
    closest = { a, b, t, onLeft: dx * pz - dz * px >= 0 };
  }
  if (!closest) return null;
  const { a, b, t, onLeft } = closest;
  const shore = onLeft ? 'leftWidth' : 'rightWidth';
  const bar = (onLeft ? 1 : -1) * mix(a.barSide, b.barSide, t);
  return {
    distance: Math.sqrt(best), level: mix(a.level, b.level, t),
    halfWidth: mix(a[shore], b[shore], t), depth: mix(a.depth, b.depth, t),
    bar: Math.max(0, bar),
  };
}

// Allow for shelves and local roads when choosing settlement sites.
export function nearRiver(u, v, seed, reach) {
  return riverPlans(seed).some(river => {
    const { minU, maxU, minV, maxV } = river.bounds;
    if (u < minU - reach || u > maxU + reach || v < minV - reach || v > maxV + reach) return false;
    return river.points.some(p => (p.u - u) ** 2 + (p.v - v) ** 2 < reach ** 2);
  });
}
