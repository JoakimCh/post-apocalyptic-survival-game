import * as THREE from 'three';
import { CAR_LENGTH, CAR_WIDTH } from './road-vehicles.js?v=valley-roads-1';

export function createVehicleModels() {
  const body = new THREE.BoxGeometry(CAR_WIDTH, 0.53, CAR_LENGTH);
  const cabin = new THREE.BoxGeometry(1.36, 0.52, 1.78);
  const cabinVertices = cabin.attributes.position;
  for (let i = 0; i < cabinVertices.count; i++) {
    if (cabinVertices.getY(i) > 0) {
      cabinVertices.setX(i, cabinVertices.getX(i) * 0.84);
      cabinVertices.setZ(i, cabinVertices.getZ(i) * 0.67);
    }
  }
  cabin.computeVertexNormals();
  const roof = new THREE.BoxGeometry(1.18, 0.11, 1.25);
  const bumper = new THREE.BoxGeometry(1.74, 0.18, 0.2);
  const lamps = new THREE.BoxGeometry(0.32, 0.14, 0.05);
  const wheel = new THREE.CylinderGeometry(0.35, 0.35, 0.24, 9).rotateZ(Math.PI / 2);
  const material = color => new THREE.MeshLambertMaterial({ color });
  const paint = [0x677a67, 0x85513b, 0x65644d, 0x694637].map(material);
  const tires = material(0x252320);
  const glass = material(0x324148);
  const bareMetal = material(0x5c4a3f);
  const headlights = material(0xc9bd95);
  const tailLights = material(0x7c3528);

  return (wreckStyle = null) => {
    const wreck = wreckStyle !== null;
    const group = new THREE.Group();
    const bodyColor = paint[wreck ? wreckStyle + 1 : 0];
    const shell = new THREE.Group();
    group.add(shell);

    function add(geometry, surface, x, y, z, parent = shell) {
      const mesh = new THREE.Mesh(geometry, surface);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    }

    add(body, bodyColor, 0, 0.66, 0);
    const windows = add(cabin, wreck ? tires : glass, 0, 1.11, 0.12);
    if (wreckStyle === 1) windows.rotation.z = 0.15;
    add(roof, bodyColor, 0, 1.36, 0.12);
    add(bumper, bareMetal, 0, 0.48, -2.08).rotation.y = wreck ? 0.21 : 0;
    add(bumper, bareMetal, 0, 0.48, 2.08);
    for (const x of [-0.61, 0.61]) {
      add(lamps, wreck ? bareMetal : headlights, x, 0.69, -2.12);
      add(lamps, tailLights, x, 0.69, 2.12);
    }
    const wheels = [];
    for (const x of [-0.84, 0.84]) {
      for (const z of [-1.33, 1.33]) {
        if (wreckStyle === 2 && x > 0 && z < 0) continue;
        const mount = new THREE.Group();
        mount.position.set(x, 0.35, z);
        group.add(mount);
        wheels.push({ mount, tire: add(wheel, tires, 0, 0, 0, mount), front: z < 0 });
      }
    }
    if (wreck) {
      shell.rotation.set(wreckStyle === 0 ? -0.10 : 0.06, 0, wreckStyle === 2 ? -0.18 : 0.08);
      shell.position.y = -0.14;
    }
    return { group, wheels };
  };
}
