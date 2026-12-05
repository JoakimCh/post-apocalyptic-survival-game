import { noise, randomAt, saltedRandom } from './terrain-noise.js?v=procedural-3';

export const DISTRICT_SIZE = 3;
const MERGED = 1;
const PLAIN = 2;
const RESERVOIR = 3;
const MASSIF = 4;
const NATURE = 5;
// Districts already worked out, per seed. Every terrain sample looks one up, so the
// key is a number rather than a string built each time.
const districtsBySeed = new Map();
let summitLevel = null;
export function defineSummitLevel(levelOf) {
  summitLevel = levelOf;
}

// How often a district holds a lake.
const LAKE_CHANCE = 0.5;
const hasLake = (dx, dz, seed) => saltedRandom(dx, dz, seed, 0x12e5a) < LAKE_CHANCE;

// A district's lake, from its own rolls and whether its neighbours have one, so lakes are spaced
// by where they may sit rather than by dropping some afterwards. A lake keeps off its district's
// east and south edges, which leaves a whole cell of land before the next district's lake; it
// may reach an edge only where no neighbour on that side has a lake. Footprints are in cells
// within the district.
function districtLake(dx, dz, seed) {
  if (!hasLake(dx, dz, seed)) return null;
  const pick = salt => saltedRandom(dx, dz, seed, salt);
  const size = pick(0x1ca72);
  // As many 2×2 lakes as two-cell ones, and a few single-cell ponds.
  const [spanU, spanV] = size < 0.4 ? [2, 2] : size < 0.8 ? (pick(0x3b1d2) < 0.5 ? [2, 1] : [1, 2]) : [1, 1];
  const near = (ox, oz) => hasLake(dx + ox, dz + oz, seed);
  const eastFree = !near(1, -1) && !near(1, 0) && !near(1, 1);
  const southFree = !near(-1, 1) && !near(0, 1) && !near(1, 1);
  const roomU = (eastFree ? DISTRICT_SIZE : DISTRICT_SIZE - 1) - spanU;
  const roomV = (southFree ? DISTRICT_SIZE : DISTRICT_SIZE - 1) - spanV;
  const u = Math.floor(pick(0x5d0a7) * (roomU + 1));
  const v = Math.floor(pick(0x6e3f1) * (roomV + 1));
  return { u, v, spanU, spanV, cellU: dx * DISTRICT_SIZE + u, cellV: dz * DISTRICT_SIZE + v };
}

