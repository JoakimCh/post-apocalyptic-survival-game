import * as THREE from 'three';

// His wounds, shown on his body instead of a health bar (see src/health.js): a dark blood stain
// where a hard hit opened a wound, and an off-white bandage wrapped over it once treated. Thin
// open bands hung on the skeleton's bones, so they move with him. Bones keep the bind pose's
// axes, so each band's centre is given in the bone's frame and wraps around its Y axis.

const BLOOD = 0x3e130e;
const BANDAGE = 0xcfc7b0;
const SOAKED = 0x8a3a2c;

// spot: [bone, centre, radius x, radius z, start angle, arc] (angle 0 faces +Z, his back; the
// stain covers the arc facing out and forward).
const SPOTS = {
  shinL: ['shinL', [0, -0.085, 0], 0.058, 0.062, Math.PI * 0.85, Math.PI * 1.0],
  thighR: ['thighR', [0.004, -0.28, 0], 0.072, 0.076, Math.PI * 0.3, Math.PI * 1.0],
  forearmL: ['forearmL', [-0.004, -0.16, 0], 0.047, 0.047, Math.PI * 1.1, Math.PI * 0.9],
  torso: ['spine', [0, 0.02, 0], 0.181, 0.127, Math.PI * 1.05, Math.PI * 0.55],
};

function band(material, [x, y, z], rx, rz, height, start = 0, arc = Math.PI * 2) {
  const geometry = new THREE.CylinderGeometry(1, 1, height, 14, 1, true, start, arc);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(rx, 1, rz);
  return mesh;
}

// `prepare(material)` lets the caller adjust each material (the lantern's light, the stencil).
export function createInjuries(bones, prepare = () => {}) {
  const material = color => {
    const m = new THREE.MeshLambertMaterial({ color });
    prepare(m);
    return m;
  };
  const blood = material(BLOOD);
  const bandage = material(BANDAGE);
  const soaked = material(SOAKED);
  const shown = {};
  for (const [spot, [bone, centre, rx, rz, start, arc]] of Object.entries(SPOTS)) {
    // A soaked patch: widest at the wound, running down in a narrower streak.
    const stain = new THREE.Group();
    stain.add(band(blood, centre, rx + 0.004, rz + 0.004, 0.06, start, arc));
    stain.add(band(blood, [centre[0], centre[1] - 0.045, centre[2]], rx + 0.0035, rz + 0.0035, 0.035, start + arc * 0.3, arc * 0.4));
    stain.add(band(blood, [centre[0], centre[1] + 0.035, centre[2]], rx + 0.0035, rz + 0.0035, 0.015, start + arc * 0.15, arc * 0.6));
    const wrap = new THREE.Group();
    wrap.add(band(bandage, centre, rx + 0.009, rz + 0.009, 0.065));
    wrap.add(band(bandage, [centre[0], centre[1] - 0.012, centre[2]], rx + 0.012, rz + 0.012, 0.03, 0, Math.PI * 1.4));
    wrap.add(band(soaked, centre, rx + 0.0105, rz + 0.0105, 0.03, start + arc * 0.35, arc * 0.3));
    stain.visible = wrap.visible = false;
    bones[bone].add(stain, wrap);
    shown[spot] = { stain, wrap };
  }
  let last = '';
  return {
    // `wounds`: [{ spot, bandaged }] from src/health.js.
    update(wounds) {
      const key = wounds.map(({ spot, bandaged }) => `${spot}${bandaged ? '+' : ''}`).join();
      if (key === last) return;
      last = key;
      for (const [spot, { stain, wrap }] of Object.entries(shown)) {
        const wound = wounds.find(w => w.spot === spot);
        stain.visible = !!wound;
        wrap.visible = !!wound?.bandaged;
      }
    },
  };
}
