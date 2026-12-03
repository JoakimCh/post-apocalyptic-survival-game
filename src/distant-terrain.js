import { useEmptyPixels } from './foreground.js?v=switchback-mountain-1';
import * as THREE from 'three';
import { HORIZON_GRID_STEP } from './terrain.js?v=switchback-mountain-1';
import { terrainDistanceFade } from './terrain-fade.js?v=switchback-mountain-1';
import { HORIZON_TINT, HORIZON_TRANSITION_GLSL } from './terrain-transition.js?v=switchback-mountain-1';

const GRID_STEP = HORIZON_GRID_STEP;
const HALF_WIDTH = 4096;
const ANCHOR_STEP = 512;

// The horizon heights come from the terrain worker. `requestGrid` asks it for a new window.
export function createDistantTerrain(scene, horizonColor, requestGrid, deferredBackground = false, drawDistance = { value: 1e5 }) {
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
    shader.uniforms.drawDistance = drawDistance;
    // Inside the streamed terrain the coarse grid can bridge over valleys and rise above the real
    // ground, where it would show as a flat wall against the sky. Sink it there; it only needs to
    // appear beyond the draw distance or in a gap that has not loaded yet.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float drawDistance;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float backdropDistance = distance((modelMatrix * vec4(transformed, 1.0)).xz, cameraPosition.xz);
        float transition = max(96.0, drawDistance * 0.07);
        transformed.y -= 60.0 * (1.0 - smoothstep(drawDistance - 2.5 * transition, drawDistance - transition, backdropDistance));`);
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

  const stride = segments + 1;
  // Stay hidden until the first heights arrive, so the sky shows instead of a flat plane.
  backdrop.visible = false;
  let anchorX;
  let anchorZ;
  let requested = null;
  let waiting = false;

  function send() {
    if (waiting || !requested) return;
    waiting = true;
    requestGrid(requested.x - HALF_WIDTH, requested.z - HALF_WIDTH, stride);
  }

  return {
    update(worldX, worldZ) {
      const x = Math.round(worldX / ANCHOR_STEP) * ANCHOR_STEP;
      const z = Math.round(worldZ / ANCHOR_STEP) * ANCHOR_STEP;
      if (x === anchorX && z === anchorZ) return;
      anchorX = x;
      anchorZ = z;
      requested = { x, z };
      send();
    },
    receive({ left, top, heights, normals: gridNormals }) {
      waiting = false;
      // Keep the mesh at the window the heights belong to until a newer window arrives.
      backdrop.position.set(left + HALF_WIDTH, 0, top + HALF_WIDTH);
      for (let i = 0; i < heights.length; i++) positions.array[i * 3 + 1] = heights[i];
      normals.array.set(gridNormals);
      positions.needsUpdate = true;
      normals.needsUpdate = true;
      backdrop.visible = true;
      if (requested.x - HALF_WIDTH === left && requested.z - HALF_WIDTH === top) requested = null;
      else send();
    },
  };
}
