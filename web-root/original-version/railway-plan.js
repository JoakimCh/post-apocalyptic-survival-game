import { randomAt } from '../shared/terrain-noise.js?v=roadside-4';
import { railPose, railwayIndex } from '../shared/railway-layout.js?v=roadside-4';
import { CHUNK_SIZE, REGION_SIZE, regionAtWorld, terrainAt, worldAtRegion } from '../shared/terrain.js?v=roadside-4';
import { worldCities } from '../shared/world-definition.js?v=roadside-4';

const PLATFORM_HALF = 58;
export const RAIL_MAX_GRADE = 0.025;
const SAMPLE_STEP = 6;
const ROW_STEP = 135;
const SIDE_STEP = 95;
const SIDE_BINS = 18;
const MOVES = [0, -1, 1, -2, 2];
const ROAD_CROSSING_COST = 900;
const JUNCTION_CLEARANCE = 170;
// Up to this height a line runs on a bank; higher, or over a road or water, it goes on a bridge.
const BANK_HEIGHT = 9.5;
// The line keeps a field's width from a road it runs beside, rather than hugging the shoulder.
const roadPenalty = roadDistance => 160 * (1 - Math.max(0, Math.min(1, (roadDistance - 14) / 56)));
const distance = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
const lerp = (a, b, t) => a + (b - a) * t;
const pointFrom = (a, dx, dz) => ({ x: a.x + dx, z: a.z + dz });

function chooseStations(world, sample) {
  const { seed } = world;
  const destinations = stationOrder(world.states.map(state => {
    const city = state.cities[0];
    const reference = city ?? worldAtRegion((state.left + state.right) / 2, (state.top + state.bottom) / 2, seed);
    return { x: reference.x, z: reference.z, state, city };
  }));
  return destinations.map((reference, index) => {
    const { state, city } = reference;
    const incoming = destinations[index - 1] ?? reference;
    const outgoing = destinations[index + 1] ?? reference;
    const approach = Math.max(1, distance(incoming, reference));
    const departure = Math.max(1, distance(reference, outgoing));
    const heading = Math.atan2((reference.z - incoming.z) / approach + (outgoing.z - reference.z) / departure,
      (reference.x - incoming.x) / approach + (outgoing.x - reference.x) / departure);
    const reach = city?.shelf.flat ?? 40;
    // The line reaches the platform straight along its axis, so a platform whose approaches run
    // through a settlement would carry the line across its streets. Count the approach points that
    // fall inside one, and whether the straight run from the neighbouring stations does.
    const settlements = worldCities(world).filter(town => distance(town, reference) < 3500);
    const inside = (p, margin = 40) => settlements.some(town => distance(p, town) < town.shelf.flat + margin);
    // The last 1.5 km of the way in from a neighbouring station, which depends on the platform's place.
    const crossesTown = (from, center) => {
      const length = distance(from, center);
      let count = 0;
      for (let run = 120; run < Math.min(1500, length); run += 120) {
        const t = run / length;
        if (inside({ x: lerp(center.x, from.x, t), z: lerp(center.z, from.z, t) }, 0)) count++;
      }
      return count;
    };
    let best;
    for (const offset of [35, 100, 180, 310, 500, 760, 1050]) {
      if (best && offset * 0.013 > best.score) break;
      for (let i = 0; i < 16; i++) {
        const angle = (i + 0.5) * Math.PI / 8;
        const dx = Math.cos(angle), dz = Math.sin(angle);
        const center = pointFrom(reference, (reach + offset) * dx, (reach + offset) * dz);
        const { u, v } = regionAtWorld(center.x, center.z, seed);
        if (u < state.left || u >= state.right || v < state.top || v >= state.bottom) continue;
        const ground = sample(center);
        if (ground.submerged || ground.roadDistance < 15) continue;
        for (const turn of [0, -0.21, 0.21, -0.42, 0.42, -0.63, 0.63]) {
          const tx = Math.cos(heading + turn), tz = Math.sin(heading + turn);
          const nx = -tz, nz = tx;
          const ends = [-PLATFORM_HALF, PLATFORM_HALF].map(s => pointFrom(center, tx * s, tz * s));
          const terrain = ends.map(sample);
          if (terrain.some(p => p.submerged || p.roadDistance < 13)) continue;
          let roughness = Math.max(...terrain.map(p => Math.abs(p.height - ground.height)));
          let through = 0;
          for (let run = 160; run <= 760; run += 120) {
            for (const way of [-1, 1]) if (inside(pointFrom(center, tx * run * way, tz * run * way))) through++;
          }
          if (incoming !== reference) through += 0.5 * crossesTown(incoming, center);
          if (outgoing !== reference) through += 0.5 * crossesTown(outgoing, center);
          const score = () => offset * 0.013 + roughness * 1.45 + ground.height * 0.012 +
            Math.min(ground.roadDistance, 160) * 0.026 + 11 * Math.abs(turn) + 6 * through;
          if (best && score() >= best.score) continue;
          const accessSide = nx * dx + nz * dz > 0 ? -1 : 1;
          let clear = true;
          for (const run of [-50, -35, -18, 0, 18, 35, 50]) {
            for (const side of [-4, 1, 6, 13]) {
              const g = sample(pointFrom(center, tx * run + nx * side * accessSide, tz * run + nz * side * accessSide));
              if (g.submerged || g.roadDistance < 10 || Math.abs(g.height - ground.height) > 8) clear = false;
              roughness = Math.max(roughness, Math.abs(g.height - ground.height));
            }
          }
          if (clear && (!best || score() < best.score)) {
            best = { ...center, u, v, score: score(), y: ground.height, ends, access: { dx, dz } };
          }
        }
      }
    }
    if (!best) return null;
    return { ...best, id: `${state.id}-station`, stateId: state.id, name: `${city?.name ?? state.name} Station` };
  }).filter(Boolean);
}

