import * as THREE from 'three';
import { createPuffs, puffRate } from '../shared/car-effects.js?v=roadside-13';

// Dust thrown up by the wheels on sand and gravel, and tyre smoke where they slide on the road.
// A fixed pool of soft, camera-facing puffs (shared/car-effects.js), drawn in one instanced call.

const COUNT = 220;
export { puffRate };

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

  const puffs = createPuffs(COUNT);

  return {
    mesh,
    // `tyres` from the car body, `velocity` the car's (x, z), `greenAt` how grassy the ground is
    // (0 to 1), `sunHeight` for how bright the puffs are lit.
    update(tyres, velocity, delta, sunHeight, enabled, greenAt = () => 0) {
      mesh.visible = enabled;
      if (!enabled) {
        puffs.clear();
        geometry.instanceCount = 0;
        return;
      }
      daylight.value = 0.1 + 0.9 * THREE.MathUtils.smoothstep(sunHeight, -0.1, 0.3);
      const count = puffs.update(tyres, velocity, delta, (i, x, y, z, size, r, g, b, alpha) => {
        place.array.set([x, y, z, size], i * 4);
        tint.array.set([r, g, b, alpha], i * 4);
      }, greenAt);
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
