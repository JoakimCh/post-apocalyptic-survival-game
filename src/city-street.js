import * as THREE from 'three';
import { randomAt } from './terrain-noise.js?v=city-gallery-2';

export function createCityStreet(gallery, originX, originZ) {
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
        patch(from, front - 2, to, front, 0.047, 0x999084, 0.18);
        patch(from, back, to, back + 2, 0.047, 0x999084, 0.18);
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

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  return {
    mesh: new THREE.Mesh(geometry, material),
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
