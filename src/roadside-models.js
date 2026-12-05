import * as THREE from 'three';
import { buildingSurfaceMaterial } from './building-textures.js?v=procedural-2';
import { applyCityLamps } from './city-lamps.js?v=procedural-2';
import { randomAt } from './terrain-noise.js?v=procedural-2';
import { buildingFinishes } from './modular-building.js?v=procedural-2';
import { HALF_FRONTAGE, LOT_BACK, LOT_FRONT, rangeParts, roadsideBuildingHeight, roadsideModularParts, rooftopSign } from './roadside-sites.js?v=procedural-2';

const finishes = [
  { wall: 0xb1a695, roof: 0x514b3d, trim: 0x9b5036 },
  { wall: 0x958d73, roof: 0x555957, trim: 0x527674 },
  { wall: 0xb88569, roof: 0x474743, trim: 0x8a713f },
  { wall: 0xa4aa9c, roof: 0x665944, trim: 0x625a76 },
];
// A building keeps its own masonry colors while sharing the same texture and material.
// A colour scaled toward black, for plain boxes that stand in for darker textured walls.
export const shade = (hex, k) => (Math.round((hex >> 16 & 255) * k) << 16) | (Math.round((hex >> 8 & 255) * k) << 8) | Math.round((hex & 255) * k);
export const masonryTints = {
  brick: [
    { wall: 0xa26650, accent: 0xb77d61 },
    { wall: 0xc2a27a, accent: 0xd0b488 },
    { wall: 0x815948, accent: 0xa17258 },
    { wall: 0xb3856e, accent: 0xc49779 },
  ],
  concrete: [
    { wall: 0xa49a88, accent: 0xb7ab97 },
    { wall: 0x9c9e95, accent: 0xb3b4a8 },
    { wall: 0xb6ac96, accent: 0xc8bea6 },
    { wall: 0x8a918d, accent: 0xa0a5a0 },
  ],
  // Earth plaster: ochre, rose, clay and a worn limewash, all dulled by dust.
  adobe: [
    { wall: 0xb88d66, accent: 0xae8460 },
    { wall: 0xbc8f78, accent: 0xb0866e },
    { wall: 0xc2a582, accent: 0xb69a78 },
    { wall: 0xcdbb9c, accent: 0xbfae90 },
  ],
  // Painted boards, faded and peeling.
  timber: [
    { wall: 0xb9b2a0, accent: 0xa59a82 },
    { wall: 0x9aa58e, accent: 0xc7c0aa },
    { wall: 0xb89f72, accent: 0xcbbf9f },
    { wall: 0x8c7a66, accent: 0xb3a68c },
  ],
};
const labels = { fuel: 'FUEL', motel: 'MOTEL', diner: 'DINER', works: 'FACTORY', apartments: 'APARTMENTS',
  warehouse: 'WAREHOUSE', school: 'SCHOOL', shop: 'STORE' };

