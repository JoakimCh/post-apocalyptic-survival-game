import { camera, packedNormal } from './shader-common.js?v=native-102-traveler';

const atmosphere = /* wgsl */ `
fn skyHash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}
// A star field on a latitude-longitude grid, as in the original's sky.
fn stars(ray: vec3f) -> f32 {
  let grid = vec2f(atan2(ray.z, ray.x) / 6.2831853, asin(clamp(ray.y, -1.0, 1.0)) / 3.1415927) * vec2f(425.0, 225.0);
  let cell = floor(grid);
  let roll = skyHash(cell);
  let center = vec2f(skyHash(cell + 13.2), skyHash(cell + 27.3)) * 0.52 + 0.24;
  let toStar = length(fract(grid) - center);
  return step(0.965, roll) * (1.0 - smoothstep(0.055, 0.24, toStar)) * skyHash(cell + 4.6);
}
// An octave of the cloud pattern, faded towards its mean where it gets finer than a pixel.
fn cloudOctave(uv: vec2f, frequency: f32, blur: f32, salt: f32) -> f32 {
  return mix(valueNoise(uv * frequency + salt), 0.5, smoothstep(0.25, 0.8, blur * frequency));
}
fn skyColor(dir: vec3f) -> vec3f {
  let altitude = max(dir.y, 0.0);
  let night = view.skyZenith.w;
  var color = mix(view.horizon.rgb, view.skyZenith.rgb, pow(altitude, 0.52));
  let toSun = dot(dir, view.sun.xyz);
  color += vec3f(1.0, 0.48, 0.17) * pow(max(toSun, 0.0), 12.0) * 0.16 * (1.0 - night);
  color += vec3f(1.4, 1.03, 0.66) * smoothstep(0.99954, 0.99977, toSun);
  color += vec3f(0.65, 0.74, 1.0) * smoothstep(0.99972, 0.99986, -toSun) * night;
  // Narrow aureoles around the sun and moon, strongest in clear air.
  let cover = view.clouds.xyz;
  let halo = smoothstep(0.975, 1.0, abs(toSun)) * (1.0 - cover.z);
  color += select(vec3f(0.035, 0.052, 0.095) * night,
    vec3f(0.52, 0.22, 0.068) * (1.0 - night), toSun > 0.0) * halo * halo;
  if (night > 0.0 && dir.y > 0.0) {
    color += vec3f(0.58, 0.71, 1.0) * stars(dir) * night * (1.0 - cover.z * 0.98) * smoothstep(0.02, 0.22, altitude);
  }
  if (dir.y > 0.0 && dot(cover, vec3f(1.0)) > 0.0) {
    // The original's cloud texture: cumulus, cirrus wisps and a sheet over a flat sky plane.
    let p = dir.xz / (altitude + 0.14);
    let drift = vec2f(view.cloudLight.w, view.clouds.w);
    let uv = p * 0.55 + drift;
    let blur = 0.004 / (altitude + 0.02);
    var low = 0.0;
    var relief = 0.0;
    if (cover.x > 0.0) {
      let bulk = cloudOctave(uv, 5.0, blur, 0.0);
      // Compare density toward the sun for lit edges and shaded undersides.
      let sunward = uv + view.sun.xz * 0.052;
      relief = bulk - cloudOctave(sunward, 5.0, blur, 0.0);
      low = 0.62 * bulk + 0.26 * cloudOctave(uv, 13.0, blur, 17.0) + 0.12 * cloudOctave(uv, 31.0, blur, 41.0);
    }
    let sheetField = 0.75 * cloudOctave(uv, 6.0, blur, 73.0) + 0.25 * cloudOctave(uv, 19.0, blur, 91.0);
    let wispUV = p * vec2f(0.35, 1.28) + drift * 0.72;
    var wisps = 0.0;
    if (cover.y > 0.0) {
      wisps = 0.67 * cloudOctave(wispUV, 7.0, blur * 1.28, 23.0) + 0.33 * cloudOctave(wispUV, 21.0, blur * 1.28, 57.0);
    }
    let cumulus = smoothstep(0.57, 0.70, low);
    let cirrus = smoothstep(0.47, 0.80, wisps);
    let layer = mix(0.89, 1.0, sheetField);
    let coverage = 1.0 - (1.0 - cumulus * cover.x) * (1.0 - cirrus * cover.y) * (1.0 - layer * cover.z);
    // Dense cloud centres are darker than their sunlit edges.
    let shade = smoothstep(0.60, 0.83, low) * cover.x;
    let rim = pow(max(toSun, 0.0), 9.0) * (0.18 + 0.30 * (1.0 - shade));
    let highlights = clamp(mix(0.54, 1.24, sheetField) - 0.40 * shade
      + 0.88 * relief * cumulus * cover.x * view.sun.w + rim, 0.30, 1.60);
    color = mix(color, view.cloudLight.rgb * highlights, coverage * smoothstep(0.005, 0.13, altitude));
  }
  return color;
}
`;

