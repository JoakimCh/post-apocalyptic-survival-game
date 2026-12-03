import * as THREE from 'three';
import { smoothstep } from './world-time.js?v=switchback-mountain-1';

// "Lit surfaces": city lamps lit inside the building materials' own shaders, with no three.js
// lights. Real point lights are evaluated for every lit pixel on screen (terrain and plants too)
// and change the shader programs whenever their number changes. Here only the city's building
// surfaces read a fixed list of the nearest lamps, and by day one uniform check skips it all.
export const CITY_LAMP_SLOTS = 8;
const NEAR_FULL = 44;
const NEAR_LIMIT = 66;
const FADE_SECONDS = 0.26;
// Relative strength of each kind of fitting on the surfaces it faces.
const KIND_LEVEL = { ceiling: 1.6, entrance: 2.6, street: 1.7 };

export function createCityLampUniforms() {
  return {
    cityLamps: { value: Array.from({ length: CITY_LAMP_SLOTS }, () => new THREE.Vector4(0, -1e4, 0, 1)) },
    cityLampLevels: { value: new Float32Array(CITY_LAMP_SLOTS) },
    cityLampPower: { value: 0 },
    // Active lamps are packed at the front, so the shader stops after this many.
    cityLampCount: { value: 0 },
  };
}

// Add lamp lighting to a lit material (instanced or not). Light falls off with distance within each
// fitting's range and only reaches faces turned towards it, which keeps it inside rooms: the outer
// faces of walls and the tops of upper floors face away from the lamps behind them.
export function applyCityLamps(material, uniforms) {
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = function (shader, renderer) {
    compile?.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `
      varying vec3 cityLampPoint;
      varying vec3 cityLampNormal;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        mat4 cityLampModel = modelMatrix * instanceMatrix;
      #else
        mat4 cityLampModel = modelMatrix;
      #endif
      cityLampPoint = (cityLampModel * vec4(transformed, 1.0)).xyz;
      // Normals through a scaled box: divide by the squared axis lengths (inverse transpose).
      mat3 cityLampAxes = mat3(cityLampModel);
      vec3 cityLampScale = vec3(dot(cityLampAxes[0], cityLampAxes[0]), dot(cityLampAxes[1], cityLampAxes[1]),
        dot(cityLampAxes[2], cityLampAxes[2]));
      cityLampNormal = cityLampAxes * (objectNormal / cityLampScale);
    `);
    shader.fragmentShader = `
      uniform vec4 cityLamps[${CITY_LAMP_SLOTS}];
      uniform float cityLampLevels[${CITY_LAMP_SLOTS}];
      uniform float cityLampPower;
      uniform int cityLampCount;
      varying vec3 cityLampPoint;
      varying vec3 cityLampNormal;
    ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
      if (cityLampPower > 0.0) {
        vec3 lampFace = normalize(cityLampNormal);
        float lampLight = 0.0;
        for (int i = 0; i < ${CITY_LAMP_SLOTS}; i++) {
          if (i >= cityLampCount) break;
          vec3 offset = cityLamps[i].xyz - cityLampPoint;
          float distanceSquared = dot(offset, offset);
          float rangeSquared = cityLamps[i].w * cityLamps[i].w;
          // Most lamps are out of range of most surfaces: skip the rest of the work for those.
          if (distanceSquared >= rangeSquared) continue;
          float fade = 1.0 - distanceSquared / rangeSquared;
          float facing = max(0.0, dot(lampFace, offset) * inversesqrt(max(distanceSquared, 0.01)));
          lampLight += cityLampLevels[i] * facing * fade * fade / (1.0 + 0.055 * distanceSquared);
        }
        outgoingLight += diffuseColor.rgb * vec3(1.0, 0.75, 0.43) * lampLight * cityLampPower;
      }
      #include <opaque_fragment>
    `);
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}-city-lamps`;
  return material;
}

// Picks the lamps nearest the player each frame and fades them in and out, so the list can change
// without lights popping. `fixtures` are in gallery space; `origin` is the gallery's world position.
export function createCityLampSelector(fixtures, origin, uniforms) {
  const slots = Array.from({ length: CITY_LAMP_SLOTS }, () => ({ index: -1, weight: 0 }));
  // `limit`: how many lamps the surfaces may use at once (8, or 4 for more speed).
  return (focus, power, delta, limit = CITY_LAMP_SLOTS) => {
    const x = focus.x - origin.x;
    const y = focus.y - origin.y;
    const z = focus.z - origin.z;
    uniforms.cityLampPower.value = power;
    const wanted = fixtures.map((fixture, index) => {
      const distance = Math.hypot(fixture.x - x, 2 * (fixture.y - y), fixture.z - z);
      // Keep lamps already shown a little longer so the list does not flicker at the edge.
      const held = slots.some(slot => slot.index === index && slot.weight > 0) ? 4 : 0;
      return { index, weight: 1 - smoothstep(NEAR_FULL, NEAR_LIMIT, distance), score: distance - held };
    }).filter(entry => entry.weight > 0).sort((a, b) => a.score - b.score).slice(0, Math.min(limit, CITY_LAMP_SLOTS));
    const desired = new Map(wanted.map(entry => [entry.index, entry.weight]));
    const step = Math.min(delta, 0.1) / FADE_SECONDS;
    for (const slot of slots) {
      const target = desired.get(slot.index) ?? 0;
      slot.weight += Math.max(-step, Math.min(step, target - slot.weight));
      if (slot.weight <= 0 && !desired.has(slot.index)) slot.index = -1;
    }
    const taken = new Set(slots.map(slot => slot.index));
    for (const [index, weight] of desired) {
      if (taken.has(index)) continue;
      const spare = slots.find(slot => slot.index === -1);
      if (!spare) break;
      spare.index = index;
      spare.weight = Math.min(step, weight);
    }
    // Pack the lit lamps at the front of the uniform arrays.
    let count = 0;
    for (const slot of slots) {
      if (slot.index === -1 || slot.weight <= 0) continue;
      const fixture = fixtures[slot.index];
      uniforms.cityLamps.value[count].set(origin.x + fixture.x, origin.y + fixture.y - 0.11, origin.z + fixture.z, fixture.range);
      uniforms.cityLampLevels.value[count] = (KIND_LEVEL[fixture.kind] ?? 1) * slot.weight;
      count++;
    }
    uniforms.cityLampLevels.value.fill(0, count);
    uniforms.cityLampCount.value = count;
    return slots;
  };
}
