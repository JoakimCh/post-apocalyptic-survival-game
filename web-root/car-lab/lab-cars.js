import { createCar, STEP, WHEEL_LAYOUT } from '../shared/car-physics.js?v=roadside-26';
import { BOXES, CELL, COLUMNS, ROWS, X0, Z0 } from './lab-world.js?v=car-lab-3';

// The same car in either physics mode, behind one interface for the lab page and the scenarios:
// step(seconds) for one rendered frame, controls { throttle, steer, handbrake }, and a pose.
export const MODES = Object.freeze(['own', 'rapier']);
const WHEEL_ANCHOR = -0.11;

const forwardOf = q => {
  // The car faces -z: rotate (0, 0, -1) by q and keep the horizontal part.
  const [x, y, z, w] = q;
  return [-2 * (x * z + y * w), 2 * (x * x + y * y) - 1];
};

export function createOwnCar(world, start) {
  const car = createCar(world, start);
  let clock = 0;
  return {
    mode: 'own',
    controls: car.controls,
    step(seconds) {
      clock += seconds;
      let steps = 0;
      while (clock >= STEP && steps < 8) { car.step(STEP); clock -= STEP; steps++; }
      if (steps === 8) clock = 0;
    },
    get pose() {
      const [x, y, z] = car.position;
      return { x, y, z, q: car.orientation };
    },
    get speed() { return car.speed; },
    get forwardSpeed() { return car.forwardSpeed; },
    get drivetrain() { return car.drivetrain; },
    get wheels() { return car.wheels.map(w => ({ y: WHEEL_ANCHOR - w.length, steer: w.steer, rotation: w.rotation, contact: Boolean(w.contact) })); },
    teleport: (x, z, yaw) => car.teleport(x, z, yaw),
    dispose() {},
  };
}

// The original game's Rapier car (original-version/rapier-driving.js) in a world of its own,
// with the lab's height grid as a heightfield and its boxes as cuboids.
export async function createRapierCar(world, start) {
  const [{ loadRapier, createCarBody, BODY_HEIGHT }, { createPhysicsWorld }] = await Promise.all([
    import('../original-version/rapier-driving.js?v=roadside-26'),
    import('../original-version/physics-world.js?v=roadside-26'),
  ]);
  await loadRapier();
  const physics = createPhysicsWorld({ origin: { x: 0, z: 0 } });
  const { RAPIER } = physics;
  // Rapier's heightfield is column-major: rows run along z, columns along x.
  const nrows = ROWS - 1;
  const ncols = COLUMNS - 1;
  const heights = new Float32Array((nrows + 1) * (ncols + 1));
  for (let row = 0; row <= nrows; row++) {
    for (let col = 0; col <= ncols; col++) heights[col * (nrows + 1) + row] = world.heights[row * COLUMNS + col];
  }
  physics.world.createCollider(RAPIER.ColliderDesc.heightfield(nrows, ncols, heights, { x: ncols * CELL, y: 1, z: nrows * CELL })
    .setTranslation(X0 + ncols * CELL / 2, 0, Z0 + nrows * CELL / 2).setFriction(0.75));
  for (const box of BOXES) {
    physics.world.createCollider(RAPIER.ColliderDesc.cuboid(box.hx, box.hy, box.hz)
      .setTranslation(box.x, box.y, box.z).setRotation({ x: 0, y: Math.sin(box.yaw / 2), z: 0, w: Math.cos(box.yaw / 2) }));
  }
  // The lab has all its colliders from the start.
  const lab = { ...physics, hasSupport: () => true };
  const car = { x: start.x, z: start.z, yaw: start.yaw ?? 0 };
  const body = createCarBody(lab, car, world.height(start.x, start.z), WHEEL_LAYOUT, 0, null, world.surface);
  body.controls.driving = true;
  let last = { x: body.pose.x, z: body.pose.z };
  let velocity = [0, 0];
  return {
    mode: 'rapier',
    controls: body.controls,
    step(seconds) {
      physics.step(seconds);
      const { x, z } = body.pose;
      if (seconds > 0) velocity = [(x - last.x) / seconds, (z - last.z) / seconds];
      last = { x, z };
    },
    get pose() {
      const { x, y, z, rotation: r } = body.pose;
      return { x, y, z, q: [r.x, r.y, r.z, r.w] };
    },
    get speed() { return body.pose.speed; },
    get forwardSpeed() {
      const [fx, fz] = forwardOf(this.pose.q);
      return velocity[0] * fx + velocity[1] * fz;
    },
    get drivetrain() { return body.pose.drivetrain; },
    get wheels() {
      return body.pose.wheels.map((w, i) => ({ y: w.y - BODY_HEIGHT, steer: w.steer, rotation: w.rotation, contact: Boolean(body.tyres[i].contact) }));
    },
    teleport(x, z, yaw) {
      body.teleport(x, world.height(x, z), z, yaw);
      last = { x, z };
      velocity = [0, 0];
    },
    dispose() {
      body.dispose();
      physics.dispose();
    },
  };
}

export function createLabCar(mode, world, start = { x: 0, z: 0, yaw: 0 }) {
  return mode === 'rapier' ? createRapierCar(world, start) : Promise.resolve(createOwnCar(world, start));
}
