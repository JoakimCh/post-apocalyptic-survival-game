import { randomAt } from './terrain.js?v=roadside-28';

// Plant forms as branch paths (see tubeArrays below), shared by both builds: dry scrub, dead
// trees, saguaro-like cacti, and the leafy trees and bushes of the green patches.

const SCRUB_FORMS = [
  { stems: 5, spread: 0.45, height: 1.1 },
  { stems: 9, spread: 0.83, height: 0.50 },
  { stems: 7, spread: 0.58, height: 0.77 },
  { stems: 12, spread: 0.68, height: 0.39 },
];

const SNAG_FORMS = [
  { height: 5.2, lean: 0.52, limbs: 4, spread: 1.45 },
  { height: 3.8, lean: 1.30, limbs: 6, spread: 1.92 },
  { height: 6.0, lean: 0.32, limbs: 6, spread: 1.12 },
  { height: 2.8, lean: 0.82, limbs: 3, spread: 1.75 },
];

const GOLDEN_ANGLE = 2.3999632297;

// Shapes are branch paths for plant-mesh.js. The random sequence matches the earlier
// segment-based shapes, so every seeded plant keeps its form.
function scrubShape({ stems, spread, height }, random) {
  const paths = [];
  for (let i = 0; i < stems; i++) {
    const angle = i * GOLDEN_ANGLE + random() * 0.5;
    const reach = spread * (0.34 + random() * 0.66);
    const x = Math.cos(angle) * reach;
    const z = Math.sin(angle) * reach;
    const y = height * (0.38 + random() * 0.62);
    const fork = [x * 0.42, y * 0.53, z * 0.42];
    // Start slightly below ground so the open base never shows.
    paths.push({ points: [[0, -0.04, 0], fork, [x, y, z]], radii: [0.035, 0.022, 0.003], end: 'point' });
    if (random() > 0.22) {
      const side = random() > 0.5 ? 1 : -1;
      paths.push({ points: [fork, [x - z * 0.55 * side, y * 0.82, z + x * 0.55 * side]], radii: [0.016, 0.002],
        end: 'point', twig: true });
    }
  }
  return paths;
}

function treeShape({ height, lean, limbs, spread }, random) {
  const trunk = [[0, -0.1, 0]];
  for (let i = 1; i <= 4; i++) {
    const progress = i / 4;
    const bend = lean * progress;
    trunk.push([bend * (0.7 + random() * 0.6), height * progress, (random() - 0.5) * bend]);
  }
  const paths = [{ points: trunk, radii: [0.30, 0.235, 0.17, 0.105, 0.04], end: 'dome', main: true }];

  for (let i = 0; i < limbs; i++) {
    const trunkIndex = 1 + Math.floor(i * 3 / limbs);
    const start = trunk[trunkIndex];
    const angle = i * GOLDEN_ANGLE + random() * 0.65;
    const reach = spread * (0.47 + random() * 0.67);
    const x = Math.cos(angle) * reach;
    const z = Math.sin(angle) * reach;
    const rise = reach * (0.43 + random() * 0.75);
    const joint = [start[0] + x * 0.55, start[1] + rise * 0.45, start[2] + z * 0.55];
    paths.push({ points: [start, joint, [start[0] + x, start[1] + rise, start[2] + z]],
      radii: [0.145 - trunkIndex * 0.027, 0.047, 0.012], end: 'point' });
    if (random() > 0.36) {
      paths.push({ points: [joint, [joint[0] + x * 0.24 - z * 0.42, joint[1] + rise * 0.68,
        joint[2] + z * 0.24 + x * 0.42]], radii: [0.035, 0.009], end: 'point', twig: true });
    }
  }
  return paths;
}

export function cactusShape(variant) {
  const height = [2.1, 2.7, 3.2, 1.65][variant];
  const radius = [0.15, 0.20, 0.18, 0.12][variant];
  const shoulder = height * 0.36;
  const crown = height - radius;
  const paths = [{ points: [[0, -0.05, 0], [0, crown, 0], [0, height - radius * 0.35, 0]],
    radii: [radius, radius * 0.95, radius * 0.62], end: 'dome', main: true }];
  for (let arm = 0; arm < 1 + variant % 3; arm++) {
    const side = arm % 2 === 0 ? -1 : 1;
    const y = shoulder + arm * height * 0.12;
    const joint = [side * radius * (2.4 + arm * 0.4), y + radius, arm === 2 ? radius * 1.5 : 0];
    const tip = [joint[0] * 1.13, y + height * (0.32 - arm * 0.05), joint[2]];
    paths.push({ points: [[0, y, 0], joint, tip, [tip[0], tip[1] + radius * 0.4, tip[2]]],
      radii: [radius * 0.73, radius * 0.70, radius * 0.60, radius * 0.45], end: 'dome', main: true });
  }
  return paths;
}

export function plantShape(seed, variant, isTree) {
  let next = 0;
  const salt = isTree ? 0x4713c : 0x6ab29;
  const random = () => randomAt(next++, variant, seed ^ salt);
  return isTree ? treeShape(SNAG_FORMS[variant], random) : scrubShape(SCRUB_FORMS[variant], random);
}

// Leafy plants for the green patches: leafy bushes and small trees with rounded crowns, like
// the mesquite and desert willow that grow where there is a little more water.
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

// Positions, smooth normals and triangle indices for the paths' tubes.
export function tubeArrays(paths, lod = 0) {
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
  return { positions, normals, indices };
}

