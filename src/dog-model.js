import * as THREE from 'three';
import { createBuilder } from './survivor-model.js?v=mountain-river-1';

// A scruffy wasteland mutt, built in code as one skinned mesh like the survivor.
// It faces -Z with its right side at +X. Units are metres; it stands about 0.55 m at the shoulder.

const COLORS = {
  coat: [0.40, 0.27, 0.15],
  saddle: [0.13, 0.095, 0.07],
  pale: [0.62, 0.50, 0.35],
  muzzle: [0.10, 0.075, 0.06],
  nose: [0.025, 0.022, 0.02],
  eye: [0.03, 0.02, 0.015],
  innerEar: [0.30, 0.19, 0.14],
  tongue: [0.62, 0.24, 0.27],
  collar: [0.30, 0.09, 0.06],
  tag: [0.50, 0.46, 0.38],
};

// Feral dogs (src/feral-dogs.js): leaner, mangier coats with no collar, in a few colourings.
export const FERAL_COATS = [
  // Coyote grey-tan with a dark back.
  { coat: [0.29, 0.23, 0.155], saddle: [0.11, 0.09, 0.07], pale: [0.45, 0.39, 0.30], muzzle: [0.10, 0.075, 0.06] },
  // Dusty red-brown.
  { coat: [0.33, 0.165, 0.08], saddle: [0.12, 0.065, 0.04], pale: [0.43, 0.30, 0.19], muzzle: [0.08, 0.05, 0.035] },
  // Ash grey, nearly black on the back.
  { coat: [0.19, 0.18, 0.17], saddle: [0.05, 0.05, 0.048], pale: [0.34, 0.32, 0.29], muzzle: [0.05, 0.045, 0.04] },
  // Sandy with a brindled back.
  { coat: [0.38, 0.29, 0.18], saddle: [0.18, 0.13, 0.075], pale: [0.50, 0.43, 0.32], muzzle: [0.12, 0.09, 0.06] },
];

// Joint positions in the standing bind pose.
const JOINTS = {
  pelvis: [null, [0, 0.50, 0.22]],
  chest: ['pelvis', [0, 0.52, -0.14]],
  neck: ['chest', [0, 0.60, -0.28]],
  head: ['neck', [0, 0.74, -0.38]],
  earR: ['head', [0.055, 0.83, -0.36]],
  earL: ['head', [-0.055, 0.83, -0.36]],
  tongue: ['head', [0, 0.69, -0.50]],
  tail1: ['pelvis', [0, 0.55, 0.36]],
  tail2: ['tail1', [0, 0.51, 0.50]],
  frontUpperR: ['chest', [0.085, 0.47, -0.20]],
  frontLowerR: ['frontUpperR', [0.085, 0.25, -0.215]],
  frontPawR: ['frontLowerR', [0.085, 0.05, -0.21]],
  frontUpperL: ['chest', [-0.085, 0.47, -0.20]],
  frontLowerL: ['frontUpperL', [-0.085, 0.25, -0.215]],
  frontPawL: ['frontLowerL', [-0.085, 0.05, -0.21]],
  rearUpperR: ['pelvis', [0.095, 0.47, 0.26]],
  rearLowerR: ['rearUpperR', [0.095, 0.27, 0.19]],
  rearFootR: ['rearLowerR', [0.095, 0.14, 0.30]],
  rearUpperL: ['pelvis', [-0.095, 0.47, 0.26]],
  rearLowerL: ['rearUpperL', [-0.095, 0.27, 0.19]],
  rearFootL: ['rearLowerL', [-0.095, 0.14, 0.30]],
};
export const DOG_BONES = Object.keys(JOINTS);
const boneIndex = Object.fromEntries(DOG_BONES.map((name, i) => [name, i]));

