import * as THREE from 'three';

// A low-poly wasteland road warrior, built in code as one skinned mesh (one draw call).
// He faces -Z like the car. His right side is +X. Units are metres; he stands 1.8 m tall.

const COLORS = {
  jacket: [0.15, 0.10, 0.075],
  jacketEdge: [0.11, 0.075, 0.055],
  shirt: [0.24, 0.21, 0.17],
  trousers: [0.30, 0.27, 0.21],
  belt: [0.06, 0.05, 0.04],
  buckle: [0.45, 0.42, 0.36],
  boots: [0.065, 0.055, 0.045],
  sole: [0.032, 0.029, 0.026],
  skin: [0.55, 0.38, 0.28],
  stubble: [0.36, 0.26, 0.20],
  hair: [0.09, 0.07, 0.055],
  metal: [0.24, 0.23, 0.21],
  glove: [0.10, 0.075, 0.06],
  strap: [0.20, 0.13, 0.08],
  lens: [0.018, 0.022, 0.028],
  frame: [0.05, 0.048, 0.045],
};

// Joint positions in the standing bind pose. Arms hang straight down; animations add the rest.
const JOINTS = {
  hips: [null, [0, 0.98, 0]],
  spine: ['hips', [0, 1.10, 0]],
  chest: ['spine', [0, 1.30, 0]],
  neck: ['chest', [0, 1.50, 0]],
  head: ['neck', [0, 1.58, 0]],
  upperArmR: ['chest', [0.215, 1.44, 0]],
  forearmR: ['upperArmR', [0.225, 1.15, 0]],
  handR: ['forearmR', [0.23, 0.89, 0]],
  upperArmL: ['chest', [-0.215, 1.44, 0]],
  forearmL: ['upperArmL', [-0.225, 1.15, 0]],
  handL: ['forearmL', [-0.23, 0.89, 0]],
  thighR: ['hips', [0.095, 0.93, 0]],
  shinR: ['thighR', [0.10, 0.51, 0]],
  footR: ['shinR', [0.10, 0.09, 0]],
  thighL: ['hips', [-0.095, 0.93, 0]],
  shinL: ['thighL', [-0.10, 0.51, 0]],
  footL: ['shinL', [-0.10, 0.09, 0]],
};
export const BONE_NAMES = Object.keys(JOINTS);
const boneIndex = Object.fromEntries(BONE_NAMES.map((name, i) => [name, i]));

