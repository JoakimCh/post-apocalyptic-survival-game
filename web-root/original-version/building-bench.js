import * as THREE from 'three';
import { buildingSurfaceMaterial } from './building-textures.js?v=roadside-26';
import { buildingFinishes, createModularBuilding, modularStoreyHeights, STOREY_HEIGHT } from '../shared/modular-building.js?v=roadside-26';
import { randomAt } from '../shared/terrain-noise.js?v=roadside-26';

// A standalone benchmark for drawing a town of modular buildings on flat ground, with no world.
// The same buildings are drawn in several ways and the camera flies one fixed route for each:
// down a street, over the roofs, and from far out. See docs/city-plan.md (step 6).

const params = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const CHUNK = 128;
const LOD_DISTANCE = 240;
// A city's buildings: unique, from a pool of shared designs, or assembled from storey modules.
const POOL_SMALL = 16;
const POOL_LARGE = 48;
const WALL_KEYS = new Set(['brick', 'concrete', 'timber'].flatMap(kind => [kind, kind + '-worn']));

// Roughly a town's mix (shared/city-lots.js).
const TYPES = {
  house: { width: [8, 11], length: [8, 10], weight: 0.3 },
  shop: { width: [9, 14], length: [12, 16], weight: 0.15 },
  apartments: { width: [20, 26], length: [13, 16], weight: 0.15 },
  diner: { width: [14, 17], length: [10, 12], weight: 0.08 },
  motel: { width: [21, 25], length: [10, 12], weight: 0.06 },
  fuel: { width: [11, 13], length: [9, 10], weight: 0.06 },
  works: { width: [24, 30], length: [15, 18], weight: 0.05 },
  warehouse: { width: [22, 30], length: [18, 24], weight: 0.07 },
  church: { width: [14, 18], length: [11, 14], weight: 0.03 },
  school: { width: [30, 38], length: [12, 14], weight: 0.05 },
};
const TIMBER_TYPES = new Set(['house', 'shop', 'church', 'diner', 'motel']);
const TINTS = {
  brick: [0xa26650, 0xc2a27a, 0x815948, 0xb3856e].map((wall, i) => ({ wall, accent: [0xb77d61, 0xd0b488, 0xa17258, 0xc49779][i] })),
  concrete: [0xa49a88, 0x9c9e95, 0xb6ac96, 0x8a918d].map((wall, i) => ({ wall, accent: [0xb7ab97, 0xb3b4a8, 0xc8bea6, 0xa0a5a0][i] })),
  timber: [0xb9b2a0, 0x9aa58e, 0xb89f72, 0x8c7a66].map((wall, i) => ({ wall, accent: [0xa59a82, 0xc7c0aa, 0xcbbf9f, 0xb3a68c][i] })),
};
const KIND = { floor: 'flooring', roof: 'roof', foundation: 'concrete', door: 'timber', board: 'timber', damage: 'broken' };

// Each way of drawing the town. `city` picks how its buildings are made: `unique` (the default),
// `pool16` (16 shared designs), `pool48` (48 shared designs, each copy with its own wall colour)
// or `modules` (each building stacked from a ground floor, middle storeys and a top, chosen
// separately from a few variants per type and size, with its own wall colour).
const MODES = {
  sites: { label: 'Sites (game today, no far batch)', build: buildSites },
  'sites-lod': { label: 'Sites + far boxes (game today)', build: (city, ctx) => buildSites(city, ctx, true) },
  area: { label: 'One instanced batch per material', build: buildArea },
  merged: { label: 'Merged geometry per chunk', build: buildMerged },
  batched: { label: 'BatchedMesh, one geometry per building', build: buildBatched },
  'batched-templates': { label: 'BatchedMesh, 16 shared building designs', build: buildBatched, city: 'pool16' },
  'batched-templates-lod': { label: 'BatchedMesh, 16 designs + far boxes', build: (city, ctx) => buildBatched(city, ctx, true), city: 'pool16' },
  'instanced-templates': { label: 'InstancedMesh per shared design', build: buildInstancedTemplates, city: 'pool16' },
  'batched-pool-lod': { label: 'BatchedMesh, 48 designs, tinted + far boxes', build: (city, ctx) => buildBatched(city, ctx, true), city: 'pool48' },
  'batched-modules-lod': { label: 'BatchedMesh, storey modules, tinted + far boxes', build: (city, ctx) => buildBatched(city, ctx, true), city: 'modules' },
};

