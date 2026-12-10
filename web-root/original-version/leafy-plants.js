import * as THREE from 'three';
import { tubeGeometry } from './plant-mesh.js?v=roadside-17';
import { LEAF, LEAF_LIGHT, leafCardPixels, leafCards, leafyShape } from '../shared/plant-shapes.js?v=roadside-17';
import { randomAt } from '../shared/terrain.js?v=roadside-17';

// Living plants for the green patches: leafy bushes and small trees with rounded crowns, like
// the mesquite and desert willow that grow where there is a little more water. Each shape is
// woody branch paths (as plant-mesh.js builds them) plus clumps of foliage. Vertex colours hold
// the bark and leaf colours with some soft shading, and the instance colour varies the tint.

const BARK = [0.115, 0.085, 0.062];

export { leafyShape };

// The middle of the crown, which the foliage normals lean away from so it shades like one mass.
function crownCenter(clumps) {
  const sum = [0, 0, 0];
  for (const { center } of clumps) for (let k = 0; k < 3; k++) sum[k] += center[k] / clumps.length;
  return sum;
}

// A mesh for a leafy plant at a level of detail (0 near, 1 mid, 2 far). With `cards`, the
// solid clumps give way to leaf cards in a second geometry group, drawn with an alpha-tested
// leaf texture (nearby plants only): 'fine' (Detailed foliage, five cards of small leaves per
// clump) or 'large' (Large leaves, three cards of big leaves per clump).
export function leafyGeometry(seed, variant, isTree, lod = 0, cards = false) {
  if (cards === true) cards = 'fine';
  const { paths, clumps } = leafyShape(seed, variant, isTree);
  const positions = [];
  const normals = [];
  const colors = [];
  // Wood: far bushes drop their stems, which hide inside the leaves anyway.
  if (isTree || lod === 0) {
    const wood = tubeGeometry(paths, lod).toNonIndexed();
    const p = wood.getAttribute('position');
    const n = wood.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
      colors.push(...BARK);
    }
  }
  const middle = crownCenter(clumps);
  const span = Math.max(...clumps.map(({ center }) => Math.hypot(center[0] - middle[0], center[2] - middle[2]))) + 1;
  const kept = lod === 2 && clumps.length > 4 ? clumps.filter((_, i) => i % 2 === 0 || i === clumps.length - 1) : clumps;
  const grow = kept === clumps ? 1 : 1.2;
  // With leaf cards the crown is the cards alone: solid clumps would only hide them.
  if (!cards) kept.forEach(({ center, radius, squash }, c) => {
    const blob = new THREE.IcosahedronGeometry(1, lod === 0 ? 1 : 0);
    // Each clump a slightly different green.
    const clumpTone = 0.88 + 0.24 * randomAt(c, variant, seed ^ 0x7c1e);
    const p = blob.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const dir = [p.getX(i), p.getY(i), p.getZ(i)];
      // Lumpy: keyed on the direction so shared corners move together.
      const lump = 0.74 + 0.44 * randomAt(Math.round(dir[0] * 9 + c * 31), Math.round(dir[1] * 9 + dir[2] * 23), seed ^ 0x1ea5);
      const r = radius * grow * lump;
      // Flatter underneath, where the leaves thin out in the shade.
      const under = dir[1] < 0 ? 0.55 : 1;
      const point = [center[0] + dir[0] * r, center[1] + dir[1] * r * squash * under, center[2] + dir[2] * r];
      positions.push(...point);
      // Soft normals: half the clump's own roundness, half the whole crown's.
      const out = [point[0] - middle[0], (point[1] - middle[1]) * 1.4, point[2] - middle[2]];
      const outLength = Math.hypot(...out) || 1;
      const normal = dir.map((v, k) => v * 0.5 + out[k] / outLength * 0.5);
      const normalLength = Math.hypot(...normal) || 1;
      normals.push(...normal.map(v => v / normalLength));
      // Lighter on top and on the outside, darker underneath and inside the crown.
      const outside = Math.min(1, Math.hypot(point[0] - middle[0], point[2] - middle[2]) / span);
      const light = Math.max(0, Math.min(1, 0.35 + 0.45 * dir[1] + 0.3 * outside));
      const shade = (0.55 + 0.55 * light) * clumpTone;
      colors.push(...LEAF.map((v, k) => (v + (LEAF_LIGHT[k] - v) * light) * shade));
    }
  });
  const solid = positions.length / 3;
  const uvs = new Array(solid * 2).fill(0);
  if (cards) {
    for (const { point, u, v, normal, color } of leafCards(seed, variant, kept, middle, cards)) {
      positions.push(...point);
      uvs.push(u, v);
      normals.push(...normal);
      colors.push(...color);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  if (cards) {
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.addGroup(0, solid, 0);
    geometry.addGroup(solid, positions.length / 3 - solid, 1);
  }
  geometry.computeBoundingSphere();
  return geometry;
}

// A cluster of leaves on a transparent background, for the leaf cards. White, so the vertex
// colours give the green; the alpha channel holds the leaf shapes. 'fine': many small leaves;
// 'large': fewer, bigger ones.
const leafTextures = {};
export function leafCardTexture(style = 'fine') {
  if (leafTextures[style]) return leafTextures[style];
  const { size, data } = leafCardPixels(style);
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  leafTextures[style] = texture;
  return texture;
}

// The trunk below the first fork, for the tree's physics capsule: two points and a radius.
export function leafyTrunk(seed, variant) {
  const trunk = leafyShape(seed, variant, true).paths[0];
  return { a: trunk.points[0], b: trunk.points.at(-1), radius: trunk.radii[1] };
}

// A tuft: blades fanning out from a point, about 0.45 m tall at size 1.
export function tuftGeometry(variant) {
  const positions = [];
  const normals = [];
  const colors = [];
  const blades = [16, 13, 10, 12][variant];
  const height = [0.38, 0.46, 0.26, 0.32][variant];
  for (let b = 0; b < blades; b++) {
    const angle = b * 2.3999632297 + randomAt(b, variant, 0x7a5) * 0.7;
    const lean = 0.2 + 0.45 * randomAt(b, variant, 0x7a6);
    const h = height * (0.65 + 0.5 * randomAt(b, variant, 0x7a7));
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const width = 0.04;
    // Blades start a little apart, so the tuft has a base rather than a single point.
    const root = [dx * 0.03, 0, dz * 0.03];
    // A blade: two base corners and a tip leaning outwards.
    const base = [[root[0] - dz * width, 0, root[2] + dx * width], [root[0] + dz * width, 0, root[2] - dx * width]];
    const tip = [root[0] + dx * h * lean, h, root[2] + dz * h * lean];
    // Both faces, with the same mostly upward normals, so a tuft shades like one soft mass
    // whichever side it is seen from (a double-sided material would darken the back faces).
    for (const triangle of [[base[0], base[1], tip], [base[1], base[0], tip]]) {
      for (const point of triangle) positions.push(...point);
      for (let i = 0; i < 3; i++) normals.push(dx * 0.3, 0.95, dz * 0.3);
      colors.push(0.62, 0.62, 0.62, 0.62, 0.62, 0.62, 1.05, 1.05, 1.05);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}