const sub = (a, b) => a.map((v, k) => v - b[k]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const normalize = a => {
  const length = Math.hypot(...a) || 1;
  return a.map(v => v / length);
};

// A tube through ring centres in any direction. Each ring: { p: [x, y, z], rx, ry, bones }, where
// rx runs along the dog's width and ry across it. `paint(ring, c, s)` colours a vertex at angle (c, s),
// s = 1 on top.
function tube(b, rings, paint, sides = 8) {
  const frames = rings.map((ring, i) => {
    const t = normalize(sub(rings[Math.min(i + 1, rings.length - 1)].p, rings[Math.max(i - 1, 0)].p));
    // Sideways stays as close to +X as the direction allows; "up" is perpendicular to both.
    let side = [1, 0, 0];
    side = normalize(sub(side, t.map(v => v * dot(side, t))));
    let up = cross(t, side);
    if (up[1] < 0 || (Math.abs(up[1]) < 1e-3 && up[2] > 0)) up = up.map(v => -v);
    return { t, side, up };
  });
  const starts = rings.map((ring, i) => {
    const { side, up } = frames[i];
    let first;
    for (let s = 0; s < sides; s++) {
      const angle = (s + 0.5) / sides * Math.PI * 2;
      const c = Math.cos(angle);
      const sn = Math.sin(angle);
      const index = b.vertex(ring.p.map((v, k) => v + side[k] * c * ring.rx + up[k] * sn * ring.ry), paint(ring, c, sn), ring.bones);
      first ??= index;
    }
    return first;
  });
  // Faces point outwards when going round the ring (side towards up) and along the tube make a
  // right-handed turn; otherwise flip every triangle.
  const flip = dot(cross(frames[0].side, frames[0].up), frames[0].t) < 0;
  const tri = (a, c, d) => (flip ? b.face(a, d, c) : b.face(a, c, d));
  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < sides; s++) {
      const a = starts[r] + s;
      const n = starts[r] + (s + 1) % sides;
      const c = starts[r + 1] + s;
      const d = starts[r + 1] + (s + 1) % sides;
      tri(a, n, c);
      tri(n, d, c);
    }
  }
  // Caps: the anchor vertex of the end rings, nudged out along the tube.
  for (const [r, sign] of [[0, -1], [rings.length - 1, 1]]) {
    const ring = rings[r];
    const center = b.vertex(ring.p.map((v, k) => v + frames[r].t[k] * sign * Math.min(ring.rx, ring.ry) * 0.6),
      paint(ring, 0, 0), ring.bones);
    for (let s = 0; s < sides; s++) {
      const a = starts[r] + s;
      const n = starts[r] + (s + 1) % sides;
      if (sign > 0) tri(center, a, n);
      else tri(center, n, a);
    }
  }
}

