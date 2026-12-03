import * as THREE from 'three';
import { terrainDistanceFade } from './terrain-fade.js?v=switchback-mountain-1';

export function createWaterMaterial(drawDistance) {
  const water = new THREE.MeshLambertMaterial({ color: 0x4e766a });
  water.onBeforeCompile = shader => {
    shader.uniforms.drawDistance = drawDistance;
    terrainDistanceFade(shader, `
      uniform float drawDistance;
      varying vec2 waterXZ;
      float waterHash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.11369, 0.13787));
        q += dot(q, q.yzx + 19.19);
        return fract((q.x + q.y) * q.z);
      }
      float waterNoise(vec2 p) {
        vec2 cell = floor(p);
        vec2 t = fract(p);
        t = t * t * (3.0 - 2.0 * t);
        return mix(mix(waterHash(cell), waterHash(cell + vec2(1.0, 0.0)), t.x),
          mix(waterHash(cell + vec2(0.0, 1.0)), waterHash(cell + vec2(1.0, 1.0)), t.x), t.y);
      }
    `, `
      if (terrainNoise < smoothstep(drawDistance * 0.73, drawDistance, terrainDistance)) discard;
      float ripples = sin(waterXZ.y * 1.3 + sin(waterXZ.x * 0.51))
        * sin(waterXZ.x * 0.42 - waterXZ.y * 0.27);
      float glints = 1.0 - smoothstep(0.35, 2.2, fwidth(waterXZ.y));
      float tone = waterNoise(waterXZ * 0.031) + 0.45 * waterNoise(waterXZ.yx * 0.087);
      diffuseColor.rgb *= 0.94 + 0.12 * tone + 0.055 * ripples * glints;
    `);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 waterXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nwaterXZ = position.xz;');
  };
  return water;
}
