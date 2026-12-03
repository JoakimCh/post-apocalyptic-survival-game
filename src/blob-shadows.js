import * as THREE from 'three';
import { contactShadowGeometry, contactShadowMaterial } from './vegetation.js?v=switchback-mountain-1';

// A soft contact shadow under a moving object (the survivor or the car). It lies on the ground
// below, tilts with the slope, and fades and spreads as the object rises.
export function createBlobShadow(scene, { radiusX, radiusZ, opacity = 0.5, fadeHeight = 8 }) {
  const mesh = new THREE.Mesh(contactShadowGeometry(), contactShadowMaterial(opacity, 70, 110));
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  scene.add(mesh);
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const tilt = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  return {
    mesh,
    // `ground(x, z)` gives the surface height; `surfaceY` overrides it when standing on an object.
    place({ x, y, z, yaw = 0, ground, surfaceY = null, enabled = true }) {
      const groundY = surfaceY ?? ground(x, z);
      const height = Math.max(0, y - groundY);
      mesh.visible = enabled && height < fadeHeight;
      if (!mesh.visible) return;
      // Flat on objects; on terrain, follow the slope.
      if (surfaceY === null) {
        normal.set(ground(x - 1, z) - ground(x + 1, z), 2, ground(x, z - 1) - ground(x, z + 1)).normalize();
      } else {
        normal.copy(up);
      }
      tilt.setFromUnitVectors(up, normal);
      turn.setFromAxisAngle(up, yaw);
      mesh.quaternion.copy(tilt).multiply(turn);
      const spread = 1 + 0.6 * height / fadeHeight;
      mesh.scale.set(radiusX * spread, 1, radiusZ * spread);
      mesh.position.set(x, groundY + 0.05, z);
      mesh.material.opacity = opacity * (1 - height / fadeHeight) ** 1.5;
    },
  };
}
