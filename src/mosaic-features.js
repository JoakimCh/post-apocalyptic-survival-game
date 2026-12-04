import { riverPlans } from './river-plan.js?v=rivers-6';
import * as THREE from 'three';
import { DISTRICT_SIZE, mosaicDistrictAt } from './mosaic-layout.js?v=rivers-6';
import { REGION_SIZE, regionAtWorld, worldAtRegion } from './terrain.js?v=rivers-6';
import { createWaterMaterial } from './water-material.js?v=rivers-6';

function reservoirMesh(lake, seed, material) {
  const segments = 72;
  const center = worldAtRegion(lake.u, lake.v, seed);
  const positions = [center.x, lake.level, center.z];
  const indices = [];
  for (let i = 0; i < segments; i++) {
    const angle = i * 2 * Math.PI / segments;
    // The mesh reaches beneath the bank. Terrain occludes it at the irregular shoreline.
    const u = lake.u + 1.27 * lake.radiusU * Math.cos(angle);
    const v = lake.v + 1.27 * lake.radiusV * Math.sin(angle);
    const point = worldAtRegion(u, v, seed);
    positions.push(point.x, lake.level, point.z);
    indices.push(0, 1 + (i + 1) % segments, 1 + i);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

function riverMesh({ points }, material) {
  const positions = [];
  const indices = [];
  for (const [i, point] of points.entries()) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const scale = 1.19 * point.halfWidth / Math.hypot(dx, dz);
    // Extend under the banks and sit just below the lake meshes where they overlap.
    const y = point.level - 0.02;
    positions.push(point.x - dz * scale, y, point.z + dx * scale,
      point.x + dz * scale, y, point.z - dx * scale);
    if (i > 0) {
      const start = 2 * (i - 1);
      indices.push(start, start + 2, start + 1, start + 1, start + 2, start + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

export function createMosaicWater(scene, seed, drawDistance) {
  const material = createWaterMaterial(drawDistance);
  const lakes = new Map();
  const watercourses = riverPlans(seed).map(river => {
    const mesh = riverMesh(river, material);
    scene.add(mesh);
    return { bounds: river.bounds, mesh };
  });
  let previous;
  return (x, z) => {
    const range = drawDistance.value + 70;
    for (const { bounds: { left, right, top, bottom }, mesh } of watercourses) {
      mesh.visible = x >= left - range && x <= right + range && z >= top - range && z <= bottom + range;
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
    const wanted = new Set();
    for (let dz = top; dz <= bottom; dz++) {
      for (let dx = left; dx <= right; dx++) {
        const { lake } = mosaicDistrictAt(dx, dz, seed);
        if (!lake) continue;
        const id = `${dx},${dz}`;
        wanted.add(id);
        if (lakes.has(id)) continue;
        const mesh = reservoirMesh(lake, seed, material);
        scene.add(mesh);
        lakes.set(id, mesh);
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
