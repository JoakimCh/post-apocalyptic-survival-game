import { createHorizonGrid } from './horizon-grid.js?v=terrain-render-1';
import { useEmptyPixels } from './foreground.js?v=terrain-render-1';
import * as THREE from 'three';
import { heightAt, HORIZON_GRID_STEP } from './terrain.js?v=mosaic-map-1';
import { terrainDistanceFade } from './terrain-fade.js?v=distance-controls-1';
import { HORIZON_TINT, HORIZON_TRANSITION_GLSL } from './terrain-transition.js';

const GRID_STEP = HORIZON_GRID_STEP;
const HALF_WIDTH = 4096;
const ANCHOR_STEP = 512;

export function createDistantTerrain(seed, scene, horizonColor, region, deferredBackground = false) {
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
  backdrop.frustumCulled = false;
  if (deferredBackground) {
    // Keep the horizon's self-occlusion, but shade only pixels the world left untouched.
    backdrop.renderOrder = 90;
    useEmptyPixels(material);
  } else {
    backdrop.renderOrder = -90;
    backdrop.onAfterRender = renderer => renderer.clearDepth();
  }
  scene.add(backdrop);

  const updateGrid = createHorizonGrid(segments + 1, (x, z) => heightAt(x, z, seed, region));
  const setHeight = positions.setY.bind(positions);
  const setNormal = normals.setXYZ.bind(normals);
  let anchorX;
  let anchorZ;
  return (worldX, worldZ) => {
    const x = Math.round(worldX / ANCHOR_STEP) * ANCHOR_STEP;
    const z = Math.round(worldZ / ANCHOR_STEP) * ANCHOR_STEP;
    if (x === anchorX && z === anchorZ) return;
    anchorX = x;
    anchorZ = z;
    backdrop.position.set(x, 0, z);

    updateGrid(x - HALF_WIDTH, z - HALF_WIDTH, setHeight, setNormal);
    positions.needsUpdate = true;
    normals.needsUpdate = true;
  };
}
