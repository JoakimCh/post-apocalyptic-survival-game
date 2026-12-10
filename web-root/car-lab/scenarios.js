import { BOXES, LANES, RAMP } from './lab-world.js?v=car-lab-1';

// Scripted drives for comparing the physics modes on the same ground. Each takes a fresh car
// (from `make(start)`), drives it at 60 frames a second with a simple driver, and returns a few
// numbers. Pure functions of the car: they run the same in Node and on the lab page.
export const FRAME = 1 / 60;
const KMH = 1 / 3.6;

function heading(q) {
  const [x, y, z, w] = q;
  return [-2 * (x * z + y * w), 2 * (x * x + y * y) - 1];
}
function upY(q) {
  const [x, , z] = q;
  return 1 - 2 * (x * x + z * z);
}

// Follows a path x(z) northwards at a target speed. Returns the controls for this frame.
function driver(car, pathX, targetSpeed) {
  const { x, z, q } = car.pose;
  const [fx, fz] = heading(q);
  const ahead = Math.max(6, Math.abs(car.forwardSpeed) * 0.8);
  const tz = z - ahead;
  const dx = pathX(tz) - x;
  const dz = tz - z;
  const error = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
  car.controls.steer = Math.max(-1, Math.min(1, error * 2.5));
  car.controls.throttle = targetSpeed === null ? -1 : Math.max(-1, Math.min(1, (targetSpeed - car.forwardSpeed) * 0.5));
}

async function run(make, start, seconds, frame) {
  const car = await make(start);
  let time = 0;
  let cost = 0;
  let frames = 0;
  try {
    while (time < seconds) {
      if (frame(car, time) === false) break;
      const t0 = performance.now();
      car.step(FRAME);
      cost += performance.now() - t0;
      frames++;
      time += FRAME;
      const { x, y, z } = car.pose;
      if (!Number.isFinite(x + y + z)) return { time, broken: true };
    }
  } finally {
    car.dispose();
  }
  return { time, stepMs: cost / Math.max(1, frames) };
}

const round = (value, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;

export const SCENARIOS = {
  // Full throttle from rest on the straight: seconds to 100 km/h.
  async acceleration(make) {
    let reached = null;
    const result = await run(make, { x: LANES.straight, z: 20, yaw: 0 }, 20, (car, time) => {
      driver(car, () => LANES.straight, 60);
      if (car.forwardSpeed >= 100 * KMH) { reached = time; return false; }
    });
    return { to100s: reached === null ? null : round(reached), stepMs: round(result.stepMs, 3) };
  },
  // From 100 km/h, full braking on asphalt: metres to a stop (1 g is 39 m).
  async braking(make) {
    let from = null;
    let distance = null;
    const result = await run(make, { x: LANES.straight, z: 20, yaw: 0 }, 25, car => {
      if (from === null) {
        driver(car, () => LANES.straight, 120 * KMH);
        if (car.forwardSpeed >= 100 * KMH) from = car.pose.z;
        return;
      }
      driver(car, () => LANES.straight, null);
      if (car.forwardSpeed < 0.3) { distance = from - car.pose.z; return false; }
    });
    return { brake100m: distance === null ? null : round(distance), stepMs: round(result.stepMs, 3) };
  },
  // Weave between the posts at 50 km/h: time, posts touched and peak sideways g.
  async slalom(make) {
    const posts = BOXES.filter(box => box.x === LANES.slalom);
    const path = z => LANES.slalom + 2.6 * Math.cos(Math.PI * (-40 - z) / 18);
    let touched = new Set();
    let peak = 0;
    let last = null;
    let through = null;
    const result = await run(make, { x: path(10), z: 10, yaw: 0 }, 30, (car, time) => {
      driver(car, path, 50 * KMH);
      const { x, z, q } = car.pose;
      for (const [i, post] of posts.entries()) {
        // Touching: the post's centre comes within the body's half width plus its own.
        const [fx, fz] = heading(q);
        const along = (post.x - x) * fx + (post.z - z) * fz;
        const across = (post.x - x) * -fz + (post.z - z) * fx;
        if (Math.abs(along) < 2.1 && Math.abs(across) < 1.0) touched.add(i);
      }
      const h = Math.atan2(...heading(q));
      if (last) {
        const turn = Math.atan2(Math.sin(h - last.h), Math.cos(h - last.h)) / FRAME;
        peak = Math.max(peak, Math.abs(turn * car.speed) / 9.81);
      }
      last = { h };
      if (z < posts.at(-1).z - 15) { through = time; return false; }
    });
    return { slalomS: through === null ? null : round(through), postsTouched: touched.size, peakG: round(peak, 2), stepMs: round(result.stepMs, 3) };
  },
  // Over the ramp at 60 km/h: time in the air, worst tilt, and whether it lands upright.
  async jump(make) {
    let air = 0;
    let tilt = 0;
    let landedAt = null;
    let upright = true;
    const result = await run(make, { x: LANES.ramp, z: -90, yaw: 0 }, 12, car => {
      driver(car, () => LANES.ramp, 60 * KMH);
      const { z, q } = car.pose;
      const flying = car.wheels.every(wheel => !wheel.contact);
      if (flying && z < RAMP.z0) air += FRAME;
      if (!flying && air > 0 && landedAt === null) landedAt = z;
      const up = upY(q);
      tilt = Math.max(tilt, Math.acos(Math.max(-1, Math.min(1, up))) * 180 / Math.PI);
      if (up < 0.5) upright = false;
      if (z < RAMP.z1 - 45) return false;
    });
    return { airS: round(air, 2), jumpM: landedAt === null ? null : round(RAMP.z1 - landedAt), maxTiltDeg: round(tilt), upright, stepMs: round(result.stepMs, 3) };
  },
  // Into the wall at 30 km/h, then let go: how far the nose gets into it and how fast it bounces.
  async wall(make) {
    const wall = BOXES[0];
    const face = wall.z + wall.hz;
    let deepest = 0;
    let rebound = 0;
    let hit = false;
    const result = await run(make, { x: LANES.wall, z: -150, yaw: 0 }, 10, car => {
      const nose = car.pose.z - 1.95;
      if (!hit && nose < face + 0.05) hit = true;
      if (!hit) driver(car, () => LANES.wall, 30 * KMH);
      else { car.controls.throttle = 0; car.controls.steer = 0; }
      deepest = Math.max(deepest, face - nose);
      if (hit) rebound = Math.max(rebound, -car.forwardSpeed);
    });
    return { intoWallM: round(deepest, 2), reboundKmh: round(rebound * 3.6), stepMs: round(result.stepMs, 3) };
  },
  // Through the bumps at 40 km/h: the worst tilt and how far it wanders from the lane.
  async bumps(make) {
    let tilt = 0;
    let wander = 0;
    const result = await run(make, { x: LANES.bumps, z: -20, yaw: 0 }, 20, car => {
      driver(car, () => LANES.bumps, 40 * KMH);
      const { x, z, q } = car.pose;
      tilt = Math.max(tilt, Math.acos(Math.min(1, upY(q))) * 180 / Math.PI);
      if (z < -40) wander = Math.max(wander, Math.abs(x - LANES.bumps));
      if (z < -205) return false;
    });
    return { maxTiltDeg: round(tilt), laneWanderM: round(wander, 2), stepMs: round(result.stepMs, 3) };
  },
};

// Every scenario for one mode: { name: result }.
export async function runAll(make) {
  const results = {};
  for (const [name, scenario] of Object.entries(SCENARIOS)) results[name] = await scenario(make);
  return results;
}