// Shared with the dog, which lofts its body along its length with `vertex` and `face`.
export function createBuilder(boneIndex) {
  const positions = [];
  const colors = [];
  const skinIndex = [];
  const skinWeight = [];
  const indices = [];

  function vertex([x, y, z], color, bones) {
    positions.push(x, y, z);
    colors.push(...color);
    const entries = Object.entries(bones);
    for (let i = 0; i < 4; i++) {
      skinIndex.push(entries[i] ? boneIndex[entries[i][0]] : 0);
      skinWeight.push(entries[i] ? entries[i][1] : 0);
    }
    return positions.length / 3 - 1;
  }

  // Horizontal elliptical rings joined into a closed tube. Each ring: { y, rx, rz, x, z, color, bones }.
  function loft(rings, sides = 8, { capBottom = true, capTop = true } = {}) {
    const starts = rings.map(ring => {
      const first = positions.length / 3;
      for (let s = 0; s < sides; s++) {
        const angle = (s + 0.5) / sides * Math.PI * 2;
        vertex([(ring.x ?? 0) + Math.cos(angle) * ring.rx, ring.y, (ring.z ?? 0) + Math.sin(angle) * ring.rz],
          ring.color, ring.bones);
      }
      return first;
    });
    for (let r = 0; r < rings.length - 1; r++) {
      // Rings run top to bottom or bottom to top; keep faces pointing outwards either way.
      const upward = rings[r + 1].y > rings[r].y;
      for (let s = 0; s < sides; s++) {
        const a = starts[r] + s;
        const b = starts[r] + (s + 1) % sides;
        const c = starts[r + 1] + s;
        const d = starts[r + 1] + (s + 1) % sides;
        if (upward) indices.push(a, c, b, b, c, d);
        else indices.push(a, b, c, b, d, c);
      }
    }
    const cap = (ring, start, facingUp) => {
      const center = vertex([ring.x ?? 0, ring.y + (facingUp ? 0.004 : -0.004), ring.z ?? 0], ring.color, ring.bones);
      for (let s = 0; s < sides; s++) {
        const a = start + s;
        const b = start + (s + 1) % sides;
        if (facingUp) indices.push(center, b, a);
        else indices.push(center, a, b);
      }
    };
    const low = rings[0].y < rings.at(-1).y ? 0 : rings.length - 1;
    const high = rings.length - 1 - low;
    if (capBottom) cap(rings[low], starts[low], false);
    if (capTop) cap(rings[high], starts[high], true);
  }

  // An ellipsoid with a colour per vertex from `paint(x, y, z)`.
  function ellipsoid([cx, cy, cz], [rx, ry, rz], paint, bones, sides = 8, bands = 6) {
    const first = positions.length / 3;
    const top = vertex([cx, cy + ry, cz], paint(0, 1, 0), bones);
    for (let b = 1; b < bands; b++) {
      const phi = b / bands * Math.PI;
      for (let s = 0; s < sides; s++) {
        const theta = (s + 0.5) / sides * Math.PI * 2;
        const x = Math.sin(phi) * Math.cos(theta);
        const y = Math.cos(phi);
        const z = Math.sin(phi) * Math.sin(theta);
        vertex([cx + x * rx, cy + y * ry, cz + z * rz], paint(x, y, z), bones);
      }
    }
    const bottom = vertex([cx, cy - ry, cz], paint(0, -1, 0), bones);
    const ring = b => first + 1 + (b - 1) * sides;
    for (let s = 0; s < sides; s++) {
      const n = (s + 1) % sides;
      indices.push(top, ring(1) + n, ring(1) + s);
      indices.push(bottom, ring(bands - 1) + s, ring(bands - 1) + n);
      for (let b = 1; b < bands - 1; b++) {
        const a = ring(b) + s;
        const c = ring(b) + n;
        const d = ring(b + 1) + s;
        const e = ring(b + 1) + n;
        indices.push(a, c, d, c, e, d);
      }
    }
  }

  // An axis-aligned box with its own vertices per face, for crisp edges.
  function box([cx, cy, cz], [sx, sy, sz], color, bones) {
    const h = [sx / 2, sy / 2, sz / 2];
    const faces = [
      [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]],
      [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [0, 0, -1], [1, 0, 0]],
      [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    ];
    for (const [n, u, v] of faces) {
      const corner = (su, sv) => vertex([0, 1, 2].map(k => [cx, cy, cz][k] + (n[k] + u[k] * su + v[k] * sv) * h[k]),
        color, bones);
      const a = corner(-1, -1);
      const b = corner(1, -1);
      const c = corner(1, 1);
      const d = corner(-1, 1);
      indices.push(a, b, c, a, c, d);
    }
  }

  function geometry() {
    const result = new THREE.BufferGeometry();
    result.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    result.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    result.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    result.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
    result.setIndex(indices);
    result.computeVertexNormals();
    return result;
  }

  const face = (a, b, c) => indices.push(a, b, c);
  return { vertex, face, loft, ellipsoid, box, geometry };
}

