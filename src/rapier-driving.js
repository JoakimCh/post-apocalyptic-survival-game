import { cityGallery, galleryPavement } from './city-gallery.js?v=city-lighting-lab-4';
import { CAR_LENGTH, CAR_WIDTH } from './road-vehicles.js?v=city-lighting-lab-4';
import { ROAD_HALF_WIDTH, terrainAt } from './terrain.js?v=city-lighting-lab-4';
import { createDrivetrain } from './drivetrain.js?v=city-lighting-lab-4';
import { createPhysicsWorld, loadRapier, yawRotation } from './physics-world.js?v=city-lighting-lab-4';

export { loadRapier };

const SUSPENSION_REST = 0.31;
const WHEEL_ANCHOR = -0.11;
export const BODY_HEIGHT = 0.70;
const WHEEL_RADIUS = 0.35;

function slerp(a, b, t, out) {
  let { x, y, z, w } = b;
  let cos = a.x * x + a.y * y + a.z * z + a.w * w;
  if (cos < 0) {
    cos = -cos;
    x = -x; y = -y; z = -z; w = -w;
  }
  let ka = 1 - t;
  let kb = t;
  if (cos < 0.9995) {
    const angle = Math.acos(cos);
    const sin = Math.sin(angle);
    ka = Math.sin((1 - t) * angle) / sin;
    kb = Math.sin(t * angle) / sin;
  }
  out.x = a.x * ka + x * kb;
  out.y = a.y * ka + y * kb;
  out.z = a.z * ka + z * kb;
  out.w = a.w * ka + w * kb;
  return out;
}

