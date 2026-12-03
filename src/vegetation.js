import * as THREE from 'three';
import { BUSH, CACTUS, DEADWOOD, GRASS, LEAFY_TREE, SUCCULENT, PLANT_GROUPS, PLANT_VARIANTS, ROCK, SHADOW, SNAG, plantFadeRange, plantGroup, plantGroupInfo, plantInstances } from './vegetation-data.js?v=switchback-mountain-1';
import { tubeGeometry } from './plant-mesh.js?v=switchback-mountain-1';
import { CHUNK_SIZE, randomAt } from './terrain.js?v=switchback-mountain-1';
import { cactusShape, plantShape } from './vegetation-shapes.js?v=switchback-mountain-1';
import { DEFAULT_OBJECT_DISTANCE } from './explorer-url.js?v=switchback-mountain-1';
import { terrainDistanceFade } from './terrain-fade.js?v=switchback-mountain-1';
import { applyLantern } from './lantern.js?v=switchback-mountain-1';
import { leafCardTexture, leafyGeometry, tuftGeometry } from './leafy-plants.js?v=switchback-mountain-1';
import { deadwoodGeometry, succulentGeometry } from './desert-plants.js?v=switchback-mountain-1';
import { GROUND_COVER_DISTANCE, GROUND_COVER_SHARE } from './ground-cover.js?v=switchback-mountain-1';

// Plants switch to the mid shapes (no twigs, fewer sides) and then the far shapes (three-sided,
// straightened side branches) at these distances from the camera's tile.
export const MID_PLANT_DISTANCE = 120;
export const FAR_PLANT_DISTANCE = 300;

// A boulder: a squashed, lumpy icosahedron, flat at the base. Nearby rocks use the finer
// shape (80 faces); distant ones the simple one (20 faces).
export function rockShape(seed, variant, detail = 1) {
  const geometry = new THREE.IcosahedronGeometry(1, detail);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    // Keyed on the position so the copies of a shared corner move together.
    const broad = randomAt(Math.round(x * 3 + y * 7), Math.round(z * 5), seed ^ variant);
    const fine = randomAt(Math.round(x * 30 + y * 90), Math.round(z * 60), seed ^ variant ^ 0x51);
    const scale = 0.72 + 0.36 * broad + 0.18 * fine * detail;
    positions.setXYZ(i, x * scale, Math.max(-0.25, y * scale * (0.40 + variant * 0.13)), z * scale * 0.78);
  }
  geometry.computeVertexNormals();
  return geometry;
}

// A soft dark disc lying on the ground, used for contact shadows under objects.
let radialTexture;
export function contactShadowTexture() {
  if (!radialTexture) {
    const size = 64;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const r = Math.hypot((x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1);
        const t = Math.max(0, Math.min(1, (r - 0.15) / 0.85));
        const alpha = Math.round(255 * (1 - t * t * (3 - 2 * t)) ** 1.4);
        data.set([alpha, alpha, alpha, 255], (y * size + x) * 4);
      }
    }
    radialTexture = new THREE.DataTexture(data, size, size);
    radialTexture.magFilter = THREE.LinearFilter;
    radialTexture.needsUpdate = true;
  }
  return radialTexture;
}

export function contactShadowGeometry() {
  return new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
}