// ---- The town ----------------------------------------------------------------------------

function spec(seed, i) {
  const r = k => randomAt(i, k, seed);
  let left = r(1);
  let type = 'apartments';
  for (const [name, { weight }] of Object.entries(TYPES)) {
    left -= weight;
    if (left < 0) {
      type = name;
      break;
    }
  }
  const { width, length } = TYPES[type];
  const storeys = type === 'apartments' ? 2 + Math.floor(r(2) * 5)
    : ['motel', 'fuel', 'house', 'shop'].includes(type) ? 1 + Math.floor(r(2) * 2) : type === 'school' ? 2 : 1;
  const style = TIMBER_TYPES.has(type) && r(3) < 0.3 ? 'timber' : r(3) < 0.6 ? 'brick' : 'concrete';
  return {
    type, storeys, style, variant: Math.floor(r(4) * 4), damaged: r(5) < 0.5,
    width: Math.round(width[0] + (width[1] - width[0]) * r(6)), length: Math.round(length[0] + (length[1] - length[0]) * r(7)),
    seed: Math.floor(r(8) * 1e6),
  };
}

// A building's parts from the generator.
const partsOf = s => createModularBuilding({ type: s.type, width: s.width, length: s.length, door: Math.floor(s.width / 2) - 1,
  damaged: s.damaged, approachY: 0, foundation: 0.4, storeys: s.storeys, seed: s.seed });

// Parts as boxes in the building's own frame: centred, front wall facing -z, raised by `dy`.
// With `neutral`, walls are white (accents keep their contrast) so each copy takes its own wall
// colour per instance.
function boxesOf(parts, s, { neutral = false, dy = 0 } = {}) {
  const palette = { ...buildingFinishes[s.style], ...TINTS[s.style][s.variant] };
  if (neutral) {
    const wall = new THREE.Color(palette.wall);
    const accent = new THREE.Color(palette.accent);
    palette.wall = 0xffffff;
    palette.accent = new THREE.Color(Math.min(1, accent.r / wall.r), Math.min(1, accent.g / wall.g), Math.min(1, accent.b / wall.b)).getHex();
  }
  return parts.filter(part => part.visible && !part.interior).map(part => {
    const wall = part.finish === 'wall' || part.finish === 'accent';
    const kind = wall ? s.style : KIND[part.finish];
    const worn = wall && randomAt(Math.round(part.x * 10 + part.y * 23), Math.round(part.z * 10), s.seed) < (s.damaged ? 0.64 : 0.32);
    return { x: part.x - s.width / 2, y: part.y + dy, z: part.z - s.length / 2, w: part.width, h: part.height, d: part.length,
      pitch: part.pitch ?? 0, color: palette[part.finish] ?? 0x8a8478, key: kind ? kind + (worn ? '-worn' : '') : 'plain' };
  });
}

// The far boxes: the body and a roof slab.
function shellsOf(width, length, top, style, variant) {
  const palette = { ...buildingFinishes[style], ...TINTS[style][variant] };
  const wallColor = new THREE.Color(palette.wall).multiplyScalar(0.74).getHex();
  return [
    { x: 0, y: top / 2 - 0.2, z: 0, w: width, h: top + 0.4, d: length, pitch: 0, color: wallColor, key: 'plain' },
    { x: 0, y: top + 0.1, z: 0, w: width + 0.2, h: 0.2, d: length + 0.2, pitch: 0, color: palette.roof, key: 'plain' },
  ];
}

// One whole building as a design.
function design(s, neutral = false) {
  const boxes = boxesOf(partsOf(s), s, { neutral });
  const top = Math.max(...boxes.map(box => box.y + box.h / 2));
  return { ...s, boxes, shells: shellsOf(s.width, s.length, top, s.style, s.variant), top };
}

