import { RIVER_SURFACE_OVERLAP } from './river-plan.js?v=roadside-26';
import { worldAtRegion } from './terrain.js?v=roadside-26';

// The water surfaces of rivers and lakes, without any renderer (the original's mosaic-features.js
// and the native water layer draw them).

// A river's surface: three vertices across each planned point (left bank, centre, right bank),
// reaching RIVER_SURFACE_OVERLAP times the width under the banks so that the terrain cuts the
// shoreline, just below the lakes where they meet. Per vertex: `profiles` (along, across -1.3..1.3,
// depth, riffle) and `surfaces` (flow, barSide, fall, foam), which the water shading reads.
export function riverSurface({ points }) {
  const positions = [];
  const indices = [];
  const profiles = [];
  const surfaces = [];
  const overlap = RIVER_SURFACE_OVERLAP;
  for (const [i, point] of points.entries()) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const scale = overlap / Math.hypot(dx, dz);
    const y = point.level - 0.02;
    positions.push(point.x - dz * point.leftWidth * scale, y, point.z + dx * point.leftWidth * scale,
      point.x, y, point.z,
      point.x + dz * point.rightWidth * scale, y, point.z - dx * point.rightWidth * scale);
    for (const cross of [-overlap, 0, overlap]) profiles.push(point.along, cross, point.depth, point.riffle);
    for (let column = 0; column < 3; column++) surfaces.push(point.flow, point.barSide, point.fall, point.foam);
    if (i > 0) {
      for (const side of [0, 1]) {
        const start = 3 * (i - 1) + side;
        indices.push(start, start + 3, start + 1, start + 1, start + 3, start + 4);
      }
    }
  }
  return { positions, indices, profiles, surfaces };
}

// A lake's surface: a fan reaching under its bank, which the terrain cuts at the shoreline.
export function lakeSurface(lake, seed, segments = 72) {
  const center = worldAtRegion(lake.u, lake.v, seed);
  const positions = [center.x, lake.level, center.z];
  const indices = [];
  for (let i = 0; i < segments; i++) {
    const angle = i * 2 * Math.PI / segments;
    const u = lake.u + 1.27 * lake.radiusU * Math.cos(angle);
    const v = lake.v + 1.27 * lake.radiusV * Math.sin(angle);
    const point = worldAtRegion(u, v, seed);
    positions.push(point.x, lake.level, point.z);
    indices.push(0, 1 + (i + 1) % segments, 1 + i);
  }
  return { positions, indices };
}
