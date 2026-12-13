import { createDrivetrain } from './drivetrain.js?v=roadside-28';

// Our own car physics: one rigid chassis on four raycast wheels, with no physics library. It
// needs only two things from the world (see createCar), so the same code runs in the car lab,
// in Node tests and in the native build.
//
// The tuning follows the original game's Rapier car (original-version/rapier-driving.js): the
// same mass, wheel layout, suspension rates (Rapier's stiffness and damping are per unit of
// chassis mass), steering limit and drivetrain. Tyres use a cornering stiffness and a friction
// circle instead of Rapier's impulse solver. Full braking peaks just above 1 g on asphalt.
//
// Car frame: x to the right, y up, z backwards (the car faces -z), as in the original.

export const STEP = 1 / 120;
export const CAR_MASS = 1120;
export const WHEEL_RADIUS = 0.35;
export const SUSPENSION_REST = 0.31;
export const WHEEL_ANCHOR = -0.11;
const MAX_TRAVEL = 0.21;
const STIFFNESS = 29;
const COMPRESSION_DAMPING = 4.4;
const RELAXATION_DAMPING = 5.5;
// The most one wheel can push: a hard landing's bump stop, about three times the car's weight
// over the four wheels. Past it the body's own contacts take over.
const MAX_LOAD = 3 * CAR_MASS * 9.81;
const AXLE_Z = 1.33;
const TRACK_X = 0.84;
export const WHEEL_LAYOUT = Object.freeze([
  { x: -TRACK_X, z: -AXLE_Z, front: true }, { x: TRACK_X, z: -AXLE_Z, front: true },
  { x: -TRACK_X, z: AXLE_Z, front: false }, { x: TRACK_X, z: AXLE_Z, front: false },
]);
// The chassis box the body collides with (half extents), and the cabin above it.
export const BODY_HALF = Object.freeze({ x: 0.84, y: 0.32, z: 1.95 });
const CABIN = Object.freeze({ x: 0.62, y: 0.27, z: 0.86, oy: 0.42, oz: 0.42 });
const LINEAR_DAMPING = 0.047;
const ANGULAR_DAMPING = 1.45;
const GRAVITY = 9.81;
// Tyres: lateral force per radian of slip (stiff, for the quick response of the original's
// Rapier car), and grip (friction coefficient) by surface.
const CORNERING_STIFFNESS = 150000;
const GRIP = { paved: 1.0, loose: 0.75 };
const LOCKED_GRIP = 0.8;
// Front and rear share of the engine's force per wheel, as in the Rapier car.
const DRIVE_SHARE = { front: 0.20, rear: 0.30 };
// drivetrain.brake is 104 at full braking: about 1 g over the whole car.
const BRAKE_FORCE_PER_UNIT = CAR_MASS * GRAVITY / 104;
const BRAKE_SHARE = { front: 0.57, rear: 0.43 };
const ROLLING_RESISTANCE = 0.012;
// Body contacts with the ground and with boxes.
const RESTITUTION = 0.05;
const CONTACT_FRICTION = 0.6;
const POSITION_CORRECTION = 0.5;
const SLOP = 0.005;
const CRASH_SPIN_DAMPING = 4;

const INVERSE_INERTIA = (() => {
  const [x, y, z] = [2 * BODY_HALF.x, 2 * BODY_HALF.y + 0.6, 2 * BODY_HALF.z];
  return [12 / (CAR_MASS * (y * y + z * z)), 12 / (CAR_MASS * (x * x + z * z)), 12 / (CAR_MASS * (x * x + y * y))];
})();

// Points of the body tested against the ground and boxes: the chassis corners, the middle of
// its long bottom edges, and the cabin's top corners.
const HULL = (() => {
  const points = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (const sy of [-1, 1]) points.push([sx * BODY_HALF.x, sy * BODY_HALF.y, sz * BODY_HALF.z]);
      points.push([sx * CABIN.x, CABIN.oy + CABIN.y, CABIN.oz + sz * CABIN.z]);
    }
    points.push([sx * BODY_HALF.x, -BODY_HALF.y, 0]);
  }
  return points;
})();