// Storey modules. Each type comes in two sizes; for each, a few variants of a ground floor, a
// middle storey and a top (the top storey with its roof) are cut from three-storey buildings, and
// of a ground floor and a roof from one-storey ones. A building takes each module from any variant.
const MODULE_VARIANTS = 3;
function moduleLibrary(seed) {
  const library = new Map();
  for (const [type, { width, length }] of Object.entries(TYPES)) {
    for (const [size, w] of [[0, width[0]], [1, width[1]]]) {
      const l = Math.round((length[0] + length[1]) / 2);
      for (const storeys of [1, 3]) {
        const heights = modularStoreyHeights(type, storeys);
        if (heights.length !== storeys) continue;
        const ground = heights[0];
        const topFloor = storeys === 1 ? ground : ground + STOREY_HEIGHT;
        // Modules of one building share a wall style, so each style has its own variants.
        for (const style of TIMBER_TYPES.has(type) ? ['brick', 'concrete', 'timber'] : ['brick', 'concrete']) {
          const set = { ground: [], middle: [], top: [], width: w, length: l, groundHeight: ground };
          for (let v = 0; v < MODULE_VARIANTS; v++) {
            const r = k => randomAt(v * 31 + size, k, seed ^ (type.length * 977 + style.length * 131));
            const s = { type, storeys, style, variant: 0, damaged: r(2) < 0.5, width: w, length: l, seed: Math.floor(r(3) * 1e6) };
            const parts = partsOf(s);
            // No roof grime: a module's geometry does not know the height of its building.
            const slice = (low, high, dy) => {
              const boxes = boxesOf(parts.filter(part => part.y >= low && part.y < high), s, { neutral: true, dy });
              return { boxes, top: 1000, style };
            };
            set.ground.push(slice(-Infinity, ground, 0));
            if (storeys > 1) set.middle.push(slice(ground, topFloor, -ground));
            set.top.push(slice(topFloor, Infinity, -topFloor));
          }
          library.set(`${type}:${size}:${storeys > 1}:${style}`, set);
        }
      }
    }
  }
  return library;
}

// A building stacked from modules: the ground floor, `storeys - 2` middle storeys, then the top.
function modularDesign(library, s, r) {
  const multi = s.storeys > 1 && library.has(`${s.type}:0:true:brick`);
  const set = library.get(`${s.type}:${r(20) < 0.5 ? 0 : 1}:${multi}:${s.style}`);
  const pick = (list, k) => list[Math.floor(r(k) * list.length)];
  const pieces = [{ shape: pick(set.ground, 21), y: 0 }];
  let y = set.groundHeight;
  for (let k = 0; k < (multi ? s.storeys - 2 : 0); k++, y += STOREY_HEIGHT) pieces.push({ shape: pick(set.middle, 22 + k), y });
  const topShape = pick(set.top, 29);
  pieces.push({ shape: topShape, y });
  const top = y + Math.max(...topShape.boxes.map(box => box.y + box.h / 2));
  const style = s.style;
  return { width: set.width, length: set.length, pieces, style, top,
    far: { shells: shellsOf(set.width, set.length, top, style, s.variant), top } };
}

// Blocks of 80 m with streets between. Each block holds two back-to-back rows of buildings facing
// its streets; alternate blocks turn a quarter, so buildings face all four ways.
function createCity(count, seed, kind = 'unique') {
  const size = { pool16: POOL_SMALL, pool48: POOL_LARGE }[kind];
  const tinted = kind === 'pool48' || kind === 'modules';
  const pool = size ? Array.from({ length: size }, (_, i) => design(spec(seed ^ 0x51, i), tinted)) : null;
  const library = kind === 'modules' ? moduleLibrary(seed) : null;
  const buildings = [];
  const side = Math.ceil(Math.sqrt(count / 7));
  for (let ring = 0; buildings.length < count; ring++) {
    for (let bi = -ring; bi <= ring && buildings.length < count; bi++) {
      for (let bj = -ring; bj <= ring && buildings.length < count; bj++) {
        if (Math.max(Math.abs(bi), Math.abs(bj)) !== ring) continue;
        const turned = (bi + bj) & 1;
        for (const row of [-1, 1]) {
          let along = -34;
          while (buildings.length < count) {
            const i = buildings.length;
            const r = k => randomAt(i, k, seed);
            const shape = pool ? pool[Math.floor(r(9) * pool.length)]
              : library ? modularDesign(library, spec(seed, i), r) : design(spec(seed, i));
            if (along + shape.width > 34) break;
            const a = along + shape.width / 2;
            const b = row * (35 - 4 - shape.length / 2);
            const yaw = row > 0 ? Math.PI : 0;
            const cx = bi * 80;
            const cz = bj * 80;
            // A tinted copy takes a wall colour from its style's four.
            const style = shape.style;
            const tint = tinted ? TINTS[style][Math.floor(r(10) * 4)].wall : null;
            buildings.push({ shape, template: pool ? pool.indexOf(shape) : -1, tint,
              pieces: shape.pieces ?? [{ shape, y: 0 }], far: shape.far ?? shape,
              x: cx + (turned ? b : a), z: cz + (turned ? -a : b), yaw: yaw + (turned ? -Math.PI / 2 : 0) });
            along += shape.width + 2;
          }
        }
      }
    }
  }
  return { buildings, radius: (side + 1) * 80, pool };
}

