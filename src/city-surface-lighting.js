import * as THREE from 'three';
import { modularStoreyHeights } from './modular-building.js?v=city-lighting-lab-4';
import { roadsideModularParts } from './roadside-sites.js?v=city-lighting-lab-4';

// Lamp-only lighting. The normal materials still render the day/night sky and headlights.
export function createRoomLighting(gallery, power) {
  const projected = new THREE.Group();
  const baked = new THREE.Group();
  let diner;
  for (const site of gallery.buildings) {
    const building = site.buildings[0];
    const { width, length } = building;
    const projectedRoom = new THREE.Group();
    const bakedRoom = new THREE.Group();
    for (const room of [projectedRoom, bakedRoom]) {
      room.position.set(site.x - gallery.x, building.y - gallery.y, site.z - gallery.z);
      room.rotation.y = site.yaw;
    }
    projected.add(projectedRoom);
    if (building.type === 'diner') diner = projectedRoom;
    baked.add(bakedRoom);

    const parts = roadsideModularParts(building);
    const furniture = parts.filter(part => part.solid && part.interior && part.visible).map(part => {
      const center = new THREE.Vector3(part.x, part.y - building.y, part.z);
      return new THREE.Box3().setFromCenterAndSize(center, new THREE.Vector3(part.width, part.height, part.length));
    });
    let floor = 0;
    const heights = modularStoreyHeights(building.type);
    for (const height of heights) {
      const lamps = [
        new THREE.Vector3(-0.22 * width, floor + height - 0.33, 0.40 * length),
        new THREE.Vector3(0.22 * width, floor + height - 0.33, 0.67 * length),
      ];
      // Use the actual deck pieces so upstairs lighting leaves the stairwell open.
      const decks = parts.filter(part => part.finish === 'floor' &&
        Math.abs(part.y + part.height / 2 - building.y - floor) < 1e-5);
      for (const deck of decks) {
        const geometry = new THREE.PlaneGeometry(deck.width, deck.length);
        geometry.rotateX(-Math.PI / 2);
        geometry.translate(deck.x, floor + 0.006, deck.z);
        for (const [room, map] of [
          [projectedRoom, null],
          [bakedRoom, bakeDeck(deck, floor, lamps, furniture)],
        ]) {
          const material = new THREE.ShaderMaterial({
            uniforms: { power, lamps: { value: lamps }, bakedLight: { value: map } },
            defines: map ? { BAKED: 1 } : {},
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            vertexShader: `
              varying vec3 surfacePoint;
              varying vec2 lightUv;
              void main() {
                surfacePoint = position;
                lightUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
              }`,
            fragmentShader: `
              uniform float power;
              uniform vec3 lamps[2];
              uniform sampler2D bakedLight;
              varying vec3 surfacePoint;
              varying vec2 lightUv;
              float pool(vec3 lamp) {
                float radius = length(surfacePoint.xz - lamp.xz) / 5.0;
                float fade = max(0.0, 1.0 - radius * radius);
                return 0.48 * fade * fade;
              }
              void main() {
                #ifdef BAKED
                  float strength = texture2D(bakedLight, lightUv).r;
                #else
                  float strength = min(1.0, pool(lamps[0]) + pool(lamps[1]));
                #endif
                gl_FragColor = vec4(1.0, 0.74, 0.41, strength * power);
              }`,
          });
          room.add(new THREE.Mesh(geometry, material));
        }
      }
      floor += height;
    }
  }
  return { projected, baked, diner };
}

function bakeDeck(deck, floor, lamps, furniture) {
  const width = Math.ceil(deck.width * 4);
  const height = Math.ceil(deck.length * 4);
  const data = new Uint8Array(width * height);
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      ray.origin.set(
        deck.x + ((column + 0.5) / width - 0.5) * deck.width,
        floor + 0.006,
        deck.z - ((row + 0.5) / height - 0.5) * deck.length,
      );
      let strength = 0;
      for (const lamp of lamps) {
        ray.direction.subVectors(lamp, ray.origin);
        const distance = ray.direction.length();
        ray.direction.divideScalar(distance);
        const radius = Math.hypot(lamp.x - ray.origin.x, lamp.z - ray.origin.z) / 5;
        const fade = Math.max(0, 1 - radius * radius);
        if (fade === 0) continue;
        const blocked = furniture.some(box => box.containsPoint(ray.origin) ||
          (ray.intersectBox(box, hit) && hit.distanceTo(ray.origin) < distance));
        strength += 0.48 * fade * fade * (blocked ? 0.14 : 1);
      }
      data[row * width + column] = Math.round(Math.min(1, strength) * 255);
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RedFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
