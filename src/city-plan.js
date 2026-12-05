import { mosaicRoadOpen } from './mosaic-layout.js?v=procedural-1';
import { REGION_SIZE, regionAtWorld, worldAtRegion } from './region-warp.js?v=procedural-1';
import { randomAt } from './terrain-noise.js?v=procedural-1';

// Each city's profile (the variables in docs/city-plan.md) and its street plan, rolled from the seed.
// Worker-safe: no three.js, and no terrain import (terrain.js reads the city sites).
//
// The city is placed in region space, where its Mosaic cell is CELL wide and the highways run
// along the cell edges. Its streets are straight in world metres, laid out in the city's own frame:
// `a` and `b` axes turned by `rotation` from world x and z, so a town lines up with its highway.
// Spokes run straight from the town to each connected highway, which winds in the world.

export const CELL = REGION_SIZE;
const SIZES = {
  hamlet: { extent: 60, blocks: [40, 60], height: [1, 2], density: [0.3, 0.6] },
  town: { extent: 120, blocks: [60, 90], height: [2, 3], density: [0.45, 0.8] },
  city: { extent: 210, blocks: [70, 115], height: [3, 6], density: [0.6, 0.95] },
};
export const STREET_WIDTH = { spoke: 8.4, street: 7, main: 8.4, avenue: 14 };
// The four highways around the cell. A spoke leaves each one heading `inward`.
const EDGES = [
  { name: 'west', axis: 'a', at: 0, inward: 1 },
  { name: 'east', axis: 'a', at: CELL, inward: -1 },
  { name: 'north', axis: 'b', at: 0, inward: 1 },
  { name: 'south', axis: 'b', at: CELL, inward: -1 },
];
const LANDMARKS = {
  hamlet: ['water tower', 'mine headframe', 'radio mast', null, null],
  town: ['church', 'water tower', 'grain elevator', 'rail depot', null],
  city: ['stadium', 'radio mast', 'rail depot', 'grain elevator', 'church'],
};

function edgeOpen(edge, cellU, cellV, seed) {
  return edge.axis === 'a'
    ? mosaicRoadOpen(cellU + edge.at / CELL, cellV + 0.5, false, seed)
    : mosaicRoadOpen(cellU + 0.5, cellV + edge.at / CELL, true, seed);
}

function weighted(roll, entries) {
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let left = roll * total;
  for (const [value, weight] of entries) {
    left -= weight;
    if (left < 0) return value;
  }
  return entries.at(-1)[0];
}

function normalise(weights) {
  const total = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
  return Object.fromEntries(Object.entries(weights).map(([key, weight]) => [key, weight / total]));
}

