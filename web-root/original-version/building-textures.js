import * as THREE from 'three';
import { randomAt } from '../shared/terrain-noise.js?v=roadside-16';

const SIZE = 128;
const PERIOD = {
  brick: [2, 1.28], concrete: [2.5, 2.5], roof: [2, 2],
  timber: [1.2, 2], flooring: [1.8, 1.8], broken: [0.8, 0.8], adobe: [3, 3],
};

const smooth = t => t * t * (3 - 2 * t);

// Tileable value noise with separate cell counts across and down, so streaks can be long and thin.
function noise(x, y, cellsX, cellsY, salt) {
  const gx = x / SIZE * cellsX;
  const gy = y / SIZE * cellsY;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const tx = smooth(gx - ix);
  const ty = smooth(gy - iy);
  const at = (cx, cy) => randomAt(((cx % cellsX) + cellsX) % cellsX, ((cy % cellsY) + cellsY) % cellsY, salt);
  const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * tx;
  const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * tx;
  return top + (bottom - top) * ty;
}

// A few octaves of smooth noise, centred on zero. Replaces per-pixel random grain, which shimmers.
function mottle(x, y, cells, salt) {
  return (noise(x, y, cells, cells, salt) + 0.5 * noise(x, y, cells * 2, cells * 2, salt + 1) +
    0.25 * noise(x, y, cells * 4, cells * 4, salt + 2)) / 1.75 - 0.5;
}

// Shared, tileable grayscale surfaces. The building palette supplies the material color.
export function buildingTexturePixels(kind, weathered = false) {
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    const row = Math.floor(y / 8);
    for (let x = 0; x < SIZE; x++) {
      const grain = mottle(x, y, 16, 4201);
      const blotch = mottle(x, y, 4, 4301);
      let tone = 219 + 30 * grain + 18 * blotch;
      if (kind === 'brick') {
        const shifted = (x + (row % 2) * 8) % SIZE;
        const brick = randomAt(Math.floor(shifted / 16), row, 1971);
        const joint = y % 8 === 0 || shifted % 16 === 0;
        const edge = y % 8 === 1 || shifted % 16 === 1;
        tone = joint ? 132 + grain * 30 : 176 + 50 * brick + 22 * grain + 12 * blotch + (edge ? 14 : 0);
        // An occasional chipped or missing brick.
        if (!joint && randomAt(Math.floor(shifted / 16), row, 2203) > 0.988) tone = 150 + 26 * grain;
      } else if (kind === 'adobe') {
        // Hand-smoothed earth plaster: broad uneven patches, fine grit, a few hairline cracks,
        // and patches where it has fallen away to show the mud bricks beneath.
        tone = 212 + 18 * grain + 18 * blotch + 22 * (noise(x, y, 2, 3, 4701) - 0.5) + 10 * (noise(x, y, 6, 6, 4711) - 0.5);
        const crack = Math.abs(noise(x, y, 5, 5, 4801) - 0.5);
        if (crack < 0.012 && noise(x, y, 2, 2, 4811) > 0.55) tone -= 46;
        if (noise(x, y, 3, 3, 4901) > 0.72) {
          const row = Math.floor(y / 12);
          const joint = y % 12 === 0 || (x + (row % 2) * 16) % 32 === 0;
          tone = joint ? 150 + 20 * grain : 182 + 24 * grain;
        }
      } else if (kind === 'timber') {
        tone += Math.sin(x / SIZE * 6.283 * 22 + 2 * noise(x, y, 4, 2, 4401)) * 13;
        if (x % 32 < 2) tone -= 58;
      } else if (kind === 'roof') {
        tone = 153 + 50 * grain + 24 * blotch;
        if (x % 64 < 2 || y % 32 < 2) tone -= 33;
      } else if (kind === 'flooring') {
        if (x % 32 < 2 || y % 32 < 2) tone -= 47;
        tone += 10 * blotch;
      } else if (kind === 'broken') {
        tone = 140 + 70 * grain + 30 * blotch;
      } else {
        // Cast concrete: faint formwork joints every metre and a grid of filled tie holes.
        tone = 214 + 26 * grain + 22 * blotch;
        if (y % 51 < 1) tone -= 16;
        const tieX = x % 64 - 32;
        const tieY = y % 64 - 25;
        if (tieX * tieX + tieY * tieY < 5) tone -= 34;
        if (randomAt(x, y, 3097) > 0.992) tone -= 40;
      }
      if (weathered) {
        // Rain streaks: long, thin and uneven, darker towards the bottom of each run.
        const streak = noise(x, y, 24, 2, 4501);
        const run = noise(x, y, 6, 3, 4601);
        tone -= 46 * Math.max(0, streak - 0.48) * (0.5 + run);
        tone -= 20 * Math.max(0, blotch);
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
    // Tile the texture by position: from the instance matrix, the batching matrix (after
    // batching_vertex, which defines it), or the baked vertex position of merged geometry.
    shader.vertexShader = 'uniform vec2 buildingTexturePeriod;\nattribute vec2 buildingSpan;\nvarying vec3 buildingGrime;\n' +
      shader.vertexShader.replace('#include <batching_vertex>', `#include <batching_vertex>
      buildingGrime = vec3(1e3, 1e3, 0.0);
      #ifdef USE_MAP
        #if defined(USE_INSTANCING)
          vec3 tilePosition = (instanceMatrix * vec4(position, 1.0)).xyz;
          vec3 face = abs(normal);
          float grimeY = tilePosition.y;
        #elif defined(USE_BATCHING)
          // A batched building may be turned, so pick the tiling plane by its turned normal. Its
          // copies stand at different heights, so its span is measured in its own frame.
          vec3 tilePosition = (batchingMatrix * vec4(position, 1.0)).xyz;
          vec3 face = abs(mat3(batchingMatrix) * normal);
          float grimeY = position.y;
        #else
          vec3 tilePosition = position;
          vec3 face = abs(normal);
          float grimeY = tilePosition.y;
        #endif
        vec2 tile = face.y > 0.5 ? tilePosition.xz :
          (face.x > 0.5 ? tilePosition.zy : tilePosition.xy);
        vMapUv = tile / buildingTexturePeriod;
        // Height above the building's base and below its roof, on vertical faces only.
        buildingGrime = vec3(grimeY - buildingSpan.x, buildingSpan.y - grimeY, 1.0 - step(0.5, face.y));
      #endif`);
    shader.fragmentShader = 'varying vec3 buildingGrime;\n' + shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      // Splashed dirt along the foot of walls and a damp stain under the roof edge.
      float grime = mix(0.72, 1.0, smoothstep(0.0, 1.3, buildingGrime.x)) *
        mix(0.86, 1.0, smoothstep(0.05, 0.75, buildingGrime.y));
      diffuseColor.rgb *= mix(1.0, grime, buildingGrime.z);`);
  };
  return material;
}