function buildBody(feral = null) {
  const b = createBuilder(boneIndex);
  const C = feral ? { ...COLORS, ...feral } : COLORS;
  // A feral dog's coat is patchy: a little noise per vertex, darker in places.
  const mange = feral ? colour => {
    const k = 0.72 + Math.random() * 0.36;
    return colour.map(v => v * k);
  } : colour => colour;
  const ring = (p, rx, ry, bones, extra = {}) => ({ p, rx, ry, bones, ...extra });
  // A dark saddle along the back, a pale belly and chest, plain coat on the flanks.
  const coat = (ring, c, s) => mange(s > 0.55 && !ring.noSaddle ? C.saddle : s < -0.45 ? C.pale : C.coat);

  // Body from the rump to the chest, tucked up at the waist.
  tube(b, [
    ring([0, 0.53, 0.39], 0.075, 0.075, { pelvis: 1 }),
    ring([0, 0.52, 0.31], 0.13, 0.12, { pelvis: 1 }),
    ring([0, 0.53, 0.15], 0.12, 0.105, { pelvis: 0.8, chest: 0.2 }),
    ring([0, 0.52, 0.0], 0.128, 0.12, { pelvis: 0.45, chest: 0.55 }),
    ring([0, 0.50, -0.13], 0.145, 0.15, { chest: 1 }),
    ring([0, 0.51, -0.23], 0.138, 0.145, { chest: 0.85, neck: 0.15 }),
    ring([0, 0.54, -0.29], 0.09, 0.10, { chest: 0.6, neck: 0.4 }),
  ], coat, 10);
  // Neck up into the head.
  tube(b, [
    ring([0, 0.55, -0.25], 0.08, 0.09, { chest: 0.5, neck: 0.5 }),
    ring([0, 0.63, -0.32], 0.066, 0.072, { neck: 1 }),
    ring([0, 0.71, -0.37], 0.06, 0.066, { neck: 0.4, head: 0.6 }),
    ring([0, 0.75, -0.39], 0.05, 0.05, { head: 1 }),
  ], coat, 8);
  // A worn leather collar with a tag (only on his dog).
  if (!feral) tube(b, [
    ring([0, 0.595, -0.285], 0.076, 0.082, { neck: 0.8, chest: 0.2 }),
    ring([0, 0.625, -0.31], 0.074, 0.08, { neck: 1 }),
  ], () => C.collar, 10);
  if (!feral) b.box([0, 0.555, -0.335], [0.022, 0.03, 0.006], C.tag, { neck: 1 });

  // Skull, muzzle, nose, eyes and pricked ears.
  b.ellipsoid([0, 0.775, -0.40], [0.078, 0.072, 0.085], (x, y) => (y > 0.45 ? C.saddle : C.coat), { head: 1 }, 10, 7);
  tube(b, [
    ring([0, 0.75, -0.44], 0.05, 0.048, { head: 1 }),
    ring([0, 0.735, -0.51], 0.038, 0.034, { head: 1 }),
    ring([0, 0.725, -0.555], 0.03, 0.026, { head: 1 }),
  ], (ring, c, s) => (ring.p[2] < -0.5 ? C.muzzle : s < -0.3 ? C.pale : C.coat), 8);
  b.ellipsoid([0, 0.735, -0.565], [0.02, 0.016, 0.014], () => C.nose, { head: 1 }, 6, 4);
  for (const side of [1, -1]) {
    b.box([0.042 * side, 0.79, -0.462], [0.018, 0.014, 0.01], C.eye, { head: 1 });
    const R = side > 0 ? 'earR' : 'earL';
    tube(b, [
      ring([0.052 * side, 0.82, -0.365], 0.032, 0.016, { [R]: 1 }),
      ring([0.064 * side, 0.875, -0.36], 0.02, 0.011, { [R]: 1 }),
      ring([0.074 * side, 0.92, -0.355], 0.003, 0.003, { [R]: 1 }),
    ], (ring, c, s) => (s < -0.2 ? C.innerEar : C.saddle), 5);
  }
  // The tongue, which folds away into the mouth when the tongue bone is scaled down.
  tube(b, [
    ring([0, 0.705, -0.50], 0.022, 0.006, { tongue: 1 }),
    ring([0, 0.70, -0.57], 0.02, 0.006, { tongue: 1 }),
    ring([0, 0.68, -0.60], 0.012, 0.005, { tongue: 1 }),
  ], () => C.tongue, 6);

  // A bushy tail, darker at the tip.
  tube(b, [
    ring([0, 0.55, 0.35], 0.034, 0.038, { pelvis: 0.5, tail1: 0.5 }),
    ring([0, 0.535, 0.43], 0.04, 0.044, { tail1: 1 }),
    ring([0, 0.51, 0.50], 0.04, 0.042, { tail1: 0.5, tail2: 0.5 }),
    ring([0, 0.47, 0.60], 0.03, 0.032, { tail2: 1 }),
    ring([0, 0.43, 0.67], 0.006, 0.006, { tail2: 1 }),
  ], (ring, c, s) => (ring.p[2] > 0.58 ? C.saddle : s > 0.3 ? C.saddle : C.coat), 7);

  for (const side of [1, -1]) {
    const R = side > 0 ? 'R' : 'L';
    const legColor = (ring, c, s) => (ring.p[1] < 0.2 ? C.pale : C.coat);
    const fx = 0.085 * side;
    tube(b, [
      ring([fx, 0.53, -0.19], 0.05, 0.065, { chest: 0.6, [`frontUpper${R}`]: 0.4 }),
      ring([fx, 0.37, -0.205], 0.04, 0.045, { [`frontUpper${R}`]: 1 }),
      ring([fx, 0.25, -0.215], 0.03, 0.032, { [`frontUpper${R}`]: 0.5, [`frontLower${R}`]: 0.5 }),
      ring([fx, 0.11, -0.212], 0.024, 0.026, { [`frontLower${R}`]: 1 }),
      ring([fx, 0.05, -0.21], 0.026, 0.028, { [`frontLower${R}`]: 0.5, [`frontPaw${R}`]: 0.5 }),
    ], legColor, 7);
    b.ellipsoid([fx, 0.026, -0.235], [0.03, 0.026, 0.044], () => C.pale, { [`frontPaw${R}`]: 1 }, 7, 4);
    const rx = 0.095 * side;
    tube(b, [
      ring([rx, 0.53, 0.26], 0.07, 0.08, { pelvis: 0.6, [`rearUpper${R}`]: 0.4 }),
      ring([rx, 0.40, 0.225], 0.06, 0.065, { [`rearUpper${R}`]: 1 }),
      ring([rx, 0.27, 0.19], 0.032, 0.036, { [`rearUpper${R}`]: 0.5, [`rearLower${R}`]: 0.5 }),
      ring([rx, 0.20, 0.25], 0.026, 0.028, { [`rearLower${R}`]: 1 }),
      ring([rx, 0.14, 0.30], 0.022, 0.024, { [`rearLower${R}`]: 0.5, [`rearFoot${R}`]: 0.5 }),
      ring([rx, 0.05, 0.295], 0.024, 0.026, { [`rearFoot${R}`]: 1 }),
    ], legColor, 7);
    b.ellipsoid([rx, 0.026, 0.27], [0.03, 0.026, 0.044], () => C.pale, { [`rearFoot${R}`]: 1 }, 7, 4);
  }
  return b.geometry();
}

// `feral`: one of FERAL_COATS for a feral dog (no collar, a patchy coat), or null for his dog.
export function createDog(feral = null) {
  const bones = {};
  for (const [name, [parent, position]] of Object.entries(JOINTS)) {
    const bone = new THREE.Bone();
    bone.name = name;
    const parentPosition = parent ? JOINTS[parent][1] : [0, 0, 0];
    bone.position.set(...position.map((v, k) => v - parentPosition[k]));
    if (parent) bones[parent].add(bone);
    bones[name] = bone;
  }
  const skeleton = new THREE.Skeleton(DOG_BONES.map(name => bones[name]));
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const mesh = new THREE.SkinnedMesh(buildBody(feral), material);
  mesh.add(bones.pelvis);
  mesh.bind(skeleton);
  mesh.frustumCulled = false;
  const root = new THREE.Group();
  root.add(mesh);
  return { root, mesh, bones, pelvis: new THREE.Vector3(...JOINTS.pelvis[1]) };
}
