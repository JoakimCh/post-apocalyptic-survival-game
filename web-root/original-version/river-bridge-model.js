import { masonryArch, roadBridgeStyle, throughTruss } from '../shared/bridge-structures.js?v=roadside-19';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt } from '../shared/terrain.js?v=roadside-19';
import { railSpan } from './road-vehicles.js?v=roadside-19';
import { riverBridgesInRegion } from '../shared/river-bridge.js?v=roadside-19';
import { REGION_SIZE } from '../shared/region-warp.js?v=roadside-19';

// Builds the river bridges near the player, each once. `prepare(material)` lets the caller adjust the
// materials (the lantern's light, the stencil). Returns `update(x, z, range)`, which shows only the
// bridges within `range` metres, so none hangs in the air beyond the loaded terrain.
export function addRiverBridges(scene, seed, prepare = () => {}) {
  // Bridges are built as the player comes near their rivers, which are planned basin by basin.
  const built = new Map();
  const groups = [];
  const update = (x, z, range) => {
    const reach = (range + 400) / REGION_SIZE;
    const u = x / REGION_SIZE, v = z / REGION_SIZE;
    for (const bridge of riverBridgesInRegion(u - reach, v - reach, u + reach, v + reach, seed)) {
      if (built.has(bridge)) continue;
      const group = build(bridge);
      built.set(bridge, group);
      groups.push(group);
    }
    for (const group of groups) {
      group.visible = Math.hypot(group.position.x - x, group.position.z - z) < range + 60;
    }
  };
  const asphalt = new THREE.MeshLambertMaterial({ color: 0x53514b });
  const concrete = new THREE.MeshLambertMaterial({ color: 0x8b8576, side: THREE.DoubleSide });
  const painted = new THREE.MeshLambertMaterial({ vertexColors: true });
  const metal = new THREE.MeshLambertMaterial({ color: 0x746d61 });
  const box = new THREE.BoxGeometry();
  const column = new THREE.CylinderGeometry(0.83, 1.08, 1, 8);
  const masonry = new THREE.MeshLambertMaterial({ color: 0x98836a, side: THREE.DoubleSide });
  const concreteTone = new THREE.Color();
  const concreteMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  for (const material of [asphalt, concrete, painted, metal, masonry, concreteMaterial]) prepare(material);
  const transform = new THREE.Object3D();
  transform.rotation.order = 'YXZ';
  function build(bridge) {
    const { center, positions, indices, rows, rails } = bridge;
    const style = roadBridgeStyle(seed, bridge);
    const length = 2 * (bridge.halfSpan + 2);
    const centers = rows.map(([a, b]) => ({ x: (a.x + b.x) / 2, y: a.y, z: (a.z + b.z) / 2 }));
    const pose = metres => {
      const t = Math.max(0, Math.min(1, metres / length)) * (centers.length - 1);
      const i = Math.min(Math.floor(t), centers.length - 2), f = t - i;
      const a = centers[i], b = centers[i + 1];
      return { x: a.x + (b.x - a.x) * f, y: a.y, z: a.z + (b.z - a.z) * f,
        yaw: Math.atan2(b.x - a.x, b.z - a.z) };
    };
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
    const edgeMarkings = [];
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
      if (row % 2) quad(roadMarkings, mark(a, 0.492), mark(b, 0.492), mark(b, 0.508), mark(a, 0.508));
      for (const stripe of [0.147, 0.853]) {
        quad(edgeMarkings, mark(a, stripe - 0.005), mark(b, stripe - 0.005),
          mark(b, stripe + 0.005), mark(a, stripe + 0.005));
      }
    }
    const fascia = new THREE.BufferGeometry();
    fascia.setAttribute('position', new THREE.Float32BufferAttribute(faces, 3));
    fascia.computeVertexNormals();
    group.add(new THREE.Mesh(fascia, concrete));
    const paint = new THREE.BufferGeometry();
    paint.setAttribute('position', new THREE.Float32BufferAttribute([...roadMarkings, ...edgeMarkings], 3));
    const paintColor = new Float32Array(roadMarkings.length + edgeMarkings.length);
    const stripe = new THREE.Color();
    let offset = 0;
    for (const [vertices, color] of [[roadMarkings, 0xb7a06a], [edgeMarkings, 0x8c897f]]) {
      stripe.set(color);
      for (let i = 0; i < vertices.length; i += 3, offset += 3) stripe.toArray(paintColor, offset);
    }
    paint.setAttribute('color', new THREE.BufferAttribute(paintColor, 3));
    paint.computeVertexNormals();
    group.add(new THREE.Mesh(paint, painted));
    const supports = [];
    if (style === 'arch') {
      const stones = [];
      const openings = Math.max(3, Math.round(length / 24));
      for (let i = 0; i < openings; i++) {
        stones.push(...masonryArch(length * i / openings, length * (i + 1) / openings, pose,
          { width: 5.68, rise: 4.1 }));
      }
      for (let i = 1; i < stones.length; i += 3) {
        stones[i - 1] -= center.x;
        stones[i + 1] -= center.z;
      }
      const arches = new THREE.BufferGeometry();
      arches.setAttribute('position', new THREE.Float32BufferAttribute(stones, 3));
      arches.computeVertexNormals();
      group.add(new THREE.Mesh(arches, masonry));
    }
    function support(geometry, x, y, z, yaw, width, height, length, tint, pitch = 0) {
      transform.position.set(x - center.x, y, z - center.z);
      transform.rotation.set(pitch, yaw, 0);
      transform.scale.set(width, height, length);
      transform.updateMatrix();
      const part = geometry.clone().applyMatrix4(transform.matrix);
      const positions = part.getAttribute('position');
      const colours = new Float32Array(3 * positions.count);
      for (let i = 0; i < positions.count; i++) {
        const exposed = Math.max(0, Math.min(1, (positions.getY(i) - y) / height + 0.52));
        concreteTone.set(tint).multiplyScalar(0.77 + 0.23 * exposed).toArray(colours, i * 3);
      }
      part.setAttribute('color', new THREE.BufferAttribute(colours, 3));
      supports.push(part);
    }
    if (style === 'truss') {
      for (const part of throughTruss(2, length - 2, pose, { edge: 5.51, rise: 6.05, size: 0.37, color: 0x655e56 })) {
        support(box, part.x, part.y, part.z, part.yaw, part.w, part.h, part.d, part.color, part.pitch);
      }
    }
    const openings = Math.max(3, Math.round(length / 24));
    const supportsAt = style === 'arch' ? Array.from({ length: openings - 1 }, (_, i) => (i + 1) / openings)
      : style === 'girder' ? [0.34, 0.66] : [];
    for (const fraction of [0.035, ...supportsAt, 0.965]) {
      if (style === 'arch' && fraction >= 0.1 && fraction <= 0.9) {
        const at = pose(fraction * length);
        const bottom = heightAt(at.x, at.z, seed, { kind: 'mosaic' }) - 1;
        const height = Math.max(0.5, at.y - 4.6 - bottom);
        support(box, at.x, at.y - 4.6 - height / 2, at.z, at.yaw, 11.35, height, 2.85, 0x97836a);
        continue;
      }
      const row = Math.round((rows.length - 1) * fraction);
      const [a, b] = rows[row];
      const x = (a.x + b.x) / 2;
      const z = (a.z + b.z) / 2;
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      if (fraction < 0.1 || fraction > 0.9) {
        const bottom = heightAt(x, z, seed, { kind: 'mosaic' }) - 1.5;
        const height = Math.max(0.5, a.y - 0.9 - bottom);
        support(box, x, a.y - 0.9 - height / 2, z, yaw, 4.1, height, 12.3, 0x8c8577);
        continue;
      }
      support(box, x, a.y - 1.52, z, yaw, 2.65, 0.76, 10.2, 0x8d8779);
      for (const span of [0.24, 0.76]) {
        const px = a.x + (b.x - a.x) * span;
        const pz = a.z + (b.z - a.z) * span;
        const bottom = heightAt(px, pz, seed, { kind: 'mosaic' }) - 0.65;
        const height = Math.max(0.5, a.y - 1.75 - bottom);
        support(column, px, a.y - 1.75 - height / 2, pz, yaw, 1, height, 1.34, 0x938c7d);
      }
    }
    const substructure = mergeGeometries(supports);
    for (const part of supports) part.dispose();
    group.add(new THREE.Mesh(substructure, concreteMaterial));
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
    return group;
  }
  return update;
}
