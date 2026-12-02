import { roadsideBlocksMove } from './roadside-sites.js?v=roadside-stops-1';
import { mosaicDistrictAt, mosaicRoadOpen } from './mosaic-layout.js?v=roadside-stops-1';
import { BRIDGE_HALF_SPAN, BRIDGE_HALF_WIDTH, bridgeSurface, mainRoadZ } from './regional-layout.js?v=roadside-stops-1';
import {
  CHUNK_SIZE, REGION_SIZE, ROAD_HALF_WIDTH, ROAD_SHOULDER, heightAt,
  raisedRoad, randomAt, regionAtWorld, worldAtRegion,
} from './terrain.js?v=roadside-stops-1';

import { TOP_SPEED } from './drivetrain.js?v=roadside-stops-1';

const SLOTS_PER_ROAD = 8;
export const CAR_WIDTH = 1.8;
export const CAR_LENGTH = 4.2;
export const WRECK_TYPES = [
  { length: 3.65, width: 1.65, height: 1.37 },
  { length: 4.40, width: 1.82, height: 1.64 },
  { length: 4.70, width: 1.89, height: 1.82 },
  { length: 4.86, width: 1.92, height: 2.00 },
];

export function wrecksForChunk(cx, cz, seed, region) {
  const left = cx * CHUNK_SIZE;
  const top = cz * CHUNK_SIZE;
  if (region?.kind === 'canyon') {
    const wrecks = [];
    const spacing = 144;
    for (let slot = Math.floor(left / spacing); slot <= Math.floor((left + CHUNK_SIZE) / spacing); slot++) {
      if (randomAt(slot, 0, seed ^ 0x2392a) > 0.48) continue;
      const x = (slot + 0.2 + 0.6 * randomAt(slot, 1, seed)) * spacing;
      if (x < left || x >= left + CHUNK_SIZE || Math.abs(x - region.crossingX) < 160 ||
          Math.abs(x - region.branchX) < 30) continue;
      const side = randomAt(slot, 2, seed) < 0.5 ? -1 : 1;
      const z = mainRoadZ(x, region) + side * (ROAD_HALF_WIDTH + ROAD_SHOULDER + 2.1);
      if (z < top || z >= top + CHUNK_SIZE) continue;
      const yaw = Math.atan2(-2, mainRoadZ(x - 1, region) - mainRoadZ(x + 1, region)) + side * 0.2;
      wrecks.push({ x, z, yaw, style: Math.floor(randomAt(slot, 3, seed) * WRECK_TYPES.length) });
    }
    return wrecks;
  }
  const { u, v } = regionAtWorld(left + CHUNK_SIZE / 2, top + CHUNK_SIZE / 2, seed);
  const wrecks = [];
  const shoulder = (ROAD_HALF_WIDTH + ROAD_SHOULDER + 1.6) / REGION_SIZE;
  for (const acrossX of [true, false]) {
    const along = acrossX ? u : v;
    const across = acrossX ? v : u;
    const lane = Math.round(across);
    if (Math.abs(across - lane) > 0.13) continue;
    const nearestSlot = Math.floor(along * SLOTS_PER_ROAD);
    for (let slot = nearestSlot - 1; slot <= nearestSlot + 1; slot++) {
      const salt = seed ^ (acrossX ? 0x2392a : 0x91f3d);
      if (randomAt(slot, lane, salt) > 0.42) continue;
      const distance = (slot + 0.5 + (randomAt(slot, lane, salt ^ 0x514db) - 0.5) * 0.3) / SLOTS_PER_ROAD;
      const side = randomAt(slot, lane, salt ^ 0x9f0f1) > 0.5 ? 1 : -1;
      if (region?.kind === 'mosaic' &&
          !mosaicRoadOpen(acrossX ? distance : lane, acrossX ? lane : distance, acrossX, seed)) continue;
      const offset = side * shoulder;
      if (guardedRoad(distance * REGION_SIZE, lane, acrossX, side, seed)) continue;
      const { x, z } = roadPoint(distance * REGION_SIZE, lane, acrossX, offset * REGION_SIZE, seed);
      if (x < left || x >= left + CHUNK_SIZE || z < top || z >= top + CHUNK_SIZE) continue;
      const angle = randomAt(slot, lane, salt ^ 0x280ac);
      const ahead = roadPoint(distance * REGION_SIZE + 2, lane, acrossX, offset * REGION_SIZE, seed);
      const yaw = Math.atan2(x - ahead.x, z - ahead.z) + (angle > 0.5 ? Math.PI : 0) + (angle - 0.5) * 0.62;
      const style = Math.floor(randomAt(slot, lane, salt ^ 0x3510d) * WRECK_TYPES.length);
      wrecks.push({ x, z, yaw, style });
    }
  }
  return wrecks;
}