export function contactShadowMaterial(opacity = 0.42, fadeStart = 180, fadeEnd = 290) {
  const material = new THREE.MeshBasicMaterial({
    color: 0x000000, transparent: true, opacity, alphaMap: contactShadowTexture(), depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  material.customProgramCacheKey = () => `contact-shadow-${fadeStart}-${fadeEnd}`;
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 shadowWorld;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        shadowWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #ifdef USE_INSTANCING
          shadowWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 shadowWorld;')
      .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
        diffuseColor.a *= 1.0 - smoothstep(${fadeStart}.0, ${fadeEnd}.0, distance(shadowWorld.xz, cameraPosition.xz));`);
  };
  return material;
}

// Plants and rocks share the distance fade. Shrubs also sway a little in the wind,
// everything is darker where it meets the ground, and rocks carry the terrain's rock texture.
const ROCK_GLSL = `
  uniform sampler2D rockPatterns[2];
  varying vec3 rockWorld;
  varying vec3 rockNormal;
  varying float rockPick;
  float rockDetail(sampler2D pattern, vec3 projection) {
    return projection.x * texture2D(pattern, rockWorld.zy * 0.45).b +
      projection.y * texture2D(pattern, rockWorld.xz * 0.45).b +
      projection.z * texture2D(pattern, rockWorld.xy * 0.45).b;
  }
`;

export function createVegetation(seed, scene, { patterns = null } = {}) {
  const objectDistance = { value: DEFAULT_OBJECT_DISTANCE };
  const wind = { time: { value: 0 }, strength: { value: 1 } };

  function plantMaterial(kind) {
    // Leafy plants hold bark and leaf colours per vertex, tinted per plant.
    const grass = kind === 'grass';
    // Leaf cards for the Detailed and Large leaves foliage settings: alpha-tested, otherwise
    // like the leafy clumps.
    const cards = kind === 'cards' || kind === 'cards-large';
    const leafy = kind === 'leafy' || cards;
    const material = new THREE.MeshStandardMaterial({ roughness: 1,
      vertexColors: leafy || grass || kind === 'painted',
      ...(cards ? { map: leafCardTexture(kind === 'cards-large' ? 'large' : 'fine'), alphaTest: 0.5 } : {}) });
    const sway = kind === 'plant' || leafy || grass;
    const rock = kind === 'rock' && patterns;
    material.customProgramCacheKey = () => `vegetation-${kind}-${rock ? 'textured' : 'plain'}`;
    material.onBeforeCompile = shader => {
      shader.uniforms.objectDistance = objectDistance;
      shader.uniforms.windTime = wind.time;
      shader.uniforms.windStrength = wind.strength;
      if (rock) shader.uniforms.rockPatterns = { value: patterns };
      terrainDistanceFade(shader, `uniform float objectDistance;\nvarying float plantHeight;\n${rock ? ROCK_GLSL : ''}`, grass ? `
        // Grass thins out over the last third of its short range.
        if (smoothstep(${GROUND_COVER_DISTANCE * 0.6}.0, ${GROUND_COVER_DISTANCE}.0, terrainDistance) > terrainNoise) discard;
      ` : `
        float sizeFactor = smoothstep(0.8, 1.45, fadePosition.y);
        float smallRange = min(objectDistance, max(${DEFAULT_OBJECT_DISTANCE}.0, min(370.0, objectDistance * 0.60)));
        float range = mix(smallRange, objectDistance, sizeFactor);
        float fade = smoothstep(max(0.0, range - max(38.0, range * 0.14)), range, terrainDistance);
        if (fade > terrainNoise) discard;
      `, `vec3((modelMatrix * instanceMatrix[3]).x,
        length(instanceMatrix[0].xyz), (modelMatrix * instanceMatrix[3]).z)`);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float windTime;
          uniform float windStrength;
          varying float plantHeight;
          ${rock ? 'varying vec3 rockWorld;\nvarying vec3 rockNormal;\nvarying float rockPick;' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          plantHeight = position.y;
          ${sway ? `
          // Gust fronts roll across the land along the wind: plants lean as one passes and sway
          // back between them, so a field moves in waves. Bend more towards the tips.
          vec2 rootXZ = (modelMatrix * instanceMatrix[3]).xz;
          vec2 windDir = vec2(0.86, 0.5);
          float along = dot(rootXZ, windDir);
          float front = 0.5 + 0.5 * sin(along * 0.045 - windTime * 0.55);
          front *= 0.65 + 0.35 * sin(dot(rootXZ, vec2(-0.5, 0.86)) * 0.021 + windTime * 0.13);
          float sway = sin(windTime * 1.6 + along * 0.15) + 0.45 * sin(windTime * 3.3 + along * 0.26 + rootXZ.y * 0.05);
          float height = clamp(position.y, 0.0, 1.6);
          float bend = windStrength * height * height * (0.04 * (0.35 + front * front) * sway + 0.05 * front * front);
          transformed.xz += windDir * bend${grass ? ' * 6.0' : ''};
          ${leafy || grass ? `
          // Leaves and blades flutter quickly, more in a gust.
          float flutter = sin(windTime * 11.0 + dot(position.xz, vec2(9.0, 7.0)) + along) * windStrength * (0.3 + front);
          transformed += vec3(0.6, 1.0, 0.4) * flutter * ${grass ? '0.012 * height' : '0.014 * smoothstep(0.3, 1.5, position.y)'};` : ''}` : ''}
          ${rock ? `
          rockWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
          rockNormal = normalize(mat3(modelMatrix * instanceMatrix) * objectNormal);
          rockPick = step(0.5, fract(sin(dot(rootXZ_rock(), vec2(12.9898, 78.233))) * 43758.5453));` : ''}`);
      if (rock) {
        shader.vertexShader = shader.vertexShader.replace('#include <common>',
          '#include <common>\nvec2 rootXZ_rock() { return (modelMatrix * instanceMatrix[3]).xz; }');
      }
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        // Darker where it meets the ground, as if shaded by the soil and its own mass.
        ${grass ? '' : `diffuseColor.rgb *= mix(0.58, 1.0, smoothstep(-0.2, ${kind === 'rock' ? '0.3' : '0.7'}, plantHeight));`}
        ${rock ? `
        vec3 projection = pow(abs(normalize(rockNormal)), vec3(4.0));
        projection /= dot(projection, vec3(1.0));
        float detail = rockPick < 0.5 ? rockDetail(rockPatterns[0], projection) : rockDetail(rockPatterns[1], projection);
        diffuseColor.rgb *= 0.6 + 0.8 * detail;
        // Sun-bleached tops.
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.22 + 0.012, smoothstep(0.5, 0.95, rockNormal.y) * 0.65);` : ''}`);
      if (leafy || grass) {
        // Leaves and blades are matte. Their soft, mostly upward normals would otherwise catch a
        // bright grazing reflection when looking towards a low sun.
        shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          material.specularColor = vec3(0.0);
          material.specularColorBlended = vec3(0.0);
          material.specularF90 = 0.0;`);
      }
    };
    return applyLantern(material);
  }
  // Shrubs and leafy plants sway. Dead trees and cacti are stiff, so they share the rigid material.
  const materials = { plant: plantMaterial('plant'), rigid: plantMaterial('rigid'), rock: plantMaterial('rock'),
    leafy: plantMaterial('leafy'), grass: plantMaterial('grass'), painted: plantMaterial('painted'),
    cards: plantMaterial('cards'), cardsLarge: plantMaterial('cards-large'),
    shadow: contactShadowMaterial() };
  const materialFor = kind => kind === SHADOW ? materials.shadow : kind === ROCK ? materials.rock
    : kind === GRASS ? materials.grass
    // Succulents and dead wood are stiff and carry their own colours.
    : kind === SUCCULENT || kind === DEADWOOD ? materials.painted
    : kind === BUSH || kind === LEAFY_TREE ? materials.leafy
    : kind === CACTUS || kind === SNAG ? materials.rigid : materials.plant;
  let shadowsEnabled = true;
  let groundCover = 'sparse';
  const batches = Array.from({ length: PLANT_GROUPS * PLANT_VARIANTS }, (_, index) => {
    const group = Math.floor(index / PLANT_VARIANTS);
    const variant = index % PLANT_VARIANTS;
    const { kind, lod } = plantGroupInfo(group);
    const geometry = kind === SHADOW ? contactShadowGeometry()
      : kind === GRASS ? tuftGeometry(variant)
      : kind === SUCCULENT ? succulentGeometry(seed, variant, lod)
      : kind === DEADWOOD ? deadwoodGeometry(seed, variant, lod)
      : kind === ROCK ? rockShape(seed, variant, lod === 0 ? 1 : 0)
      : kind === BUSH || kind === LEAFY_TREE ? leafyGeometry(seed, variant, kind === LEAFY_TREE, lod)
      : tubeGeometry(kind === CACTUS ? cactusShape(variant) : plantShape(seed, variant, kind === SNAG), lod);
    return { geometry, material: materialFor(kind), mesh: null, capacity: 0, needed: 0, kind, lod, variant, simple: geometry };
  });
  // Nearby leafy plants get leaf cards with the Detailed foliage setting.
  let foliage = 'simple';
  const detailedLeaves = batch => (batch.kind === BUSH || batch.kind === LEAFY_TREE) && batch.lod === 0;
  let selected = [];
  let previous = [];
  let anchorX;
  let anchorZ;
  let previousDistance;
  const plan = [];
  // Chunks from the worker carry ready-made instance blocks. Others (tests, older data) are converted once.
  const plantsOf = chunk => chunk.plants ??= plantInstances(chunk, chunk.coarse);

  function update(x, z, activeChunks, distance = DEFAULT_OBJECT_DISTANCE) {
    objectDistance.value = distance;
    selected.length = 0;
    for (const chunk of activeChunks) {
      const dx = Math.max(0, chunk.x - x, x - chunk.x - CHUNK_SIZE);
      const dz = Math.max(0, chunk.z - z, z - chunk.z - CHUNK_SIZE);
      if (dx ** 2 + dz ** 2 < distance ** 2) selected.push(chunk);
    }

    const nextX = Math.floor(x / CHUNK_SIZE) * CHUNK_SIZE;
    const nextZ = Math.floor(z / CHUNK_SIZE) * CHUNK_SIZE;
    if (nextX === anchorX && nextZ === anchorZ && distance === previousDistance && selected.length === previous.length &&
        selected.every((chunk, i) => chunk === previous[i])) return;

    anchorX = nextX;
    anchorZ = nextZ;
    previousDistance = distance;
    // Plan each chunk once: which batch each block goes to and how many of its plants can still be seen.
    plan.length = 0;
    for (const batch of batches) batch.needed = 0;
    for (const chunk of selected) {
      // The camera can be anywhere in the anchor tile, so measure from the nearest point of that tile.
      const gapX = Math.max(0, Math.abs(chunk.x - anchorX) - CHUNK_SIZE);
      const gapZ = Math.max(0, Math.abs(chunk.z - anchorZ) - CHUNK_SIZE);
      const near = Math.hypot(gapX, gapZ);
      const distanceLod = near >= FAR_PLANT_DISTANCE ? 2 : near >= MID_PLANT_DISTANCE ? 1 : 0;
      for (const entry of plantsOf(chunk)) {
        // Plants are sorted largest first. The shader discards every plant past its fade range,
        // so leave those out instead of transforming their triangles.
        let count = 0;
        if (entry.kind === GRASS) {
          // Only in the tiles around the camera; the setting thins the shuffled list.
          if (near > GROUND_COVER_DISTANCE) continue;
          count = Math.round(entry.count * GROUND_COVER_SHARE[groundCover]);
          if (!count) continue;
          const batch = plantGroup(GRASS, 0) * PLANT_VARIANTS + entry.variant;
          batches[batch].needed += count;
          plan.push(chunk, entry, batch, count);
          continue;
        }
        while (count < entry.count && plantFadeRange(entry.sizes[count], distance, DEFAULT_OBJECT_DISTANCE) > near) count++;
        if (!count) continue;
        // Contact shadows only matter nearby, and can be switched off.
        if (entry.kind === SHADOW && (!shadowsEnabled || distanceLod > 1)) continue;
        const lod = Math.max(entry.lod ?? 0, distanceLod);
        const batch = plantGroup(entry.kind, lod) * PLANT_VARIANTS + entry.variant;
        batches[batch].needed += count;
        plan.push(chunk, entry, batch, count);
      }
    }

    for (const batch of batches) {
      if (batch.needed > batch.capacity) {
        if (batch.mesh) {
          scene.remove(batch.mesh);
          batch.mesh.dispose();
        }
        batch.capacity = Math.max(8, 2 ** Math.ceil(Math.log2(batch.needed)));
        batch.mesh = new THREE.InstancedMesh(batch.geometry, batch.material, batch.capacity);
        batch.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        batch.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(batch.capacity * 3), 3)
          .setUsage(THREE.DynamicDrawUsage);
        scene.add(batch.mesh);
      }
      if (!batch.mesh) continue;
      batch.mesh.count = 0;
      batch.mesh.visible = batch.needed > 0;
      batch.mesh.position.set(anchorX, 0, anchorZ);
    }

    for (let p = 0; p < plan.length; p += 4) {
      const chunk = plan[p];
      const { matrices, colors } = plan[p + 1];
      const { mesh } = batches[plan[p + 2]];
      const count = plan[p + 3];
      const offsetX = chunk.x - anchorX;
      const offsetZ = chunk.z - anchorZ;
      const target = mesh.instanceMatrix.array;
      const start = mesh.count;
      target.set(count * 16 === matrices.length ? matrices : matrices.subarray(0, count * 16), start * 16);
      mesh.instanceColor.array.set(count * 3 === colors.length ? colors : colors.subarray(0, count * 3), start * 3);
      for (let i = start * 16, end = (start + count) * 16; i < end; i += 16) {
        target[i + 12] += offsetX;
        target[i + 14] += offsetZ;
      }
      mesh.count += count;
    }
    for (const { mesh } of batches) {
      if (!mesh?.count) continue;
      mesh.computeBoundingSphere();
      for (const attribute of [mesh.instanceMatrix, mesh.instanceColor]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, mesh.count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    }

    [previous, selected] = [selected, previous];
  }

  update.setShadows = enabled => {
    if (enabled === shadowsEnabled) return;
    shadowsEnabled = enabled;
    // Rebuild the batches on the next update.
    previousDistance = undefined;
  };
  // 'simple' (lumpy clumps), 'large-leaves' (three cards of big leaves per clump) or 'detailed'
  // (five cards of small leaves per clump). The cards replace the clumps of nearby plants.
  update.setFoliage = mode => {
    if (mode === foliage || !['simple', 'large-leaves', 'detailed'].includes(mode)) return;
    foliage = mode;
    const style = mode === 'detailed' ? 'fine' : 'large';
    for (const batch of batches.filter(detailedLeaves)) {
      if (mode === 'simple') {
        batch.geometry = batch.simple;
        batch.material = materials.leafy;
      } else {
        batch.cards ??= {};
        batch.cards[style] ??= leafyGeometry(seed, batch.variant, batch.kind === LEAFY_TREE, 0, style);
        batch.geometry = batch.cards[style];
        batch.material = [materials.leafy, style === 'fine' ? materials.cards : materials.cardsLarge];
      }
      if (batch.mesh) {
        batch.mesh.geometry = batch.geometry;
        batch.mesh.material = batch.material;
      }
    }
  };
  // 'off', 'sparse' or 'dense'.
  update.setGroundCover = mode => {
    if (mode === groundCover || !(mode in GROUND_COVER_SHARE)) return;
    groundCover = mode;
    previousDistance = undefined;
  };
  // Wind for the swaying plants: call every frame with the time in seconds; strength 0 turns sway off.
  update.setWind = (time, strength = 1) => {
    wind.time.value = time;
    wind.strength.value = strength;
  };
  return update;
}
