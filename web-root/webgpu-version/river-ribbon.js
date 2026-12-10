import { riversInRegion } from '../shared/river-plan.js?v=roadside-16';

// Limit the first experiment to the reference flight's valley and its surroundings.
export const RIBBON_VERTEX_WORDS = 5;
export const RIBBON_SEED = 20261201;
export const inRibbonWindow = (x, z) => x >= 2500 && x <= 9500 && z >= -1000 && z <= 5000;

export function riverRibbon(seed) {
  const vertices = [];
  for (const { points } of riversInRegion(0, -3, 12, 7, seed)) {
    let previous = null;
    for (const [index, point] of points.entries()) {
      if (!inRibbonWindow(point.x, point.z)) {
        previous = null;
        continue;
      }
      const before = points[Math.max(0, index - 1)];
      const after = points[Math.min(points.length - 1, index + 1)];
      const dx = after.x - before.x;
      const dz = after.z - before.z;
      const length = Math.hypot(dx, dz);
      if (length === 0) continue;
      const y = point.level + 0.04;
      const left = [point.x - dz / length * point.leftWidth, y, point.z + dx / length * point.leftWidth, point.along, -1];
      const right = [point.x + dz / length * point.rightWidth, y, point.z - dx / length * point.rightWidth, point.along, 1];
      if (previous) vertices.push(...previous.left, ...previous.right, ...left, ...left, ...previous.right, ...right);
      previous = { left, right };
    }
  }
  return Float32Array.from(vertices);
}
