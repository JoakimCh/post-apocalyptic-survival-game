import RAPIER from '@dimforge/rapier3d-compat';
import { CACTUS, LEAFY_TREE, ROCK, SNAG } from './vegetation-data.js?v=switchback-mountain-1';
import { leafyTrunk } from './leafy-plants.js?v=switchback-mountain-1';
import { rockShape } from './vegetation.js?v=switchback-mountain-1';
import { cactusShape, plantShape } from './vegetation-shapes.js?v=switchback-mountain-1';

// Solid plants for the physics world: boulders as convex hulls he can climb, and upright
// capsules for tree trunks (dead and living) and cactus stems. Shrubs, bushes and small pebbles stay walk-through.
const MIN_ROCK_SIZE = 0.55;

function transform(m, [x, y, z]) {
  return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
}

function rotationBetween([x, y, z]) {
  // Quaternion turning +Y onto the unit vector (x, y, z).
  const w = 1 + y;
  if (w < 1e-6) return { x: 1, y: 0, z: 0, w: 0 };
  const length = Math.hypot(z, w, -x);
  return { x: z / length, y: 0, z: -x / length, w: w / length };
}

export function plantColliders(seed) {
  const hulls = new Map();
  const trunks = new Map();
  const hullPoints = variant => {
    if (!hulls.has(variant)) {
      const position = rockShape(seed, variant).getAttribute('position');
      const unique = new Map();
      for (let i = 0; i < position.count; i++) {
        const point = [position.getX(i), position.getY(i), position.getZ(i)];
        unique.set(point.map(v => v.toFixed(4)).join(), point);
      }
      hulls.set(variant, [...unique.values()]);
    }
    return hulls.get(variant);
  };
  // The lower trunk (most of a dead tree's height) or a cactus stem: two points and a radius in plant space.
  const stem = (kind, variant) => {
    const key = `${kind}:${variant}`;
    if (!trunks.has(key) && kind === LEAFY_TREE) trunks.set(key, leafyTrunk(seed, variant));
    if (!trunks.has(key)) {
      const path = kind === SNAG ? plantShape(seed, variant, true)[0] : cactusShape(variant)[0];
      const top = kind === SNAG ? 3 : path.points.length - 1;
      const radius = kind === SNAG ? (path.radii[0] + path.radii[top]) / 2 : path.radii[0];
      trunks.set(key, { a: path.points[0], b: path.points[top], radius });
    }
    return trunks.get(key);
  };

  return (chunk, add) => {
    for (const entry of chunk.plants ?? []) {
      if (entry.kind !== ROCK && entry.kind !== SNAG && entry.kind !== CACTUS && entry.kind !== LEAFY_TREE) continue;
      for (let i = 0; i < entry.count; i++) {
        const size = entry.sizes[i];
        const m = entry.matrices.subarray(i * 16, i * 16 + 16);
        if (entry.kind === ROCK) {
          // Sorted largest first, so the rest are pebbles.
          if (size < MIN_ROCK_SIZE) break;
          const points = Float32Array.from(hullPoints(entry.variant).flatMap(p => transform(m, p)));
          const desc = RAPIER.ColliderDesc.convexHull(points);
          if (desc) add(desc.setFriction(0.9), chunk.x, 0, chunk.z);
          continue;
        }
        const { a, b, radius } = stem(entry.kind, entry.variant);
        const pa = transform(m, a);
        const pb = transform(m, b);
        const axis = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
        const length = Math.hypot(...axis);
        const r = radius * size;
        const desc = RAPIER.ColliderDesc.capsule(Math.max(0.05, length / 2 - r), r)
          .setRotation(rotationBetween(axis.map(v => v / length))).setFriction(0.6);
        add(desc, chunk.x + (pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, chunk.z + (pa[2] + pb[2]) / 2);
      }
    }
  };
}