export const sky = camera + atmosphere + /* wgsl */ `
struct SkyOut { @builtin(position) position: vec4f, @location(0) screen: vec2f }
@vertex fn skyVertex(@builtin(vertex_index) i: u32) -> SkyOut {
  let p = array<vec2f, 3>(vec2f(-1,-1), vec2f(3,-1), vec2f(-1,3))[i];
  var out: SkyOut;
  out.position = vec4f(p, 1, 1);
  out.screen = p;
  return out;
}
@fragment fn skyFragment(in: SkyOut) -> @location(0) vec4f {
  let dir = normalize(view.forward.xyz + view.right.xyz * in.screen.x / view.lens.x
    + view.up.xyz * in.screen.y / view.lens.y);
  return displayColor(skyColor(dir));
}
`;

export const mountainHorizon = camera + atmosphere + packedNormal + /* wgsl */ `
@group(1) @binding(0) var mountainSamples: texture_2d<u32>;
@group(1) @binding(1) var mountainStone: texture_2d<f32>;
struct MountainOut {
  @builtin(position) position: vec4f,
  @location(0) relative: vec3f,
  @location(1) rock: vec4f,
}
@vertex fn horizonVertex(@builtin(vertex_index) i: u32) -> MountainOut {
  let stride = u32(view.mountainWindow.w);
  let cell = vec2i(i32(i % stride), i32(i / stride));
  let step = view.mountainWindow.z;
  let sampled = textureLoad(mountainSamples, cell, 0);
  let offsets = vec2u(sampled.w & 65535u, sampled.w >> 16u);
  let horizontal = view.mountainWindow.xy + vec2f(offsets) * (0.5 * step);
  let range = distance(horizontal, view.eye.xz);
  let elevation = bitcast<f32>(sampled.x);
  let normal = storedNormal(sampled.z);
  let near = view.quality.z;
  let overlap = 1.0 - smoothstep(near * 0.65, near + step, range);
  let world = vec3f(horizontal.x, elevation - 80.0 * overlap, horizontal.y);
  let clip = project(world);
  let depth = 0.999 + 0.00085 * clamp(clip.w / (view.quality.w + 4000.0), 0.0, 1.0);
  var out: MountainOut;
  // A coarse triangle can bridge a valley and pass through the eye even
  // with back-face culling. Clip the inner patch against z=w in hardware.
  // Positive bias can only move it farther back in the reserved depth band.
  let inner = max(near * 0.62, step * 0.85);
  let reject = max(0.0, inner - range) * 0.012;
  out.position = vec4f(clip.xy, depth * clip.w + reject, clip.w);
  out.relative = world - view.eye.xyz;
  // Scatter toward a cooler sky on the shaded side and warmer dust
  // facing the sun. Work per vertex even when a ridge fills the screen.
  let ray = world - view.eye.xyz;
  let d = max(length(ray), 1.0);
  let forward = max(0.0, dot(ray, view.sun.xyz) / d);
  let warmth = forward * forward * forward;
  let tint = mix(vec3f(0.68, 0.84, 1.18), vec3f(1.22, 1.02, 0.85), warmth);
  let air = view.horizon.rgb * mix(vec3f(1.0), tint, view.sun.w * (1.0 - view.clouds.z));
  let haze = distanceFog(d);
  let rock = rgb(sampled.y) * illumination(normal) * cloudTransmission(horizontal);
  // Dust sits low. Tall peaks keep a darker crown above the valley haze.
  let basin = 1.0 - smoothstep(45.0, 430.0, elevation);
  let veil = smoothstep(650.0, 4000.0, d) * (1.0 - haze);
  let face = 1.0 - smoothstep(0.68, 0.98, normal.y);
  let pigment = rock * mix(vec3f(1.0), vec3f(0.81, 0.84, 0.90), face);
  let sky = mix(view.horizon.rgb, air, 1.0 - haze);
  let fog = haze + (0.10 + 0.31 * basin) * veil;
  let detail = smoothstep(36.0, 165.0, elevation) * (1.0 - smoothstep(2400.0, 6200.0, d));
  out.rock = vec4f(mix(pigment, sky, fog), detail * (1.0 - fog));
  return out;
}
@fragment fn horizonFragment(in: MountainOut) -> @location(0) vec4f {
  let range = length(in.relative.xz);
  let fade = smoothstep(view.quality.w - 2800.0, view.quality.w, range);
  // One filtered sample breaks up broad flat faces. Fade it before the
  // outer band where individual beds are smaller than a screen pixel.
  let world = in.relative + view.eye.xyz;
  let uv = vec2f(dot(world.xz, vec2f(0.0042, 0.0031)),
    dot(world, vec3f(-0.0015, 0.008, 0.0017)));
  let dx = dpdx(uv);
  let dy = dpdy(uv);
  var terrain = in.rock.rgb;
  if (in.rock.w > 0.01) {
    let stone = textureSampleGrad(mountainStone, cloudSampler, uv, dx, dy);
    terrain *= 1.0 + dot(stone.ba - vec2f(0.5, 0.54), vec2f(0.96, 1.52)) * in.rock.w;
  }
  if (fade == 0.0) { return displayColor(terrain); }
  return displayColor(mix(terrain, skyColor(normalize(in.relative)), fade));
}
`;
