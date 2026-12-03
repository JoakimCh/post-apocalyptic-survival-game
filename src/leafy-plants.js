import * as THREE from 'three';
import { tubeGeometry } from './plant-mesh.js?v=desert-plants-1';
import { randomAt } from './terrain.js?v=desert-plants-1';

// Living plants for the green patches: leafy bushes and small trees with rounded crowns, like
// the mesquite and desert willow that grow where there is a little more water. Each shape is
// woody branch paths (as plant-mesh.js builds them) plus clumps of foliage. Vertex colours hold
// the bark and leaf colours with some soft shading, and the instance colour varies the tint.

// Trees: trunk height to the first fork, crown height and width, and the number of limbs.
const TREE_FORMS = [
  { fork: 1.0, crown: 3.4, width: 2.5, limbs: 4, flat: 0.62 }, // broad, mesquite-like
  { fork: 1.6, crown: 4.8, width: 1.8, limbs: 3, flat: 0.85 }, // taller and rounder
  { fork: 0.7, crown: 2.6, width: 2.9, limbs: 5, flat: 0.50 }, // low and spreading
  { fork: 1.3, crown: 4.0, width: 2.1, limbs: 4, flat: 0.72 },
];
// Bushes: crown height and width and the number of leaf clumps.
const BUSH_FORMS = [
  { height: 0.95, width: 0.75, clumps: 5 },
  { height: 0.65, width: 0.95, clumps: 6 },
  { height: 1.25, width: 0.6, clumps: 4 },
  { height: 0.5, width: 0.7, clumps: 4 },
];

const BARK = [0.115, 0.085, 0.062];
const LEAF = [0.085, 0.135, 0.040];
const LEAF_LIGHT = [0.15, 0.2, 0.065];

// Branch paths and foliage clumps ({ center, radius, squash }) for one variant.
export function leafyShape(seed, variant, isTree) {
  let next = 0;
  const random = () => randomAt(next++, variant, seed ^ (isTree ? 0x1eaf7 : 0x2b05c));
  const paths = [];
  const clumps = [];
  if (isTree) {
    const { fork, crown, width, limbs, flat } = TREE_FORMS[variant];
    const lean = [(random() - 0.5) * 0.3, (random() - 0.5) * 0.3];
    const top = [lean[0], fork, lean[1]];
    paths.push({ points: [[0, -0.1, 0], [lean[0] * 0.4, fork * 0.5, lean[1] * 0.4], top],
      radii: [0.17, 0.14, 0.115], end: 'dome', main: true });
    for (let i = 0; i < limbs; i++) {
      const angle = i / limbs * Math.PI * 2 + random() * 0.8;
      const reach = width * (0.45 + 0.35 * random());
      const tipY = fork + (crown - fork) * (0.55 + 0.3 * random());
      const tip = [top[0] + Math.cos(angle) * reach * 0.75, tipY, top[2] + Math.sin(angle) * reach * 0.75];
      const joint = [top[0] + (tip[0] - top[0]) * 0.45, fork + (tipY - fork) * 0.55, top[2] + (tip[2] - top[2]) * 0.45];
      paths.push({ points: [top, joint, tip], radii: [0.085, 0.05, 0.02], end: 'point' });
      // A crown of clumps around the end of each limb and one bridging towards the middle.
      clumps.push({ center: [tip[0], tipY + 0.2, tip[2]], radius: 0.7 + 0.35 * random(), squash: flat });
      const side = angle + (random() > 0.5 ? 1 : -1) * (0.5 + 0.4 * random());
      clumps.push({ center: [tip[0] + Math.cos(side) * 0.7, tipY - 0.05 + 0.3 * random(), tip[2] + Math.sin(side) * 0.7],
        radius: 0.5 + 0.3 * random(), squash: flat });
      clumps.push({ center: [(tip[0] + top[0]) * 0.55, tipY + 0.4 + 0.3 * random(), (tip[2] + top[2]) * 0.55],
        radius: 0.6 + 0.35 * random(), squash: flat });
    }
    clumps.push({ center: [top[0], crown, top[2]], radius: 0.9 + 0.4 * random(), squash: flat });
  } else {
    const { height, width, clumps: count } = BUSH_FORMS[variant];
    for (let i = 0; i < count; i++) {
      const angle = i * 2.3999632297 + random() * 0.6;
      const reach = width * (0.15 + 0.55 * random());
      const y = height * (0.35 + 0.45 * random());
      const center = [Math.cos(angle) * reach, y, Math.sin(angle) * reach];
      paths.push({ points: [[0, -0.04, 0], [center[0] * 0.8, y * 0.85, center[2] * 0.8]], radii: [0.03, 0.01], end: 'point', twig: true });
      clumps.push({ center, radius: (0.25 + 0.2 * random()) * (0.6 + width * 0.5), squash: 0.8 });
    }
  }
  return { paths, clumps };
}

// The middle of the crown, which the foliage normals lean away from so it shades like one mass.
function crownCenter(clumps) {
  const sum = [0, 0, 0];
  for (const { center } of clumps) for (let k = 0; k < 3; k++) sum[k] += center[k] / clumps.length;
  return sum;
}

// A mesh for a leafy plant at a level of detail (0 near, 1 mid, 2 far).
export function leafyGeometry(seed, variant, isTree, lod = 0) {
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
  kept.forEach(({ center, radius, squash }, c) => {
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
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  return geometry;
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
