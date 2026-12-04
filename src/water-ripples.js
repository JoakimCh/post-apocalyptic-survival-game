import * as THREE from 'three';

// Rings spreading on the water where something moves through it: round his legs as he wades,
// behind him as he swims, round the dog and the car's wheels, and a burst of them where he
// falls in. One instanced mesh of thin flat rings, drawn additively so a ring fades by dimming
// its colour; each grows and fades over a second or two.

const MAX = 64;

// A soft ring: a thin bright crest near the edge with a faint trough inside it, fading out to
// both sides, so a ring reads as a ripple on the surface rather than a painted band.
function ringTexture() {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
      const crest = Math.exp(-(((r - 0.9) / 0.035) ** 2));
      const wake = 0.22 * Math.exp(-(((r - 0.78) / 0.05) ** 2));
      const v = Math.round(255 * Math.min(1, crest + wake) * (r < 1 ? 1 : 0));
      data.set([v, v, v, 255], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.needsUpdate = true;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

export function createWaterRipples(scene) {
  const geometry = new THREE.PlaneGeometry(2, 2);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({
    color: 0xffffff, map: ringTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0, new THREE.Color());
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.count = 0;
  scene.add(mesh);
  const rings = [];
  let next = 0;
  const matrix = new THREE.Matrix4();
  const colour = new THREE.Color();

  return {
    // A ring at the water surface (x, y, z): `size` its final radius in metres, `strength` 0-1
    // its brightness, `seconds` how long it lasts.
    spawn(x, y, z, size = 1.4, strength = 0.5, seconds = 1.6) {
      const ring = { x, y: y + 0.03, z, size, strength, seconds, age: 0 };
      if (rings.length < MAX) rings.push(ring);
      else rings[next++ % MAX] = ring;
    },
    // A splash: several rings at once, larger for a harder entry.
    splash(x, y, z, strength = 1) {
      for (let i = 0; i < 4; i++) this.spawn(x, y, z, (1.2 + i * 0.9) * (0.6 + strength), 0.55 * strength, 1.4 + i * 0.35);
    },
    update(delta) {
      let shown = 0;
      for (let i = rings.length - 1; i >= 0; i--) {
        const ring = rings[i];
        ring.age += delta;
        const t = ring.age / ring.seconds;
        if (t >= 1) {
          rings.splice(i, 1);
          continue;
        }
        // Quick to spread at first, then slowing; bright at first, then gone.
        const radius = ring.size * (0.25 + 0.75 * (1 - (1 - t) ** 2));
        // Big rings spread their energy thinner.
        const width = (1 + t * 0.6) * Math.sqrt(Math.max(1, ring.size / 1.5));
        matrix.makeScale(radius, 1, radius).setPosition(ring.x, ring.y, ring.z);
        mesh.setMatrixAt(shown, matrix);
        colour.setScalar(ring.strength * 0.28 * (1 - t) ** 1.5 / width);
        mesh.setColorAt(shown, colour);
        shown++;
      }
      next %= Math.max(1, rings.length);
      mesh.count = shown;
      mesh.visible = shown > 0;
      if (shown) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
      }
    },
  };
}
