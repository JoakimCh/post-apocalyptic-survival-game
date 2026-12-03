import { applyCityLamps } from './city-lamps.js?v=switchback-mountain-1';
import * as THREE from 'three';
import { cityLightFixtures } from './city-lighting.js?v=switchback-mountain-1';
import { randomAt } from './terrain-noise.js?v=switchback-mountain-1';

export function createCityStreet(gallery, originX, originZ, pavementLight = { value: 0 }, cityLamps = null) {
  const lamps = cityLightFixtures(gallery).filter(fixture => fixture.kind !== 'ceiling');
  const color = new THREE.Color();
  // Two meshes share one vertex layout: the pavement itself, and sand drifts whose ragged edges
  // come from discarding pixels (kept apart so the large pavement keeps early depth testing).
  const meshes = { pavement: newMeshData(), drift: newMeshData() };
  let target = meshes.pavement;
  function vertex(x, z, lift, hex, wear, cover = 0) {
    target.positions.push(gallery.x - originX + x, gallery.y + lift, gallery.z - originZ + z);
    color.setHex(hex).multiplyScalar(1 - wear * randomAt(Math.round(x * 4), Math.round(z * 4), 191));
    target.colors.push(color.r, color.g, color.b);
    let light = 0;
    for (const lamp of lamps) {
      const radius = lamp.kind === 'street' ? 10 : 3.5;
      const fade = Math.max(0, 1 - Math.hypot(x - lamp.x, (z - lamp.z) / 0.84) / radius);
      light += 0.53 * fade * fade;
    }
    target.lampStrengths.push(light);
    target.cover.push(cover);
    return target.positions.length / 3 - 1;
  }
  // `cover(x, z)` is only used by drifts: how much of the ground the sand hides there (0 to 1).
  function patch(left, front, right, back, lift, hex, wear = 0, cover = null) {
    const columns = Math.ceil((right - left) / 4);
    const rows = Math.ceil((back - front) / 4);
    const first = target.positions.length / 3;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= columns; i++) {
        const x = left + (right - left) * i / columns;
        const z = front + (back - front) * j / rows;
        vertex(x, z, lift, hex, wear, cover ? cover(x, z) : 0);
        if (i < columns && j < rows) {
          const a = first + j * (columns + 1) + i;
          const b = a + columns + 1;
          target.triangles.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
  }
  // A thin quad between two points, for cracks.
  function segment(x0, z0, x1, z1, width, lift, hex) {
    const length = Math.hypot(x1 - x0, z1 - z0) || 1;
    const nx = -(z1 - z0) / length * width / 2;
    const nz = (x1 - x0) / length * width / 2;
    const a = vertex(x0 + nx, z0 + nz, lift, hex, 0);
    const b = vertex(x0 - nx, z0 - nz, lift, hex, 0);
    const c = vertex(x1 + nx, z1 + nz, lift, hex, 0);
    const d = vertex(x1 - nx, z1 - nz, lift, hex, 0);
    target.triangles.push(a, c, b, c, d, b);
  }

  // Patched and cracked asphalt: dark repairs, and branching cracks that wander across the lanes.
  function weather(left, front, right, back, salt) {
    const area = (right - left) * (back - front);
    const at = (i, k) => randomAt(i, salt + k, gallery.id ?? 0);
    for (let i = 0; i < Math.round(area / 260); i++) {
      const width = 1.4 + at(i, 1) * 2.8;
      const depth = 0.9 + at(i, 2) * 1.8;
      const x = left + at(i, 3) * (right - left - width);
      const z = front + at(i, 4) * (back - front - depth);
      patch(x, z, x + width, z + depth, 0.040, at(i, 5) > 0.5 ? 0x4f4b46 : 0x58534c, 0.12);
    }
    const inside = (x, z) => x > left + 0.2 && x < right - 0.2 && z > front + 0.2 && z < back - 0.2;
    for (let i = 0; i < Math.round(area / 55); i++) {
      let x = left + at(i, 11) * (right - left);
      let z = front + at(i, 12) * (back - front);
      let heading = at(i, 13) * Math.PI * 2;
      const steps = 3 + Math.floor(at(i, 14) * 7);
      for (let s = 0; s < steps; s++) {
        heading += (at(i * 16 + s, 15) - 0.5) * 1.3;
        const step = 0.5 + at(i * 16 + s, 16) * 1.1;
        const nx = x + Math.cos(heading) * step;
        const nz = z + Math.sin(heading) * step;
        if (!inside(nx, nz)) break;
        segment(x, z, nx, nz, 0.045 + at(i * 16 + s, 17) * 0.04, 0.043, 0x3b3833);
        // An occasional short branch.
        if (at(i * 16 + s, 18) > 0.8) {
          const branch = heading + (at(i * 16 + s, 19) > 0.5 ? 1 : -1) * 0.9;
          const bx = x + Math.cos(branch) * step * 0.7;
          const bz = z + Math.sin(branch) * step * 0.7;
          if (inside(bx, bz)) segment(x, z, bx, bz, 0.035, 0.043, 0x3b3833);
        }
        x = nx;
        z = nz;
      }
    }
  }

  for (const [index, { left, right, front, back, eastWest }] of gallery.streets.entries()) {
    patch(left, front, right, back, 0.035, 0x66615a, 0.30);
    weather(left, front, right, back, 3100 + index * 40);
    if (eastWest) {
      for (const [from, to] of [[left, -66], [-56, 49], [59, right]]) {
        for (const [side, cutLeft, cutRight] of [[-1, -14, -4], [1, -51, -37]]) {
          const z0 = side < 0 ? front - 2 : back;
          const z1 = side < 0 ? front : back + 2;
          for (const [a, b] of [[from, Math.min(to, cutLeft)], [Math.max(from, cutRight), to]]) {
            if (a < b) patch(a, z0, b, z1, 0.047, 0x999084, 0.18);
          }
        }
        for (let x = from + 1; x + 3 < to; x += 7) {
          patch(x, -0.09, x + 2.8, 0.09, 0.052, 0xcaad67, 0.26);
        }
      }
    } else {
      const center = (left + right) / 2;
      for (let z = front + 4; z + 3 < back - 3; z += 7) {
        patch(center - 0.09, z, center + 0.09, z + 2.8, 0.052, 0xcaad67, 0.26);
      }
      const crossing = front < 0 ? back - 1.8 : front + 1.1;
      for (let x = left + 1; x < right - 0.5; x += 1.3) {
        patch(x, crossing, x + 0.65, crossing + 0.7, 0.052, 0xd5ccba, 0.29);
      }
    }
  }

  // Paved walks reach each parcel; the first is deliberately wide for the fuel forecourt.
  for (const site of gallery.buildings) {
    const building = site.buildings[0];
    const side = site.backZ;
    const center = site.x - gallery.x + side * (-building.width / 2 + building.modular.door + 1);
    const front = site.z - gallery.z;
    const halfWidth = building.type === 'fuel' ? 7.0 : 1.35;
    patch(center - halfWidth, Math.min(front, side * 7), center + halfWidth, Math.max(front, side * 7),
      0.046, 0x8c8476, 0.22);
  }

  for (const { left, front, right, back, lift, color, wear } of gallery.outdoors.surfaces) {
    patch(left, front, right, back, lift, color, wear);
  }

  // Sand blown in from the desert: along the curbs, and deep where the streets run out of town.
  target = meshes.drift;
  const SAND = 0xa88e6a;
  for (const { left, right, front, back, eastWest } of gallery.streets) {
    const end = (distance, depth) => Math.max(0, 1 - distance / depth);
    if (eastWest) {
      patch(left, front, right, front + 2.2, 0.056, SAND, 0.12, (x, z) => 0.55 * end(z - front, 2.2) + 0.35 * end(x - left, 14) + 0.35 * end(right - x, 14));
      patch(left, back - 1.6, right, back, 0.056, SAND, 0.12, (x, z) => 0.42 * end(back - z, 1.6) + 0.35 * end(x - left, 14) + 0.35 * end(right - x, 14));
      for (const [from, to] of [[left, left + 14], [right - 14, right]]) {
        patch(from, front + 2.2, to, back - 1.6, 0.056, SAND, 0.12, (x) => 0.85 * Math.max(end(x - left, 14), end(right - x, 14)));
      }
    } else {
      const outer = front < 0 ? front : back;
      const depth = 12;
      const from = front < 0 ? front : back - depth;
      patch(left, from, right, from + depth, 0.056, SAND, 0.12, (x, z) => 0.95 * end(Math.abs(z - outer), depth) + 0.3 * end(x - left, 2));
      patch(left, front, left + 1.8, back, 0.0555, SAND, 0.12, (x, z) => 0.5 * end(x - left, 1.8));
    }
  }

  const geometries = Object.values(meshes).map(({ positions, colors, lampStrengths, cover, triangles }) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('cityLampStrength', new THREE.Float32BufferAttribute(lampStrengths, 1));
    geometry.setAttribute('sandCover', new THREE.Float32BufferAttribute(cover, 1));
    geometry.setIndex(triangles);
    geometry.computeVertexNormals();
    return geometry;
  });
  const materials = [pavementMaterial(pavementLight, false), pavementMaterial(pavementLight, true)];
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geometries[0], materials[0]), new THREE.Mesh(geometries[1], materials[1]));

  // Street furniture and the bus shelter catch the nearby lamps at night.
  const objectMaterial = cityLamps ? applyCityLamps(new THREE.MeshLambertMaterial(), cityLamps) : new THREE.MeshLambertMaterial();
  const shapes = {
    box: new THREE.BoxGeometry(),
    trunk: new THREE.CylinderGeometry(0.32, 0.50, 1, 7),
    leaf: new THREE.IcosahedronGeometry(0.5, 1),
    chunk: new THREE.IcosahedronGeometry(0.5, 0),
    grass: new THREE.ConeGeometry(0.5, 1, 3),
  };
  const transform = new THREE.Object3D();
  const batches = [];
  for (const [shape, geometry] of Object.entries(shapes)) {
    const props = gallery.outdoors.props.filter(prop => prop.shape === shape);
    const instances = new THREE.InstancedMesh(geometry, objectMaterial, props.length);
    for (const [i, prop] of props.entries()) {
      transform.position.set(gallery.x - originX + prop.x, gallery.y + prop.y, gallery.z - originZ + prop.z);
      transform.scale.set(prop.width, prop.height, prop.length);
      transform.rotation.set(0, prop.yaw ?? 0, prop.tilt);
      transform.updateMatrix();
      instances.setMatrixAt(i, transform.matrix);
      instances.setColorAt(i, color.setHex(prop.color));
    }
    instances.computeBoundingSphere();
    group.add(instances);
    batches.push(instances);
  }
  return {
    mesh: group,
    dispose() {
      for (const item of [...geometries, ...materials]) item.dispose();
      objectMaterial.dispose();
      for (const batch of batches) batch.dispose();
      for (const shape of Object.values(shapes)) shape.dispose();
    },
  };
}

