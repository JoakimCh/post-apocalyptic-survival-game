import * as THREE from 'three';
import { heightAt } from './terrain.js?v=rivers-7';
import { railSpan } from './road-vehicles.js?v=rivers-7';
import { riverBridges } from './river-bridge.js?v=rivers-7';

export function addRiverBridges(scene, seed) {
  const bridges = riverBridges(seed);
  if (!bridges.length) return;
  const asphalt = new THREE.MeshLambertMaterial({ color: 0x53514b });
  const concrete = new THREE.MeshLambertMaterial({ color: 0x8b8576, side: THREE.DoubleSide });
  const painted = new THREE.MeshLambertMaterial({ color: 0xb7a06a });
  const metal = new THREE.MeshLambertMaterial({ color: 0x746d61 });
  const box = new THREE.BoxGeometry();
  const transform = new THREE.Object3D();
  transform.rotation.order = 'YXZ';
  for (const { center, positions, indices, rows, rails } of bridges) {
    const group = new THREE.Group();
    group.position.set(center.x, 0.025, center.z);
    const top = new THREE.BufferGeometry();
    top.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    top.setIndex(new THREE.BufferAttribute(indices, 1));
    top.computeVertexNormals();
    group.add(new THREE.Mesh(top, asphalt));

    // A continuous fascia under the deck and a segmented centre stripe.
    const faces = [];
    const roadMarkings = [];
    const quad = (target, a, b, c, d) => target.push(...a, ...b, ...c, ...a, ...c, ...d);
    const local = (p, dy = 0) => [p.x - center.x, p.y + dy, p.z - center.z];
    const mark = ([a, b], t) => local({ x: a.x + (b.x - a.x) * t, y: a.y,
      z: a.z + (b.z - a.z) * t }, 0.024);
    for (let row = 1; row < rows.length; row++) {
      const a = rows[row - 1];
      const b = rows[row];
      for (let side = 0; side < 2; side++) {
        const p = a[side], q = b[side];
        quad(faces, local(p), local(q), local(q, -1.25), local(p, -1.25));
      }
      quad(faces, local(a[0], -1.25), local(a[1], -1.25), local(b[1], -1.25), local(b[0], -1.25));
      if (row % 2) quad(roadMarkings, mark(a, 0.49), mark(b, 0.49), mark(b, 0.51), mark(a, 0.51));
    }
    for (const [data, material] of [[faces, concrete], [roadMarkings, painted]]) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(data, 3));
      geometry.computeVertexNormals();
      group.add(new THREE.Mesh(geometry, material));
    }
    const supports = new THREE.InstancedMesh(box, concrete, 4);
    for (const [i, fraction] of [0.045, 0.34, 0.66, 0.955].entries()) {
      const row = Math.round((rows.length - 1) * fraction);
      const [a, b] = rows[row];
      const x = (a.x + b.x) / 2;
      const z = (a.z + b.z) / 2;
      const ground = heightAt(x, z, seed, { kind: 'mosaic' }) - 1;
      const height = Math.max(0.5, a.y - 0.9 - ground);
      transform.position.set(x - center.x, a.y - 0.9 - height / 2, z - center.z);
      transform.rotation.set(0, Math.atan2(b.x - a.x, b.z - a.z), 0);
      transform.scale.set(3.2, height, 11.4);
      transform.updateMatrix();
      supports.setMatrixAt(i, transform.matrix);
    }
    supports.computeBoundingSphere();
    group.add(supports);
    const guard = new THREE.InstancedMesh(box, metal, rails.length * 2);
    for (const [i, rail] of rails.entries()) {
      const span = railSpan(rail);
      transform.position.set(span.x - center.x, span.y, span.z - center.z);
      transform.rotation.set(span.pitch, span.yaw, 0);
      transform.scale.set(0.2, 0.24, span.length + 0.055);
      transform.updateMatrix();
      guard.setMatrixAt(i * 2, transform.matrix);
      transform.position.set(rail.a.x - center.x, rail.a.y + 0.36, rail.a.z - center.z);
      transform.rotation.set(0, span.yaw, 0);
      transform.scale.set(0.16, 0.83, 0.16);
      transform.updateMatrix();
      guard.setMatrixAt(i * 2 + 1, transform.matrix);
    }
    guard.computeBoundingSphere();
    group.add(guard);
    scene.add(group);
  }
}
