import * as THREE from 'three';

// Plants are built from branch paths: a polyline with a radius at each point.
//   { points: [[x, y, z], ...], radii: [...], end: 'point' | 'dome', main?: true, twig?: true }
// Each path becomes one continuous tube. Joints share a ring instead of overlapping
// cylinders, tips close in a point or a low dome instead of flat caps, and the
// number of sides follows the branch thickness. Smooth normals keep thin tubes
// looking round with few sides.

export const PLANT_LODS = 3;

// Sides for a tube by its base radius (in unit plant scale) and level of detail.
export function tubeSides(radius, lod) {
  const near = radius >= 0.12 ? 7 : radius >= 0.06 ? 5 : radius >= 0.03 ? 4 : 3;
  if (lod === 0) return near;
  if (lod === 1) return Math.max(3, near - 2);
  return 3;
}

// Simplify paths for a level of detail: mid drops twigs, far also straightens side branches.
export function pathsForLod(paths, lod) {
  if (lod === 0) return paths;
  return paths.filter(path => !path.twig).map(path => lod === 2 && !path.main && path.points.length > 2
    ? { ...path, points: [path.points[0], path.points.at(-1)], radii: [path.radii[0], path.radii.at(-1)] }
    : path);
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = a => {
  const length = Math.hypot(...a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
};

// Triangle count of one path, used by tests and budgets.
export function tubeTriangles(path, lod = 0) {
  const sides = tubeSides(path.radii[0], lod);
  const rings = path.end === 'point' ? path.points.length - 1 : path.points.length;
  return (rings - 1) * sides * 2 + sides;
}

export function tubeGeometry(paths, lod = 0) {
  const positions = [];
  const normals = [];
  const indices = [];
  for (const path of pathsForLod(paths, lod)) {
    const { points, radii, end } = path;
    const sides = tubeSides(radii[0], lod);
    const tangents = points.map((point, i) => normalize(sub(points[Math.min(i + 1, points.length - 1)],
      points[Math.max(i - 1, 0)])));
    // Parallel transport keeps the rings from twisting along a bent branch.
    const seed = Math.abs(tangents[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let normal = normalize(cross(cross(tangents[0], seed), tangents[0]));
    const ringCount = end === 'point' ? points.length - 1 : points.length;
    const first = positions.length / 3;
    for (let i = 0; i < ringCount; i++) {
      const tangent = tangents[i];
      normal = normalize(sub(normal, tangent.map(v => v * dot(normal, tangent))));
      const binormal = cross(tangent, normal);
      // Keep the tube thickness through a bend, where the ring is tilted halfway between segments.
      let bend = 1;
      if (i > 0 && i < points.length - 1) {
        const before = normalize(sub(points[i], points[i - 1]));
        const after = normalize(sub(points[i + 1], points[i]));
        bend = Math.min(1.4, 1 / Math.max(0.5, Math.sqrt((1 + dot(before, after)) / 2)));
      }
      const radius = radii[i] * bend;
      for (let s = 0; s < sides; s++) {
        const angle = s / sides * Math.PI * 2;
        const direction = [0, 1, 2].map(k => Math.cos(angle) * normal[k] + Math.sin(angle) * binormal[k]);
        positions.push(...points[i].map((v, k) => v + direction[k] * radius));
        normals.push(...direction);
      }
    }
    for (let i = 0; i < ringCount - 1; i++) {
      for (let s = 0; s < sides; s++) {
        const a = first + i * sides + s;
        const b = first + i * sides + (s + 1) % sides;
        indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
    // Close the tip with a point (thin twigs) or a short dome (trunks and cactus arms).
    const tipRing = first + (ringCount - 1) * sides;
    const last = points.at(-1);
    const direction = tangents.at(-1);
    const apex = end === 'point' ? last : last.map((v, k) => v + direction[k] * radii.at(-1) * 0.7);
    const apexIndex = positions.length / 3;
    positions.push(...apex);
    normals.push(...direction);
    for (let s = 0; s < sides; s++) indices.push(tipRing + s, tipRing + (s + 1) % sides, apexIndex);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}
