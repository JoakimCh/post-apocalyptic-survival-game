import { mosaicRoadOpen } from './mosaic-layout.js?v=city-plan-2';
import { randomAt } from './terrain-noise.js?v=city-plan-2';

// Each city's profile (the variables in docs/city-plan.md) and its street plan, rolled from the seed.
// Worker-safe: no three.js, and no terrain import (terrain.js reads the city sites).
//
// Streets are in metres in the city's Mosaic cell: `a` runs east along u and `b` south along v,
// from the cell's north-west corner. The highways run along the cell edges (a or b = 0 or CELL).

export const CELL = 1152; // REGION_SIZE in terrain.js; a test keeps the two equal.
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

  // Small places hug their highway; cities keep the middle of the cell, with room on every side.
  const centre = { a: CELL / 2 + (roll(6) - 0.5) * 60, b: CELL / 2 + (roll(7) - 0.5) * 60 };
  if (size !== 'city' && main) {
    const lateral = 300 + roll(8) * (CELL - 600);
    const offset = alongHighway ? 45 + roll(9) * 30 : extent + 15 + roll(9) * (size === 'hamlet' ? 45 : 35);
    const depth = main.at + main.inward * offset;
    if (main.axis === 'a') Object.assign(centre, { a: depth, b: lateral });
    else Object.assign(centre, { a: lateral, b: depth });
  }

  const lanes = size === 'city' && roll(20) < 0.5 ? 4 : 2;
  const mainStreet = {
    lanes, width: lanes === 4 ? STREET_WIDTH.avenue : STREET_WIDTH.main,
    sidewalks: size !== 'hamlet' || roll(21) < 0.3,
    median: lanes === 4 && roll(22) < 0.4,
  };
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
  const profile = {
    size, layout, connections, blockSize, mainStreet,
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
  const streets = layoutStreets({ layout, centre, extent, blockSize, alongHighway, main, mainStreet, roll });
  for (const name of connections) streets.push(spoke(EDGES.find(edge => edge.name === name), centre, streets));
  // The flattened shelf: level out to `flat` metres from the centre, back to the land by `edge`.
  const reach = Math.max(...streets.filter(street => street.kind !== 'spoke')
    .flatMap(({ a0, b0, a1, b1 }) => [Math.hypot(a0 - centre.a, b0 - centre.b), Math.hypot(a1 - centre.a, b1 - centre.b)]));
  const entry = streets.find(street => street.kind === 'spoke');
  const junction = entry && (entry.a0 === 0 || entry.b0 === 0 ? { a: entry.a0, b: entry.b0 } : { a: entry.a1, b: entry.b1 });
  return {
    profile, streets,
    // Where the main road meets its highway, in region units.
    junction: junction && { u: cellU + junction.a / CELL, v: cellV + junction.b / CELL },
    centre: { u: cellU + centre.a / CELL, v: cellV + centre.b / CELL },
    shelf: { flat: (reach + 30) / CELL, edge: (reach + 190) / CELL },
  };
}

function street(kind, a0, b0, a1, b1, width = STREET_WIDTH[kind]) {
  return { kind, a0: Math.min(a0, a1), b0: Math.min(b0, b1), a1: Math.max(a0, a1), b1: Math.max(b0, b1), width };
}

// A street along `axis` at `at`, from `from` to `to` on that axis.
function line(axis, at, from, to, kind, width) {
  return axis === 'a' ? street(kind, from, at, to, at, width) : street(kind, at, from, at, to, width);
}

function layoutStreets({ layout, centre, extent, blockSize, alongHighway, main, mainStreet, roll }) {
  const streets = [];
  const across = main?.axis ?? 'a';
  const other = across === 'a' ? 'b' : 'a';
  const own = axis => centre[axis];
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

// The road from a highway into town: straight in from the edge, at the street nearest the centre
// that runs the same way, until it meets the first street.
function spoke(edge, centre, streets) {
  const axis = edge.axis;
  const side = axis === 'a' ? 'b' : 'a';
  const parallel = streets.filter(s => (axis === 'a' ? s.b0 === s.b1 : s.a0 === s.a1));
  const lineAt = s => (axis === 'a' ? s.b0 : s.a0);
  const at = parallel.length
    ? lineAt(parallel.reduce((best, s) => Math.abs(lineAt(s) - centre[side]) < Math.abs(lineAt(best) - centre[side]) ? s : best))
    : centre[side];
  // Distance inward from the edge to each street this line meets.
  let meet = Infinity;
  for (const s of streets) {
    const from = axis === 'a' ? s.a0 : s.b0;
    const to = axis === 'a' ? s.a1 : s.b1;
    const lo = axis === 'a' ? s.b0 : s.a0;
    const hi = axis === 'a' ? s.b1 : s.a1;
    if (at < lo - 0.01 || at > hi + 0.01) continue;
    const near = edge.inward > 0 ? from : to;
    meet = Math.min(meet, Math.abs(near - edge.at));
  }
  if (!Number.isFinite(meet)) meet = Math.abs(centre[axis] - edge.at);
  return line(axis, at, edge.at, edge.at + edge.inward * meet, 'spoke');
}
