import * as THREE from 'three';
import { createWaterMaterial } from './water-material.js?v=roadside-stops-1';
import { BRIDGE_HALF_SPAN, BRIDGE_HALF_WIDTH, WATER_LEVEL, riverPresence, riverWidth, riverX } from './regional-layout.js?v=roadside-stops-1';

export function addRegionalFeatures(scene, region, drawDistance) {
  const { crossingX, crossingZ, bridgeHeight } = region;
  const span = 2 * BRIDGE_HALF_SPAN;
  const width = 2 * BRIDGE_HALF_WIDTH;
  const deck = new THREE.BoxGeometry(span, 1.35, width);
  const asphalt = new THREE.MeshLambertMaterial({ color: 0x514b42 });
  const concrete = new THREE.MeshLambertMaterial({ color: 0x8b8172 });
  const crossing = new THREE.Mesh(deck, [concrete, concrete, asphalt, concrete, concrete, concrete]);
  crossing.position.set(crossingX, bridgeHeight - 0.675, crossingZ);
  scene.add(crossing);

  const paint = new THREE.MeshLambertMaterial({ color: 0xa88836 });
  const dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(3.5, 0.018, 0.14), paint, Math.floor(span / 9));
  const transform = new THREE.Matrix4();
  for (let i = 0; i < dashes.count; i++) {
    dashes.setMatrixAt(i, transform.makeTranslation(crossingX - BRIDGE_HALF_SPAN + 4.5 + i * 9, bridgeHeight + 0.015, crossingZ));
  }
  scene.add(dashes);

  const piers = new THREE.InstancedMesh(new THREE.BoxGeometry(2.3, 1, 6), concrete, 4);
  for (let i = 0; i < piers.count; i++) {
    transform.makeScale(1, bridgeHeight, 1);
    transform.setPosition(crossingX + (i - 1.5) * 34, bridgeHeight / 2 - 1, crossingZ);
    piers.setMatrixAt(i, transform);
  }
  scene.add(piers);

  const positions = [];
  const indices = [];
  const extent = region.halfExtent + 2100;
  const segments = Math.ceil(2 * extent / 8);
  for (let i = 0; i <= segments; i++) {
    const z = crossingZ - extent + 2 * extent * i / segments;
    const x = riverX(z, region);
    const presence = riverPresence(z, region);
    const west = (riverWidth(z, region, -1) + 6) * presence;
    const east = (riverWidth(z, region, 1) + 6) * presence;
    positions.push(x - west, WATER_LEVEL, z, x + east, WATER_LEVEL, z);
    if (i > 0) {
      const a = 2 * (i - 1);
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const river = new THREE.BufferGeometry();
  river.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  river.setIndex(indices);
  river.computeVertexNormals();
  scene.add(new THREE.Mesh(river, createWaterMaterial(drawDistance)));
}
