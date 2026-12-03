import * as THREE from 'three';

// Tyre marks: a ribbon behind each tyre, laid a segment at a time, faded out with age in the
// shader. Black rubber on the road where a tyre slides; on sand, gravel and grass a rut wherever
// a wheel rolls, darker where it slides. All tyres share one ring buffer and one draw call. The
// marks darken what lies under them (multiply blending), so they suit any light without lighting
// of their own.

export const ROAD = 0;
export const LOOSE = 1;
const SEGMENTS = 12000;
const SPACING = 0.45;
// Half the width of a tyre.
const HALF_WIDTH = 0.11;
// Seconds until a mark is gone, by kind.
const LIFE = { [ROAD]: 150, [LOOSE]: 75 };
const smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// How dark a mark this tyre leaves (0 none to 1 full), and of which kind.
export function markStrength({ paved, rolling, slip }) {
  const skid = smoothstep(1.2, 6, slip);
  if (paved) return skid;
  // Ruts wherever it rolls; deeper and wider spread where it slides.
  return Math.max(skid, rolling > 0.4 || slip > 0.4 ? 0.32 : 0);
}

export function createTyreMarks(scene) {
  const vertices = SEGMENTS * 4;
  const position = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3);
  // Birth time, strength, kind, unused.
  const mark = new THREE.BufferAttribute(new Float32Array(vertices * 4), 4);
  // Across the tyre (-1 to 1) and along the ribbon in metres, for the tread pattern.
  const tread = new THREE.BufferAttribute(new Float32Array(vertices * 2), 2);
  for (const attribute of [position, mark, tread]) attribute.setUsage(THREE.DynamicDrawUsage);
  const index = new Uint32Array(SEGMENTS * 6);
  for (let i = 0; i < SEGMENTS; i++) index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('mark', mark);
  geometry.setAttribute('tread', tread);
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.setDrawRange(0, 0);

  const time = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { time, roadLife: { value: LIFE[ROAD] }, looseLife: { value: LIFE[LOOSE] } },
    vertexShader: `
      attribute vec4 mark;
      attribute vec2 tread;
      uniform float time;
      uniform float roadLife;
      uniform float looseLife;
      varying float strength;
      varying float kind;
      varying vec2 treadUv;
      void main() {
        float life = mark.z > 0.5 ? looseLife : roadLife;
        float age = time - mark.x;
        strength = mark.y * (1.0 - smoothstep(life * 0.45, life, age)) * step(0.0, age);
        kind = mark.z;
        treadUv = tread;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying float strength;
      varying float kind;
      varying vec2 treadUv;
      void main() {
        float across = abs(treadUv.x);
        float edge = 1.0 - smoothstep(0.62, 1.0, across);
        float shade;
        vec3 tint;
        if (kind > 0.5) {
          // A rut: tread blocks pressed into the ground, a raised lip along each side.
          float blocks = step(0.5, fract(treadUv.y * 4.5 + step(0.0, treadUv.x) * 0.5));
          shade = edge * (0.62 + 0.38 * blocks) * (1.0 - 0.35 * smoothstep(0.55, 0.85, across));
          tint = vec3(0.6, 0.53, 0.45);
        } else {
          // Rubber: streaks along the slide.
          float streaks = 0.75 + 0.25 * sin(treadUv.x * 19.0);
          shade = edge * streaks;
          tint = vec3(0.16, 0.16, 0.17);
        }
        gl_FragColor = vec4(mix(vec3(1.0), tint, clamp(strength * shade, 0.0, 1.0)), 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.ZeroFactor,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  scene.add(mesh);

  let next = 0;
  let used = 0;
  // The end of each tyre's ribbon: its last centre and edges, or null where it was broken off.
  const ends = [];

  function addSegment(from, x, y, z, left, right, strength, kind, now, length) {
    const slot = next;
    next = (next + 1) % SEGMENTS;
    used = Math.min(SEGMENTS, used + 1);
    const v = slot * 4;
    position.array.set([...from.left, ...from.right, ...left, ...right], v * 3);
    mark.array.set([now, from.strength, kind, 0, now, from.strength, kind, 0, now, strength, kind, 0, now, strength, kind, 0], v * 4);
    tread.array.set([-1, from.along, 1, from.along, -1, from.along + length, 1, from.along + length], v * 2);
    for (const [attribute, size] of [[position, 3], [mark, 4], [tread, 2]]) {
      attribute.addUpdateRange(v * size, 4 * size);
      attribute.needsUpdate = true;
    }
  }

  return {
    mesh,
    // `tyres` from the car body; `forward` the car's heading (x, z); `now` in seconds.
    update(tyres, forward, now, enabled) {
      time.value = now;
      mesh.visible = enabled;
      if (!enabled) {
        ends.length = 0;
        return;
      }
      for (const [i, tyre] of tyres.entries()) {
        const strength = tyre.contact ? markStrength(tyre) : 0;
        const end = ends[i];
        if (strength <= 0.01) {
          ends[i] = null;
          continue;
        }
        const kind = tyre.paved ? ROAD : LOOSE;
        // Lay the mark across the direction the tyre moves, or across the car when it slides sideways.
        let dx = end ? tyre.x - end.x : forward.x;
        let dz = end ? tyre.z - end.z : forward.z;
        const length = Math.hypot(dx, dz);
        if (end && length < SPACING) continue;
        if (!(length > 1e-4)) continue;
        dx /= length;
        dz /= length;
        // Keep the edges on the same sides when the car reverses, or the segment twists.
        if (end && dx * end.dx + dz * end.dz < 0) {
          dx = -dx;
          dz = -dz;
        }
        const y = tyre.y + 0.02;
        const left = [tyre.x - dz * HALF_WIDTH, y, tyre.z + dx * HALF_WIDTH];
        const right = [tyre.x + dz * HALF_WIDTH, y, tyre.z - dx * HALF_WIDTH];
        // A long gap (a jump, a teleport) or a change of surface starts a new ribbon.
        if (end && length < 3 && end.kind === kind) {
          addSegment(end, tyre.x, y, tyre.z, left, right, strength, kind, now, length);
          for (let k = 0; k < 3; k++) {
            end.left[k] = left[k];
            end.right[k] = right[k];
          }
          Object.assign(end, { x: tyre.x, z: tyre.z, dx, dz, strength, along: end.along + length });
        } else {
          ends[i] = { x: tyre.x, z: tyre.z, dx, dz, left, right, strength, kind, along: 0 };
        }
      }
      geometry.setDrawRange(0, used * 6);
    },
    clear() {
      ends.length = 0;
      next = 0;
      used = 0;
      geometry.setDrawRange(0, 0);
    },
  };
}
