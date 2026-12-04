import { MOUNTAIN_RIVER_COURSE, MOUNTAIN_RIVER_CROSSINGS, MOUNTAIN_RIVER_DISTRICT, MOUNTAIN_RIVER_PROFILE, MOUNTAIN_RIVER_SEED, MOUNTAIN_WATERFALLS } from './mountain-river-layout.js?v=rail-route-4';
import { mosaicCellAt, mosaicDistrictAt, mosaicBaseRoadOpen, reservoirDistance } from './mosaic-layout.js?v=rail-route-4';
import { REGION_SIZE, worldAtRegion } from './region-warp.js?v=rail-route-4';
import { noise, saltedRandom } from './terrain-noise.js?v=rail-route-4';
import { PILOT_BRIDGE_CROSSINGS, PILOT_CLOSED_ROAD, PILOT_RIVER_SEED } from './river-road-layout.js?v=rail-route-4';
const INDEX_SIZE = 64;
const COURSE_CLEARANCE = 420;
const MAX_RIVERS = 2;
// How far from the water a river shapes the ground: its channel and banks, and the valley it has
// worn between the mountains.
const CHANNEL_REACH = 420;
export const RIVER_SURFACE_OVERLAP = 1.3;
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
  if (seed === MOUNTAIN_RIVER_SEED) {
    const { massif } = mosaicDistrictAt(...MOUNTAIN_RIVER_DISTRICT, seed);
    rivers.push(buildCourse(seed, {
      source: massif.summitLake, mouth: mosaicDistrictAt(0, 0, seed).lake,
      course: MOUNTAIN_RIVER_COURSE, crossings: MOUNTAIN_RIVER_CROSSINGS, profile: MOUNTAIN_RIVER_PROFILE,
    }));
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
  if (!a || !b) return false;
  if (a.acrossX === b.acrossX) return a.start === b.start && Math.abs(a.lane - b.lane) <= 1;
  return a.lane >= b.start && a.lane <= b.start + 1 && b.lane >= a.start && b.lane <= a.start + 1;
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
  for (const alongU of [false, true]) {
    const axis = alongU ? 'u' : 'v';
    const cross = alongU ? 'v' : 'u';
    for (const source of lakes) {
      for (const mouth of lakes) {
        const run = mouth[axis] - source[axis];
        const drop = source.level - mouth.level;
        if (Math.abs(run) < 2 || Math.abs(run) > 6 || drop < 4) continue;
        // The two lakes must share a valley with room for the river beside the highway.
        for (const side of [-1, 1]) {
          const lane = side > 0 ? Math.floor(Math.min(source[cross], mouth[cross]))
            : Math.ceil(Math.max(source[cross], mouth[cross]));
          const offset = Math.max(Math.abs(source[cross] - lane), Math.abs(mouth[cross] - lane));
          if (offset > 0.5) continue;
          const roll = noise(source[cross], mouth[axis], seed ^ 0x45d3a);
          const bank = lane + side * (0.16 + 0.06 * roll);
          // Fill unused slots with the new directions so earlier regions keep their river courses.
          const priority = alongU || run < 0 ? 16 : 0;
          const score = priority + 1.5 * Math.abs(run) + 2 * offset - 0.04 * drop + roll;
          const closedRoad = chooseValleyRoad(seed, lane, source[axis], mouth[axis], alongU);
          const guides = closed => courseGuides(seed, source, mouth, axis, cross, lane, bank, closed);
          candidates.push({ source, mouth, alongU, course: guides(null), score });
          if (closedRoad) {
            candidates.push({ source, mouth, alongU, course: guides(closedRoad), closedRoad, score: score - 0.06 });
          }
        }
      }
    }
  }
  return candidates.sort((a, b) => a.score - b.score);
}

function baseRoad(along, lane, acrossX, seed) {
  return acrossX ? mosaicBaseRoadOpen(along, lane, true, seed) : mosaicBaseRoadOpen(lane, along, false, seed);
}

