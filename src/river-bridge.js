import { REGION_SIZE, worldAtRegion } from './region-warp.js?v=procedural-3';
import { noise } from './terrain-noise.js?v=procedural-3';
import { riverPlans, riversInRegion } from './river-plan.js?v=procedural-3';

export const BRIDGE_HALF_WIDTH = 5.8;
const mix = (a, b, t) => a + (b - a) * t;
const plans = new WeakMap();

// The bridges round the start (see riverPlans).
export function riverBridges(seed) {
  return riverPlans(seed).flatMap(river => bridgesOf(river, seed));
}

// The bridges of the rivers reaching into a box of region space, planning their basins if needed.
export function riverBridgesInRegion(minU, minV, maxU, maxV, seed) {
  return riversInRegion(minU, minV, maxU, maxV, seed).flatMap(river => bridgesOf(river, seed));
}

function bridgesOf(river, seed) {
  if (plans.has(river)) return plans.get(river);
  const bridges = river.crossings.map(({ acrossX, lane, start, halfSpan, approach: baseApproach }) => {
    const along = acrossX ? 'u' : 'v';
    const cross = acrossX ? 'v' : 'u';
    const i = river.points.findIndex((b, i, points) => {
      const a = points[i - 1];
      if (!a || !((a[cross] < lane && b[cross] >= lane) || (a[cross] > lane && b[cross] <= lane))) return false;
      const position = mix(a[along], b[along], (lane - a[cross]) / (b[cross] - a[cross]));
      return Math.floor(position) === start;
    });
    const a = river.points[i - 1];
    const b = river.points[i];
    const fraction = (lane - a[cross]) / (b[cross] - a[cross]);
    const crossing = mix(a[along], b[along], fraction);
    const u = acrossX ? crossing : lane;
    const v = acrossX ? lane : crossing;
    const waterLevel = mix(a.level, b.level, fraction);
    const valleyFloor = 17 + 35 * noise(u / 3, v / 3, seed ^ 0x2fc14);
    const level = Math.max(waterLevel + 6.5, valleyFloor + 2);
    // Lengthen a high approach where the next junction leaves room for the slope.
    const available = Math.abs(crossing - Math.round(crossing)) * REGION_SIZE - halfSpan - 12;
    const extra = Math.max(0, Math.min(62, 5 * (level - valleyFloor - 9)));
    const approach = Math.min(baseApproach + extra, Math.max(baseApproach, available));
    const center = worldAtRegion(u, v, seed);
    const sections = Math.ceil((halfSpan * 2 + 4) / 4);
    const rows = [];
    const rails = [];
    const positions = [];
    const indices = [];
    for (let row = 0; row <= sections; row++) {
      // Overlap the graded approaches by two metres at each end.
      const coordinate = crossing + mix(-halfSpan - 2, halfSpan + 2, row / sections) / REGION_SIZE;
      const edges = (acrossX ? [1, -1] : [-1, 1]).map(side => {
        const edge = lane + side * BRIDGE_HALF_WIDTH / REGION_SIZE;
        return { ...worldAtRegion(acrossX ? coordinate : edge, acrossX ? edge : coordinate, seed), y: level };
      });
      rows.push(edges);
      positions.push(...edges.flatMap(({ x, y, z }) => [x - center.x, y, z - center.z]));
      if (!row) continue;
      const k = 2 * (row - 1);
      indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      for (let side = 0; side < 2; side++) rails.push({ a: rows[row - 1][side], b: edges[side] });
    }
    return { u, v, acrossX, lane, crossing, halfSpan, approach, level, center, rails, rows,
      positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
  });
  plans.set(river, bridges);
  return bridges;
}

export function bridgeAtRegion(u, v, seed) {
  if (Math.min(Math.abs(u - Math.round(u)), Math.abs(v - Math.round(v))) * REGION_SIZE >= 25) return null;
  for (const bridge of riverBridgesInRegion(u - 0.2, v - 0.2, u + 0.2, v + 0.2, seed)) {
    const cross = Math.abs((bridge.acrossX ? v : u) - bridge.lane) * REGION_SIZE;
    if (cross >= 25) continue;
    const along = Math.abs((bridge.acrossX ? u : v) - bridge.crossing) * REGION_SIZE;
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