// `overrides` fixes any profile value by hand.
export function planCity(seed, cellU, cellV, overrides = {}) {
  const roll = key => randomAt(cellU * 131 + key, cellV, seed ^ 0x3c17a);
  const between = (key, [low, high]) => low + (high - low) * roll(key);
  const size = overrides.size ?? weighted(roll(1), [['hamlet', 0.35], ['town', 0.4], ['city', 0.25]]);
  const shape = SIZES[size];
  const open = EDGES.filter(edge => edgeOpen(edge, cellU, cellV, seed));
  const edges = [...open].sort((p, q) => roll(10 + EDGES.indexOf(p)) - roll(10 + EDGES.indexOf(q)));
  const wanted = size === 'hamlet' ? 1 : size === 'town' ? (roll(2) < 0.6 ? 1 : 2)
    : weighted(roll(2), [[2, 0.3], [3, 0.4], [4, 0.3]]);
  const connections = (overrides.connections ?? edges.slice(0, Math.max(1, wanted)).map(edge => edge.name))
    .filter(name => open.some(edge => edge.name === name));
  const main = EDGES.find(edge => edge.name === connections[0]);

  const layout = overrides.layout ?? (size === 'hamlet' ? 'main street'
    : size === 'town' ? weighted(roll(3), [['main street', 0.55], ['crossroads', 0.45]])
      : weighted(roll(3), [['grid', 0.45], ['crossroads', 0.2], ['organic', 0.35]]));
  // A hamlet's main street either leads straight in from the highway or runs beside it.
  const alongHighway = layout === 'main street' && size === 'hamlet' && roll(4) < 0.4;
  const extent = shape.extent;
  const blockSize = Math.round(between(5, layout === 'organic' ? [50, 80] : shape.blocks));

  // Small places hug their highway, turned to follow it; cities keep the middle of the cell.
  let centre;
  let rotation;
  if (size !== 'city' && main) {
    const lateral = (300 + roll(8) * (CELL - 600)) / CELL;
    const offset = alongHighway ? 45 + roll(9) * 30 : extent + 28 + roll(9) * (size === 'hamlet' ? 40 : 30);
    const on = (t) => main.axis === 'a'
      ? worldAtRegion(cellU + main.at / CELL, cellV + t, seed)
      : worldAtRegion(cellU + t, cellV + main.at / CELL, seed);
    const before = on(lateral - 0.01);
    const after = on(lateral + 0.01);
    const dx = after.x - before.x;
    const dz = after.z - before.z;
    // The highway runs along the town's b axis (west or east edge) or its a axis (north or south).
    rotation = main.axis === 'a' ? Math.atan2(-dx, dz) : Math.atan2(dz, dx);
    const highway = on(lateral);
    const frame = axes(rotation);
    const normal = main.axis === 'a' ? frame.a : frame.b;
    centre = { x: highway.x + normal.x * main.inward * offset, z: highway.z + normal.z * main.inward * offset };
  } else {
    centre = worldAtRegion(cellU + 0.5 + (roll(6) - 0.5) * 0.05, cellV + 0.5 + (roll(7) - 0.5) * 0.05, seed);
    rotation = overrides.rotation ?? (roll(23) - 0.5) * 0.3;
  }

  const lanes = size === 'city' && roll(20) < 0.5 ? 4 : 2;
  const mainStreet = {
    lanes, width: lanes === 4 ? STREET_WIDTH.avenue : STREET_WIDTH.main,
    sidewalks: size !== 'hamlet' || roll(21) < 0.3,
    median: lanes === 4 && roll(22) < 0.4,
  };
  const profile = rollProfile(roll, between, size, { layout, connections, blockSize, mainStreet,
    // Most cities keep the shape of the land; some level a broad shelf for themselves.
    ground: roll(24) < 0.3 ? 'levelled' : 'natural' }, overrides);
  const local = overrides.layout === 'gallery'
    ? [line('a', 0, -75, 75, 'main', 10)]
    : layoutStreets({ layout, extent, blockSize, alongHighway, main, mainStreet, roll });
  const frame = axes(rotation);
  const toWorld = (a, b) => ({ x: centre.x + frame.a.x * a + frame.b.x * b, z: centre.z + frame.a.z * a + frame.b.z * b });
  const streets = local.map(({ kind, a0, b0, a1, b1, width }) => {
    const start = toWorld(a0, b0);
    const end = toWorld(a1, b1);
    return { kind, width, lined: kind !== 'street', x0: start.x, z0: start.z, x1: end.x, z1: end.z };
  });
  // A spoke that would leave the cell through another side before reaching its highway is dropped.
  for (const name of [...connections]) {
    const road = spoke(EDGES.find(edge => edge.name === name), local, toWorld, frame, seed, cellU, cellV);
    if (road) streets.push(road);
    else connections.splice(connections.indexOf(name), 1);
  }
  markCrossings(streets);
  // The flattened shelf, in metres: level out to `flat` from the centre, back to the land by `edge`.
  const reach = Math.max(...local.flatMap(({ a0, b0, a1, b1 }) => [Math.hypot(a0, b0), Math.hypot(a1, b1)]));
  const entry = streets.find(street => street.kind === 'spoke');
  const region = regionAtWorld(centre.x, centre.z, seed);
  // A levelled shelf must stay clear of the highways round the cell; where the streets reach too
  // far for that, the city keeps the shape of the land.
  const room = Math.min(region.u - cellU, cellU + 1 - region.u, region.v - cellV, cellV + 1 - region.v) * REGION_SIZE;
  if (profile.ground === 'levelled' && !overrides.ground && room <= reach + 220) profile.ground = 'natural';
  return {
    profile, streets, x: centre.x, z: centre.z, rotation,
    // Where the main road meets its highway, in world metres.
    junction: entry && { x: entry.x1, z: entry.z1 },
    centre: { u: region.u, v: region.v },
    shelf: { flat: reach + 30, edge: reach + 190 },
  };
}

