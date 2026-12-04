import { mountainRelief, saltedRandom } from './terrain-noise.js?v=mountain-river-1';
import { REGION_SIZE, reliefStyleAt, worldAtRegion } from './region-warp.js?v=mountain-river-1';

const SEGMENTS = 192;
const plans = new WeakMap();
const lerp = (a, b, t) => a + (b - a) * t;

function turnPoints(roll) {
  function approach(salt) {
    const count = 3 + Math.floor(2 * roll(salt));
    const first = 0.075 + 0.022 * roll(salt + 1);
    const last = 0.345 + 0.025 * roll(salt + 2);
    const direction = roll(salt + 3) < 0.5 ? 1 : -1;
    const spacing = (last - first) / (count - 1);
    return Array.from({ length: count }, (_, i) => {
      const shift = i > 0 && i < count - 1 ? (roll(salt + 4 + i) - 0.5) * spacing * 0.34 : 0;
      const magnitude = (count === 4 ? 0.16 : 0.19) + 0.075 * roll(salt + 10 + i);
      return [first + spacing * i + shift, magnitude * direction * (-1) ** i];
    });
  }
  const summit = [[0.43, 0.055 + 0.075 * roll(84)], [0.55 + 0.05 * roll(85), -0.055 - 0.075 * roll(86)]];
  return [[0, 0], ...approach(10), ...summit, ...approach(40).reverse().map(([t, cross]) => [1 - t, cross]), [1, 0]];
}

function findCrestPeaks(plan, roll, seed) {
  const peaks = [];
  const candidates = [];
  for (const side of [-1, 1]) {
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 4; col++) {
        const i = row * 4 + col + (side > 0 ? 24 : 0);
        const t = 0.36 + (row + 0.24 + 0.52 * roll(100 + i)) * 0.049;
        const along = lerp(plan.start, plan.end, t);
        const cross = plan.flank + 0.5 + side * (0.095 + (col + 0.22 + 0.53 * roll(200 + i)) * 0.055);
        const progress = ridgeRoadAlongAt(plan, along) / plan.length;
        if (progress < 0.37 || progress > 0.63) continue;
        const [u, v] = plan.acrossX ? [along, cross] : [cross, along];
        const { x, z } = worldAtRegion(u, v, seed);
        const road = projectRidgeRoad(plan, x, z, u, v, 32);
        if (road.distance < 112) continue;
        const score = Math.min(road.distance, 225) - 280 * Math.abs(progress - 0.5) + 62 * roll(300 + i);
        candidates.push({ side, score, u, v, x, z, radiusAlong: 0.14 + 0.19 * roll(400 + i),
          radiusCross: 0.10 + 0.095 * roll(500 + i), rise: 55 + 62 * roll(600 + i) });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const count = roll(701) < 0.38 ? 3 : 2;
  for (const candidate of candidates) {
    if (peaks.length < 2 && peaks.some(peak => peak.side === candidate.side)) continue;
    if (peaks.some(peak => Math.hypot(peak.x - candidate.x, peak.z - candidate.z) < 237)) continue;
    peaks.push(candidate);
    if (peaks.length === count) break;
  }
  return peaks;
}

export function ridgeRoadPlan(traverse, seed) {
  const existing = plans.get(traverse);
  if (existing) return existing;
  const { acrossX, start, end, flank, phase } = traverse;
  const roll = salt => saltedRandom(start ^ 0x513b, flank ^ 0x764d, seed ^ Number(acrossX), 0x2fb13 + salt);
  const turns = turnPoints(roll);
  function point(t, side, scale) {
    const along = lerp(start, end, t);
    const next = turns.findIndex(([progress]) => progress >= t && progress > 0);
    const [from, a] = turns[next - 1];
    const [to, b] = turns[next];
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
      for (const [t] of turns.slice(1, -1)) {
        const { x, z } = point(t, side, scale);
        const target = 100 + 46 * Math.sin(Math.PI * t);
        score += (mountainRelief(x, z, seed, reliefStyleAt(x, z, seed)) - target) ** 2;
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
  // Give longer approaches room for a taller crest while limiting the road's grade.
  const rise = Math.min(266 + 32 * (0.5 + 0.5 * Math.cos(phase)), 0.064 * length);
  const plan = { acrossX, start, end, points, length, mapLength, rise, flank, phase,
    envelope: roadEnvelope(points, acrossX, flank) };
  plan.peaks = findCrestPeaks(plan, roll, seed);
  plans.set(traverse, plan);
  return plan;
}

// How far across the cell the switchbacks reach near each point along it: the road's widest
// swing within about one leg of the zigzag, smoothed. The mountain stays at road height inside
// this band and falls away to the valleys outside it, so it narrows towards the summit where the
// bends are tighter and puts out spurs under the outer hairpins.
function roadEnvelope(points, acrossX, flank) {
  const cross = points.map(p => (acrossX ? p.v : p.u) - flank);
  const reach = 14;
  const raw = cross.map((_, i) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let j = Math.max(0, i - reach); j <= Math.min(cross.length - 1, i + reach); j++) {
      lo = Math.min(lo, cross[j]);
      hi = Math.max(hi, cross[j]);
    }
    return [lo, hi];
  });
  const smooth = 6;
  return raw.map((_, i) => {
    let lo = 0;
    let hi = 0;
    let count = 0;
    for (let j = Math.max(0, i - smooth); j <= Math.min(raw.length - 1, i + smooth); j++) {
      lo += raw[j][0];
      hi += raw[j][1];
      count++;
    }
    return [lo / count, hi / count];
  });
}

// The band across the cell that the switchbacks cover at a coordinate along it.
export function ridgeRoadEnvelopeAt(plan, coordinate) {
  const index = Math.max(0, Math.min(SEGMENTS, (coordinate - plan.start) / (plan.end - plan.start) * SEGMENTS));
  const i = Math.min(SEGMENTS - 1, Math.floor(index));
  const t = index - i;
  const [loA, hiA] = plan.envelope[i];
  const [loB, hiB] = plan.envelope[i + 1];
  return [lerp(loA, loB, t), lerp(hiA, hiB, t)];
}

export function ridgeRoadAlongAt(plan, coordinate) {
  const index = (coordinate - plan.start) / (plan.end - plan.start) * SEGMENTS;
  if (index <= 0) return 0;
  if (index >= SEGMENTS) return plan.length;
  const i = Math.floor(index);
  const a = plan.points[i];
  const b = plan.points[i + 1];
  const t = index - i;
  return lerp(a.along, b.along, t);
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