// For the five states, check every ordering. Penalize sharp turns at the stations as well as distance.
function stationOrder(stations) {
  let best = [], cost = Infinity;
  function order(path, remaining, length) {
    if (!remaining.length) {
      if (length < cost) { best = path; cost = length; }
      return;
    }
    const last = path.at(-1), before = path.at(-2);
    for (const next of remaining) {
      const step = last ? distance(last, next) : 0;
      const turn = before ? 1 - ((last.x - before.x) * (next.x - last.x) +
        (last.z - before.z) * (next.z - last.z)) / (distance(before, last) * step) : 0;
      order([...path, next], remaining.filter(station => station !== next), length + step + 1250 * turn);
    }
  }
  order([], stations, 0);
  return best;
}

// Each row advances toward the next state. A sideways step and its incoming heading are part
// of the search state, so the route can skirt a spur without zigzagging between good samples.
function corridor(start, finish, sample, towns, exitDirection) {
  const length = distance(start, finish);
  const ux = (finish.x - start.x) / length, uz = (finish.z - start.z) / length;
  const rows = Math.max(2, Math.ceil(length / ROW_STEP));
  const width = 2 * SIDE_BINS + 1;
  const count = width * MOVES.length;
  const id = (side, direction) => (side + SIDE_BINS) * MOVES.length + direction;
  let costs = new Float64Array(count).fill(Infinity);
  costs[id(0, 0)] = 0;
  const back = [];
  const endHeight = sample(finish).height;
  const startHeight = sample(start).height;
  function position(row, side) {
    const along = length * row / rows, across = side * SIDE_STEP;
    return { x: start.x + ux * along - uz * across, z: start.z + uz * along + ux * across };
  }
  for (let row = 1; row <= rows; row++) {
    const next = new Float64Array(count).fill(Infinity);
    const parent = new Int16Array(count).fill(-1);
    back.push(parent);
    const limit = Math.min(SIDE_BINS, 2 * Math.min(row, rows - row));
    for (let side = -limit; side <= limit; side++) {
      const point = position(row, side);
      const land = sample(point);
      const elevation = lerp(startHeight, endHeight, row / rows);
      const settlementPenalty = towns.some(town => distance(point, town) < town.shelf.flat) ? 580 : 0;
      const waterPenalty = land.lake && land.submerged ? 4300 : land.submerged ? 75 : 0;
      const landCost = 2.8 * Math.max(0, land.height - elevation - 8) +
        1.1 * Math.max(0, elevation - land.height - 12) + waterPenalty + settlementPenalty + roadPenalty(land.roadDistance);
      for (const [direction, move] of MOVES.entries()) {
        const prior = side - move;
        if (Math.abs(prior) > SIDE_BINS) continue;
        const from = position(row - 1, prior);
        const ground = sample(from);
        const mid = sample({ x: (from.x + point.x) * 0.5, z: (from.z + point.z) * 0.5 });
        const wet = mid.lake && mid.submerged ? 3300 : mid.submerged ? 65 : 0;
        const grade = Math.max(0, Math.abs(ground.height - land.height) - 7) * 3.4;
        const span = distance(from, point);
        const align = row === 1 ? start.tangent : row === rows ? exitDirection : null;
        const headingCost = align ? 600 * (1 - ((point.x - from.x) * align.x + (point.z - from.z) * align.z) / span) : 0;
        // Each highway crossed costs a long detour's worth, so the line crosses only those it
        // must between two states instead of weaving over the road it follows.
        const crossings = Math.abs(Math.floor(ground.u) - Math.floor(land.u)) + Math.abs(Math.floor(ground.v) - Math.floor(land.v));
        const step = span + landCost + wet + grade + Math.abs(side) * 1.1 + headingCost + ROAD_CROSSING_COST * crossings;
        for (const [preceding, previousMove] of MOVES.entries()) {
          const source = id(prior, preceding);
          const score = costs[source] + step + (move - previousMove) ** 2 * 43;
          const target = id(side, direction);
          if (score < next[target]) { next[target] = score; parent[target] = source; }
        }
      }
    }
    costs = next;
  }
  let target = MOVES.map((move, i) => ({ key: id(0, i), score: costs[id(0, i)] + move ** 2 * 60 }))
    .sort((a, b) => a.score - b.score)[0].key;
  const route = [];
  for (let row = rows; row > 0; row--) {
    route.push(position(row, Math.floor(target / MOVES.length) - SIDE_BINS));
    target = back[row - 1][target];
  }
  return [start, ...route.reverse()];
}