// Each 3×3 district of cells is laid out from its own rolls: a two-cell range (some with a pass
// road or a switchback road over it), maybe a lake, maybe a big 2×2 massif, more two-cell ridges,
// maybe a 2×1 stretch of open country with dunes and green hollows, a plain or two, and single
// hills in what is left. Every two-cell or four-cell feature closes the roads between its cells.
export function mosaicDistrictAt(dx, dz, seed) {
  let districts = districtsBySeed.get(seed);
  if (!districts) {
    if (districtsBySeed.size >= 8) districtsBySeed.clear();
    districts = new Map();
    districtsBySeed.set(seed, districts);
  }
  const key = (dx + 32768) * 65536 + dz + 32768;
  const cached = districts.get(key);
  if (cached) return cached;
  const pick = salt => randomAt(dx, dz, seed ^ salt);
  const originU = dx * DISTRICT_SIZE;
  const originV = dz * DISTRICT_SIZE;
  const types = new Uint8Array(DISTRICT_SIZE ** 2);
  const owners = new Int8Array(DISTRICT_SIZE ** 2).fill(-1);
  const ridges = [];
  const natures = [];

  // A lake first, so every district that rolls one keeps it.
  let lake = null;
  const wanted = districtLake(dx, dz, seed);
  if (wanted) {
    markFootprint(types, wanted.u, wanted.v, wanted.spanU, wanted.spanV, RESERVOIR);
    lake = reservoirAt(wanted.cellU, wanted.cellV, seed, wanted.spanU, wanted.spanV);
  }

  // The main range: a two-cell pair wherever it fits round the lake.
  const preferU = pick(0x5b092) < 0.5;
  const fits = along => vacantFootprints(types, along ? 2 : 1, along ? 1 : 2);
  const options = fits(preferU).length ? fits(preferU) : fits(!preferU);
  const { u: x, v: z, spanU: mainSpan } = options[Math.floor(pick(0x7561a) * options.length)];
  const alongU = mainSpan === 2;
  const ridgeU = originU + x;
  const ridgeV = originV + z;
  const pass = pick(0x5a32b) < 0.3 ? {
    acrossX: !alongU,
    start: alongU ? ridgeV : ridgeU,
    lane: (alongU ? ridgeU : ridgeV) + 1,
    bank: pick(0x861a3) < 0.5 ? -1 : 1,
    bend: 0.068 + 0.038 * pick(0x5129d),
    rise: 65 + 12 * pick(0x622b9),
  } : null;
  // Switchback roads are a rare sight.
  const traverse = !pass && saltedRandom(dx, dz, seed, 0xb6408) < 0.14 ? {
    acrossX: alongU,
    start: alongU ? ridgeU : ridgeV,
    end: (alongU ? ridgeU : ridgeV) + 2,
    flank: alongU ? ridgeV : ridgeU,
    phase: pick(0xa7bd6) * 2 * Math.PI,
  } : null;
  const addRidge = (u, v, along, salt) => {
    const count = 1 + Math.floor(3 * pick(0x2d7e1 ^ salt) ** 1.4);
    const peaks = Array.from({ length: count }, (_, i) => ({
      along: count === 1 ? 0.75 + 0.5 * pick(0x41c90 ^ salt)
        : 0.38 + (1.24 * (i + 0.15 + 0.7 * pick((0x41c90 ^ salt) + i))) / count,
      height: i === 0 || pick((0x6f2a3 ^ salt) + i) < 0.4 ? 0.85 + 0.25 * pick((0x13b77 ^ salt) + i)
        : 0.55 + 0.25 * pick((0x13b77 ^ salt) + i),
      cross: 0.1 * (pick((0x5e0d4 ^ salt) + i) - 0.5),
      turn: pick((0x7aa61 ^ salt) + i) * 2 * Math.PI,
    }));
    const ridge = { cellU: originU + u, cellV: originV + v, alongU: along, peaks, phase: pick(0x3f5c8 ^ salt) * 2 * Math.PI };
    markFootprint(types, u, v, along ? 2 : 1, along ? 1 : 2, MERGED);
    markFootprint(owners, u, v, along ? 2 : 1, along ? 1 : 2, ridges.length);
    ridges.push(ridge);
    return ridge;
  };
  // Without a road over it, the two-cell range is one long ridge with its own summits.
  const ridge = addRidge(x, z, alongU, 0);
  ridge.pass = pass;
  ridge.traverse = traverse;
  const mainRidge = !pass && !traverse ? ridge : null;

  let massif = null;
  const squares = vacantFootprints(types, 2, 2);
  if (squares.length && saltedRandom(dx, dz, seed, 0xd6371) < 0.3) {
    const { u, v } = squares[Math.floor(pick(0x67109) * squares.length)];
    markFootprint(types, u, v, 2, 2, MASSIF);
    const angle = pick(0x337cd) * Math.PI * 2;
    massif = { cellU: originU + u, cellV: originV + v, spanU: 2, spanV: 2,
      cos: Math.cos(angle), sin: Math.sin(angle), relief: 0.90 + 0.22 * pick(0x4a862) };
    // Some big mountains hold a lake in a high bowl, the source of a mountain river.
    if (pick(0x2f0b5) < 0.45) {
      const turn = pick(0x51d3e) * Math.PI * 2;
      const summitLake = {
        cellU: massif.cellU, cellV: massif.cellV, spanU: 2, spanV: 2,
        u: massif.cellU + 1 + 0.3 * Math.cos(turn), v: massif.cellV + 1 + 0.3 * Math.sin(turn),
        radiusU: 0.17 + 0.05 * pick(0x18e4c), radiusV: 0.17 + 0.05 * pick(0x2a6f0), summit: true,
      };
      // The lake sits in a bowl part way up the mountain, so its level follows the mountain's
      // own height there. The terrain works that out, the first time it is asked.
      let level;
      Object.defineProperty(summitLake, 'level', {
        get: () => (level ??= summitLevel ? summitLevel(massif, summitLake, seed) : 360), enumerable: true,
      });
      massif.summitLake = summitLake;
    }
  }

  // More two-cell ranges where they fit, and now and then a 2×1 stretch of open country.
  const pairs = () => [...vacantFootprints(types, 2, 1), ...vacantFootprints(types, 1, 2)];
  for (const [chance, salt] of [[0.85, 0x1d3a7], [0.55, 0x2e4b8]]) {
    const options = pairs();
    if (!options.length || pick(salt) >= chance) continue;
    const { u, v, spanU } = options[Math.floor(pick(salt ^ 0x5f) * options.length)];
    addRidge(u, v, spanU === 2, salt);
  }
  const flats = pairs();
  if (flats.length && pick(0x4c8d1) < 0.5) {
    const { u, v, spanU, spanV } = flats[Math.floor(pick(0x6a0e3) * flats.length)];
    markFootprint(types, u, v, spanU, spanV, NATURE);
    markFootprint(owners, u, v, spanU, spanV, natures.length);
    natures.push({ cellU: originU + u, cellV: originV + v, spanU, spanV, angle: pick(0x7b1f4) * Math.PI });
  }
  const free = Array.from(types.keys()).filter(i => !types[i]);
  if (free.length) {
    types[free.splice(Math.floor(pick(0x17bc2) * free.length), 1)[0]] = PLAIN;
  }
  if (free.length && pick(0x5a70d) < 0.4) {
    types[free.splice(Math.floor(pick(0x921a2) * free.length), 1)[0]] = PLAIN;
  }
  const district = { types, owners, ridges, natures, alongU, pass, traverse, ridge: mainRidge, ridgeU, ridgeV, massif, lake };
  if (districts.size >= 512) districts.delete(districts.keys().next().value);
  districts.set(key, district);
  return district;
}

