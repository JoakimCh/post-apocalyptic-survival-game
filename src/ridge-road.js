import { mountainRelief } from './terrain-noise.js?v=ridge-switchbacks-1';
import { REGION_SIZE, worldAtRegion } from './region-warp.js?v=ridge-switchbacks-1';

const SEGMENTS = 192;
const TURN_POINTS = [
  [0, 0], [0.105, -0.22], [0.19, 0.27], [0.28, -0.23],
  [0.38, 0.11], [0.52, -0.10], [0.64, 0.12],
  [0.72, -0.23], [0.81, 0.28], [0.90, -0.21], [1, 0],
];
const plans = new WeakMap();
const lerp = (a, b, t) => a + (b - a) * t;

export function ridgeRoadPlan(traverse, seed) {
  const existing = plans.get(traverse);
  if (existing) return existing;
  const { acrossX, start, end, flank, phase } = traverse;
  function point(t, side, scale) {
    const along = lerp(start, end, t);
    const next = TURN_POINTS.findIndex(([progress]) => progress >= t && progress > 0);
    const [from, a] = TURN_POINTS[next - 1];
    const [to, b] = TURN_POINTS[next];
    const fraction = (t - from) / (to - from);
    const eased = fraction * fraction * (3 - 2 * fraction);
    const cross = flank + 0.5 + side * scale * lerp(a, b, eased);
    const u = acrossX ? along : cross;
    const v = acrossX ? cross : along;
    return { u, v, ...worldAtRegion(u, v, seed) };
  }
  // Try mirrored and slightly wider alignments. Penalize high rock along the
  // approaches where the road is still low and a cut would need to be deeper.
  let best;
  for (const side of [1, -1]) {
    for (const scale of [0.88, 1.10]) {
      let score = 0;
      for (const t of [0.105, 0.19, 0.28, 0.40, 0.50, 0.60, 0.72, 0.81, 0.90]) {
        const { x, z } = point(t, side, scale);
        const target = 100 + 46 * Math.sin(Math.PI * t);
        score += (mountainRelief(x, z, seed) - target) ** 2;
      }
      score *= 1 + 0.06 * Math.cos(phase) * side;
      if (!best || score < best.score) best = { side, scale, score };
    }
  }
  const points = [];
  let length = 0;
  let mapLength = 0;
  for (let i = 0; i <= SEGMENTS; i++) {
    const p = point(i / SEGMENTS, best.side, best.scale);
    const last = points.at(-1);
    if (last) {
      length += Math.hypot(p.x - last.x, p.z - last.z);
      mapLength += Math.hypot(p.u - last.u, p.v - last.v);
    }
    points.push({ ...p, along: length, mapAlong: mapLength });
  }
  const { x, z } = points[SEGMENTS / 2];
  const rise = Math.max(85, Math.min(123, 0.75 * mountainRelief(x, z, seed)));
  const plan = { acrossX, start, end, points, length, mapLength, rise, flank };
  plans.set(traverse, plan);
  return plan;
}

export function ridgeRoadSection(plan, coordinate) {
  const index = (coordinate - plan.start) / (plan.end - plan.start) * SEGMENTS;
  if (index <= 0 || index >= SEGMENTS) return null;
  const i = Math.floor(index);
  const a = plan.points[i];
  const b = plan.points[i + 1];
  const t = index - i;
  return {
    along: lerp(a.along, b.along, t),
    cross: plan.acrossX ? lerp(a.v, b.v, t) : lerp(a.u, b.u, t),
  };
}

// Projection in world metres keeps the road width consistent through bends.
export function projectRidgeRoad(plan, x, z, u, v, reach) {
  const coordinate = plan.acrossX ? u : v;
  const index = (coordinate - plan.start) / (plan.end - plan.start) * SEGMENTS;
  if (index < -reach || index > SEGMENTS + reach) return null;
  const first = Math.max(0, Math.floor(index - reach));
  const last = Math.min(SEGMENTS - 1, Math.ceil(index + reach));
  let best;
  let nearest = Infinity;
  for (let i = first; i <= last; i++) {
    const a = plan.points[i];
    const b = plan.points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const tx = x - a.x;
    const tz = z - a.z;
    const t = Math.max(0, Math.min(1, (tx * dx + tz * dz) / (dx * dx + dz * dz)));
    const squared = (tx - dx * t) ** 2 + (tz - dz * t) ** 2;
    if (squared >= nearest) continue;
    nearest = squared;
    best = { a, b, t, side: Math.sign(dx * tz - dz * tx) || 1 };
  }
  if (!best) return null;
  const { a, b, t, side } = best;
  const along = lerp(a.along, b.along, t);
  const distance = Math.sqrt(nearest);
  return {
    u: lerp(a.u, b.u, t), v: lerp(a.v, b.v, t),
    along, distance, across: side * distance,
    mapAlong: lerp(a.mapAlong, b.mapAlong, t),
    clearance: Math.min(along, plan.length - along),
  };
}
