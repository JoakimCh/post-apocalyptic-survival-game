import { mountainRelief } from './terrain-noise.js?v=ridge-crossing-1';
import { REGION_SIZE, worldAtRegion } from './region-warp.js?v=ridge-crossing-1';

const SEGMENTS = 96;
const TAU = 2 * Math.PI;
const plans = new WeakMap();
const lerp = (a, b, t) => a + (b - a) * t;

export function ridgeRoadPlan(traverse, seed) {
  const existing = plans.get(traverse);
  if (existing) return existing;
  const { acrossX, start, end, flank, phase } = traverse;
  function point(t, side, bend) {
    const along = lerp(start, end, t);
    const envelope = t === 1 ? 0 : Math.sin(Math.PI * t);
    // Move from one valley to the other, spending more of the route near the ridge.
    const sweep = t + 0.35 * Math.sin(TAU * t) / TAU;
    const curves = 0.069 * Math.sin(3 * TAU * t + bend) + 0.036 * Math.sin(5 * TAU * t + phase);
    const depth = sweep + envelope * curves;
    const cross = flank + (side > 0 ? depth : 1 - depth);
    const u = acrossX ? along : cross;
    const v = acrossX ? cross : along;
    return { u, v, ...worldAtRegion(u, v, seed) };
  }
  // Compare crossing both ways along the ridge. Prefer slopes that support a high bench
  // with modest cuts/fill, and avoid routes that cross an especially high spur.
  let best;
  for (const side of [1, -1]) {
    for (const bend of [phase, phase + Math.PI]) {
      const heights = [0.2, 0.32, 0.43, 0.56, 0.68, 0.8].map(t => {
        const { x, z } = point(t, side, bend);
        return mountainRelief(x, z, seed);
      });
      const score = heights.reduce((sum, height) => sum + (height - 125) ** 2, 0);
      if (!best || score < best.score) best = { side, bend, score };
    }
  }
  const points = [];
  let length = 0;
  let mapLength = 0;
  for (let i = 0; i <= SEGMENTS; i++) {
    const p = point(i / SEGMENTS, best.side, best.bend);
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
