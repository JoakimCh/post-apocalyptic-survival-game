import { createModularBuilding, modularStoreyHeights } from './modular-building.js?v=roadside-28';
import { DISTRICT_SIZE, mosaicDistrictAt, mosaicRoadOpen } from './mosaic-layout.js?v=roadside-28';
import { CHUNK_SIZE, REGION_SIZE, randomAt, regionAtWorld, terrainAt, worldAtRegion } from './terrain.js?v=roadside-28';

const CACHE_LIMIT = 384;
const plans = new Map();
export const HALF_FRONTAGE = 29;
export const LOT_BACK = 43;
export const LOT_FRONT = 13;

// The older four-colour set for roadside stops: their canopies, signs and plain walls.
export const roadsideFinishes = [
  { wall: 0xb1a695, roof: 0x514b3d, trim: 0x9b5036 },
  { wall: 0x958d73, roof: 0x555957, trim: 0x527674 },
  { wall: 0xb88569, roof: 0x474743, trim: 0x8a713f },
  { wall: 0xa4aa9c, roof: 0x665944, trim: 0x625a76 },
];
// The word each building type paints on its sign.
export const signLabels = { fuel: 'FUEL', motel: 'MOTEL', diner: 'DINER', works: 'FACTORY', apartments: 'APARTMENTS',
  warehouse: 'WAREHOUSE', school: 'SCHOOL', shop: 'STORE' };

export function sitePoint(site, along, depth) {
  return { x: site.x + site.rightX * along + site.backX * depth,
    z: site.z + site.rightZ * along + site.backZ * depth };
}

function localPoint(site, x, z) {
  const dx = x - site.x;
  const dz = z - site.z;
  return { along: dx * site.rightX + dz * site.rightZ, depth: dx * site.backX + dz * site.backZ };
}

export function roadsideClearing(site, x, z) {
  const { along, depth } = localPoint(site, x, z);
  return (Math.abs(along) < HALF_FRONTAGE + 2 && depth >= LOT_FRONT - 2 && depth <= LOT_BACK + 2) ||
    (Math.abs(along - site.entry) < 5 && depth >= 3 && depth < LOT_FRONT);
}

// Levels a building on the ground: `height(along, depth)` samples it. Null where the ground is too uneven.
export function fitBuilding(plan, height) {
  const { along, depth, width, length } = plan;
  const levels = [-0.5, 0, 0.5].flatMap(x => [-0.5, 0, 0.5].map(z =>
    height(along + x * width, depth + z * length)));
  if (plan.modular) {
    for (let x = 0; x <= width; x++) {
      for (let z = 0; z <= length; z++) {
        levels.push(height(along - width / 2 + x, depth - length / 2 + z));
      }
    }
  }
  const low = Math.min(...levels);
  const high = Math.max(...levels);
  if (high - low > 2.25) return null;
  const y = high + 0.08;
  const foundation = high - low + 0.32;
  if (!plan.modular) return { ...plan, y, foundation };
  const entrance = along - width / 2 + plan.modular.door + 1;
  const approachY = Math.min(0, height(entrance, depth - length / 2 - 2) - y);
  if (approachY < -0.95) return null;
  return { ...plan, y, foundation, modular: { ...plan.modular, approachY } };
}

