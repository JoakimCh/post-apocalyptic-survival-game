import { riverPlans } from './river-plan.js?v=mosaic-merge-1';
import * as THREE from 'three';
import { DISTRICT_SIZE, mosaicDistrictAt } from './mosaic-layout.js?v=mosaic-merge-1';
import { REGION_SIZE, regionAtWorld, worldAtRegion } from './terrain.js?v=mosaic-merge-1';
import { createWaterMaterial } from './water-material.js?v=mosaic-merge-1';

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
  const profiles = [];
  const flow = [];
  const bankOverlap = 1.30;
  for (const [i, point] of points.entries()) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const scale = bankOverlap / Math.hypot(dx, dz);
    // Extend under the banks and sit just below the lake meshes where they overlap.
    const y = point.level - 0.02;
    positions.push(point.x - dz * point.leftWidth * scale, y, point.z + dx * point.leftWidth * scale,
      point.x, y, point.z,
      point.x + dz * point.rightWidth * scale, y, point.z - dx * point.rightWidth * scale);
    for (const cross of [-bankOverlap, 0, bankOverlap]) profiles.push(point.along, cross, point.depth, point.riffle);
    flow.push(point.flow, point.flow, point.flow);
    if (i > 0) {
      for (const side of [0, 1]) {
        const start = 3 * (i - 1) + side;
        indices.push(start, start + 3, start + 1, start + 1, start + 3, start + 4);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('riverProfile', new THREE.Float32BufferAttribute(profiles, 4));
  geometry.setAttribute('riverFlow', new THREE.Float32BufferAttribute(flow, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

export function createMosaicWater(scene, seed, drawDistance, horizonColor) {
  const material = createWaterMaterial(drawDistance);
  const flowClock = { value: 0 };
  const riverMaterial = createWaterMaterial(drawDistance, { flowClock, horizonColor });
  const lakes = new Map();
  const watercourses = riverPlans(seed).map(river => {
    const mesh = riverMesh(river, riverMaterial);
    scene.add(mesh);
    return { bounds: river.bounds, mesh };
  });
  let previous;
  return (x, z, seconds) => {
    flowClock.value = seconds;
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
