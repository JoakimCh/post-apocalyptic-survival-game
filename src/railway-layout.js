// Shared by the regional planner, the terrain workers, and the scene.
export const RAIL_GAUGE = 1.435;
export const RAIL_BED_HALF_WIDTH = 2.65;
export const RAIL_EARTHWORK_REACH = 22;
const INDEX_SIZE = 128;
const key = (x, z) => `${Math.floor(x / INDEX_SIZE)},${Math.floor(z / INDEX_SIZE)}`;

export function railwayIndex(points) {
  const tiles = new Map();
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const dx = b.x - a.x, dz = b.z - a.z;
    const segment = { a, b, dx, dz, lengthSquared: dx ** 2 + dz ** 2 };
    for (let z = Math.floor((Math.min(a.z, b.z) - RAIL_EARTHWORK_REACH) / INDEX_SIZE);
      z <= Math.floor((Math.max(a.z, b.z) + RAIL_EARTHWORK_REACH) / INDEX_SIZE); z++) {
      for (let x = Math.floor((Math.min(a.x, b.x) - RAIL_EARTHWORK_REACH) / INDEX_SIZE);
        x <= Math.floor((Math.max(a.x, b.x) + RAIL_EARTHWORK_REACH) / INDEX_SIZE); x++) {
        const id = `${x},${z}`;
        if (!tiles.has(id)) tiles.set(id, []);
        tiles.get(id).push(segment);
      }
    }
  }
  return tiles;
}

export function railwayAt(plan, x, z, reach = RAIL_EARTHWORK_REACH) {
  if (!plan) return null;
  const segments = plan.tiles.get(key(x, z));
  let best = reach ** 2;
  let hit = null;
  for (const segment of segments ?? []) {
    const { a, dx, dz, lengthSquared } = segment;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSquared));
    const distance = (x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2;
    if (distance >= best) continue;
    best = distance;
    hit = { ...segment, t };
  }
  if (!hit) return null;
  const { a, b, t } = hit;
  return {
    distance: Math.sqrt(best), y: a.y + (b.y - a.y) * t,
    bridge: a.bridge && b.bridge, crossing: a.crossing || b.crossing, bore: a.bore ?? b.bore,
    s: a.s + (b.s - a.s) * t,
  };
}

export function railPose(points, metres) {
  const s = Math.min(points.at(-1).s, Math.max(0, metres));
  let low = 0, high = points.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (points[middle].s <= s) low = middle;
    else high = middle;
  }
  const a = points[low], b = points[high];
  const t = (s - a.s) / (b.s - a.s);
  return { s, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
    yaw: Math.atan2(b.x - a.x, b.z - a.z), pitch: Math.atan2(a.y - b.y, b.s - a.s) };
}

export function railwaySupport(plan, chunkX, chunkZ) {
  const segments = plan?.tiles.get(key(chunkX, chunkZ));
  if (!segments) return null;
  const positions = [];
  const triangles = [];
  const add = (a, b, dx, dz, width, ay, by) => {
    const i = positions.length / 3;
    positions.push(a.x - chunkX + dx * width, a.y + ay, a.z - chunkZ + dz * width,
      a.x - chunkX - dx * width, a.y + ay, a.z - chunkZ - dz * width,
      b.x - chunkX + dx * width, b.y + by, b.z - chunkZ + dz * width,
      b.x - chunkX - dx * width, b.y + by, b.z - chunkZ - dz * width);
    triangles.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
  };
  for (const { a, b, dx, dz, lengthSquared } of segments) {
    const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5;
    if (mx < chunkX || mx >= chunkX + INDEX_SIZE || mz < chunkZ || mz >= chunkZ + INDEX_SIZE) continue;
    const length = Math.sqrt(lengthSquared);
    if (a.bridge || b.bridge) add(a, b, dz / length, -dx / length, 2.8, 0.02, 0.02);
    else if (a.bore && a.s >= a.bore.start - 7 && b.s <= a.bore.end + 7) {
      add(a, b, dz / length, -dx / length, 3.7, 0.02, 0.02);
    }
  }
  return triangles.length ? { positions: Float32Array.from(positions), indices: Uint32Array.from(triangles) } : null;
}
