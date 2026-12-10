import { bridgeAtRegion, bridgeDeckHeight } from '../shared/river-bridge.js?v=roadside-7';
import { roadsideBlocksMove } from '../shared/roadside-sites.js?v=roadside-7';
import { DISTRICT_SIZE, mosaicDistrictAt, mosaicRoadOpen } from '../shared/mosaic-layout.js?v=roadside-7';
import { ridgeRoadPlan, ridgeRoadPointAt } from '../shared/ridge-road.js?v=roadside-7';
import {
  CHUNK_SIZE, REGION_SIZE, ROAD_HALF_WIDTH, ROAD_SHOULDER, heightAt,
  raisedRoad, randomAt, regionAtWorld, worldAtRegion,
} from '../shared/terrain.js?v=roadside-7';

import { TOP_SPEED } from '../shared/drivetrain.js?v=roadside-7';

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
      const bridge = bridgeAtRegion(acrossX ? distance : lane, acrossX ? lane : distance, seed);
      if (bridge && bridge.along < bridge.bridge.halfSpan + 12) continue;
      const offset = side * shoulder;
      if (guardedRoad(distance * REGION_SIZE, lane, acrossX, side, seed)) continue;
      const { x, z } = roadPoint(distance * REGION_SIZE, lane, acrossX, offset * REGION_SIZE, seed);
      // Not beside a guardrail over a drop.
      if (region && fallsAway(roadPoint(distance * REGION_SIZE, lane, acrossX, side * RAIL_OFFSET, seed),
        roadPoint(distance * REGION_SIZE, lane, acrossX, side * (RAIL_OFFSET + 6), seed),
        roadPoint(distance * REGION_SIZE, lane, acrossX, side * (RAIL_OFFSET + 12), seed), seed, region)) continue;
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

// Which way a positive cross offset lies from a highway running up its along coordinate: to the
// left of travel (1) or the right (-1), in the world's x-z plane.
const laneSide = acrossX => acrossX ? 1 : -1;

const RAIL_OFFSET = ROAD_HALF_WIDTH + ROAD_SHOULDER + 0.55;

// Whether the ground falls away beyond a shoulder steeply enough to call for a guardrail: at
// least 3 m within 12 m of the rail line, and already falling 6 m out.
function fallsAway(rail, near, far, seed, region) {
  const top = heightAt(rail.x, rail.z, seed, region);
  return top - heightAt(far.x, far.z, seed, region) > 3 && top - heightAt(near.x, near.z, seed, region) > 0.2;
}

// Every sharp bend has a rail round its outside, drop or not: 1 or -1 for the side (as in
// `side * cross` offsets from a road whose positive side lies to the left of travel), or 0.
// A bend counts as sharp below a radius of about 80 m, judged over 20 m either way.
const SHARP_BEND = 0.25;
function outsideOfBend(before, here, after) {
  const ax = here.x - before.x;
  const az = here.z - before.z;
  const bx = after.x - here.x;
  const bz = after.z - here.z;
  const turn = Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
  return Math.abs(turn) > SHARP_BEND ? -Math.sign(turn) : 0;
}

// Rails come in runs: a single slot missing from a run is filled, and a lone slot is dropped.
function railRuns(needs) {
  return needs.map((need, i) => {
    const before = needs[i - 1] ?? false;
    const after = needs[i + 1] ?? false;
    return need ? before || after : before && after;
  });
}

