import { STEP as CAR_STEP } from '../shared/car-physics.js?v=roadside-27';
import { rotate } from './car-model.js?v=native-104-fastback';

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
  const previousSpeed = car.speed;
  while (car.accumulator >= CAR_STEP) {
    car.step(CAR_STEP);
    car.accumulator -= CAR_STEP;
  }
  // A sudden loss of speed beyond normal tyre braking dents the front trim.
  if (previousSpeed - car.speed > 4) car.dent = Math.min(1, (car.dent ?? 0) + (previousSpeed - car.speed) / 22);
}

export function followCar(car, chase, view, stream, input, dt) {
  // Dragging looks round the car; the view swings back behind it when let go.
  chase.look -= input.lookX * 0.004 + input.padX * dt * 2.2;
  if (!input.lookX && !input.padX) chase.look *= Math.exp(-dt * 1.5);
  const yaw = carYaw(car) + chase.look;
  const [px, py, pz] = car.position;
  const follow = chase.ready ? 1 - Math.exp(-dt * 6) : 1;
  chase.x += (px + Math.sin(yaw) * 6.6 - chase.x) * follow;
  chase.y += (py + 2.2 - chase.y) * follow;
  chase.z += (pz + Math.cos(yaw) * 6.6 - chase.z) * follow;
  chase.ready = true;
  const ground = stream.heightAt(chase.x, chase.z);
  if (ground !== null) chase.y = Math.max(chase.y, ground + 0.9);
  view.x = chase.x;
  view.y = chase.y;
  view.z = chase.z;
  view.yaw = Math.atan2(chase.x - px, chase.z - pz);
  view.pitch = Math.atan2(py + 0.9 - chase.y, Math.hypot(chase.x - px, chase.z - pz));
}
