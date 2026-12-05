import { RAIL_BED_HALF_WIDTH, railwayAt } from './railway-layout.js?v=procedural-1';

const blend = (a, b, t) => {
  const f = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return f * f * (3 - 2 * f);
};

// Only triangles inside the opening go: below the headwall (6.6 m) between the pillars, and below
// the wing walls (2.8 m) beside them. Anything higher is hillside and must stay, or the hole shows
// the inside of the mountain. Coarse chunks keep every triangle: one of their 16 m triangles is far
// bigger than the opening.
const OPENING_TOP = 6.6;
const PORTAL_ROOF = 6.5;
const OPENING_HALF = 4.8;
const WING_TOP = 2.8;
const WING_HALF = 8.3;

export function railGround(hit, height, roadDistance) {
  if (!hit || hit.bridge) return height;
  if (hit.bore && hit.s >= hit.bore.start && hit.s <= hit.bore.end) {
    const cover = Math.max(0, hit.y + 6.1 - height);
    let ground = height + cover * (1 - blend(4.4, 13, hit.distance));
    // Just inside a portal the roof comes down to the top of the headwall, and the hill rises
    // behind it. The portal opening then holds only low triangles, which are cut away below,
    // and the hillside over the headwall stays whole.
    const roof = hit.y + PORTAL_ROOF;
    if (ground > roof) {
      const depth = Math.min(hit.s - hit.bore.start, hit.bore.end - hit.s);
      const hold = (1 - blend(5, 14, depth)) * (1 - blend(4.8, 9, hit.distance));
      ground = roof + (ground - roof) * (1 - hold);
    }
    return ground;
  }
  const difference = hit.y - height;
  const crossing = hit.crossingBlend;
  // Banks and cuttings slope at about one in two, so a bank reads as earthwork, not a wall.
  const reach = Math.min(32, Math.max(8 + Math.abs(difference) * 2.2, 21 * crossing));
  const feather = 1 - blend(RAIL_BED_HALF_WIDTH + 1.9, reach, hit.distance);
  // A crossing is poured flush into the roadway. Preserve a nearby parallel road.
  const pavement = Math.max(crossing, blend(5, 14, roadDistance));
  return height + (difference - (1 - crossing) * 0.22) * feather * pavement;
}

// The rectangular portal opening sits between the cut approach and the untouched roof.
// Keep the original index count for the terrain batches and omit the same faces in Rapier.
export function tunnelTerrainIndices(plan, positions, indices, originX, originZ, coarse = false) {
  if (!plan?.tunnels.length || coarse) return null;
  const portalTiles = plan.portalTiles;
  if (!portalTiles.has(`${Math.floor(originX / 128)},${Math.floor(originZ / 128)}`)) return null;
  const points = Array.from({ length: positions.length / 3 }, (_, i) => {
    const offset = i * 3;
    const hit = railwayAt(plan, originX + positions[offset], originZ + positions[offset + 2], WING_HALF);
    if (!hit?.bore) return null;
    const rise = positions[offset + 1] - hit.y;
    return rise <= (hit.distance <= OPENING_HALF ? OPENING_TOP : WING_TOP) + 0.1 ? hit : null;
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
