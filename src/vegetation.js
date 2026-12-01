import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLANT_STRIDE, PLANT_VARIANTS } from './vegetation-data.js';
import { CHUNK_SIZE, randomAt } from './terrain.js?v=rock-relief-1';
import { plantShape } from './vegetation-shapes.js';
import { DEFAULT_OBJECT_DISTANCE } from './explorer-url.js?v=distance-controls-1';
import { terrainDistanceFade } from './terrain-fade.js?v=distance-controls-1';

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

const EMPTY = new Float32Array();

export function createVegetation(seed, scene) {
  const material = new THREE.MeshStandardMaterial({ roughness: 1 });
  const objectDistance = { value: DEFAULT_OBJECT_DISTANCE };
  material.onBeforeCompile = shader => {
    shader.uniforms.objectDistance = objectDistance;
    terrainDistanceFade(shader, 'uniform float objectDistance;', `
      float sizeFactor = smoothstep(0.55, 1.35, fadePosition.y);
      float smallRange = min(objectDistance, max(${DEFAULT_OBJECT_DISTANCE}.0, objectDistance * 0.60));
      float range = mix(smallRange, objectDistance, sizeFactor);
      float fade = smoothstep(max(0.0, range - 38.0), range, terrainDistance);
      if (fade > terrainNoise) discard;
    `, `vec3((modelMatrix * instanceMatrix[3]).x,
      length(instanceMatrix[0].xyz), (modelMatrix * instanceMatrix[3]).z)`);
  };
  const transform = new THREE.Object3D();
  const tint = new THREE.Color();
  const batches = Array.from({ length: 3 * PLANT_VARIANTS }, (_, index) => ({
    geometry: index < 2 * PLANT_VARIANTS
      ? branches(plantShape(seed, index % PLANT_VARIANTS, index >= PLANT_VARIANTS))
      : rockShape(seed, index % PLANT_VARIANTS),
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
      const groups = [chunk.scrub, chunk.snags, chunk.rocks ?? EMPTY];
      for (let group = 0; group < groups.length; group++) {
        const data = groups[group];
        for (let i = 0; i < data.length; i += PLANT_STRIDE) {
          visit(batches[group * PLANT_VARIANTS + data[i + 6]], chunk, data, i, group);
        }
      }
    }
  }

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

    visitPlants(({ mesh }, chunk, data, i, group) => {
      transform.position.set(chunk.x - anchorX + data[i], data[i + 1], chunk.z - anchorZ + data[i + 2]);
      transform.rotation.set(0, data[i + 3], 0);
      const size = data[i + 4];
      const tone = data[i + 5];
      transform.scale.set(size, size * (0.83 + tone * 0.38), size);
      transform.updateMatrix();
      const index = mesh.count++;
      mesh.setMatrixAt(index, transform.matrix);
      if (group === 0) tint.setRGB(0.15 + tone * 0.10, 0.16 + tone * 0.10, 0.055 + tone * 0.07);
      else if (group === 1) tint.setRGB(0.075 + tone * 0.08, 0.05 + tone * 0.06, 0.036 + tone * 0.05);
      else tint.setRGB(0.18 + tone * 0.15, 0.15 + tone * 0.14, 0.115 + tone * 0.12);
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
