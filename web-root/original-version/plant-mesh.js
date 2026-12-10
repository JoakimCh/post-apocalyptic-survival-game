import * as THREE from 'three';
import { tubeArrays } from '../shared/plant-shapes.js?v=roadside-21';

// Plants are built from branch paths; the tube rules are shared with the WebGPU build
// (shared/plant-shapes.js).
export { PLANT_LODS, pathsForLod, tubeSides, tubeTriangles } from '../shared/plant-shapes.js?v=roadside-21';

export function tubeGeometry(paths, lod = 0) {
  const { positions, normals, indices } = tubeArrays(paths, lod);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}