// The player car as an actor in the shared physics world. It steps at a fixed rate; `render(alpha)`
// blends the last two steps so the car moves smoothly at any frame rate.
export function createCarBody(physics, car, groundY, wheelLayout, seed, region) {
  const { RAPIER, world } = physics;
  const start = physics.toPhysics(car.x, groundY + WHEEL_RADIUS + SUSPENSION_REST - WHEEL_ANCHOR + 0.05, car.z);
  const chassis = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(start.x, start.y, start.z)
    .setRotation(yawRotation(car.yaw))
    .setLinearDamping(0.047).setAngularDamping(1.45).setCcdEnabled(true).setCanSleep(false));
  const collider = world.createCollider(RAPIER.ColliderDesc.cuboid(CAR_WIDTH / 2 - 0.06, 0.32, CAR_LENGTH / 2 - 0.15)
    .setMass(1120).setFriction(0.65), chassis);
  // The cabin, so he stands on the roof rather than inside it. It adds no mass, so handling is unchanged.
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.62, 0.27, 0.86).setTranslation(0, 0.42, 0.42)
    .setDensity(0).setFriction(0.8), chassis);
  const vehicle = world.createVehicleController(chassis);
  vehicle.setIndexForwardAxis = 2;
  for (const [i, { x, z }] of wheelLayout.entries()) {
    vehicle.addWheel({ x, y: WHEEL_ANCHOR, z }, { x: 0, y: -1, z: 0 }, { x: 1, y: 0, z: 0 },
      SUSPENSION_REST, WHEEL_RADIUS);
    vehicle.setWheelSuspensionStiffness(i, 29);
    vehicle.setWheelSuspensionCompression(i, 4.4);
    vehicle.setWheelSuspensionRelaxation(i, 5.5);
    vehicle.setWheelMaxSuspensionTravel(i, 0.21);
    vehicle.setWheelMaxSuspensionForce(i, 8500);
  }

  const contact = { x: 0, y: 0, z: 0 };
  const rawWheelAngles = new Float64Array(wheelLayout.length);
  const controls = { throttle: 0, steer: 0, handbrake: false, driving: false };
  let steering = 0;
  let active = true;
  const updateDrivetrain = createDrivetrain();
  const wheelState = () => wheelLayout.map(() => ({ y: WHEEL_RADIUS, rotation: 0, steer: 0 }));
  const snapshot = () => ({ x: car.x, y: groundY + BODY_HEIGHT, z: car.z, rotation: yawRotation(car.yaw), wheels: wheelState() });
  // Latest physics state, the one before it, and the blended state handed to rendering.
  const pose = {
    ...snapshot(), speed: 0, drivetrain: updateDrivetrain(0, 0, 0), slide: 0, bodyHeight: BODY_HEIGHT,
  };
  let previous = snapshot();
  const blended = { ...snapshot(), speed: 0, drivetrain: pose.drivetrain, slide: 0, bodyHeight: BODY_HEIGHT };

  function copyState(from, to) {
    to.x = from.x;
    to.y = from.y;
    to.z = from.z;
    to.rotation = { ...from.rotation };
    to.wheels = from.wheels.map(wheel => ({ ...wheel }));
  }

  const actor = {
    // Hold still until terrain colliders exist under all four wheels.
    ready: () => !active || physics.hasSupport(pose.x, pose.z),

    beforeStep(step) {
      if (!active) return;
      copyState(pose, previous);
      const throttle = controls.driving ? controls.throttle : 0;
      const handbrake = controls.driving ? controls.handbrake : true;
      const { x, z } = chassis.linvel();
      const q = pose.rotation;
      const forwardX = -2 * (q.x * q.z + q.y * q.w);
      const forwardZ = 2 * (q.x * q.x + q.y * q.y) - 1;
      const forwardSpeed = x * forwardX + z * forwardZ;
      const speed = Math.hypot(x, z);
      const drivetrain = updateDrivetrain(step, handbrake ? Math.min(0, throttle) : throttle, forwardSpeed);
      pose.drivetrain = drivetrain;
      const steerLimit = 0.52 / (1 + (speed / 11) ** 1.35);
      const steer = controls.driving ? controls.steer : 0;
      const steerTarget = -steer * steerLimit;
      steering += (steerTarget - steering) * (1 - Math.exp(-step / (steer === 0 ? 0.14 : 0.20)));
      pose.slide = Math.min(1, Math.abs(x * forwardZ - z * forwardX) / 5);
      for (const [i, wheel] of wheelLayout.entries()) {
        const hit = vehicle.wheelIsInContact(i) ? vehicle.wheelContactPoint(i, contact) : null;
        const worldX = hit && hit.x + physics.offset.x;
        const worldZ = hit && hit.z + physics.offset.z;
        const paved = hit && (galleryPavement(cityGallery(region), worldX, worldZ) ||
          terrainAt(worldX, worldZ, seed, region).roadDistance <= ROAD_HALF_WIDTH);
        const rearLocked = handbrake && !wheel.front;
        // A parked car holds all four wheels.
        const parked = !controls.driving;
        const slip = rearLocked ? (paved ? 0.70 : 0.56) : (paved ? 1.85 : 1.05);
        const sideGrip = rearLocked ? (paved ? 0.22 : 0.16) : (paved ? 1.12 : 0.78);
        vehicle.setWheelFrictionSlip(i, parked ? 1.85 : slip);
        vehicle.setWheelSideFrictionStiffness(i, parked ? 1.12 : sideGrip);
        vehicle.setWheelSteering(i, wheel.front ? steering : 0);
        vehicle.setWheelEngineForce(i, handbrake ? 0 : drivetrain.force * (wheel.front ? 0.20 : 0.30));
        const serviceBrake = drivetrain.brake * (wheel.front ? 1.14 : 0.86);
        vehicle.setWheelBrake(i, parked ? 220 : rearLocked ? Math.max(145, serviceBrake) : serviceBrake);
      }
      vehicle.updateVehicle(step, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC);
      // A wheel that starts below the ground can produce non-finite forces. Recover before the
      // world step instead of letting it corrupt the simulation.
      const velocity = chassis.linvel();
      if (!Number.isFinite(velocity.x + velocity.y + velocity.z)) {
        const p = chassis.translation();
        chassis.setTranslation({ x: Number.isFinite(p.x) ? p.x : 0, y: (Number.isFinite(p.y) ? p.y : pose.y) + 0.5, z: Number.isFinite(p.z) ? p.z : 0 }, true);
        chassis.setLinvel({ x: 0, y: 0, z: 0 }, true);
        chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
    },

    afterStep() {
      if (!active) return;
      const location = physics.toWorld(chassis.translation());
      const velocity = chassis.linvel();
      pose.x = location.x;
      pose.y = location.y;
      pose.z = location.z;
      pose.rotation = chassis.rotation();
      pose.speed = Math.hypot(velocity.x, velocity.z);
      for (const [i, wheel] of pose.wheels.entries()) {
        wheel.y = BODY_HEIGHT + WHEEL_ANCHOR - vehicle.wheelSuspensionLength(i);
        const rawAngle = vehicle.wheelRotation(i);
        // Rapier uses virtual wheels. Preserve the rendered rear angle during a lockup.
        if (!(controls.handbrake && controls.driving) || wheelLayout[i].front) wheel.rotation -= rawAngle - rawWheelAngles[i];
        rawWheelAngles[i] = rawAngle;
        wheel.steer = vehicle.wheelSteering(i);
      }
    },

    rebase(shiftX, shiftZ) {
      const p = chassis.translation();
      chassis.setTranslation({ x: p.x - shiftX, y: p.y, z: p.z - shiftZ }, true);
    },
  };
  const removeActor = physics.addActor(actor);

  return {
    pose,
    controls,
    collider,
    get active() { return active; },
    // Freeze the car where it is while it is far from the player and its terrain is unloaded.
    setActive(value) {
      if (value === active) return;
      active = value;
      chassis.setEnabled(value);
      if (value) copyState(pose, previous);
    },
    // Blend the last two physics steps for rendering.
    render(alpha) {
      const t = active ? alpha : 1;
      blended.x = previous.x + (pose.x - previous.x) * t;
      blended.y = previous.y + (pose.y - previous.y) * t;
      blended.z = previous.z + (pose.z - previous.z) * t;
      slerp(previous.rotation, pose.rotation, t, blended.rotation);
      for (const [i, wheel] of blended.wheels.entries()) {
        const a = previous.wheels[i];
        const b = pose.wheels[i];
        wheel.y = a.y + (b.y - a.y) * t;
        wheel.rotation = a.rotation + (b.rotation - a.rotation) * t;
        wheel.steer = a.steer + (b.steer - a.steer) * t;
      }
      blended.speed = pose.speed;
      blended.drivetrain = pose.drivetrain;
      blended.slide = pose.slide;
      return blended;
    },
    // Place the car upright at a new spot, at rest.
    teleport(x, ground, z, yaw) {
      const p = physics.toPhysics(x, ground + WHEEL_RADIUS + SUSPENSION_REST - WHEEL_ANCHOR + 0.15, z);
      chassis.setTranslation(p, true);
      chassis.setRotation(yawRotation(yaw), true);
      chassis.setLinvel({ x: 0, y: 0, z: 0 }, true);
      chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
      Object.assign(pose, { x, y: p.y, z, rotation: yawRotation(yaw), speed: 0 });
      steering = 0;
      copyState(pose, previous);
    },
    dispose() {
      removeActor();
      world.removeVehicleController(vehicle);
      world.removeRigidBody(chassis);
    },
  };
}

// A car in its own world, stepped directly. Kept for tests and simple use.
export function createRapierDrive(car, groundY, wheelLayout, seed, region) {
  const physics = createPhysicsWorld({ origin: car });
  const body = createCarBody(physics, car, groundY, wheelLayout, seed, region);
  body.controls.driving = true;
  return {
    step(delta, throttle, steer, chunks, handbrake = false) {
      Object.assign(body.controls, { throttle, steer, handbrake });
      physics.sync([body.pose], chunks);
      physics.step(delta);
      return body.pose;
    },
    dispose() {
      body.dispose();
      physics.dispose();
    },
  };
}
