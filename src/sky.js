import { useEmptyPixels } from './foreground.js?v=switchback-mountain-1';
import * as THREE from 'three';
import { noise } from './terrain.js?v=switchback-mountain-1';
import { skyState } from './world-time.js?v=switchback-mountain-1';

const vertexShader = deferred => /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    ${deferred ? 'gl_Position.z = gl_Position.w;' : ''}
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 zenith;
  uniform vec3 horizon;
  uniform vec3 sunDirection;
  uniform vec3 cloudLight;
  uniform float night;
  uniform vec3 cloudCover;
  uniform vec2 drift;
  uniform sampler2D cloudPattern;
  varying vec3 vDirection;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float stars(vec3 ray) {
    vec2 grid = vec2(atan(ray.z, ray.x) / 6.2831853, asin(clamp(ray.y, -1.0, 1.0)) / 3.1415927);
    grid *= vec2(425.0, 225.0);
    vec2 cell = floor(grid);
    float roll = hash(cell);
    vec2 center = vec2(hash(cell + 13.2), hash(cell + 27.3)) * 0.52 + 0.24;
    float distanceToStar = length(fract(grid) - center);
    return step(0.965, roll) * (1.0 - smoothstep(0.055, 0.24, distanceToStar)) * hash(cell + 4.6);
  }

  void main() {
    vec3 ray = normalize(vDirection);
    float altitude = max(ray.y, 0.0);
    vec3 sky = mix(horizon, zenith, pow(altitude, 0.52));
    float toSun = dot(ray, sunDirection);
    float toMoon = -toSun;
    sky += vec3(1.0, 0.48, 0.17) * pow(max(toSun, 0.0), 12.0) * 0.16 * (1.0 - night);
    sky += vec3(1.4, 1.03, 0.66) * smoothstep(0.99954, 0.99977, toSun);
    sky += vec3(0.65, 0.74, 1.0) * smoothstep(0.99972, 0.99986, toMoon) * night;
    if (night > 0.0 && ray.y > 0.0) {
      sky += vec3(0.58, 0.71, 1.0) * stars(ray) * night *
        (1.0 - cloudCover.z * 0.98) * smoothstep(0.02, 0.22, altitude);
    }

    if (ray.y > 0.0 && dot(cloudCover, vec3(1.0)) > 0.0) {
      vec2 p = ray.xz / (altitude + 0.14);
      vec3 lowField = texture2D(cloudPattern, p * 0.55 + drift).rgb;
      float wisps = texture2D(cloudPattern, p * vec2(0.35, 1.28) + drift * 0.72).g;
      float cumulus = smoothstep(0.57, 0.70, lowField.r);
      float cirrus = smoothstep(0.47, 0.80, wisps);
      float layer = mix(0.89, 1.0, lowField.b);
      float coverage = 1.0 - (1.0 - cumulus * cloudCover.x) * (1.0 - cirrus * cloudCover.y) *
        (1.0 - layer * cloudCover.z);
      float highlights = mix(0.64, 1.06, lowField.b) + pow(max(toSun, 0.0), 9.0) * 0.18;
      sky = mix(sky, cloudLight * highlights, coverage * smoothstep(0.005, 0.13, altitude));
    }

    gl_FragColor = vec4(sky, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function makeCloudPattern(seed) {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = (frequency, salt) =>
        noise(x * frequency / size, y * frequency / size, seed ^ salt, frequency);
      data.set([
        (0.62 * n(5, 71) + 0.26 * n(13, 72) + 0.12 * n(31, 73)) * 255,
        (0.67 * n(7, 81) + 0.33 * n(21, 82)) * 255,
        (0.75 * n(6, 91) + 0.25 * n(19, 92)) * 255, 255,
      ], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function createAtmosphere(seed, scene, horizonColor, deferredBackground = false) {
  const uniforms = {
    zenith: { value: new THREE.Color() },
    horizon: { value: horizonColor },
    sunDirection: { value: new THREE.Vector3() },
    cloudLight: { value: new THREE.Color() },
    night: { value: 0 },
    cloudCover: { value: new THREE.Vector3() },
    drift: { value: new THREE.Vector2() },
    cloudPattern: { value: makeCloudPattern(seed) },
  };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(550, 24, 16), new THREE.ShaderMaterial({
    uniforms, vertexShader: vertexShader(deferredBackground), fragmentShader, side: THREE.BackSide, depthWrite: false,
  }));
  sky.renderOrder = deferredBackground ? 100 : -100;
  if (deferredBackground) useEmptyPixels(sky.material);
  sky.frustumCulled = false;
  const ambient = new THREE.HemisphereLight(0xffffff, 0x695643, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  const moon = new THREE.DirectionalLight(0x92acff, 0.12);
  scene.add(sky, ambient, sun, moon);

  const nightTop = new THREE.Color('#080f24');
  const dayTop = new THREE.Color('#2768ac');
  const twilightTop = new THREE.Color('#465480');
  const nightHorizon = new THREE.Color('#172238');
  const dayHorizon = new THREE.Color('#b4bdba');
  const twilightHorizon = new THREE.Color('#d18b63');
  const graySky = new THREE.Color('#87959d');
  const nightCloud = new THREE.Color('#202d46');
  const dayCloud = new THREE.Color('#e1e4dd');
  const duskCloud = new THREE.Color('#a86a5e');
  const daySun = new THREE.Color('#fff5db');
  const duskSun = new THREE.Color('#f6a365');

  return (hour, preset, camera) => {
    const state = skyState(seed, hour, preset);
    const { azimuth, sunY, daylight, twilight, night, low, high, sheet } = state;
    sky.position.copy(camera.position);
    uniforms.sunDirection.value.set(Math.cos(azimuth), sunY, -0.23 * Math.sin(azimuth)).normalize();
    uniforms.night.value = night;
    uniforms.cloudCover.value.set(low, high, sheet);
    uniforms.drift.value.set((hour * 0.041 + camera.position.x / 9000) % 1,
      (hour * 0.023 + camera.position.z / 9000) % 1);
    uniforms.zenith.value.copy(nightTop).lerp(dayTop, daylight).lerp(twilightTop, twilight * 0.65)
      .lerp(graySky, sheet * daylight * 0.68);
    uniforms.horizon.value.copy(nightHorizon).lerp(dayHorizon, daylight)
      .lerp(twilightHorizon, twilight * 0.66).lerp(graySky, sheet * daylight * 0.4);
    uniforms.cloudLight.value.copy(nightCloud).lerp(dayCloud, daylight)
      .lerp(duskCloud, twilight * 0.57);
    ambient.color.copy(uniforms.zenith.value).lerp(uniforms.horizon.value, 0.68);
    ambient.intensity = 0.61 + 1.55 * daylight;
    sun.position.copy(uniforms.sunDirection.value);
    sun.color.copy(daySun).lerp(duskSun, twilight * 0.78);
    sun.intensity = daylight * (1 - sheet * 0.74) * 2.2;
    moon.position.copy(uniforms.sunDirection.value).negate();
    moon.intensity = night * (1 - sheet * 0.8) * 0.24;
    return sunY;
  };
}