function newMeshData() {
  return { positions: [], colors: [], lampStrengths: [], cover: [], triangles: [] };
}

function pavementMaterial(pavementLight, drift) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = shader => {
    shader.uniforms.cityLampPower = pavementLight;
    shader.vertexShader = `attribute float cityLampStrength;
      attribute float sandCover;
      varying float cityLamp;
      varying float pavementSand;
      varying vec2 pavementSpot;
      ${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      cityLamp = cityLampStrength;
      pavementSand = sandCover;
      pavementSpot = position.xz;`);
    shader.fragmentShader = `uniform float cityLampPower;
      varying float cityLamp;
      varying float pavementSand;
      varying vec2 pavementSpot;
      float pavementHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float pavementNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(pavementHash(i), pavementHash(i + vec2(1.0, 0.0)), f.x),
          mix(pavementHash(i + vec2(0.0, 1.0)), pavementHash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      ${shader.fragmentShader}`.replace('#include <map_fragment>', `#include <map_fragment>
      ${drift ? `
      // Wind-stretched noise: the sand thins out in ragged tongues rather than a straight line.
      vec2 windSpot = vec2(pavementSpot.x * 0.35, pavementSpot.y * 0.9);
      float sandNoise = 0.65 * pavementNoise(windSpot) + 0.35 * pavementNoise(windSpot * 3.1 + 7.0);
      float sandEdge = pavementSand - sandNoise * 0.85;
      if (sandEdge < 0.0) discard;
      diffuseColor.rgb *= mix(0.88, 1.04, smoothstep(0.0, 0.25, sandEdge));` : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      // Light the pavement's own colour, so lane markings and wear stay visible under the lamps.
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.74, 0.41) * 2.6 * cityLamp * cityLampPower;`);
  };
  material.customProgramCacheKey = () => drift ? 'city-pavement-drift' : 'city-pavement';
  return material;
}