const RAIL_STEP = 5;

function roadPoint(along, lane, acrossX, cross, seed) {
  return acrossX ? worldAtRegion(along / REGION_SIZE, lane + cross / REGION_SIZE, seed)
    : worldAtRegion(lane + cross / REGION_SIZE, along / REGION_SIZE, seed);
}

function guardedRoad(along, lane, acrossX, side, seed) {
  const junction = Math.abs(along - Math.round(along / REGION_SIZE) * REGION_SIZE);
  if (junction < 225) return false;
  const hill = raisedRoad(along, lane, acrossX, seed);
  return hill.height > 8 && Math.abs(hill.bank) > 0.35 && side === hill.side;
}

export function guardrailsForChunk(cx, cz, seed, region) {
  const left = cx * CHUNK_SIZE;
  const top = cz * CHUNK_SIZE;
  if (region?.kind === 'canyon') {
    const rails = [];
    const start = region.crossingX - BRIDGE_HALF_SPAN;
    const end = region.crossingX + BRIDGE_HALF_SPAN;
    if (left > end || left + CHUNK_SIZE <= start) return rails;
    for (const side of [-1, 1]) {
      const z = region.crossingZ + side * (BRIDGE_HALF_WIDTH - 0.18);
      if (z < top || z >= top + CHUNK_SIZE) continue;
      const y = region.bridgeHeight;
      for (let ax = start; ax < end; ax += RAIL_STEP) {
        const bx = Math.min(ax + RAIL_STEP, end);
        const middle = (ax + bx) / 2;
        if (middle >= left && middle < left + CHUNK_SIZE) {
          rails.push({ a: { x: ax, y, z }, b: { x: bx, y, z } });
        }
      }
    }
    return rails;
  }
  const { u, v } = regionAtWorld(left + CHUNK_SIZE / 2, top + CHUNK_SIZE / 2, seed);
  const rails = [];
  for (const acrossX of [true, false]) {
    const along = (acrossX ? u : v) * REGION_SIZE;
    const across = acrossX ? v : u;
    const lane = Math.round(across);
    if (Math.abs(across - lane) > 0.13) continue;
    const reach = CHUNK_SIZE * 0.95;
    for (let slot = Math.floor((along - reach) / RAIL_STEP); slot <= Math.ceil((along + reach) / RAIL_STEP); slot++) {
      const middle = (slot + 0.5) * RAIL_STEP;
      if (region?.kind === 'mosaic' &&
          !mosaicRoadOpen(acrossX ? middle / REGION_SIZE : lane, acrossX ? lane : middle / REGION_SIZE, acrossX, seed)) continue;
      const side = raisedRoad(middle, lane, acrossX, seed).side;
      if (!guardedRoad(middle, lane, acrossX, side, seed)) continue;
      const cross = side * (ROAD_HALF_WIDTH + ROAD_SHOULDER + 0.55);
      const center = roadPoint(middle, lane, acrossX, cross, seed);
      if (center.x < left || center.x >= left + CHUNK_SIZE || center.z < top || center.z >= top + CHUNK_SIZE) continue;
      const below = roadPoint(middle, lane, acrossX, cross + side * 13, seed);
      if (heightAt(center.x, center.z, seed, region) - heightAt(below.x, below.z, seed, region) < 2.3) continue;
      const a = roadPoint(slot * RAIL_STEP, lane, acrossX, cross, seed);
      const b = roadPoint((slot + 1) * RAIL_STEP, lane, acrossX, cross, seed);
      rails.push({
        a: { ...a, y: heightAt(a.x, a.z, seed, region) },
        b: { ...b, y: heightAt(b.x, b.z, seed, region) },
      });
    }
  }
  return rails;
}