// The variables of docs/city-plan.md that do not depend on the street layout. `plan` holds the
// layout values (layout, connections, block size, main street, ground).
function rollProfile(roll, between, size, plan, overrides) {
  const shape = SIZES[size];
  const settled = overrides.settled ?? weighted(roll(30), [['abandoned', 0.55], ['squatters', 0.2], ['rebuilding', 0.25]]);
  const rebuilding = settled === 'rebuilding';
  const law = overrides.law ?? (rebuilding ? (roll(31) < 0.75 ? "sheriff's post" : 'none')
    : roll(31) < { hamlet: 0.1, town: 0.5, city: 0.9 }[size] * (settled === 'squatters' ? 0.6 : 1) ? 'ruined station' : 'none');
  const services = [];
  if (rebuilding) {
    if (law === "sheriff's post") services.push('sheriff');
    services.push('trading post', 'water store');
    if (size !== 'hamlet' || roll(32) < 0.5) services.push('clinic');
    if (size !== 'hamlet') services.push('town hall');
  } else if (settled === 'squatters' && roll(33) < 0.4) services.push('trading post');
  const age = roll(40);
  return {
    size, ...plan,
    density: between(41, shape.density),
    height: Math.round(between(42, [shape.height[0] - 0.49, shape.height[1] + 0.49])),
    districts: normalise({
      residential: 0.3 + roll(43) * 0.5,
      commercial: 0.2 + roll(44) * 0.4,
      industrial: (size === 'hamlet' ? 0.05 : 0.15) + roll(45) * 0.35,
      civic: (size === 'city' ? 0.12 : 0.05) + roll(46) * 0.15,
      roadside: (size === 'hamlet' ? 0.5 : size === 'town' ? 0.2 : 0.05) + roll(47) * 0.2,
    }),
    // Older places lean to brick and timber, newer ones to concrete.
    style: normalise({
      brick: 0.1 + age * 0.6 * roll(48),
      concrete: 0.1 + (1 - age) * 0.8 * roll(49) + (size === 'city' ? 0.3 : 0),
      timber: 0.05 + age * 0.5 * roll(50) + (size === 'hamlet' ? 0.25 : 0),
      adobe: 0.05 + 0.5 * roll(51),
    }),
    settled,
    condition: between(52, rebuilding ? [0.25, 0.6] : settled === 'squatters' ? [0.45, 0.85] : [0.55, 1]),
    sand: between(53, [0, 1]) ** (size === 'city' ? 1.3 : 0.8),
    greenery: Math.min(1, roll(54) + (rebuilding ? 0.2 : 0)),
    landmark: overrides.landmark !== undefined ? overrides.landmark
      : LANDMARKS[size][Math.floor(roll(55) * LANDMARKS[size].length)],
    power: rebuilding ? between(56, [0.3, 0.8]) : settled === 'squatters' ? between(56, [0, 0.2]) : roll(56) < 0.1 ? 0.05 : 0,
    law, services,
    ...overrides,
  };
}

function axes(rotation) {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  return { a: { x: cos, z: sin }, b: { x: -sin, z: cos } };
}

function street(kind, a0, b0, a1, b1, width = STREET_WIDTH[kind]) {
  return { kind, a0: Math.min(a0, a1), b0: Math.min(b0, b1), a1: Math.max(a0, a1), b1: Math.max(b0, b1), width };
}

