import * as THREE from 'three';
import { heightAt, HORIZON_GRID_STEP, horizonVertex } from './terrain.js?v=roadside-stops-1';
import { terrainDistanceFade } from './terrain-fade.js?v=distance-controls-1';
import { HORIZON_TINT, HORIZON_TRANSITION_GLSL } from './terrain-transition.js';

const GRID_STEP = HORIZON_GRID_STEP;
const HALF_WIDTH = 4096;
const ANCHOR_STEP = 512;

export function createDistantTerrain(seed, scene, horizonColor, region) {
  const width = HALF_WIDTH * 2;
  const segments = width / GRID_STEP;
  const geometry = new THREE.PlaneGeometry(width, width, segments, segments).rotateX(-Math.PI / 2);
  const positions = geometry.getAttribute('position');
  positions.setUsage(THREE.DynamicDrawUsage);
  const normals = geometry.getAttribute('normal');
  normals.setUsage(THREE.DynamicDrawUsage);
  const material = new THREE.MeshLambertMaterial({ color: HORIZON_TINT, fog: false });
  material.onBeforeCompile = shader => {
    shader.uniforms.horizonColor = { value: horizonColor };
    terrainDistanceFade(shader, `uniform vec3 horizonColor; ${HORIZON_TRANSITION_GLSL}`, `
      // The horizon haze already reaches the sky colour before the mesh ends.
      if (terrainDistance > 3800.0) discard;
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', `
      float haze = horizonHaze(terrainDistance);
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
        positions.setY(i, heightAt(x + col * GRID_STEP - HALF_WIDTH, sampleZ, seed, region));
      }
    }
    positions.needsUpdate = true;
    const stride = segments + 1;
    const left = x - HALF_WIDTH;
    const top = z - HALF_WIDTH;
    const height = (sampleX, sampleZ) => {
      const col = Math.max(0, Math.min(segments, (sampleX - left) / GRID_STEP));
      const row = Math.max(0, Math.min(segments, (sampleZ - top) / GRID_STEP));
      return positions.getY(row * stride + col);
    };
    for (let row = 0, i = 0; row <= segments; row++) {
      for (let col = 0; col <= segments; col++, i++) {
        const [, nx, ny, nz] = horizonVertex(left + col * GRID_STEP, top + row * GRID_STEP, height);
        normals.setXYZ(i, nx, ny, nz);
      }
    }
    normals.needsUpdate = true;
  };
}
