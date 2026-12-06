import * as THREE from 'three';

// The pistol and the rifle as small low-poly models, shared by the holstered gear
// (src/gear-models.js) and the guns in his hands (src/weapon-rig.js).
//
// Gun space: the origin is the middle of the right hand's grip, the barrel points along -Z and
// the top of the gun is +Y. Each model carries named points for the rig: where the hands hold it,
// where the butt meets the shoulder, the muzzle, and the ejection port.

export const GUN_COLOURS = {
  gunMetal: 0x23221f, steel: 0x3b3a37, wornSteel: 0x55524b, grip: 0x3a2c22, wood: 0x6a4a2e,
  woodDark: 0x4d3523, rubber: 0x1c1b1a, magazine: 0x2a2926, brass: 0xb38d45, sight: 0x111110,
  strap: 0x2f2a22,
};

const BOX = new THREE.BoxGeometry();
const ROUND = new THREE.CylinderGeometry(1, 1, 1, 8).rotateX(Math.PI / 2);

function box(group, material, [x, y, z], [w, h, d], rotation = null) {
  const mesh = new THREE.Mesh(BOX, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  if (rotation) mesh.rotation.set(...rotation);
  group.add(mesh);
  return mesh;
}

// A round bar along Z (a barrel), from z0 to z1.
function bar(group, material, [x, y], radius, z0, z1) {
  const mesh = new THREE.Mesh(ROUND, material);
  mesh.position.set(x, y, (z0 + z1) / 2);
  mesh.scale.set(radius, radius, Math.abs(z1 - z0));
  group.add(mesh);
  return mesh;
}

// A strap between two points, `width` wide and lying flat in the gun's side plane.
function strap(group, material, from, to, width) {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const mesh = new THREE.Mesh(BOX, material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.scale.set(width, 0.004, a.distanceTo(b));
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.clone().sub(a).normalize());
  group.add(mesh);
  return mesh;
}

const point = (group, [x, y, z]) => {
  const object = new THREE.Object3D();
  object.position.set(x, y, z);
  group.add(object);
  return object;
};

// A worn semi-automatic pistol: slide, frame, trigger guard, angled grip and a magazine whose
// base plate shows under the grip. The slide moves back when it fires.
export function pistolModel(m) {
  const group = new THREE.Group();
  const grip = -0.28;
  // Grip and frame.
  box(group, m.grip, [0, -0.022, 0.014], [0.028, 0.088, 0.034], [grip, 0, 0]);
  box(group, m.gunMetal, [0, -0.02, 0.031], [0.024, 0.09, 0.006], [grip, 0, 0]);
  box(group, m.gunMetal, [0, 0.025, -0.045], [0.024, 0.018, 0.15]);
  // Trigger guard and trigger.
  box(group, m.gunMetal, [0, -0.002, -0.034], [0.008, 0.005, 0.04]);
  box(group, m.gunMetal, [0, 0.008, -0.054], [0.008, 0.024, 0.005], [-0.3, 0, 0]);
  box(group, m.steel, [0, 0.008, -0.026], [0.005, 0.018, 0.005], [0.25, 0, 0]);
  // The slide, with sights, a hammer and the ejection port on the right.
  const slide = new THREE.Group();
  box(slide, m.steel, [0, 0.048, -0.055], [0.026, 0.028, 0.188]);
  box(slide, m.wornSteel, [0, 0.0625, -0.055], [0.018, 0.002, 0.18]);
  box(slide, m.sight, [0, 0.066, 0.031], [0.02, 0.009, 0.007]);
  box(slide, m.sight, [0, 0.066, -0.14], [0.004, 0.009, 0.007]);
  box(slide, m.sight, [0.0132, 0.051, -0.018], [0.002, 0.012, 0.032]);
  group.add(slide);
  box(group, m.gunMetal, [0, 0.052, 0.042], [0.01, 0.016, 0.01], [0.3, 0, 0]);
  bar(group, m.sight, [0, 0.048], 0.0055, -0.149, -0.152);
  // The magazine: its base plate shows below the grip.
  const magazine = new THREE.Group();
  box(magazine, m.magazine, [0, -0.03, 0.012], [0.02, 0.07, 0.028], [grip, 0, 0]);
  box(magazine, m.gunMetal, [0, -0.07, 0.025], [0.025, 0.008, 0.035], [grip, 0, 0]);
  group.add(magazine);
  return {
    group, slide, magazine,
    points: {
      handR: point(group, [0.012, -0.016, 0.018]),
      handL: point(group, [-0.024, -0.028, 0.006]),
      muzzle: point(group, [0, 0.048, -0.16]),
      port: point(group, [0.016, 0.052, -0.018]),
      // Where the left hand's middle is as it seats a fresh magazine.
      well: point(group, [0, -0.1, 0.03]),
    },
  };
}

// A scout rifle: wooden stock and handguard, steel receiver and barrel, a box magazine, iron
// sights, a bolt handle and a sling.
export function rifleModel(m, { sling = true } = {}) {
  const group = new THREE.Group();
  const bore = 0.07;
  // Stock: the wrist the right hand holds, the butt and its rubber pad.
  box(group, m.wood, [0, 0.026, 0.02], [0.032, 0.062, 0.1], [-0.4, 0, 0]);
  box(group, m.wood, [0, 0.04, 0.19], [0.038, 0.06, 0.28], [0.06, 0, 0]);
  box(group, m.wood, [0, -0.012, 0.235], [0.036, 0.07, 0.2], [0.32, 0, 0]);
  box(group, m.woodDark, [0, 0.058, 0.18], [0.03, 0.012, 0.2], [0.06, 0, 0]);
  box(group, m.rubber, [0, 0.01, 0.335], [0.04, 0.125, 0.018], [0.08, 0, 0]);
  // Receiver, bolt handle and trigger guard.
  box(group, m.steel, [0, 0.066, -0.13], [0.034, 0.048, 0.2]);
  box(group, m.wornSteel, [0, 0.091, -0.13], [0.022, 0.004, 0.19]);
  box(group, m.steel, [0.03, 0.078, -0.055], [0.034, 0.008, 0.008], [0, 0, -0.2]);
  bar(group, m.wornSteel, [0.048, 0.073], 0.008, -0.063, -0.047);
  box(group, m.gunMetal, [0, 0.016, -0.03], [0.008, 0.005, 0.07]);
  box(group, m.gunMetal, [0, 0.028, -0.064], [0.008, 0.03, 0.005]);
  box(group, m.steel, [0, 0.03, -0.024], [0.005, 0.022, 0.005], [0.25, 0, 0]);
  // Handguard, barrel band, barrel and sights.
  box(group, m.wood, [0, 0.056, -0.36], [0.042, 0.042, 0.26]);
  box(group, m.woodDark, [0, 0.034, -0.36], [0.036, 0.008, 0.24]);
  box(group, m.steel, [0, 0.058, -0.47], [0.046, 0.048, 0.014]);
  bar(group, m.steel, [0, bore], 0.0095, -0.23, -0.71);
  bar(group, m.sight, [0, bore], 0.011, -0.69, -0.712);
  box(group, m.steel, [0, 0.082, -0.68], [0.016, 0.008, 0.02]);
  box(group, m.sight, [0, 0.094, -0.682], [0.004, 0.018, 0.006]);
  box(group, m.sight, [0, 0.1, -0.06], [0.022, 0.014, 0.008]);
  // Magazine, below the receiver.
  const magazine = new THREE.Group();
  box(magazine, m.magazine, [0, -0.004, -0.13], [0.024, 0.09, 0.05], [0.12, 0, 0]);
  box(magazine, m.gunMetal, [0, -0.05, -0.135], [0.028, 0.008, 0.054], [0.12, 0, 0]);
  group.add(magazine);
  // Sling swivels and the sling hanging slack between them.
  box(group, m.steel, [0, 0.03, -0.44], [0.006, 0.014, 0.01]);
  box(group, m.steel, [0, -0.07, 0.27], [0.006, 0.014, 0.01]);
  if (sling) {
    strap(group, m.strap, [0, 0.022, -0.44], [0, -0.065, -0.1], 0.022);
    strap(group, m.strap, [0, -0.065, -0.1], [0, -0.075, 0.27], 0.022);
  }
  return {
    group, slide: null, magazine,
    points: {
      handR: point(group, [0.012, 0.0, 0.022]),
      handL: point(group, [-0.012, 0.03, -0.29]),
      butt: point(group, [0, 0.012, 0.345]),
      muzzle: point(group, [0, bore, -0.715]),
      port: point(group, [0.02, 0.08, -0.1]),
      well: point(group, [0, -0.082, -0.135]),
    },
  };
}