function placeStop(u, v, acrossX, side, seed, region, roll, types) {
  const road = worldAtRegion(u, v, seed);
  const step = 6 / REGION_SIZE;
  const ahead = worldAtRegion(u + (acrossX ? step : 0), v + (acrossX ? 0 : step), seed);
  const run = Math.hypot(ahead.x - road.x, ahead.z - road.z);
  const backX = side * (ahead.z - road.z) / run;
  const backZ = side * (road.x - ahead.x) / run;
  const site = { ...road, u, v, acrossX, backX, backZ, rightX: backZ, rightZ: -backX, yaw: Math.atan2(backX, backZ),
    entry: roll(10) < 0.5 ? -15 : 15, detail: roll(11) };
  const sample = (along, depth) => {
    const { x, z } = sitePoint(site, along, depth);
    return terrainAt(x, z, seed, region);
  };
  const heights = [];
  for (const along of [-30, -15, 0, 15, 30]) {
    for (const depth of [13, 22, 32, 43]) {
      const ground = sample(along, depth);
      if (ground.roadDistance < 7.2 || ground.submerged) return null;
      // Towns have their own buildings: no roadside stop on a city's shelf.
      if (ground.city && ground.site > 0.01) return null;
      heights.push(ground.height);
    }
  }
  if (Math.max(...heights) - Math.min(...heights) > 5.5) return null;
  let previous = sample(site.entry, 4).height;
  for (const depth of [7, 10, 13, 16]) {
    const ground = sample(site.entry, depth);
    if (ground.submerged || Math.abs(ground.height - previous) > 0.54) return null;
    previous = ground.height;
  }

  const width = { fuel: 11, motel: 20, diner: 15, works: 24 };
  const length = { fuel: 9, motel: 9, diner: 10, works: 14 };
  const height = (along, depth) => sample(along, depth).height;
  const buildings = types.map((type, i) => {
    const w = width[type] * (0.9 + 0.25 * roll(20 + i));
    const l = length[type] * (0.9 + 0.2 * roll(24 + i));
    // Every roadside building is stacked from the same modules as the towns', so it has walls with
    // windows, an inside and a door. Fuel stops keep their original rolls; motels and diners may
    // also be timber.
    const styleRoll = roll(154 + i);
    const modular = {
      door: Math.min(3 + Math.floor(roll(148 + i) * (Math.round(w) - 6)), Math.round(w) - 5),
      style: type !== 'fuel' && (type === 'motel' || type === 'diner') && styleRoll < 0.25 ? 'timber'
        : styleRoll < (type === 'fuel' ? 0.5 : 0.62) ? 'brick' : 'concrete',
      damaged: roll(160 + i) < 0.55,
    };
    const storeys = type === 'motel' ? (roll(170 + i) < 0.5 ? 1 : 2) : undefined;
    return fitBuilding({
      type, along: (types.length === 1 ? 0 : i === 0 ? -15 : 14) + (roll(12 + i) - 0.5) * 4,
      depth: 33 + (roll(16 + i) - 0.5) * 3,
      width: Math.round(w), length: Math.round(l), ...(storeys && { storeys }),
      variant: Math.floor(roll(28 + i) * 4), detail: roll(32 + i), modular,
    }, height);
  }).filter(Boolean);
  if (!buildings.length || buildings[0].type !== types[0]) return null;
  if (buildings[0].type === 'fuel') {
    const fuel = buildings[0];
    fuel.pumpsY = height(fuel.along, 19);
    // A practice range beside the station: cans on a plank, shot at from a line nearer the road.
    const along = Math.max(-HALF_FRONTAGE + 2.5, fuel.along - fuel.width / 2 - 6.5);
    site.range = { along, depth: 40.5, y: height(along, 40.5), lineDepth: 25.5, lineY: height(along, 25.5) };
  }
  site.buildings = buildings;
  return site;
}

export function roadsideStopAt(dx, dz, seed, region) {
  const key = `${seed},${dx},${dz}`;
  if (plans.has(key)) return plans.get(key);
  const roll = salt => randomAt(dx, dz, seed ^ Math.imul(salt + 1, 0x2df61));
  const start = dx === 0 && dz === 0;
  let result = null;
  if (start || roll(0) < 0.77) {
    const types = start || roll(1) < 0.47 ? ['fuel', roll(2) < 0.58 ? 'motel' : 'diner']
      : [roll(3) < 0.49 ? 'works' : roll(4) < 0.65 ? 'diner' : 'motel'];
    const candidates = [];
    if (start) {
      const { ridgeU, ridgeV, alongU } = mosaicDistrictAt(0, 0, seed);
      for (const distance of [0.42, 0.54, 0.66, 0.34, 0.75]) {
        candidates.push([ridgeU + (alongU ? distance : 0), ridgeV + (alongU ? 0 : distance), alongU]);
      }
    }
    for (let i = 0; i < 18; i++) {
      const acrossX = roll(45 + i) > 0.5;
      const lane = 1 + Math.floor(roll(70 + i) * 2);
      const along = 0.4 + roll(95 + i) * (DISTRICT_SIZE - 0.8);
      candidates.push([dx * DISTRICT_SIZE + (acrossX ? along : lane),
        dz * DISTRICT_SIZE + (acrossX ? lane : along), acrossX]);
    }
    for (const [index, [u, v, acrossX]] of candidates.entries()) {
      if (!mosaicRoadOpen(u, v, acrossX, seed)) continue;
      const side = roll(120 + index) < 0.5 ? -1 : 1;
      result = placeStop(u, v, acrossX, side, seed, region, roll, types) ??
        placeStop(u, v, acrossX, -side, seed, region, roll, types);
      if (result) break;
    }
  }
  if (plans.size >= CACHE_LIMIT) plans.delete(plans.keys().next().value);
  plans.set(key, result);
  return result;
}