// A street along `axis` at `at`, from `from` to `to` on that axis.
function line(axis, at, from, to, kind, width) {
  return axis === 'a' ? street(kind, from, at, to, at, width) : street(kind, at, from, at, to, width);
}

function layoutStreets({ layout, extent, blockSize, alongHighway, main, mainStreet, roll }) {
  const streets = [];
  const across = main?.axis ?? 'a';
  const other = across === 'a' ? 'b' : 'a';
  const own = () => 0;
  if (layout === 'main street') {
    // The main street runs straight in from the main highway, or beside it for some hamlets.
    const axis = alongHighway ? other : across;
    const side = axis === 'a' ? 'b' : 'a';
    streets.push(line(axis, own(side), own(axis) - extent, own(axis) + extent, 'main', mainStreet.width));
    const count = Math.floor(extent / blockSize);
    for (let k = -count; k <= count; k++) {
      if (k === 0 && count > 0) continue;
      const at = own(axis) + k * blockSize;
      const reachNear = blockSize * (0.4 + 0.6 * roll(60 + k));
      const reachFar = blockSize * (0.4 + 0.6 * roll(70 + k));
      // Streets beside the highway only reach away from it.
      const near = alongHighway ? 0 : reachNear;
      const sign = alongHighway ? main.inward : 1;
      streets.push(line(side, at, own(side) - near * sign, own(side) + reachFar * sign, 'street'));
    }
  } else if (layout === 'crossroads') {
    for (const axis of ['a', 'b']) {
      const side = axis === 'a' ? 'b' : 'a';
      streets.push(line(axis, own(side), own(axis) - extent, own(axis) + extent, 'main', mainStreet.width));
      for (const sign of [-1, 1]) {
        const at = own(side) + sign * blockSize;
        streets.push(line(axis, at, own(axis) - extent * (0.5 + 0.3 * roll(80 + sign)), own(axis) + extent * (0.5 + 0.3 * roll(82 + sign)), 'street'));
      }
    }
  } else {
    // A grid, or for an old town, a grid with uneven blocks and ragged ends.
    const organic = layout === 'organic';
    const count = Math.max(1, Math.round(extent / blockSize));
    const span = count * blockSize;
    for (const axis of ['a', 'b']) {
      const side = axis === 'a' ? 'b' : 'a';
      for (let k = -count; k <= count; k++) {
        const salt = 100 + (axis === 'a' ? 0 : 50) + k + count;
        // Inner streets wander a little either way; the outermost only inward, so every street
        // still crosses them. Only the outermost streets stop short, leaving ragged edges.
        const outer = Math.abs(k) === count;
        let shift = organic && k !== 0 ? (roll(salt) - 0.5) * 0.4 * blockSize : 0;
        if (outer) shift = -Math.sign(k) * Math.abs(shift);
        const start = organic && outer ? roll(salt + 20) * blockSize * 0.9 : 0;
        const end = organic && outer ? roll(salt + 40) * blockSize * 0.9 : 0;
        streets.push(line(axis, own(side) + k * blockSize + shift, own(axis) - span + start, own(axis) + span - end,
          k === 0 ? 'main' : 'street', k === 0 ? mainStreet.width : undefined));
      }
    }
  }
  return streets;
}