// `cityLamps`: shared lamp uniforms. City buildings light themselves from them at night.
export function createRoadsideModels(cityLamps) {
  const cube = new THREE.BoxGeometry();
  const panel = new THREE.PlaneGeometry();
  const boxesMaterial = new THREE.MeshLambertMaterial();
  // A blended fade at the yard's edge; a hashed one showed as speckled noise up close.
  const lotMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true,
    polygonOffsetFactor: -1.1, polygonOffsetUnits: -1 });
  const signs = new Map();
  const surfaceMaterials = new Map();
  const litMaterials = new Map();
  const transform = new THREE.Object3D();
  const tint = new THREE.Color();

  function signMaterial(type, variant, lit = null) {
    const key = `${type}:${variant}${lit ? ':lit' : ''}`;
    if (!signs.has(key)) {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 72;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = `#${finishes[variant].trim.toString(16).padStart(6, '0')}`;
      ctx.fillRect(0, 0, 256, 72);
      ctx.strokeStyle = '#d4c5a4';
      ctx.lineWidth = 3;
      ctx.strokeRect(5, 5, 246, 62);
      ctx.fillStyle = '#e2d5b3';
      ctx.font = 'bold 50px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labels[type], 128, 37, 225);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      const material = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide });
      signs.set(key, lit ? applyCityLamps(material, lit) : material);
    }
    return signs.get(key);
  }

  return (site, chunkX, chunkZ, ground) => {
    const group = new THREE.Group();
    group.position.set(site.x - chunkX, 0, site.z - chunkZ);
    group.rotation.y = site.yaw;
    const lit = site.gallery && cityLamps ? cityLamps : null;
    const materials = lit ? litMaterials : surfaceMaterials;
    const parts = [];
    const interiors = [];
    const surfaces = new Map();
    const signs = [];
    const add = (x, y, z, w, h, d, color, pitch = 0) => parts.push({ x, y, z, w, h, d, color, pitch });

    for (const part of rangeParts(site)) add(part.x, part.y, part.z, part.w, part.h, part.d, part.color, part.pitch);
    for (const building of site.buildings) {
      const { type, along, depth, y, width, length, foundation, variant, detail } = building;
      const { wall, roof, trim } = finishes[variant];
      const height = roadsideBuildingHeight(building);
      const face = depth - length / 2;
      if (building.modular) {
        const style = building.modular.style;
        const palette = { ...buildingFinishes[style], ...masonryTints[style][variant] };
        for (const part of roadsideModularParts(building)) {
          // A town's structure is drawn by its settlement batches (town-batches.js); its site
          // keeps the furniture, signs and forecourt.
          if (!part.visible || (site.city && !part.interior)) continue;
          const box = { x: part.x, y: part.y, z: part.z, w: part.width, h: part.height, d: part.length,
            color: palette[part.finish], pitch: part.pitch, base: y, top: y + height };
          const wall = part.finish === 'wall' || part.finish === 'accent';
          const kind = wall ? style : {
            floor: 'flooring', roof: 'roof', foundation: 'concrete', door: 'timber', board: 'timber', damage: 'broken',
          }[part.finish];
          if (!kind || part.interior) {
            (part.interior ? interiors : parts).push(box);
            continue;
          }
          const variantSeed = Math.floor(building.detail * 0x7fffffff);
          const wear = randomAt(Math.round(part.x * 10 + part.y * 23), Math.round(part.z * 10), variantSeed);
          const weathered = wall && wear < (building.modular.damaged ? 0.64 : 0.32);
          const key = kind + (weathered ? '-worn' : '');
          if (!surfaces.has(key)) surfaces.set(key, []);
          surfaces.get(key).push(box);
          if (!materials.has(key)) {
            const material = buildingSurfaceMaterial(kind, weathered);
            materials.set(key, lit ? applyCityLamps(material, lit) : material);
          }
        }
      } else {
        add(along, y - foundation / 2, depth, width + 0.12, foundation, length + 0.12, 0x6c6557);
        add(along, y + height / 2, depth, width, height, length, wall);
        if (type === 'motel' && variant % 2 === 0) {
          const rise = 0.85;
          const half = (length + 0.8) / 2;
          const pitch = Math.atan2(rise, half);
          for (const side of [-1, 1]) {
            add(along, y + height + rise * 0.5, depth + side * half / 2, width + 0.85, 0.19,
              Math.hypot(half, rise), roof, side * pitch);
          }
          add(along, y + height - 0.08, depth, width + 0.8, 0.23, length + 0.85, roof);
        } else {
          add(along, y + height + 0.08, depth, width + 0.58, 0.28 + detail * 0.21, length + 0.65, roof);
          add(along, y + height + 0.54, depth + length * 0.15, 1.9, 0.7, 1.16, 0x757168);
        }
        const doors = type === 'motel' ? Math.floor(width / 3.7) : 1;
        for (let i = 0; i < doors; i++) {
          const x = along + (i - (doors - 1) / 2) * 3.45;
          add(x, y + 1.03, face - 0.045, 0.94, 2.06, 0.1, 0x4d493e);
          if (doors > 1) add(x + 1.15, y + 1.54, face - 0.05, 0.7, 0.73, 0.12, i % 2 ? 0x695741 : 0x3e4641);
        }
        if (type === 'works') {
          for (const side of [-1, 1]) add(along + side * width * 0.29, y + 1.64, face - 0.08, 3.25, 3.25, 0.14, roof);
          add(along - width * 0.28, y + height + 1.1, depth + length * 0.26, 0.75, 2.25, 0.82, 0x715b4c);
        } else if (doors === 1) {
          for (const side of [-1, 1]) {
            add(along + side * width * 0.31, y + 1.63, face - 0.05, width * 0.22, 1.05, 0.11,
              side > 0 && variant !== 1 ? 0x434b45 : 0x695741);
          }
          if (type === 'diner') add(along, y + 2.48, face - 0.65, width * 0.9, 0.19, 1.36, trim, -0.11);
        }
      }

      if (building.sign !== false) {
        const sign = new THREE.Mesh(panel, signMaterial(type, variant, lit));
        const rooftop = rooftopSign(building);
        if (rooftop) {
          const { panel: plate, posts } = rooftop;
          add(plate.x, plate.y, plate.z, plate.width, plate.height, plate.length, 0x4e483d);
          for (const post of posts) {
            add(post.x, post.y, post.z, post.width, post.height, post.length, 0x6d6352);
          }
          sign.position.set(plate.x, plate.y, plate.z - plate.length / 2 - 0.004);
          sign.scale.set(plate.width - 0.08, plate.height - 0.08, 1);
        } else {
          // On the wall below the roof, or on a shop's false front above it.
          const signWidth = type === 'works' ? 4.5 : type === 'shop' ? Math.min(width * 0.7, 6) : 3.4;
          const signY = y + height + (type === 'shop' ? 0.66 : -0.60);
          // Clear of a shop's false front or an adobe parapet.
          const out = type === 'shop' ? 0.16 : building.modular?.style === 'adobe' ? 0.2 : 0;
          add(along, signY, face - out - 0.0325, signWidth + 0.10, 1.04, 0.065, 0x4e483d);
          sign.position.set(along, signY, face - out - 0.069);
          sign.scale.set(signWidth, 0.96, 1);
        }
        sign.rotation.y = Math.PI;
        group.add(sign);
        signs.push(sign);
      }

      if (type === 'fuel') {
        const { depth: pz, y: pumpsY } = building.forecourt ?? { depth: 19, y: building.pumpsY };
        const canopyY = pumpsY + 3.65;
        for (const side of [-1, 1]) {
          const x = along + side * 4;
          add(x, pumpsY + 0.13, pz, 1.75, 0.26, 1.19, 0x8b8270);
          add(x, pumpsY + 0.72, pz, 0.68, 1.3, 0.52, trim);
          add(x, pumpsY + 1.1, pz - 0.27, 0.54, 0.26, 0.06, 0xc5bb9d);
          const postX = along + side * 5.25;
          const postY = ground(postX, pz + 2);
          add(postX, (postY + canopyY) / 2, pz + 2, 0.28, canopyY - postY, 0.29, 0x72695a);
        }
        add(along, canopyY, pz, 12, 0.35, 6.4, trim);
        add(along, canopyY + 0.23, pz, 11.85, 0.13, 6.29, roof);
      }
    }
    // Gallery and town lots have no gravel yard or roadside marker.
    if (!site.gallery && !site.city) {
      const first = site.buildings[0];
      const markerX = -site.entry + (site.entry > 0 ? -5 : 5);
      const markerZ = 12.5;
      const pole = ground(markerX, markerZ);
      add(markerX, pole + 2.25, markerZ, 0.24, 4.5, 0.28, 0x655d51);
      add(markerX, pole + 4.6, markerZ, 0.18, 0.92, 2.55, 0x6d6352);
      for (const side of [-1, 1]) {
        const marker = new THREE.Mesh(panel, signMaterial(first.type, first.variant, lit));
        marker.rotation.y = side * Math.PI / 2;
        marker.position.set(markerX + side * 0.1, pole + 4.6, markerZ);
        marker.scale.set(2.52, 0.89, 1);
        group.add(marker);
      }
    }

    function drawBoxes(boxParts, material = boxesMaterial) {
      // Each box knows its building's base and roof height, for grime near the ground and under the roof.
      const geometry = cube.clone();
      const span = new Float32Array(boxParts.length * 2);
      const fallback = site.buildings[0].y;
      boxParts.forEach(({ base = fallback, top = fallback + 3.2 }, i) => span.set([base, top], i * 2));
      geometry.setAttribute('buildingSpan', new THREE.InstancedBufferAttribute(span, 2));
      const mesh = new THREE.InstancedMesh(geometry, material, boxParts.length);
      boxParts.forEach(({ x, y, z, w, h, d, color, pitch }, i) => {
        transform.position.set(x, y, z);
        transform.scale.set(w, h, d);
        transform.rotation.set(pitch, 0, 0);
        transform.updateMatrix();
        mesh.setMatrixAt(i, transform.matrix);
        mesh.setColorAt(i, tint.setHex(color));
      });
      mesh.computeBoundingSphere();
      group.add(mesh);
      return mesh;
    }
    if (lit && !materials.has('boxes')) {
      materials.set('boxes', applyCityLamps(boxesMaterial.clone(), lit));
    }
    const boxMaterial = lit ? materials.get('boxes') : boxesMaterial;
    const meshes = parts.length ? [drawBoxes(parts, boxMaterial)] : [];
    for (const [key, batch] of surfaces) meshes.push(drawBoxes(batch, materials.get(key)));
    const interior = interiors.length ? drawBoxes(interiors, boxMaterial) : null;
    if (interior) interior.visible = false;
    let near = true;

    const lotPositions = [];
    const lotIndices = [];
    const lotColors = [];
    const dirt = new THREE.Color(0x80735e);
    function gravel(left, right, front, back, columns, rows, driveway = false) {
      const start = lotPositions.length / 3;
      for (let z = 0; z <= rows; z++) {
        for (let x = 0; x <= columns; x++) {
          const along = left + (right - left) * x / columns;
          const depth = front + (back - front) * z / rows;
          const fade = Math.sin(along * 1.84 + depth * 2.66 + site.detail * 16);
          const broad = Math.sin(along * 0.38 - depth * 0.29);
          tint.copy(dirt).multiplyScalar(0.85 + 0.075 * fade + 0.12 * broad);
          const edge = Math.min(along - left, right - along,
            driveway ? (depth - front) + 1.5 : back - depth,
            driveway || Math.abs(along - site.entry) < 3.6 ? 5 : depth - front);
          const opacity = THREE.MathUtils.smoothstep(edge + fade * 0.65, 0, driveway ? 1.6 : 4.1);
          lotColors.push(tint.r, tint.g, tint.b, opacity);
          lotPositions.push(along, ground(along, depth) + 0.14, depth);
          if (x < columns && z < rows) {
            const a = start + z * (columns + 1) + x;
            lotIndices.push(a, a + columns + 1, a + 1, a + 1, a + columns + 1, a + columns + 2);
          }
        }
      }
    }
    // Gallery and town lots have no gravel yard or roadside marker.
    if (!site.gallery && !site.city) {
      // About 2 m cells, finer than the terrain's 4 m grid, so the yard's facets follow the ground
      // closely enough that the sand never pokes through it.
      gravel(-HALF_FRONTAGE, HALF_FRONTAGE, LOT_FRONT, LOT_BACK, 30, 15);
      gravel(site.entry - 4.1, site.entry + 4.1, 4.8, LOT_FRONT, 4, 4, true);
    }
    const gravelGeometry = new THREE.BufferGeometry();
    gravelGeometry.setAttribute('position', new THREE.Float32BufferAttribute(lotPositions, 3));
    gravelGeometry.setAttribute('color', new THREE.Float32BufferAttribute(lotColors, 4));
    gravelGeometry.setIndex(lotIndices);
    gravelGeometry.computeVertexNormals();
    if (lotIndices.length) group.add(new THREE.Mesh(gravelGeometry, lotMaterial));
    return {
      group,
      update(camera) {
        const distance = (camera.x - site.x) ** 2 + (camera.z - site.z) ** 2;
        if (site.city && near !== distance < 240 ** 2) {
          // Beyond about 240 m a town site hides its signs and fittings; the settlement batches
          // swap its buildings to plain boxes.
          near = !near;
          for (const mesh of [...meshes, ...signs]) mesh.visible = near;
        }
        if (!interior) return;
        // A town site groups the buildings of a chunk that face one way, so it reaches further.
        const reach = site.city ? 160 : 100;
        interior.visible = near && distance < reach ** 2;
      },
      dispose() {
        for (const mesh of [...meshes, interior].filter(Boolean)) {
          mesh.geometry.dispose();
          mesh.dispose();
        }
        gravelGeometry.dispose();
      },
    };
  };
}
