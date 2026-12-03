import * as THREE from 'three';
import { randomAt } from './terrain.js?v=switchback-mountain-1';

// Dust thrown up by the wheels on sand and gravel, and tyre smoke where they slide on the road.
// A fixed pool of soft, camera-facing puffs, simulated here and drawn in one instanced call.

const COUNT = 220;
const DUST = [0.66, 0.55, 0.41];
const GREEN_DUST = [0.52, 0.5, 0.38];
const SMOKE = [0.78, 0.78, 0.76];

// Puffs per second from one tyre, and of which kind (0 none, 1 dust, 2 smoke).
export function puffRate({ contact, paved, rolling, slip }, green = 0) {
  if (!contact) return [0, 0];
  if (paved) return slip > 4 ? [Math.min(22, (slip - 4) * 4), 2] : [0, 0];
  // Grassy ground throws up less.
  const rate = (Math.max(0, rolling - 3) * 0.8 + Math.max(0, slip - 1) * 2.4) * (1 - 0.6 * green);
  return [Math.min(30, rate), 1];
}

export function createCarDust(scene) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  // Centre and size; colour and opacity.
  const place = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4);
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4);
  place.setUsage(THREE.DynamicDrawUsage);
  tint.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('place', place);
  geometry.setAttribute('tint', tint);
  geometry.instanceCount = 0;
  const daylight = { value: 1 };
  const material = new THREE.ShaderMaterial({
    uniforms: { daylight },
    vertexShader: `
      attribute vec4 place;
      attribute vec4 tint;
      varying vec4 color;
      varying vec2 corner;
      void main() {
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 world = place.xyz + (right * position.x + up * position.y) * place.w;
        color = tint;
        corner = position.xy;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }`,
    fragmentShader: `
      uniform float daylight;
      varying vec4 color;
      varying vec2 corner;
      void main() {
        float r = length(corner);
        float alpha = color.a * (1.0 - smoothstep(0.15, 1.0, r));
        if (alpha < 0.004) discard;
        // Lit from above: a little brighter on top.
        float shade = daylight * (0.82 + 0.18 * corner.y);
        gl_FragColor = vec4(color.rgb * shade, alpha);
      }`,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  scene.add(mesh);

  const puffs = Array.from({ length: COUNT }, () => ({ age: 0, life: 0 }));
  const owed = [];
  let cursor = 0;
  let serial = 0;

  function emit(tyre, kind, velocity, green) {
    const puff = puffs[cursor];
    cursor = (cursor + 1) % COUNT;
    const r = k => randomAt(serial, k, 0x0d57);
    serial++;
    const smoke = kind === 2;
    // Kicked up and back, trailing the car, spreading out.
    Object.assign(puff, {
      x: tyre.x + (r(1) - 0.5) * 0.3, y: tyre.y + 0.15, z: tyre.z + (r(2) - 0.5) * 0.3,
      vx: velocity.x * (smoke ? 0.12 : 0.25) + (r(3) - 0.5) * 1.6,
      vy: (smoke ? 0.5 : 0.9) + r(4) * (smoke ? 0.6 : 1.3),
      vz: velocity.z * (smoke ? 0.12 : 0.25) + (r(5) - 0.5) * 1.6,
      age: 0, life: (smoke ? 1.6 : 1.4) + r(6) * (smoke ? 1.4 : 1.4),
      size: (smoke ? 0.45 : 0.45) + r(7) * 0.3, grow: smoke ? 1.7 : 1.8,
      alpha: smoke ? 0.34 : 0.46,
      color: smoke ? SMOKE : green > 0.5 ? GREEN_DUST : DUST,
    });
  }

  return {
    mesh,
    // `tyres` from the car body, `velocity` the car's (x, z), `greenAt` how grassy the ground is
    // (0 to 1), `sunHeight` for how bright the puffs are lit.
    update(tyres, velocity, delta, sunHeight, enabled, greenAt = () => 0) {
      mesh.visible = enabled;
      if (!enabled) {
        for (const puff of puffs) puff.life = 0;
        geometry.instanceCount = 0;
        return;
      }
      daylight.value = 0.1 + 0.9 * THREE.MathUtils.smoothstep(sunHeight, -0.1, 0.3);
      if (tyres) {
        for (const [i, tyre] of tyres.entries()) {
          const green = tyre.contact && !tyre.paved ? greenAt(tyre.x, tyre.z) : 0;
          const [rate, kind] = puffRate(tyre, green);
          owed[i] = (owed[i] ?? 0) + rate * delta;
          while (owed[i] >= 1) {
            owed[i]--;
            emit(tyre, kind, velocity, green);
          }
          if (!rate) owed[i] = 0;
        }
      }
      let count = 0;
      for (const puff of puffs) {
        if (puff.age >= puff.life) continue;
        puff.age += delta;
        if (puff.age >= puff.life) continue;
        const drag = Math.exp(-2.2 * delta);
        puff.vx *= drag;
        puff.vz *= drag;
        puff.vy = puff.vy * drag + 0.05 * delta;
        puff.x += puff.vx * delta;
        puff.y += puff.vy * delta;
        puff.z += puff.vz * delta;
        const t = puff.age / puff.life;
        const size = puff.size * (1 + puff.grow * Math.sqrt(t) * 2);
        // Lift the growing puff so its soft edge never cuts into the ground.
        place.array.set([puff.x, puff.y + size * 0.7, puff.z, size], count * 4);
        tint.array.set([...puff.color, puff.alpha * Math.min(1, t * 6) * (1 - t) ** 1.5], count * 4);
        count++;
      }
      geometry.instanceCount = count;
      if (count) {
        place.addUpdateRange(0, count * 4);
        tint.addUpdateRange(0, count * 4);
        place.needsUpdate = true;
        tint.needsUpdate = true;
      }
    },
  };
}