export function roadsideStopsNearChunk(cx, cz, seed, region) {
  if (region?.kind !== 'mosaic') return [];
  const x = cx * CHUNK_SIZE;
  const z = cz * CHUNK_SIZE;
  const { u, v } = regionAtWorld(x + CHUNK_SIZE / 2, z + CHUNK_SIZE / 2, seed);
  const reach = 310 / REGION_SIZE;
  const stops = [];
  for (let dx = Math.floor((u - reach) / DISTRICT_SIZE); dx <= Math.floor((u + reach) / DISTRICT_SIZE); dx++) {
    for (let dz = Math.floor((v - reach) / DISTRICT_SIZE); dz <= Math.floor((v + reach) / DISTRICT_SIZE); dz++) {
      const site = roadsideStopAt(dx, dz, seed, region);
      if (site && site.x >= x - 61 && site.x < x + CHUNK_SIZE + 61 &&
          site.z >= z - 61 && site.z < z + CHUNK_SIZE + 61) stops.push(site);
    }
  }
  return stops;
}

export function roadsideModularParts(building) {
  const { width, length, along, depth, y, foundation, modular } = building;
  return createModularBuilding({ type: building.type, uses: building.uses, width, length, foundation, storeys: building.storeys,
    seed: Math.floor(building.detail * 1e6), ...modular }).map(part => ({
    ...part, x: along - width / 2 + part.x, y: y + part.y, z: depth - length / 2 + part.z,
  }));
}

export function roadsideBuildingHeight(building) {
  if (building.modular) return modularStoreyHeights(building.type, building.storeys).reduce((sum, height) => sum + height, 0);
  return (building.type === 'works' ? 5.5 : building.type === 'motel' && building.variant === 3 ? 5.8 : 3.2)
    + building.detail * 0.85;
}

// Town houses and apartment blocks (`sign: false`) carry no sign.
export function rooftopSign(building) {
  if (!building.modular || building.sign === false || building.sign === 'wall') return null;
  const { type, along: x, depth, length, width, y } = building;
  const roof = y + roadsideBuildingHeight(building);
  const panelWidth = Math.min(width * 0.75, { apartments: 7.2, works: 6.0, motel: 5.6, diner: 5.1, fuel: 4.6, warehouse: 7.4, school: 5.8 }[type] ?? 4.6);
  const panelHeight = 1.18;
  const z = depth - length / 2 + 0.72;
  const clearance = 0.30;
  const panel = { x, y: roof + clearance + panelHeight / 2, z, width: panelWidth, height: panelHeight, length: 0.14 };
  const posts = [-1, 1].map(side => ({
    x: x + side * panelWidth * 0.36, y: roof + (clearance + 0.23) / 2, z,
    width: 0.10, height: clearance + 0.23, length: 0.12,
  }));
  return { panel, posts };
}

