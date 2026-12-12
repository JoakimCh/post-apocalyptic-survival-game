import { WATER_SURFACE_COLOR } from './surface-data.js?v=native-104-fastback';
import { camera } from './shader-common.js?v=native-104-fastback';

// The water layer (water-worker.js): words per vertex, words per waterfall, how many falls and
// how many spray puffs each.
export const WATER_VERTEX_WORDS = 11;
export const FALL_WORDS = 8;
export const FALL_LIMIT = 16;
export const FALL_PUFFS = 40;

// Rivers and lakes as their own surface (water-worker.js, after the original's water-material.js):
// a lake's ripples and tone; a river's shallows over its bars, its current and broken crests,
// bright ribbons falling over a waterfall's lip and foam in the plunge pool, and the sky in it.
export const waterSurface = camera + /* wgsl */ `
struct WaterOut {
  @builtin(position) position: vec4f,
  @location(0) world: vec3f,
  // along, across (-1.3..1.3), depth, riffle; a lake's are zero.
  @location(1) channel: vec4f,
  // flow, barSide, fall, foam.
  @location(2) surface: vec4f,
}
@vertex fn waterVertex(@location(0) world: vec3f, @location(1) channel: vec4f, @location(2) surface: vec4f) -> WaterOut {
  // Far away the coarse terrain paints the water at its level: sink the layer below it by more
  // than the depth buffer can tell apart at that range, so the two never fight.
  let range = length(world - view.eye.xyz);
  let sunk = world - vec3f(0.0, 5.0e-7 * range * range, 0.0);
  return WaterOut(project(sunk), world, channel, surface);
}
fn waterHash(p: vec2f) -> f32 {
  var q = fract(vec3f(p.x, p.y, p.x) * vec3f(0.1031, 0.11369, 0.13787));
  q += dot(q, q.yzx + 19.19);
  return fract((q.x + q.y) * q.z);
}
fn waterNoise(p: vec2f) -> f32 {
  let cell = floor(p);
  var t = fract(p);
  t = t * t * (3.0 - 2.0 * t);
  return mix(mix(waterHash(cell), waterHash(cell + vec2f(1.0, 0.0)), t.x),
    mix(waterHash(cell + vec2f(0.0, 1.0)), waterHash(cell + vec2f(1.0, 1.0)), t.x), t.y);
}
@fragment fn waterFragment(in: WaterOut) -> @location(0) vec4f {
  let xz = in.world.xz;
  let range = length(in.world - view.eye.xyz);
  let clock = view.eye.w;
  let ripples = sin(xz.y * 1.3 + sin(xz.x * 0.51)) * sin(xz.x * 0.42 - xz.y * 0.27 + clock * 0.65);
  let glints = 1.0 - smoothstep(0.35, 2.2, fwidth(xz.y));
  let tone = waterNoise(xz * 0.031) + 0.45 * waterNoise(xz.yx * 0.087);
  var color = vec3f(${WATER_SURFACE_COLOR.join(', ')}) * (0.94 + 0.12 * tone + 0.055 * ripples * glints);
  let channel = in.channel;
  let surface = in.surface;
  let cross = abs(channel.y);
  let flow = surface.x;
  let downstream = channel.x - clock * 1.65;
  let reach = 1.0 - smoothstep(110.0, 460.0, range);
  // Derivatives must run in uniform control flow, including lake fragments.
  let fine = reach * (1.0 - smoothstep(0.65, 2.6, fwidth(downstream)));
  var waves = ripples;
  if (flow > 0.0) {
    let bar = smoothstep(0.12, 0.75, -sign(channel.y) * surface.y);
    let waterDepth = channel.z * (1.0 - smoothstep(mix(0.28, 0.04, bar), 1.0, cross));
    let deep = smoothstep(0.08, 2.8, waterDepth);
    // Ripples stretched downstream, their crests broken into patches.
    let chop = waterNoise(vec2f(downstream * 0.16, channel.y * 24.0) * vec2f(0.42, 0.58));
    waves = sin(0.62 * downstream + 14.0 * channel.y + 6.0 * chop) * sin(0.23 * downstream - 23.0 * channel.y + 2.0 * chop);
    let shallows = (1.0 - deep) * (0.85 + 0.26 * waterNoise(xz * 0.32));
    let bottom = mix(vec3f(0.106, 0.128, 0.092), vec3f(0.187, 0.161, 0.101), bar) * (0.78 + 0.22 * shallows);
    let current = mix(bottom, vec3f(0.026, 0.105, 0.095), deep);
    let crest = fine * smoothstep(0.49, 0.78, chop) * smoothstep(0.47, 0.94, waves) * channel.w;
    color = mix(color, current * (1.0 + 0.085 * waves * fine) + crest * vec3f(0.064, 0.078, 0.073), flow);
  }
  if (surface.z > 0.0 || surface.w > 0.0) {
    // Bright ribbons fall over the lip and break into patchy foam in the plunge pool.
    let curtain = waterNoise(vec2f(channel.x * 0.26 - 5.5 * clock, channel.y * 27.0));
    let streak = waterNoise(vec2f(channel.x * 0.08 - 2.7 * clock, channel.y * 12.0));
    let whiteWater = smoothstep(0.29, 0.76, 0.55 * curtain + 0.45 * streak);
    let strands = waterNoise(vec2f(channel.y * 9.0, 2.8));
    let fall = surface.z * (1.0 - smoothstep(0.70, 1.12, cross)) * (0.52 + 0.48 * strands);
    let foam = surface.w * (0.24 + 0.76 * whiteWater) * (1.0 - smoothstep(0.64, 1.05, cross));
    color = mix(color, vec3f(0.60, 0.73, 0.72), clamp(fall * (0.27 + 0.64 * whiteWater) + 0.36 * foam, 0.0, 1.0));
  }
  var lit = color * illumination(vec3f(0.0, 1.0, 0.0));
  // Fade lake reflections into the coarse water colour at the detail limit.
  let toCamera = normalize(view.eye.xyz - in.world);
  let reflection = pow(1.0 - clamp(toCamera.y, 0.0, 1.0), 4.0);
  let lakeSky = reach * (0.035 + 0.33 * reflection) * (0.50 + 0.40 * tone + 0.36 * ripples * glints);
  let riverSky = (0.025 + 0.38 * reflection) * (0.85 + 0.15 * waves * fine);
  lit = mix(lit, view.horizon.rgb, mix(lakeSky, riverSky, flow));
  return displayColor(mix(lit, view.horizon.rgb, distanceFog(range)));
}

// The waterfalls' spray: soft puffs rising and drifting from each plunge pool (the original's
// points as camera-facing cards), FALL_PUFFS per fall.
struct Fall { pool: vec4f, flow: vec4f }
@group(1) @binding(0) var<storage, read> falls: array<Fall>;
struct SprayOut {
  @builtin(position) position: vec4f,
  @location(0) corner: vec2f,
  @location(1) opacity: f32,
}
@vertex fn sprayVertex(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> SprayOut {
  let fall = falls[instance / ${FALL_PUFFS}u];
  let scale = fall.pool.w;
  let heading = fall.flow.xy;
  let width = fall.flow.z;
  let index = f32(instance % ${FALL_PUFFS}u);
  var out: SprayOut;
  out.position = vec4f(0.0, 0.0, -2.0, 1.0);
  out.opacity = 0.0;
  out.corner = vec2f(0.0);
  let count = ceil(36.0 * scale);
  if (index >= count) { return out; }
  let phase = index / count;
  let skew = fract(phase * 31.618);
  let age = fract(phase + view.eye.w / (2.8 + 2.1 * skew));
  let across = (skew - 0.5) * (width + 18.0 * scale * age);
  let drift = heading * (25.0 * scale * age) + vec2f(-heading.y, heading.x) * across;
  let center = fall.pool.xyz + vec3f(drift.x, scale * (1.0 + (8.0 + 13.0 * skew) * age), drift.y);
  let range = length(center - view.eye.xyz);
  // The original's point size, in pixels, back to metres at this range.
  let pixels = clamp(1850.0 * scale * (0.85 + 2.3 * age) / max(3.0, range), 1.0, 48.0);
  let half = 0.5 * pixels * range / view.limits.z;
  let corner = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1))[vertex];
  out.position = project(center + (view.right.xyz * corner.x + view.up.xyz * corner.y) * half);
  out.corner = corner;
  out.opacity = 0.36 * smoothstep(0.0, 0.14, age) * (1.0 - smoothstep(0.30, 1.0, age)) * (1.0 - smoothstep(360.0, 750.0, range));
  return out;
}
@fragment fn sprayFragment(in: SprayOut) -> @location(0) vec4f {
  let edge = 1.0 - smoothstep(0.0, 1.0, dot(in.corner, in.corner));
  let color = vec3f(0.59, 0.70, 0.71) * (view.ambient.rgb + view.sunLight.rgb + view.moonLight.rgb) * 0.88;
  return vec4f(sqrt(color), edge * edge * in.opacity);
}
`;
