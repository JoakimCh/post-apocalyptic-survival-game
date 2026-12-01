import {
  CHUNK_SIZE, REGION_SIZE, ROAD_HALF_WIDTH, ROAD_SHOULDER, heightAt,
  randomAt, regionAtWorld, worldAtRegion,
} from './terrain.js?v=valley-roads-2';

const SLOTS_PER_ROAD = 8;
export const CAR_WIDTH = 1.8;
export const CAR_LENGTH = 4.2;

export function wrecksForChunk(cx, cz, seed) {
  const left = cx * CHUNK_SIZE;
  const top = cz * CHUNK_SIZE;
  const { u, v } = regionAtWorld(left + CHUNK_SIZE / 2, top + CHUNK_SIZE / 2, seed);
  const wrecks = [];
  const shoulder = (ROAD_HALF_WIDTH + ROAD_SHOULDER + 1.6) / REGION_SIZE;
  for (const acrossX of [true, false]) {
    const along = acrossX ? u : v;
    const across = acrossX ? v : u;
    const lane = Math.round(across);
    if (Math.abs(across - lane) > 0.10) continue;
    const nearestSlot = Math.floor(along * SLOTS_PER_ROAD);
    for (let slot = nearestSlot - 1; slot <= nearestSlot + 1; slot++) {
      const salt = seed ^ (acrossX ? 0x2392a : 0x91f3d);
      if (randomAt(slot, lane, salt) > 0.42) continue;
      const distance = (slot + 0.5 + (randomAt(slot, lane, salt ^ 0x514db) - 0.5) * 0.3) / SLOTS_PER_ROAD;
      const offset = randomAt(slot, lane, salt ^ 0x9f0f1) > 0.5 ? shoulder : -shoulder;
      const { x, z } = acrossX ? worldAtRegion(distance, lane + offset, seed)
        : worldAtRegion(lane + offset, distance, seed);
      if (x < left || x >= left + CHUNK_SIZE || z < top || z >= top + CHUNK_SIZE) continue;
      const angle = randomAt(slot, lane, salt ^ 0x280ac);
      const yaw = (acrossX ? -Math.PI / 2 : 0) + (angle > 0.5 ? Math.PI : 0) + (angle - 0.5) * 0.62;
      wrecks.push({ x, z, yaw, style: Math.floor(randomAt(slot, lane, salt ^ 0x3510d) * 3) });
    }
  }
  return wrecks;
}

export function parkedCar(seed) {
  const point = worldAtRegion(0.027, ROAD_HALF_WIDTH * 0.5 / REGION_SIZE, seed);
  const ahead = worldAtRegion(0.037, ROAD_HALF_WIDTH * 0.5 / REGION_SIZE, seed);
  return { ...point, yaw: Math.atan2(point.x - ahead.x, point.z - ahead.z), speed: 0 };
}

export function advanceCar(car, delta, throttle, steer, seed, wrecks) {
  const roadSpeed = 25;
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
  const climb = heightAt(x, z, seed) - heightAt(car.x, car.z, seed);
  const hitsWreck = wrecks.some(wreck => {
    const next = Math.hypot(wreck.x - x, wreck.z - z);
    return next < 2.65 && next < Math.hypot(wreck.x - car.x, wreck.z - car.z);
  });
  if (climb > 0.48 * distance || hitsWreck) {
    car.speed = 0;
    return;
  }
  car.x = x;
  car.z = z;
}