function buildBody() {
  const b = createBuilder(boneIndex);
  const C = COLORS;
  const ring = (y, rx, rz, color, bones, x = 0, z = 0) => ({ y, rx, rz, color, bones, x, z });

  // Trousers, belt and torso under an open leather jacket.
  b.loft([
    ring(0.86, 0.15, 0.10, C.trousers, { hips: 1 }),
    ring(0.95, 0.172, 0.118, C.trousers, { hips: 1 }),
    ring(1.03, 0.165, 0.115, C.trousers, { hips: 0.6, spine: 0.4 }),
  ], 10);
  b.loft([
    ring(0.975, 0.176, 0.122, C.belt, { hips: 1 }),
    ring(1.025, 0.171, 0.120, C.belt, { hips: 0.7, spine: 0.3 }),
  ], 10, { capBottom: false, capTop: false });
  b.box([0, 1.0, -0.123], [0.06, 0.045, 0.012], C.buckle, { hips: 1 });
  b.loft([
    ring(1.02, 0.168, 0.118, C.jacketEdge, { spine: 1 }),
    ring(1.16, 0.178, 0.124, C.jacket, { spine: 0.5, chest: 0.5 }),
    ring(1.31, 0.205, 0.132, C.jacket, { chest: 1 }),
    ring(1.42, 0.215, 0.128, C.jacket, { chest: 1 }),
    ring(1.485, 0.12, 0.085, C.jacket, { chest: 0.8, neck: 0.2 }),
  ], 10);
  // Shirt showing where the jacket hangs open, and a bandolier strap across the chest.
  b.box([0, 1.24, -0.118], [0.11, 0.36, 0.03], C.shirt, { chest: 0.7, spine: 0.3 });
  b.box([0.02, 1.27, -0.127], [0.05, 0.42, 0.02], C.strap, { chest: 1 });
  // A raised collar, neck and head with short hair and stubble.
  b.loft([
    ring(1.45, 0.11, 0.09, C.jacketEdge, { chest: 1 }),
    ring(1.53, 0.095, 0.08, C.jacketEdge, { chest: 0.4, neck: 0.6 }),
  ], 8, { capBottom: false, capTop: false });
  b.loft([
    ring(1.47, 0.055, 0.055, C.skin, { neck: 1 }),
    ring(1.61, 0.05, 0.05, C.skin, { neck: 0.3, head: 0.7 }),
  ], 6, { capBottom: false, capTop: false });
  // Short dark hair over the crown and back, shaded brows, and stubble along the jaw.
  b.ellipsoid([0, 1.69, 0.005], [0.102, 0.126, 0.116], (x, y, z) =>
    y > 0.3 || (y > -0.1 && z > 0.25) || (y > 0.1 && Math.abs(x) > 0.85) ? C.hair
      : y > 0.02 && y < 0.24 && z < -0.55 && Math.abs(x) > 0.18 ? C.stubble
        : y < -0.2 && z < 0.4 ? C.stubble : C.skin, { head: 1 }, 10, 8);
  b.box([0, 1.675, -0.115], [0.028, 0.05, 0.032], C.skin, { head: 1 });
  // Dark wraparound sunglasses: two lenses, a brow bar and arms back to the ears.
  for (const side of [1, -1]) {
    b.box([0.039 * side, 1.703, -0.113], [0.052, 0.03, 0.012], C.lens, { head: 1 });
    b.box([0.095 * side, 1.712, -0.035], [0.008, 0.011, 0.085], C.frame, { head: 1 });
  }
  b.box([0, 1.72, -0.117], [0.15, 0.011, 0.012], C.frame, { head: 1 });

  for (const side of [1, -1]) {
    const R = side > 0 ? 'R' : 'L';
    const x = 0.22 * side;
    // The right sleeve is torn off at the shoulder, leaving a ragged cap, a bare arm and a
    // leather bracer. The left keeps its sleeve under the shoulder armour.
    const sleeve = side < 0;
    const arm = sleeve ? C.jacket : C.skin;
    b.loft([
      ring(1.48, 0.068, 0.068, C.jacket, { chest: 0.4, [`upperArm${R}`]: 0.6 }, x),
      ...(sleeve ? [] : [
        ring(1.405, 0.066, 0.066, C.jacketEdge, { chest: 0.15, [`upperArm${R}`]: 0.85 }, x + 0.002 * side),
        ring(1.395, 0.052, 0.052, C.skin, { [`upperArm${R}`]: 1 }, x + 0.002 * side),
      ]),
      ring(1.30, sleeve ? 0.058 : 0.052, sleeve ? 0.058 : 0.05, arm, { [`upperArm${R}`]: 1 }, x + 0.004 * side),
      ring(1.15, sleeve ? 0.05 : 0.042, sleeve ? 0.05 : 0.042, arm, { [`upperArm${R}`]: 0.5, [`forearm${R}`]: 0.5 }, x + 0.006 * side),
      ...(sleeve ? [] : [
        ring(1.06, 0.044, 0.044, C.skin, { [`forearm${R}`]: 1 }, x + 0.007 * side),
        ring(1.05, 0.047, 0.047, C.strap, { [`forearm${R}`]: 1 }, x + 0.007 * side),
      ]),
      ring(0.95, sleeve ? 0.042 : 0.045, sleeve ? 0.042 : 0.045, sleeve ? arm : C.strap, { [`forearm${R}`]: 1 }, x + 0.009 * side),
      ring(0.925, 0.046, 0.046, sleeve ? C.jacketEdge : C.glove, { [`forearm${R}`]: 0.6, [`hand${R}`]: 0.4 }, x + 0.01 * side),
    ], 8);
    b.box([x + 0.011 * side, 0.865, -0.008], [0.058, 0.115, 0.05], C.glove, { [`hand${R}`]: 1 });
    b.loft([
      ring(0.98, 0.085, 0.09, C.trousers, { hips: 0.5, [`thigh${R}`]: 0.5 }, 0.095 * side),
      ring(0.74, 0.074, 0.078, C.trousers, { [`thigh${R}`]: 1 }, 0.098 * side),
      ring(0.51, 0.058, 0.062, C.trousers, { [`thigh${R}`]: 0.5, [`shin${R}`]: 0.5 }, 0.10 * side),
      ring(0.32, 0.05, 0.054, C.trousers, { [`shin${R}`]: 1 }, 0.10 * side),
    ], 8, { capTop: false });
    b.loft([
      ring(0.34, 0.062, 0.066, C.boots, { [`shin${R}`]: 1 }, 0.10 * side),
      ring(0.10, 0.056, 0.064, C.boots, { [`shin${R}`]: 0.5, [`foot${R}`]: 0.5 }, 0.10 * side),
    ], 8);
    // The foot of the boot: a thin sole, a rounded toe lower than the instep, and a heel that
    // meets the shaft.
    const foot = { [`foot${R}`]: 1 };
    b.box([0.10 * side, 0.012, -0.055], [0.094, 0.024, 0.25], C.sole, foot);
    b.ellipsoid([0.10 * side, 0.026, -0.095], [0.05, 0.058, 0.1], () => C.boots, foot, 8, 6);
    b.ellipsoid([0.10 * side, 0.05, -0.005], [0.054, 0.085, 0.074], () => C.boots, { [`foot${R}`]: 0.7, [`shin${R}`]: 0.3 }, 8, 6);
  }
  // A scuffed armour plate on the left shoulder, strapped across the chest, and a thigh holster.
  b.ellipsoid([-0.235, 1.475, 0], [0.105, 0.06, 0.11], (x, y) => y > 0.2 ? C.metal : C.belt, { upperArmL: 0.7, chest: 0.3 }, 8, 4);
  b.box([0.175, 0.80, 0.0], [0.045, 0.15, 0.10], C.belt, { thighR: 1 });
  b.box([0.12, 0.93, 0.05], [0.07, 0.08, 0.06], C.strap, { hips: 1 });
  return b.geometry();
}

export function createSurvivor() {
  const bones = {};
  for (const [name, [parent, position]] of Object.entries(JOINTS)) {
    const bone = new THREE.Bone();
    bone.name = name;
    const parentPosition = parent ? JOINTS[parent][1] : [0, 0, 0];
    bone.position.set(...position.map((v, k) => v - parentPosition[k]));
    if (parent) bones[parent].add(bone);
    bones[name] = bone;
  }
  const skeleton = new THREE.Skeleton(BONE_NAMES.map(name => bones[name]));
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.05 });
  const mesh = new THREE.SkinnedMesh(buildBody(), material);
  mesh.add(bones.hips);
  mesh.bind(skeleton);
  // The skinned mesh moves with its bones; skip per-object culling with stale bind-pose bounds.
  mesh.frustumCulled = false;
  const root = new THREE.Group();
  root.add(mesh);
  return { root, mesh, bones, hipsHeight: JOINTS.hips[1][1] };
}