// The road from a highway into town. It leaves the town along the street nearest the centre that
// runs towards that highway, from the first street it meets on that side, and heads straight out
// until it reaches the highway.
function spoke(edge, local, toWorld, frame, seed, cellU, cellV) {
  const axis = edge.axis;
  const side = axis === 'a' ? 'b' : 'a';
  const isParallel = s => (axis === 'a' ? s.b0 === s.b1 : s.a0 === s.a1);
  const lineAt = s => (axis === 'a' ? s.b0 : s.a0);
  const parallel = local.filter(isParallel);
  const at = parallel.length
    ? lineAt(parallel.reduce((best, s) => Math.abs(lineAt(s)) < Math.abs(lineAt(best)) ? s : best))
    : 0;
  // The town's nearest street on the highway's side, along this line.
  let inner = edge.inward > 0 ? Infinity : -Infinity;
  for (const s of local) {
    const lo = axis === 'a' ? s.b0 : s.a0;
    const hi = axis === 'a' ? s.b1 : s.a1;
    if (at < lo - 0.01 || at > hi + 0.01) continue;
    const near = axis === 'a' ? (edge.inward > 0 ? s.a0 : s.a1) : (edge.inward > 0 ? s.b0 : s.b1);
    inner = edge.inward > 0 ? Math.min(inner, near) : Math.max(inner, near);
  }
  if (!Number.isFinite(inner)) inner = 0;
  const start = axis === 'a' ? toWorld(inner, at) : toWorld(at, inner);
  // Head out towards the highway until the region coordinate crosses the cell edge.
  const direction = axis === 'a' ? frame.a : frame.b;
  const sign = -edge.inward;
  const target = (axis === 'a' ? cellU : cellV) + edge.at / CELL;
  const past = distance => {
    const { u, v } = regionAtWorld(start.x + direction.x * sign * distance, start.z + direction.z * sign * distance, seed);
    return ((axis === 'a' ? u : v) - target) * -edge.inward >= 0;
  };
  let low = 0;
  let high = 4;
  while (!past(high) && high < 2 * CELL) high += 4;
  for (let i = 0; i < 14; i++) {
    const middle = (low + high) / 2;
    if (past(middle)) high = middle;
    else low = middle;
  }
  for (let distance = 0; distance < high - 12; distance += 8) {
    const { u, v } = regionAtWorld(start.x + direction.x * sign * distance, start.z + direction.z * sign * distance, seed);
    if (u < cellU || u > cellU + 1 || v < cellV || v > cellV + 1) return null;
  }
  return {
    kind: 'spoke', width: STREET_WIDTH.spoke, lined: true,
    x0: start.x, z0: start.z, x1: start.x + direction.x * sign * high, z1: start.z + direction.z * sign * high,
  };
}

// For each street, where other streets meet or cross it: `along` from its start, and the other
// street's half width. The road shader keeps paint and damage out of these junctions.
function markCrossings(streets) {
  for (const s of streets) s.crossings = [];
  for (const [i, p] of streets.entries()) {
    for (const q of streets.slice(i + 1)) {
      // Pieces of one bending street meet end to end: not a junction.
      if (p.chain && p.chain === q.chain) continue;
      const hit = meeting(p, q);
      if (!hit) continue;
      p.crossings.push({ along: hit.alongP, half: q.width / 2 });
      q.crossings.push({ along: hit.alongQ, half: p.width / 2 });
    }
  }
}

// Where two street centre lines cross or one ends on the other (within half a metre).
export function meeting(p, q, tolerance = 0.5) {
  const px = p.x1 - p.x0;
  const pz = p.z1 - p.z0;
  const qx = q.x1 - q.x0;
  const qz = q.z1 - q.z0;
  const lp = Math.hypot(px, pz);
  const lq = Math.hypot(qx, qz);
  const denominator = px * qz - pz * qx;
  if (Math.abs(denominator) < 1e-9 * lp * lq) {
    // Parallel: they meet only where one ends on the other, along the same line.
    for (const [x, z, along] of [[p.x0, p.z0, 0], [p.x1, p.z1, lp]]) {
      const hit = pointToStreet(x, z, q);
      if (hit.distance < tolerance) return { alongP: along, alongQ: Math.min(lq, Math.max(0, hit.along)) };
    }
    for (const [x, z, along] of [[q.x0, q.z0, 0], [q.x1, q.z1, lq]]) {
      const hit = pointToStreet(x, z, p);
      if (hit.distance < tolerance) return { alongP: Math.min(lp, Math.max(0, hit.along)), alongQ: along };
    }
    return null;
  }
  const t = ((q.x0 - p.x0) * qz - (q.z0 - p.z0) * qx) / denominator;
  const w = ((q.x0 - p.x0) * pz - (q.z0 - p.z0) * px) / denominator;
  const slackP = tolerance / lp;
  const slackQ = tolerance / lq;
  if (t < -slackP || t > 1 + slackP || w < -slackQ || w > 1 + slackQ) return null;
  return { alongP: Math.min(lp, Math.max(0, t * lp)), alongQ: Math.min(lq, Math.max(0, w * lq)) };
}

