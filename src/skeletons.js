import * as THREE from 'three';
import { randomAt, ROAD_HALF_WIDTH, terrainAt } from './terrain.js?v=switchback-mountain-1';
import { thermalsNear } from './scavenger-birds.js?v=switchback-mountain-1';
import { applyLantern } from './lantern.js?v=switchback-mountain-1';

// Bleached animal skeletons lying out in the open: cattle, horses, coyotes, a lone horned skull
// and half-buried ribcages. They are seeded on a grid like the plants, kept off roads, water and
// settlements, and one lies under every thermal where the scavenger birds circle. Each kind is a
// single instanced mesh. They have no colliders, so he walks over them like low scrub.

const CELL = 56;
const CHANCE = 0.075;
const MAX_PER_KIND = 48;
const BONE = [0.80, 0.76, 0.66];
const OLD_BONE = [0.62, 0.57, 0.48];
const SOCKET = [0.07, 0.06, 0.05];
const HORN = [0.30, 0.25, 0.19];

export const SKELETON_KINDS = ['cattle', 'horse', 'coyote', 'skull', 'ribs'];

// A small geometry builder: each part is a three.js primitive placed with a matrix and painted one colour.
function createParts(seed) {
  const parts = [];
  const random = (() => {
    let n = 0;
    return () => randomAt(n++, 17, seed);
  })();
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler();
  // `rotation` is Euler angles, or a quaternion.
  const add = (geometry, [x, y, z], rotation = [0, 0, 0], [sx, sy, sz] = [1, 1, 1], color = BONE) => {
    const [rx, ry, rz] = rotation instanceof THREE.Quaternion ? [rotation] : rotation;
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    part.deleteAttribute('uv');
    if (rx instanceof THREE.Quaternion) quaternion.copy(rx);
    else quaternion.setFromEuler(euler.set(rx, ry, rz));
    part.applyMatrix4(matrix.compose(new THREE.Vector3(x, y, z), quaternion, new THREE.Vector3(sx, sy, sz)));
    // Weathering: each bone a slightly different shade between fresh and old.
    const shade = color === BONE ? random() : 0;
    const tint = color.map((v, k) => v + (OLD_BONE[k] - v) * shade * 0.8);
    const colors = new Float32Array(part.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) colors.set(tint, i);
    part.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(part);
  };
  const merge = () => {
    let count = 0;
    for (const part of parts) count += part.getAttribute('position').count;
    const merged = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color']) {
      const array = new Float32Array(count * 3);
      let offset = 0;
      for (const part of parts) {
        array.set(part.getAttribute(name).array, offset);
        offset += part.getAttribute(name).array.length;
      }
      merged.setAttribute(name, new THREE.BufferAttribute(array, 3));
    }
    return merged;
  };
  return { add, merge, random };
}

// A tapered cylinder from point a to point b.
const UP = new THREE.Vector3(0, 1, 0);
function segment(p, a, b, r0, r1, color = BONE) {
  const from = new THREE.Vector3(...a);
  const direction = new THREE.Vector3(...b).sub(from);
  const length = direction.length();
  const rotation = new THREE.Quaternion().setFromUnitVectors(UP, direction.normalize());
  const middle = from.addScaledVector(direction, length / 2);
  p.add(new THREE.CylinderGeometry(r1, r0, length, 5), [middle.x, middle.y, middle.z], rotation, [1, 1, 1], color);
}

// A long bone with knobbly ends, lying along X.
function longBone(p, [cx, cy, cz], yaw, length, thickness) {
  p.add(new THREE.CylinderGeometry(thickness, thickness * 1.15, length, 5), [cx, cy, cz], [0, yaw, Math.PI / 2]);
  for (const end of [-1, 1]) {
    p.add(new THREE.SphereGeometry(thickness * 1.9, 5, 4), [cx + Math.cos(yaw) * end * length / 2, cy, cz - Math.sin(yaw) * end * length / 2]);
  }
}

// One rib: an arc rising from the spine and curving over to the side, as the upper ribs of an
// animal lying on its side do. `fallen` ribs lie flat on the ground instead.
function rib(p, z, radius, arc, fallen, spineY) {
  const geometry = new THREE.TorusGeometry(radius, Math.max(0.012, radius * 0.06), 4, 7, arc);
  if (fallen) p.add(geometry, [0.05, 0.02, z], [-Math.PI / 2, 0, 0.3]);
  // The arc starts at the spine (its left end) and rises over towards +X.
  else p.add(geometry, [radius, spineY, z], [0, 0, Math.PI - arc]);
}