function roundedCourse(controls) {
  const points = [];
  const append = (x, z) => {
    const previous = points.at(-1);
    const along = previous ? Math.hypot(x - previous.x, z - previous.z) : 0;
    if (!previous || along > 0.01) points.push({ x, z, s: (previous?.s ?? 0) + along });
  };
  for (let i = 1; i < controls.length; i++) {
    const a = controls[i - 1], b = controls[i];
    const prev = controls[i - 2] ?? a, next = controls[i + 1] ?? b;
    const length = distance(a, b);
    if (length < 0.01) continue;
    const tangent = (p, q) => length * 0.8 / Math.max(1, distance(p, q));
    const ta = tangent(prev, b), tb = tangent(a, next);
    const count = Math.ceil(length / SAMPLE_STEP);
    for (let j = 0; j < count; j++) {
      const t = j / count, tt = t * t, ttt = tt * t;
      const interpolate = axis => {
        if (a.platform && a.platform === b.platform) return lerp(a[axis], b[axis], t);
        const ma = a.tangent?.[axis] !== undefined ? a.tangent[axis] * length : (b[axis] - prev[axis]) * ta;
        const mb = b.tangent?.[axis] !== undefined ? b.tangent[axis] * length : (next[axis] - a[axis]) * tb;
        return (2 * ttt - 3 * tt + 1) * a[axis] + (ttt - 2 * tt + t) * ma +
          (-2 * ttt + 3 * tt) * b[axis] + (ttt - tt) * mb;
      };
      append(interpolate('x'), interpolate('z'));
      if (a.platform && a.platform === b.platform) points.at(-1).station = a.platform;
    }
  }
  const end = controls.at(-1);
  append(end.x, end.z);
  points.at(-1).station = end.platform;
  // Ease local curvature before measuring the actual ground under the alignment. Platform
  // positions and their straight approaches stay fixed.
  const strength = points.map((p, i) => {
    if (p.station || !i || i === points.length - 1) return 0;
    let weight = 1;
    for (let j = Math.max(0, i - 12); j <= Math.min(points.length - 1, i + 12); j++) {
      if (points[j].station) weight = Math.min(weight, Math.abs(i - j) / 12);
    }
    return weight;
  });
  let smoothed = points;
  for (let pass = 0; pass < 48; pass++) {
    smoothed = smoothed.map((p, i) => {
      if (!strength[i]) return p;
      const a = smoothed[i - 1], b = smoothed[i + 1], weight = strength[i] * 0.27;
      return { ...p, x: p.x + weight * (a.x + b.x - 2 * p.x), z: p.z + weight * (a.z + b.z - 2 * p.z) };
    });
  }
  let s = 0;
  return smoothed.map((p, i) => ({ ...p, s: i ? s += distance(smoothed[i - 1], p) : 0 }));
}

