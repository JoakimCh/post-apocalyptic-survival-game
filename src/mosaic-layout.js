import { MOUNTAIN_RIVER_DISTRICT, MOUNTAIN_RIVER_SEED } from './mountain-river-layout.js?v=rail-route-4';
import { riverClosesRoad } from './river-plan.js?v=rail-route-4';
import { noise, randomAt, saltedRandom } from './terrain-noise.js?v=rail-route-4';

export const DISTRICT_SIZE = 3;
const MERGED = 1;
const PLAIN = 2;
const RESERVOIR = 3;
const MASSIF = 4;
// Districts already worked out, per seed. Every terrain sample looks one up, so the
// key is a number rather than a string built each time.
const districtsBySeed = new Map();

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
  const alongU = pick(0x5b092) < 0.5;
  const x = Math.floor(pick(0x7561a) * (alongU ? 2 : 3));
  const z = Math.floor(pick(0x24cde) * (alongU ? 3 : 2));
  const types = new Uint8Array(DISTRICT_SIZE ** 2);
  types[x + z * DISTRICT_SIZE] = MERGED;
  types[x + z * DISTRICT_SIZE + (alongU ? 1 : DISTRICT_SIZE)] = MERGED;
  const ridgeU = dx * DISTRICT_SIZE + x;
  const ridgeV = dz * DISTRICT_SIZE + z;
  const pass = pick(0x5a32b) < 0.34 ? {
    acrossX: !alongU,
    start: alongU ? ridgeV : ridgeU,
    lane: (alongU ? ridgeU : ridgeV) + 1,
    bank: pick(0x861a3) < 0.5 ? -1 : 1,
    bend: 0.068 + 0.038 * pick(0x5129d),
    rise: 65 + 12 * pick(0x622b9),
  } : null;
  const traverse = !pass && saltedRandom(dx, dz, seed, 0xb6408) < 0.32 ? {
    acrossX: alongU,
    start: alongU ? ridgeU : ridgeV,
    end: (alongU ? ridgeU : ridgeV) + 2,
    flank: alongU ? ridgeV : ridgeU,
    phase: pick(0xa7bd6) * 2 * Math.PI,
  } : null;
  // Without a road over it, the two-cell range is one long ridge with its own summits.
  let ridge = null;
  if (!pass && !traverse) {
    const count = 1 + Math.floor(3 * pick(0x2d7e1) ** 1.4);
    const peaks = Array.from({ length: count }, (_, i) => ({
      along: count === 1 ? 0.75 + 0.5 * pick(0x41c90) : 0.38 + (1.24 * (i + 0.15 + 0.7 * pick(0x41c90 + i))) / count,
      height: i === 0 || pick(0x6f2a3 + i) < 0.4 ? 0.85 + 0.25 * pick(0x13b77 + i) : 0.55 + 0.25 * pick(0x13b77 + i),
      cross: 0.1 * (pick(0x5e0d4 + i) - 0.5),
      turn: pick(0x7aa61 + i) * 2 * Math.PI,
    }));
    ridge = { cellU: ridgeU, cellV: ridgeV, alongU, peaks, phase: pick(0x3f5c8) * 2 * Math.PI };
  }
  const originU = dx * DISTRICT_SIZE;
  const originV = dz * DISTRICT_SIZE;
  const isStartDistrict = dx === 0 && dz === 0;
  let massif = null;
  if (!isStartDistrict && !pass && !traverse && saltedRandom(dx, dz, seed, 0xd6371) < 0.38) {
    // Grow the pair across its long side without crossing the district boundary.
    const other = alongU ? z : x;
    const offset = other === 2 || (other === 1 && pick(0x67109) < 0.5) ? -1 : 0;
    const u = x + (alongU ? 0 : offset);
    const v = z + (alongU ? offset : 0);
    markFootprint(types, u, v, 2, 2, MASSIF);
    const angle = pick(0x337cd) * Math.PI * 2;
    massif = { cellU: originU + u, cellV: originV + v, spanU: 2, spanV: 2,
      cos: Math.cos(angle), sin: Math.sin(angle), relief: 0.90 + 0.22 * pick(0x4a862) };
  }

  const hasWater = isStartDistrict || pick(0x12e5a) < 0.38;
  let lake = null;
  if (hasWater && !isStartDistrict && saltedRandom(dx, dz, seed, 0x122de) < 0.68) {
    const size = pick(0x1ca72) < 0.62 ? 4 : 2;
    const pools = size === 4 ? vacantFootprints(types, 2, 2) : [];
    const options = pools.length ? pools : [...vacantFootprints(types, 2, 1), ...vacantFootprints(types, 1, 2)];
    const choice = options[Math.floor(pick(0xf2eb3) * options.length)];
    if (choice) {
      const { u, v, spanU, spanV } = choice;
      markFootprint(types, u, v, spanU, spanV, RESERVOIR);
      lake = reservoirAt(originU + u, originV + v, seed, spanU, spanV);
    }
  }
  const free = Array.from(types.keys()).filter(i => !types[i]);
  const firstPlain = free.splice(Math.floor(pick(0x17bc2) * free.length), 1)[0];
  types[firstPlain] = PLAIN;
  if (pick(0x5a70d) < 0.4) {
    const secondPlain = free.splice(Math.floor(pick(0x921a2) * free.length), 1)[0];
    types[secondPlain] = PLAIN;
  }
  if (hasWater && !lake) {
    const index = free[Math.floor(pick(0x2b51a) * free.length)];
    types[index] = RESERVOIR;
    lake = reservoirAt(originU + index % DISTRICT_SIZE, originV + Math.floor(index / DISTRICT_SIZE), seed);
  }
  if (seed === MOUNTAIN_RIVER_SEED && dx === MOUNTAIN_RIVER_DISTRICT[0] && dz === MOUNTAIN_RIVER_DISTRICT[1]) {
    massif.summitLake = {
      cellU: massif.cellU, cellV: massif.cellV, spanU: 2, spanV: 2,
      u: 2.28, v: -0.87, radiusU: 0.22, radiusV: 0.20, level: 375,
    };
  }
  const district = { types, alongU, pass, traverse, ridge, ridgeU, ridgeV, massif, lake };
  if (districts.size >= 512) districts.delete(districts.keys().next().value);
  districts.set(key, district);
  return district;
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
      let occupied = false;
      for (let row = v; row < v + spanV; row++) {
        for (let col = u; col < u + spanU; col++) occupied ||= Boolean(types[col + row * DISTRICT_SIZE]);
      }
      if (!occupied) options.push({ u, v, spanU, spanV });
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
  const merged = kind === MERGED;
  const massif = kind === MASSIF ? district.massif : null;
  const lake = kind === RESERVOIR ? district.lake : null;
  const footprint = massif ?? lake;
  const closesU = merged && district.alongU;
  const closesV = merged && !district.alongU;
  return {
    pass: merged ? district.pass : null,
    traverse: merged ? district.traverse : null,
    ridge: merged ? district.ridge : null,
    plain: kind === PLAIN,
    reservoir: Boolean(lake),
    massif, lake,
    missingU: footprint?.spanU === 2 ? footprint.cellU + 1 : closesU ? district.ridgeU + 1 : null,
    missingV: footprint?.spanV === 2 ? footprint.cellV + 1 : closesV ? district.ridgeV + 1 : null,
  };
}

export function mosaicRoadOpen(u, v, acrossX, seed) {
  return mosaicBaseRoadOpen(u, v, acrossX, seed) && !riverClosesRoad(u, v, acrossX, seed);
}

// River planning reads the pre-existing network before assigning any closures.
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
