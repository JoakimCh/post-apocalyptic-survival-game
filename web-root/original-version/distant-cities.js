import * as THREE from 'three';
import { useEmptyPixels } from './foreground.js?v=roadside-22';
import { buildingFinishes } from '../shared/modular-building.js?v=roadside-22';
import { masonryTints } from '../shared/masonry-tints.js?v=roadside-22';
import { shade } from './roadside-models.js?v=roadside-22';
import { farRoof } from './town-batches.js?v=roadside-22';
import { HORIZON_TRANSITION_GLSL } from './terrain-transition.js?v=roadside-22';
import { worldCities } from '../shared/world-definition.js?v=roadside-22';

// Settlements beyond the streamed terrain. A town's buildings arrive with its terrain chunks, so
// past the draw distance a city used to vanish while the hills round it stayed on the horizon.
// Here each settlement within reach keeps the same plain body-and-roof boxes the town batches show
// beyond 240 m, drawn over the distant terrain with its haze, and a site's boxes give way to the
// real buildings as soon as the chunk that holds them loads. One instanced mesh draws them all.

// Towns stay in view across the basins, paling with the far ranges; past about 9 km a town is a
// few pixels of haze. A settlement's far edge can reach past its centre.
const REACH = 9000;
const REQUEST_REACH = REACH + 700;
// Unit cube from y = 0 up, so a box scales from its base.
const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
// The coarse horizon grid can sit a little below a town shelf: run the walls down into it.
const SKIRT = 6;

export function createDistantCities(scene, { world, requestBoxes, onBoxes, hasChunk, horizonColor, drawDistance, deferredBackground }) {
  const cities = worldCities(world);
  const boxesById = new Map();
  const requested = new Set();
  let capacity = 0;
  let mesh = null;
  let signature = '';
  let lastCheck = -Infinity;

  const material = new THREE.MeshLambertMaterial();
  material.onBeforeCompile = shader => {
    shader.uniforms.horizonColor = { value: horizonColor };
    shader.uniforms.drawDistance = drawDistance;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 cityWorld;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        cityWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 cityWorld;\nuniform vec3 horizonColor;\nuniform float drawDistance;\n${HORIZON_TRANSITION_GLSL}`)
      .replace('#include <tonemapping_fragment>', `
        // The same haze as the terrain under it.
        gl_FragColor.rgb = mix(gl_FragColor.rgb, horizonColor, groundHaze(distance(cityWorld.xz, cameraPosition.xz), drawDistance));
        #include <tonemapping_fragment>`);
  };
  // Drawn with the distant terrain: in the empty pixels after the world, or before it and under its
  // depth clear, so nearer ridges of the backdrop still hide a city behind them.
  if (deferredBackground) useEmptyPixels(material);

  function makeMesh(count) {
    if (mesh) {
      scene.remove(mesh);
      mesh.dispose();
    }
    capacity = Math.max(256, 2 ** Math.ceil(Math.log2(count)));
    mesh = new THREE.InstancedMesh(cube, material, capacity);
    mesh.setColorAt(0, new THREE.Color());
    mesh.frustumCulled = false;
    mesh.renderOrder = deferredBackground ? 91 : -91;
    mesh.count = 0;
    scene.add(mesh);
  }

  onBoxes(({ id, boxes }) => {
    const prepared = boxes.map(box => {
      const wall = shade(masonryTints[box.style][box.variant].wall, 0.74);
      return { ...box, wall, roof: farRoof(buildingFinishes[box.style].roof) };
    });
    boxesById.set(id, { boxes: prepared, chunks: [...new Set(prepared.map(box => box.chunk))] });
    signature = '';
  });

  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const colour = new THREE.Color();

  function rebuild(shown) {
    const count = shown.reduce((sum, boxes) => sum + boxes.length * 2, 0);
    if (!mesh || count > capacity) makeMesh(count);
    let i = 0;
    for (const boxes of shown) {
      for (const box of boxes) {
        rotation.setFromAxisAngle(up, box.yaw);
        const base = box.y - box.foundation - SKIRT;
        position.set(box.x, base, box.z);
        scale.set(box.width, box.y + box.height - base, box.length);
        mesh.setMatrixAt(i, matrix.compose(position, rotation, scale));
        mesh.setColorAt(i++, colour.setHex(box.wall));
        position.set(box.x, box.y + box.height, box.z);
        scale.set(box.width + 0.2, 0.2, box.length + 0.2);
        mesh.setMatrixAt(i, matrix.compose(position, rotation, scale));
        mesh.setColorAt(i++, colour.setHex(box.roof));
      }
    }
    mesh.count = i;
    mesh.visible = i > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  return {
    get mesh() { return mesh; },
    // Every half second: ask for newly near settlements, and redraw when a chunk has come or gone.
    update(x, z, now) {
      if (now - lastCheck < 0.5) return;
      lastCheck = now;
      const shown = [];
      const parts = [];
      for (const city of cities) {
        const distance = Math.hypot(city.x - x, city.z - z);
        if (distance > REQUEST_REACH) continue;
        if (!requested.has(city.id)) {
          requested.add(city.id);
          requestBoxes(city.id);
        }
        const entry = boxesById.get(city.id);
        if (!entry || distance - city.shelf.edge > REACH) continue;
        const loaded = new Set(entry.chunks.filter(hasChunk));
        if (loaded.size === entry.chunks.length) continue;
        shown.push(loaded.size ? entry.boxes.filter(box => !loaded.has(box.chunk)) : entry.boxes);
        parts.push(`${city.id}:${[...loaded].join(';')}`);
      }
      const next = parts.join('|');
      if (next === signature) return;
      signature = next;
      rebuild(shown);
    },
  };
}