// The search grid is too coarse to hold the line a set distance from a highway, so the smoothed
// course is eased away from any highway closer than ROAD_CLEARANCE, keeping to the side it is on.
// A line that shares a valley with the road then runs along its own side of the floor, as one
// built with care would, and where it must cross a road the push from both sides turns the
// crossing square to the road, clear of the junctions. Platforms and their approaches stay put.
const ROAD_CLEARANCE = 62;
function keepClearOfRoads(points, seed) {
  const strength = points.map((p, i) => {
    if (p.station || !i || i === points.length - 1) return 0;
    let weight = 1;
    for (let j = Math.max(0, i - 30); j <= Math.min(points.length - 1, i + 30); j++) {
      if (points[j].station) weight = Math.min(weight, Math.max(0, Math.abs(i - j) - 6) / 24);
    }
    return weight;
  });
  let course = points.map(p => ({ ...p }));
  for (let pass = 0; pass < 36; pass++) {
    for (const [i, p] of course.entries()) {
      if (!strength[i]) continue;
      const { u, v } = regionAtWorld(p.x, p.z, seed);
      const du = u - Math.round(u), dv = v - Math.round(v);
      const gapU = Math.abs(du) * REGION_SIZE, gapV = Math.abs(dv) * REGION_SIZE;
      // Only where the line runs along the road: a push where it crosses would tear it apart.
      const a = course[i - 1], b = course[i + 1];
      const length = Math.max(0.01, distance(a, b));
      const alongZ = ((b.z - a.z) / length) ** 4, alongX = ((b.x - a.x) / length) ** 4;
      // Ease out by a share of the shortfall: x widens the gap to a line of constant u, z to one of v.
      if (gapU < ROAD_CLEARANCE) p.x += Math.sign(du || 1) * (ROAD_CLEARANCE - gapU) * 0.3 * strength[i] * alongZ;
      if (gapV < ROAD_CLEARANCE) p.z += Math.sign(dv || 1) * (ROAD_CLEARANCE - gapV) * 0.3 * strength[i] * alongX;
    }
    for (let smooth = 0; smooth < 2; smooth++) {
      course = course.map((p, i) => {
        if (!strength[i]) return p;
        const a = course[i - 1], b = course[i + 1], weight = strength[i] * 0.3;
        return { ...p, x: p.x + weight * (a.x + b.x - 2 * p.x), z: p.z + weight * (a.z + b.z - 2 * p.z) };
      });
    }
  }
  // Where the course was stretched, fill in points so the profile still samples every road.
  const filled = [course[0]];
  for (let i = 1; i < course.length; i++) {
    const a = course[i - 1], b = course[i];
    const steps = Math.ceil(distance(a, b) / SAMPLE_STEP);
    for (let k = 1; k < steps; k++) filled.push({ x: lerp(a.x, b.x, k / steps), z: lerp(a.z, b.z, k / steps) });
    filled.push(b);
  }
  let along = 0;
  return filled.map((p, i) => ({ ...p, s: i ? along += distance(filled[i - 1], p) : 0 }));
}

// Whether a road crossing lies near a junction of any kind: grid crossroads, a side road or a
// ramp joining. Round a plain crossing a circle meets the road twice; round a junction three
// or more times.
function nearJunction(center, sample) {
  for (let radius = 40; radius <= JUNCTION_CLEARANCE; radius += 65) {
    const count = Math.ceil(2 * Math.PI * radius / 9);
    let roads = 0;
    let previous = sample(pointFrom(center, radius, 0)).roadDistance < 5.5;
    for (let k = 1; k <= count; k++) {
      const angle = 2 * Math.PI * k / count;
      const onRoad = sample(pointFrom(center, radius * Math.cos(angle), radius * Math.sin(angle))).roadDistance < 5.5;
      if (onRoad && !previous) roads++;
      previous = onRoad;
    }
    if (roads >= 3) return true;
  }
  return false;
}

