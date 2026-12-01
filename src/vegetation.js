import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLANT_STRIDE } from './vegetation-data.js';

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

export function createVegetation() {
  const scrubSegments = [];
  for (let i = 0; i < 8; i++) {
    const angle = i * 2.39996;
    const spread = 0.25 + 0.11 * (i % 4);
    const x = Math.cos(angle) * spread;
    const z = Math.sin(angle) * spread;
    const height = 0.37 + 0.1 * (i % 5);
    const fork = [x * 0.48, height * 0.54, z * 0.48];
    scrubSegments.push([[0, 0, 0], fork, 0.037, 0.021],
      [fork, [x, height, z], 0.021, 0.003],
      [fork, [x - z * 0.4, height * 0.88, z + x * 0.4], 0.014, 0.002]);
  }
  const scrubGeometry = branches(scrubSegments);
  const snagGeometry = branches([
    [[0, 0, 0], [0.16, 1.9, 0.05], 0.25, 0.15],
    [[0.16, 1.9, 0.05], [-0.16, 3.7, 0.24], 0.15, 0.08],
    [[-0.16, 3.7, 0.24], [0.12, 4.5, 0.32], 0.08, 0.045],
    [[0.1, 1.8, 0.05], [0.98, 2.66, -0.27], 0.11, 0.053],
    [[0.98, 2.66, -0.27], [1.46, 3.6, -0.52], 0.053, 0.014],
    [[0.04, 2.57, 0.12], [-0.77, 3.07, -0.08], 0.095, 0.044],
    [[-0.77, 3.07, -0.08], [-1.14, 3.29, -0.25], 0.044, 0.021],
    [[-0.04, 3.21, 0.19], [-0.25, 3.9, 0.92], 0.077, 0.027],
  ]);
  const material = new THREE.MeshStandardMaterial({ roughness: 1 });
  const transform = new THREE.Object3D();
  const tint = new THREE.Color();

  function instances(data, geometry, isTree) {
    const mesh = new THREE.InstancedMesh(geometry, material, data.length / PLANT_STRIDE);
    for (let i = 0, offset = 0; offset < data.length; i++, offset += PLANT_STRIDE) {
      const [x, y, z, yaw, size, tone] = data.subarray(offset, offset + PLANT_STRIDE);
      transform.position.set(x, y, z);
      transform.rotation.set(0, yaw, 0);
      transform.scale.set(size, size * (0.83 + tone * 0.38), size);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
      tint.setRGB(
        isTree ? 0.075 + tone * 0.08 : 0.24 + tone * 0.11,
        isTree ? 0.05 + tone * 0.06 : 0.16 + tone * 0.11,
        isTree ? 0.036 + tone * 0.05 : 0.064 + tone * 0.08,
      );
      mesh.setColorAt(i, tint);
    }
    return mesh;
  }

  return (scrub, snags) => {
    const group = new THREE.Group();
    if (scrub.length) group.add(instances(scrub, scrubGeometry, false));
    if (snags.length) group.add(instances(snags, snagGeometry, true));
    return group;
  };
}