// Guardrails where a road runs above a drop: on embankments over the valleys, along the open
// side of a pass, and round the switchbacks, on whichever side the ground falls away.
export function guardrailsForChunk(cx, cz, seed, region) {
  const left = cx * CHUNK_SIZE;
  const top = cz * CHUNK_SIZE;
  const inside = ({ x, z }) => x >= left && x < left + CHUNK_SIZE && z >= top && z < top + CHUNK_SIZE;
  const { u, v } = regionAtWorld(left + CHUNK_SIZE / 2, top + CHUNK_SIZE / 2, seed);
  const rails = [];
  const place = (a, b) => rails.push({
    a: { ...a, y: heightAt(a.x, a.z, seed, region) },
    b: { ...b, y: heightAt(b.x, b.z, seed, region) },
  });
  for (const acrossX of [true, false]) {
    const along = (acrossX ? u : v) * REGION_SIZE;
    const across = acrossX ? v : u;
    const lane = Math.round(across);
    if (Math.abs(across - lane) > 0.13) continue;
    const reach = CHUNK_SIZE * 0.95;
    const first = Math.floor((along - reach) / RAIL_STEP) - 1;
    const last = Math.ceil((along + reach) / RAIL_STEP) + 1;
    for (const side of [-1, 1]) {
      const needs = [];
      for (let slot = first; slot <= last; slot++) {
        const middle = (slot + 0.5) * RAIL_STEP;
        const junction = Math.abs(middle - Math.round(middle / REGION_SIZE) * REGION_SIZE);
        let need = junction > 60;
        if (need && region?.kind === 'mosaic') {
          need = mosaicRoadOpen(acrossX ? middle / REGION_SIZE : lane, acrossX ? lane : middle / REGION_SIZE, acrossX, seed);
        }
        const bridge = need && bridgeAtRegion(acrossX ? middle / REGION_SIZE : lane,
          acrossX ? lane : middle / REGION_SIZE, seed);
        if (bridge && bridge.along < bridge.bridge.halfSpan + 8) need = false;
        if (need) {
          const bend = outsideOfBend(roadPoint(middle - 20, lane, acrossX, 0, seed), roadPoint(middle, lane, acrossX, 0, seed),
            roadPoint(middle + 20, lane, acrossX, 0, seed));
          need = guardedRoad(middle, lane, acrossX, side, seed) || bend === laneSide(acrossX) * side ||
            fallsAway(roadPoint(middle, lane, acrossX, side * RAIL_OFFSET, seed),
              roadPoint(middle, lane, acrossX, side * (RAIL_OFFSET + 6), seed),
              roadPoint(middle, lane, acrossX, side * (RAIL_OFFSET + 12), seed), seed, region);
        }
        needs.push(need);
      }
      railRuns(needs).forEach((need, i) => {
        if (!need) return;
        const slot = first + i;
        const cross = side * RAIL_OFFSET;
        if (!inside(roadPoint((slot + 0.5) * RAIL_STEP, lane, acrossX, cross, seed))) return;
        place(roadPoint(slot * RAIL_STEP, lane, acrossX, cross, seed), roadPoint((slot + 1) * RAIL_STEP, lane, acrossX, cross, seed));
      });
    }
  }
  if (region?.kind === 'mosaic') {
    for (let dz = Math.floor(v / DISTRICT_SIZE) - 1; dz <= Math.floor(v / DISTRICT_SIZE) + 1; dz++) {
      for (let dx = Math.floor(u / DISTRICT_SIZE) - 1; dx <= Math.floor(u / DISTRICT_SIZE) + 1; dx++) {
        const { traverse } = mosaicDistrictAt(dx, dz, seed);
        if (traverse) switchbackRails(ridgeRoadPlan(traverse, seed), left, top, seed, region, inside, place);
      }
    }
  }
  return rails;
}

function switchbackRails(plan, left, top, seed, region, inside, place) {
  // The stretch of road that passes near this chunk.
  const margin = 12;
  let from = Infinity;
  let to = -Infinity;
  for (const p of plan.points) {
    if (p.x < left - margin || p.x > left + CHUNK_SIZE + margin || p.z < top - margin || p.z > top + CHUNK_SIZE + margin) continue;
    from = Math.min(from, p.along);
    to = Math.max(to, p.along);
  }
  if (from > to) return;
  const first = Math.max(0, Math.floor((from - 30) / RAIL_STEP) - 1);
  const last = Math.min(Math.floor(plan.length / RAIL_STEP) - 1, Math.ceil((to + 30) / RAIL_STEP) + 1);
  const offset = (along, cross) => {
    const p = ridgeRoadPointAt(plan, along);
    return { x: p.x - p.dz * cross, z: p.z + p.dx * cross };
  };
  for (const side of [-1, 1]) {
    const needs = [];
    for (let slot = first; slot <= last; slot++) {
      const middle = (slot + 0.5) * RAIL_STEP;
      const bend = outsideOfBend(offset(middle - 20, 0), offset(middle, 0), offset(middle + 20, 0));
      needs.push(middle > 45 && middle < plan.length - 45 && (bend === side || fallsAway(offset(middle, side * RAIL_OFFSET),
        offset(middle, side * (RAIL_OFFSET + 6)), offset(middle, side * (RAIL_OFFSET + 12)), seed, region)));
    }
    railRuns(needs).forEach((need, i) => {
      if (!need) return;
      const slot = first + i;
      if (!inside(offset((slot + 0.5) * RAIL_STEP, side * RAIL_OFFSET))) return;
      place(offset(slot * RAIL_STEP, side * RAIL_OFFSET), offset((slot + 1) * RAIL_STEP, side * RAIL_OFFSET));
    });
  }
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
