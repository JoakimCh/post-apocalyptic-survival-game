import { RAIL_BED_HALF_WIDTH, railwayAt } from './railway-layout.js?v=railway-1';

const blend = (a, b, t) => {
  const f = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return f * f * (3 - 2 * f);
};

export function railGround(hit, height, roadDistance) {
  if (!hit || hit.bridge) return height;
  if (hit.bore && hit.s >= hit.bore.start && hit.s <= hit.bore.end) return height;
  const difference = hit.y - height;
  const reach = hit.crossing ? 16 : Math.min(22, 7 + Math.abs(difference) * 1.4);
  const feather = 1 - blend(RAIL_BED_HALF_WIDTH + 1.9, reach, hit.distance);
  // A crossing is poured flush into the roadway. Preserve a nearby parallel road.
  const pavement = hit.crossing ? 1 : blend(5, 14, roadDistance);
  return height + (difference - (hit.crossing ? 0 : 0.19)) * feather * pavement;
}

// The rectangular portal opening sits between the cut approach and the untouched roof.
// Keep the original index count for the terrain batches and omit the same faces in Rapier.
export function tunnelTerrainIndices(plan, positions, indices, originX, originZ) {
  if (!plan?.tunnels.length) return null;
  const portalTiles = plan.portalTiles;
  if (!portalTiles.has(`${Math.floor(originX / 128)},${Math.floor(originZ / 128)}`)) return null;
  const points = Array.from({ length: positions.length / 3 }, (_, i) => {
    const offset = i * 3;
    return railwayAt(plan, originX + positions[offset], originZ + positions[offset + 2], 9);
  });
  let result;
  for (let i = 0; i < indices.length; i += 3) {
    const a = points[indices[i]], b = points[indices[i + 1]], c = points[indices[i + 2]];
    if (!a?.bore || !b?.bore || !c?.bore) continue;
    const { start, end } = a.bore;
    const low = Math.min(a.s, b.s, c.s), high = Math.max(a.s, b.s, c.s);
    if ((low < start && high >= start) || (low <= end && high > end)) {
      result ??= indices.slice();
      result[i + 1] = result[i + 2] = result[i];
    }
  }
  return result ?? null;
}
