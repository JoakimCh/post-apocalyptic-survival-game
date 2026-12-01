import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAR_LENGTH, CAR_WIDTH } from './road-vehicles.js?v=valley-roads-2';

const AXLE_Z = 1.33;
const WHEEL_RADIUS = 0.35;

function bodyShape() {
  const shape = new THREE.Shape();
  const halfLength = CAR_LENGTH * 0.5 - 0.07;
  shape.moveTo(-halfLength, 0.42);
  for (const axle of [-AXLE_Z, AXLE_Z]) {
    for (let step = 0; step <= 8; step++) {
      const angle = Math.PI * (1 - step / 8);
      shape.lineTo(axle + Math.cos(angle) * 0.40, 0.42 + Math.sin(angle) * 0.40);
    }
  }
  shape.lineTo(halfLength, 0.42);
  shape.lineTo(halfLength, 0.68);
  shape.lineTo(1.65, 0.83);
  shape.lineTo(0.71, 0.91);
  shape.lineTo(-1.43, 0.88);
  shape.lineTo(-halfLength, 0.76);
  shape.closePath();
  const width = CAR_WIDTH - 0.12;
  return new THREE.ExtrudeGeometry(shape, {
    depth: width, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.055, bevelSegments: 1,
  }).translate(0, 0, -width / 2).rotateY(Math.PI / 2);
}

function makeCabin() {
  const cabin = new THREE.BoxGeometry(1.42, 0.51, 1.9);
  const vertices = cabin.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    if (vertices.getY(i) > 0) {
      const z = vertices.getZ(i);
      vertices.setX(i, vertices.getX(i) * 0.85);
      vertices.setZ(i, z * (z < 0 ? 0.57 : 0.82));
    }
  }
  cabin.computeVertexNormals();
  return cabin;
}

export function createVehicleModels() {
  const body = bodyShape();
  const cabin = makeCabin();
  const roof = new THREE.BoxGeometry(1.24, 0.09, 1.40);
  const bumper = new THREE.BoxGeometry(1.69, 0.16, 0.21);
  const lamp = new THREE.BoxGeometry(0.34, 0.13, 0.05);
  const grille = new THREE.BoxGeometry(0.84, 0.18, 0.075);
  const plate = new THREE.BoxGeometry(0.39, 0.13, 0.055);
  const rocker = new THREE.BoxGeometry(0.045, 0.11, 1.86);
  const pillar = new THREE.BoxGeometry(0.060, 0.49, 0.11);
  const handle = new THREE.BoxGeometry(0.019, 0.043, 0.14);
  const mirror = new THREE.BoxGeometry(0.17, 0.11, 0.16);
  const tire = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.23, 14).rotateZ(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(0.195, 0.195, 0.023, 12).rotateZ(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(0.072, 0.072, 0.025, 8).rotateZ(Math.PI / 2);
  const material = color => new THREE.MeshLambertMaterial({ color });
  const paint = [0x657b6c, 0x85513b, 0x65644d, 0x694637].map(material);
  const rubber = material(0x252320);
  const glass = material(0x39535c);
  const black = material(0x2c3230);
  const bareMetal = material(0x65615b);
  const headlights = material(0xdbcc9d);
  const tailLights = material(0xb24835);
  const signal = material(0xb87330);
  const plates = material(0xb5ad86);
  const vertexPaint = new THREE.MeshLambertMaterial({ vertexColors: true });
  const shellCache = new Map();
  const wheelCache = new Map();

  function bake(group) {
    group.updateMatrixWorld(true);
    const pieces = group.children.map(mesh => {
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      geometry.applyMatrix4(mesh.matrixWorld);
      const colors = new THREE.Float32BufferAttribute(geometry.attributes.position.count * 3, 3);
      const { r, g, b } = mesh.material.color;
      for (let i = 0; i < colors.count; i++) colors.setXYZ(i, r, g, b);
      geometry.setAttribute('color', colors);
      return geometry;
    });
    const geometry = mergeGeometries(pieces);
    for (const piece of pieces) piece.dispose();
    return new THREE.Mesh(geometry, vertexPaint);
  }

  function add(parent, geometry, surface, x, y, z) {
    const part = new THREE.Mesh(geometry, surface);
    part.position.set(x, y, z);
    parent.add(part);
    return part;
  }

  function buildShell(wreckStyle) {
    const shell = new THREE.Group();
    const wreck = wreckStyle !== null;
    const color = paint[wreck ? wreckStyle + 1 : 0];
    const part = (geometry, surface, x, y, z) => add(shell, geometry, surface, x, y, z);
    part(body, color, 0, 0, 0);
    const windows = part(cabin, wreck ? black : glass, 0, 1.10, 0.12);
    if (wreckStyle === 1) windows.rotation.z = 0.12;
    part(roof, color, 0, 1.35, 0.25);
    part(bumper, black, 0, 0.47, -2.04).rotation.y = wreck ? 0.18 : 0;
    part(bumper, black, 0, 0.47, 2.04);
    part(grille, black, 0, 0.65, -2.04);
    part(plate, wreck ? bareMetal : plates, 0, 0.62, 2.08);
    for (const side of [-1, 1]) {
      part(lamp, wreck ? bareMetal : headlights, side * 0.62, 0.67, -2.06);
      part(lamp, tailLights, side * 0.61, 0.68, 2.07);
      const indicator = part(lamp, signal, side * 0.78, 0.67, 2.07);
      indicator.scale.x = 0.25;
      part(rocker, black, side * 0.89, 0.55, 0);
      part(pillar, color, side * 0.66, 1.10, 0.26).rotation.z = side * 0.20;
      part(handle, bareMetal, side * 0.90, 0.80, 0.20);
      if (!wreck) part(mirror, black, side * 0.83, 1.04, -0.52);
    }
    const baked = bake(shell);
    if (wreck) {
      baked.rotation.set(wreckStyle === 0 ? -0.10 : 0.06, 0, wreckStyle === 2 ? -0.18 : 0.08);
      baked.position.y = -0.14;
    }
    return baked;
  }

  function buildWheel(side) {
    const wheel = new THREE.Group();
    add(wheel, tire, rubber, 0, 0, 0);
    add(wheel, rim, bareMetal, side * 0.115, 0, 0);
    add(wheel, hub, black, side * 0.13, 0, 0);
    return bake(wheel);
  }

  return (wreckStyle = null) => {
    const group = new THREE.Group();
    if (!shellCache.has(wreckStyle)) shellCache.set(wreckStyle, buildShell(wreckStyle));
    group.add(shellCache.get(wreckStyle).clone());
    const wheels = [];
    for (const side of [-1, 1]) {
      if (!wheelCache.has(side)) wheelCache.set(side, buildWheel(side));
      for (const z of [-AXLE_Z, AXLE_Z]) {
        if (wreckStyle === 2 && side > 0 && z < 0) continue;
        const mount = new THREE.Group();
        const spinner = wheelCache.get(side).clone();
        mount.position.set(side * 0.84, WHEEL_RADIUS, z);
        mount.add(spinner);
        group.add(mount);
        wheels.push({ mount, tire: spinner, front: z < 0 });
      }
    }
    return { group, wheels };
  };
}