function setProfile(points, sample, stations) {
  const terrain = points.map(sample);
  const target = points.map((point, i) => {
    const ground = terrain[i];
    const start = Math.max(0, i - 12), end = Math.min(points.length - 1, i + 12);
    const local = [];
    for (let j = start; j <= end; j++) local.push(terrain[j].height);
    local.sort((a, b) => a - b);
    return ground.submerged ? (ground.waterLevel ?? ground.height) + 4.6 : local[Math.floor(local.length * 0.4)];
  });
  const stationsById = new Map(stations.map(station => [station.id, station]));
  // The line's heights under per-point floors and ceilings, within the grade limit, with the
  // station platforms level.
  function solve(required, ceiling) {
    const lower = [...required];
    for (let i = 1; i < points.length; i++) lower[i] = Math.max(lower[i], lower[i - 1] - RAIL_MAX_GRADE * (points[i].s - points[i - 1].s));
    for (let i = points.length - 2; i >= 0; i--) lower[i] = Math.max(lower[i], lower[i + 1] - RAIL_MAX_GRADE * (points[i + 1].s - points[i].s));
    const plateau = new Map();
    for (const [i, point] of points.entries()) {
      if (point.station) plateau.set(point.station, Math.max(plateau.get(point.station) ?? stationsById.get(point.station).y, lower[i]));
    }
    const upper = points.map((point, i) => point.station ? plateau.get(point.station) : ceiling[i]);
    for (const [i, point] of points.entries()) if (point.station) lower[i] = upper[i];
    for (const [i, point] of points.entries()) {
      if (!i) continue;
      const step = RAIL_MAX_GRADE * (point.s - points[i - 1].s);
      lower[i] = Math.max(lower[i], lower[i - 1] - step);
      upper[i] = Math.min(upper[i], upper[i - 1] + step);
    }
    for (let i = points.length - 2; i >= 0; i--) {
      const step = RAIL_MAX_GRADE * (points[i + 1].s - points[i].s);
      lower[i] = Math.max(lower[i], lower[i + 1] - step);
      upper[i] = Math.min(upper[i], upper[i + 1] + step);
    }
    const constrain = (i, y) => Math.max(lower[i], Math.min(upper[i], y));
    // Repeated symmetric smoothing spreads grade changes over several rows, followed by a
    // forward/backward grade bound.
    let heights = target.map((y, i) => constrain(i, y));
    for (let step = 0; step < 16; step++) {
      heights = heights.map((y, i) => i && i < points.length - 1
        ? constrain(i, 0.2 * heights[i - 1] + 0.6 * y + 0.2 * heights[i + 1]) : y);
      for (let i = 1; i < points.length; i++) {
        const limit = RAIL_MAX_GRADE * (points[i].s - points[i - 1].s);
        heights[i] = Math.max(lower[i], heights[i - 1] - limit, Math.min(heights[i - 1] + limit, heights[i]));
      }
      for (let i = points.length - 2; i >= 0; i--) {
        const limit = RAIL_MAX_GRADE * (points[i + 1].s - points[i].s);
        heights[i] = Math.max(lower[i], heights[i + 1] - limit, Math.min(heights[i + 1] + limit, heights[i]));
      }
    }
    return heights;
  }
  const required = terrain.map(g => g.submerged ? (g.waterLevel ?? g.height) + 4.4 : -Infinity);
  const ceiling = points.map(() => Infinity);
  const free = solve(required, ceiling);
  // Then settle each road the line meets. Where the line already runs well above the road it
  // stays up and bridges it, with the road passing underneath untouched. Near the road's level it
  // comes down to cross flush, so the road keeps its own grade instead of being lifted to the
  // track. Far below the road it passes under in a short bore.
  const roads = [];
  for (let i = 0; i < points.length; i++) {
    if (terrain[i].roadDistance >= 9 || terrain[i].submerged) continue;
    let last = i;
    while (last + 1 < points.length && terrain[last + 1].roadDistance < 9 && !terrain[last + 1].submerged) last++;
    let above = -Infinity, below = Infinity, top = -Infinity;
    for (let j = i; j <= last; j++) {
      const rise = free[j] - terrain[j].height;
      above = Math.max(above, rise);
      below = Math.min(below, rise);
      top = Math.max(top, terrain[j].height);
    }
    // A level crossing beside a junction would leave drivers waiting for trains in the middle
    // of the junction, so there the line is carried over the road on a bank, as a planned line is.
    const street = terrain.slice(i, last + 1).some(ground => ground.street);
    const lift = above > 2.5 || (!street && below > -5.8 && nearJunction(points[(i + last) >> 1], sample));
    roads.push({ first: i, last, top, lift, flush: !lift && below > -5.8 });
    i = last;
  }
  const baseTarget = [...target];
  let heights = free;
  for (let round = 0; round < 4; round++) {
    const floor = [...required], cap = [...ceiling];
    for (const road of roads) {
      for (let j = road.first; j <= road.last; j++) {
        if (points[j].station) continue;
        target[j] = baseTarget[j];
        if (road.lift) floor[j] = Math.max(floor[j], road.top + 6.8);
        else if (road.flush) {
          floor[j] = Math.max(floor[j], terrain[j].height - 0.15);
          cap[j] = terrain[j].height + 0.15;
          target[j] = terrain[j].height;
        }
      }
    }
    heights = solve(floor, cap);
    // A crossing the grade limit could not bring down to the road, because a bridge or a river
    // nearby holds the line up, is bridged too rather than lifting the road to the track.
    let changed = false;
    for (const road of roads) {
      if (!road.flush) continue;
      let rise = -Infinity;
      for (let j = road.first; j <= road.last; j++) rise = Math.max(rise, heights[j] - terrain[j].height);
      if (rise > 1) {
        road.flush = false;
        road.lift = true;
        changed = true;
      }
    }
    if (!changed) break;
  }
  for (const [i, point] of points.entries()) {
    const ground = terrain[i];
    point.y = heights[i];
    const cut = ground.height - point.y;
    point.crossing = ground.roadDistance < 5.6 && !ground.submerged && cut < 5.8 && cut > -4.6;
    point.wet = ground.submerged;
    const rise = point.y - ground.height;
    point.bridge = !point.crossing && !point.station &&
      (ground.submerged || rise > BANK_HEIGHT || (rise > 4.6 && ground.roadDistance < 14));
  }
  // A span shorter than a girder over dry, open ground would be a stub of bridge sitting on its
  // own bank: build the bank through instead.
  for (let i = 0; i < points.length; i++) {
    if (!points[i].bridge) continue;
    let last = i;
    while (last + 1 < points.length && points[last + 1].bridge) last++;
    const needed = terrain.slice(i, last + 1).some(ground => ground.submerged || ground.roadDistance < 14);
    if (!needed && points[last].s - points[i].s < 30) for (let j = i; j <= last; j++) points[j].bridge = false;
    i = last;
  }
  // Keep wet spans supported at both ends, including narrow rivers between samples.
  for (const [i, ground] of terrain.entries()) {
    if (ground.submerged) for (let j = Math.max(0, i - 2); j <= Math.min(points.length - 1, i + 2); j++) points[j].bridge = true;
  }
  const tunnels = [];
  for (let i = 1; i < points.length - 1; i++) {
    const cover = j => terrain[j].height - points[j].y;
    if (cover(i) < 8 || points[i].station || points[i].bridge) continue;
    const start = i;
    while (i < points.length - 1 && cover(i) >= 8 &&
           !points[i].station && !points[i].bridge) i++;
    const end = i - 1;
    const coversRoad = terrain.slice(start, end + 1).some(ground => ground.roadDistance < 6);
    if (points[end].s - points[start].s < (coversRoad ? 34 : 86)) continue;
    // Under a low, broad rise a railway is dug as an open cutting. A tunnel needs a real hill
    // over it, or its portal stands alone on the plain.
    let deepest = 0;
    for (let j = start; j <= end; j++) deepest = Math.max(deepest, cover(j));
    if (!coversRoad && deepest < 18) continue;
    tunnels.push({ start: points[start].s, end: points[end].s, first: start, last: end });
  }
  for (let i = 0; i < terrain.length; i++) {
    const road = terrain[i];
    if (road.roadDistance >= 4.5 || road.height - points[i].y < 5.8 || points[i].bridge || points[i].station) continue;
    if (tunnels.some(tunnel => points[i].s > tunnel.start + 16 && points[i].s < tunnel.end - 16)) continue;
    let first = i, last = i;
    while (first > 0 && points[i].s - points[first].s < 20) first--;
    while (last < points.length - 1 && points[last].s - points[i].s < 20) last++;
    tunnels.push({ start: points[first].s, end: points[last].s, first, last });
  }
  tunnels.sort((a, b) => a.start - b.start);
  const merged = [];
  for (const tunnel of tunnels) {
    const previous = merged.at(-1);
    if (previous && tunnel.start < previous.end + 18) {
      previous.end = Math.max(previous.end, tunnel.end);
      previous.last = Math.max(previous.last, tunnel.last);
    } else merged.push(tunnel);
  }
  for (const tunnel of merged) {
    const { first: start, last: end } = tunnel;
    for (let k = Math.max(0, start - 3); k <= Math.min(points.length - 1, end + 3); k++) {
      points[k].bore = tunnel;
      if (k >= start && k <= end) points[k].crossing = false;
    }
  }
  for (const [i, point] of points.entries()) {
    // Blend into the crossing over the approaches and avoid imposing a rail grade on parallel roads.
    let distanceToCrossing = Infinity;
    for (let j = Math.max(0, i - 7); j <= Math.min(points.length - 1, i + 7); j++) {
      if (points[j].crossing) distanceToCrossing = Math.min(distanceToCrossing, Math.abs(points[j].s - point.s));
    }
    point.crossingBlend = Math.max(0, 1 - distanceToCrossing / 32);
    const a = points[Math.max(0, i - 2)], b = points[Math.min(points.length - 1, i + 2)];
    const dx = point.x - a.x, dz = point.z - a.z, ex = b.x - point.x, ez = b.z - point.z;
    const angle = Math.abs(Math.atan2(dx * ez - dz * ex, dx * ex + dz * ez));
    const radius = (b.s - a.s) / 2 / Math.max(0.0001, angle);
    point.speedLimit = Math.max(7, Math.min(24, Math.sqrt(0.8 * radius), point.bore ? 20 : 24));
  }
  for (const station of stations) {
    const at = points.filter(point => point.station === station.id);
    const middle = at[Math.floor(at.length / 2)];
    station.s = middle.s;
    station.x = middle.x;
    station.z = middle.z;
    station.y = middle.y;
    station.yaw = Math.atan2(at.at(-1).x - at[0].x, at.at(-1).z - at[0].z);
  }
  return merged;
}

