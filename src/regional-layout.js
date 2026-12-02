import { planRouteSide, routeCenter, routeElevation } from './regional-route.js?v=roadside-stops-1';
import { noise, randomAt } from './terrain-noise.js?v=roadside-stops-1';

export const CANYON_REGION = Object.freeze({
  halfExtent: 1600,
  crossingX: 320,
  ridgeHeight: 205,
  villageRadius: 100,
});

export const BRIDGE_HALF_SPAN = 83;
export const BRIDGE_HALF_WIDTH = 5.4;
export const WATER_LEVEL = 15;

function blend(from, to, value) {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function createRegionalLayout(seed, definition = CANYON_REGION) {
  // Scramble adjacent world seeds before using them to choose large landmarks.
  const scrambled = Math.imul(seed ^ (seed >>> 16), 0x21f0aaad);
  const layoutSeed = Math.imul(scrambled ^ (scrambled >>> 15), 0x735a2d97);
  const varied = (key, extent) => (2 * randomAt(key, 0, layoutSeed) - 1) * extent;
  const crossingX = definition.crossingX + varied(1, 235);
  const crossingZ = varied(2, 290);
  const branchX = crossingX + 510 + varied(3, 65);
  const branchSide = varied(4, 1) < 0 ? -1 : 1;
  const branchLength = 355 + varied(5, 65);
  const region = {
    ...definition, kind: 'canyon', crossingX, crossingZ, branchX, branchSide, branchLength, terrainSeed: layoutSeed,
    riverBend: 85 + varied(8, 32),
    ridgeAngle: varied(9, 0.38),
    ridgeX: crossingX - 850 + varied(10, 110),
    ridgeZ: crossingZ - 470 + varied(11, 95),
  };
  const natural = (x, z) => regionalLand(x, z, region);
  const bank = BRIDGE_HALF_SPAN + 22;
  region.bridgeHeight = (natural(crossingX - bank, crossingZ) + natural(crossingX + bank, crossingZ)) / 2;
  const valley = x => valleyAxisAt(x, region);
  region.west = planRouteSide(-1, region, natural, valley);
  region.east = planRouteSide(1, region, natural, valley);
  region.junctionZ = mainRoadZ(branchX, region);
  region.junctionY = roadGrade(branchX, region);

  // Pick the gentlest terrace along the village spur, away from the canyon rim.
  let best = Infinity;
  let villageAlong = branchLength;
  for (const change of [0, -96, 96, -160, 160]) {
    region.branchLength = branchLength + change;
    const point = branchRoadPoint(region.branchLength, region);
    const samples = [[0, 0], [-48, 0], [48, 0], [0, -48], [0, 48]]
      .map(([dx, dz]) => natural(point.x + dx, point.z + dz));
    const height = samples.reduce((sum, y) => sum + y, 0) / samples.length;
    const cost = Math.max(...samples) - Math.min(...samples) + Math.abs(height - region.junctionY) * 0.3 +
      Math.abs(change) * 0.012;
    if (cost < best) {
      best = cost;
      region.village = point;
      region.villageY = height;
      villageAlong = region.branchLength;
    }
  }
  region.branchLength = villageAlong;
  return region;
}

export function mainRoadZ(x, region) {
  const d = x - region.crossingX;
  return routeCenter((d < 0 ? region.west : region.east).centers, Math.abs(d));
}

export function roadGrade(x, region) {
  const d = x - region.crossingX;
  return routeElevation((d < 0 ? region.west : region.east).grades, Math.abs(d),
    () => regionalLand(x, mainRoadZ(x, region), region));
}

export function riverX(z, region) {
  const d = z - region.crossingZ;
  const seed = region.terrainSeed;
  const broad = 2 * noise(d / 495, 2.8, seed ^ 0x74812) - 1;
  const bends = 2 * noise(d / 182, 4.2, seed ^ 0x96741) - 1;
  return region.crossingX + (region.riverBend * (1.25 * broad + 0.36 * bends)) *
    blend(65, 370, Math.abs(d));
}

export function riverWidth(z, region, side) {
  const d = z - region.crossingZ;
  const varied = noise(d / 164, side * 7.3, region.terrainSeed ^ 0xc81c);
  return 19 + (varied - 0.39) * 23 * blend(70, 285, Math.abs(d));
}

export function riverPresence(z, region) {
  return 1 - blend(region.halfExtent + 1350, region.halfExtent + 2100, Math.abs(z - region.crossingZ));
}

export function branchRoadPoint(along, region) {
  const t = Math.max(0, Math.min(1, along / region.branchLength));
  return {
    x: region.branchX + region.branchSide * 82 * (1 - Math.cos(t * Math.PI / 2)),
    z: region.junctionZ + along * region.branchSide,
  };
}

export function bridgeSurface(x, z, region) {
  if (Math.abs(x - region.crossingX) > BRIDGE_HALF_SPAN ||
      Math.abs(z - region.crossingZ) > BRIDGE_HALF_WIDTH) return -Infinity;
  return region.bridgeHeight;
}

function valleyAxisAt(x, region) {
  const d = x - region.crossingX;
  const seed = region.terrainSeed;
  const bends = 630 * (noise(d / 810, 2.4, seed ^ 0x731c) - 0.5) +
    180 * (noise(d / 420, 1.2, seed ^ 0x19c2) - 0.5);
  return region.crossingZ + bends * blend(115, 690, Math.abs(d));
}

export function regionalLand(x, z, region, details = false) {
  const seed = region.terrainSeed;
  const grain = noise(x / 96, z / 96, seed ^ 0x649d);
  const background = noise(x / 920, z / 920, seed ^ 0xb731);
  const basin = 1 - blend(310, 1030, Math.hypot(x - region.ridgeX, z - region.crossingZ - 520));
  const dx = x - region.ridgeX + 150 * (background - 0.5);
  const dz = z - region.ridgeZ + 155 * (noise(x / 460, z / 460, seed ^ 0x5284) - 0.5);
  const cos = Math.cos(region.ridgeAngle);
  const sin = Math.sin(region.ridgeAngle);
  const ridge = 1 - blend(0.22, 1.11, Math.hypot((dx * cos + dz * sin) / 870, (dz * cos - dx * sin) / 295));
  // Broad erosion valleys leave connected low ground between the mountain ranges.
  const valleySide = Math.abs(z - valleyAxisAt(x, region));
  const rangeFoot = blend(185, 620, valleySide);
  const mound = blend(0.50, 0.83, background) * (1 - 0.87 * basin) * (0.13 + 0.87 * rangeFoot);
  const rockNoise = noise(x / 185, z / 185, seed ^ 0x38a1);
  const riverCenter = riverX(z, region);
  const riverDistance = Math.abs(x - riverCenter);
  const river = riverPresence(z, region);
  const side = x < riverCenter ? -1 : 1;
  const d = Math.abs(z - region.crossingZ);
  const outerWander = blend(80, 330, d);
  const bank = noise(z / 285, side * 5.1, seed ^ 0x95fa);
  const bench = noise(z / 94, side * 12.6, seed ^ 0x8161);
  const innerWall = 29 + outerWander * (bank * 34 + (bench - 0.5) * 17);
  const outerWall = 85 + outerWander * (bank * 81 + bench * 21);
  const canyon = river * (1 - blend(innerWall, outerWall, riverDistance));
  const channel = river * (1 - blend(7, riverWidth(z, region, side), riverDistance));
  const plateau = 42 + 25 * background + (grain - 0.5) * (3 + 10 * (1 - basin));
  const fractures = noise((x + z * 0.38) / 57, (z - x * 0.38) / 132, seed ^ 0x965d);
  const gullies = 1 - blend(0.025, 0.21, Math.abs(fractures - 0.46));
  const far = blend(680, 2050, Math.hypot((x - region.crossingX) * 0.76, z - region.crossingZ));
  const ranges = blend(0.43, 0.75, noise((x + z * 0.35) / 1460, (z - x * 0.23) / 810, seed ^ 0x84a6));
  const crests = 1 - Math.abs(2 * noise((x + 0.44 * z) / 467, (z - x * 0.17) / 425, seed ^ 0xce46) - 1);
  const mountains = far * ranges * (68 + 275 * crests ** 2) * rangeFoot * (1 - 0.42 * basin);
  const ridgeHeight = ridge * region.ridgeHeight * (0.58 + 0.58 * rockNoise);
  const rockHeight = ridgeHeight * (0.05 + 0.95 * blend(125, 310, riverDistance)) + 118 * mound + mountains;
  const relief = plateau + rockHeight + ridge * (grain * 14 - gullies * 11);
  const bankTexture = noise(x / 31, z / 71, seed ^ 0x7624);
  const shore = blend(14, 36, riverDistance);
  const terrace = outerWander * (bench - 0.42 + 0.7 * (bankTexture - 0.5)) * 8 * shore;
  const canyonFloor = 20 + 4 * grain + terrace - channel * 17;
  const height = relief + (canyonFloor - relief) * canyon;
  if (!details) return height;
  const strata = 0.34 + 0.34 * noise((relief + 0.1 * x - 0.07 * z) / 28, (x - z) / 185, seed ^ 0x192a);
  const upland = Math.max(ridge, mound, mountains / 285, canyon * (1 - channel));
  const wash = Math.max(channel, basin * blend(0.59, 0.83, grain) * 0.6);
  const gravelBar = canyon * (1 - channel) * (0.28 + 0.72 * blend(0.24, 0.68, 0.56 * bench + 0.44 * bankTexture));
  return { height, upland, wash, fan: basin * (1 - ridge) * grain, gravelBar, bedEdge: strata };
}

export function regionalTerrain(x, z, region, roadBed) {
  const mainZ = mainRoadZ(x, region);
  const mainSlope = (mainRoadZ(x + 1, region) - mainRoadZ(x - 1, region)) / 2;
  const mainAcross = (z - mainZ) / Math.hypot(1, mainSlope);
  const branchAlong = (z - region.junctionZ) * region.branchSide;
  const branch = branchRoadPoint(branchAlong, region);
  const branchSlope = 82 * Math.PI / (2 * region.branchLength) *
    Math.sin(Math.max(0, Math.min(1, branchAlong / region.branchLength)) * Math.PI / 2);
  const branchAcross = (x - branch.x) / Math.hypot(1, branchSlope);
  const branchDistance = Math.hypot(branchAcross, Math.max(0, -branchAlong, branchAlong - region.branchLength));
  const roadDistance = Math.min(Math.abs(mainAcross), branchDistance);
  const site = 1 - blend(region.villageRadius * 0.65, region.villageRadius + 85,
    Math.hypot(x - region.village.x, z - region.village.z));
  const land = regionalLand(x, z, region, true);
  let height = land.height + (region.villageY - land.height) * site;
  const crossingDistance = Math.abs(x - region.crossingX);
  const cutout = blend(BRIDGE_HALF_SPAN - 32, BRIDGE_HALF_SPAN - 3, crossingDistance);
  let mainBed = 0;
  let branchBed = 0;
  if (branchDistance < roadBed + 32) {
    const t = Math.max(0, Math.min(region.branchLength, branchAlong));
    const before = branchRoadPoint(t - 16, region);
    const after = branchRoadPoint(t + 16, region);
    const y = (regionalLand(before.x, before.z, region) + 2 * regionalLand(branch.x, branch.z, region) +
      regionalLand(after.x, after.z, region)) / 4;
    const nearJunction = 1 - blend(4, 108, t);
    const nearVillage = 1 - blend(24, 112, region.branchLength - t);
    const grade = y + (region.junctionY - y) * nearJunction + (region.villageY - y) * nearVillage;
    branchBed = 1 - blend(roadBed, roadBed + 9 + Math.min(23, 1.5 * Math.abs(grade - height)), branchDistance);
    height += (grade - height) * branchBed;
  }
  if (Math.abs(mainAcross) < roadBed + 43 && cutout > 0) {
    const grade = roadGrade(x, region);
    const shoulder = 10 + Math.min(33, 1.65 * Math.abs(grade - height));
    mainBed = (1 - blend(roadBed, roadBed + shoulder, Math.abs(mainAcross))) * cutout;
    height += (grade - height) * mainBed;
  }
  if (crossingDistance < BRIDGE_HALF_SPAN) {
    // Clear the deck across both lanes, including at the terrain mesh's outer samples.
    const underDeck = 1 - blend(BRIDGE_HALF_WIDTH + 5, BRIDGE_HALF_WIDTH + 19, Math.abs(mainAcross));
    const clearance = 1.8 * (1 - blend(BRIDGE_HALF_SPAN - 16, BRIDGE_HALF_SPAN, crossingDistance));
    height -= Math.max(0, height - region.bridgeHeight + clearance) * underDeck;
  }
  const upland = land.upland * (1 - site) * (1 - Math.max(mainBed, branchBed));
  return { ...land, height, site, upland, roadDistance, mainAcross, branchAcross, branchAlong };
}

export function bridgeDeck(region) {
  const x = region.crossingX;
  const z = region.crossingZ;
  const y = region.bridgeHeight;
  const a = BRIDGE_HALF_SPAN;
  const b = BRIDGE_HALF_WIDTH;
  return {
    vertices: Float32Array.of(x - a, y, z - b, x - a, y, z + b, x + a, y, z - b, x + a, y, z + b),
    triangles: Uint32Array.of(0, 1, 2, 2, 1, 3),
  };
}