function chooseValleyRoad(seed, lane, source, mouth, acrossX) {
  let best = 0.48;
  let selected = null;
  for (let start = Math.ceil(Math.min(source, mouth) + 0.72); start + 1 <= Math.max(source, mouth) - 0.72; start++) {
    if (!baseRoad(start + 0.5, lane, acrossX, seed)) continue;
    // Only replace a highway if traffic can use three sides of an adjacent cell.
    const detour = [-1, 1].some(side =>
      baseRoad(lane + side * 0.5, start, !acrossX, seed) &&
      baseRoad(start + 0.5, lane + side, acrossX, seed) &&
      baseRoad(lane + side * 0.5, start + 1, !acrossX, seed));
    if (!detour) continue;
    const roll = saltedRandom(lane, start, seed, 0x81f4e);
    if (roll <= best) continue;
    best = roll;
    selected = { acrossX, lane, start };
  }
  return selected;
}

function courseGuides(seed, source, mouth, axis, cross, lane, bank, closedRoad) {
  const course = [];
  const run = Math.abs(mouth[axis] - source[axis]);
  const direction = Math.sign(mouth[axis] - source[axis]);
  for (let distance = 0.25; distance < run; distance += 0.25) {
    const along = source[axis] + direction * distance;
    const fromLake = Math.min(1, distance / 0.58);
    const toLake = Math.min(1, (run - distance) / 0.58);
    const meander = bank + 0.055 * (noise(along * 0.93, lane, seed ^ 0x92c0a) - 0.5);
    let across = mix(mix(source[cross], meander, fromLake), mouth[cross], 1 - toLake);
    if (closedRoad && along > closedRoad.start && along < closedRoad.start + 1) {
      // Approach the valley centre between junctions and return to the bank by the next crossing.
      across = mix(across, closedRoad.lane, Math.sin(Math.PI * (along - closedRoad.start)) ** 2);
    }
    course.push(axis === 'u' ? [along, across] : [across, along]);
  }
  return course;
}

// The highway segments the rivers take over, as numeric keys, per seed. Every terrain sample asks.
const closedRoads = new Map();
const closedKey = (acrossX, lane, start) => ((lane + 32768) * 65536 + start + 32768) * 2 + (acrossX ? 1 : 0);
export function riverClosesRoad(u, v, acrossX, seed) {
  let keys = closedRoads.get(seed);
  if (!keys) {
    keys = new Set(riverPlans(seed).filter(river => river.closedRoad)
      .map(({ closedRoad }) => closedKey(closedRoad.acrossX, closedRoad.lane, closedRoad.start)));
    if (closedRoads.size >= 12) closedRoads.clear();
    closedRoads.set(seed, keys);
  }
  if (!keys.size) return false;
  return keys.has(closedKey(acrossX, Math.round(acrossX ? v : u), Math.floor(acrossX ? u : v)));
}

function findCrossings(points, seed, source, mouth, closedRoad, alongU) {
  const crossings = [];
  const along = alongU ? 'u' : 'v';
  const cross = alongU ? 'v' : 'u';
  const southOrEast = mouth[along] > source[along];
  for (const [i, b] of points.entries()) {
    const cell = mosaicCellAt(b.u, b.v, seed);
    if (cell.massif || cell.pass || cell.traverse || (cell.lake && cell.lake !== source && cell.lake !== mouth)) return null;
    const parallel = Math.round(b[cross]);
    if (Math.abs(b[cross] - parallel) < 0.06 && cell.lake !== source && cell.lake !== mouth &&
        !(closedRoad && parallel === closedRoad.lane && Math.floor(b[along]) === closedRoad.start)) return null;
    const a = points[i - 1];
    if (!a) continue;
    const lane = southOrEast ? Math.floor(b[along]) : Math.ceil(b[along]);
    if (southOrEast ? a[along] >= lane : a[along] <= lane) continue;
    const advance = b[along] - a[along];
    const across = mix(a[cross], b[cross], (lane - a[along]) / advance);
    if (!baseRoad(across, lane, !alongU, seed)) continue;
    const clearance = Math.abs(across - Math.round(across));
    const angle = Math.abs(advance) / Math.hypot(b[cross] - a[cross], advance);
    if (clearance < 0.13 || angle < 0.7) return null;
    crossings.push({ acrossX: !alongU, lane, start: Math.floor(across), halfSpan: 53, approach: 100 });
  }
  return crossings.length ? crossings : null;
}