function railwayBridges(seed, points, sample) {
  const spans = [];
  for (let i = 0; i < points.length; i++) {
    if (!points[i].bridge) continue;
    const first = i;
    let wet = false, crossesRoad = false;
    while (points[i + 1]?.bridge) i++;
    const a = points[first], b = points[i];
    const length = b.s - a.s;
    if (length < 5) continue;
    for (let j = first; j <= i; j++) {
      wet ||= points[j].wet;
      crossesRoad ||= sample(points[j]).roadDistance < 12;
    }
    const middle = railPose(points, (a.s + b.s) / 2);
    const roll = randomAt(Math.round(middle.x), Math.round(middle.z), seed ^ 0x14af31);
    const straight = distance(a, b) / length >= 0.995;
    const high = middle.y - sample(middle).height > 6.2;
    let style = 'girder';
    if (straight && length >= 33 && length <= 138 && (wet || roll < 0.30)) style = 'truss';
    else if (!crossesRoad && length >= 42 && high && roll < 0.72) style = 'arch';
    spans.push({ start: a.s, end: b.s, style });
  }
  return spans;
}

function streetHeading(center, sample) {
  const count = 48, radius = 13;
  const onRoad = Array.from({ length: count }, (_, k) => {
    const angle = 2 * Math.PI * k / count;
    return sample(pointFrom(center, radius * Math.sin(angle), radius * Math.cos(angle))).roadDistance < 3;
  });
  const start = onRoad.findIndex((road, k) => road && !onRoad[(k + count - 1) % count]);
  if (start < 0) return null;
  let end = start;
  while (onRoad[(end + 1) % count] && end - start < count) end++;
  return 2 * Math.PI * ((start + end) / 2) / count;
}

