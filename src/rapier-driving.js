import { bridgeDeck, bridgeSurface } from './regional-layout.js?v=roadside-stops-1';
import RAPIER from '@dimforge/rapier3d-compat';
import { CAR_LENGTH, CAR_WIDTH, RAIL_WIDTH, WRECK_TYPES, railSpan } from './road-vehicles.js?v=roadside-stops-1';
import { CHUNK_SIZE, ROAD_HALF_WIDTH, indices, terrainAt } from './terrain.js?v=roadside-stops-1';

import { createDrivetrain } from './drivetrain.js?v=roadside-stops-1';

const STEP = 1 / 60;
const TRIANGLES = Uint32Array.from(indices);
const SUSPENSION_REST = 0.31;
const WHEEL_ANCHOR = -0.11;
const BODY_HEIGHT = 0.70;
const WHEEL_RADIUS = 0.35;
let initialization;

export function loadRapier() {
  initialization ??= RAPIER.init().catch(error => {
    initialization = undefined;
    throw error;
  });
  return initialization;
}

function yawRotation(yaw) {
  return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

export function createRapierDrive(car, groundY, wheelLayout, seed, region) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const originX = car.x;
  const originZ = car.z;
  world.timestep = STEP;
  const canyon = region?.kind === 'canyon';
  if (canyon) {
    const { vertices, triangles } = bridgeDeck(region);
    for (let i = 0; i < vertices.length; i += 3) {
      vertices[i] -= originX;
      vertices[i + 2] -= originZ;
    }
    world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, triangles).setFriction(0.75));
  }
  const chassis = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(0, groundY + WHEEL_RADIUS + SUSPENSION_REST - WHEEL_ANCHOR + 0.05, 0)
    .setRotation(yawRotation(car.yaw))
    .setLinearDamping(0.047).setAngularDamping(1.45).setCcdEnabled(true).setCanSleep(false));
  world.createCollider(RAPIER.ColliderDesc.cuboid(CAR_WIDTH / 2 - 0.06, 0.32, CAR_LENGTH / 2 - 0.15)
    .setMass(1120).setFriction(0.65), chassis);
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

  const colliders = new Map();
  const contact = { x: 0, y: 0, z: 0 };
  const rawWheelAngles = new Float64Array(wheelLayout.length);
  let clock = 0;
  let steering = 0;
  const updateDrivetrain = createDrivetrain();
  const pose = {
    x: car.x, y: groundY + BODY_HEIGHT, z: car.z, rotation: yawRotation(car.yaw),
    speed: 0, drivetrain: updateDrivetrain(0, 0, 0), slide: 0, bodyHeight: BODY_HEIGHT, wheels: wheelLayout.map(() => ({ y: WHEEL_RADIUS, rotation: 0, steer: 0 })),
  };

  function syncTerrain(chunks) {
    const cx = Math.floor(pose.x / CHUNK_SIZE);
    const cz = Math.floor(pose.z / CHUNK_SIZE);
    for (const [key, { chunk, handles }] of colliders) {
      if (chunks.get(key) === chunk &&
          Math.abs(chunk.x / CHUNK_SIZE - cx) <= 1 && Math.abs(chunk.z / CHUNK_SIZE - cz) <= 1) continue;
      for (const handle of handles) world.removeCollider(handle, false);
      colliders.delete(key);
    }
    for (let z = cz - 1; z <= cz + 1; z++) {
      for (let x = cx - 1; x <= cx + 1; x++) {
        const key = `${x},${z}`;
        const chunk = chunks.get(key);
        if (!chunk || chunk.coarse || colliders.has(key)) continue;
        const terrain = RAPIER.ColliderDesc.trimesh(chunk.positions, TRIANGLES, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
          .setTranslation(chunk.x - originX, 0, chunk.z - originZ).setFriction(0.75);
        const handles = [world.createCollider(terrain)];
        for (const wreck of chunk.wrecks) {
          const { length, width, height } = WRECK_TYPES[wreck.style] ?? WRECK_TYPES[1];
          handles.push(world.createCollider(RAPIER.ColliderDesc.cuboid(width / 2, height * 0.43, length / 2)
            .setTranslation(wreck.x - originX, wreck.y + height * 0.38, wreck.z - originZ)
            .setRotation(yawRotation(wreck.yaw)).setFriction(0.7)));
        }
        for (const obstacle of chunk.roadsideObstacles ?? []) {
          handles.push(world.createCollider(RAPIER.ColliderDesc.cuboid(obstacle.width / 2, obstacle.height / 2, obstacle.length / 2)
            .setTranslation(obstacle.x - originX, obstacle.y, obstacle.z - originZ)
            .setRotation(yawRotation(obstacle.yaw)).setFriction(0.72)));
        }
        for (const rail of chunk.guardrails ?? []) {
          const span = railSpan(rail);
          const rotation = yawRotation(span.yaw);
          const sin = Math.sin(span.pitch / 2);
          const cos = Math.cos(span.pitch / 2);
          handles.push(world.createCollider(RAPIER.ColliderDesc.cuboid(RAIL_WIDTH / 2, 0.40, span.length / 2 + 0.03)
            .setTranslation(span.x - originX, span.y - 0.17, span.z - originZ)
            .setRotation({ x: rotation.w * sin, y: rotation.y * cos, z: -rotation.y * sin, w: rotation.w * cos })
            .setFriction(0.35)));
        }
        colliders.set(key, { chunk, handles });
      }
    }
  }

  function hasSupport(x, z) {
    // Wheels must have loaded triangles under them before stepping near a chunk edge.
    for (const dx of [-3.6, 3.6]) {
      for (const dz of [-3.6, 3.6]) {
        const cx = Math.floor((x + dx) / CHUNK_SIZE);
        const cz = Math.floor((z + dz) / CHUNK_SIZE);
        if (!colliders.has(`${cx},${cz}`)) return false;
      }
    }
    return true;
  }

  function step(delta, throttle, steer, chunks, handbrake = false) {
    syncTerrain(chunks);
    clock = Math.min(clock + delta, STEP * 4);
    while (clock >= STEP) {
      if (!hasSupport(pose.x, pose.z)) {
        clock = 0;
        break;
      }
      clock -= STEP;
      const { x, z } = chassis.linvel();
      const q = pose.rotation;
      const forwardX = -2 * (q.x * q.z + q.y * q.w);
      const forwardZ = 2 * (q.x * q.x + q.y * q.y) - 1;
      const forwardSpeed = x * forwardX + z * forwardZ;
      const speed = Math.hypot(x, z);
      const drivetrain = updateDrivetrain(STEP, handbrake ? Math.min(0, throttle) : throttle, forwardSpeed);
      const steerLimit = 0.52 / (1 + (speed / 11) ** 1.35);
      const steerTarget = -steer * steerLimit;
      steering += (steerTarget - steering) * (1 - Math.exp(-STEP / (steer === 0 ? 0.14 : 0.20)));
      pose.slide = Math.min(1, Math.abs(x * forwardZ - z * forwardX) / 5);
      for (const [i, wheel] of wheelLayout.entries()) {
        const hit = vehicle.wheelIsInContact(i) ? vehicle.wheelContactPoint(i, contact) : null;
        const paved = hit && terrainAt(hit.x + originX, hit.z + originZ, seed, region).roadDistance <= ROAD_HALF_WIDTH &&
          (!canyon || !(bridgeSurface(hit.x + originX, hit.z + originZ, region) > hit.y + 0.5));
        const rearLocked = handbrake && !wheel.front;
        const slip = rearLocked ? (paved ? 0.70 : 0.56) : (paved ? 1.85 : 1.05);
        const sideGrip = rearLocked ? (paved ? 0.22 : 0.16) : (paved ? 1.12 : 0.78);
        vehicle.setWheelFrictionSlip(i, slip);
        vehicle.setWheelSideFrictionStiffness(i, sideGrip);
        vehicle.setWheelSteering(i, wheel.front ? steering : 0);
        vehicle.setWheelEngineForce(i, handbrake ? 0 : drivetrain.force * (wheel.front ? 0.20 : 0.30));
        const serviceBrake = drivetrain.brake * (wheel.front ? 1.14 : 0.86);
        vehicle.setWheelBrake(i, rearLocked ? Math.max(145, serviceBrake) : serviceBrake);
      }
      vehicle.updateVehicle(STEP, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC);
      world.step();
      const location = chassis.translation();
      const velocity = chassis.linvel();
      pose.x = location.x + originX;
      pose.y = location.y;
      pose.z = location.z + originZ;
      pose.rotation = chassis.rotation();
      pose.speed = Math.hypot(velocity.x, velocity.z);
      for (const [i, wheel] of pose.wheels.entries()) {
        wheel.y = BODY_HEIGHT + WHEEL_ANCHOR - vehicle.wheelSuspensionLength(i);
        const rawAngle = vehicle.wheelRotation(i);
        // Rapier uses virtual wheels. Preserve the rendered rear angle during a lockup.
        if (!handbrake || wheelLayout[i].front) wheel.rotation -= rawAngle - rawWheelAngles[i];
        rawWheelAngles[i] = rawAngle;
        wheel.steer = vehicle.wheelSteering(i);
      }
    }
    return pose;
  }

  return {
    step,
    dispose() {
      world.removeVehicleController(vehicle);
      world.free();
    },
  };
}