function vacant(types, u, v, spanU, spanV) {
  for (let row = v; row < v + spanV; row++) {
    for (let col = u; col < u + spanU; col++) if (types[col + row * DISTRICT_SIZE]) return false;
  }
  return true;
}

function markFootprint(types, u, v, spanU, spanV, kind) {
  for (let row = v; row < v + spanV; row++) {
    for (let col = u; col < u + spanU; col++) types[col + row * DISTRICT_SIZE] = kind;
  }
}

function vacantFootprints(types, spanU, spanV) {
  const options = [];
  for (let v = 0; v <= DISTRICT_SIZE - spanV; v++) {
    for (let u = 0; u <= DISTRICT_SIZE - spanU; u++) {
      if (vacant(types, u, v, spanU, spanV)) options.push({ u, v, spanU, spanV });
    }
  }
  return options;
}

export function mosaicCellAt(u, v, seed) {
  const x = Math.floor(u);
  const z = Math.floor(v);
  const dx = Math.floor(x / DISTRICT_SIZE);
  const dz = Math.floor(z / DISTRICT_SIZE);
  const district = mosaicDistrictAt(dx, dz, seed);
  const index = x - dx * DISTRICT_SIZE + (z - dz * DISTRICT_SIZE) * DISTRICT_SIZE;
  const kind = district.types[index];
  const owned = kind === MERGED ? district.ridges[district.owners[index]] : null;
  const nature = kind === NATURE ? district.natures[district.owners[index]] : null;
  const massif = kind === MASSIF ? district.massif : null;
  const lake = kind === RESERVOIR ? district.lake : null;
  const footprint = massif ?? lake ?? nature;
  const pair = owned ?? null;
  return {
    pass: pair?.pass ?? null,
    traverse: pair?.traverse ?? null,
    ridge: pair && !pair.pass && !pair.traverse ? pair : null,
    plain: kind === PLAIN || kind === NATURE,
    nature,
    reservoir: Boolean(lake),
    massif, lake,
    missingU: footprint?.spanU === 2 ? footprint.cellU + 1 : pair?.alongU ? pair.cellU + 1 : null,
    missingV: footprint?.spanV === 2 ? footprint.cellV + 1 : pair && !pair.alongU ? pair.cellV + 1 : null,
  };
}

export function mosaicRoadOpen(u, v, acrossX, seed) {
  return mosaicBaseRoadOpen(u, v, acrossX, seed);
}

// Rivers cross the roads on bridges and close none of them.
export function mosaicBaseRoadOpen(u, v, acrossX, seed) {
  const cell = mosaicCellAt(u, v, seed);
  return cell.pass?.acrossX === acrossX ||
    (acrossX ? Math.round(v) !== cell.missingV : Math.round(u) !== cell.missingU);
}

// Sample in unwarped district topology. The pass only bends the grid inside its own ridge.
export function mountainPassAt(u, v, seed) {
  const district = mosaicDistrictAt(Math.floor(u / DISTRICT_SIZE), Math.floor(v / DISTRICT_SIZE), seed);
  const pass = district.pass;
  if (!pass) return null;
  const t = (pass.acrossX ? u : v) - pass.start;
  const cross = (pass.acrossX ? v : u) - pass.lane;
  return t > 0 && t < 1 && Math.abs(cross) < 0.38 ? pass : null;
}

export function reservoirAt(cellU, cellV, seed, spanU = 1, spanV = 1) {
  const u = cellU + spanU / 2;
  const v = cellV + spanV / 2;
  const flip = randomAt(cellU, cellV, seed ^ 0x296ed) < 0.5;
  return {
    cellU, cellV, spanU, spanV, u, v,
    radiusU: spanU === 2 ? 0.61 : flip ? 0.285 : 0.226,
    radiusV: spanV === 2 ? 0.61 : flip ? 0.226 : 0.285,
    level: 13 + 35 * noise(u / 3, v / 3, seed ^ 0x2fc14),
  };
}

export function reservoirDistance(u, v, lake, seed) {
  const dx = (u - lake.u) / lake.radiusU;
  const dz = (v - lake.v) / lake.radiusV;
  const warp = 0.81 + 0.34 * noise(u * 12, v * 12, seed ^ 0xa30d);
  return Math.hypot(dx, dz) / warp;
}

export function reservoirOutline(lake, seed, segments = 34) {
  return Array.from({ length: segments }, (_, i) => {
    const angle = i * Math.PI * 2 / segments;
    const du = Math.cos(angle) * lake.radiusU;
    const dv = Math.sin(angle) * lake.radiusV;
    let low = 0;
    let high = 1.24;
    for (let j = 0; j < 6; j++) {
      const radius = (low + high) / 2;
      if (reservoirDistance(lake.u + du * radius, lake.v + dv * radius, lake, seed) < 0.91) low = radius;
      else high = radius;
    }
    return { u: lake.u + du * low, v: lake.v + dv * low };
  });
}
