import * as THREE from 'three';
import { FERAL_COATS, createDog } from './dog-model.js?v=mountain-river-1';
import { createDogAnimator } from './dog-animation.js?v=mountain-river-1';
import { createBlobShadow } from './blob-shadows.js?v=mountain-river-1';

// Draws the feral dogs (src/feral-dogs.js): the same skinned body as his dog in a mangier coat
// and no collar, a little leaner, each with its own animator and a soft shadow. Bodies are made
// as dogs come near and thrown away when their pack is left behind.

// Where a wound stains the coat, in the bone's frame (bind pose axes), on the right side (x is
// mirrored for the left): [bone, centre, half-size] of a flattened blot.
const STAINS = {
  body: [['chest', [0.136, -0.005, 0.03], [0.022, 0.07, 0.095]], ['chest', [0.125, -0.07, 0.05], [0.02, 0.05, 0.04]]],
  legs: [['frontUpper', [0.03, -0.1, -0.005], [0.018, 0.06, 0.04]]],
  head: [['neck', [0.058, 0.03, -0.04], [0.02, 0.05, 0.05]]],
};
const BLOT = new THREE.SphereGeometry(1, 8, 6);

export function createFeralDogView(scene, prepare = () => {}) {
  const shown = new Map();
  const blood = new THREE.MeshLambertMaterial({ color: 0x3c0e0a });
  prepare(blood);

  // Blots where it was hit, matted into the coat.
  function stain(entry, { part, side }) {
    for (const [bone, [x, y, z], size] of STAINS[part] ?? STAINS.body) {
      const name = bone === 'frontUpper' ? `frontUpper${side > 0 ? 'R' : 'L'}` : bone;
      const blot = new THREE.Mesh(BLOT, blood);
      blot.position.set(x * (bone === 'frontUpper' ? 1 : side), y, z);
      if (bone === 'frontUpper') blot.position.x = side * Math.abs(x);
      blot.scale.set(...size);
      entry.model.bones[name].add(blot);
    }
  }

  function add(dog) {
    const model = createDog(FERAL_COATS[dog.coat % FERAL_COATS.length]);
    prepare(model.mesh.material);
    const root = new THREE.Group();
    root.add(model.root);
    // Leaner and a touch longer in the leg than his dog.
    root.scale.set(dog.scale * 0.88, dog.scale * 1.02, dog.scale * 1.04);
    scene.add(root);
    const shadow = createBlobShadow(scene, { radiusX: 0.2 * dog.scale, radiusZ: 0.45 * dog.scale, opacity: 0.45, fadeHeight: 3 });
    const entry = { root, model, animate: createDogAnimator(model), shadow, stains: 0 };
    shown.set(dog.id, entry);
    return entry;
  }
  function remove(id, entry) {
    scene.remove(entry.root, entry.shadow.mesh);
    entry.model.mesh.geometry.dispose();
    entry.model.mesh.material.dispose();
    entry.shadow.mesh.material.dispose();
    shown.delete(id);
  }

  return {
    // `ground(x, z)` for the shadows; `camera` to skip animating far dogs.
    update(delta, ferals, { ground, camera, shadows = true }) {
      const present = new Set();
      for (const dog of ferals.dogs) {
        present.add(dog.id);
        const entry = shown.get(dog.id) ?? add(dog);
        while (entry.stains < dog.wounds.length) stain(entry, dog.wounds[entry.stains++]);
        entry.root.position.set(dog.x, dog.y, dog.z);
        entry.root.rotation.y = dog.yaw;
        const far = camera.position.distanceToSquared(entry.root.position) > 180 * 180;
        entry.root.visible = camera.position.distanceToSquared(entry.root.position) < 320 * 320;
        if (!far) entry.animate.update(delta, ferals.animation(dog));
        entry.shadow.place({ x: dog.x, y: dog.y, z: dog.z, yaw: dog.yaw, ground, enabled: shadows && !far && dog.state !== 'dead' });
      }
      for (const [id, entry] of shown) if (!present.has(id)) remove(id, entry);
    },
  };
}
