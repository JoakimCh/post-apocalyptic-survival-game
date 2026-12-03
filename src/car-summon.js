import { CAR_LENGTH, CAR_WIDTH } from './road-vehicles.js?v=switchback-mountain-1';
import { ROAD_HALF_WIDTH } from './terrain.js?v=switchback-mountain-1';

// Choose where a called car appears: close to the survivor, on fairly flat ground, clear of
// rocks, wrecks and buildings, and lined up with the road when one is near.
export function findCarSpot(survivor, facing, { groundAt, terrainAt, physics }) {
  let best = null;
  const footprint = (x, z, yaw) => {
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].map(([sx, sz]) => {
      const lx = sx * CAR_WIDTH / 2;
      const lz = sz * CAR_LENGTH / 2;
      const px = x + lx * cos + lz * sin;
      const pz = z - lx * sin + lz * cos;
      return groundAt(px, pz);
    });
  };
  const roadYaw = (x, z) => {
    // The road runs where the distance to its centre stays smallest.
    let yaw = facing;
    let lowest = Infinity;
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 12;
      const dx = Math.sin(angle) * 4;
      const dz = Math.cos(angle) * 4;
      const along = terrainAt(x + dx, z + dz).roadDistance + terrainAt(x - dx, z - dz).roadDistance;
      if (along < lowest) {
        lowest = along;
        yaw = angle;
      }
    }
    // Face roughly the way he faces.
    return Math.cos(yaw - facing) < 0 ? yaw + Math.PI : yaw;
  };

  // He faces (-sin, -cos) of his yaw. Prefer spots ahead and to the side, where the camera sees them.
  const ahead = facing + Math.PI;
  const offsets = [0.8, -0.8, 1.3, -1.3, 0.35, -0.35, 1.8, -1.8, 2.4, -2.4, Math.PI];
  for (const radius of [5, 6.5, 9, 12]) {
    for (const [i, offset] of offsets.entries()) {
      const angle = ahead + offset;
      const x = survivor.x + Math.sin(angle) * radius;
      const z = survivor.z + Math.cos(angle) * radius;
      const terrain = terrainAt(x, z);
      if (terrain.submerged) continue;
      const road = terrain.roadDistance < ROAD_HALF_WIDTH - 1;
      const yaw = road ? roadYaw(x, z) : facing;
      const heights = footprint(x, z, yaw);
      const spread = Math.max(...heights) - Math.min(...heights);
      if (spread > 0.9) continue;
      // Rest on the highest point under the car so no wheel starts below the ground.
      const y = Math.max(...heights);
      if (physics && !clear(physics, x, y, z, yaw)) continue;
      // Prefer in front of him; flatter ground and the road count, but not enough to put the car behind him.
      const score = spread * 1.2 + Math.abs(radius - 5) * 0.25 + i * 0.15 - (road ? 1.5 : 0);
      if (!best || score < best.score) best = { x, y, z, yaw, score };
    }
    if (best && best.score < 1) break;
  }
  return best;
}

function clear(physics, x, y, z, yaw) {
  const { RAPIER, world } = physics;
  let blocked = false;
  const center = physics.toPhysics(x, y + 1.15, z);
  world.intersectionsWithShape(center, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
    new RAPIER.Cuboid(CAR_WIDTH / 2 + 0.25, 0.7, CAR_LENGTH / 2 + 0.3), collider => {
      if (physics.isTerrain(collider)) return true;
      blocked = true;
      return false;
    });
  return !blocked;
}
