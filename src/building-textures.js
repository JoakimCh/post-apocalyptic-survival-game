import * as THREE from 'three';
import { randomAt } from './terrain-noise.js?v=city-lighting-lab-4';

const SIZE = 128;
const PERIOD = {
  brick: [2, 1.28], concrete: [2.5, 2.5], roof: [2, 2],
  timber: [1.2, 2], flooring: [1.8, 1.8], broken: [0.8, 0.8],
};

// Shared, tileable grayscale surfaces. The building palette supplies the material color.
export function buildingTexturePixels(kind, weathered = false) {
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE;
    const row = Math.floor(y / 8);
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE;
      const grain = randomAt(x, y, 4201) - 0.5;
      const stain = Math.sin(u * 6.283 * 3 + Math.sin(v * 6.283 * 2))
        * Math.cos(v * 6.283 + Math.cos(u * 6.283 * 2));
      const fine = Math.sin((u * 4 - v * 3) * 6.283 + 0.65 * Math.cos(v * 6.283 * 7));
      let tone = 219 + 24 * grain + 12 * stain;
      if (kind === 'brick') {
        const shifted = (x + (row % 2) * 8) % SIZE;
        const brick = randomAt(Math.floor(shifted / 16), row, 1971);
        const joint = y % 8 === 0 || shifted % 16 === 0;
        const edge = y % 8 === 1 || shifted % 16 === 1;
        tone = joint ? 129 + grain * 21 : 174 + 52 * brick + 27 * grain + (edge ? 17 : 0);
        tone += fine * 7;
      } else if (kind === 'timber') {
        tone += Math.sin(u * 6.283 * 22 + v * 2 * Math.sin(v * 6.283)) * 15;
        if (x % 32 < 2) tone -= 58;
      } else if (kind === 'roof') {
        tone = 153 + 55 * grain + 18 * stain;
        if (x % 64 < 2 || y % 32 < 2) tone -= 33;
      } else if (kind === 'flooring') {
        if (x % 32 < 2 || y % 32 < 2) tone -= 47;
        tone += 7 * fine;
      } else if (kind === 'broken') {
        tone = 140 + 67 * grain + 29 * stain + 21 * fine;
      } else {
        const pock = randomAt(x, y, 3097);
        if (pock > 0.982) tone -= 70;
        if (x < 2 || y < 2) tone -= 19;
      }
      if (weathered) {
        const streak = 0.5 + 0.5 * Math.sin(u * 6.283 * 9 + 0.28 * fine);
        tone -= 32 * Math.max(0, stain) + 24 * streak * (0.6 + 0.4 * Math.cos(v * 6.283));
        if (stain > 0.38 && grain > 0.24) tone += 36;
        if (Math.abs(fine) < 0.085 && stain > 0.24) tone -= 46;
      }
      const i = (y * SIZE + x) * 4;
      pixels.fill(Math.max(0, Math.min(255, Math.round(tone))), i, i + 3);
      pixels[i + 3] = 255;
    }
  }
  return pixels;
}

export function buildingSurfaceMaterial(kind, weathered) {
  const texture = new THREE.DataTexture(buildingTexturePixels(kind, weathered), SIZE, SIZE);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  const material = new THREE.MeshLambertMaterial({ map: texture });
  const period = new THREE.Vector2(...PERIOD[kind]);
  material.onBeforeCompile = shader => {
    shader.uniforms.buildingTexturePeriod = { value: period };
    shader.vertexShader = 'uniform vec2 buildingTexturePeriod;\n' + shader.vertexShader.replace(
      '#include <uv_vertex>', `#include <uv_vertex>
      #if defined(USE_MAP) && defined(USE_INSTANCING)
        vec3 tilePosition = (instanceMatrix * vec4(position, 1.0)).xyz;
        vec3 face = abs(normal);
        vec2 tile = face.y > 0.5 ? tilePosition.xz :
          (face.x > 0.5 ? tilePosition.zy : tilePosition.xy);
        vMapUv = tile / buildingTexturePeriod;
      #endif`,
    );
  };
  return material;
}
