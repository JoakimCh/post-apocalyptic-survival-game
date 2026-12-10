import { useEmptyPixels } from './foreground.js?v=roadside-22';
import * as THREE from 'three';
import { HORIZON_GRID_STEP } from '../shared/terrain.js?v=roadside-22';
import { terrainDistanceFade } from './terrain-fade.js?v=roadside-22';
import { HORIZON_GEOLOGY_GLSL, HORIZON_TINT, HORIZON_TRANSITION_GLSL, geologySeed } from './terrain-transition.js?v=roadside-22';

// Two layers stand beyond the streamed terrain. The near one, on a 64 m grid, reaches 3.8 km.
// The far one, on a 256 m grid, carries the ranges' skyline out to about 15 km so the big
// summits stay in view across the basins, paling with distance.
const LAYERS = {
  near: { step: HORIZON_GRID_STEP, halfWidth: 4096, anchorStep: 512 },
  far: { step: 256, halfWidth: 16384, anchorStep: 2048 },
};
const NEAR_LIMIT = 3800;
const FAR_LIMIT = 15500;

// The horizon heights come from the terrain worker. `requestGrid` asks it for a new window.
export function createDistantTerrain(scene, horizonColor, requestGrid, deferredBackground = false, drawDistance = { value: 1e5 }, layer = 'near', seed = 0) {
  const { step: GRID_STEP, halfWidth: HALF_WIDTH, anchorStep: ANCHOR_STEP } = LAYERS[layer];
  const far = layer === 'far';
  const width = HALF_WIDTH * 2;
  const segments = width / GRID_STEP;
  const geometry = new THREE.PlaneGeometry(width, width, segments, segments).rotateX(-Math.PI / 2);
  const positions = geometry.getAttribute('position');
  positions.setUsage(THREE.DynamicDrawUsage);
  const normals = geometry.getAttribute('normal');
  normals.setUsage(THREE.DynamicDrawUsage);
  // The near layer carries the ground's own colours from the terrain worker.
  let colors = null;
  if (!far) {
    colors = new THREE.BufferAttribute(new Float32Array(positions.count * 3), 3);
    colors.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('color', colors);
  }
  // The near layer's base colour is white, so its vertex colours come through unchanged.
  const material = new THREE.MeshLambertMaterial({ color: far ? HORIZON_TINT : 0xffffff, fog: false, vertexColors: !far });
  material.onBeforeCompile = shader => {
    shader.uniforms.horizonColor = { value: horizonColor };
    shader.uniforms.drawDistance = drawDistance;
    // Inside the streamed terrain the coarse grid can bridge over valleys and rise above the real
    // ground, where it would show as a flat wall against the sky. Sink it there; it only needs to
    // appear beyond the draw distance or in a gap that has not loaded yet. The far layer likewise
    // sinks well under the near one, which covers the ground out to 3.8 km (and is drawn over it).
    // The far layer's lifted 256 m grid can stand 100 m or more above a valley floor, so it stays
    // well down until the near layer ends; otherwise it shows as a slab across the valley there.
    const limit = far ? `${NEAR_LIMIT + 400}.0` : 'drawDistance';
    const sink = far ? 300 : 60;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float drawDistance;\nvarying float horizonUp;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        horizonUp = normal.y;
        float backdropDistance = distance((modelMatrix * vec4(transformed, 1.0)).xz, cameraPosition.xz);
        float limit = ${limit};
        float transition = max(96.0, limit * 0.07);
        transformed.y -= ${sink}.0 * (1.0 - smoothstep(limit - 2.5 * transition, limit - transition, backdropDistance));`);
    shader.uniforms.horizonTint = { value: new THREE.Color(HORIZON_TINT) };
    shader.uniforms.geologySeed = { value: geologySeed(seed) };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 horizonTint;\nvarying float horizonUp;')
      .replace('#include <color_fragment>', far ? '#include <color_fragment>\n      diffuseColor.rgb = horizonGroundAt(horizonTint, horizonUp, fadePosition.xz);' : `#include <color_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, horizonGroundAt(horizonTint, horizonUp, fadePosition.xz),
        horizonColourFade(distance(fadePosition.xz, cameraPosition.xz)));`);
    terrainDistanceFade(shader, `uniform vec3 horizonColor; ${HORIZON_TRANSITION_GLSL} ${HORIZON_GEOLOGY_GLSL}`, far ? `
      if (terrainDistance < ${NEAR_LIMIT - 800}.0 || terrainDistance > ${FAR_LIMIT}.0) discard;
    ` : `
      if (terrainDistance > ${NEAR_LIMIT}.0) discard;
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', `
      float haze = max(horizonHaze(terrainDistance), smoothstep(${FAR_LIMIT - 3500}.0, ${FAR_LIMIT}.0, terrainDistance));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, horizonColor, haze);
      #include <tonemapping_fragment>
    `);
  };

  const backdrop = new THREE.Mesh(geometry, material);
  backdrop.frustumCulled = false;
  if (deferredBackground) {
    // Keep the horizon's self-occlusion, but shade only pixels the world left untouched.
    backdrop.renderOrder = far ? 92 : 90;
    // The near layer marks its pixels and the far one keeps off them. The far layer lifts each
    // point towards the highest ground near it, to keep the summits on its coarse grid, so where
    // the two overlap it would otherwise stand in front of the true ground: a wall across a
    // valley, patches stuck on a mountain face.
    useEmptyPixels(material, far ? { avoidMarked: true } : { mark: true });
  } else {
    // The far layer draws first and clears depth, so the near one covers it wherever it has ground
    // (see above), then clears depth again for the world.
    backdrop.renderOrder = far ? -95 : -90;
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
    requestGrid(requested.x - HALF_WIDTH, requested.z - HALF_WIDTH, stride, GRID_STEP, layer);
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
    receive({ left, top, heights, normals: gridNormals, colors: gridColors }) {
      waiting = false;
      // Keep the mesh at the window the heights belong to until a newer window arrives.
      backdrop.position.set(left + HALF_WIDTH, 0, top + HALF_WIDTH);
      for (let i = 0; i < heights.length; i++) positions.array[i * 3 + 1] = heights[i];
      normals.array.set(gridNormals);
      positions.needsUpdate = true;
      normals.needsUpdate = true;
      if (colors && gridColors) {
        colors.array.set(gridColors);
        colors.needsUpdate = true;
      }
      backdrop.visible = true;
      if (requested.x - HALF_WIDTH === left && requested.z - HALF_WIDTH === top) requested = null;
      else send();
    },
  };
}
