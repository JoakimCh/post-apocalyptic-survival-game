import { mosaicDistrictAt, reservoirDistance } from './mosaic-layout.js?v=rivers-2';
import { REGION_SIZE, worldAtRegion } from './region-warp.js?v=rivers-2';
import { noise } from './terrain-noise.js?v=rivers-2';

import { PILOT_RIVER_SEED } from './river-road-layout.js?v=rivers-2';
const INDEX_SIZE = 256;
const CHANNEL_REACH = 72;
export const RIVER_HALF_WIDTH = 17;
const mix = (a, b, t) => a + (b - a) * t;
const tile = value => Math.floor(value / INDEX_SIZE);

// Guide points follow the low corridor between the source lake and the lower reservoir.
const course = [
  [12.60, -11], [12.33, -10.97], [12.18, -10.87], [12.12, -10.73],
  [12.10, -10.52], [12.10, -10.27], [12.10, -10.07], [12.10, -9.96],
  [12.06, -9.81], [12.00, -9.61], [11.98, -9.42], [11.93, -9.28],
  [11.83, -9.16], [11.78, -9.03], [11.72, -8.89], [11.60, -8.68],
  [11.40, -8.56], [11.24, -8.51],
];

let pilot;
export function riverPlan(seed) {
  if (seed !== PILOT_RIVER_SEED) return null;
  if (pilot) return pilot;

  const source = mosaicDistrictAt(4, -4, seed).lake;
  const mouth = mosaicDistrictAt(3, -3, seed).lake;
  const guides = [[source.u, source.v], ...course, [mouth.u, mouth.v]];
  const points = [{ u: source.u, v: source.v, ...worldAtRegion(source.u, source.v, seed), along: 0 }];
  function curve(a, b, c, d, t) {
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * b - 3 * c + d - a)));
  }
  for (let i = 0; i < guides.length - 1; i++) {
    const a = guides[Math.max(0, i - 1)];
    const b = guides[i];
    const c = guides[i + 1];
    const d = guides[Math.min(guides.length - 1, i + 2)];
    const steps = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) * REGION_SIZE / 14);
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const u = curve(a[0], b[0], c[0], d[0], t);
      const v = curve(a[1], b[1], c[1], d[1], t);
      const { x, z } = worldAtRegion(u, v, seed);
      const previous = points.at(-1);
      points.push({ u, v, x, z, along: previous.along + Math.hypot(x - previous.x, z - previous.z) });
    }
  }
  const outlet = points.findLast(p => reservoirDistance(p.u, p.v, source, seed) < 0.93).along;
  const inlet = points.find(p => reservoirDistance(p.u, p.v, mouth, seed) < 0.93).along;
  const index = new Map();
  for (const point of points) {
    // Match the lakes across the outlet and mouth. Only the stretch between them descends.
    const progress = Math.max(0, Math.min(1, (point.along - outlet) / (inlet - outlet)));
    point.level = mix(source.level, mouth.level, progress);
    point.halfWidth = 12 + 10 * noise(point.along / 240, 0.5, seed ^ 0x2f91d);
  }
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segment = { a, b, dx, dz, squaredLength: dx * dx + dz * dz };
    for (let z = tile(Math.min(a.z, b.z) - CHANNEL_REACH); z <= tile(Math.max(a.z, b.z) + CHANNEL_REACH); z++) {
      for (let x = tile(Math.min(a.x, b.x) - CHANNEL_REACH); x <= tile(Math.max(a.x, b.x) + CHANNEL_REACH); x++) {
        const key = `${x},${z}`;
        if (!index.has(key)) index.set(key, []);
        index.get(key).push(segment);
      }
    }
  }
  const bounds = {
    left: Math.min(...points.map(p => p.x)), right: Math.max(...points.map(p => p.x)),
    top: Math.min(...points.map(p => p.z)), bottom: Math.max(...points.map(p => p.z)),
    minU: Math.min(...points.map(p => p.u)), maxU: Math.max(...points.map(p => p.u)),
    minV: Math.min(...points.map(p => p.v)), maxV: Math.max(...points.map(p => p.v)),
  };
  pilot = { points, bounds, source, mouth, index };
  return pilot;
}

export function riverAt(x, z, seed) {
  const river = riverPlan(seed);
  if (!river) return null;
  const { left, right, top, bottom } = river.bounds;
  if (x < left - CHANNEL_REACH || x > right + CHANNEL_REACH ||
      z < top - CHANNEL_REACH || z > bottom + CHANNEL_REACH) return null;
  const segments = river.index.get(`${tile(x)},${tile(z)}`);
  if (!segments) return null;
  let closest = null;
  let best = CHANNEL_REACH ** 2;
  for (const { a, b, dx, dz, squaredLength } of segments) {
    const px = x - a.x;
    const pz = z - a.z;
    const t = Math.max(0, Math.min(1, (px * dx + pz * dz) / squaredLength));
    const distance = (px - dx * t) ** 2 + (pz - dz * t) ** 2;
    if (distance >= best) continue;
    best = distance;
    closest = { a, b, t };
  }
  if (!closest) return null;
  const { a, b, t } = closest;
  return { distance: Math.sqrt(best), level: mix(a.level, b.level, t), halfWidth: mix(a.halfWidth, b.halfWidth, t) };
}
