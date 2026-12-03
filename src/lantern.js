import * as THREE from 'three';
import { smoothstep } from './world-time.js?v=switchback-mountain-1';
import { contactShadowTexture } from './vegetation.js?v=switchback-mountain-1';

// The survivor's lantern. Like the city's "lit surfaces" it uses no three.js light: a real point
// light is evaluated for every lit pixel on screen and recompiles the shaders when it comes and
// goes. Instead one shared uniform (position, strength) is read by the terrain, plant and
// character shaders, which add a warm pool of light within a few metres. By day the strength is
// zero and a single uniform check skips it.

export const LANTERN_RANGE = 11;
export const lanternLight = { value: new THREE.Vector4(0, -1e4, 0, 0) };

// Lit as the sun sets, like the car's headlights; off while he drives.
export function lanternStrength(sunY, onFoot) {
  return onFoot ? 1 - smoothstep(-0.20, 0.065, sunY) : 0;
}

// Add lantern light to a lit material (plain, instanced, batched or skinned).
export function applyLantern(material) {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey
    ? material.customProgramCacheKey.bind(material) : null;
  material.customProgramCacheKey = () => `${key ? key() : 'plain'}-lantern`;
  material.onBeforeCompile = function (shader, renderer) {
    compile?.call(this, shader, renderer);
    shader.uniforms.lanternLight = lanternLight;
    shader.vertexShader = `
      varying vec3 lanternPoint;
      varying vec3 lanternNormal;
    ` + shader.vertexShader.replace('#include <skinning_vertex>', `
      #include <skinning_vertex>
      mat4 lanternModel = modelMatrix;
      #ifdef USE_BATCHING
        lanternModel = lanternModel * batchingMatrix;
      #endif
      #ifdef USE_INSTANCING
        lanternModel = lanternModel * instanceMatrix;
      #endif
      lanternPoint = (lanternModel * vec4(transformed, 1.0)).xyz;
      // objectNormal is already skinned by this point.
      lanternNormal = mat3(lanternModel) * objectNormal;
    `);
    shader.fragmentShader = `
      uniform vec4 lanternLight;
      varying vec3 lanternPoint;
      varying vec3 lanternNormal;
    ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
      if (lanternLight.w > 0.0) {
        vec3 toLantern = lanternLight.xyz - lanternPoint;
        float lanternDistance = length(toLantern);
        float lanternReach = 1.0 - smoothstep(0.0, ${LANTERN_RANGE.toFixed(1)}, lanternDistance);
        if (lanternReach > 0.0) {
          // Wrapped so surfaces side-on to the flame still catch some of it.
          float lanternFacing = clamp(dot(normalize(lanternNormal), toLantern / max(lanternDistance, 0.001)) * 0.7 + 0.3, 0.0, 1.0);
          outgoingLight += diffuseColor.rgb * vec3(1.0, 0.66, 0.34) * (lanternLight.w * lanternReach * lanternReach * lanternFacing * 1.5);
        }
      }
      #include <opaque_fragment>
    `);
  };
  material.needsUpdate = true;
  return material;
}

// The lantern he carries: a small metal frame around a glass chimney, hanging from his hand.
export function createLanternModel() {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x2c2722, roughness: 0.6, metalness: 0.5 });
  const glass = new THREE.MeshBasicMaterial({ color: 0x3a3226 });
  const parts = [
    [new THREE.CylinderGeometry(0.055, 0.06, 0.02, 8), metal, -0.21],
    [new THREE.CylinderGeometry(0.04, 0.045, 0.1, 8), glass, -0.15],
    [new THREE.ConeGeometry(0.055, 0.05, 8), metal, -0.08],
  ];
  for (const [geometry, material, y] of parts) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    group.add(mesh);
  }
  for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.11, 0.008), metal);
    bar.position.set(Math.cos(angle) * 0.048, -0.15, Math.sin(angle) * 0.048);
    group.add(bar);
  }
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.005, 4, 10, Math.PI), metal);
  handle.position.y = -0.055;
  group.add(handle);
  // A soft halo so the flame reads from a distance.
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: contactShadowTexture(), color: 0xffa860, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  }));
  halo.position.y = -0.15;
  halo.scale.setScalar(0.7);
  group.add(halo);
  // The real light, used only when chosen in Graphics. It lights every material, the car,
  // buildings and rocks included, at the cost of a light evaluated for every lit pixel.
  const light = new THREE.PointLight(0xffb070, 0, LANTERN_RANGE, 2);
  light.position.y = -0.15;
  light.visible = false;
  group.add(light);
  let mode = 'lit-surfaces';
  const flame = new THREE.Color(0xffc27a);
  const unlit = new THREE.Color(0x3a3226);
  const flamePoint = new THREE.Vector3();
  return {
    group,
    light,
    // 'lit-surfaces' or 'real'. Changing it recompiles the lit shaders once.
    setMode(next) {
      mode = next;
      light.visible = mode === 'real';
    },
    // Light it by `strength` (0-1) and share its flame position with the shaders.
    update(strength, time) {
      const flicker = 1 + 0.06 * Math.sin(time * 13.1) + 0.04 * Math.sin(time * 7.3 + 1.1);
      glass.color.copy(unlit).lerp(flame, Math.min(1, strength * 1.5));
      halo.visible = strength > 0.02;
      halo.material.opacity = strength * 0.8 * flicker;
      group.updateWorldMatrix(true, false);
      flamePoint.set(0, -0.15, 0).applyMatrix4(group.matrixWorld);
      // The real light stays registered (only its intensity changes) so dusk does not recompile shaders.
      light.intensity = mode === 'lit-surfaces' ? 0 : 22 * strength * flicker;
      lanternLight.value.set(flamePoint.x, flamePoint.y, flamePoint.z, mode === 'lit-surfaces' ? strength * flicker : 0);
    },
    hide() {
      lanternLight.value.w = 0;
      light.intensity = 0;
    },
  };
}
