import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FAR_PLANT_GROUP, PLANT_GROUPS, PLANT_VARIANTS, plantFadeRange, plantInstances } from './vegetation-data.js?v=perf-5';
import { CHUNK_SIZE, randomAt } from './terrain.js?v=perf-5';
import { cactusShape, plantShape } from './vegetation-shapes.js?v=perf-5';
import { DEFAULT_OBJECT_DISTANCE } from './explorer-url.js?v=perf-5';
import { terrainDistanceFade } from './terrain-fade.js?v=perf-5';

// Beyond this distance from the camera's chunk, plants use the simplified far shapes.
export const FAR_PLANT_DISTANCE = 300;

function branches(segments, sides = 5, openEnded = false) {
  const up = new THREE.Vector3(0, 1, 0);
  const pieces = segments.map(([start, end, base, tip]) => {
    const bottom = new THREE.Vector3(...start);
    const top = new THREE.Vector3(...end);
    const direction = top.clone().sub(bottom);
    const geometry = new THREE.CylinderGeometry(tip, base, direction.length(), sides, 1, openEnded);
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, direction.normalize()));
    geometry.translate(...bottom.lerp(top, 0.5));
    return geometry;
  });
  const merged = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return merged;
}

// Far plants keep their main stems and limbs as open three-sided tubes. Twigs under a few
// centimetres are below a pixel at that distance.
function farBranches(segments, minRadius) {
  return branches(segments.filter(([, , base]) => base >= minRadius), 3, true);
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
      : group === 6 ? farBranches(cactusShape(variant), 0)
      : group === 4 ? farBranches(plantShape(seed, variant, false), 0.02)
      : group === 5 ? farBranches(plantShape(seed, variant, true), 0.04)
      : branches(plantShape(seed, variant, group === 1), 5);
    return { geometry, mesh: null, capacity: 0, needed: 0 };
  });
  let selected = [];
  let previous = [];
  let anchorX;
  let anchorZ;
  let previousDistance;
  const plan = [];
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
    if (nextX === anchorX && nextZ === anchorZ && distance === previousDistance && selected.length === previous.length &&
        selected.every((chunk, i) => chunk === previous[i])) return;

    anchorX = nextX;
    anchorZ = nextZ;
    previousDistance = distance;
    // Plan each chunk once: which batch each block goes to and how many of its plants can still be seen.
    plan.length = 0;
    for (const batch of batches) batch.needed = 0;
    for (const chunk of selected) {
      // The camera can be anywhere in the anchor tile, so measure from the nearest point of that tile.
      const gapX = Math.max(0, Math.abs(chunk.x - anchorX) - CHUNK_SIZE);
      const gapZ = Math.max(0, Math.abs(chunk.z - anchorZ) - CHUNK_SIZE);
      const near = Math.hypot(gapX, gapZ);
      const far = near >= FAR_PLANT_DISTANCE;
      for (const entry of plantsOf(chunk)) {
        // Plants are sorted largest first. The shader discards every plant past its fade range,
        // so leave those out instead of transforming their triangles.
        let count = 0;
        while (count < entry.count && plantFadeRange(entry.sizes[count], distance, DEFAULT_OBJECT_DISTANCE) > near) count++;
        if (!count) continue;
        const group = Math.floor(entry.batch / PLANT_VARIANTS);
        const batch = far && group < 4
          ? FAR_PLANT_GROUP[group] * PLANT_VARIANTS + entry.batch % PLANT_VARIANTS : entry.batch;
        batches[batch].needed += count;
        plan.push(chunk, entry, batch, count);
      }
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

    for (let p = 0; p < plan.length; p += 4) {
      const chunk = plan[p];
      const { matrices, colors } = plan[p + 1];
      const { mesh } = batches[plan[p + 2]];
      const count = plan[p + 3];
      const offsetX = chunk.x - anchorX;
      const offsetZ = chunk.z - anchorZ;
      const target = mesh.instanceMatrix.array;
      const start = mesh.count;
      target.set(count * 16 === matrices.length ? matrices : matrices.subarray(0, count * 16), start * 16);
      mesh.instanceColor.array.set(count * 3 === colors.length ? colors : colors.subarray(0, count * 3), start * 3);
      for (let i = start * 16, end = (start + count) * 16; i < end; i += 16) {
        target[i + 12] += offsetX;
        target[i + 14] += offsetZ;
      }
      mesh.count += count;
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
