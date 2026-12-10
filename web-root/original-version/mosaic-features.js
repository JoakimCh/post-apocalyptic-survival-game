import { riversInRegion } from '../shared/river-plan.js?v=roadside-23';
import { lakeSurface, riverSurface } from '../shared/water-surfaces.js?v=roadside-23';
import * as THREE from 'three';
import { DISTRICT_SIZE, mosaicDistrictAt } from '../shared/mosaic-layout.js?v=roadside-23';
import { REGION_SIZE, regionAtWorld } from '../shared/terrain.js?v=roadside-23';
import { createWaterMaterial } from './water-material.js?v=roadside-23';

function reservoirMesh(lake, seed, material) {
  const { positions, indices } = lakeSurface(lake, seed);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

function riverMesh(river, material) {
  const { positions, indices, profiles, surfaces } = riverSurface(river);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('riverProfile', new THREE.Float32BufferAttribute(profiles, 4));
  geometry.setAttribute('riverSurface', new THREE.Float32BufferAttribute(surfaces, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

function waterfallSpray({ lip, pool, spray: scale }, clock) {
  const heading = new THREE.Vector2(pool.x - lip.x, pool.z - lip.z).normalize();
  const count = Math.ceil(36 * scale);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('phase', new THREE.Float32BufferAttribute(Array.from({ length: count }, (_, i) => i / count), 1));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      clock, heading: { value: heading }, scale: { value: scale },
      width: { value: 0.8 * (lip.leftWidth + lip.rightWidth) },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float clock;
      uniform vec2 heading;
      uniform float scale;
      uniform float width;
      attribute float phase;
      varying float opacity;
      void main() {
        float skew = fract(phase * 31.618);
        float age = fract(phase + clock / (2.8 + 2.1 * skew));
        float cross = (skew - 0.5) * (width + 18.0 * scale * age);
        vec2 drift = heading * (25.0 * scale * age) + vec2(-heading.y, heading.x) * cross;
        vec4 view = modelViewMatrix * vec4(drift.x, scale * (1.0 + (8.0 + 13.0 * skew) * age), drift.y, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(1850.0 * scale * (0.85 + 2.3 * age) / max(3.0, -view.z), 1.0, 48.0);
        opacity = 0.36 * smoothstep(0.0, 0.14, age) * (1.0 - smoothstep(0.30, 1.0, age))
          * (1.0 - smoothstep(360.0, 750.0, -view.z));
      }
    `,
    fragmentShader: `
      varying float opacity;
      void main() {
        vec2 centered = 2.0 * gl_PointCoord - 1.0;
        float edge = 1.0 - smoothstep(0.0, 1.0, dot(centered, centered));
        gl_FragColor = vec4(0.59, 0.70, 0.71, edge * edge * opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const spray = new THREE.Points(geometry, material);
  spray.position.set(pool.x, pool.level, pool.z);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 10, 0), 48);
  return spray;
}

export function createMosaicWater(scene, seed, drawDistance, horizonColor) {
  const material = createWaterMaterial(drawDistance);
  const flowClock = { value: 0 };
  const riverMaterial = createWaterMaterial(drawDistance, { flowClock, horizonColor });
  const lakes = new Map();
  // Each river's water is built when the player first comes within sight of it.
  const watercourses = new Map();
  let previous;
  return (x, z, seconds) => {
    flowClock.value = seconds;
    const range = drawDistance.value + 70;
    for (const { bounds: { left, right, top, bottom }, mesh, spray } of watercourses.values()) {
      mesh.visible = x >= left - range && x <= right + range && z >= top - range && z <= bottom + range;
      for (const effect of spray) {
        const reach = Math.min(range, effect.reach);
        const { position } = effect.mesh;
        effect.mesh.visible = (x - position.x) ** 2 + (z - position.z) ** 2 < reach ** 2;
      }
    }
    const { u, v } = regionAtWorld(x, z, seed);
    // Allow for the grid warp when testing which districts are in range.
    const reach = (drawDistance.value + 520) / REGION_SIZE;
    const left = Math.floor((u - reach) / DISTRICT_SIZE);
    const right = Math.floor((u + reach) / DISTRICT_SIZE);
    const top = Math.floor((v - reach) / DISTRICT_SIZE);
    const bottom = Math.floor((v + reach) / DISTRICT_SIZE);
    const key = `${left},${right},${top},${bottom}`;
    if (key === previous) return;
    previous = key;
    for (const river of riversInRegion(u - reach, v - reach, u + reach, v + reach, seed)) {
      if (watercourses.has(river)) continue;
      const mesh = riverMesh(river, riverMaterial);
      const spray = river.waterfalls.map(fall => ({ mesh: waterfallSpray(fall, flowClock), reach: fall.reach }));
      scene.add(mesh, ...spray.map(effect => effect.mesh));
      watercourses.set(river, { bounds: river.bounds, mesh, spray });
    }
    const wanted = new Set();
    for (let dz = top; dz <= bottom; dz++) {
      for (let dx = left; dx <= right; dx++) {
        const { lake, massif } = mosaicDistrictAt(dx, dz, seed);
        for (const water of [lake, massif?.summitLake]) {
          if (!water) continue;
          const id = `${water.cellU},${water.cellV}`;
          wanted.add(id);
          if (lakes.has(id)) continue;
          const mesh = reservoirMesh(water, seed, material);
          scene.add(mesh);
          lakes.set(id, mesh);
        }
      }
    }
    for (const [id, mesh] of lakes) {
      if (wanted.has(id)) continue;
      scene.remove(mesh);
      mesh.geometry.dispose();
      lakes.delete(id);
    }
  };
}
