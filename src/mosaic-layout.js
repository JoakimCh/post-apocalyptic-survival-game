import { noise, randomAt, saltedRandom } from './terrain-noise.js?v=ridge-crossing-1';

export const DISTRICT_SIZE = 3;
const MERGED = 1;
const PLAIN = 2;
const RESERVOIR = 3;
const districts = new Map();

export function mosaicDistrictAt(dx, dz, seed) {
  const key = `${seed},${dx},${dz}`;
  const cached = districts.get(key);
  if (cached) return cached;
  const pick = salt => randomAt(dx, dz, seed ^ salt);
  const alongU = pick(0x5b092) < 0.5;
  const x = Math.floor(pick(0x7561a) * (alongU ? 2 : 3));
  const z = Math.floor(pick(0x24cde) * (alongU ? 3 : 2));
  const types = new Uint8Array(DISTRICT_SIZE ** 2);
  types[x + z * DISTRICT_SIZE] = MERGED;
  types[x + z * DISTRICT_SIZE + (alongU ? 1 : DISTRICT_SIZE)] = MERGED;
  const free = Array.from(types.keys()).filter(i => !types[i]);
  const firstPlain = free.splice(Math.floor(pick(0x17bc2) * free.length), 1)[0];
  types[firstPlain] = PLAIN;
  if (pick(0x5a70d) < 0.4) {
    const secondPlain = free.splice(Math.floor(pick(0x921a2) * free.length), 1)[0];
    types[secondPlain] = PLAIN;
  }
  const hasWater = (dx === 0 && dz === 0) || pick(0x12e5a) < 0.38;
  const lake = hasWater ? free[Math.floor(pick(0x2b51a) * free.length)] : -1;
  if (hasWater) types[lake] = RESERVOIR;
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
    start: (alongU ? ridgeU : ridgeV) + 0.21 + 0.11 * pick(0x791f1),
    end: (alongU ? ridgeU : ridgeV) + 1.68 + 0.11 * pick(0x12837),
    flank: alongU ? ridgeV : ridgeU,
    phase: pick(0xa7bd6) * 2 * Math.PI,
  } : null;
  const district = {
    types, alongU, pass, traverse, ridgeU, ridgeV,
    lakeU: hasWater ? dx * DISTRICT_SIZE + lake % DISTRICT_SIZE : null,
    lakeV: hasWater ? dz * DISTRICT_SIZE + Math.floor(lake / DISTRICT_SIZE) : null,
  };
  if (districts.size >= 512) districts.delete(districts.keys().next().value);
  districts.set(key, district);
  return district;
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
  const closesU = merged && district.alongU;
  const closesV = merged && !district.alongU;
  return {
    pass: merged ? district.pass : null,
    traverse: merged ? district.traverse : null,
    plain: kind === PLAIN,
    reservoir: kind === RESERVOIR,
    missingU: closesU ? district.ridgeU + 1 : null,
    missingV: closesV ? district.ridgeV + 1 : null,
  };
}

export function mosaicRoadOpen(u, v, acrossX, seed) {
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

export function reservoirAt(cellU, cellV, seed) {
  const u = cellU + 0.5;
  const v = cellV + 0.5;
  const flip = randomAt(cellU, cellV, seed ^ 0x296ed) < 0.5;
  return {
    u, v,
    radiusU: flip ? 0.285 : 0.226,
    radiusV: flip ? 0.226 : 0.285,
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
