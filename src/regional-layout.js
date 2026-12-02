import { noise, randomAt } from './terrain-noise.js?v=canyon-region-1';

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
    ...definition, crossingX, crossingZ, branchX, branchSide, branchLength, terrainSeed: layoutSeed,
    bend: 240 + varied(6, 105),
    phase: varied(7, Math.PI),
    riverBend: 85 + varied(8, 32),
    ridgeAngle: varied(9, 0.38),
    ridgeX: crossingX - 850 + varied(10, 110),
    ridgeZ: crossingZ - 470 + varied(11, 95),
    bridgeHeight: 54 + varied(12, 4),
  };
  region.junctionZ = mainRoadZ(branchX, region);
  region.village = branchRoadPoint(branchLength, region);
  return region;
}

export function mainRoadZ(x, region) {
  const d = x - region.crossingX;
  const approach = 1 - blend(0, 1160, Math.abs(d + 640));
  const bend = region.bend * approach + 90 * Math.sin(d / 485 + region.phase);
  return region.crossingZ + bend * blend(100, 360, Math.abs(d));
}

export function roadGrade(x, region) {
  const d = x - region.crossingX;
  return region.bridgeHeight + 8 * Math.sin(d / 280) * blend(110, 410, Math.abs(d))
    + 9 * Math.sin(d / 710) * blend(110, 510, Math.abs(d));
}

export function riverX(z, region) {
  const d = z - region.crossingZ;
  return region.crossingX + region.riverBend * Math.sin(d / 255 + region.phase)
    * blend(55, 440, Math.abs(d));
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

export function regionalTerrain(x, z, region, roadBed) {
  const seed = region.terrainSeed;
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
  const villageY = roadGrade(region.branchX, region);
  const grain = noise(x / 96, z / 96, seed ^ 0x649d);
  const background = noise(x / 920, z / 920, seed ^ 0xb731);
  const basin = 1 - blend(310, 1030, Math.hypot(x - region.ridgeX, z - region.crossingZ - 520));
  const dx = x - region.ridgeX + 150 * (background - 0.5);
  const dz = z - region.ridgeZ + 155 * (noise(x / 460, z / 460, seed ^ 0x5284) - 0.5);
  const cos = Math.cos(region.ridgeAngle);
  const sin = Math.sin(region.ridgeAngle);
  const ridge = 1 - blend(0.22, 1.11, Math.hypot((dx * cos + dz * sin) / 870, (dz * cos - dx * sin) / 295));
  const mound = blend(0.50, 0.83, background) * (1 - 0.87 * basin);
  const rockNoise = noise(x / 185, z / 185, seed ^ 0x38a1);
  const riverDistance = Math.abs(x - riverX(z, region));
  const river = riverPresence(z, region);
  const canyon = river * (1 - blend(42, 107 + 26 * rockNoise, riverDistance));
  const channel = river * (1 - blend(10, 26, riverDistance));
  const plateau = 42 + 25 * background + (grain - 0.5) * (3 + 10 * (1 - basin));
  const fractures = noise((x + z * 0.38) / 57, (z - x * 0.38) / 132, seed ^ 0x965d);
  const gullies = 1 - blend(0.025, 0.21, Math.abs(fractures - 0.46));
  const rockHeight = ridge * region.ridgeHeight * (0.58 + 0.58 * rockNoise) + 118 * mound;
  const relief = plateau + rockHeight + ridge * (grain * 14 - gullies * 11);
  const strata = 0.34 + 0.34 * noise((relief + 0.1 * x - 0.07 * z) / 28, (x - z) / 185, seed ^ 0x192a);
  const canyonFloor = 20 + 4 * grain - channel * 17;
  let height = relief + (canyonFloor - relief) * canyon;
  height += (villageY - height) * site;
  const crossingDistance = Math.abs(x - region.crossingX);
  const cutout = blend(BRIDGE_HALF_SPAN - 32, BRIDGE_HALF_SPAN - 3, crossingDistance);
  const mainBed = (1 - blend(roadBed, roadBed + 47, Math.abs(mainAcross))) * cutout;
  const branchBed = 1 - blend(roadBed, roadBed + 30, branchDistance);
  height += (villageY - height) * branchBed;
  height += (roadGrade(x, region) - height) * mainBed;
  if (crossingDistance < BRIDGE_HALF_SPAN) {
    // Clear the deck across both lanes, including at the terrain mesh's outer samples.
    const underDeck = 1 - blend(BRIDGE_HALF_WIDTH + 5, BRIDGE_HALF_WIDTH + 19, Math.abs(mainAcross));
    const clearance = 1.8 * (1 - blend(BRIDGE_HALF_SPAN - 16, BRIDGE_HALF_SPAN, crossingDistance));
    height -= Math.max(0, height - region.bridgeHeight + clearance) * underDeck;
  }
  const upland = Math.max(ridge, mound, canyon * (1 - channel)) * (1 - site) * (1 - Math.max(mainBed, branchBed));
  const wash = Math.max(channel, basin * blend(0.59, 0.83, grain) * 0.6);
  return {
    height, site, upland, wash, fan: basin * (1 - ridge) * grain,
    gravelBar: canyon * (1 - channel), bedEdge: strata,
    roadDistance, mainAcross, branchAcross, branchAlong,
  };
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
