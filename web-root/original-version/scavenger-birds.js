import * as THREE from 'three';
import { randomAt, terrainAt } from '../shared/terrain.js?v=roadside-10';

// Vultures circling over the wasteland. Thermals sit at seeded spots on a coarse grid. A few
// birds ride each one in slow, banked circles and mostly glide, with a burst of wingbeats now
// and then. There is a carcass under each thermal (see skeletons.js). All birds share one
// instanced mesh, and the wings flap in the vertex shader.

export const THERMAL_CELL = 700;
const VIEW_DISTANCE = 1400;
const MAX_BIRDS = 72;

// Thermals in the grid cells around (x, z). Each: { x, z, ground, birds: [...] }.
export function thermalsNear(x, z, seed, region, distance = VIEW_DISTANCE) {
  const thermals = [];
  const reach = Math.ceil(distance / THERMAL_CELL);
  const cx = Math.floor(x / THERMAL_CELL);
  const cz = Math.floor(z / THERMAL_CELL);
  for (let j = cz - reach; j <= cz + reach; j++) {
    for (let i = cx - reach; i <= cx + reach; i++) {
      const thermal = thermalAt(i, j, seed, region);
      if (thermal && Math.hypot(thermal.x - x, thermal.z - z) < distance + 150) thermals.push(thermal);
    }
  }
  return thermals;
}

const cache = new Map();
function thermalAt(i, j, seed, region) {
  const key = `${seed},${i},${j}`;
  if (cache.has(key)) return cache.get(key);
  const r = k => randomAt(i * 7 + k, j * 13 - k, seed ^ 0x7a17e5);
  let thermal = null;
  if (r(0) < 0.42) {
    const x = (i + 0.15 + 0.7 * r(1)) * THERMAL_CELL;
    const z = (j + 0.15 + 0.7 * r(2)) * THERMAL_CELL;
    const ground = terrainAt(x, z, seed, region);
    // A carcass lies where the birds circle, unless that spot is water, a road or a settlement.
    const carcass = !ground.submerged && ground.roadDistance > 9 && ground.site < 0.2;
    const count = 3 + Math.floor(r(3) * 5);
    const direction = r(4) < 0.5 ? 1 : -1;
    const height = 45 + 70 * r(5);
    const birds = [];
    for (let b = 0; b < count; b++) {
      const q = k => randomAt(b * 31 + k, i * 5 + j * 3, seed ^ 0x5ca7e);
      birds.push({
        radius: 22 + 38 * q(1),
        phase: q(2) * Math.PI * 2,
        height: height + 30 * q(3),
        speed: 10 + 3 * q(4),
        flapPhase: q(5) * 100,
        size: 0.9 + 0.25 * q(6),
      });
    }
    thermal = { x, z, ground: ground.height, carcass, direction, birds, drift: r(6) * 100 };
  }
  cache.set(key, thermal);
  if (cache.size > 400) cache.delete(cache.keys().next().value);
  return thermal;
}

// Where a bird is at `time` (seconds): position, heading, bank, pitch and wing flap angle.
export function birdPose(thermal, bird, time) {
  const { direction } = thermal;
  const radius = bird.radius + 7 * Math.sin(time * 0.05 + bird.phase);
  const angle = bird.phase + direction * time * bird.speed / bird.radius;
  // The whole thermal drifts a little with the wind.
  const cx = thermal.x + 18 * Math.sin(time * 0.013 + thermal.drift);
  const cz = thermal.z + 18 * Math.cos(time * 0.011 + thermal.drift);
  const climb = Math.sin(time * 0.09 + bird.phase * 2);
  const x = cx + radius * Math.cos(angle);
  const z = cz + radius * Math.sin(angle);
  const y = thermal.ground + bird.height + 8 * climb;
  // Moving along the circle: velocity is direction * (-sin, cos).
  const vx = -direction * Math.sin(angle);
  const vz = direction * Math.cos(angle);
  const yaw = Math.atan2(-vx, -vz);
  // A burst of wingbeats every so often, otherwise a glide with the wings held in a shallow V.
  const burst = THREE.MathUtils.smoothstep(Math.sin(time * 0.17 + bird.flapPhase), 0.8, 0.93);
  const flap = 0.13 + 0.02 * Math.sin(time * 1.3 + bird.flapPhase) + burst * 0.6 * Math.sin(time * 6.2 + bird.flapPhase);
  return { x, y, z, yaw, roll: -direction * 0.32, pitch: 0.06 * Math.cos(time * 0.09 + bird.phase * 2) - 0.04, flap };
}

