import * as THREE from 'three';
import { CHUNK_SIZE } from './terrain.js?v=switchback-mountain-1';
import { tubeGeometry } from './plant-mesh.js?v=switchback-mountain-1';
import { plantShape } from './vegetation-shapes.js?v=switchback-mountain-1';
import { leafyGeometry } from './leafy-plants.js?v=switchback-mountain-1';
import { DEFAULT_OBJECT_DISTANCE } from './explorer-url.js?v=switchback-mountain-1';
import { LEAFY_TREE, SNAG } from './vegetation-data.js?v=switchback-mountain-1';

// Distant trees as flat stand-ins ("impostors"): a picture of each tree variant, rendered once
// into a small atlas, drawn on a card that turns to face the camera. They take over from the
// real trees where those fade out at the object distance (with the same dither, so the two
// cross-fade) and carry trees out to the edge of the terrain, hazed like it.

const KINDS = [SNAG, LEAFY_TREE];
const TILE = 128;
const VARIANTS = 4;

function treeGeometry(seed, kind, variant) {
  return kind === SNAG ? tubeGeometry(plantShape(seed, variant, true), 2) : leafyGeometry(seed, variant, true, 2);
}

export function createTreeImpostors(scene, renderer, seed, { objectDistance, drawDistance, horizonColor }) {
  const slots = KINDS.length * VARIANTS;
  const target = new THREE.WebGLRenderTarget(TILE * slots, TILE, {
    generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  });
  const cards = [];
  // Draw every variant from the side into its tile, unlit: the trees' own colours (vertex
  // colours for leafy trees, white for dead ones, which take their colour from the tint).
  const studio = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -50, 50);
  KINDS.forEach((kind, k) => {
    for (let variant = 0; variant < VARIANTS; variant++) {
      const geometry = treeGeometry(seed, kind, variant);
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox;
      const span = Math.max(max.x - min.x, max.z - min.z, max.y - min.y) * 1.04;
      const centerX = (min.x + max.x) / 2;
      const slot = k * VARIANTS + variant;
      cards.push({ kind, variant, slot, span, bottom: min.y, offset: centerX, mesh: null, capacity: 0 });
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: kind === LEAFY_TREE }));
      studio.clear();
      studio.add(mesh);
      Object.assign(camera, { left: centerX - span / 2, right: centerX + span / 2, top: min.y + span, bottom: min.y });
      camera.position.set(0, 0, 10);
      camera.updateProjectionMatrix();
      target.viewport.set(slot * TILE, 0, TILE, TILE);
      target.scissor.set(slot * TILE, 0, TILE, TILE);
      target.scissorTest = true;
      const previous = renderer.getRenderTarget();
      const clear = renderer.getClearColor(new THREE.Color());
      const alpha = renderer.getClearAlpha();
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(studio, camera);
      renderer.setRenderTarget(previous);
      renderer.setClearColor(clear, alpha);
      geometry.dispose();
      mesh.material.dispose();
    }
  });

  const material = new THREE.MeshStandardMaterial({ map: target.texture, alphaTest: 0.5, roughness: 1 });
  material.customProgramCacheKey = () => 'tree-impostor';
  material.onBeforeCompile = shader => {
    shader.uniforms.objectDistance = objectDistance;
    shader.uniforms.drawDistance = drawDistance;
    shader.uniforms.horizonColor = { value: horizonColor };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying float impostorDistance;
        varying float impostorSize;`)
      .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
        // Turn the card about its upright axis to face the camera.
        vec3 cardOrigin = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float cardScale = length(instanceMatrix[0].xyz);
        vec3 toCamera = cameraPosition - cardOrigin;
        toCamera.y = 0.0;
        toCamera = normalize(toCamera);
        vec3 cardRight = vec3(toCamera.z, 0.0, -toCamera.x);
        // Lit as a rounded mass: towards the camera and up.
        transformedNormal = normalize(mat3(viewMatrix) * normalize(toCamera * 0.6 + vec3(0.0, 0.8, 0.0)));`)
      .replace('#include <project_vertex>', `
        vec3 cardWorld = cardOrigin + cardRight * position.x * cardScale + vec3(0.0, position.y * cardScale, 0.0);
        vec4 mvPosition = viewMatrix * vec4(cardWorld, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        impostorDistance = distance(cardWorld.xz, cameraPosition.xz);
        impostorSize = cardScale;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float objectDistance;
        uniform float drawDistance;
        uniform vec3 horizonColor;
        varying float impostorDistance;
        varying float impostorSize;`)
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        // The opposite of the real trees' dithered fade (vegetation.js), so exactly one shows.
        float cardNoise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        float sizeFactor = smoothstep(0.8, 1.45, impostorSize);
        float smallRange = min(objectDistance, max(${DEFAULT_OBJECT_DISTANCE}.0, min(370.0, objectDistance * 0.60)));
        float range = mix(smallRange, objectDistance, sizeFactor);
        if (smoothstep(max(0.0, range - max(38.0, range * 0.14)), range, impostorDistance) <= cardNoise) discard;
        if (smoothstep(drawDistance * 0.88, drawDistance * 0.97, impostorDistance) > cardNoise) discard;`)
      .replace('#include <tonemapping_fragment>', `
        gl_FragColor.rgb = mix(gl_FragColor.rgb, horizonColor, smoothstep(1500.0, 3400.0, impostorDistance) * 0.88);
        #include <tonemapping_fragment>`);
  };

  for (const card of cards) {
    const geometry = new THREE.PlaneGeometry(card.span, card.span);
    // The tile is centred on the crown; keep the trunk on the card's axis.
    geometry.translate(card.offset, card.span / 2 + card.bottom, 0);
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, (card.slot + uv.getX(i)) / slots);
    card.geometry = geometry;
  }

  const byKey = new Map(cards.map(card => [`${card.kind}:${card.variant}`, card]));
  let anchorX;
  let anchorZ;
  let lastDistance;
  let lastCount = -1;
  let visible = false;

  return {
    // Every tree in `chunks` beyond the near tiles, as cards. Cheap to call each frame: it only
    // rebuilds when the camera tile, the object distance or the set of chunks changes.
    update(x, z, chunks, distance) {
      if (!visible) return;
      const nextX = Math.floor(x / CHUNK_SIZE) * CHUNK_SIZE;
      const nextZ = Math.floor(z / CHUNK_SIZE) * CHUNK_SIZE;
      if (nextX === anchorX && nextZ === anchorZ && distance === lastDistance && chunks.size === lastCount) return;
      anchorX = nextX;
      anchorZ = nextZ;
      lastDistance = distance;
      lastCount = chunks.size;
      const fadeStart = Math.max(0, Math.min(distance, Math.max(DEFAULT_OBJECT_DISTANCE, Math.min(370, distance * 0.6))) - 40);
      const plan = [];
      for (const card of cards) card.needed = 0;
      for (const chunk of chunks) {
        // Skip tiles wholly inside the range where the real trees still show.
        const far = Math.hypot(Math.abs(chunk.x - nextX) + 2 * CHUNK_SIZE, Math.abs(chunk.z - nextZ) + 2 * CHUNK_SIZE);
        if (far < fadeStart) continue;
        for (const entry of chunk.plants ?? []) {
          if (entry.kind !== SNAG && entry.kind !== LEAFY_TREE) continue;
          const card = byKey.get(`${entry.kind}:${entry.variant}`);
          card.needed += entry.count;
          plan.push(chunk, entry, card);
        }
      }
      for (const card of cards) {
        if (card.needed > card.capacity) {
          if (card.mesh) {
            scene.remove(card.mesh);
            card.mesh.dispose();
          }
          card.capacity = Math.max(16, 2 ** Math.ceil(Math.log2(card.needed)));
          card.mesh = new THREE.InstancedMesh(card.geometry, material, card.capacity);
          card.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          card.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(card.capacity * 3), 3);
          card.mesh.frustumCulled = false;
          scene.add(card.mesh);
        }
        if (!card.mesh) continue;
        card.mesh.count = 0;
        card.mesh.position.set(nextX, 0, nextZ);
        card.mesh.visible = card.needed > 0;
      }
      for (let p = 0; p < plan.length; p += 3) {
        const chunk = plan[p];
        const { count, matrices, colors, sizes } = plan[p + 1];
        const { mesh } = plan[p + 2];
        const target = mesh.instanceMatrix.array;
        const tint = mesh.instanceColor.array;
        for (let i = 0; i < count; i++) {
          const k = mesh.count++;
          const size = sizes[i];
          // Upright and unturned: the card faces the camera in the shader.
          target.set([size, 0, 0, 0, 0, size, 0, 0, 0, 0, size, 0,
            matrices[i * 16 + 12] + chunk.x - nextX, matrices[i * 16 + 13], matrices[i * 16 + 14] + chunk.z - nextZ, 1], k * 16);
          tint.set(colors.subarray(i * 3, i * 3 + 3), k * 3);
        }
      }
      for (const card of cards) {
        if (!card.mesh?.count) continue;
        card.mesh.instanceMatrix.needsUpdate = true;
        card.mesh.instanceColor.needsUpdate = true;
      }
    },
    setEnabled(enabled) {
      visible = enabled;
      lastCount = -1;
      for (const card of cards) if (card.mesh) card.mesh.visible = enabled && card.mesh.count > 0;
    },
  };
}