export function planRailway(world) {
  const { seed } = world;
  const sampled = new Map();
  // Keyed to the centimetre by a number: the line samples tens of thousands of points.
  const sample = ({ x, z }) => {
    const key = (Math.round(x * 100) + 4e6) * 8e6 + Math.round(z * 100) + 4e6;
    let ground = sampled.get(key);
    if (!ground) sampled.set(key, ground = terrainAt(x, z, seed, world));
    return ground;
  };
  const stations = chooseStations(world, sample);
  if (stations.length < 2) return null;
  const controls = [];
  const towns = worldCities(world);
  for (const [i, station] of stations.entries()) {
    const previous = stations[i - 1], next = stations[i + 1];
    const incoming = previous ?? station, outgoing = next ?? station;
    const ends = [...station.ends];
    if ((ends[1].x - ends[0].x) * (outgoing.x - incoming.x) +
        (ends[1].z - ends[0].z) * (outgoing.z - incoming.z) < 0) ends.reverse();
    const tangent = { x: (ends[1].x - ends[0].x) / (2 * PLATFORM_HALF),
      z: (ends[1].z - ends[0].z) / (2 * PLATFORM_HALF) };
    const enter = pointFrom(ends[0], -tangent.x * 150, -tangent.z * 150);
    const exit = pointFrom(ends[1], tangent.x * 150, tangent.z * 150);
    if (i) controls.push(...corridor(controls.at(-1), enter, sample, towns, tangent).slice(1));
    if (i) controls.at(-1).tangent = tangent;
    controls.push(...ends.map(end => ({ ...end, platform: station.id, tangent })));
    if (next) controls.push({ ...exit, tangent });
  }
  const points = keepClearOfRoads(roundedCourse(controls), seed);
  const tunnels = setProfile(points, sample, stations);
  for (const point of points) Object.assign(point, regionAtWorld(point.x, point.z, seed));
  const portalTiles = new Set();
  for (const point of points) {
    if (!point.bore || Math.min(Math.abs(point.s - point.bore.start), Math.abs(point.s - point.bore.end)) > 28) continue;
    for (const dx of [-22, 22]) for (const dz of [-22, 22]) {
      portalTiles.add(`${Math.floor((point.x + dx) / CHUNK_SIZE)},${Math.floor((point.z + dz) / CHUNK_SIZE)}`);
    }
  }
  const crossings = [];
  for (let i = 0; i < points.length; i++) {
    if (!points[i].crossing) continue;
    let best = points[i], land = sample(best);
    while (points[i + 1]?.crossing) {
      const next = points[++i], ground = sample(next);
      if (ground.roadDistance < land.roadDistance) { best = next; land = ground; }
    }
    if (land.roadDistance > 3.1) continue;
    if (land.street) {
      // Town streets do not follow the highway grid: find the street's direction from where it
      // leaves a small circle round the crossing.
      const yaw = streetHeading(best, sample);
      if (yaw !== null) crossings.push({ x: best.x, z: best.z, yaw, street: true });
      continue;
    }
    if (!land.openU && !land.openV) continue;
    const { u, v, openU, openV } = land;
    const acrossX = openV && (!openU || Math.abs(v - Math.round(v)) < Math.abs(u - Math.round(u)));
    const du = acrossX ? 12 / REGION_SIZE : 0, dv = acrossX ? 0 : 12 / REGION_SIZE;
    const center = worldAtRegion(acrossX ? u : Math.round(u), acrossX ? Math.round(v) : v, seed);
    const ahead = worldAtRegion((acrossX ? u : Math.round(u)) + du, (acrossX ? Math.round(v) : v) + dv, seed);
    crossings.push({ ...center, yaw: Math.atan2(ahead.x - center.x, ahead.z - center.z) });
  }
  const bridges = railwayBridges(seed, points, sample);
  return { stations, points, tunnels, crossings, bridges, portalTiles, tiles: railwayIndex(points), length: points.at(-1).s };
}
