import * as THREE from 'three';
import { noise } from './terrain.js';
import { terrainDistanceFade } from './terrain-fade.js';

export function createTerrainMaterial(seed, drawDistance) {
  const size = 256;
  const color = new Uint8Array(size * size * 4);
  const relief = new Uint8Array(color.length);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sample = (frequency, salt) =>
        noise(x * frequency / size, y * frequency / size, seed ^ salt, frequency);
      const dust = sample(8, 0x32c39);
      const gravel = Math.max(0, (sample(58, 0x39dba) - 0.59) * 2.4);
      const grain = sample(128, 0x41d6f);
      const shade = 185 + dust * 44 + gravel * 26 + grain * 14;
      const bump = 54 + dust * 22 + gravel * 146 + grain * 24;
      const index = (y * size + x) * 4;
      color.set([Math.min(255, shade + 5), shade, shade - dust * 13, 255], index);
      relief.set([bump, bump, bump, 255], index);
    }
  }
  function texture(data) {
    const result = new THREE.DataTexture(data, size, size);
    result.wrapS = result.wrapT = THREE.RepeatWrapping;
    result.magFilter = THREE.LinearFilter;
    result.minFilter = THREE.LinearMipmapLinearFilter;
    result.generateMipmaps = true;
    result.needsUpdate = true;
    return result;
  }
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    map: texture(color),
    bumpMap: texture(relief),
    bumpScale: 0.12,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.drawDistance = drawDistance;
    terrainDistanceFade(shader, 'uniform float drawDistance;', `
      float fade = smoothstep(drawDistance - 96.0, drawDistance, terrainDistance);
      if (fade > terrainNoise) discard;
    `);
  };
  return material;
}