// Quaternion helpers on [x, y, z, w] arrays.
function rotate(q, v, out = [0, 0, 0]) {
  const [qx, qy, qz, qw] = q;
  const [vx, vy, vz] = v;
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  out[0] = vx + qw * tx + (qy * tz - qz * ty);
  out[1] = vy + qw * ty + (qz * tx - qx * tz);
  out[2] = vz + qw * tz + (qx * ty - qy * tx);
  return out;
}
const conjugate = q => [-q[0], -q[1], -q[2], q[3]];
export const yawQuaternion = yaw => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// A car in `world`, which answers:
// - ground(x, z): { height, nx, ny, nz, paved, drag, grip } at a point. `drag` is extra rolling
//   drag in newtons, such as sand; `grip`, if given, the tyres' friction there instead of the
//   paved or loose default.
// - boxesNear(x, z, radius): boxes { x, y, z, hx, hy, hz, yaw } the body may hit (centre, half
//   extents, turn about y). Optional.
export function createCar(world, { x, z, yaw = 0, y = null }) {
  const ground = world.ground(x, z).height;
  const position = [x, y ?? ground + WHEEL_RADIUS + SUSPENSION_REST - 0.085 - WHEEL_ANCHOR, z];
  let orientation = yawQuaternion(yaw);
  const velocity = [0, 0, 0];
  const spin = [0, 0, 0];
  const controls = { throttle: 0, steer: 0, handbrake: false, driving: true };
  const newDrive = () => createDrivetrain({ forwardGain: 1.12, analog: true, rollingLaunch: true, reverseGain: 1.16 });
  let drivetrainStep = newDrive();
  let drivetrain = drivetrainStep(0, 0, 0);
  let steering = 0, transfer = 0;
  // Per wheel, for rendering and effects: suspension length, steering, spin, where it touches the
  // ground (or null), whether paved, rolling and scrubbing speed over the ground, and grip used.
  const wheels = WHEEL_LAYOUT.map(() => ({
    length: SUSPENSION_REST, steer: 0, rotation: 0, contact: null, paved: false, rolling: 0, slip: 0, grip: 0,
  }));

  const force = [0, 0, 0];
  const torque = [0, 0, 0];
  function applyForce(f, r) {
    force[0] += f[0]; force[1] += f[1]; force[2] += f[2];
    const t = cross(r, f);
    torque[0] += t[0]; torque[1] += t[1]; torque[2] += t[2];
  }
  // The inverse inertia in world space applied to a vector.
  function inverseInertia(v) {
    const local = rotate(conjugate(orientation), v);
    return rotate(orientation, [local[0] * INVERSE_INERTIA[0], local[1] * INVERSE_INERTIA[1], local[2] * INVERSE_INERTIA[2]]);
  }
  const pointVelocity = r => {
    const w = cross(spin, r);
    return [velocity[0] + w[0], velocity[1] + w[1], velocity[2] + w[2]];
  };
  function applyImpulse(j, r) {
    velocity[0] += j[0] / CAR_MASS; velocity[1] += j[1] / CAR_MASS; velocity[2] += j[2] / CAR_MASS;
    const w = inverseInertia(cross(r, j));
    spin[0] += w[0]; spin[1] += w[1]; spin[2] += w[2];
  }

  // One contact of the body: push out along `normal` by `depth`, and stop it moving into the
  // surface, with a little bounce and friction.
  let corrections = 0;
  let touches = 0;
  const correction = [0, 0, 0];
  // Accumulate contacts over all fixed steps of one rendered frame.
  const impacts = { speed: 0, scrape: 0, x: 0, y: 0, z: 0 };
  function contact(r, normal, depth, rail = false) {
    const v = pointVelocity(r);
    const vn = dot(v, normal);
    touches++;
    if (Math.abs(normal[1]) < 0.5) impacts.speed = Math.max(impacts.speed, -vn);
    if (rail && vn <= 0.25) {
      const speed = Math.abs(v[0] * normal[2] - v[2] * normal[0]);
      if (speed > impacts.scrape) {
        impacts.scrape = speed;
        impacts.x = position[0] + r[0];
        impacts.y = position[1] + r[1];
        impacts.z = position[2] + r[2];
      }
    }
    if (vn < 0) {
      const k = 1 / CAR_MASS + dot(normal, cross(inverseInertia(cross(r, normal)), r));
      const jn = -(1 + RESTITUTION) * vn / k;
      applyImpulse([normal[0] * jn, normal[1] * jn, normal[2] * jn], r);
      const after = pointVelocity(r);
      const along = dot(after, normal);
      const tangent = [after[0] - along * normal[0], after[1] - along * normal[1], after[2] - along * normal[2]];
      const speed = Math.hypot(...tangent);
      if (speed > 1e-6) {
        const dir = tangent.map(c => c / speed);
        const kt = 1 / CAR_MASS + dot(dir, cross(inverseInertia(cross(r, dir)), r));
        const jt = Math.min(speed / kt, (rail ? 0.09 : CONTACT_FRICTION) * jn);
        applyImpulse(dir.map(c => -c * jt), r);
      }
    }
    if (depth > SLOP) {
      corrections++;
      for (let i = 0; i < 3; i++) correction[i] += normal[i] * (depth - SLOP);
    }
  }

  const up = [0, 1, 0];
  const anchor = [0, 0, 0];
  function step(dt = STEP) {
    force.fill(0);
    torque.fill(0);
    force[1] -= CAR_MASS * GRAVITY;
    rotate(orientation, [0, 1, 0], up);
    const forwardAxis = rotate(orientation, [0, 0, -1]);
    const forwardSpeed = dot(velocity, forwardAxis);
    const speed = Math.hypot(velocity[0], velocity[2]);
    const driving = controls.driving;
    const handbrake = driving ? controls.handbrake : true;
    const throttle = driving ? controls.throttle : 0;
    drivetrain = drivetrainStep(dt, handbrake ? Math.min(0, throttle) : throttle, forwardSpeed);
    // Strong initial bite at speed, easing into a precise low-speed stop. Keep
    // engine braking independent of the pedal and fade rear slip before reverse.
    const pressure = drivetrain.braking;
    const bite = pressure * Math.min(1, speed / 20);
    const skid = Math.max(0, (pressure - 0.35) / 0.65) * Math.min(1, Math.max(0, (speed - 4) / 8));
    const steerLimit = 0.52 / (1 + (speed / 11) ** 1.35);
    const steerInput = driving ? controls.steer : 0;
    // A rapid reversal catches the chassis still loaded on the old outside
    // wheels. Use actual steering travel so tiny corrections do not trigger it.
    const reversal = Math.max(0, steering * steerInput / steerLimit);
    transfer = Math.max(transfer * Math.exp(-dt / 0.38), Math.min(1, reversal));
    const fast = Math.min(1, Math.max(0, (forwardSpeed - 13) / 14));
    const rearUnload = 0.45 * fast * transfer;
    steering += (-steerInput * steerLimit - steering) * (1 - Math.exp(-dt / (steerInput === 0 ? 0.14 : 0.20)));

    // Ackermann geometry. Both front wheels turn about the same point on
    // the rear axle, reducing tyre scrub on tight, low-speed turns.
    const curvature = Math.tan(steering) / (2 * AXLE_Z);
    for (let i = 0; i < WHEEL_LAYOUT.length; i++) {
      const layout = WHEEL_LAYOUT[i];
      const wheel = wheels[i];
      const r = rotate(orientation, [layout.x, WHEEL_ANCHOR, layout.z]);
      anchor[0] = position[0] + r[0]; anchor[1] = position[1] + r[1]; anchor[2] = position[2] + r[2];
      wheel.steer = layout.front && curvature
        ? Math.atan2(2 * AXLE_Z * curvature, 1 + layout.x * curvature) : 0;
      const under = up[1] > 0.2 ? world.ground(anchor[0], anchor[2]) : null;
      const length = under ? (anchor[1] - under.height) / up[1] - WHEEL_RADIUS : Infinity;
      // A wheel whose mount is already under the ground (a car falling on its side or rolling
      // down a slope) leaves it to the body contacts: its spring, compressed far past the bump
      // stop, would kick the car into a spin.
      if (!(length < SUSPENSION_REST) || length < -WHEEL_RADIUS) {
        wheel.length = SUSPENSION_REST;
        wheel.contact = null;
        wheel.rolling = wheel.slip = wheel.grip = 0;
        continue;
      }
      wheel.length = Math.max(SUSPENSION_REST - MAX_TRAVEL, length);
      const normal = [under.nx, under.ny, under.nz];
      const contactR = [r[0] - up[0] * (length + WHEEL_RADIUS), r[1] - up[1] * (length + WHEEL_RADIUS), r[2] - up[2] * (length + WHEEL_RADIUS)];
      const v = pointVelocity(contactR);
      // The spring and damper, per unit of chassis mass as in Rapier, plus a stiff bump stop
      // past the travel.
      const closing = -dot(v, up);
      const damping = closing > 0 ? COMPRESSION_DAMPING : RELAXATION_DAMPING;
      const bump = Math.max(0, SUSPENSION_REST - MAX_TRAVEL - length) * 40;
      const load = Math.min(MAX_LOAD, Math.max(0, CAR_MASS * (STIFFNESS * (SUSPENSION_REST - length + bump) + damping * closing) * Math.max(0.3, dot(up, normal))));
      applyForce([up[0] * load, up[1] * load, up[2] * load], r);

      // The tyre's heading in the ground plane, and its sideways direction.
      const heading = rotate(orientation, [-Math.sin(wheel.steer), 0, -Math.cos(wheel.steer)]);
      const intoNormal = dot(heading, normal);
      const f = [heading[0] - normal[0] * intoNormal, heading[1] - normal[1] * intoNormal, heading[2] - normal[2] * intoNormal];
      const fl = Math.hypot(...f) || 1;
      f[0] /= fl; f[1] /= fl; f[2] /= fl;
      const s = cross(f, normal);
      const along = dot(v, f);
      const across = dot(v, s);
      const friction = under.grip ?? (under.paved ? GRIP.paved : GRIP.loose);
      const grip = friction * load * (1 + 0.14 * bite) * (layout.front || handbrake ? 1 : 1 - rearUnload);
      const share = layout.front ? 'front' : 'rear';
      const locked = (handbrake && !layout.front) || !driving;
      // How much force would stop this wheel's share of the car within the step.
      const stopping = CAR_MASS / 4 / dt;
      let fx;
      let fy;
      if (locked) {
        // A locked wheel slides: kinetic friction against its whole motion over the ground.
        const sliding = Math.hypot(along, across);
        const limit = Math.min(LOCKED_GRIP * grip, sliding * stopping);
        fx = sliding > 1e-6 ? -along / sliding * limit : 0;
        fy = sliding > 1e-6 ? -across / sliding * limit : 0;
      } else {
        // Bias hard stops toward the loaded wheels so the light rear axle
        // cannot waste the front tyres' remaining braking capacity.
        const requested = drivetrain.brake * BRAKE_FORCE_PER_UNIT * BRAKE_SHARE[share] * 2 *
          (under.paved ? 1 : GRIP.loose);
        const brake = requested * (1 - pressure) + pressure * pressure * grip +
          (under.drag ?? 0) / 4 + ROLLING_RESISTANCE * load;
        fx = drivetrain.force * DRIVE_SHARE[share] - Math.sign(along) * Math.min(brake, Math.abs(along) * stopping);
        // Cornering stiffness on the slip angle, with a floor on the speed so the car settles
        // instead of jittering when it is nearly still.
        const slipAngle = Math.atan2(across, Math.max(Math.abs(along), 3));
        // Trail braking unloads the rear. Loose ground retains less lateral
        // stiffness, while the handbrake alone locks the rear wheels.
        const loose = layout.front || under.paved ? 0 : Math.min(1, Math.max(0, (1 - friction) / (1 - GRIP.loose)));
        const trail = layout.front ? 0 : skid * (0.84 + 0.09 * loose);
        fy = -Math.sign(slipAngle) * Math.min(CORNERING_STIFFNESS * Math.abs(slipAngle), Math.abs(across) * stopping)
          * (1 - trail);
      }
      // The friction circle: drive, brakes and cornering share the tyre's grip.
      const total = Math.hypot(fx, fy);
      wheel.grip = grip > 0 ? Math.min(1.5, total / grip) : 0;
      if (total > grip) {
        fx *= grip / total;
        fy *= grip / total;
      }
      applyForce([f[0] * fx + s[0] * fy, f[1] * fx + s[1] * fy, f[2] * fx + s[2] * fy], contactR);
      wheel.contact = [position[0] + contactR[0], position[1] + contactR[1], position[2] + contactR[2]];
      wheel.paved = Boolean(under.paved);
      wheel.rolling = locked ? 0 : Math.abs(along);
      // A fast bend needs some lateral speed even with rolling tyres.
      // Ignore the first ~5 degrees on asphalt and only infer longitudinal
      // skid when the pedal actually saturates the tyre.
      const scrub = Math.max(0, Math.abs(across) - (under.paved ? 0.09 * Math.abs(along) : 0));
      const brakingSlip = pressure > 0.5 && wheel.grip >= 1 ? Math.abs(fx) / grip * 0.35 * Math.abs(along) : 0;
      wheel.slip = locked ? Math.hypot(along, across) : scrub + brakingSlip;
      if (!locked) wheel.rotation -= along * dt / WHEEL_RADIUS;
    }

    // Integrate (semi-implicit Euler), then resolve body contacts on the new velocities.
    for (let i = 0; i < 3; i++) velocity[i] += force[i] / CAR_MASS * dt;
    const dw = inverseInertia(torque);
    for (let i = 0; i < 3; i++) spin[i] += dw[i] * dt;
    const linear = 1 / (1 + dt * LINEAR_DAMPING);
    const angular = 1 / (1 + dt * ANGULAR_DAMPING);
    for (let i = 0; i < 3; i++) { velocity[i] *= linear; spin[i] *= angular; }
    collide();
    for (let i = 0; i < 3; i++) position[i] += velocity[i] * dt;
    const [wx, wy, wz] = spin;
    const [qx, qy, qz, qw] = orientation;
    const h = dt / 2;
    orientation = [qx + h * (wx * qw + wy * qz - wz * qy), qy + h * (wy * qw + wz * qx - wx * qz),
      qz + h * (wz * qw + wx * qy - wy * qx), qw - h * (wx * qx + wy * qy + wz * qz)];
    const n = Math.hypot(...orientation);
    orientation = orientation.map(c => c / n);
  }

  function collide() {
    corrections = 0;
    touches = 0;
    correction.fill(0);
    const boxes = world.boxesNear?.(position[0], position[2], 6) ?? [];
    for (const point of HULL) {
      const r = rotate(orientation, point);
      const px = position[0] + r[0];
      const py = position[1] + r[1];
      const pz = position[2] + r[2];
      const under = world.ground(px, pz);
      const depth = (under.height - py) * under.ny;
      if (depth > 0) contact(r, [under.nx, under.ny, under.nz], depth);
      for (const box of boxes) {
        const hit = insideBox(box, px, py, pz);
        if (hit) contact(r, hit.normal, hit.depth, box.rail);
      }
    }
    // A post or a thin wall can reach into the body between its corners: test the boxes' own
    // corners against the body too.
    for (const box of boxes) {
      for (const corner of boxCorners(box)) {
        const local = rotate(conjugate(orientation), [corner[0] - position[0], corner[1] - position[1], corner[2] - position[2]]);
        const hit = insideBox({ x: 0, y: 0, z: 0, hx: BODY_HALF.x, hy: BODY_HALF.y, hz: BODY_HALF.z, yaw: 0 }, ...local);
        if (!hit) continue;
        const normal = rotate(orientation, hit.normal).map(c => -c);
        const r = [corner[0] - position[0], corner[1] - position[1], corner[2] - position[2]];
        contact(r, normal, hit.depth, box.rail);
      }
    }
    if (corrections) for (let i = 0; i < 3; i++) position[i] += correction[i] * POSITION_CORRECTION / corrections;
    // A body scraping or tumbling over the ground loses its spin to crumpling and gouging, which
    // single point contacts do not model: without this a car rolls down a slope like a die.
    if (touches) {
      const keep = Math.exp(-CRASH_SPIN_DAMPING * STEP);
      for (let i = 0; i < 3; i++) spin[i] *= keep;
    }
  }

  return {
    controls, impacts,
    wheels,
    step,
    get position() { return position; },
    get orientation() { return orientation; },
    get velocity() { return velocity; },
    get spin() { return spin; },
    get speed() { return Math.hypot(velocity[0], velocity[2]); },
    get forwardSpeed() { return dot(velocity, rotate(orientation, [0, 0, -1])); },
    get drivetrain() { return drivetrain; },
    // Place the car upright at rest; with `align`, square on the ground's slope instead of level.
    teleport(tx, tz, tyaw = 0, { align = false } = {}) {
      const under = world.ground(tx, tz);
      const lift = WHEEL_RADIUS + SUSPENSION_REST - 0.085 - WHEEL_ANCHOR;
      orientation = yawQuaternion(tyaw);
      if (align && under.ny < 0.999) {
        // The turn that takes straight up to the ground's normal, after the yaw.
        const axis = cross([0, 1, 0], [under.nx, under.ny, under.nz]);
        const sin = Math.hypot(...axis);
        const angle = Math.atan2(sin, under.ny);
        const k = Math.sin(angle / 2) / sin;
        const tilt = [axis[0] * k, axis[1] * k, axis[2] * k, Math.cos(angle / 2)];
        const [ax, ay, az, aw] = tilt;
        const [bx, by, bz, bw] = orientation;
        orientation = [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
          aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
      }
      position.splice(0, 3, tx, under.height + lift / (align ? Math.max(0.5, under.ny) : 1), tz);
      velocity.fill(0);
      spin.fill(0);
      steering = transfer = 0;
      drivetrainStep = newDrive();
      drivetrain = drivetrainStep(0, 0, 0);
    },
  };
}

// Whether a point lies inside a box turned about y, and if so the shortest way out.
function insideBox(box, x, y, z) {
  const c = Math.cos(box.yaw ?? 0);
  const s = Math.sin(box.yaw ?? 0);
  const dx = x - box.x;
  const dz = z - box.z;
  const lx = c * dx - s * dz;
  const lz = s * dx + c * dz;
  const ly = y - box.y;
  const ox = box.hx - Math.abs(lx);
  const oy = box.hy - Math.abs(ly);
  const oz = box.hz - Math.abs(lz);
  if (ox <= 0 || oy <= 0 || oz <= 0) return null;
  // A joined rail has no face across the direction of travel.
  const seam = box.rail && (lz < 0 ? box.joinedStart : box.joinedEnd);
  if (ox <= oy && (seam || ox <= oz)) {
    const sx = Math.sign(lx) || 1;
    return { depth: ox, normal: [c * sx, 0, -s * sx] };
  }
  if (!seam && oz <= oy) {
    const sz = Math.sign(lz) || 1;
    return { depth: oz, normal: [s * sz, 0, c * sz] };
  }
  return { depth: oy, normal: [0, Math.sign(ly) || 1, 0] };
}

function boxCorners(box) {
  const c = Math.cos(box.yaw ?? 0);
  const s = Math.sin(box.yaw ?? 0);
  const corners = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        if (box.rail && (sz < 0 ? box.joinedStart : box.joinedEnd)) continue;
        const lx = sx * box.hx;
        const lz = sz * box.hz;
        corners.push([box.x + c * lx + s * lz, box.y + sy * box.hy, box.z - s * lx + c * lz]);
      }
    }
  }
  return corners;
}
