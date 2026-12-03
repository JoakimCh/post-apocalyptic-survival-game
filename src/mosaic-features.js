import * as THREE from 'three';
import { DISTRICT_SIZE, mosaicDistrictAt, reservoirAt } from './mosaic-layout.js?v=switchback-mountain-1';
import { REGION_SIZE, regionAtWorld, worldAtRegion } from './terrain.js?v=switchback-mountain-1';
import { createWaterMaterial } from './water-material.js?v=switchback-mountain-1';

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

export function createMosaicWater(scene, seed, drawDistance) {
  const material = createWaterMaterial(drawDistance);
  const lakes = new Map();
  let previous;
  return (x, z) => {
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
        const { lakeU, lakeV } = mosaicDistrictAt(dx, dz, seed);
        if (lakeU === null) continue;
        const id = `${dx},${dz}`;
        wanted.add(id);
        if (lakes.has(id)) continue;
        const mesh = reservoirMesh(reservoirAt(lakeU, lakeV, seed), seed, material);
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