function mountainDrop(v, inlet, profile) {
  const next = profile.findIndex(([at]) => at > v);
  if (next === 0) return 0;
  const [start, low] = profile[next < 0 ? profile.length - 1 : next - 1];
  const [end, high] = next < 0 ? [inlet, 1] : profile[next];
  return mix(low, high, Math.min(1, (v - start) / (end - start)));
}

function buildCourse(seed, { source, mouth, course, crossings, closedRoad = null, alongU = false, profile = null }) {
  const guides = [[source.u, source.v], ...course, [mouth.u, mouth.v]];
  const points = [{ u: source.u, v: source.v, ...worldAtRegion(source.u, source.v, seed), along: 0 }];
  function curve(a, b, c, d, t, monotone = false) {
    if (!monotone) return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * b - 3 * c + d - a)));
    if (t === 1) return c;
    const span = c - b;
    const limit = tangent => Math.max(0, Math.min(1.5 * span, tangent));
    const start = limit(0.5 * (c - a));
    const end = limit(0.5 * (d - b));
    return b + t * (start + t * (3 * span - 2 * start - end + t * (start + end - 2 * span)));
  }
  for (let i = 0; i < guides.length - 1; i++) {
    const a = guides[Math.max(0, i - 1)];
    const b = guides[i];
    const c = guides[i + 1];
    const d = guides[Math.min(guides.length - 1, i + 2)];
    const steps = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) * REGION_SIZE / (profile ? 8 : 14));
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const u = curve(a[0], b[0], c[0], d[0], t);
      // Close waterfall guides must never make the spline double back up the drop.
      const v = curve(a[1], b[1], c[1], d[1], t, Boolean(profile));
      const { x, z } = worldAtRegion(u, v, seed);
      const previous = points.at(-1);
      points.push({ u, v, x, z, along: previous.along + Math.hypot(x - previous.x, z - previous.z) });
    }
  }
  crossings ??= findCrossings(points, seed, source, mouth, closedRoad, alongU);
  if (!crossings) return null;
  const outlet = points.findLast(p => reservoirDistance(p.u, p.v, source, seed) < 0.93).along;
  const mouthEntry = points.find(p => reservoirDistance(p.u, p.v, mouth, seed) < 0.93);
  const inlet = mouthEntry.along;
  const index = new Map();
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
    const gorge = profile ? Math.max(0, Math.min(1, (0.04 - point.v) / 0.37)) : 0;
    let extraWidth = 0;
    let extraDepth = 0;
    for (const fall of profile ? MOUNTAIN_WATERFALLS : []) {
      const plunge = Math.exp(-(((point.v - fall.poolV) / 0.017) ** 2));
      extraWidth += fall.width * plunge;
      extraDepth += fall.depth * plunge;
    }
    const width = (12.5 + 8 * pool + 2.4 * shore) * (1 - 0.37 * gorge) + extraWidth;
    point.leftWidth = width + 3.2 * side;
    point.rightWidth = width - 3.2 * side;
    point.depth = 2.65 + 2.4 * pool + extraDepth;
    point.riffle = (1 - pool) ** 2;
    const fromLake = Math.max(0, Math.min(1, Math.min(point.along - outlet, inlet - point.along) / 85));
    point.flow = fromLake * fromLake * (3 - 2 * fromLake);
  }
  // Divide the drop along the wet reach. The shallower runs fall faster than pools,
  // with exactly the lake level at each end.
  let descent = 0;
  const elevations = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const length = Math.max(0, Math.min(b.along, inlet) - Math.max(a.along, outlet));
    descent += length * (0.70 + 0.30 * (a.riffle + b.riffle));
    elevations.push(descent);
  }
  for (const [i, point] of points.entries()) {
    const drop = profile ? mountainDrop(point.v, mouthEntry.v, profile) : elevations[i] / descent;
    point.level = drop === 1 ? mouth.level : mix(source.level, mouth.level, drop);
  }
  let foam = 0;
  for (const [i, point] of points.entries()) {
    const before = points[Math.max(0, i - 1)];
    const after = points[Math.min(points.length - 1, i + 1)];
    const grade = (before.level - after.level) / (after.along - before.along);
    point.fall = profile ? Math.max(0, Math.min(1, (grade - 0.15) / 0.70)) : 0;
    point.current = point.flow * Math.min(4.1, 0.25 + 4.8 * Math.sqrt(Math.max(0, grade)));
    foam = Math.max(point.fall, foam * Math.exp(-(point.along - before.along) / 30));
    point.foam = foam;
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
  // Keep in each tile only the segments that can be nearest somewhere in it: a segment farther
  // from the whole tile than another is from all of it never wins. The wide valley reach would
  // otherwise leave a long list to search at every sample.
  const segmentDistance = ({ a, dx, dz, squaredLength }, x, z) => {
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / squaredLength));
    return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
  };
  for (const [key, segments] of index) {
    const [tx, tz] = key.split(',').map(Number);
    const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([cx, cz]) => [(tx + cx) * INDEX_SIZE, (tz + cz) * INDEX_SIZE]);
    const centre = [(tx + 0.5) * INDEX_SIZE, (tz + 0.5) * INDEX_SIZE];
    const halfDiagonal = INDEX_SIZE * Math.SQRT1_2;
    // The segment nearest the tile's centre bounds how far the nearest one can be anywhere in it.
    const fromCentre = segments.map(segment => segmentDistance(segment, ...centre));
    const nearest = segments[fromCentre.indexOf(Math.min(...fromCentre))];
    const bound = Math.max(...corners.map(([x, z]) => segmentDistance(nearest, x, z)));
    index.set(key, segments.filter((_, i) => fromCentre[i] - halfDiagonal <= Math.min(bound, CHANNEL_REACH)));
  }
  const bounds = {
    left: Math.min(...points.map(p => p.x)), right: Math.max(...points.map(p => p.x)),
    top: Math.min(...points.map(p => p.z)), bottom: Math.max(...points.map(p => p.z)),
    minU: Math.min(...points.map(p => p.u)), maxU: Math.max(...points.map(p => p.u)),
    minV: Math.min(...points.map(p => p.v)), maxV: Math.max(...points.map(p => p.v)),
  };
  const waterfalls = profile ? MOUNTAIN_WATERFALLS.map(fall => ({
    ...fall,
    lip: points.find(point => point.v >= fall.lipV - 1e-7),
    pool: points.find(point => point.v >= fall.poolV),
  })) : [];
  return { points, bounds, source, mouth, crossings, closedRoad, index, waterfalls, mountain: Boolean(profile) };
}

export function riverAt(x, z, seed, includeCurrent = false) {
  for (const river of riverPlans(seed)) {
    const hit = sampleRiver(river, x, z, includeCurrent);
    if (hit) return hit;
  }
  return null;
}

function sampleRiver(river, x, z, includeCurrent) {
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
    return { currentX: dx * along, currentZ: dz * along };
  }
  return {
    distance, level: mix(a.level, b.level, t),
    halfWidth, depth: mix(a.depth, b.depth, t),
    bar: Math.max(0, bar), flow: mix(a.flow, b.flow, t), mountain: river.mountain,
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