// ---- Geometry helpers ----------------------------------------------------------------------

const cube = new THREE.BoxGeometry();
const boxMatrix = (box, m = new THREE.Matrix4()) => m.compose(new THREE.Vector3(box.x, box.y, box.z),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(box.pitch, 0, 0)), new THREE.Vector3(box.w, box.h, box.d));
const buildingMatrix = (b, m = new THREE.Matrix4()) => m.makeRotationY(b.yaw).setPosition(b.x, 0, b.z);

// Boxes baked into one indexed geometry, each transformed by `place(box)`, with colours and the
// building's span (for the wall grime) per vertex.
function bake(boxes, place, top) {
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
    const m = place(box);
    normalMatrix.getNormalMatrix(m);
    tint.setHex(box.color);
    for (let i = 0; i < 24; i++) {
      v.fromArray(pos, i * 3).applyMatrix4(m).toArray(position, b * 72 + i * 3);
      v.fromArray(nor, i * 3).applyMatrix3(normalMatrix).normalize().toArray(normal, b * 72 + i * 3);
      tint.toArray(color, b * 72 + i * 3);
      span[b * 48 + i * 2] = 0;
      span[b * 48 + i * 2 + 1] = box.top ?? top;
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
  geometry.computeBoundingSphere();
  return geometry;
}

// Boxes as one InstancedMesh, each placed by `place(box)` (a matrix), with its span and colour.
function instanced(boxes, material, place) {
  const geometry = cube.clone();
  const span = new Float32Array(boxes.length * 2);
  boxes.forEach((box, i) => span.set([0, box.top], i * 2));
  geometry.setAttribute('buildingSpan', new THREE.InstancedBufferAttribute(span, 2));
  const mesh = new THREE.InstancedMesh(geometry, material, boxes.length);
  const tint = new THREE.Color();
  boxes.forEach((box, i) => {
    mesh.setMatrixAt(i, place(box));
    mesh.setColorAt(i, tint.setHex(box.color));
  });
  mesh.computeBoundingSphere();
  return mesh;
}

function groupBy(items, key) {
  const map = new Map();
  for (const item of items) {
    const id = key(item);
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(item);
  }
  return map;
}
// Every box of the given buildings, with its building, keyed by material.
const boxesByKey = (buildings, field = 'boxes') => groupBy(buildings.flatMap(b =>
  b.shape[field].map(box => ({ ...box, building: b, top: b.shape.top }))), box => box.key);

// ---- The ways of drawing -------------------------------------------------------------------

function buildSites(city, { materials }, lod = false) {
  const group = new THREE.Group();
  const sites = groupBy(city.buildings, b => `${Math.floor(b.x / CHUNK)},${Math.floor(b.z / CHUNK)},${b.yaw.toFixed(2)}`);
  const updates = [];
  for (const members of sites.values()) {
    const site = new THREE.Group();
    const origin = buildingMatrix(members[0]);
    site.applyMatrix4(origin);
    const inverse = origin.clone().invert();
    const place = box => inverse.clone().multiply(buildingMatrix(box.building)).multiply(boxMatrix(box));
    const near = [...boxesByKey(members)].map(([key, boxes]) => instanced(boxes, materials.instanced(key), place));
    near.forEach(mesh => site.add(mesh));
    if (lod) {
      const far = instanced([...boxesByKey(members, 'shells').values()].flat(), materials.instanced('plain'), place);
      site.add(far);
      const centre = new THREE.Vector3().setFromMatrixPosition(origin);
      updates.push(camera => {
        const close = camera.position.distanceTo(centre) < LOD_DISTANCE;
        near.forEach(mesh => (mesh.visible = close));
        far.visible = !close;
      });
    }
    group.add(site);
  }
  return { group, update: camera => updates.forEach(update => update(camera)) };
}

function buildArea(city, { materials }) {
  const group = new THREE.Group();
  const place = box => buildingMatrix(box.building).multiply(boxMatrix(box));
  for (const [key, boxes] of boxesByKey(city.buildings)) group.add(instanced(boxes, materials.instanced(key), place));
  return { group };
}

function buildMerged(city, { materials }) {
  const group = new THREE.Group();
  for (const members of groupBy(city.buildings, b => `${Math.floor(b.x / CHUNK)},${Math.floor(b.z / CHUNK)}`).values()) {
    for (const [key, boxes] of boxesByKey(members)) {
      group.add(new THREE.Mesh(bake(boxes, box => buildingMatrix(box.building).multiply(boxMatrix(box))), materials.baked(key)));
    }
  }
  return { group };
}

// One BatchedMesh per material. Each building (or each shared design) is one geometry in it,
// and each building one instance, culled on its own.
// With `lod`, each building also has a far instance (plain boxes) in the plain mesh, and the
// two are swapped per building by distance.
function buildBatched(city, { materials }, lod = false) {
  const group = new THREE.Group();
  // Each building is one or more pieces (a whole design, or stacked modules), each a shape.
  const shapes = [...new Set(city.buildings.flatMap(b => b.pieces.map(piece => piece.shape)))];
  const fars = [...new Set(city.buildings.map(b => b.far))];
  const keys = new Set(shapes.flatMap(shape => shape.boxes.map(box => box.key)));
  if (lod) keys.add('plain');
  const near = new Map(city.buildings.map(b => [b, []]));
  const far = new Map();
  const tint = new THREE.Color();
  const lift = new THREE.Matrix4();
  for (const key of keys) {
    const geometries = new Map();
    for (const shape of shapes) {
      const boxes = shape.boxes.filter(box => box.key === key);
      if (boxes.length) geometries.set(shape, bake(boxes, box => boxMatrix(box), shape.top));
    }
    if (lod && key === 'plain') for (const f of fars) geometries.set(f.shells, bake(f.shells, box => boxMatrix(box), f.top));
    const vertices = [...geometries.values()].reduce((sum, g) => sum + g.attributes.position.count, 0);
    const indices = [...geometries.values()].reduce((sum, g) => sum + g.index.count, 0);
    const users = city.buildings.flatMap(b => b.pieces.filter(piece => geometries.has(piece.shape)).map(piece => [b, piece]));
    const shells = lod && key === 'plain' ? city.buildings : [];
    const mesh = new THREE.BatchedMesh(users.length + shells.length, vertices, indices, materials.baked(key));
    const ids = new Map([...geometries].map(([shape, geometry]) => [shape, mesh.addGeometry(geometry)]));
    // Walls take each copy's own colour; everything else keeps its baked colours.
    const tinted = WALL_KEYS.has(key) && city.buildings.some(b => b.tint !== null);
    for (const [b, piece] of users) {
      const id = mesh.addInstance(ids.get(piece.shape));
      mesh.setMatrixAt(id, buildingMatrix(b).multiply(lift.makeTranslation(0, piece.y, 0)));
      if (tinted) mesh.setColorAt(id, tint.setHex(b.tint ?? 0xffffff));
      near.get(b).push([mesh, id]);
    }
    for (const b of shells) {
      const id = mesh.addInstance(ids.get(b.far.shells));
      mesh.setMatrixAt(id, buildingMatrix(b));
      mesh.setVisibleAt(id, false);
      far.set(b, [mesh, id]);
    }
    geometries.forEach(geometry => geometry.dispose());
    group.add(mesh);
  }
  if (!lod) return { group };
  const close = new Map(city.buildings.map(b => [b, true]));
  return {
    group,
    update(camera) {
      for (const b of city.buildings) {
        const now = Math.hypot(camera.position.x - b.x, camera.position.z - b.z) < LOD_DISTANCE;
        if (now === close.get(b)) continue;
        close.set(b, now);
        for (const [mesh, id] of near.get(b)) mesh.setVisibleAt(id, now);
        const [mesh, id] = far.get(b);
        mesh.setVisibleAt(id, !now);
      }
    },
  };
}

// Classic instancing of whole buildings: one InstancedMesh per shared design and material.
function buildInstancedTemplates(city, { materials }) {
  const group = new THREE.Group();
  for (const shape of city.pool) {
    const users = city.buildings.filter(b => b.shape === shape);
    if (!users.length) continue;
    for (const [key, boxes] of groupBy(shape.boxes, box => box.key)) {
      const geometry = bake(boxes, box => boxMatrix(box), shape.top);
      const mesh = new THREE.InstancedMesh(geometry, materials.baked(key), users.length);
      users.forEach((b, i) => mesh.setMatrixAt(i, buildingMatrix(b)));
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }
  return { group };
}

// ---- Materials -----------------------------------------------------------------------------

function createMaterials() {
  const cache = new Map();
  const get = (key, baked) => {
    const id = `${key}:${baked}`;
    if (!cache.has(id)) {
      let material;
      if (key === 'plain') material = new THREE.MeshLambertMaterial();
      else material = buildingSurfaceMaterial(key.replace('-worn', ''), key.endsWith('-worn'));
      // Baked geometry carries its colours per vertex; instances carry them per instance.
      material.vertexColors = baked;
      cache.set(id, material);
    }
    return cache.get(id);
  };
  return { instanced: key => get(key, false), baked: key => get(key, true), all: () => [...cache.values()] };
}

// ---- Measuring ------------------------------------------------------------------------------

function memoryOf(group) {
  const seen = new Set();
  let bytes = 0;
  const count = array => {
    if (array && !seen.has(array)) {
      seen.add(array);
      bytes += array.byteLength;
    }
  };
  group.traverse(object => {
    if (!object.geometry) return;
    for (const attribute of Object.values(object.geometry.attributes)) count(attribute.array);
    count(object.geometry.index?.array);
    count(object.instanceMatrix?.array);
    count(object.instanceColor?.array);
    for (const texture of [object._matricesTexture, object._colorsTexture, object._indirectTexture]) count(texture?.image?.data);
  });
  return bytes;
}

// The camera route, `t` from 0 to 1: down a street, up over the roofs, then far out.
function placeCamera(camera, t, radius) {
  if (t < 0.4) {
    const s = t / 0.4;
    camera.position.set(-radius * 0.8 + s * radius * 1.6, 3, 40);
    camera.lookAt(camera.position.x + 30, 4, 40);
  } else if (t < 0.75) {
    const s = (t - 0.4) / 0.35;
    const angle = s * Math.PI;
    camera.position.set(Math.cos(angle) * radius * 0.7, 20 + s * 60, Math.sin(angle) * radius * 0.7);
    camera.lookAt(0, 0, 0);
  } else {
    const s = (t - 0.75) / 0.25;
    const angle = Math.PI + s * 0.6;
    camera.position.set(Math.cos(angle) * (radius + 450), 70, Math.sin(angle) * (radius + 450));
    camera.lookAt(0, 10, 0);
  }
}

const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))] ?? 0;
const mean = values => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));

