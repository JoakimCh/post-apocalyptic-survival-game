import * as THREE from 'three';
import { heightAt } from './terrain.js?v=rock-relief-1';
import { terrainDistanceFade } from './terrain-fade.js?v=distance-controls-1';

const GRID_STEP = 64;
const HALF_WIDTH = 4096;
const ANCHOR_STEP = 512;

export function createDistantTerrain(seed, scene, horizonColor) {
  const width = HALF_WIDTH * 2;
  const segments = width / GRID_STEP;
  const geometry = new THREE.PlaneGeometry(width, width, segments, segments).rotateX(-Math.PI / 2);
  const positions = geometry.getAttribute('position');
  positions.setUsage(THREE.DynamicDrawUsage);
  const material = new THREE.MeshStandardMaterial({ color: 0x78614d, roughness: 1, fog: false });
  material.onBeforeCompile = shader => {
    shader.uniforms.horizonColor = { value: horizonColor };
    terrainDistanceFade(shader, 'uniform vec3 horizonColor;', `
      float edge = smoothstep(3250.0, 3800.0, terrainDistance);
      if (edge > terrainNoise) discard;
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', `
      float haze = mix(0.18, 1.0, smoothstep(600.0, 3400.0, terrainDistance));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, horizonColor, haze);
      #include <tonemapping_fragment>
    `);
  };

  const backdrop = new THREE.Mesh(geometry, material);
  backdrop.renderOrder = -90;
  backdrop.frustumCulled = false;
  // Let the coarse terrain occlude itself, then give detailed chunks their own depth layer.
  backdrop.onAfterRender = renderer => renderer.clearDepth();
  scene.add(backdrop);

  let anchorX;
  let anchorZ;
  return (worldX, worldZ) => {
    const x = Math.round(worldX / ANCHOR_STEP) * ANCHOR_STEP;
    const z = Math.round(worldZ / ANCHOR_STEP) * ANCHOR_STEP;
    if (x === anchorX && z === anchorZ) return;
    anchorX = x;
    anchorZ = z;
    backdrop.position.set(x, 0, z);

    for (let row = 0, i = 0; row <= segments; row++) {
      const sampleZ = z + row * GRID_STEP - HALF_WIDTH;
      for (let col = 0; col <= segments; col++, i++) {
        positions.setY(i, heightAt(x + col * GRID_STEP - HALF_WIDTH, sampleZ, seed));
      }
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
  };
}
