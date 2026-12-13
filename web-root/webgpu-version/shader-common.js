import { MAX_PLAYERS } from './traveler-profile.js?v=native-112-handling';
import { LOCAL_LIGHTS } from './settlement-light.js?v=native-112-handling';
import { MAX_OPEN } from './building-interiors.js?v=native-112-handling';
import { ATLAS_COLUMNS, STRIDE } from './tiles.js?v=native-112-handling';

export const camera = /* wgsl */ `
struct View {
  eye: vec4f,
  right: vec4f,
  up: vec4f,
  forward: vec4f,
  lens: vec4f,
  sun: vec4f,
  horizon: vec4f,
  limits: vec4f,
  quality: vec4f,
  mountainWindow: vec4f,
  surfaceQuality: vec4f,
  // The sky and lights of the hour and weather (sky-light.js): zenith colour and night share,
  // cloud colour and drift x, cloud cover (low, high, sheet) and drift z, ambient light and
  // twilight share, sunlight, moonlight (the moon stands opposite the sun).
  skyZenith: vec4f,
  cloudLight: vec4f,
  clouds: vec4f,
  ambient: vec4f,
  sunLight: vec4f,
  moonLight: vec4f,
  // The ambient light from below (the original's hemisphere light's ground colour).
  groundLight: vec4f,
  // Centres of the open buildings, two per vec4; unused slots lie far away.
  open: array<vec4f, ${MAX_OPEN / 2}>,
  lamps: array<vec4f, ${LOCAL_LIGHTS}>,
  travel: array<vec4f, ${MAX_PLAYERS * 4}>,
}
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var cloudGrid: texture_2d<f32>;
@group(0) @binding(2) var cloudSampler: sampler;
// Evaluate cones at the shaded point so even a large wall can catch a
// narrow beam when all four corners are outside it.
fn traveler(world: vec3f, slot: u32) -> vec3f {
  let source = view.travel[slot];
  if (source.w == 0.0) { return vec3f(0.0); }
  let delta = world - source.xyz;
  if (dot(delta, delta) > source.w * source.w) { return vec3f(0.0); }
  if (all(view.travel[slot + 1u].xyz == vec3f(0.0))) {
    let radius = length(delta);
    let fade = 1.0 - smoothstep(1.0, source.w, radius);
    return vec3f(2.35, 1.32, 0.51) * fade / (1.0 + radius * radius * 0.13);
  }
  let car = view.travel[slot + 2u].w > 0.0;
  var intensity = 0.0;
  for (var i = 0u; i < 4u; i += 2u) {
    let lamp = view.travel[slot + i];
    if (lamp.w == 0.0) { break; }
    let ray = view.travel[slot + i + 1u];
    let d = world - lamp.xyz;
    let range = max(0.001, length(d));
    let axis = dot(d, ray.xyz) / range;
    let core = smoothstep(select(0.953, 0.938, car), 0.996, axis);
    let spill = smoothstep(0.72, 0.97, axis) * (1.0 - smoothstep(1.0, 12.0, range));
    let falloff = 1.0 - smoothstep(0.06, 1.0, range / lamp.w);
    intensity += ray.w * (core + 0.20 * spill) * falloff * falloff;
  }
  return select(vec3f(2.65, 2.78, 2.9), vec3f(1.47, 1.26, 0.91), car) * intensity;
}
fn travelLightOn(world: vec3f, normal: vec3f) -> vec3f {
  var value = vec3f(0.0);
  for (var slot = 0u; slot < ${MAX_PLAYERS * 4}u; slot += 4u) {
    let source = view.travel[slot];
    if (source.w == 0.0) { break; }
    let toLamp = source.xyz - world;
    let facing = dot(normal, toLamp) * inverseSqrt(max(0.001, dot(toLamp, toLamp)));
    let scale = select(1.0, 0.085 + 0.85 * max(0.0, facing), any(normal != vec3f(0.0)));
    value += traveler(world, slot) * scale;
  }
  return value;
}
fn travelLight(world: vec3f) -> vec3f { return travelLightOn(world, vec3f(0.0)); }
fn localLight(world: vec3f) -> vec3f {
  if (view.lamps[0].w <= 0.0) { return vec3f(0.0); }
  var weight = 0.0;
  for (var i = 0u; i < ${LOCAL_LIGHTS}u; i++) {
    let lamp = view.lamps[i];
    if (lamp.w <= 0.0) { break; }
    let d = world - lamp.xyz;
    let fade = max(0.0, 1.0 - dot(d,d) / (lamp.w * lamp.w));
    weight += fade * fade;
  }
  return vec3f(1.45, 0.82, 0.39) * weight * view.skyZenith.w;
}
fn valueNoise(p: vec2f) -> f32 {
  let f = fract(p);
  let coord = floor(p) + f * f * (3.0 - 2.0 * f) + 0.5;
  return textureSampleLevel(cloudGrid, cloudSampler, coord / 256.0, 0.0).r;
}
// Shadow the landscape with just the broadest cumulus octave. The spare
// light components carry the projected offset and daylight-weighted strength.
fn cloudTransmission(xz: vec2f) -> f32 {
  if (view.groundLight.w <= 0.0) { return 1.0; }
  let uv = xz / 9000.0 + vec2f(view.sunLight.w, view.moonLight.w);
  return 1.0 - view.groundLight.w * smoothstep(0.53, 0.83, valueNoise(uv * 5.0));
}
fn project(world: vec3f) -> vec4f {
  let rel = world - view.eye.xyz;
  let x = dot(rel, view.right.xyz);
  let y = dot(rel, view.up.xyz);
  let z = dot(rel, view.forward.xyz);
  return vec4f(x * view.lens.x, y * view.lens.y, z * view.lens.z - view.lens.w, z);
}
fn rgb(bits: u32) -> vec3f {
  return vec3f(f32(bits & 255u), f32((bits >> 8u) & 255u), f32((bits >> 16u) & 255u)) / 255.0;
}
fn illumination(normal: vec3f) -> vec3f {
  let toSun = dot(normal, view.sun.xyz);
  // Sky light from above, the warm ground's from below: steep faces turned from the sun darken.
  let ambient = mix(view.groundLight.rgb, view.ambient.rgb, 0.5 + 0.5 * normal.y);
  return ambient + view.sunLight.rgb * max(0.0, toSun) + view.moonLight.rgb * max(0.0, -toSun);
}
// Aerial perspective as in the original: desert air is clear, so ranges pale gradually and stay
// visible as layered silhouettes far beyond the streamed terrain.
// Keep the clear-weather falloff at 9 km.
fn distanceFog(range: f32) -> f32 {
  // Humid air scatters more light and separates overlapping ridge lines.
  let density = (1.0 + 0.36 * view.clouds.z + 0.10 * view.clouds.x) / 9000.0;
  return 1.0 - exp(-max(range - 250.0, 0.0) * density);
}
fn shade(base: vec3f, normal: vec3f, world: vec3f) -> vec3f {
  let light = illumination(normal) + travelLightOn(world, normal);
  return mix(base * light, view.horizon.rgb, distanceFog(length(world - view.eye.xyz)));
}
fn displayColor(linear: vec3f) -> vec4f {
  return vec4f(sqrt(max(linear, vec3f(0.0))), 1.0);
}
struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) color: vec3f,
}
@fragment fn litFragment(in: VertexOut) -> @location(0) vec4f {
  return displayColor(in.color);
}
`;

export const atlasAddress = /* wgsl */ `
fn atlasAddress(uv: vec2i, slot: i32) -> vec2i {
  return uv + vec2i(slot % ${ATLAS_COLUMNS}, slot / ${ATLAS_COLUMNS}) * ${STRIDE};
}
`;

export const packedNormal = /* wgsl */ `
fn snorm16(encoded: u32) -> f32 {
  // Sign-extend the low 16 bits packed by packUnitNormal.
  let signed = bitcast<i32>(encoded << 16u) >> 16u;
  return max(-1.0, f32(signed) / 32767.0);
}
fn storedNormal(packed: u32) -> vec3f {
  let nx = snorm16(packed);
  let nz = snorm16(packed >> 16u);
  return vec3f(nx, sqrt(max(0.0, 1.0 - nx * nx - nz * nz)), nz);
}
`;