function skull(p, [x, y, z], size, { horns = false, long = 1 } = {}) {
  // The cranium, and the long muzzle narrowing to the nose.
  p.add(new THREE.SphereGeometry(1, 7, 5), [x, y + size * 0.4, z], [0.1, 0, 0], [size * 0.42, size * 0.36, size * 0.45]);
  segment(p, [x, y + size * 0.36, z - size * 0.2], [x, y + size * 0.2, z - size * (0.5 + 0.75 * long)], size * 0.3, size * 0.16);
  for (const side of [-1, 1]) {
    p.add(new THREE.SphereGeometry(size * 0.13, 5, 4), [x + side * size * 0.34, y + size * 0.5, z - size * 0.28], [0, 0, 0], [1, 1, 1], SOCKET);
  }
  p.add(new THREE.SphereGeometry(size * 0.08, 4, 3), [x, y + size * 0.26, z - size * (0.5 + 0.75 * long)], [0, 0, 0], [1.4, 1, 1], SOCKET);
  if (horns) {
    for (const side of [-1, 1]) {
      // Out sideways from the poll, then curving up and a little forward, like a longhorn's.
      const base = [x + side * size * 0.3, y + size * 0.62, z + size * 0.15];
      const bend = [x + side * size * 1.05, y + size * 0.72, z + size * 0.1];
      const rise = [x + side * size * 1.55, y + size * 1.05, z - size * 0.05];
      const tip = [x + side * size * 1.7, y + size * 1.5, z - size * 0.2];
      segment(p, base, bend, size * 0.11, size * 0.085, HORN);
      segment(p, bend, rise, size * 0.085, size * 0.06, HORN);
      segment(p, rise, tip, size * 0.06, size * 0.015, HORN);
    }
  }
}

function spine(p, from, to, count, size, sway = 0.08) {
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const z = from + (to - from) * t;
    const x = sway * Math.sin(t * Math.PI * 1.3);
    p.add(new THREE.BoxGeometry(size, size * 0.9, size * 0.75), [x, size * 0.45, z], [0, 0.2 * Math.sin(i * 1.7), 0]);
    // The spinous process sticking up from each vertebra over the shoulders and back.
    if (t > 0.15 && t < 0.75) p.add(new THREE.BoxGeometry(size * 0.25, size * 1.4, size * 0.3), [x + size * 0.35, size * 0.6, z], [0, 0, -1.1]);
  }
}

// A whole carcass lying on its side along Z, head at -Z. `size` 1 is a cow about 2.4 m long.
function carcass(p, size, { horns, long, ribPairs }) {
  const r = p.random;
  spine(p, -0.9 * size, 1.15 * size, 15, 0.09 * size);
  skull(p, [0.05 * size, 0, -1.22 * size], 0.3 * size, { horns, long });
  const spineY = 0.08 * size;
  for (let i = 0; i < ribPairs; i++) {
    const z = (-0.55 + 0.85 * i / (ribPairs - 1)) * size;
    const length = (0.36 + 0.12 * Math.sin(i / (ribPairs - 1) * Math.PI)) * size;
    // Some ribs are broken short, and the far side's have fallen flat.
    rib(p, z, length, r() < 0.25 ? 1.1 : 2.1, false, spineY);
    if (r() < 0.6) rib(p, z + 0.03 * size, length * 0.9, 1.6, true, spineY);
  }
  // The pelvis: a broad plate with two hip sockets.
  p.add(new THREE.BoxGeometry(0.45 * size, 0.06 * size, 0.32 * size), [0.05 * size, 0.08 * size, 0.98 * size], [0.2, 0.3, 0.25]);
  for (const side of [-1, 1]) {
    p.add(new THREE.TorusGeometry(0.06 * size, 0.022 * size, 4, 7), [side * 0.17 * size, 0.1 * size, 0.98 * size], [Math.PI / 2 - 0.2, 0, 0]);
  }
  // Leg bones, scattered where scavengers dragged them.
  for (let i = 0; i < 6; i++) {
    const angle = r() * Math.PI * 2;
    const reach = (0.4 + 0.6 * r()) * size;
    const at = i < 3 ? -0.4 : 0.8;
    longBone(p, [Math.cos(angle) * reach + 0.3 * size, 0.04 * size, at * size + Math.sin(angle) * reach * 0.6], r() * Math.PI,
      (0.32 + 0.2 * r()) * size, 0.03 * size);
  }
  // A shoulder blade.
  p.add(new THREE.CylinderGeometry(0.12 * size, 0.05 * size, 0.04 * size, 3), [0.32 * size, 0.03 * size, -0.4 * size], [0, r() * 3, 0], [1, 1, 1.8]);
}

