import { randomAt } from './terrain.js?v=switchback-mountain-1';

const SCRUB_FORMS = [
  { stems: 5, spread: 0.45, height: 1.1 },
  { stems: 9, spread: 0.83, height: 0.50 },
  { stems: 7, spread: 0.58, height: 0.77 },
  { stems: 12, spread: 0.68, height: 0.39 },
];

const TREE_FORMS = [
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
  return isTree ? treeShape(TREE_FORMS[variant], random) : scrubShape(SCRUB_FORMS[variant], random);
}
