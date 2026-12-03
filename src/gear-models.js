import * as THREE from 'three';

// The gear the survivor's body inventory shows: a pistol in the thigh holster, a rifle slung
// across his back, four magazine pouches on the front of his belt (each empty, or holding a
// pistol or a rifle magazine), and a small or large backpack. The dog can wear saddlebags.
// Low-poly boxes hung on the skeleton's bones, so they move with him. See src/inventory.js.

const COLOURS = {
  gunMetal: 0x23221f, grip: 0x3a2c22, stock: 0x4a3626, canvas: 0x4d4a3a, canvasDark: 0x3a382c,
  leather: 0x3b2a1f, strap: 0x2f2a22, magazine: 0x2a2926, bedroll: 0x5d5340, buckle: 0x6e6a5e,
};

function box(group, material, [x, y, z], [w, h, d], rotation = null) {
  const mesh = new THREE.Mesh(BOX, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  if (rotation) mesh.rotation.set(...rotation);
  group.add(mesh);
  return mesh;
}
const BOX = new THREE.BoxGeometry();

// `prepare(material)` lets the caller adjust each material (the lantern's light, the stencil).
export function createSurvivorGear(bones, prepare = () => {}) {
  const materials = Object.fromEntries(Object.entries(COLOURS).map(([name, color]) => {
    const material = new THREE.MeshLambertMaterial({ color });
    prepare(material);
    return [name, material];
  }));
  const m = materials;

  // Pistol grip and slide showing above the right thigh holster (in the thigh bone's frame).
  const pistol = new THREE.Group();
  box(pistol, m.grip, [0.083, -0.02, 0.004], [0.028, 0.075, 0.034], [0.25, 0, 0]);
  box(pistol, m.gunMetal, [0.083, -0.05, -0.022], [0.026, 0.026, 0.11]);
  bones.thighR.add(pistol);

  // Rifle: stock, receiver, magazine, barrel and sling, laid along its own y axis.
  const rifle = new THREE.Group();
  box(rifle, m.stock, [0, -0.36, 0], [0.04, 0.24, 0.07]);
  box(rifle, m.gunMetal, [0, -0.1, 0], [0.045, 0.3, 0.06]);
  box(rifle, m.magazine, [0, -0.06, -0.06], [0.03, 0.1, 0.05], [0.25, 0, 0]);
  box(rifle, m.gunMetal, [0, 0.27, 0], [0.022, 0.46, 0.022]);
  box(rifle, m.strap, [0, -0.06, 0.04], [0.012, 0.62, 0.008]);
  bones.chest.add(rifle);

  // In his hands. The pistol sits in the right hand, its barrel along the arm (the hand bone's
  // -y) and the grip in the palm. The rifle hangs from the chest bone, butt in the right
  // shoulder, so it follows the torso's lean when he aims up or down.
  const heldPistol = new THREE.Group();
  box(heldPistol, m.grip, [0, -0.055, 0.03], [0.03, 0.04, 0.1], [-0.25, 0, 0]);
  box(heldPistol, m.gunMetal, [0, -0.1, -0.025], [0.028, 0.19, 0.036]);
  heldPistol.visible = false;
  bones.handR.add(heldPistol);
  const heldRifle = new THREE.Group();
  box(heldRifle, m.stock, [0, -0.36, -0.01], [0.04, 0.24, 0.07]);
  box(heldRifle, m.gunMetal, [0, -0.1, 0], [0.045, 0.3, 0.06]);
  box(heldRifle, m.magazine, [0, -0.06, 0.06], [0.03, 0.1, 0.05], [-0.25, 0, 0]);
  box(heldRifle, m.stock, [0, 0.12, 0.005], [0.05, 0.2, 0.055]);
  box(heldRifle, m.gunMetal, [0, 0.36, 0], [0.022, 0.42, 0.022]);
  box(heldRifle, m.gunMetal, [0, -0.08, -0.045], [0.016, 0.12, 0.03]);
  heldRifle.visible = false;
  bones.chest.add(heldRifle);
  // The muzzle, for the flash and the start of a shot's tracer.
  const pistolMuzzle = new THREE.Object3D();
  pistolMuzzle.position.set(0, -0.2, -0.025);
  heldPistol.add(pistolMuzzle);
  const rifleMuzzle = new THREE.Object3D();
  rifleMuzzle.position.set(0, 0.58, 0);
  heldRifle.add(rifleMuzzle);

  // Backpacks on the back of the chest, with straps over the shoulders. The large one carries
  // a bedroll on top.
  const packs = {};
  for (const [type, [w, h, d, roll]] of Object.entries({ 'small-backpack': [0.3, 0.36, 0.15, false], 'large-backpack': [0.36, 0.5, 0.21, true] })) {
    const pack = new THREE.Group();
    const back = 0.135;
    box(pack, m.canvas, [0, -0.02 - (h - 0.36) / 2, back + d / 2], [w, h, d]);
    box(pack, m.canvasDark, [0, -0.02 - (h - 0.36) / 2 + h * 0.3, back + d + 0.01], [w * 0.92, h * 0.3, 0.03]);
    box(pack, m.canvasDark, [0, -0.02 - h * 0.15, back + d + 0.02], [w * 0.6, h * 0.25, 0.05]);
    for (const side of [-1, 1]) {
      box(pack, m.strap, [side * 0.1, 0.13, 0.0], [0.04, 0.012, 0.28]);
      box(pack, m.strap, [side * 0.1, 0.02, -0.135], [0.04, 0.22, 0.012]);
    }
    if (roll) box(pack, m.bedroll, [0, 0.21, back + d / 2], [w + 0.08, 0.1, 0.1]);
    pack.visible = false;
    bones.chest.add(pack);
    packs[type] = { group: pack, depth: d };
  }

  // Four pouches across the front of the belt, beside the buckle (in the hips bone's frame).
  const pouchX = [-0.128, -0.075, 0.075, 0.128];
  const pouches = pouchX.map(x => {
    const z = -0.122 * Math.sqrt(1 - (x / 0.2) ** 2) - 0.012;
    const turn = Math.asin(x / 0.2) * 0.9;
    const group = new THREE.Group();
    group.position.set(x, 0.0, z);
    group.rotation.y = -turn;
    const flat = box(group, m.canvasDark, [0, -0.01, -0.004], [0.044, 0.06, 0.01]);
    const pistolPouch = new THREE.Group();
    box(pistolPouch, m.canvas, [0, -0.012, -0.014], [0.034, 0.07, 0.024]);
    box(pistolPouch, m.magazine, [0, 0.03, -0.014], [0.024, 0.02, 0.016]);
    const riflePouch = new THREE.Group();
    box(riflePouch, m.canvas, [0, -0.015, -0.018], [0.048, 0.09, 0.032]);
    box(riflePouch, m.magazine, [0, 0.04, -0.018], [0.036, 0.022, 0.022]);
    group.add(pistolPouch, riflePouch);
    bones.hips.add(group);
    return { flat, 'pistol-mag': pistolPouch, 'rifle-mag': riflePouch };
  });

  return {
    materials: Object.values(materials),
    // The muzzle of the gun in his hands, or null.
    muzzle(kind) {
      return kind === 'pistol' ? pistolMuzzle : kind === 'rifle' ? rifleMuzzle : null;
    },
    // Shows what `visibleGear(state, drawn)` (src/inventory.js) says he carries, and the gun in
    // his hands: `held` is { kind, aim (0-1), reload (0-1) } or null.
    update(gear, held = null) {
      heldPistol.visible = held?.kind === 'pistol';
      heldRifle.visible = held?.kind === 'rifle';
      if (held?.kind === 'rifle') {
        // Shouldered when aimed (pointing straight ahead), angled down across the body at the ready.
        const aim = held.aim ?? 0;
        const dip = Math.sin((held.reload ?? 0) * Math.PI) * 0.35;
        heldRifle.rotation.set(-Math.PI / 2 - (1 - aim) * 0.62 - dip, 0, (1 - aim) * 0.5);
        heldRifle.position.set(0.13 - (1 - aim) * 0.1, 0.11 - (1 - aim) * 0.2, -0.53 + (1 - aim) * 0.25);
      }
      pistol.visible = gear.pistol;
      for (const [type, pack] of Object.entries(packs)) pack.group.visible = gear.backpack === type;
      // Across his back from the right shoulder to the left hip, outside the backpack if he wears one.
      const depth = packs[gear.backpack]?.depth ?? 0;
      rifle.visible = gear.rifle;
      rifle.position.set(0.0, -0.06, 0.135 + depth + 0.05);
      rifle.rotation.set(0, 0, 0.85);
      gear.mags.forEach((type, i) => {
        pouches[i].flat.visible = !type;
        pouches[i]['pistol-mag'].visible = type === 'pistol-mag';
        pouches[i]['rifle-mag'].visible = type === 'rifle-mag';
      });
    },
  };
}

// Saddlebags over the dog's back, one bag on each flank (in the chest bone's frame).
export function createDogGear(bones, prepare = () => {}) {
  const canvas = new THREE.MeshLambertMaterial({ color: 0x5a5140 });
  const strap = new THREE.MeshLambertMaterial({ color: 0x2f2a22 });
  prepare(canvas);
  prepare(strap);
  const bags = new THREE.Group();
  for (const side of [-1, 1]) {
    box(bags, canvas, [side * 0.155, -0.08, 0.1], [0.07, 0.13, 0.2]);
    box(bags, strap, [side * 0.191, -0.07, 0.06], [0.01, 0.12, 0.022]);
    box(bags, strap, [side * 0.191, -0.07, 0.14], [0.01, 0.12, 0.022]);
  }
  box(bags, canvas, [0, 0.095, 0.1], [0.24, 0.02, 0.2]);
  box(bags, strap, [0, 0.02, -0.03], [0.29, 0.03, 0.03]);
  bags.visible = false;
  bones.chest.add(bags);
  return {
    materials: [canvas, strap],
    update(gear) {
      bags.visible = gear.saddlebags;
    },
  };
}
