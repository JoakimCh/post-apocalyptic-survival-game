import * as THREE from 'three';
import { buildingSurfaceMaterial } from './building-textures.js?v=roadside-28';
import { buildingFinishes, createModularBuilding } from '../shared/modular-building.js?v=roadside-28';
import { masonryTints } from '../shared/masonry-tints.js?v=roadside-28';
import { shade } from './roadside-models.js?v=roadside-28';
import { roadsideBuildingHeight, sitePoint } from '../shared/roadside-sites.js?v=roadside-28';
import { randomAt } from '../shared/terrain-noise.js?v=roadside-28';
import { HORIZON_TRANSITION_GLSL } from './terrain-transition.js?v=roadside-28';

// The buildings of each settlement, drawn as one BatchedMesh per surface material. Each design
// (a shared pool design, or a one-off building) is stored once and drawn as a copy per lot, with
// the lot's wall tint as its instance colour. Beyond FAR_DISTANCE each building swaps to a plain
// box and roof slab in one more batch. Interiors, signs and fuel forecourts stay with the site
// models. See docs/building-performance.md.

const FAR_DISTANCE = 240;
// The roof texture darkens its colour to about 0.6: a plain far roof slab matches it at that shade.
export const farRoof = hex => shade(hex, 0.6);
const SURFACE = { floor: 'flooring', roof: 'roof', foundation: 'concrete', door: 'timber', board: 'timber', damage: 'broken' };
const cube = new THREE.BoxGeometry();
const materials = new Map();
// The far boxes take the haze of the terrain round them (set by createTownBatches).
const haze = { horizonColor: { value: new THREE.Color(0xb9c4c8) }, drawDistance: { value: 1e5 } };

