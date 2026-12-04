// Shared by the regional planner, the terrain workers, and the scene.
export const RAIL_GAUGE = 1.435;
export const RAIL_BED_HALF_WIDTH = 2.65;
export const RAIL_EARTHWORK_REACH = 32;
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
    bridge: a.bridge && b.bridge, crossing: a.crossing || b.crossing,
    crossingBlend: a.crossingBlend + (b.crossingBlend - a.crossingBlend) * t, bore: a.bore ?? b.bore,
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
    speedLimit: a.speedLimit + (b.speedLimit - a.speedLimit) * t,
    yaw: Math.atan2(b.x - a.x, b.z - a.z), pitch: Math.atan2(a.y - b.y, b.s - a.s) };
}

export function stationPlatformSide(station) {
  return Math.cos(station.yaw) * station.access.dx - Math.sin(station.yaw) * station.access.dz > 0 ? -1 : 1;
}

export function stationAtPlatform(plan, position) {
  for (const station of plan?.stations ?? []) {
    const { x, y, z } = position;
    if (Math.abs(y - station.y) > 3.2) continue;
    const dx = x - station.x, dz = z - station.z;
    const sin = Math.sin(station.yaw), cos = Math.cos(station.yaw);
    const along = dx * sin + dz * cos;
    const across = (dx * cos - dz * sin) * stationPlatformSide(station);
    // Include the platform, the station building, and the immediate approaches at either end.
    if (Math.abs(along) <= 53 && across >= 1.8 && across <= 15) return station;
  }
  return null;
}

export function railwayLanding(station) {
  const side = stationPlatformSide(station);
  const dx = Math.sin(station.yaw), dz = Math.cos(station.yaw);
  return { x: station.x + dx * 27 + side * dz * 4.65, y: station.y + 0.84,
    z: station.z + dz * 27 - side * dx * 4.65, yaw: station.yaw + Math.PI };
}

export function railwaySupport(plan, chunkX, chunkZ) {
  const segments = plan?.tiles.get(key(chunkX, chunkZ));
  if (!plan) return null;
  const positions = [];
  const triangles = [];
  const add = (a, b, dx, dz, width, ay, by) => {
    const i = positions.length / 3;
    positions.push(a.x - chunkX + dx * width, a.y + ay, a.z - chunkZ + dz * width,
      a.x - chunkX - dx * width, a.y + ay, a.z - chunkZ - dz * width,
      b.x - chunkX + dx * width, b.y + by, b.z - chunkZ + dz * width,
      b.x - chunkX - dx * width, b.y + by, b.z - chunkZ - dz * width);
    triangles.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  };
  for (const { a, b, dx, dz, lengthSquared } of segments ?? []) {
    const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5;
    if (mx < chunkX || mx >= chunkX + INDEX_SIZE || mz < chunkZ || mz >= chunkZ + INDEX_SIZE) continue;
    const length = Math.sqrt(lengthSquared);
    if (a.bridge || b.bridge) add(a, b, dz / length, -dx / length, 2.8, 0.02, 0.02);
    else if (a.bore && a.s >= a.bore.start - 7 && b.s <= a.bore.end + 7) {
      const nx = dz / length, nz = -dx / length;
      add(a, b, nx, nz, 3.7, 0.02, 0.02);
      for (const side of [-1, 1]) {
        const i = positions.length / 3;
        const ax = a.x - chunkX + side * nx * 3.68, az = a.z - chunkZ + side * nz * 3.68;
        const bx = b.x - chunkX + side * nx * 3.68, bz = b.z - chunkZ + side * nz * 3.68;
        positions.push(ax, a.y, az, bx, b.y, bz, ax, a.y + 2.3, az, bx, b.y + 2.3, bz);
        triangles.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
      }
    }
  }
  for (const station of plan.stations) {
    if (station.x < chunkX || station.x >= chunkX + INDEX_SIZE || station.z < chunkZ || station.z >= chunkZ + INDEX_SIZE) continue;
    const dx = Math.sin(station.yaw), dz = Math.cos(station.yaw);
    const side = stationPlatformSide(station);
    const point = (s, cross) => ({
      x: station.x + s * dx + side * cross * dz, y: station.y, z: station.z + s * dz - side * cross * dx,
    });
    const a = point(-44, 4.75), b = point(44, 4.75);
    add(a, b, dz, -dx, 2.64, 0.84, 0.84);
    // Low access ramps into the apron let the survivor step onto either end of the platform.
    add(point(-49, 4.75), a, dz, -dx, 2.5, 0.05, 0.84);
    add(b, point(49, 4.75), dz, -dx, 2.5, 0.84, 0.05);
  }
  return triangles.length ? { positions: Float32Array.from(positions), indices: Uint32Array.from(triangles) } : null;
}