// The leaf cards' texture as RGBA pixels: a cluster of pointed oval leaves on a transparent
// background, white so that vertex colours give the green (the grey is each leaf's tone).
// 'fine': many small leaves (Detailed leaves); 'large': fewer, bigger ones (Large leaves).
export function leafCardPixels(style = 'fine') {
  const large = style === 'large';
  const size = large ? 128 : 256;
  const data = new Uint8Array(size * size * 4);
  const leaves = [];
  for (let i = 0; i < (large ? 70 : 540); i++) {
    const r = 0.47 * Math.sqrt(randomAt(i, 1, 0x1ea7));
    const a = randomAt(i, 2, 0x1ea7) * Math.PI * 2;
    leaves.push({ x: 0.5 + Math.cos(a) * r, y: 0.5 + Math.sin(a) * r, angle: randomAt(i, 3, 0x1ea7) * Math.PI,
      length: large ? 0.05 + 0.035 * randomAt(i, 4, 0x1ea7) : 0.022 + 0.016 * randomAt(i, 4, 0x1ea7), tone: 0.75 + 0.35 * randomAt(i, 5, 0x1ea7) });
  }
  // Paint each leaf over the pixels around it; later leaves lie on top.
  for (const leaf of leaves) {
    const cos = Math.cos(leaf.angle);
    const sin = Math.sin(leaf.angle);
    const reach = Math.ceil(leaf.length * size) + 1;
    const cx = Math.round(leaf.x * size);
    const cy = Math.round(leaf.y * size);
    for (let y = Math.max(0, cy - reach); y < Math.min(size, cy + reach); y++) {
      for (let x = Math.max(0, cx - reach); x < Math.min(size, cx + reach); x++) {
        const dx = (x + 0.5) / size - leaf.x;
        const dy = (y + 0.5) / size - leaf.y;
        const along = dx * cos + dy * sin;
        const across = -dx * sin + dy * cos;
        // A pointed oval leaf.
        const d = (along / leaf.length) ** 2 + (across / (leaf.length * 0.42)) ** 2;
        if (d >= 1) continue;
        const value = Math.round(255 * Math.min(1, leaf.tone * (0.85 + 0.15 * (1 - d))));
        data.set([value, value, value, 255], (y * size + x) * 4);
      }
    }
  }
  return { size, data };
}

export const LEAF = [0.085, 0.135, 0.040];
export const LEAF_LIGHT = [0.15, 0.2, 0.065];

// The leaf cards of a leafy plant's crown (the original's Detailed and Large leaves): 'fine',
// five cards of small leaves per clump, or 'large', three of big ones, each turned and tipped
// differently through its clump. Two faces per card, as triangles: each vertex { point, u, v,
// normal, color }. `clumps` may be thinned (far plants); `middle` is the crown's centre.
export function leafCards(seed, variant, clumps, middle, style = 'fine') {
  const large = style === 'large';
  const out = [];
  clumps.forEach(({ center, radius, squash }, c) => {
    const random = k => randomAt(c * 7 + k, variant, seed ^ 0xca7d);
    const clumpTone = 0.88 + 0.24 * randomAt(c, variant, seed ^ 0x7c1e);
    for (let q = 0; q < (large ? 3 : 5); q++) {
      const yaw = large ? q * Math.PI / 3 + random(q) * 0.8 : q * Math.PI / 5 + random(q) * 0.6;
      const tip = (random(q + 3) - 0.5) * (large ? 0.9 : 1.1);
      const half = radius * (large ? 1.15 : 0.95 + 0.3 * random(q + 15));
      const across = [Math.cos(yaw) * half, 0, Math.sin(yaw) * half];
      const up = [-Math.sin(yaw) * Math.sin(tip) * half, Math.cos(tip) * half * squash, Math.cos(yaw) * Math.sin(tip) * half];
      const offset = large
        ? [(random(q + 6) - 0.5) * radius * 0.4, (random(q + 9) - 0.3) * radius * 0.3, (random(q + 12) - 0.5) * radius * 0.4]
        : [(random(q + 6) - 0.5) * radius * 0.6, (random(q + 9) - 0.3) * radius * 0.4, (random(q + 12) - 0.5) * radius * 0.6];
      const corner = (a, b) => [0, 1, 2].map(k => center[k] + offset[k] + across[k] * a + up[k] * b);
      const quad = [[corner(-1, -1), 0, 0], [corner(1, -1), 1, 0], [corner(1, 1), 1, 1], [corner(-1, 1), 0, 1]];
      // Both faces share the crown's normals: a card facing a low sun is also seen from the
      // shaded side, where an outward normal would light it up. Large leaves lean outward.
      for (const order of [[0, 1, 2, 0, 2, 3], [0, 2, 1, 0, 3, 2]]) {
        for (const index of order) {
          const [point, u, v] = quad[index];
          const away = [point[0] - middle[0], (point[1] - middle[1]) * 1.4 + (large ? 0.3 : 0), point[2] - middle[2]];
          const awayLength = Math.hypot(...away) || 1;
          const lean = large ? away.map(value => value / awayLength)
            : [away[0] / awayLength * 0.35, away[1] / awayLength * 0.35 + 0.9, away[2] / awayLength * 0.35];
          const leanLength = Math.hypot(...lean);
          const light = Math.max(0, Math.min(1, 0.45 + 0.5 * (point[1] - center[1]) / radius));
          const shade = (0.5 + 0.42 * light) * clumpTone;
          out.push({ point, u, v, normal: lean.map(value => value / leanLength),
            color: LEAF.map((value, k) => (value + (LEAF_LIGHT[k] - value) * light) * shade) });
        }
      }
    }
  });
  return out;
}