// The range's lean-to shack, barrels and plank, in site coordinates (x along, z depth, y up),
// with colours. `solid` parts also block movement. The cans themselves are physics bodies
// (src/shooting-range.js), standing on `RANGE_PLANK` above the range's ground.
export const RANGE_PLANK = 0.93;
export const RANGE_CANS = 5;
export function rangeParts(site) {
  const range = site.range;
  if (!range) return [];
  const { along: x, depth: z, y, lineDepth, lineY } = range;
  const wood = 0x6a5641;
  const dark = 0x4b3d2f;
  const rust = 0x734630;
  const parts = [];
  const part = (px, py, pz, w, h, d, color, solid = true, pitch = 0) => parts.push({ x: px, y: py, z: pz, w, h, d, color, solid, pitch });
  // Two rusty barrels with a plank across them.
  for (const side of [-1, 1]) {
    part(x + side * 1.05, y + 0.43, z, 0.56, 0.86, 0.56, rust);
    part(x + side * 1.05, y + 0.87, z, 0.6, 0.03, 0.6, dark, false);
  }
  part(x, y + RANGE_PLANK - 0.03, z, 3.0, 0.06, 0.34, wood);
  // A lean-to behind it: back wall, side walls, and a roof sloping down to the back.
  const back = z + 2.6;
  part(x, y + 1.05, back, 3.6, 2.1, 0.1, dark);
  for (const side of [-1, 1]) part(x + side * 1.75, y + 1.15, back - 0.75, 0.1, 2.3, 1.5, wood);
  part(x, y + 2.42, back - 0.7, 3.9, 0.07, 1.9, dark, false, 0.2);
  // Spare cans and a crate in the shack.
  part(x - 0.9, y + 0.25, back - 0.5, 0.6, 0.5, 0.5, wood);
  // The firing line: a weathered board on the ground and a short post.
  part(x, lineY + 0.04, lineDepth, 2.4, 0.08, 0.22, wood, false);
  part(x - 1.35, lineY + 0.45, lineDepth, 0.1, 0.9, 0.1, dark);
  return parts;
}
// Where each can stands on the plank, in site coordinates.
export function rangeCanSpots(site) {
  const { along, depth, y } = site.range;
  return Array.from({ length: RANGE_CANS }, (_, i) => ({ along: along + (i - (RANGE_CANS - 1) / 2) * 0.55, depth, y: y + RANGE_PLANK }));
}

export function roadsideColliders(site) {
  const range = rangeParts(site).filter(part => part.solid).map(part => ({
    ...sitePoint(site, part.x, part.z), yaw: site.yaw, pitch: part.pitch,
    y: part.y, width: part.w, length: part.d, height: part.h,
  }));
  return [...range, ...roadsideCollidersOf(site)];
}
function roadsideCollidersOf(site) {
  return site.buildings.flatMap(building => {
    const height = roadsideBuildingHeight(building);
    const body = { ...sitePoint(site, building.along, building.depth), yaw: site.yaw,
      y: building.y + (height - building.foundation) / 2, width: building.width,
      length: building.length, height: height + building.foundation };
    const structure = building.modular ? roadsideModularParts(building).filter(part => part.solid).map(part => ({
      ...sitePoint(site, part.x, part.z), yaw: site.yaw, pitch: part.pitch,
      y: part.y, width: part.width, length: part.length, height: part.height,
    })) : [body];
    const sign = rooftopSign(building);
    if (sign) {
      for (const part of [sign.panel, ...sign.posts]) {
        structure.push({ ...part, ...sitePoint(site, part.x, part.z), yaw: site.yaw });
      }
    }
    if (building.type !== 'fuel') return structure;
    const { depth, y } = building.forecourt ?? { depth: 19, y: building.pumpsY };
    const pumpColliders = [-4, 4].map(dx => ({ ...sitePoint(site, building.along + dx, depth), yaw: site.yaw,
      y: y + 0.6, width: 1.05, length: 0.62, height: 1.2 }));
    const canopyPosts = building.forecourt ? [-5.25, 5.25].map(dx => ({
      ...sitePoint(site, building.along + dx, depth + 2), yaw: site.yaw,
      y: y + 1.825, width: 0.28, length: 0.29, height: 3.65,
    })) : [];
    return [...structure, ...pumpColliders, ...canopyPosts];
  });
}

export function roadsideAccessClear(site, x, z) {
  const { along, depth } = localPoint(site, x, z);
  return Math.abs(along - site.entry) < 12 && Math.abs(depth) < 13;
}

export function roadsideBlocksMove(obstacle, x, z, carX, carZ) {
  const sin = Math.sin(obstacle.yaw);
  const cos = Math.cos(obstacle.yaw);
  const distance = (px, pz) => {
    const dx = px - obstacle.x;
    const dz = pz - obstacle.z;
    return Math.max(Math.abs(dx * cos - dz * sin) - obstacle.width / 2,
      Math.abs(dx * sin + dz * cos) - obstacle.length / 2);
  };
  const next = distance(x, z);
  return next < 1.45 && next < distance(carX, carZ);
}
