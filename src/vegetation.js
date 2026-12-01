import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLANT_STRIDE, PLANT_VARIANTS } from './vegetation-data.js';
import { CHUNK_SIZE } from './terrain.js';
import { plantShape } from './vegetation-shapes.js';

function branches(segments) {
  const up = new THREE.Vector3(0, 1, 0);
  const pieces = segments.map(([start, end, base, tip]) => {
    const bottom = new THREE.Vector3(...start);
    const top = new THREE.Vector3(...end);
    const direction = top.clone().sub(bottom);
    const geometry = new THREE.CylinderGeometry(tip, base, direction.length(), 5);
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, direction.normalize()));
    geometry.translate(...bottom.lerp(top, 0.5));
    return geometry;
  });
  const merged = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return merged;
}

const VEGETATION_RANGE = 160;

export function createVegetation(seed, scene) {
  const material = new THREE.MeshStandardMaterial({ roughness: 1 });
  const transform = new THREE.Object3D();
  const tint = new THREE.Color();
  const batches = Array.from({ length: 2 * PLANT_VARIANTS }, (_, index) => ({
    geometry: branches(plantShape(seed, index % PLANT_VARIANTS, index >= PLANT_VARIANTS)),
    mesh: null,
    capacity: 0,
    needed: 0,
  }));
  let selected = [];
  let previous = [];
  let anchorX;
  let anchorZ;

  function visitPlants(visit) {
    for (const chunk of selected) {
      for (const [data, base] of [[chunk.scrub, 0], [chunk.snags, PLANT_VARIANTS]]) {
        for (let i = 0; i < data.length; i += PLANT_STRIDE) {
          visit(batches[base + data[i + 6]], chunk, data, i, base !== 0);
        }
      }
    }
  }

  function update(x, z, activeChunks) {
    selected.length = 0;
    for (const chunk of activeChunks) {
      const dx = Math.max(0, chunk.x - x, x - chunk.x - CHUNK_SIZE);
      const dz = Math.max(0, chunk.z - z, z - chunk.z - CHUNK_SIZE);
      if (dx ** 2 + dz ** 2 < VEGETATION_RANGE ** 2) selected.push(chunk);
    }

    const nextX = Math.floor(x / CHUNK_SIZE) * CHUNK_SIZE;
    const nextZ = Math.floor(z / CHUNK_SIZE) * CHUNK_SIZE;
    if (nextX === anchorX && nextZ === anchorZ && selected.length === previous.length &&
        selected.every((chunk, i) => chunk === previous[i])) return;

    anchorX = nextX;
    anchorZ = nextZ;
    for (const batch of batches) batch.needed = 0;
    visitPlants(batch => { batch.needed++; });

    for (const batch of batches) {
      if (batch.needed > batch.capacity) {
        if (batch.mesh) {
          scene.remove(batch.mesh);
          batch.mesh.dispose();
        }
        batch.capacity = Math.max(8, 2 ** Math.ceil(Math.log2(batch.needed)));
        batch.mesh = new THREE.InstancedMesh(batch.geometry, material, batch.capacity);
        batch.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        scene.add(batch.mesh);
      }
      if (!batch.mesh) continue;
      batch.mesh.count = 0;
      batch.mesh.visible = batch.needed > 0;
      batch.mesh.position.set(anchorX, 0, anchorZ);
    }

    visitPlants(({ mesh }, chunk, data, i, isTree) => {
      transform.position.set(chunk.x - anchorX + data[i], data[i + 1], chunk.z - anchorZ + data[i + 2]);
      transform.rotation.set(0, data[i + 3], 0);
      const size = data[i + 4];
      const tone = data[i + 5];
      transform.scale.set(size, size * (0.83 + tone * 0.38), size);
      transform.updateMatrix();
      const index = mesh.count++;
      mesh.setMatrixAt(index, transform.matrix);
      tint.setRGB(
        isTree ? 0.075 + tone * 0.08 : 0.24 + tone * 0.11,
        isTree ? 0.05 + tone * 0.06 : 0.16 + tone * 0.11,
        isTree ? 0.036 + tone * 0.05 : 0.064 + tone * 0.08,
      );
      const firstColor = mesh.instanceColor === null;
      mesh.setColorAt(index, tint);
      if (firstColor) mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    });
    for (const { mesh } of batches) {
      if (!mesh?.count) continue;
      mesh.computeBoundingSphere();
      for (const attribute of [mesh.instanceMatrix, mesh.instanceColor]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, mesh.count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    }

    [previous, selected] = [selected, previous];
  }

  return update;
}
