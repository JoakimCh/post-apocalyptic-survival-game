import * as THREE from 'three';

export function createInspectionCar(scene, prepare) {
  const material = new THREE.MeshLambertMaterial();
  prepare(material);
  const red = 0x895747, cream = 0xb3a181, dark = 0x453d36, glass = 0x637371;
  const parts = [];
  const part = (x, y, z, w, h, d, color) => parts.push({ x, y, z, w, h, d, color });
  part(0, 0.85, 0, 2.72, 0.42, 11.6, dark);
  part(0, 1.15, 0, 2.63, 0.22, 11.7, 0x67594d);
  part(0, 1.67, 0, 2.57, 1.01, 11.2, red);
  part(0, 2.63, 0, 2.77, 1.6, 5.3, cream);
  part(0, 3.51, 0, 2.91, 0.21, 5.65, dark);
  part(0, 3.65, 0, 2.2, 0.1, 4.95, 0x6f6151);
  for (const end of [-1, 1]) {
    part(0, 2.27, end * 4.03, 1.82, 0.44, 2.85, 0x815648);
    part(0, 1.16, end * 5.83, 2.72, 0.21, 0.32, 0x776648);
    part(0, 0.76, end * 6.04, 0.42, 0.24, 0.37, dark);
    part(0, 2.33, end * 5.48, 0.58, 0.27, 0.08, 0xb6aa85);
    part(0.83, 1.67, end * 5.61, 0.23, 0.21, 0.055, 0x835341);
    part(-0.83, 1.67, end * 5.61, 0.23, 0.21, 0.055, 0x835341);
    for (const side of [-1, 1]) {
      part(side * 0.63, 2.86, end * 2.658, 0.97, 0.61, 0.035, glass);
      part(side * 1.385, 2.87, end * 1.44, 0.032, 0.66, 1.01, glass);
      if (end < 0) continue;
      part(side * 1.387, 2.18, 0, 0.027, 1.38, 1.03, 0xa68f72);
      part(side * 1.405, 2.83, 0, 0.024, 0.59, 0.71, glass);
      part(side * 1.42, 2.13, -0.31, 0.04, 0.073, 0.16, dark);
      part(side * 1.407, 1.33, 0, 0.29, 0.14, 1.05, dark);
    }
  }
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, parts.length);
  const matrix = new THREE.Matrix4();
  for (const [i, p] of parts.entries()) {
    matrix.makeScale(p.w, p.h, p.d).setPosition(p.x, p.y, p.z);
    body.setMatrixAt(i, matrix);
    body.setColorAt(i, new THREE.Color(p.color));
  }
  const bogies = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.43, 0.43, 0.16, 12), material, 8);
  let wheel = 0;
  for (const z of [-4.18, -3.07, 3.07, 4.18]) {
    for (const x of [-0.72, 0.72]) {
      bogies.setMatrixAt(wheel, matrix.makeRotationZ(Math.PI / 2).setPosition(x, 0.66, z));
      bogies.setColorAt(wheel++, new THREE.Color(dark));
    }
  }
  const car = new THREE.Group();
  car.rotation.order = 'YXZ';
  car.visible = false;
  car.add(body, bogies);
  scene.add(car);
  return car;
}
