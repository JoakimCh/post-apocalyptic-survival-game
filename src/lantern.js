import * as THREE from 'three';
import { smoothstep } from './world-time.js?v=mountain-river-1';
import { contactShadowTexture } from './vegetation.js?v=mountain-river-1';

// The survivor's lantern. Like the city's "lit surfaces" it uses no three.js light: a real point
// light is evaluated for every lit pixel on screen and recompiles the shaders when it comes and
// goes. Instead one shared uniform (position, strength) is read by the terrain, plant and
// character shaders, which add a warm pool of light within a few metres. By day the strength is
// zero and a single uniform check skips it.

export const LANTERN_RANGE = 11;
export const lanternLight = { value: new THREE.Vector4(0, -1e4, 0, 0) };
// The flashlight works the same way, as a cone: its lens (xyz) and strength (w), and the way it
// points (xyz) with the cosine of the cone's edge (w).
export const TORCH_RANGE = 34;
const TORCH_CONE = 0.36;
export const torchLight = { value: new THREE.Vector4(0, -1e4, 0, 0) };
export const torchAim = { value: new THREE.Vector4(0, 0, -1, Math.cos(TORCH_CONE)) };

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
    shader.uniforms.torchLight = torchLight;
    shader.uniforms.torchAim = torchAim;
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
      uniform vec4 torchLight;
      uniform vec4 torchAim;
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
      if (torchLight.w > 0.0) {
        vec3 toTorch = torchLight.xyz - lanternPoint;
        float torchDistance = length(toTorch);
        vec3 torchWay = toTorch / max(torchDistance, 0.001);
        float torchAlong = dot(-torchWay, torchAim.xyz);
        // A soft-edged cone with a brighter centre.
        float torchCone = smoothstep(torchAim.w, torchAim.w + 0.05, torchAlong) * (0.55 + 0.45 * smoothstep(torchAim.w + 0.04, 0.995, torchAlong));
        float torchReach = 1.0 - smoothstep(0.0, ${TORCH_RANGE.toFixed(1)}, torchDistance);
        if (torchCone * torchReach > 0.0) {
          float torchFacing = clamp(dot(normalize(lanternNormal), torchWay) * 0.8 + 0.2, 0.0, 1.0);
          // Falls off with distance, but not to nothing up close where the cone is narrow.
          float torchFall = torchReach * torchReach / (1.0 + torchDistance * 0.06);
          outgoingLight += diffuseColor.rgb * vec3(0.92, 0.95, 1.0) * (torchLight.w * torchCone * torchFall * torchFacing * 2.6);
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
      halo.visible = false;
      glass.color.copy(unlit);
    },
  };
}

// A beam's faint glow in the dusty air: a cone that fades along its length and to its edges.
function beamMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { strength: { value: 0 } },
    vertexShader: `
      varying float along;
      varying float edge;
      void main() {
        along = uv.y;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vec3 normalView = normalize(normalMatrix * normal);
        // Faint where the cone is seen edge-on, so it has no hard outline.
        edge = abs(dot(normalView, normalize(-view.xyz)));
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform float strength;
      varying float along;
      varying float edge;
      void main() {
        float fade = pow(along, 2.2) * edge * edge;
        gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * fade * strength, 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

// The flashlight: a dark metal tube with a wider head, pointing along -Z from its middle. In his
// hand it is turned to where he looks; on a gun it points where the barrel does.
export function createFlashlightModel() {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x1e1f21, roughness: 0.45, metalness: 0.6 });
  const lens = new THREE.MeshBasicMaterial({ color: 0x30343a });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.0135, 0.12, 10), metal);
  body.rotation.x = Math.PI / 2;
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.0145, 0.04, 12), metal);
  head.rotation.x = Math.PI / 2;
  head.position.z = -0.075;
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.017, 12), lens);
  glass.position.z = -0.0955;
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 8), new THREE.MeshStandardMaterial({ color: 0x3a3c3e, roughness: 0.8 }));
  tail.rotation.x = Math.PI / 2;
  tail.position.z = 0.064;
  group.add(body, head, glass, tail);
  // The glow of the beam in the air, 7 m long.
  const beamLength = 7;
  const beamGeometry = new THREE.ConeGeometry(Math.tan(TORCH_CONE * 0.8) * beamLength, beamLength, 20, 1, true);
  beamGeometry.translate(0, -beamLength / 2, 0);
  beamGeometry.rotateX(Math.PI / 2);
  const beam = new THREE.Mesh(beamGeometry, beamMaterial());
  beam.position.z = -0.1;
  beam.renderOrder = 2;
  beam.frustumCulled = false;
  group.add(beam);
  // The real light, as for the lantern.
  const light = new THREE.SpotLight(0xeef2ff, 0, TORCH_RANGE, TORCH_CONE, 0.35, 1.4);
  light.position.z = -0.1;
  light.target.position.z = -10;
  light.visible = false;
  group.add(light, light.target);
  let mode = 'lit-surfaces';
  const lit = new THREE.Color(0xf4f7ff);
  const unlit = new THREE.Color(0x30343a);
  const point = new THREE.Vector3();
  const way = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  return {
    group,
    light,
    setMode(next) {
      mode = next;
      light.visible = mode === 'real';
    },
    // `strength` 0-1; `flicker` 0-1 for failing batteries.
    update(strength, time, flicker = 0) {
      const stutter = flicker > 0 ? 1 - flicker * (0.5 + 0.5 * Math.sin(time * 37)) * (Math.sin(time * 5.3) > 0.4 ? 1 : 0.2) : 1;
      const level = strength * stutter;
      lens.color.copy(unlit).lerp(lit, Math.min(1, level * 1.5));
      beam.visible = level > 0.02;
      beam.material.uniforms.strength.value = level * 0.11;
      group.updateWorldMatrix(true, false);
      point.set(0, 0, -0.1).applyMatrix4(group.matrixWorld);
      group.getWorldQuaternion(quaternion);
      way.set(0, 0, -1).applyQuaternion(quaternion);
      light.intensity = mode === 'lit-surfaces' ? 0 : 60 * level;
      torchLight.value.set(point.x, point.y, point.z, mode === 'lit-surfaces' ? level : 0);
      torchAim.value.set(way.x, way.y, way.z, Math.cos(TORCH_CONE));
    },
    hide() {
      torchLight.value.w = 0;
      light.intensity = 0;
      beam.visible = false;
      lens.color.copy(unlit);
    },
  };
}