export const RAIL_HEIGHT = 0.31;
export const RAIL_WIDTH = 0.24;

export function railSpan({ a, b }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2 + 0.75,
    z: (a.z + b.z) / 2,
    length: Math.hypot(dx, dy, dz),
    yaw: Math.atan2(dx, dz),
    pitch: -Math.atan2(dy, Math.hypot(dx, dz)),
  };
}

export function parkedCar(seed, region, firstStop) {
  if (region?.kind === 'canyon') {
    const x = region.crossingX - 410;
    const z = mainRoadZ(x, region) + ROAD_HALF_WIDTH * 0.5;
    return { x, z, yaw: Math.atan2(-2, mainRoadZ(x - 1, region) - mainRoadZ(x + 1, region)), speed: 0 };
  }
  if (firstStop) {
    const { u, v, acrossX } = firstStop;
    const along = acrossX ? u : v;
    const lane = acrossX ? v : u;
    const direction = along - Math.floor(along) > 0.35 ? 1 : -1;
    const start = along - direction * 220 / REGION_SIZE;
    const cross = -direction * ROAD_HALF_WIDTH * 0.5 * (acrossX ? -1 : 1);
    const point = roadPoint(start * REGION_SIZE, lane, acrossX, cross, seed);
    const ahead = roadPoint(start * REGION_SIZE + direction * 8, lane, acrossX, cross, seed);
    return { ...point, yaw: Math.atan2(point.x - ahead.x, point.z - ahead.z), speed: 0 };
  }
  if (region?.kind === 'mosaic') {
    const { ridgeU, ridgeV, alongU } = mosaicDistrictAt(0, 0, seed);
    const lane = (ROAD_HALF_WIDTH * 0.5) / REGION_SIZE;
    const u = ridgeU + (alongU ? 0.16 : lane);
    const v = ridgeV + (alongU ? lane : 0.16);
    const point = worldAtRegion(u, v, seed);
    const ahead = worldAtRegion(u + (alongU ? 0.01 : 0), v + (alongU ? 0 : 0.01), seed);
    return { ...point, yaw: Math.atan2(point.x - ahead.x, point.z - ahead.z), speed: 0 };
  }
  const point = worldAtRegion(0.027, ROAD_HALF_WIDTH * 0.5 / REGION_SIZE, seed);
  const ahead = worldAtRegion(0.037, ROAD_HALF_WIDTH * 0.5 / REGION_SIZE, seed);
  return { ...point, yaw: Math.atan2(point.x - ahead.x, point.z - ahead.z), speed: 0 };
}

export function advanceCar(car, delta, throttle, steer, seed, wrecks, region, obstacles = []) {
  const roadSpeed = TOP_SPEED;
  const reverseSpeed = 7;
  const acceleration = throttle === 0 ? 0
    : car.speed * throttle < 0 ? 13 : throttle > 0 ? 7 : 4.5;
  car.speed = Math.max(-reverseSpeed, Math.min(roadSpeed, car.speed + throttle * acceleration * delta));
  const drag = (throttle === 0 ? 4.5 : 0.75) * delta;
  car.speed = Math.sign(car.speed) * Math.max(0, Math.abs(car.speed) - drag);
  car.yaw -= steer * car.speed / (4.2 + Math.abs(car.speed) * 0.42) * delta;
  const x = car.x - Math.sin(car.yaw) * car.speed * delta;
  const z = car.z - Math.cos(car.yaw) * car.speed * delta;
  const distance = Math.abs(car.speed) * delta;
  if (distance === 0) return;
  const roadHeight = (px, pz) => Math.max(heightAt(px, pz, seed, region),
    region?.kind === 'canyon' ? bridgeSurface(px, pz, region) : -Infinity);
  const climb = roadHeight(x, z) - roadHeight(car.x, car.z);
  const hitsWreck = wrecks.some(wreck => {
    const next = Math.hypot(wreck.x - x, wreck.z - z);
    return next < 2.65 && next < Math.hypot(wreck.x - car.x, wreck.z - car.z);
  });
  if (climb > 0.48 * distance || hitsWreck || obstacles.some(obstacle => roadsideBlocksMove(obstacle, x, z, car.x, car.z))) {
    car.speed = 0;
    return;
  }
  car.x = x;
  car.z = z;
}