// A vulture in a soaring pose, facing -Z with its wings along X. `wing` holds each vertex's
// signed distance along the span (0 on the body), which the shader uses to fold the wings.
export function birdGeometry() {
  const positions = [];
  const colors = [];
  const wings = [];
  const dark = [0.06, 0.05, 0.045];
  const brown = [0.12, 0.095, 0.075];
  const pale = [0.32, 0.30, 0.28];
  const head = [0.45, 0.16, 0.13];
  const beak = [0.75, 0.70, 0.60];
  const triangle = (points, color, wing = 0) => {
    for (const [px, py, pz] of points) {
      positions.push(px, py, pz);
      colors.push(...color);
      wings.push(wing ? px / 1.35 : 0);
    }
  };
  const quad = (a, b, c, d, color, wing) => {
    triangle([a, b, c], color, wing);
    triangle([a, c, d], color, wing);
  };
  // Body: a slim diamond in cross-section, from the neck to the base of the tail.
  const ring = [[0, 0.1], [0.11, 0], [0, -0.09], [-0.11, 0]];
  const body = [[-0.38, 0.55], [-0.2, 0.9], [0.15, 1], [0.32, 0.55]];
  for (let s = 0; s < body.length - 1; s++) {
    const [z0, w0] = body[s];
    const [z1, w1] = body[s + 1];
    for (let k = 0; k < 4; k++) {
      const [ax, ay] = ring[k];
      const [bx, by] = ring[(k + 1) % 4];
      quad([ax * w0, ay * w0, z0], [bx * w0, by * w0, z0], [bx * w1, by * w1, z1], [ax * w1, ay * w1, z1], brown);
    }
  }
  // Bare red head and pale hooked beak on a short neck.
  for (let k = 0; k < 4; k++) {
    const [ax, ay] = ring[k];
    const [bx, by] = ring[(k + 1) % 4];
    triangle([[ax * 0.55, ay * 0.55 + 0.01, -0.38], [bx * 0.55, by * 0.55 + 0.01, -0.38], [0, 0.0, -0.58]], head);
  }
  triangle([[-0.02, 0.01, -0.55], [0.02, 0.01, -0.55], [0, -0.02, -0.66]], beak);
  triangle([[0, 0.03, -0.55], [0.02, 0.01, -0.55], [-0.02, 0.01, -0.55]], beak);
  // Wings: broad, dark along the front, pale flight feathers along the back, with fingered tips.
  for (const side of [1, -1]) {
    const s = ([px, py, pz]) => [px * side, py, pz];
    const root = [[0.08, 0.02, -0.2], [0.08, 0.02, 0.22]];
    const mid = [[0.75, 0.04, -0.2], [0.75, 0.04, 0.24]];
    const hand = [[1.08, 0.05, -0.15], [1.08, 0.05, 0.16]];
    const ordered = (a, b, c, d, color) => (side > 0 ? quad(a, b, c, d, color, side) : quad(a, d, c, b, color, side));
    // Leading half dark, trailing half pale.
    const half = (p, q) => p.map((v, k) => (v + q[k]) / 2);
    const rootMid = half(...root);
    const midMid = half(...mid);
    const handMid = half(...hand);
    ordered(s(root[0]), s(mid[0]), s(midMid), s(rootMid), dark);
    ordered(s(rootMid), s(midMid), s(mid[1]), s(root[1]), pale);
    ordered(s(mid[0]), s(hand[0]), s(handMid), s(midMid), dark);
    ordered(s(midMid), s(handMid), s(hand[1]), s(mid[1]), pale);
    // Five primary feathers spread like fingers.
    for (let f = 0; f < 5; f++) {
      const t0 = f / 5;
      const t1 = (f + 0.75) / 5;
      const a = hand[0].map((v, k) => v + (hand[1][k] - v) * t0);
      const b = hand[0].map((v, k) => v + (hand[1][k] - v) * t1);
      const tip = [1.35 - 0.06 * Math.abs(f - 1.5), 0.06, a[2] + 0.02 + (f - 2) * 0.03];
      if (side > 0) triangle([s(a), s(tip), s(b)], dark, side);
      else triangle([s(a), s(b), s(tip)], dark, side);
    }
  }
  // A short fanned tail.
  quad([-0.08, 0.02, 0.3], [0.08, 0.02, 0.3], [0.16, 0.02, 0.62], [-0.16, 0.02, 0.62], dark);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('wing', new THREE.Float32BufferAttribute(wings, 1));
  geometry.computeVertexNormals();
  return geometry;
}

function birdMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  material.customProgramCacheKey = () => 'scavenger-bird';
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float wing;
        attribute float flap;
        // Fold the wing up about the bird's long axis, bending more towards the tip.
        vec3 foldWing(vec3 p) {
          float amount = flap * (0.7 + 0.6 * abs(wing)) * sign(wing);
          float c = cos(amount);
          float s = sin(amount);
          return vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z);
        }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        if (wing != 0.0) objectNormal = foldWing(objectNormal);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (wing != 0.0) transformed = foldWing(transformed);`);
  };
  return material;
}

export function createScavengerBirds(scene, seed, region) {
  const geometry = birdGeometry();
  const flaps = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BIRDS), 1);
  flaps.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('flap', flaps);
  const mesh = new THREE.InstancedMesh(geometry, birdMaterial(), MAX_BIRDS);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const scale = new THREE.Vector3();
  let thermals = [];
  let lastX = Infinity;
  let lastZ = Infinity;
  // The bird nearest the camera in the last update, for its cry.
  const nearest = { x: 0, y: 0, z: 0, distance: Infinity };

  return {
    mesh,
    nearest,
    // `time` in seconds; `x`, `z` the camera position.
    update(x, z, time, enabled = true) {
      mesh.visible = enabled;
      if (!enabled) {
        nearest.distance = Infinity;
        return;
      }
      if (Math.hypot(x - lastX, z - lastZ) > 100) {
        thermals = thermalsNear(x, z, seed, region);
        lastX = x;
        lastZ = z;
      }
      let count = 0;
      nearest.distance = Infinity;
      for (const thermal of thermals) {
        for (const bird of thermal.birds) {
          if (count >= MAX_BIRDS) break;
          const pose = birdPose(thermal, bird, time);
          const away = Math.hypot(pose.x - x, pose.z - z);
          if (away > VIEW_DISTANCE) continue;
          if (away < nearest.distance) Object.assign(nearest, { x: pose.x, y: pose.y, z: pose.z, distance: away });
          position.set(pose.x, pose.y, pose.z);
          rotation.setFromEuler(euler.set(pose.pitch, pose.yaw, pose.roll));
          scale.setScalar(bird.size);
          mesh.setMatrixAt(count, matrix.compose(position, rotation, scale));
          flaps.array[count] = pose.flap;
          count++;
        }
      }
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      flaps.needsUpdate = true;
    },
  };
}