async function main() {
  const canvas = $('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: params.get('aa') !== '0', powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, Number(params.get('dpr') ?? 2)));
  const gl = renderer.getContext();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xb9c4c8);
  scene.fog = new THREE.Fog(0xb9c4c8, 600, 2400);
  scene.add(new THREE.HemisphereLight(0xdfe6ea, 0x8a7458, 1.6));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
  sun.position.set(300, 500, 200);
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshLambertMaterial({ color: 0xb39a72 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 3000);
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  const materials = createMaterials();
  const cities = new Map();
  const cityFor = (count, kind = 'unique') => {
    const id = `${count}:${kind}`;
    if (!cities.has(id)) cities.set(id, createCity(count, 20261201, kind));
    return cities.get(id);
  };
  const info = $('info');
  for (const [id, mode] of Object.entries(MODES)) {
    const label = document.createElement('label');
    label.innerHTML = `<input type="checkbox" value="${id}" checked> ${mode.label}`;
    $('modes').append(label);
    $('preview').append(new Option(mode.label, id));
  }
  let current = null;
  const show = (id, count) => {
    if (current) {
      scene.remove(current.group);
      current.group.traverse(object => object.dispose?.() ?? object.geometry?.dispose());
    }
    const mode = MODES[id];
    const city = cityFor(count, mode.city);
    const start = performance.now();
    current = mode.build(city, { materials });
    current.buildMs = performance.now() - start;
    current.memory = memoryOf(current.group);
    current.city = city;
    scene.add(current.group);
    renderer.compile(scene, camera);
    return current;
  };
  const pixel = new Uint8Array(4);
  const frame = (t, sync) => {
    placeCamera(camera, t, current.city.radius);
    current.update?.(camera);
    const start = performance.now();
    renderer.render(scene, camera);
    const cpu = performance.now() - start;
    if (sync) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return { cpu, total: performance.now() - start, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  };

  let running = false;
  async function preview() {
    const count = Number($('count').value);
    show($('preview').value, count);
    const started = performance.now();
    while (!running) {
      const t = ((performance.now() - started) / 12000) % 1;
      const result = frame(Number($('scrub').value) >= 0 ? Number($('scrub').value) : t, false);
      info.textContent = `${result.calls} draw calls · ${(result.triangles / 1000).toFixed(0)}k triangles · ` +
        `build ${current.buildMs.toFixed(0)} ms · ${(current.memory / 1048576).toFixed(1)} MB`;
      await nextFrame();
    }
  }

  async function run() {
    running = true;
    const count = Number($('count').value);
    const seconds = Number($('seconds').value);
    const sync = $('sync').checked;
    const ids = [...$('modes').querySelectorAll('input:checked')].map(input => input.value);
    const results = new Map(ids.map(id => [id, { frames: [], cpu: [], total: [], calls: [], triangles: [] }]));
    $('panel').classList.add('running');
    // Every mode forward, then every mode in reverse, so order and heat even out.
    for (const [pass, order] of [[0, ids], [1, [...ids].reverse()]]) {
      for (const id of order) {
        info.textContent = `Pass ${pass + 1}/2 · ${MODES[id].label}`;
        show(id, count);
        const r = results.get(id);
        r.buildMs = current.buildMs;
        r.memory = current.memory;
        for (let i = 0; i < 30; i++) {
          frame(pass ? 1 : 0, sync);
          await nextFrame();
        }
        const start = performance.now();
        let last = start;
        while (performance.now() - start < seconds * 1000) {
          const t = (performance.now() - start) / (seconds * 1000);
          const result = frame(pass ? 1 - t : t, sync);
          await nextFrame();
          const now = performance.now();
          r.frames.push(now - last);
          last = now;
          for (const key of ['cpu', 'total', 'calls', 'triangles']) r[key].push(result[key]);
        }
      }
    }
    const rows = ids.map(id => {
      const r = results.get(id);
      return { id, label: MODES[id].label, build: r.buildMs, memory: r.memory / 1048576, calls: mean(r.calls),
        triangles: mean(r.triangles) / 1000, cpu: mean(r.cpu), total: mean(r.total), p95: percentile(r.total, 0.95),
        fps: 1000 / mean(r.frames) };
    });
    const header = ['Mode', 'Build ms', 'MB', 'Draws', 'k tris', 'CPU ms', sync ? 'Frame ms' : 'Submit ms', 'p95 ms', 'FPS'];
    $('results').innerHTML = `<table><tr>${header.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(row =>
      `<tr><td>${row.label}</td><td>${row.build.toFixed(0)}</td><td>${row.memory.toFixed(1)}</td><td>${row.calls.toFixed(0)}</td>` +
      `<td>${row.triangles.toFixed(0)}</td><td>${row.cpu.toFixed(2)}</td><td>${row.total.toFixed(2)}</td>` +
      `<td>${row.p95.toFixed(2)}</td><td>${row.fps.toFixed(0)}</td></tr>`).join('')}</table>`;
    const report = [`Building benchmark · ${count} buildings · ${seconds} s × 2 passes per mode · ` +
      `${renderer.domElement.width}×${renderer.domElement.height} · GPU sync ${sync ? 'on' : 'off'}`,
    `Renderer: ${gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)}`,
    `Multi-draw: ${gl.getExtension('WEBGL_multi_draw') ? 'yes' : 'no'} · ${navigator.userAgent}`,
    header.join(' | '),
    ...rows.map(row => [row.id, row.build.toFixed(0), row.memory.toFixed(1), row.calls.toFixed(0), row.triangles.toFixed(0),
      row.cpu.toFixed(2), row.total.toFixed(2), row.p95.toFixed(2), row.fps.toFixed(0)].join(' | '))].join('\n');
    $('report').value = report;
    window.benchReport = { report, rows };
    info.textContent = 'Done';
    $('panel').classList.remove('running');
    running = false;
    preview();
  }

  $('run').addEventListener('click', () => !running && run());
  $('fold').addEventListener('click', () => {
    $('fold').textContent = $('panel').classList.toggle('folded') ? 'Show' : 'Hide';
  });
  $('copy').addEventListener('click', () => navigator.clipboard?.writeText($('report').value));
  for (const id of ['preview', 'count']) $(id).addEventListener('change', () => show($('preview').value, Number($('count').value)));
  window.runBench = run;
  preview();
  if (params.get('autorun') === '1') run();
}

main();