function hazeFarBoxes(material) {
  material.onBeforeCompile = shader => {
    shader.uniforms.horizonColor = haze.horizonColor;
    shader.uniforms.drawDistance = haze.drawDistance;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 farWorld;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        farWorld = (modelMatrix * batchingMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 farWorld;\nuniform vec3 horizonColor;\nuniform float drawDistance;\n${HORIZON_TRANSITION_GLSL}`)
      .replace('#include <tonemapping_fragment>', `
        gl_FragColor.rgb = mix(gl_FragColor.rgb, horizonColor, groundHaze(distance(farWorld.xz, cameraPosition.xz), drawDistance));
        #include <tonemapping_fragment>`);
  };
}

// Textured materials take colours per vertex (baked into the design) times per instance (the tint).
function materialFor(key) {
  if (!materials.has(key)) {
    const material = key === 'boxes' || key === 'far' ? new THREE.MeshLambertMaterial()
      : buildingSurfaceMaterial(key.replace('-worn', ''), key.endsWith('-worn'));
    material.vertexColors = key !== 'far';
    if (key === 'far') hazeFarBoxes(material);
    materials.set(key, material);
  }
  return materials.get(key);
}

// A design's boxes, centred on its footprint with the floor at y = 0, grouped by material. Walls
// are baked white (accents keep their contrast to the wall) so each copy takes its own tint.
function designBoxes(building) {
  const { width, length, modular } = building;
  const parts = createModularBuilding({ type: building.type, width, length, foundation: building.foundation,
    storeys: building.storeys, seed: Math.floor(building.detail * 1e6), ...modular });
  const style = modular.style;
  const tint = masonryTints[style][0];
  const wall = new THREE.Color(tint.wall);
  const accent = new THREE.Color(tint.accent);
  const palette = { ...buildingFinishes[style], wall: 0xffffff,
    accent: new THREE.Color(Math.min(1, accent.r / wall.r), Math.min(1, accent.g / wall.g), Math.min(1, accent.b / wall.b)).getHex() };
  const variantSeed = Math.floor(building.detail * 0x7fffffff);
  const top = roadsideBuildingHeight(building);
  const byKey = new Map();
  for (const part of parts) {
    if (!part.visible || part.interior) continue;
    const isWall = part.finish === 'wall' || part.finish === 'accent';
    const kind = isWall ? style : SURFACE[part.finish];
    const x = part.x - width / 2;
    const z = part.z - length / 2;
    const worn = isWall && randomAt(Math.round(x * 10 + part.y * 23), Math.round(z * 10), variantSeed) < (modular.damaged ? 0.64 : 0.32);
    const key = kind ? kind + (worn ? '-worn' : '') : 'boxes';
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push({ x, y: part.y, z, w: part.width, h: part.height, d: part.length, pitch: part.pitch ?? 0,
      color: palette[part.finish] ?? 0x8a8478 });
  }
  return { byKey, top };
}

// Boxes baked into one indexed geometry, with colours and the wall span (for the grime) per vertex.
const boxMatrix = new THREE.Matrix4();
const rotation = new THREE.Quaternion();
const euler = new THREE.Euler();
const offset = new THREE.Vector3();
const scale = new THREE.Vector3();
function bake(boxes, top) {
  const pos = cube.attributes.position.array;
  const nor = cube.attributes.normal.array;
  const uv = cube.attributes.uv.array;
  const idx = cube.index.array;
  const n = boxes.length;
  const position = new Float32Array(n * 72);
  const normal = new Float32Array(n * 72);
  const uvs = new Float32Array(n * 48);
  const color = new Float32Array(n * 72);
  const span = new Float32Array(n * 48);
  const index = new Uint32Array(n * 36);
  const v = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  const tint = new THREE.Color();
  boxes.forEach((box, b) => {
    boxMatrix.compose(offset.set(box.x, box.y, box.z), rotation.setFromEuler(euler.set(box.pitch, 0, 0)), scale.set(box.w, box.h, box.d));
    normalMatrix.getNormalMatrix(boxMatrix);
    tint.setHex(box.color);
    for (let i = 0; i < 24; i++) {
      v.fromArray(pos, i * 3).applyMatrix4(boxMatrix).toArray(position, b * 72 + i * 3);
      v.fromArray(nor, i * 3).applyMatrix3(normalMatrix).normalize().toArray(normal, b * 72 + i * 3);
      tint.toArray(color, b * 72 + i * 3);
      span[b * 48 + i * 2 + 1] = top;
    }
    uvs.set(uv, b * 48);
    for (let i = 0; i < 36; i++) index[b * 36 + i] = idx[i] + b * 24;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geometry.setAttribute('buildingSpan', new THREE.BufferAttribute(span, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

// A BatchedMesh that grows as designs and copies arrive.
function growingBatch(key, parent) {
  const mesh = new THREE.BatchedMesh(64, 8192, 12288, materialFor(key));
  // Each copy is culled on its own; the batch's own bounds would go stale as towns stream in.
  mesh.frustumCulled = false;
  parent.add(mesh);
  let active = 0;
  return {
    mesh,
    addGeometry(geometry) {
      const vertices = geometry.attributes.position.count;
      const indices = geometry.index.count;
      if (mesh.unusedVertexCount < vertices || mesh.unusedIndexCount < indices) {
        const used = mesh.geometry.attributes.position?.count ?? 0;
        const usedIndices = mesh.geometry.index?.count ?? 0;
        mesh.setGeometrySize(Math.max(used * 2, used + vertices * 2), Math.max(usedIndices * 2, usedIndices + indices * 2));
      }
      return mesh.addGeometry(geometry);
    },
    addInstance(geometryId, matrix, color) {
      if (active >= mesh.maxInstanceCount) mesh.setInstanceCount(mesh.maxInstanceCount * 2);
      active++;
      const id = mesh.addInstance(geometryId);
      mesh.setMatrixAt(id, matrix);
      if (color !== undefined) mesh.setColorAt(id, color);
      return id;
    },
    deleteInstance(id) {
      active--;
      mesh.deleteInstance(id);
    },
    dispose() {
      parent.remove(mesh);
      mesh.dispose();
    },
  };
}

export function createTownBatches(parent, { horizonColor, drawDistance } = {}) {
  if (horizonColor) haze.horizonColor.value = horizonColor;
  if (drawDistance) haze.drawDistance = drawDistance;
  const towns = new Map();
  const matrix = new THREE.Matrix4();
  const lift = new THREE.Matrix4();
  const color = new THREE.Color();
  const white = new THREE.Color(0xffffff);

  function townFor(id) {
    if (!towns.has(id)) {
      const group = new THREE.Group();
      parent.add(group);
      towns.set(id, { group, batches: new Map(), designs: new Map(), buildings: new Set(), farGeometry: null });
    }
    return towns.get(id);
  }
  const batchFor = (town, key) => {
    if (!town.batches.has(key)) {
      town.batches.set(key, growingBatch(key, town.group));
      // The foreground marks its materials for the stencil as objects arrive; these arrive late.
      parent.prepare?.(materialFor(key));
    }
    return town.batches.get(key);
  };

  function designFor(town, building) {
    if (!town.designs.has(building.design)) {
      const { byKey, top } = designBoxes(building);
      const parts = [];
      for (const [key, boxes] of byKey) {
        const geometry = bake(boxes, top);
        parts.push({ key, geometryId: batchFor(town, key).addGeometry(geometry) });
        geometry.dispose();
      }
      town.designs.set(building.design, parts);
    }
    return town.designs.get(building.design);
  }

  return {
    // Adds a town site's buildings; returns a handle for `remove`.
    add(site) {
      const town = townFor(site.town);
      if (town.farGeometry === null) town.farGeometry = batchFor(town, 'far').addGeometry(cube);
      const far = batchFor(town, 'far');
      const handle = { town: site.town, buildings: [] };
      for (const building of site.buildings) {
        const centre = sitePoint(site, building.along, building.depth);
        matrix.makeRotationY(site.yaw).setPosition(centre.x, building.y, centre.z);
        const style = building.modular.style;
        const tint = color.setHex(masonryTints[style][building.variant].wall);
        const near = designFor(town, building).map(({ key, geometryId }) => {
          const batch = batchFor(town, key);
          const kind = key.replace('-worn', '');
          return [batch, batch.addInstance(geometryId, matrix, kind === style ? tint : white)];
        });
        // The far body and roof slab: unit cubes scaled to the building.
        const height = roadsideBuildingHeight(building);
        const body = matrix.clone().multiply(lift.compose(offset.set(0, (height - building.foundation) / 2, 0),
          rotation.identity(), scale.set(building.width, height + building.foundation, building.length)));
        const roof = matrix.clone().multiply(lift.compose(offset.set(0, height + 0.1, 0),
          rotation.identity(), scale.set(building.width + 0.2, 0.2, building.length + 0.2)));
        const palette = buildingFinishes[style];
        const shells = [far.addInstance(town.farGeometry, body, color.setHex(shade(masonryTints[style][building.variant].wall, 0.74))),
          far.addInstance(town.farGeometry, roof, color.setHex(farRoof(palette.roof)))];
        for (const id of shells) far.mesh.setVisibleAt(id, false);
        const entry = { x: centre.x, z: centre.z, near, shells, close: true };
        town.buildings.add(entry);
        handle.buildings.push(entry);
      }
      return handle;
    },

    remove(handle) {
      const town = towns.get(handle.town);
      if (!town) return;
      const far = town.batches.get('far');
      for (const entry of handle.buildings) {
        for (const [batch, id] of entry.near) batch.deleteInstance(id);
        for (const id of entry.shells) far.deleteInstance(id);
        town.buildings.delete(entry);
      }
      // The last site of a settlement gone: free all its designs.
      if (!town.buildings.size) {
        for (const batch of town.batches.values()) batch.dispose();
        parent.remove(town.group);
        towns.delete(handle.town);
      }
    },

    // Each building swaps between its detailed copy and its far boxes on its own.
    update(position) {
      for (const town of towns.values()) {
        const far = town.batches.get('far');
        for (const entry of town.buildings) {
          const close = (entry.x - position.x) ** 2 + (entry.z - position.z) ** 2 < FAR_DISTANCE ** 2;
          if (close === entry.close) continue;
          entry.close = close;
          for (const [batch, id] of entry.near) batch.mesh.setVisibleAt(id, close);
          for (const id of entry.shells) far.mesh.setVisibleAt(id, !close);
        }
      }
    },
  };
}
