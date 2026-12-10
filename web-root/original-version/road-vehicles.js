import { bridgeDeckHeight } from '../shared/river-bridge.js?v=roadside-21';
import { roadPoint } from '../shared/road-furniture.js?v=roadside-21';
import { roadsideBlocksMove } from '../shared/roadside-sites.js?v=roadside-21';
import { mosaicDistrictAt } from '../shared/mosaic-layout.js?v=roadside-21';
import {
  CHUNK_SIZE, REGION_SIZE, ROAD_HALF_WIDTH, ROAD_SHOULDER, heightAt,
  raisedRoad, randomAt, regionAtWorld, worldAtRegion,
} from '../shared/terrain.js?v=roadside-21';

import { TOP_SPEED } from '../shared/drivetrain.js?v=roadside-21';

export const CAR_WIDTH = 1.8;
export const CAR_LENGTH = 4.2;
export { guardrailsForChunk, railSpan, RAIL_HEIGHT, RAIL_WIDTH, WRECK_TYPES, wrecksForChunk } from '../shared/road-furniture.js?v=roadside-21';

export function parkedCar(seed, region, firstStop) {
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
  const support = (px, pz) => {
    if (region?.kind === 'mosaic') {
      const { u, v } = regionAtWorld(px, pz, seed);
      const deck = bridgeDeckHeight(u, v, seed);
      if (deck !== undefined) return deck;
    }
    return heightAt(px, pz, seed, region);
  };
  const climb = support(x, z) - support(car.x, car.z);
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
