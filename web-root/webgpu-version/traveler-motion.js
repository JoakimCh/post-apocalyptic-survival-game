import { EYE_HEIGHT } from './movement.js?v=native-112-handling';
import { shortestTurn } from './camera.js?v=native-112-handling';

// Follow actual displacement so sliding along a wall turns the body along it.
// The view angle remains independent of the walk animation.
export function walkFacing(yaw, dx, dz, dt) {
  const heading = Math.atan2(-dx, -dz);
  return yaw + shortestTurn(heading - yaw) * Math.min(1, dt * 12);
}

// The survivor and his dog. Walking is seen from behind him: the walker's eye-level pose
// (`body`) moves as before, and the camera stands back from his head along the view. The dog
// follows on foot, sits when waiting and rides at the passenger window.
export function createTravelerMotion(view, walker, canvas) {
  const survivor = { x: 0, y: 0, z: 0, yaw: 0, phase: 0, stride: 0, shown: false };
  const dog = { x: 0, y: 0, z: 0, yaw: 0, phase: 0, stride: 0, wag: 0, sit: 0, vx: 0, vz: 0, idle: 0, placed: false };

  function walkFigure(dt) {
    const feet = view.y - EYE_HEIGHT;
    const dx = view.x - survivor.x, dz = view.z - survivor.z;
    const moved = survivor.shown ? Math.hypot(dx, dz) : 0;
    const speed = dt > 0 ? moved / dt : 0;
    if (moved > 1e-3 && moved < 3) {
      survivor.travelYaw = survivor.yaw = walkFacing(survivor.yaw, dx, dz, dt);
    } else if (!survivor.shown) survivor.travelYaw = survivor.yaw = view.yaw;
    survivor.stride += (Math.min(1, speed / 8.5) - survivor.stride) * Math.min(1, dt * 8);
    survivor.phase += Math.min(moved, 1) * Math.PI / (0.88 + 0.53 * survivor.stride);
    survivor.time = (survivor.time ?? 0) + dt;
    const delta = view.yaw - survivor.yaw;
    survivor.look = Math.max(-0.72, Math.min(0.72, shortestTurn(delta)));
    survivor.crouch = walker.crouch ?? 0;
    survivor.airborne = !!walker.fall;
    Object.assign(survivor, { x: view.x, y: feet, z: view.z, shown: true });
  }

  function followDog(dt, stream, seconds) {
    const { x, z, travelYaw: yaw = survivor.yaw } = survivor;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    // At his left, a step ahead where the camera behind him sees it; well clear of a car.
    const side = Math.min(1.2, 0.78 * canvas.width / Math.max(1, canvas.height) + 0.36), behind = -0.6;
    const tx = x - cos * side + sin * behind;
    const tz = z + sin * side + cos * behind;
    if (!dog.placed || Math.hypot(dog.x - x, dog.z - z) > 90) {
      Object.assign(dog, { x: tx, z: tz, vx: 0, vz: 0, placed: true });
    }
    const gap = Math.hypot(tx - dog.x, tz - dog.z);
    const want = gap < 0.5 ? 0 : Math.min(10, (gap - 0.3) * 2.8);
    const ux = gap > 1e-3 ? (tx - dog.x) / gap : 0, uz = gap > 1e-3 ? (tz - dog.z) / gap : 0;
    const blend = Math.min(1, dt * 5);
    dog.vx += (ux * want - dog.vx) * blend;
    dog.vz += (uz * want - dog.vz) * blend;
    const speed = Math.hypot(dog.vx, dog.vz);
    dog.x += dog.vx * dt;
    dog.z += dog.vz * dt;
    const ground = stream.supportAt(dog.x, dog.z, dog.y + 0.6) ?? stream.heightAt(dog.x, dog.z);
    if (ground !== null) dog.y = ground;
    const heading = speed > 0.3 ? Math.atan2(-dog.vx, -dog.vz) : Math.atan2(dog.x - x, dog.z - z);
    const turn = shortestTurn(heading - dog.yaw);
    dog.yaw += turn * Math.min(1, dt * (speed > 0.3 ? 10 : 3));
    dog.time = seconds;
    const gaze = Math.atan2(dog.x - x, dog.z - z) - dog.yaw;
    dog.look = Math.max(-0.65, Math.min(0.65, shortestTurn(gaze))) + Math.sin(seconds * 1.8) * 0.1;
    dog.stride = Math.min(1, speed / 5);
    dog.phase += speed * dt * Math.PI * 2 / (1.05 + dog.stride * 0.59);
    dog.idle = speed < 0.2 ? dog.idle + dt : 0;
    dog.sit += ((dog.idle > 3 ? 1 : 0) - dog.sit) * Math.min(1, dt * 3);
    dog.wag = Math.sin(seconds * (speed > 0.3 ? 7 : 11)) * (0.35 + 0.25 * (1 - dog.sit));
  }

  // The camera behind and above his head, pulled in where a wall would come between.
  // Aiming (`aim` 0-1) brings it in over his right shoulder.
  // As in the original: 1.5 m back and 0.68 m to the side at full aim, eased in.
  function placeCamera(stream, aim = 0) {
    const t = aim * aim * (3 - 2 * aim);
    const head = { x: view.x + Math.cos(view.yaw) * 0.68 * t, y: view.y - EYE_HEIGHT + 1.65 - 0.34 * (walker.crouch ?? 0), z: view.z - Math.sin(view.yaw) * 0.68 * t };
    const pitch = view.pitch;
    const fx = -Math.sin(view.yaw) * Math.cos(pitch), fy = Math.sin(pitch), fz = -Math.cos(view.yaw) * Math.cos(pitch);
    let distance = 3.95 - 2.45 * t;
    for (let tries = 0; tries < 4; tries++) {
      if (stream.pathClear(head.x, head.y, head.z, head.x - fx * distance, head.y - fy * distance + 0.35, head.z - fz * distance, 0.2)) break;
      distance *= 0.55;
    }
    view.x = head.x - fx * distance;
    view.y = head.y - fy * distance + 0.35;
    view.z = head.z - fz * distance;
    const ground = stream.heightAt(view.x, view.z);
    if (ground !== null) view.y = Math.max(view.y, ground + 0.4);
  }

  return { survivor, dog, walkFigure, followDog, placeCamera };
}
