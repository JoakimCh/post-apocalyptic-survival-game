import { randomAt } from './terrain.js?v=perf-1';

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

function scrubShape({ stems, spread, height }, random) {
  const branches = [];
  for (let i = 0; i < stems; i++) {
    const angle = i * GOLDEN_ANGLE + random() * 0.5;
    const reach = spread * (0.34 + random() * 0.66);
    const x = Math.cos(angle) * reach;
    const z = Math.sin(angle) * reach;
    const y = height * (0.38 + random() * 0.62);
    const fork = [x * 0.42, y * 0.53, z * 0.42];
    branches.push([[0, 0, 0], fork, 0.035, 0.022],
      [fork, [x, y, z], 0.022, 0.003]);
    if (random() > 0.22) {
      const side = random() > 0.5 ? 1 : -1;
      branches.push([fork, [x - z * 0.55 * side, y * 0.82, z + x * 0.55 * side], 0.016, 0.002]);
    }
  }
  return branches;
}

function treeShape({ height, lean, limbs, spread }, random) {
  const branches = [];
  const trunk = [[0, 0, 0]];
  for (let i = 1; i <= 4; i++) {
    const progress = i / 4;
    const bend = lean * progress;
    const tip = [bend * (0.7 + random() * 0.6), height * progress, (random() - 0.5) * bend];
    branches.push([trunk[i - 1], tip, 0.30 - 0.065 * (i - 1), 0.30 - 0.065 * i]);
    trunk.push(tip);
  }

  for (let i = 0; i < limbs; i++) {
    const trunkIndex = 1 + Math.floor(i * 3 / limbs);
    const start = trunk[trunkIndex];
    const angle = i * GOLDEN_ANGLE + random() * 0.65;
    const reach = spread * (0.47 + random() * 0.67);
    const x = Math.cos(angle) * reach;
    const z = Math.sin(angle) * reach;
    const rise = reach * (0.43 + random() * 0.75);
    const joint = [start[0] + x * 0.55, start[1] + rise * 0.45, start[2] + z * 0.55];
    branches.push([start, joint, 0.145 - trunkIndex * 0.027, 0.047],
      [joint, [start[0] + x, start[1] + rise, start[2] + z], 0.047, 0.012]);
    if (random() > 0.36) {
      branches.push([joint, [joint[0] + x * 0.24 - z * 0.42, joint[1] + rise * 0.68,
        joint[2] + z * 0.24 + x * 0.42], 0.035, 0.009]);
    }
  }
  return branches;
}

export function cactusShape(variant) {
  const height = [2.1, 2.7, 3.2, 1.65][variant];
  const radius = [0.15, 0.20, 0.18, 0.12][variant];
  const shoulder = height * 0.36;
  const crown = height - radius;
  const segments = [
    [[0, 0, 0], [0, crown, 0], radius, radius * 0.95],
    [[0, crown, 0], [0, height, 0], radius * 0.95, radius * 0.50],
  ];
  for (let arm = 0; arm < 1 + variant % 3; arm++) {
    const side = arm % 2 === 0 ? -1 : 1;
    const y = shoulder + arm * height * 0.12;
    const joint = [side * radius * (2.4 + arm * 0.4), y + radius, arm === 2 ? radius * 1.5 : 0];
    const tip = [joint[0] * 1.13, y + height * (0.32 - arm * 0.05), joint[2]];
    segments.push([[0, y, 0], joint, radius * 0.73, radius * 0.70],
      [joint, tip, radius * 0.70, radius * 0.60],
      [tip, [tip[0], tip[1] + radius * 0.65, tip[2]], radius * 0.60, radius * 0.30]);
  }
  return segments;
}

export function plantShape(seed, variant, isTree) {
  let next = 0;
  const salt = isTree ? 0x4713c : 0x6ab29;
  const random = () => randomAt(next++, variant, seed ^ salt);
  return isTree ? treeShape(TREE_FORMS[variant], random) : scrubShape(SCRUB_FORMS[variant], random);
}
