import { applyCityLamps } from './city-lamps.js?v=lit-surfaces-2';
import * as THREE from 'three';
import { cityLightFixtures } from './city-lighting.js?v=lit-surfaces-2';
import { randomAt } from './terrain-noise.js?v=lit-surfaces-2';

export function createCityStreet(gallery, originX, originZ, pavementLight = { value: 0 }, cityLamps = null) {
  const lamps = cityLightFixtures(gallery).filter(fixture => fixture.kind !== 'ceiling');
  const lampStrengths = [];
  const positions = [];
  const colors = [];
  const triangles = [];
  const color = new THREE.Color();
  function patch(left, front, right, back, lift, hex, wear = 0) {
    const columns = Math.ceil((right - left) / 4);
    const rows = Math.ceil((back - front) / 4);
    const first = positions.length / 3;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= columns; i++) {
        const x = left + (right - left) * i / columns;
        const z = front + (back - front) * j / rows;
        positions.push(gallery.x - originX + x, gallery.y + lift, gallery.z - originZ + z);
        color.setHex(hex).multiplyScalar(1 - wear * randomAt(Math.round(x * 4), Math.round(z * 4), 191));
        colors.push(color.r, color.g, color.b);
        let light = 0;
        for (const lamp of lamps) {
          const radius = lamp.kind === 'street' ? 10 : 3.5;
          const fade = Math.max(0, 1 - Math.hypot(x - lamp.x, (z - lamp.z) / 0.84) / radius);
          light += 0.53 * fade * fade;
        }
        lampStrengths.push(light);
        if (i < columns && j < rows) {
          const a = first + j * (columns + 1) + i;
          const b = a + columns + 1;
          triangles.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
  }

  for (const { left, right, front, back, eastWest } of gallery.streets) {
    patch(left, front, right, back, 0.035, 0x66615a, 0.30);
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

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('cityLampStrength', new THREE.Float32BufferAttribute(lampStrengths, 1));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = shader => {
    shader.uniforms.cityLampPower = pavementLight;
    shader.vertexShader = `attribute float cityLampStrength;
      varying float cityLamp;
      ${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\ncityLamp = cityLampStrength;');
    shader.fragmentShader = `uniform float cityLampPower;
      varying float cityLamp;
      ${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      // Light the pavement's own colour, so lane markings and wear stay visible under the lamps.
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.74, 0.41) * 2.6 * cityLamp * cityLampPower;`);
  };
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geometry, material));

  // Street furniture and the bus shelter catch the nearby lamps at night.
  const objectMaterial = cityLamps ? applyCityLamps(new THREE.MeshLambertMaterial(), cityLamps) : new THREE.MeshLambertMaterial();
  const shapes = {
    box: new THREE.BoxGeometry(),
    trunk: new THREE.CylinderGeometry(0.32, 0.50, 1, 7),
    leaf: new THREE.IcosahedronGeometry(0.5, 1),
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
      transform.rotation.set(0, 0, prop.tilt);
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
      geometry.dispose();
      material.dispose();
      objectMaterial.dispose();
      for (const batch of batches) batch.dispose();
      for (const shape of Object.values(shapes)) shape.dispose();
    },
  };
}