// Distance from a point to a street's centre line, the point's position along it from its start,
// and its signed offset across it (positive to the street's right, looking from start to end).
export function pointToStreet(x, z, street) {
  const dx = street.x1 - street.x0;
  const dz = street.z1 - street.z0;
  const length = Math.hypot(dx, dz) || 1;
  const ux = dx / length;
  const uz = dz / length;
  const rx = x - street.x0;
  const rz = z - street.z0;
  const along = rx * ux + rz * uz;
  const across = rx * -uz + rz * ux;
  const beyond = along < 0 ? -along : along > length ? along - length : 0;
  return { distance: Math.hypot(beyond, across), along, across, length };
}

// A town on the highways rather than in a cell of its own: `site.kind` is 'junction' (where two
// highways cross, at the corner of four cells, `u` and `v` whole numbers) or 'roadside' (on one
// highway, `acrossX` true for a highway at constant v). The highway is the main street and every
// side street crosses it, so the town lies on both sides. Streets are straight in world metres
// and start square to the highway where they join it.
export function planTown(seed, site, overrides = {}) {
  const key = Math.round(site.u * 97) * 131 + Math.round(site.v * 89);
  const roll = k => randomAt(key + k, 17, seed ^ 0x51d0b);
  const between = (k, [low, high]) => low + (high - low) * roll(k);
  const junction = site.kind === 'junction';
  const size = overrides.size ?? (roll(1) < (junction ? 0.6 : 0.35) ? 'town' : 'hamlet');
  const extent = SIZES[size].extent;
  const blockSize = Math.round(between(5, SIZES[size].blocks));
  const centre = worldAtRegion(site.u, site.v, seed);
  const along = (acrossX, t) => acrossX ? worldAtRegion(t, site.v, seed) : worldAtRegion(site.u, t, seed);

  // Each arm leaves the centre along one open highway. A roadside town has two, a junction three or four.
  const arms = [];
  const directions = junction ? [[true, 1], [true, -1], [false, 1], [false, -1]] : [[site.acrossX, 1], [site.acrossX, -1]];
  for (const [acrossX, sign] of directions) {
    if (junction && !mosaicRoadOpen(site.u + (acrossX ? sign / 2 : 0), site.v + (acrossX ? 0 : sign / 2), acrossX, seed)) continue;
    const t0 = acrossX ? site.u : site.v;
    const probe = along(acrossX, t0 + sign * 0.01);
    const metres = Math.hypot(probe.x - centre.x, probe.z - centre.z) / 0.01;
    // A point `s` metres out along the arm, with the highway's outward direction there.
    const at = s => {
      const t = t0 + sign * s / metres;
      const p = along(acrossX, t);
      const back = along(acrossX, t - sign * 0.001);
      const ahead = along(acrossX, t + sign * 0.001);
      const length = Math.hypot(ahead.x - back.x, ahead.z - back.z);
      return { x: p.x, z: p.z, dx: (ahead.x - back.x) / length, dz: (ahead.z - back.z) / length };
    };
    arms.push({ acrossX, sign, at, name: acrossX ? (sign > 0 ? 'east' : 'west') : (sign > 0 ? 'south' : 'north') });
  }

  const streets = [];
  const segment = (kind, x0, z0, x1, z1, width = STREET_WIDTH[kind]) =>
    ({ kind, width, lined: kind !== 'street', x0, z0, x1, z1 });
  const count = Math.max(1, Math.round(extent / blockSize));
  const backs = !junction && size === 'town';
  // Side streets leave the highway square to it, `count` blocks apart along each arm. A town on
  // one highway joins their far ends with back streets that follow the highway's bends, a block out
  // on each side. A junction town's side streets stop short of each other, like four hamlets.
  // At the centre both arms use one direction, so their back streets meet there.
  const centreAt = arm => {
    const [p, q] = arms.map(other => other.at(0));
    const length = Math.hypot(p.dx - q.dx, p.dz - q.dz);
    const flip = arm === arms[0] ? 1 : -1;
    return { x: p.x, z: p.z, dx: flip * (p.dx - q.dx) / length, dz: flip * (p.dz - q.dz) / length };
  };
  let index = 0;
  for (const arm of arms) {
    const marks = [];
    for (let k = 1; k <= count; k++) {
      const i = index++;
      const s = k * blockSize + (size === 'hamlet' ? (roll(60 + i) - 0.5) * 10 : 0);
      const p = arm.at(s);
      const nx = -p.dz;
      const nz = p.dx;
      // A roadside hamlet sometimes builds on one side only.
      const bare = !junction && size === 'hamlet' && roll(80 + i) < 0.25 ? (roll(70 + i) < 0.5 ? 0 : 1) : -1;
      const ends = [0, 1].map(side => {
        if (backs) return blockSize;
        if (side === bare) return 0;
        return blockSize * (0.4 + 0.45 * roll(90 + i * 2 + side));
      });
      if (ends[0] + ends[1] < 10) continue;
      streets.push(segment('street', p.x - nx * ends[0], p.z - nz * ends[0], p.x + nx * ends[1], p.z + nz * ends[1]));
      marks.push(s);
    }
    if (!backs) continue;
    // The back streets in short pieces through every side street's end.
    const steps = Array.from({ length: Math.ceil(count * blockSize / 20) }, (_, i) => i * 20)
      .filter(s => marks.every(mark => Math.abs(s - mark) > 5));
    const stops = [...new Set([0, ...marks, ...steps])].filter(s => s <= count * blockSize).sort((p, q) => p - q);
    for (const side of [-1, 1]) {
      const chain = `${arm.name}:${side}`;
      const points = stops.map(s => {
        const p = s === 0 ? centreAt(arm) : arm.at(s);
        return { s, x: p.x - p.dz * side * blockSize, z: p.z + p.dx * side * blockSize };
      });
      // Inside a tight bend the line a block in pinches; that side keeps dead-end side streets.
      const pinched = points.slice(1).some((b, i) =>
        Math.hypot(b.x - points[i].x, b.z - points[i].z) < 0.6 * (b.s - points[i].s));
      if (pinched) continue;
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]];
        streets.push({ ...segment('street', a.x, a.z, b.x, b.z), chain });
      }
    }
  }
  // The highway through town, in short straight pieces, for the lots along it (step 3).
  const highways = arms.flatMap(arm => Array.from({ length: Math.ceil((extent + 40) / 20) }, (_, i) => {
    const a = arm.at(i * 20);
    const b = arm.at((i + 1) * 20);
    return { ...segment('main', a.x, a.z, b.x, b.z, 2 * 4.2), chain: `highway:${arm.name}` };
  }));
  markCrossings([...streets, ...highways]);
  const reach = Math.max(extent, ...streets.flatMap(street =>
    [Math.hypot(street.x0 - centre.x, street.z0 - centre.z), Math.hypot(street.x1 - centre.x, street.z1 - centre.z)]));
  const main = arms[0].at(0);
  const profile = rollProfile(roll, between, size, {
    layout: junction ? 'junction' : 'roadside', connections: arms.map(arm => arm.name), blockSize,
    mainStreet: { lanes: 2, width: 2 * 4.2, sidewalks: size === 'town', median: false }, ground: 'natural',
  }, overrides);
  return {
    profile, streets, highways, x: centre.x, z: centre.z, rotation: Math.atan2(main.dz, main.dx),
    junction: { x: centre.x, z: centre.z }, centre: { u: site.u, v: site.v },
    shelf: { flat: reach + 20, edge: reach + 120 },
  };
}
