import { REGION_SIZE, worldAtRegion } from './region-warp.js?v=rivers-5';
import { noise } from './terrain-noise.js?v=rivers-5';
import { riverPlans } from './river-plan.js?v=rivers-5';

export const BRIDGE_HALF_WIDTH = 5.8;
const mix = (a, b, t) => a + (b - a) * t;
const plans = new WeakMap();

export function riverBridges(seed) {
  const rivers = riverPlans(seed);
  if (plans.has(rivers)) return plans.get(rivers);
  const bridges = rivers.flatMap(river => river.crossings.map(({ lane, start, halfSpan, approach }) => {
    const i = river.points.findIndex((b, i, points) => {
      const a = points[i - 1];
      return a && a.v < lane && b.v >= lane && b.u >= start && b.u < start + 1;
    });
    const a = river.points[i - 1];
    const b = river.points[i];
    const fraction = (lane - a.v) / (b.v - a.v);
    const u = mix(a.u, b.u, fraction);
    const waterLevel = mix(a.level, b.level, fraction);
    const valleyFloor = 17 + 35 * noise(u / 3, lane / 3, seed ^ 0x2fc14);
    const level = Math.max(waterLevel + 6.5, valleyFloor + 2);
    const center = worldAtRegion(u, lane, seed);
    const sections = Math.ceil((halfSpan * 2 + 4) / 4);
    const rows = [];
    const rails = [];
    const positions = [];
    const indices = [];
    for (let row = 0; row <= sections; row++) {
      // Overlap the graded approaches by two metres at each end.
      const along = u + mix(-halfSpan - 2, halfSpan + 2, row / sections) / REGION_SIZE;
      const edges = [1, -1].map(side => ({
        ...worldAtRegion(along, lane + side * BRIDGE_HALF_WIDTH / REGION_SIZE, seed), y: level,
      }));
      rows.push(edges);
      positions.push(...edges.flatMap(({ x, y, z }) => [x - center.x, y, z - center.z]));
      if (!row) continue;
      const k = 2 * (row - 1);
      indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      for (let side = 0; side < 2; side++) rails.push({ a: rows[row - 1][side], b: edges[side] });
    }
    return { u, lane, halfSpan, approach, level, center, rails, rows,
      positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
  }));
  plans.set(rivers, bridges);
  return bridges;
}

export function bridgeAtRegion(u, v, seed) {
  const lane = Math.round(v);
  const cross = Math.abs(v - lane) * REGION_SIZE;
  if (cross >= 25) return null;
  for (const bridge of riverBridges(seed)) {
    if (bridge.lane !== lane) continue;
    const along = Math.abs(u - bridge.u) * REGION_SIZE;
    if (along <= bridge.halfSpan + bridge.approach) return { bridge, along, cross };
  }
  return null;
}

export function bridgeDeckHeight(u, v, seed) {
  const hit = bridgeAtRegion(u, v, seed);
  if (hit && hit.along <= hit.bridge.halfSpan + 2 && hit.cross <= BRIDGE_HALF_WIDTH) return hit.bridge.level;
}

export function bridgeDecksForChunk(bridges, x, z, size) {
  return bridges.filter(({ center }) =>
    center.x >= x && center.x < x + size && center.z >= z && center.z < z + size);
}
