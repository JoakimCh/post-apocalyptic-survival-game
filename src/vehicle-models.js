import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAR_LENGTH, CAR_WIDTH, WRECK_TYPES } from './road-vehicles.js?v=mountain-river-1';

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
  const rubber = material(0x252320);
  const glass = material(0x39535c);
  const black = material(0x2c3230);
  const bareMetal = material(0x65615b);
  const headlights = material(0xdbcc9d);
  const darkPaint = material(0x23262a);
  const scoop = new THREE.BoxGeometry(0.42, 0.32, 0.57);
  const scoopIntake = new THREE.BoxGeometry(0.35, 0.11, 0.09);
  const rearLip = new THREE.BoxGeometry(1.48, 0.085, 0.19);
  const exhaust = new THREE.CylinderGeometry(0.064, 0.064, 0.25, 10).rotateX(Math.PI * 0.5);
  const roundLamp = new THREE.CylinderGeometry(0.072, 0.072, 0.04, 12).rotateX(Math.PI * 0.5);
  const cargo = new THREE.BoxGeometry(1.64, 0.69, 2.08);
  const pickupBed = new THREE.BoxGeometry(0.12, 0.21, 1.52);
  const cargoDoor = new THREE.BoxGeometry(0.64, 0.39, 0.025);
  const wreckColor = [0x85513b, 0x65644d, 0x694637, 0x746a5b].map(material);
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
    const color = wreck ? wreckColor[wreckStyle] : darkPaint;
    const part = (geometry, surface, x, y, z) => add(shell, geometry, surface, x, y, z);
    part(body, color, 0, 0, 0);
    const cabinLength = [0.83, 1.17, 0.66, 0.80][wreckStyle] ?? 0.95;
    const cabinZ = !wreck ? 0.38 : wreckStyle >= 2 ? -0.45 : 0.12;
    const windows = part(cabin, wreck ? black : glass, 0, 1.10, cabinZ);
    windows.scale.z = cabinLength;
    if (wreckStyle === 1) windows.rotation.z = 0.12;
    const top = part(roof, color, 0, 1.35, cabinZ + 0.13);
    top.scale.z = cabinLength;
    if (!wreck) {
      part(scoop, bareMetal, 0, 1.02, -1.03);
      part(scoopIntake, black, 0, 1.15, -1.34);
      part(rearLip, darkPaint, 0, 0.93, 1.88);
      for (const side of [-1, 1]) part(exhaust, bareMetal, side * 0.67, 0.37, 2.05);
    } else if (wreckStyle === 2) {
      for (const side of [-1, 1]) part(pickupBed, color, side * 0.77, 0.98, 1.26);
      part(bumper, color, 0, 0.92, 1.98);
    } else if (wreckStyle === 3) {
      part(cargo, color, 0, 1.16, 0.93);
      for (const side of [-1, 1]) part(cargoDoor, bareMetal, side * 0.35, 1.23, 1.98);
    }
    part(bumper, black, 0, 0.47, -2.04).rotation.y = wreck ? 0.18 : 0;
    part(bumper, black, 0, 0.47, 2.04);
    part(grille, black, 0, 0.65, -2.04);
    part(plate, wreck ? bareMetal : plates, 0, 0.62, 2.08);
    for (const side of [-1, 1]) {
      if (wreck) part(lamp, bareMetal, side * 0.62, 0.67, -2.06);
      else {
        part(roundLamp, headlights, side * 0.55, 0.68, -2.08);
        part(roundLamp, headlights, side * 0.72, 0.68, -2.08);
      }
      part(lamp, tailLights, side * 0.61, 0.68, 2.07);
      const indicator = part(lamp, signal, side * 0.78, 0.67, 2.07);
      indicator.scale.x = 0.25;
      part(rocker, black, side * 0.89, 0.55, 0);
      part(pillar, color, side * 0.66, 1.10, cabinZ + 0.16).rotation.z = side * 0.20;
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

  function model(wreckStyle = null) {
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
    if (wreckStyle !== null) {
      const { length, width, height } = WRECK_TYPES[wreckStyle];
      group.scale.set(width / CAR_WIDTH, height / (wreckStyle === 3 ? 1.50 : 1.40), length / CAR_LENGTH);
    }
    return { group, wheels };
  }

  // Wrecks never move their wheels, so each style collapses into one mesh and one draw call.
  const wreckCache = new Map();
  model.wreck = wreckStyle => {
    if (!wreckCache.has(wreckStyle)) {
      const { group } = model(wreckStyle);
      group.updateMatrixWorld(true);
      const pieces = [];
      group.traverse(mesh => {
        if (!mesh.isMesh) return;
        pieces.push(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld));
      });
      const geometry = mergeGeometries(pieces);
      for (const piece of pieces) piece.dispose();
      wreckCache.set(wreckStyle, geometry);
    }
    return new THREE.Mesh(wreckCache.get(wreckStyle), vertexPaint);
  };
  // A searched wreck: its boot lid up (cars), tailgate down (pickup) or cargo doors open (van),
  // over a dark opening. Built in the same frame as the wreck's shell (its tilt and scale), so it
  // sits on the wreck when placed at the wreck's position and yaw. One mesh per style.
  const openCache = new Map();
  const panel = new THREE.BoxGeometry(1, 1, 1);
  const hollow = material(0x141312);
  model.opened = wreckStyle => {
    if (!openCache.has(wreckStyle)) {
      const parts = new THREE.Group();
      const color = wreckColor[wreckStyle];
      const box = (surface, [w, h, d], [x, y, z], rotation = [0, 0, 0], pivot = null) => {
        const mesh = new THREE.Mesh(panel, surface);
        mesh.scale.set(w, h, d);
        mesh.position.set(x, y, z);
        mesh.rotation.set(...rotation);
        if (pivot) {
          // Hinged: `pivot` is the hinge; the panel hangs off it by its own offset.
          const hinge = new THREE.Group();
          hinge.position.set(...pivot.at);
          hinge.rotation.set(...pivot.turn);
          hinge.add(mesh);
          parts.add(hinge);
        } else parts.add(mesh);
      };
      if (wreckStyle <= 1) {
        // The boot's dark hole over the rear deck, and the lid raised on its hinge.
        box(hollow, [1.42, 0.03, 0.56], [0, 0.915, 1.74], [0.2, 0, 0]);
        box(color, [1.5, 0.045, 0.62], [0, 0, 0.31], [0, 0, 0], { at: [0, 0.955, 1.42], turn: [-1.2, 0, 0] });
      } else if (wreckStyle === 2) {
        // The tailgate dropped flat behind the bed.
        box(color, [1.5, 0.05, 0.4], [0, 0, 0.2], [0, 0, 0], { at: [0, 0.86, 2.08], turn: [0.08, 0, 0] });
      } else {
        // Both cargo doors swung wide, and the dark inside of the van.
        box(hollow, [1.36, 0.6, 0.02], [0, 1.2, 2.0]);
        for (const side of [-1, 1]) {
          box(bareMetal, [0.68, 0.62, 0.03], [-side * 0.34, 0, 0], [0, 0, 0], { at: [side * 0.8, 1.2, 1.99], turn: [0, side * 1.85, 0] });
        }
      }
      // The shell's own tilt and drop, then the wreck's scale.
      const tilt = new THREE.Group();
      tilt.rotation.set(wreckStyle === 0 ? -0.10 : 0.06, 0, wreckStyle === 2 ? -0.18 : 0.08);
      tilt.position.y = -0.14;
      tilt.add(parts);
      const outer = new THREE.Group();
      const { length, width, height } = WRECK_TYPES[wreckStyle];
      outer.scale.set(width / CAR_WIDTH, height / (wreckStyle === 3 ? 1.50 : 1.40), length / CAR_LENGTH);
      outer.add(tilt);
      outer.updateMatrixWorld(true);
      const pieces = [];
      outer.traverse(mesh => {
        if (!mesh.isMesh) return;
        const geometry = mesh.geometry.toNonIndexed().applyMatrix4(mesh.matrixWorld);
        const colors = new THREE.Float32BufferAttribute(geometry.attributes.position.count * 3, 3);
        const { r, g, b } = mesh.material.color;
        for (let i = 0; i < colors.count; i++) colors.setXYZ(i, r, g, b);
        geometry.setAttribute('color', colors);
        pieces.push(geometry);
      });
      openCache.set(wreckStyle, mergeGeometries(pieces));
      for (const piece of pieces) piece.dispose();
    }
    return new THREE.Mesh(openCache.get(wreckStyle), vertexPaint);
  };
  return model;
}
