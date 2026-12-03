import * as THREE from 'three';

// Drops of blood on the ground under him while a fresh wound drips (src/health.js), and a small
// splash where he lands hard, and the feral dogs' blood: drips from wounds and pools under the dead. Flat, slightly ragged dark spots in one instanced mesh; the oldest
// are reused, and each soaks away after a couple of minutes.

const MAX = 120;
const LIFE = 150;
const FADE = 20;

export function createBloodDrops(scene, prepare = () => {}) {
  // A ragged spot: a circle with an uneven rim.
  const geometry = new THREE.CircleGeometry(1, 11);
  const rim = geometry.attributes.position;
  const ragged = [1, 0.78, 0.95, 0.7, 1.05, 0.85, 0.66, 0.98, 0.8, 1.08, 0.74];
  for (let i = 1; i < rim.count; i++) {
    const k = ragged[(i - 1) % ragged.length];
    rim.setXY(i, rim.getX(i) * k, rim.getY(i) * k);
  }
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshLambertMaterial({
    color: 0x3a0d09, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  prepare(material);
  const mesh = new THREE.InstancedMesh(geometry, material, MAX);
  mesh.count = 0;
  mesh.frustumCulled = false;
  scene.add(mesh);
  const drops = [];
  let next = 0;
  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  let dirty = false;

  // `grow`: seconds over which the spot spreads to full size (a pool), or 0.
  function add(x, y, z, size, grow = 0) {
    drops[next] = {
      x, y: y + 0.012, z, age: 0, grow,
      sx: size * (0.8 + Math.random() * 0.5), sz: size * (0.8 + Math.random() * 0.5), turn: Math.random() * Math.PI,
    };
    next = (next + 1) % MAX;
    mesh.count = Math.max(mesh.count, drops.length);
    dirty = true;
  }

  return {
    // One drop falling from him at his feet (`y`), a little to one side.
    drip(x, y, z) {
      const angle = Math.random() * Math.PI * 2;
      const reach = 0.08 + Math.random() * 0.2;
      add(x + Math.cos(angle) * reach, y, z + Math.sin(angle) * reach, 0.012 + Math.random() * 0.016);
    },
    // A hard landing on a fresh wound: a small cluster of blots and scattered drops.
    splash(x, y, z) {
      const cx = x + (Math.random() - 0.5) * 0.2;
      const cz = z + (Math.random() - 0.5) * 0.2;
      for (let i = 0; i < 4; i++) {
        add(cx + (Math.random() - 0.5) * 0.09, y, cz + (Math.random() - 0.5) * 0.09, 0.022 + Math.random() * 0.022);
      }
      for (let i = 0; i < 7; i++) this.drip(x, y, z);
    },
    // Blood spreading slowly from under a body.
    pool(x, y, z) {
      add(x, y, z, 0.32, 8);
      add(x + (Math.random() - 0.5) * 0.3, y, z + (Math.random() - 0.5) * 0.3, 0.18, 6);
    },
    update(delta) {
      for (const drop of drops) {
        const before = drop.age;
        drop.age += delta;
        if (before < LIFE && drop.age > LIFE - FADE) dirty = true;
        if (drop.grow && before < drop.grow) dirty = true;
      }
      if (!dirty) return;
      dirty = false;
      drops.forEach((drop, i) => {
        const left = Math.max(0, Math.min(1, (LIFE - drop.age) / FADE)) *
          (drop.grow ? Math.sqrt(Math.min(1, drop.age / drop.grow)) : 1);
        position.set(drop.x, drop.y, drop.z);
        rotation.setFromAxisAngle(up, drop.turn);
        scale.set(drop.sx * left || 1e-5, 1, drop.sz * left || 1e-5);
        mesh.setMatrixAt(i, matrix.compose(position, rotation, scale));
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
