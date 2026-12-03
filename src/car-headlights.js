import * as THREE from 'three';
import { smoothstep } from './world-time.js?v=switchback-mountain-1';

export function headlightStrength(sunY, driving) {
  return driving ? 1 - smoothstep(-0.20, 0.065, sunY) : 0;
}

export function createCarHeadlights(car) {
  const bulbs = new THREE.InstancedMesh(new THREE.CircleGeometry(0.061, 12),
    new THREE.MeshBasicMaterial({ color: 0xffe7b1, side: THREE.DoubleSide }), 4);
  const transform = new THREE.Matrix4();
  const beams = [-1, 1].map((side, index) => {
    const beam = new THREE.SpotLight(0xffe5b7, 0, 112, 0.285, 0.78, 1.14);
    beam.position.set(0.64 * side, 0.71, -2.13);
    beam.target.position.set(1.45 * side, -1.22, -38);
    beam.visible = false;
    car.add(beam, beam.target);
    bulbs.setMatrixAt(index * 2, transform.makeTranslation(0.55 * side, 0.68, -2.104));
    bulbs.setMatrixAt(index * 2 + 1, transform.makeTranslation(0.72 * side, 0.68, -2.104));
    return beam;
  });
  bulbs.visible = false;
  car.add(bulbs);
  return (sunY, driving) => {
    const strength = headlightStrength(sunY, driving);
    bulbs.visible = strength > 0.015;
    // Three.js recompiles every lit material when the number of visible lights changes.
    // Keep the beams registered for the whole drive so dusk only changes their intensity.
    for (const beam of beams) {
      beam.visible = driving;
      beam.intensity = bulbs.visible ? strength * 238 : 0;
    }
  };
}