export function skeletonGeometry(kind) {
  const p = createParts(SKELETON_KINDS.indexOf(kind) * 97 + 5);
  if (kind === 'cattle') carcass(p, 1, { horns: true, long: 1, ribPairs: 11 });
  else if (kind === 'horse') carcass(p, 1.05, { horns: false, long: 1.5, ribPairs: 12 });
  else if (kind === 'coyote') carcass(p, 0.42, { horns: false, long: 1.3, ribPairs: 9 });
  else if (kind === 'skull') {
    skull(p, [0, -0.04, 0], 0.32, { horns: true, long: 1 });
    longBone(p, [0.7, 0.03, 0.5], 0.7, 0.45, 0.03);
    p.add(new THREE.BoxGeometry(0.09, 0.08, 0.07), [-0.5, 0.04, 0.45], [0, 0.5, 0]);
  } else {
    // Half-buried: ribs and a few vertebrae poking out of the dirt.
    for (let i = 0; i < 7; i++) {
      const length = 0.38 + 0.08 * Math.sin(i / 6 * Math.PI);
      rib(p, -0.4 + i * 0.13, length, p.random() < 0.3 ? 1.0 : 1.9, false, -0.12);
    }
    spine(p, -0.5, 0.45, 6, 0.08, 0.03);
    longBone(p, [0.8, 0.03, -0.2], 2.1, 0.5, 0.028);
  }
  return p.merge();
}

// Skeletons in the cells within `distance` of (x, z): { kind, x, z, yaw, scale }.
export function skeletonsNear(x, z, seed, region, distance) {
  const found = [];
  const reach = Math.ceil(distance / CELL);
  const ci = Math.floor(x / CELL);
  const cj = Math.floor(z / CELL);
  const open = (px, pz) => {
    const ground = terrainAt(px, pz, seed, region);
    return !ground.submerged && ground.roadDistance > ROAD_HALF_WIDTH + 3 && ground.site < 0.2;
  };
  for (let j = cj - reach; j <= cj + reach; j++) {
    for (let i = ci - reach; i <= ci + reach; i++) {
      const r = k => randomAt(i * 3 + k, j * 11 - k * 5, seed ^ 0x5e1e7);
      if (r(0) >= CHANCE) continue;
      const px = (i + r(1)) * CELL;
      const pz = (j + r(2)) * CELL;
      if (Math.hypot(px - x, pz - z) > distance || !open(px, pz)) continue;
      const pick = r(3);
      const kind = pick < 0.3 ? 'cattle' : pick < 0.45 ? 'horse' : pick < 0.65 ? 'coyote' : pick < 0.85 ? 'skull' : 'ribs';
      found.push({ kind, x: px, z: pz, yaw: r(4) * Math.PI * 2, scale: 0.85 + 0.3 * r(5) });
    }
  }
  // The carcasses under the vultures.
  for (const thermal of thermalsNear(x, z, seed, region, distance)) {
    if (!thermal.carcass || Math.hypot(thermal.x - x, thermal.z - z) > distance) continue;
    const r = randomAt(Math.round(thermal.x), Math.round(thermal.z), seed);
    found.push({ kind: r < 0.6 ? 'cattle' : 'horse', x: thermal.x, z: thermal.z, yaw: r * 40, scale: 1 });
  }
  return found;
}

export function createSkeletons(scene, seed, region) {
  const material = applyLantern(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 }));
  const meshes = Object.fromEntries(SKELETON_KINDS.map(kind => {
    const mesh = new THREE.InstancedMesh(skeletonGeometry(kind), material, MAX_PER_KIND);
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    return [kind, mesh];
  }));
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const scale = new THREE.Vector3();
  let list = [];
  let lastX = Infinity;
  let lastZ = Infinity;
  let lastDistance = 0;
  let nextPlace = 0;

  return {
    meshes,
    // Call each frame with the camera position. `ground(x, z)` gives the rendered terrain height.
    update(x, z, distance, ground, now) {
      distance = Math.min(distance, 260);
      if (Math.hypot(x - lastX, z - lastZ) > 24 || distance !== lastDistance) {
        list = skeletonsNear(x, z, seed, region, distance + 30);
        lastX = x;
        lastZ = z;
        lastDistance = distance;
        nextPlace = 0;
      }
      // Re-place a few times a second, so they settle onto detailed terrain as it streams in.
      if (now < nextPlace) return;
      nextPlace = now + 400;
      const counts = Object.fromEntries(SKELETON_KINDS.map(kind => [kind, 0]));
      for (const item of list) {
        if (Math.hypot(item.x - x, item.z - z) > distance) continue;
        const mesh = meshes[item.kind];
        const index = counts[item.kind];
        if (index >= MAX_PER_KIND) continue;
        // Lie along the slope, sunk a little into the dirt.
        const s = 0.9 * item.scale;
        normal.set(ground(item.x - s, item.z) - ground(item.x + s, item.z), 2 * s, ground(item.x, item.z - s) - ground(item.x, item.z + s)).normalize();
        rotation.setFromUnitVectors(up, normal).multiply(turn.setFromAxisAngle(up, item.yaw));
        position.set(item.x, ground(item.x, item.z) - 0.03, item.z);
        mesh.setMatrixAt(index, matrix.compose(position, rotation, scale.setScalar(item.scale)));
        counts[item.kind]++;
      }
      for (const kind of SKELETON_KINDS) {
        meshes[kind].count = counts[kind];
        // Skip the draw call entirely for kinds with none in range.
        meshes[kind].visible = counts[kind] > 0;
        meshes[kind].instanceMatrix.needsUpdate = true;
      }
    },
  };
}
