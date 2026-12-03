import * as THREE from 'three';
import { tubeGeometry } from './plant-mesh.js?v=switchback-mountain-1';
import { randomAt, surfaceAt, terrainAt } from './terrain.js?v=switchback-mountain-1';
import { applyLantern } from './lantern.js?v=switchback-mountain-1';

// A few tumbleweeds rolling with the wind on open, dry ground near the camera. They follow the
// same wind direction and gust fronts as the plant shader, bounce over the ground, and start
// again upwind once they have rolled out of view.

export const WIND_DIRECTION = Object.freeze({ x: 0.86, z: 0.5 });
const COUNT = 6;
const REACH = 110;

// How hard the wind blows at (x, z) at `time` (seconds): 0 calm to 1 at the height of a gust.
// Matches the gust fronts in vegetation.js.
export function gustAt(x, z, time) {
  const along = x * WIND_DIRECTION.x + z * WIND_DIRECTION.z;
  const front = (0.5 + 0.5 * Math.sin(along * 0.045 - time * 0.55)) *
    (0.65 + 0.35 * Math.sin((-0.5 * x + 0.86 * z) * 0.021 + time * 0.13));
  return front * front;
}

// A loose ball of thin, tangled stems: curling arcs across the ball between random points.
export function tumbleweedGeometry(seed = 1) {
  const paths = [];
  const direction = (u, v) => {
    const theta = u * Math.PI * 2;
    const y = v * 2 - 1;
    const ring = Math.sqrt(1 - y * y);
    return [Math.cos(theta) * ring, y, Math.sin(theta) * ring];
  };
  for (let i = 0; i < 60; i++) {
    const r = k => randomAt(i, k, seed ^ 0x7b1e);
    const a = direction(r(1), r(2));
    const b = direction(r(3), r(4));
    const points = [];
    for (let t = 0; t <= 3; t++) {
      const f = t / 3;
      const p = a.map((value, k) => value + (b[k] - value) * f);
      const length = Math.hypot(...p) || 1;
      // Out near the surface of the ball, wobbling in and out along the way.
      const radius = 0.72 + 0.26 * r(5 + t);
      points.push(p.map(value => value / length * radius));
    }
    paths.push({ points, radii: [0.014, 0.016, 0.013, 0.008], end: 'point', main: true });
  }
  const geometry = tubeGeometry(paths, 0);
  const count = geometry.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([0.36, 0.29, 0.18].map(v => v * (0.75 + 0.5 * randomAt(i, 3, seed))), i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

export function createTumbleweeds(scene, seed, region) {
  const mesh = new THREE.InstancedMesh(tumbleweedGeometry(seed),
    applyLantern(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })), COUNT);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  const weeds = Array.from({ length: COUNT }, (_, i) => ({ i, active: false, spawns: 0 }));
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const spin = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const axis = new THREE.Vector3(WIND_DIRECTION.z, 0, -WIND_DIRECTION.x);

  // Open, dry ground: no water, settlement or green patch.
  const open = (x, z) => {
    const terrain = terrainAt(x, z, seed, region);
    if (terrain.submerged || terrain.site > 0.3 || terrain.upland > 0.5) return false;
    const { rock, scrub } = surfaceAt(x, z, seed, terrain, 0.97);
    return rock < 0.3 && scrub < 0.25;
  };

  // Start a weed upwind of the camera, out to the side a little.
  function spawn(weed, cx, cz, groundAt, anywhere) {
    weed.spawns++;
    const r = k => randomAt(weed.i * 97 + k, weed.spawns, seed ^ 0x7b1f);
    for (let attempt = 0; attempt < 4; attempt++) {
      const back = anywhere ? (r(attempt) - 0.5) * 2 * REACH * 0.8 : -(55 + 40 * r(attempt));
      const side = (r(attempt + 10) - 0.5) * 140;
      const x = cx + WIND_DIRECTION.x * back + WIND_DIRECTION.z * side;
      const z = cz + WIND_DIRECTION.z * back - WIND_DIRECTION.x * side;
      if (!open(x, z)) continue;
      Object.assign(weed, { active: true, x, z, y: groundAt(x, z), vy: 0, size: 0.35 + 0.25 * r(20),
        speed: 0.8 + 0.5 * r(21), roll: new THREE.Quaternion(), wobble: r(22) * 10 });
      return;
    }
    weed.active = false;
  }

  let started = false;
  return {
    mesh,
    // `x`, `z` the camera; `delta` and `time` in seconds.
    update(x, z, delta, time, groundAt, enabled = true) {
      mesh.visible = enabled;
      if (!enabled) return;
      const step = Math.min(delta, 0.1);
      let count = 0;
      for (const weed of weeds) {
        const far = !weed.active || Math.hypot(weed.x - x, weed.z - z) > REACH;
        // Only a few spawn checks per frame, staggered by weed.
        if (far) {
          if (!started || (weed.spawns + Math.floor(time * 2)) % COUNT === weed.i) spawn(weed, x, z, groundAt, !started);
          if (!weed.active) continue;
        }
        // Rolls at a walking pace in a lull and much faster in a gust.
        const speed = weed.speed * (0.8 + 5.5 * gustAt(weed.x, weed.z, time));
        const side = Math.sin(time * 0.7 + weed.wobble) * 0.25;
        weed.x += (WIND_DIRECTION.x - WIND_DIRECTION.z * side) * speed * step;
        weed.z += (WIND_DIRECTION.z + WIND_DIRECTION.x * side) * speed * step;
        // Gravity and a bounce whenever it meets the ground fast enough.
        const ground = groundAt(weed.x, weed.z) + weed.size * 0.85;
        weed.vy -= 9.8 * step;
        weed.y += weed.vy * step;
        if (weed.y < ground) {
          weed.y = ground;
          weed.vy = speed > 2.2 ? (0.9 + 0.5 * Math.abs(Math.sin(time * 3 + weed.wobble))) * Math.min(1, speed / 6) * 2.5 : 0;
        }
        weed.roll.premultiply(spin.setFromAxisAngle(axis, -speed * step / weed.size));
        position.set(weed.x, weed.y, weed.z);
        mesh.setMatrixAt(count++, matrix.compose(position, weed.roll, scale.setScalar(weed.size)));
      }
      started = true;
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
