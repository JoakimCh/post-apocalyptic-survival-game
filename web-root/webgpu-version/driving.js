import { STEP as CAR_STEP } from '../shared/car-physics.js?v=roadside-28';
import { rotate } from './car-model.js?v=native-112-handling';

export function tyreSound(tyres) {
  let touching = 0, unpaved = 0, slip = 0;
  for (const tyre of tyres) {
    if (!tyre.contact) continue;
    touching++;
    slip = Math.max(slip, tyre.slip);
    if (!tyre.paved) unpaved++;
  }
  const loose = touching ? unpaved / touching : 0;
  const slide = Math.min(1, slip / 5);
  return { loose, slide };
}

export function carYaw(car) {
  const [x, y, z, w] = car.orientation;
  // The body's backward axis (0, 0, 1) turned by the orientation, as a three.js yaw.
  return Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));
}

// The three samples live with the car and are reused across frames. A support
// height does not need the four extra samples for a tyre's surface normal.
function reconcileGround(car, carWorld) {
  // A finer terrain tile can arrive and move the ground under a car that settled on a coarse
  // one. Lifted through the nose, tail or middle, the contacts would throw it onto its nose;
  // dropped away under a slow car, it would fall. So the ground is sampled again where it was
  // read last frame, under the middle, nose and tail: only where it changed there (a new tile,
  // not a slope the car drives into) is an upright car set back on the new ground, and one on
  // its side or roof moved up or down with it, as it lies.
  const [cx, cy, cz] = car.position;
  const slow = car.speed < 3;
  const [qx, qy, qz, qw] = car.orientation;
  const upright = 1 - 2 * (qx * qx + qz * qz);
  let centreChange = 0;
  let changed = false;
  if (slow && car.probes) {
    for (const probe of car.probes) {
      const change = carWorld.heightAt(probe.x, probe.z) - probe.height;
      if (probe.along === 0) centreChange = change;
      if (Math.abs(change) > 0.05) changed = true;
    }
  }
  if (changed) {
    if (upright > 0.5) {
      const sunk = [-1.9, 0, 1.9].some(along => {
        const [ox, oy, oz] = rotate(car.orientation, [0, -0.45, along]);
        return cy + oy < carWorld.heightAt(cx + ox, cz + oz) - 0.05;
      });
      if (sunk || centreChange < -0.3) car.teleport(cx, cz, carYaw(car));
    } else if (Math.abs(centreChange) > 0.3) {
      car.position[1] += centreChange;
    }
  } else if (cy < carWorld.heightAt(cx, cz)) {
    car.teleport(cx, cz, carYaw(car));
  }
  car.probes ??= [0, -1.9, 1.9].map(along => ({ along, x: 0, z: 0, height: 0 }));
  // The longitudinal axis may have changed during a teleport above.
  const [x, y, z, w] = car.orientation;
  const axisX = 2 * (w * y + x * z);
  const axisZ = 1 - 2 * (x * x + y * y);
  for (const probe of car.probes) {
    probe.x = car.position[0] + axisX * probe.along;
    probe.z = car.position[2] + axisZ * probe.along;
    probe.height = carWorld.heightAt(probe.x, probe.z);
  }
  return upright;
}

export function stepCar(car, carWorld, input, dt, seconds) {
  carWorld.update(car.position[0], car.position[1], car.position[2], seconds);
  if (input) {
    car.controls.driving = true;
    car.controls.throttle = Math.max(-1, Math.min(1, -input.z));
    car.controls.steer = Math.max(-1, Math.min(1, input.x));
    car.controls.handbrake = input.handbrake || input.y > 0.5;
  }
  const upright = reconcileGround(car, carWorld);
  // On its side or its roof and nearly still for two seconds: set it back on its wheels.
  car.stuck = upright < 0.5 && car.speed < 2 ? (car.stuck ?? 0) + dt : 0;
  if (car.stuck > 2) {
    // Square on the slope; on a steep one facing downhill, so it does not fall straight over.
    const slope = carWorld.ground(car.position[0], car.position[2]);
    const steep = slope.ny < 0.94;
    car.teleport(car.position[0], car.position[2], steep ? Math.atan2(-slope.nx, -slope.nz) : carYaw(car), { align: true });
    car.stuck = 0;
  }
  car.accumulator = Math.min((car.accumulator ?? 0) + dt, CAR_STEP * 12);
  car.impacts.speed = car.impacts.scrape = 0;
  while (car.accumulator >= CAR_STEP) {
    car.step(CAR_STEP);
    car.accumulator -= CAR_STEP;
  }
  // Only the velocity into the obstacle counts. Sliding along it is harmless.
  if (car.impacts.speed > 4) car.dent = Math.min(1, (car.dent ?? 0) + car.impacts.speed / 22);
}

export function followCar(car, chase, view, stream, input, dt) {
  const gas = input.z < -0.05;
  if (!chase.ready || (gas && !chase.gas)) {
    chase.orbit = false;
    chase.pitch = -0.195;
  }
  chase.ready = true;
  chase.gas = gas;
  if (!chase.orbit) chase.yaw = carYaw(car);
  const turn = (input.lookX || 0) * 0.004 + (input.padX || 0) * dt * 2.2;
  const tilt = (input.lookY || 0) * 0.004 + (input.padY || 0) * dt * 2;
  if (turn || tilt) chase.orbit = true;
  chase.yaw -= turn;
  chase.pitch = Math.max(-1.45, Math.min(1.45, chase.pitch - tilt));
  const [x, y, z] = car.position;
  const anchor = y + 0.9;
  const dx = Math.sin(chase.yaw) * Math.cos(chase.pitch);
  const dz = Math.cos(chase.yaw) * Math.cos(chase.pitch);
  const dy = -Math.sin(chase.pitch);
  let d = 6.6;
  while (d > 1 && !stream.pathClear(x, anchor, z, x + dx*d, anchor + dy*d, z + dz*d, 0.2)) d *= 0.7;
  view.x = x + dx*d;
  view.z = z + dz*d;
  view.y = Math.max(anchor + dy*d, (stream.heightAt(view.x, view.z) ?? -Infinity) + 0.4);
  view.yaw = chase.yaw;
  view.pitch = Math.atan2(anchor - view.y, Math.hypot(dx, dz)*d);
}
