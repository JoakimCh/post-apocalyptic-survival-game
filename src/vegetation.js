import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLANT_GROUPS, PLANT_VARIANTS, plantInstances } from './vegetation-data.js?v=perf-2';
import { CHUNK_SIZE, randomAt } from './terrain.js?v=perf-2';
import { cactusShape, plantShape } from './vegetation-shapes.js?v=perf-2';
import { DEFAULT_OBJECT_DISTANCE } from './explorer-url.js?v=perf-2';
import { terrainDistanceFade } from './terrain-fade.js?v=perf-2';

function branches(segments, sides = 5) {
  const up = new THREE.Vector3(0, 1, 0);
  const pieces = segments.map(([start, end, base, tip]) => {
    const bottom = new THREE.Vector3(...start);
    const top = new THREE.Vector3(...end);
    const direction = top.clone().sub(bottom);
    const geometry = new THREE.CylinderGeometry(tip, base, direction.length(), sides);
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, direction.normalize()));
    geometry.translate(...bottom.lerp(top, 0.5));
    return geometry;
  });
  const merged = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return merged;
}

function rockShape(seed, variant) {
  const geometry = new THREE.IcosahedronGeometry(1);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    const shape = randomAt(Math.round(x * 30 + y * 90), Math.round(z * 60), seed ^ variant);
    const scale = 0.70 + 0.52 * shape;
    positions.setXYZ(i, x * scale, Math.max(-0.25, y * scale * (0.40 + variant * 0.13)), z * scale * 0.78);
  }
  geometry.computeVertexNormals();
  return geometry;
}


export function createVegetation(seed, scene) {
  const material = new THREE.MeshStandardMaterial({ roughness: 1 });
  const objectDistance = { value: DEFAULT_OBJECT_DISTANCE };
  material.onBeforeCompile = shader => {
    shader.uniforms.objectDistance = objectDistance;
    terrainDistanceFade(shader, 'uniform float objectDistance;', `
      float sizeFactor = smoothstep(0.8, 1.45, fadePosition.y);
      float smallRange = min(objectDistance, max(${DEFAULT_OBJECT_DISTANCE}.0, min(370.0, objectDistance * 0.60)));
      float range = mix(smallRange, objectDistance, sizeFactor);
      float fade = smoothstep(max(0.0, range - max(38.0, range * 0.14)), range, terrainDistance);
      if (fade > terrainNoise) discard;
    `, `vec3((modelMatrix * instanceMatrix[3]).x,
      length(instanceMatrix[0].xyz), (modelMatrix * instanceMatrix[3]).z)`);
  };
  const batches = Array.from({ length: PLANT_GROUPS * PLANT_VARIANTS }, (_, index) => {
    const group = Math.floor(index / PLANT_VARIANTS);
    const variant = index % PLANT_VARIANTS;
    const geometry = group === 2 ? rockShape(seed, variant)
      : group === 3 ? branches(cactusShape(variant), 6)
      : branches(plantShape(seed, variant, group === 1 || group === 5), group >= 4 ? 3 : 5);
    return { geometry, mesh: null, capacity: 0, needed: 0 };
  });
  let selected = [];
  let previous = [];
  let anchorX;
  let anchorZ;
  // Chunks from the worker carry ready-made instance blocks. Others (tests, older data) are converted once.
  const plantsOf = chunk => chunk.plants ??= plantInstances(chunk, chunk.coarse);

  function update(x, z, activeChunks, distance = DEFAULT_OBJECT_DISTANCE) {
    objectDistance.value = distance;
    selected.length = 0;
    for (const chunk of activeChunks) {
      const dx = Math.max(0, chunk.x - x, x - chunk.x - CHUNK_SIZE);
      const dz = Math.max(0, chunk.z - z, z - chunk.z - CHUNK_SIZE);
      if (dx ** 2 + dz ** 2 < distance ** 2) selected.push(chunk);
    }

    const nextX = Math.floor(x / CHUNK_SIZE) * CHUNK_SIZE;
    const nextZ = Math.floor(z / CHUNK_SIZE) * CHUNK_SIZE;
    if (nextX === anchorX && nextZ === anchorZ && selected.length === previous.length &&
        selected.every((chunk, i) => chunk === previous[i])) return;

    anchorX = nextX;
    anchorZ = nextZ;
    for (const batch of batches) batch.needed = 0;
    for (const chunk of selected) {
      for (const entry of plantsOf(chunk)) batches[entry.batch].needed += entry.count;
    }

    for (const batch of batches) {
      if (batch.needed > batch.capacity) {
        if (batch.mesh) {
          scene.remove(batch.mesh);
          batch.mesh.dispose();
        }
        batch.capacity = Math.max(8, 2 ** Math.ceil(Math.log2(batch.needed)));
        batch.mesh = new THREE.InstancedMesh(batch.geometry, material, batch.capacity);
        batch.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        batch.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(batch.capacity * 3), 3)
          .setUsage(THREE.DynamicDrawUsage);
        scene.add(batch.mesh);
      }
      if (!batch.mesh) continue;
      batch.mesh.count = 0;
      batch.mesh.visible = batch.needed > 0;
      batch.mesh.position.set(anchorX, 0, anchorZ);
    }

    for (const chunk of selected) {
      const offsetX = chunk.x - anchorX;
      const offsetZ = chunk.z - anchorZ;
      for (const { batch, count, matrices, colors } of plantsOf(chunk)) {
        const { mesh } = batches[batch];
        const target = mesh.instanceMatrix.array;
        const start = mesh.count;
        target.set(matrices, start * 16);
        mesh.instanceColor.array.set(colors, start * 3);
        for (let i = start * 16, end = (start + count) * 16; i < end; i += 16) {
          target[i + 12] += offsetX;
          target[i + 14] += offsetZ;
        }
        mesh.count += count;
      }
    }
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
