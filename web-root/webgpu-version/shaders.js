import { FORM_VERTICES } from './actor-meshes.js?v=native-96-watersheds';
import { PROP_PAGE_SIZE } from './prop-storage.js?v=native-96-watersheds';
import { MORPH_SECONDS } from './terrain-morph.js?v=native-96-watersheds';
import { ATLAS_COLUMNS, MAX_TILES, MIN_TILE, STRIDE } from './tiles.js?v=native-96-watersheds';
import { ANGLE_STRIDE, BUSH_MID_BUCKET, DESERT_GAIN, IMPOSTOR_BUCKET, LEAFY_GAIN, PROP_LIMIT, PROP, RUIN_FLAG, SHADOW_BUCKET, TREE_MID_BUCKET, VARIANTS, PROP_BUCKETS } from './prop-meshes.js?v=native-96-watersheds';
import { VEHICLE, STYLE, SURFACE, SURFACE_BITS } from './prop-record.js?v=native-96-watersheds';
import { WATER_SURFACE_COLOR } from './surface-data.js?v=native-96-watersheds';
import { MAX_OPEN } from './building-interiors.js?v=native-96-watersheds';
import { buildingShading } from './building-shading.js?v=native-96-watersheds';
import { LOOSE, MARK_LIFE, ROAD } from '../shared/car-effects.js?v=roadside-26';

// The water layer (water-worker.js): words per vertex, words per waterfall, how many falls and
// how many spray puffs each.
export const WATER_VERTEX_WORDS = 11;
export const FALL_WORDS = 8;
export const FALL_LIMIT = 16;
export const FALL_PUFFS = 40;

const camera = /* wgsl */ `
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
}
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var cloudGrid: texture_2d<f32>;
@group(0) @binding(2) var cloudSampler: sampler;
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
  return mix(base * illumination(normal), view.horizon.rgb, distanceFog(length(world - view.eye.xyz)));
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

export const actorShader = camera + /* wgsl */ `
struct PartVertex { point: vec4f, normal: vec4f }
@group(1) @binding(0) var<storage, read> forms: array<PartVertex>;
@vertex fn actorVertex(@builtin(vertex_index) vertex: u32, @location(0) root: vec4f,
    @location(1) shape: vec4f, @location(2) detail: vec4f) -> VertexOut {
  let part = forms[u32(detail.z) * ${FORM_VERTICES}u + vertex];
  let scale = vec3f(shape.x, root.w * 0.5, shape.y);
  let c = cos(vec3f(detail.y, shape.z, detail.w));
  let s = sin(vec3f(detail.y, shape.z, detail.w));
  let yaw = mat3x3f(vec3f(c.y, 0, s.y), vec3f(0,1,0), vec3f(-s.y,0,c.y));
  let pitch = mat3x3f(vec3f(1,0,0), vec3f(0,c.x,s.x), vec3f(0,-s.x,c.x));
  let roll = mat3x3f(vec3f(c.z,s.z,0), vec3f(-s.z,c.z,0), vec3f(0,0,1));
  let turn = yaw * pitch * roll;
  let world = root.xyz + vec3f(0,scale.y,0) + turn * (part.point.xyz * scale);
  let n = normalize(turn * (part.normal.xyz / scale));
  let paint = rgb(u32(shape.w));
  // Actor detail.x is the emissive fraction for active lamps.
  let color = mix(shade(paint, n, world), paint, detail.x);
  return VertexOut(project(world), color);
}
`;

const atlasAddress = /* wgsl */ `
fn atlasAddress(uv: vec2i, slot: i32) -> vec2i {
  return uv + vec2i(slot % ${ATLAS_COLUMNS}, slot / ${ATLAS_COLUMNS}) * ${STRIDE};
}
`;

const packedNormal = /* wgsl */ `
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

const terrainGrid = atlasAddress + packedNormal + /* wgsl */ `
@group(1) @binding(0) var heights: texture_2d<u32>;
struct Tile {
  @location(1) origin: vec4f,
  // Source tile width, atlas slot and start time. A zero width means no active blend.
  @location(2) morph: vec4f,
  @location(3) neighbors: vec4f,
}
fn morphProgress(instance: Tile, xz: vec2f) -> f32 {
  if (instance.morph.x == 0.0) { return 1.0; }
  var distanceBlend = 1.0;
  let cutoff = instance.morph.w;
  if (cutoff > 0.0) {
    let band = clamp(cutoff * 0.26, 12.0, 180.0);
    let parentSize = instance.morph.x;
    let corner = floor(instance.origin.xy / parentSize) * parentSize;
    let closest = clamp(view.eye.xz, corner, corner + parentSize);
    let patchRange = distance(view.eye.xz, closest);
    // Keep the transition spatial within the patch, but don't leave the far side stuck
    // to the parent when a large tile is already well inside its refinement band.
    let vertexOffset = clamp((distance(view.eye.xz, xz) - patchRange) * 0.18, 0.0, band * 0.55);
    distanceBlend = 1.0 - smoothstep(cutoff - band, cutoff, patchRange + vertexOffset);
  }
  let loadBlend = select(1.0, smoothstep(0.0, ${MORPH_SECONDS}, view.eye.w - instance.morph.z),
    instance.morph.z >= 0.0);
  return distanceBlend * loadBlend;
}
struct ParentTriangle {
  a: vec2i,
  b: vec2i,
  c: vec2i,
  weights: vec3f,
}
fn terrainTriangle(xz: vec2f, origin: vec2f, size: f32, slot: i32) -> ParentTriangle {
  let uv = clamp((xz - origin) * (16.0 / size), vec2f(0.0), vec2f(16.0));
  let q = min(vec2i(uv), vec2i(15));
  let f = uv - vec2f(q);
  let b = atlasAddress(q + vec2i(1, 0), slot);
  let c = atlasAddress(q + vec2i(0, 1), slot);
  if (f.x + f.y <= 1.0) {
    let a = atlasAddress(q, slot);
    return ParentTriangle(a, b, c, vec3f(1.0 - f.x - f.y, f.x, f.y));
  }
  let d = atlasAddress(q + vec2i(1, 1), slot);
  return ParentTriangle(d, b, c, vec3f(f.x + f.y - 1.0, 1.0 - f.y, 1.0 - f.x));
}
fn parentTriangle(xz: vec2f, instance: Tile) -> ParentTriangle {
  let size = instance.morph.x;
  let origin = floor(instance.origin.xy / size) * size;
  return terrainTriangle(xz, origin, size, i32(instance.morph.y));
}
struct EdgeSample {
  origin: vec2f,
  size: f32,
  slot: i32,
  weight: f32,
}
fn edgeSample(grid: vec2f, instance: Tile) -> EdgeSample {
  if (all(instance.neighbors == vec4f(0.0))) { return EdgeSample(vec2f(0.0), 0.0, 0, 0.0); }
  let distances = vec4f(grid.x, 16.0 - grid.x, grid.y, 16.0 - grid.y);
  var weight = 0.0;
  var side = 0u;
  for (var i = 0u; i < 4u; i++) {
    let candidate = select(0.0, 1.0 - smoothstep(0.0, 2.25, distances[i]), instance.neighbors[i] > 0.0);
    if (candidate > weight || (candidate > 0.0 && candidate == weight && instance.neighbors[i] > instance.neighbors[side])) {
      weight = candidate;
      side = i;
    }
  }
  if (weight == 0.0) { return EdgeSample(vec2f(0.0), 0.0, 0, 0.0); }
  let encoded = i32(instance.neighbors[side]) - 1;
  let size = f32(${MIN_TILE} << u32(encoded / ${MAX_TILES}));
  let probes = array<vec2f, 4>(vec2f(-0.01, 0.5), vec2f(1.01, 0.5), vec2f(0.5, -0.01), vec2f(0.5, 1.01));
  let origin = floor((instance.origin.xy + probes[side] * instance.origin.z) / size) * size;
  return EdgeSample(origin, size, encoded % ${MAX_TILES}, weight);
}
fn coarseNormal(tri: ParentTriangle, ys: vec3f, size: f32) -> vec3f {
  let lower = tri.a.x < tri.b.x;
  let slope = select(vec2f(ys.z - ys.x, ys.y - ys.x), vec2f(ys.x - ys.y, ys.x - ys.z), lower);
  return normalize(vec3f(slope.x, size / 16.0, slope.y));
}
struct GroundVertex {
  world: vec3f,
  normal: vec3f,
  base: vec3f,
  water: f32,
  blend: f32,
  edge: EdgeSample,
}

// Preserve the worker's geology (varnish, scree, folded beds and mineral
// colours) at both detail levels. Modulate the pigment instead of replacing it.
fn bedLight(g: GroundVertex) -> f32 {
  let exposure = (1.0 - smoothstep(0.73, 0.93, g.normal.y)) * (1.0 - g.water);
  let phase = dot(g.world, vec3f(0.028, 0.14, 0.017));
  return 1.0 + exposure * (0.11 * sin(phase) + 0.04);
}
fn slopeLight(normal: vec3f) -> vec3f {
  let steep = 1.0 - smoothstep(0.68, 0.93, normal.y);
  return illumination(normal) * mix(vec3f(1.0), vec3f(0.81, 0.84, 0.90), steep);
}

fn groundVertex(coord: vec4u, instance: Tile) -> GroundVertex {
  let grid = vec2i(coord.xy);
  let layer = i32(instance.origin.w);
  let data = textureLoad(heights, atlasAddress(grid, layer), 0);
  let step = instance.origin.z / 16.0;
  let xz = instance.origin.xy + vec2f(grid) * step;
  var y = bitcast<f32>(data.x);
  let water = (data.y >> 24u) != 0u;
  var normal = storedNormal(data.z);
  let ripple = cos(dot(xz, vec2f(0.12, -0.13)) + view.eye.w * 1.4) * 0.08;
  var base = rgb(data.y);
  let blend = morphProgress(instance, xz);
  if (blend < 1.0) {
    let tri = parentTriangle(xz, instance);
    let a = textureLoad(heights, tri.a, 0).xy;
    let b = textureLoad(heights, tri.b, 0).xy;
    let c = textureLoad(heights, tri.c, 0).xy;
    let ys = bitcast<vec3f>(vec3u(a.x, b.x, c.x));
    y = mix(dot(ys, tri.weights), y, blend);
    normal = normalize(mix(coarseNormal(tri, ys, instance.morph.x), normal, blend));
    let parentBase = rgb(a.y) * tri.weights.x + rgb(b.y) * tri.weights.y + rgb(c.y) * tri.weights.z;
    base = mix(parentBase, base, blend);
  }
  let edge = edgeSample(vec2f(grid), instance);
  if (edge.weight > 0.0) {
    let tri = terrainTriangle(xz, edge.origin, edge.size, edge.slot);
    let a = textureLoad(heights, tri.a, 0).xy;
    let b = textureLoad(heights, tri.b, 0).xy;
    let c = textureLoad(heights, tri.c, 0).xy;
    let ys = bitcast<vec3f>(vec3u(a.x, b.x, c.x));
    y = mix(y, dot(ys, tri.weights), edge.weight);
    // The coarse face supplies a matching color at the shared edge, with a short blend inward.
    base = mix(base, rgb(a.y) * tri.weights.x + rgb(b.y) * tri.weights.y + rgb(c.y) * tri.weights.z, edge.weight);
    normal = normalize(mix(normal, coarseNormal(tri, ys, edge.size), edge.weight * 0.65));
  }
  y -= f32(coord.z) * max(9.0, step * 2.0);
  return GroundVertex(vec3f(xz.x, y, xz.y), normal,
    base * select(1.0, 1.12 + ripple, water), select(0.0, 1.0, water), blend, edge);
}
`;

export const riverRibbonShader = camera + /* wgsl */ `
@vertex fn riverFlatVertex(@location(0) world: vec3f) -> VertexOut {
  let ripple = cos(dot(world.xz, vec2f(0.12, -0.13)) + view.eye.w * 1.4) * 0.08;
  return VertexOut(project(world), shade(vec3f(0.027, 0.135, 0.14) * (1.12 + ripple), vec3f(0, 1, 0), world));
}
struct RiverOut {
  @builtin(position) position: vec4f,
  @location(0) profile: vec2f,
  @location(1) fog: f32,
}
@vertex fn riverVertex(@location(0) world: vec3f, @location(1) profile: vec2f) -> RiverOut {
  return RiverOut(project(world), profile, distanceFog(length(world - view.eye.xyz)));
}
@fragment fn riverFragment(in: RiverOut) -> @location(0) vec4f {
  let along = in.profile.x;
  let across = abs(in.profile.y);
  let shelf = 0.66 + 0.07 * sin(along * 0.16);
  let shallow = smoothstep(shelf, 1.0, across);
  let base = mix(vec3f(${WATER_SURFACE_COLOR.join(', ')}), vec3f(0.13, 0.16, 0.105), shallow);
  // Attenuate fine surface movement when a wave spans less than a pixel.
  let phase = along * 0.34 - view.eye.w * 2.1 + sin(in.profile.y * 14.0) * 1.45;
  let ripple = sin(phase) * (1.0 - smoothstep(0.6, 3.14, fwidth(phase)));
  let bright = base * (1.10 + ripple * 0.075) * illumination(vec3f(0, 1, 0));
  return displayColor(mix(bright, view.horizon.rgb, in.fog));
}
`;

export const terrain = camera + terrainGrid + /* wgsl */ `
@vertex fn terrainVertex(@location(0) coord: vec4u, instance: Tile) -> VertexOut {
  let g = groundVertex(coord, instance);
  var out: VertexOut;
  out.position = project(g.world);
  out.color = shade(g.base, g.normal, g.world);
  return out;
}
@vertex fn distantVertex(@location(0) coord: vec4u, instance: Tile) -> VertexOut {
  let g = groundVertex(coord, instance);
  let base = g.base * bedLight(g) * cloudTransmission(g.world.xz);
  var out: VertexOut;
  out.position = project(g.world);
  out.color = mix(base * slopeLight(g.normal), view.horizon.rgb, distanceFog(length(g.world - view.eye.xyz)));
  return out;
}
`;

export const texturedTerrain = camera + terrainGrid + /* wgsl */ `
@group(1) @binding(1) var materials: texture_2d<u32>;
@group(1) @binding(2) var pattern: texture_2d<f32>;
@group(1) @binding(3) var patternSampler: sampler;

struct SurfaceOut {
  @builtin(position) position: vec4f,
  @location(0) baked: vec3f,
  @location(1) world: vec3f,
  @location(2) ground: vec4f,
  @location(3) lighting: vec4f,
  @location(4) routes: vec4f,
  @location(5) street: vec4f,
  @location(6) slope: vec3f,
  @location(7) rockMacroUV: vec2f,
  @location(8) light: vec3f,
}

@vertex fn surfaceVertex(@location(0) coord: vec4u, instance: Tile) -> SurfaceOut {
  let g = groundVertex(coord, instance);
  let range = length(g.world - view.eye.xyz);
  let light = slopeLight(g.normal) * bedLight(g) * cloudTransmission(g.world.xz);
  let fog = distanceFog(range);
  var out: SurfaceOut;
  out.position = project(g.world);
  out.baked = mix(g.base * light, view.horizon.rgb, fog);
  out.world = g.world;
  out.lighting = vec4f(0.0, g.water, range, fog);
  out.light = light;
  out.slope = g.normal;
  let warp = vec2f(sin(dot(g.world.xz, vec2f(0.027, 0.039))),
    sin(dot(g.world, vec3f(-0.009, 0.019, 0.026))));
  out.lighting.x = warp.x;
  out.rockMacroUV = vec2f(dot(g.world.xz, vec2f(0.013, 0.018)),
    dot(g.world, vec3f(0.006, 0.028, -0.008))) + warp * vec2f(0.30, 0.62);
  // Skirts use the same top material, including the coarse road coordinates.
  let data = textureLoad(materials, atlasAddress(vec2i(coord.xy), i32(instance.origin.w)), 0);
  let flags = data.z >> 20u;
  var pigment = vec4f(rgb(data.w), f32(data.w >> 24u) / 255.0);
  let blend = g.blend;
  if (blend < 1.0) {
    let tri = parentTriangle(g.world.xz, instance);
    let a = textureLoad(materials, tri.a, 0).w;
    let b = textureLoad(materials, tri.b, 0).w;
    let c = textureLoad(materials, tri.c, 0).w;
    let old = vec4f(rgb(a), f32(a >> 24u) / 255.0) * tri.weights.x
      + vec4f(rgb(b), f32(b >> 24u) / 255.0) * tri.weights.y
      + vec4f(rgb(c), f32(c >> 24u) / 255.0) * tri.weights.z;
    pigment = mix(old, pigment, blend);
  }
  if (g.edge.weight > 0.0) {
    let tri = terrainTriangle(g.world.xz, g.edge.origin, g.edge.size, g.edge.slot);
    let a = textureLoad(materials, tri.a, 0).w;
    let b = textureLoad(materials, tri.b, 0).w;
    let c = textureLoad(materials, tri.c, 0).w;
    let coarse = vec4f(rgb(a), f32(a >> 24u) / 255.0) * tri.weights.x
      + vec4f(rgb(b), f32(b >> 24u) / 255.0) * tri.weights.y
      + vec4f(rgb(c), f32(c >> 24u) / 255.0) * tri.weights.z;
    pigment = mix(pigment, coarse, g.edge.weight);
  }
  out.ground = pigment;
  out.routes = vec4f(bitcast<f32>(data.x), bitcast<f32>(data.y),
    f32(flags & 1u), f32((flags >> 1u) & 1u));
  out.street = vec4f((f32(data.z & 4095u) - 2048.0) / 64.0,
    f32((data.z >> 12u) & 255u) / 16.0, f32((flags >> 2u) & 1u), f32(data.z >> 23u) / 16.0);
  return out;
}

fn line(distance: f32, width: f32, aa: f32) -> f32 {
  return 1.0 - smoothstep(max(0.0, width - aa), width + aa, abs(distance));
}

// Hashes and noise for the detailed roads, from integer cells so large world coordinates keep
// their precision.
fn roadHash(cell: vec2i) -> vec2f {
  var h = vec2u(bitcast<u32>(cell.x) * 1664525u + 1013904223u, bitcast<u32>(cell.y) * 22695477u + 7u);
  h.x += h.y * 1664525u;
  h.y += h.x * 1664525u;
  h = h ^ (h >> vec2u(16u));
  h.x += h.y * 1664525u;
  h.y += h.x * 1664525u;
  h = h ^ (h >> vec2u(16u));
  return vec2f(h) / 4294967296.0;
}
fn roadNoise(p: vec2f) -> f32 {
  let i = vec2i(floor(p));
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = roadHash(i).x;
  let b = roadHash(i + vec2i(1, 0)).x;
  let c = roadHash(i + vec2i(0, 1)).x;
  let d = roadHash(i + vec2i(1, 1)).x;
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
// Distance to the nearest border between irregular cells (F2 - F1), for crazed asphalt.
fn cellBorder(p: vec2f) -> f32 {
  let i = vec2i(floor(p));
  let f = fract(p);
  var d1 = 8.0;
  var d2 = 8.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let g = vec2f(f32(x), f32(y));
      let r = g + roadHash(i + vec2i(x, y)) * 0.85 + 0.075 - f;
      let d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
  }
  return (sqrt(d2) - sqrt(d1)) * 0.5;
}

// The Detailed road style: aged asphalt, crazing in worn stretches, tar-sealed cracks, repair
// patches, potholes and sand blown in from the shoulders. Highways only get the features laid
// out along the road (sealed cracks, patches); town streets get the rest.
fn agedRoad(base: vec3f, ground: vec3f, world: vec2f, along: f32, cross: f32, roadHalf: f32,
    city: bool, range: f32, pixel: f32) -> vec3f {
  let near = 1.0 - smoothstep(110.0, 170.0, range);
  // Bleached by the sun; paint keeps its tone.
  let bleach = mix(1.42, 1.0, smoothstep(0.12, 0.3, max(base.r, base.g)));
  var road = base * mix(1.0, bleach, near) * (0.92 + 0.16 * roadNoise(world * 0.11));
  let worn = smoothstep(0.55, 0.82, roadNoise(world * 0.03 + 17.0));
  // Crazing: fine cracks round cells about 1.3 m across, faded out once a crack is under a pixel.
  let crackWidth = max(0.012, pixel * 0.5);
  // Crazing costs nine cell hashes a pixel: only close by.
  let crackFade = (1.0 - smoothstep(0.03, 0.09, pixel)) * (1.0 - smoothstep(45.0, 75.0, range));
  if (crackFade * worn > 0.01) {
    let border = cellBorder(world / 1.3) * 1.3;
    // Not every border has opened: the cracks come and go along their length.
    let open = smoothstep(0.35, 0.6, roadNoise(world * 1.7 + 3.0));
    road = mix(road, base * 0.55, (1.0 - smoothstep(crackWidth * 0.5, crackWidth, border)) * worn * open * crackFade);
  }
  let tar = vec3f(0.028, 0.026, 0.024);
  if (!city) {
    // Sealed cracks: tar lines wandering along the road in some 40 m stretches.
    let stretch = floor(along / 41.0);
    let roll = roadHash(vec2i(i32(stretch), 91)).x;
    if (roll > 0.45) {
      let wander = (roadNoise(vec2f(along * 0.045, stretch)) - 0.5) * 3.2 + (roll - 0.7) * 4.0;
      let seal = line(cross - wander, 0.03 + 0.025 * roadNoise(vec2f(along * 0.3, 5.0)), max(0.02, pixel));
      // In broken runs, not one unbroken line down the lane.
      let runs = smoothstep(0.4, 0.5, roadNoise(vec2f(along * 0.09, stretch + 7.0)));
      road = mix(road, tar, seal * runs * near * (1.0 - smoothstep(0.08, 0.2, pixel)));
    }
    // Repair patches: darker, newer rectangles of asphalt.
    let section = floor(along / 27.0);
    let p = roadHash(vec2i(i32(section), 37));
    if (p.x > 0.62) {
      let start = 3.0 + p.y * 14.0;
      let span = 2.5 + p.x * 6.0;
      let local = along - section * 27.0;
      let side = select(-1.0, 1.0, roadHash(vec2i(i32(section), 38)).x > 0.5);
      let inPatch = step(start, local) * step(local, start + span)
        * step(0.2, cross * side) * step(cross * side, 2.2 + p.y * 1.5);
      road = mix(road, base * (0.72 + 0.1 * roadNoise(world * 0.8)), inPatch * near);
    }
  }
  // Potholes: rare, with a dark hollow and a pale broken rim.
  let hole = roadHash(vec2i(floor(world / 9.0)) + vec2i(311, 17));
  if (hole.x > 0.86) {
    let centre = (floor(world / 9.0) + 0.2 + 0.6 * roadHash(vec2i(floor(world / 9.0)) + vec2i(5, 3))) * 9.0;
    let radius = 0.25 + hole.y * 0.45;
    let d = length(world - centre) / radius + (roadNoise(world * 3.0) - 0.5) * 0.5;
    road = mix(road, mix(base * 1.5, tar * 1.4, smoothstep(0.8, 0.6, d)), (1.0 - smoothstep(0.95, 1.1, d)) * near);
  }
  // Sand blown in from the shoulders in drifts, thicker where the wind has piled it.
  let inside = roadHalf - abs(cross);
  let reach = 0.3 + 3.2 * pow(roadNoise(vec2f(world.x * 0.06, world.y * 0.06) + 41.0), 2.2);
  let drift = (1.0 - smoothstep(reach - 0.5, reach + 0.35 * roadNoise(world * 0.9), inside))
    * (0.55 + 0.45 * roadNoise(world * 0.35));
  return mix(road, ground * 0.95, clamp(drift, 0.0, 1.0) * mix(0.55, 1.0, near));
}

// Intersect a pixel footprint with a strip. Subpixel markings contribute partial coverage.
fn stripCoverage(offset: f32, halfWidth: f32, pixelHalf: f32) -> f32 {
  return max(0.0, min(offset + pixelHalf, halfWidth) - max(offset - pixelHalf, -halfWidth))
    / (2.0 * pixelHalf);
}

@fragment fn surfaceFragment(in: SurfaceOut) -> @location(0) vec4f {
  // Like the original terrain, rock samples climb the slope while sand stays horizontal.
  let stone = 1.0 - smoothstep(0.73, 0.94, in.slope.y);
  // Project onto the dominant plane. Differentiating a varying normal
  // times world position used to force even nearby cliffs to the last mip.
  // Take gradients before choosing the plane to avoid seams at axis changes.
  let sand = in.world.xz * 0.26 + vec2f(1.3, -1.6) * in.lighting.x;
  let wall = in.world * vec3f(0.105, 0.14, 0.105);
  let side = abs(in.slope.x) > abs(in.slope.z);
  let cliffFace = stone > 0.5;
  let grainUV = select(sand, select(wall.xy, wall.zy, side), cliffFace);
  let dx = dpdx(wall);
  let dy = dpdy(wall);
  let du = select(dpdx(sand), select(dx.xy, dx.zy, side), cliffFace);
  let dv = select(dpdy(sand), select(dy.xy, dy.zy, side), cliffFace);
  // World-fixed macro stone, shared across tile boundaries and filtered using its own pixel footprint.
  let rockMacroUV = in.rockMacroUV;
  let macroDx = dpdx(rockMacroUV);
  let macroDy = dpdy(rockMacroUV);
  let offset = in.routes.xy - round(in.routes.xy / 1152.0) * 1152.0;
  let edges = select(vec2f(10000.0), abs(offset), in.routes.zw > vec2f(0.5));
  let northSouth = edges.x < edges.y;
  let highwayCross = select(offset.y, offset.x, northSouth);
  let along = select(in.routes.x, in.routes.y, northSouth);
  // The street offset jumps between streets and past street ends; the segment distance (w) does
  // not, so the larger of the two keeps interpolation from painting a seam (surface-data.js).
  let streetCross = select(-1.0, 1.0, in.street.x >= 0.0) * max(abs(in.street.x), in.street.w);
  let city = in.street.z > 0.65 && abs(streetCross) < min(edges.x, edges.y);
  let cross = select(highwayCross, streetCross, city);
  let roadHalf = select(4.2, in.street.y, city);
  let pixelHalf = max(0.045, fwidth(abs(cross)) * 0.5);
  let alongPixel = fwidth(along);
  let roadAA = clamp(pixelHalf * 1.3, 0.045, 0.75);
  let range = in.lighting.z;
  let groundTextureRange = view.quality.x;
  let groundTextured = range < groundTextureRange;
  if (in.lighting.y > 0.5) { return displayColor(in.baked); }
  let roadRange = view.surfaceQuality.x;
  let open = city || min(edges.x, edges.y) < 9999.0;
  let nearRoad = open && range < roadRange && abs(cross) < roadHalf + max(2.0, pixelHalf);
  let macroRange = min(2400.0, max(1.0, groundTextureRange * 5.0));
  let macroWeight = stone * (0.56 + 0.44 * smoothstep(30.0, 170.0, in.world.y))
    * (1.0 - smoothstep(macroRange * 0.42, macroRange, range));
  var rockTone = 1.0;
  if (groundTextureRange > 0.0 && macroWeight > 0.045) {
    // Use the mottled scrub channel to break up parallel strata on bare cliffs.
    let cliff = textureSampleGrad(pattern, patternSampler, rockMacroUV, macroDx, macroDy);
    rockTone = 1.0 + dot(cliff.gba - vec3f(0.46, 0.50, 0.54), vec3f(0.38, 0.85, 2.05)) * macroWeight;
  }
  let baked = in.baked + in.ground.rgb * in.light * (1.0 - in.lighting.w) * (rockTone - 1.0);
  // Keep the sharp reconstructed strip from sitting on top of the dark, baked road halo.
  let cleanShoulder = select(0.0,
    (1.0 - smoothstep(roadHalf + 5.0, roadHalf + 55.0, abs(cross))) *
    (1.0 - smoothstep(roadRange * 0.77, roadRange, range)), open);
  if (!nearRoad && !groundTextured && range >= 780.0 && cleanShoulder <= 0.0) {
    return displayColor(baked);
  }
  // Keep the asphalt grain independent of the ground texture control.
  let roadTextured = nearRoad && range <= 205.0;
  var grain = vec4f(0.5);
  if (groundTextured || roadTextured) {
    grain = textureSampleGrad(pattern, patternSampler, grainUV, du, dv);
  }
  var tone = in.ground.rgb * rockTone;
  if (groundTextured) {
    let groundBlend = mix(grain.r, grain.g, 0.62);
    let dryDetail = mix(groundBlend, grain.b, stone);
    let grit = mix(dryDetail, grain.a, in.ground.a * 0.82);
    let textureFade = 1.0 - smoothstep(groundTextureRange * 0.22, groundTextureRange, range);
    tone *= 1.0 + (grit - 0.50) * (1.18 + 0.58 * stone) * textureFade;
  }

  let fog = in.lighting.w;
  let groundStrength = max(cleanShoulder, 1.0 - smoothstep(590.0, max(780.0, groundTextureRange), range));
  let groundColor = mix(baked, mix(tone * in.light, view.horizon.rgb, fog), groundStrength);
  if (!nearRoad) { return displayColor(groundColor); }

  let roadStrength = 1.0 - smoothstep(roadRange * 0.77, roadRange, range);
  let junction = smoothstep(8.0, 13.0, max(abs(offset.x), abs(offset.y)));
  let phase = fract(along / 9.5);
  let dash = smoothstep(0.14, 0.19, phase) * (1.0 - smoothstep(0.52, 0.57, phase));
  // Keep a thin edge and center stripe at flight altitude without chasing individual subpixels.
  let distantPaint = (1.0 - smoothstep(roadRange * 0.56, roadRange, range)) * junction;
  let edgeDistance = abs(cross) - (roadHalf - 0.31);
  let distantEdge = stripCoverage(edgeDistance, 0.16, pixelHalf) * distantPaint;
  let distantDash = mix(dash, 0.38, smoothstep(2.0, 10.0, alongPixel));
  let distantStripe = stripCoverage(cross, 0.17, pixelHalf) * distantDash * distantPaint
    * select(1.0, 0.0, city);
  let distantAsphalt = mix(mix(vec3f(0.077, 0.074, 0.071), vec3f(0.49, 0.46, 0.36), distantEdge),
    vec3f(0.74, 0.51, 0.13), distantStripe);
  let roadColor = mix(distantAsphalt * in.light, view.horizon.rgb, fog);
  let distant = mix(groundColor, roadColor, stripCoverage(cross, roadHalf, pixelHalf) * roadStrength);
  if (range >= 480.0) { return displayColor(distant); }
  {
    let roadGrain = select(vec4f(0.5), grain, roadTextured);
    // The signed road coordinates reconstruct a narrow strip between grid vertices.
    let shoulder = line(cross, roadHalf + 0.92, roadAA);
    let erodedEdge = (roadGrain.g - 0.5) * 0.30;
    let pavement = line(cross, roadHalf + erodedEdge, roadAA);
    let wear = smoothstep(0.43, 0.68, roadGrain.a * 0.73 + 0.25 * sin(along * 0.19));
    let wheel = line(abs(cross) - 1.42, 0.38, 0.27);
    let asphalt = vec3f(0.092, 0.089, 0.078) * (0.82 + roadGrain.g * 0.25 + wear * 0.25 + 0.18 * wheel);
    let paintFade = 1.0 - smoothstep(95.0, 540.0, range);
    let wornPaint = smoothstep(0.32, 0.60, roadGrain.r);
    let stripe = line(cross, 0.105, roadAA) * dash * junction * paintFade * wornPaint
      * select(1.0, 0.0, city);
    let edge = line(abs(cross) - (roadHalf - 0.31), 0.075, roadAA) * junction
      * paintFade * (0.57 + 0.43 * wornPaint);
    let markings = mix(mix(asphalt, vec3f(0.49, 0.46, 0.36), edge), vec3f(0.74, 0.51, 0.13), stripe);
    var breakup = 0.0;
    if (range < 155.0) {
      let section = floor(along / 19.0);
      let corridor = round(select(in.routes.y, in.routes.x, northSouth) / 1152.0);
      let key = section * 0.487 + corridor * 2.173;
      let roll = fract(sin(key) * 18361.69);
      let center = (fract(sin(key + 0.78) * 15731.31) - 0.5) * 1.7;
      let local = fract(along / 19.0) * 19.0 - (7.0 + 5.0 * roll);
      let footprint = length(vec2f(local / (2.9 + roll * 1.5), (cross - center) / (1.2 + roll * 1.8)));
      breakup = (1.0 - smoothstep(0.68, 1.12, footprint + (roadGrain.r - 0.5) * 0.55))
        * step(0.63, roll) * (1.0 - smoothstep(72.0, 155.0, range));
    }
    var surfaceColor = markings;
    if (view.surfaceQuality.y > 0.5) {
      surfaceColor = agedRoad(markings, tone, in.world.xz, along, cross, roadHalf, city, range, pixelHalf);
    }
    let exposedSand = mix(surfaceColor, tone * 0.72, breakup * 0.76);
    tone *= 1.0 - 0.11 * shoulder;
    tone = mix(tone, exposedSand, pavement);
  }
  let detailed = mix(tone * in.light, view.horizon.rgb, fog);
  return displayColor(mix(detailed, distant, smoothstep(300.0, 480.0, range)));
}
`;

const propData = /* wgsl */ `
// One prop record (prop-record.js) plus the tile that owns it.
struct Prop {
  root: vec4f,
  shape: vec4f,
  detail: vec4f,
  ground: vec4f,
}
@group(1) @binding(0) var<storage, read> props: array<Prop>;
const propLimit = ${PROP_LIMIT}u;
const angleStride = ${ANGLE_STRIDE}.0;
const ruinFlag = ${RUIN_FLAG}u;
const SURFACE_BOX = ${SURFACE.BOX}u;
const SURFACE_FACADE = ${SURFACE.FACADE}u;
const SURFACE_GABLE = ${SURFACE.GABLE}u;
const SURFACE_SIGN = ${SURFACE.SIGN}u;
const SURFACE_MASK = ${(1 << SURFACE_BITS) - 1}u;
fn kind(p: Prop) -> u32 {
  return u32(p.shape.z / angleStride);
}
// Zero for plants, rocks and ruins, which the vertex shader shapes from their kind.
fn surfaceOf(p: Prop) -> u32 {
  return u32(p.detail.x) & SURFACE_MASK;
}
// A plain box's faces that look into a building's rooms, one bit per face (site-models.js).
fn indoorFace(p: Prop, face: u32) -> bool {
  return surfaceOf(p) == SURFACE_BOX && ((u32(p.detail.z) >> face) & 1u) != 0u;
}
fn rotation(p: Prop) -> mat2x2f {
  let a = p.shape.z - f32(kind(p)) * angleStride;
  let c = cos(a);
  let s = sin(a);
  return mat2x2f(vec2f(c,s), vec2f(-s,c));
}
`;

export const propsDraw = camera + propData + buildingShading + /* wgsl */ `
@group(1) @binding(1) var<storage, read> shown: array<u32>;
@group(1) @binding(2) var wearMap: texture_2d<f32>;
@group(1) @binding(3) var wearSampler: sampler;
const corners = array<vec3f, 8>(
  vec3f(-1,0,-1), vec3f(1,0,-1), vec3f(1,0,1), vec3f(-1,0,1),
  vec3f(-1,1,-1), vec3f(1,1,-1), vec3f(1,1,1), vec3f(-1,1,1)
);
// Four corners per face, indexed as 012, 031. The bottom starts at corner 2.
const order = array<u32, 24>(
  0,5,1,4, 1,6,2,5, 2,7,3,6, 3,4,0,7, 4,6,5,7, 2,0,1,3
);
// Face order: -z (a building's front), +x, +z, -x, top, bottom.
const normals = array<vec3f, 6>(
  vec3f(0,0,-1), vec3f(1,0,0), vec3f(0,0,1), vec3f(-1,0,0), vec3f(0,1,0), vec3f(0,-1,0)
);
struct PropOut {
  @builtin(position) position: vec4f,
  // Plants: the final colour. Boxes: the record colour, unlit.
  @location(0) color: vec3f,
  // Boxes: illumination and fog.
  @location(1) light: vec4f,
  // Boxes: the point in the box frame, centred in x and z, from the base in y.
  @location(2) local: vec3f,
  // Surface code, face, and the record's colour words (detail y and w).
  @location(3) @interpolate(flat) tag: vec4u,
  // Half width, half length, height, and the record's detail z.
  @location(4) @interpolate(flat) dims: vec4f,
  // The record's detail y as a number (a facade's foundation depth).
  @location(5) @interpolate(flat) value: f32,
}
// Rooms get no direct sun, only the daylight through the openings (a little dimmer than a
// shaded outside wall): brighter on floors than on ceilings.
fn indoorIllumination(up: f32) -> vec3f {
  return view.ambient.rgb * (0.72 + 0.23 * up);
}
// Leafy plants, succulents and dead wood keep their colours in their meshes and only a tint
// in the record: their stand-ins take the mesh's main colour.
fn plantBase(species: u32, tint: vec3f) -> vec3f {
  if (species == ${PROP.TREE}u || species == ${PROP.BUSH}u) { return tint * vec3f(0.12, 0.17, 0.055) * ${LEAFY_GAIN.toFixed(2)}; }
  if (species == ${PROP.SUCCULENT}u) { return tint * vec3f(0.15, 0.19, 0.145) * ${DESERT_GAIN.toFixed(2)}; }
  if (species == ${PROP.DEADWOOD}u) { return tint * vec3f(0.2, 0.18, 0.155) * ${DESERT_GAIN.toFixed(2)}; }
  if (species == ${PROP.CARCASS}u || species == ${PROP.SKULL}u) { return tint * vec3f(0.78, 0.74, 0.64); }
  return tint;
}
fn plantOut(position: vec4f, color: vec3f) -> PropOut {
  return PropOut(position, color, vec4f(0.0), vec3f(0.0), vec4u(0u), vec4f(0.0), 0.0);
}
// Far branching plants keep their silhouette with three crossed, tapered strips.
fn branchProxy(p: Prop, vertex: u32, species: u32) -> PropOut {
  let limb = vertex / 8u;
  let plane = (vertex % 8u) / 4u;
  let uv = array<vec2f, 4>(vec2f(1,0), vec2f(-1,1), vec2f(-1,0), vec2f(1,1))[vertex % 4u];
  let feet = array<vec3f, 3>(vec3f(0,0,0), vec3f(0,0.36,0), vec3f(0,0.50,0));
  var tips = array<vec3f, 3>(vec3f(0.15,1,0.05), vec3f(-0.88,0.85,0.13), vec3f(0.77,0.76,0.27));
  var widths = array<vec2f, 3>(vec2f(0.17,0.023), vec2f(0.085,0.019), vec2f(0.07,0.017));
  var origin = feet[limb];
  if (species == ${PROP.CACTUS}u) {
    tips = array<vec3f, 3>(vec3f(0,1,0), vec3f(-0.73,0.71,0.06), vec3f(0.74,0.86,-0.06));
    widths = array<vec2f, 3>(vec2f(0.22,0.17), vec2f(0.15,0.105), vec2f(0.14,0.106));
  } else if (species == ${PROP.TREE}u) {
    tips = array<vec3f, 3>(vec3f(-0.13,0.73,0), vec3f(-0.35,0.96,-0.2), vec3f(0.38,1,0.18));
    if (limb > 0u) { origin.y = 0.62; }
    widths = array<vec2f, 3>(vec2f(0.09,0.04), vec2f(0.68,0.30), vec2f(0.70,0.23));
  }
  let tip = tips[limb];
  let side = select(vec3f(1,0,0), vec3f(0,0,1), plane == 1u);
  let local = mix(origin, tip, uv.y) + side * uv.x * mix(widths[limb].x, widths[limb].y, uv.y);
  let turn = rotation(p);
  let xz = turn * (local.xz * p.shape.xy);
  let world = p.root.xyz + vec3f(xz.x, local.y * p.root.w, xz.y);
  let n = turn * side.zx;
  return plantOut(project(world),
    shade(plantBase(species, rgb(u32(p.shape.w))) * select(0.78, 1.05, limb > 0u), vec3f(n.x, 0.36, n.y), world));
}
// Plants, rocks and ruins: a box tapered and broken by kind.
fn plantVertex(p: Prop, vertex: u32) -> PropOut {
  let pigment = u32(p.shape.w);
  let building = pigment >= ruinFlag;
  let corner = order[vertex];
  let point = corners[corner];
  let top = select(1.0, select(0.30 + f32(corner % 3u) * 0.13, 0.93, building), point.y > 0.5);
  let damage = select(0.68 + f32(corner % 3u) * 0.13, 0.55 + f32((corner * 3u) % 4u) * 0.15, building);
  let turn = rotation(p);
  let xz = turn * (point.xz * p.shape.xy * top);
  let world = p.root.xyz + vec3f(xz.x, point.y * p.root.w * damage, xz.y);
  let n = normals[vertex / 4u];
  let rxz = turn * n.xz;
  let base = select(plantBase(kind(p), rgb(pigment)), rgb(pigment), building);
  return plantOut(project(world), shade(base * (0.80 + point.y * 0.20), vec3f(rxz.x, n.y, rxz.y), world));
}
@vertex fn propVertex(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> PropOut {
  let p = props[shown[instance]];
  let surface = surfaceOf(p);
  if (surface == 0u) {
    let species = kind(p);
    if ((u32(view.limits.w) & 1u) != 0u && (species == ${PROP.SNAG}u
      || species == ${PROP.CACTUS}u || species == ${PROP.TREE}u)) {
      return branchProxy(p, vertex, species);
    }
    return plantVertex(p, vertex);
  }
  let face = vertex / 4u;
  let point = corners[order[vertex]];
  let half = p.shape.xy;
  let height = p.root.w;
  var local = vec3f(point.x * half.x, point.y * height, point.z * half.y);
  var normal = normals[face];
  var placed = local;
  if (surface == SURFACE_GABLE) {
    // The top edge folds onto the ridge, along x over the middle of the box.
    if (point.y > 0.5) { placed.z = 0.0; }
    if (face == 0u || face == 2u) { normal = normalize(vec3f(0.0, half.y, height * normal.z)); }
  } else if (surface == SURFACE_BOX) {
    if (u32(p.detail.x) == ${VEHICLE.cabin}u) {
      placed.x *= 1.0 - 0.16 * point.y;
      placed.z *= 1.0 - 0.31 * point.y;
    }
    // Roll about local z, then pitch about x. Sleepers store track distance in the roll slot.
    let roll = select(0.0, p.detail.w, ((u32(p.detail.x) >> ${SURFACE_BITS}u) & 7u) != ${STYLE.sleepers}u);
    if (roll != 0.0 || p.detail.y != 0.0) {
      var centred = vec3f(placed.x, placed.y - height * 0.5, placed.z);
      let cr = cos(roll);
      let sr = sin(roll);
      centred = vec3f(centred.x * cr - centred.y * sr, centred.x * sr + centred.y * cr, centred.z);
      normal = vec3f(normal.x * cr - normal.y * sr, normal.x * sr + normal.y * cr, normal.z);
      let c = cos(p.detail.y);
      let s = sin(p.detail.y);
      placed = vec3f(centred.x, centred.y * c - centred.z * s + height * 0.5, centred.y * s + centred.z * c);
      normal = vec3f(normal.x, normal.y * c - normal.z * s, normal.y * s + normal.z * c);
    }
  }
  let turn = rotation(p);
  let xz = turn * placed.xz;
  let world = p.root.xyz + vec3f(xz.x, placed.y, xz.y);
  let nxz = turn * normal.xz;
  var out: PropOut;
  out.position = project(world);
  out.color = rgb(u32(p.shape.w));
  let lit = select(illumination(vec3f(nxz.x, normal.y, nxz.y)), indoorIllumination(normal.y), indoorFace(p, face));
  out.light = vec4f(lit, distanceFog(length(world - view.eye.xyz)));
  out.local = local;
  out.tag = vec4u(u32(p.detail.x), face, u32(max(p.detail.y, 0.0)), u32(p.detail.w));
  out.dims = vec4f(half, height, p.detail.z);
  out.value = p.detail.y;
  return out;
}
@fragment fn propFragment(in: PropOut) -> @location(0) vec4f {
  // Derivatives first, while every fragment of the quad is still on the same path.
  let footprint = max(length(dpdx(in.local)), length(dpdy(in.local)));
  let code = in.tag.x;
  let surface = code & SURFACE_MASK;
  if (surface == 0u) { return displayColor(in.color); }
  let face = in.tag.y;
  let style = (code >> STYLE_SHIFT) & 7u;
  let half = in.dims.xy;
  // Along the face from the viewer's left, and up from the base.
  let along = select(select(-in.local.z, in.local.z, face == 3u), select(-in.local.x, in.local.x, face == 2u), face == 0u || face == 2u);
  var albedo = in.color;
  if (surface == SURFACE_FACADE) {
    albedo = facadeAlbedo(face, in.local, half, code, in.color, rgb(in.tag.w), in.value, u32(in.dims.w), footprint);
  } else if (surface == SURFACE_GABLE) {
    let end = face == 1u || face == 3u;
    albedo = select(rgb(in.tag.z), in.color * wallTone(style, along, in.local.y, footprint), end);
  } else if (surface == SURFACE_SIGN) {
    let fields = code >> FIELD_SHIFT;
    let sides = ((fields >> 4u) & 1u) != 0u;
    let painted = select(face == 0u, face == 1u || face == 3u, sides);
    let span = select(half.x, half.y, sides) * 2.0;
    let uv = vec2f(along / span + 0.5, in.local.y / in.dims.z);
    albedo = select(rgb(in.tag.z), signAlbedo(uv, vec2f(span, in.dims.z), fields, u32(in.dims.w), in.tag.w, in.color), painted);
  } else if (style == ${STYLE.guardrail}u && face < 4u) {
    // Rolled steel ribs on the existing beam. Merge to its mean at distance.
    let ridge = abs(abs(in.local.y / in.dims.z - 0.5) - 0.25);
    albedo *= 1.0 + (0.65 - 5.2 * ridge) * (1.0 - smoothstep(0.02, 0.12, footprint));
  } else if (style == ${STYLE.vehicle}u && face < 4u) {
    let side = face == 1u || face == 3u;
    let up = in.local.y / in.dims.z;
    if (code == ${VEHICLE.tyre}u && side) {
      let r = length(vec2f(along, in.local.y - 0.5 * in.dims.z)) / half.y;
      let rim = 1.0 - smoothstep(0.42, 0.58, r);
      albedo = mix(albedo, vec3f(0.13, 0.086, 0.055) * (0.5 + r), rim);
    } else if (code == ${VEHICLE.cabin}u) {
      let u = abs(along / select(half.x, half.y, side));
      let frame = u > 0.90 || (side && u < 0.065) || up < 0.09 || up > 0.92;
      albedo = select(vec3f(0.017, 0.026, 0.032) * (0.45 + 1.3 * up), vec3f(0.12, 0.066, 0.037), frame);
    }
  } else if (style == ${STYLE.sleepers}u && face == 4u) {
    // Railway ballast: the segment's middle distance along the line comes in centimetres.
    albedo = sleeperAlbedo(f32(in.tag.w) * 0.01 + in.local.z, in.local.x, in.color, footprint);
  } else if (face < 4u && ((u32(in.dims.w) >> face) & 1u) == 0u) {
    // Masonry outside; the faces of a room are plastered.
    albedo = in.color * wallTone(style, along, in.local.y, footprint);
  }
  // Reuse the filtered gravel and blotch channels. Explicit LOD lets distant
  // faces skip the read. Keep small pieces, signs and their lettering sharp.
  let major = max(max(half.x, half.y), in.dims.z);
  if (major > 0.45 && footprint < 0.32 && surface != SURFACE_SIGN && (u32(view.limits.w) & 1u) != 0u) {
    var uv = select(vec2f(along, in.local.y), in.local.xz, face >= 4u);
    let indoor = surface == SURFACE_BOX && ((u32(in.dims.w) >> face) & 1u) != 0u;
    if (indoor && (code >> FIELD_SHIFT) != 0u) {
      let span = vec2f(vec2u(code >> FIELD_SHIFT, code >> (FIELD_SHIFT + 9u)) & vec2u(511u)) * 0.125;
      let packed = u32(in.dims.w) >> 6u;
      let room = vec2f(vec2u(packed, packed >> 9u) & vec2u(511u)) * 0.125 + in.local.xz;
      let edge = min(room, span - room);
      let gap = select(select(edge.y, edge.x, face == 0u || face == 2u), min(edge.x, edge.y), face >= 4u);
      let contact = smoothstep(0.0, 0.58, gap);
      let daylight = 1.0 - smoothstep(0.2, 4.6, gap);
      albedo *= (0.60 + 0.40 * contact) * (0.84 + 0.35 * daylight);
      if (face >= 4u) { uv = room; }
    }
    let wear = textureSampleLevel(wearMap, wearSampler, uv * 0.53, log2(max(1.0, footprint * 68.0)));
    let grain = (wear.g - 0.46) * 0.20 + (wear.a - 0.54) * 1.28 + (wear.b - 0.49) * 0.23;
    let fade = 1.0 - smoothstep(0.10, 0.32, footprint);
    albedo *= 1.0 + grain * fade;
  }
  return displayColor(mix(albedo * in.light.rgb, view.horizon.rgb, in.light.w));
}
`;

// Mesh vertices pulled from storage: a variant's range per bucket (prop-meshes.js), three vec4s
// per vertex (position and extra, normal and bucket, colour).
const meshLibrary = /* wgsl */ `
@group(2) @binding(0) var<storage, read> meshData: array<vec4f>;
@group(2) @binding(1) var<storage, read> meshRanges: array<vec2u>;
struct MeshVertex { point: vec4f, face: vec4f, paint: vec4f, used: bool }
fn meshVertexOf(bucket: u32, variant: u32, vertex: u32) -> MeshVertex {
  let range = meshRanges[bucket * ${VARIANTS}u + min(variant, ${VARIANTS - 1}u)];
  if (vertex >= range.y) { return MeshVertex(vec4f(0.0), vec4f(0.0), vec4f(0.0), false); }
  let base = (range.x + vertex) * 3u;
  return MeshVertex(meshData[base], meshData[base + 1u], meshData[base + 2u], true);
}
`;

export const detailedProps = camera + propData + meshLibrary + /* wgsl */ `
@group(1) @binding(1) var<storage, read> shown: array<u32>;
// The bucket and draw slot (bucket and form) this draw shows, set per draw with a dynamic offset.
@group(2) @binding(2) var<uniform> meshDraw: vec4u;
// The leaf cards' texture (shared/plant-shapes.js leafCardPixels): a card vertex has
// extra = 2 + u and v in its colour's fourth word.
@group(2) @binding(3) var leafTexture: texture_2d<f32>;
@group(2) @binding(4) var leafSampler: sampler;
struct MeshOut {
  @builtin(position) position: vec4f,
  @location(0) color: vec3f,
  // u, v, and 1 on a leaf card.
  @location(1) card: vec3f,
}
@vertex fn meshVertex(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> MeshOut {
  let bucket = meshDraw.x;
  let p = props[shown[meshDraw.y * propLimit + instance]];
  var out: MeshOut;
  out.card = vec3f(0.0);
  let mesh = meshVertexOf(bucket, meshDraw.y / ${PROP_BUCKETS}u, vertex);
  if (!mesh.used) {
    out.position = vec4f(0.0, 0.0, -2.0, 1.0);
    out.color = vec3f(0.0);
    return out;
  }
  let point = mesh.point;
  if (point.w >= 1.5) { out.card = vec3f(point.w - 2.0, mesh.paint.w, 1.0); }
  let scale = max(vec3f(0.05), vec3f(p.shape.x, p.root.w, p.shape.y));
  let pos = point.xyz * scale;
  let turn = rotation(p);
  let xz = turn * pos.xz;
  let world = p.root.xyz + vec3f(xz.x, pos.y, xz.y);
  let n = normalize(mesh.face.xyz / scale);
  let rxz = turn * n.xz;
  out.position = project(world);
  out.color = shade(rgb(u32(p.shape.w)) * mesh.paint.rgb, vec3f(rxz.x, n.y, rxz.y), world);
  return out;
}
// Leaf cards are cut out by the leaf texture (the original's alpha test) and take its tone.
@fragment fn meshFragment(in: MeshOut) -> @location(0) vec4f {
  let dx = dpdx(in.card.xy);
  let dy = dpdy(in.card.xy);
  if (in.card.z < 0.5) { return displayColor(in.color); }
  let leaf = textureSampleGrad(leafTexture, leafSampler, in.card.xy, dx, dy);
  if (leaf.a < 0.5) { discard; }
  return displayColor(in.color * leaf.r);
}
`;

const propHash = /* wgsl */ `
fn hash21(q: vec2f) -> f32 {
  return fract(sin(dot(q, vec2f(12.9898, 78.233))) * 43758.5453);
}
`;

// Tumbleweeds and vultures (wildlife.js): free instances of the wildlife meshes, posed like a
// three.js object (Euler YXZ), the birds' wings folded about their long axis by the flap.
export const wildlifeDraw = camera + meshLibrary + /* wgsl */ `
struct Wild { place: vec4f, pose: vec4f, mesh: vec4f }
@group(1) @binding(0) var<storage, read> wild: array<Wild>;
fn turnZ(p: vec3f, a: f32) -> vec3f { return vec3f(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a), p.z); }
fn turnX(p: vec3f, a: f32) -> vec3f { return vec3f(p.x, p.y * cos(a) - p.z * sin(a), p.y * sin(a) + p.z * cos(a)); }
fn turnY(p: vec3f, a: f32) -> vec3f { return vec3f(p.x * cos(a) + p.z * sin(a), p.y, -p.x * sin(a) + p.z * cos(a)); }
@vertex fn wildVertex(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> VertexOut {
  let w = wild[instance];
  let mesh = meshVertexOf(u32(w.mesh.x), 0u, vertex);
  var out: VertexOut;
  if (!mesh.used) {
    out.position = vec4f(0.0, 0.0, -2.0, 1.0);
    out.color = vec3f(0.0);
    return out;
  }
  var p = mesh.point.xyz;
  var n = mesh.face.xyz;
  let wing = mesh.point.w;
  if (wing != 0.0) {
    let fold = w.pose.w * (0.7 + 0.6 * abs(wing)) * sign(wing);
    p = turnZ(p, fold);
    n = turnZ(n, fold);
  }
  p = turnY(turnX(turnZ(p, w.pose.z), w.pose.y), w.pose.x);
  n = turnY(turnX(turnZ(n, w.pose.z), w.pose.y), w.pose.x);
  let world = w.place.xyz + p * w.place.w;
  out.position = project(world);
  // Both faces lit alike: thin wings and stems are seen from either side.
  let lit = select(n, -n, dot(n, view.eye.xyz - world) < 0.0);
  out.color = shade(mesh.paint.rgb, lit, world);
  return out;
}
`;

// Leafy trees and bushes beyond the detailed distance: one card each, turned to the camera about
// the vertical, with a crown of leafy blobs cut out in the fragment shader (and a trunk for trees).
export const leafyImpostors = camera + propData + propHash + /* wgsl */ `
@group(1) @binding(1) var<storage, read> shown: array<u32>;
struct ImpostorOut {
  @builtin(position) position: vec4f,
  // Across in metres over the height, and up from the base (0-1).
  @location(0) q: vec2f,
  @location(1) leaf: vec3f,
  @location(2) bark: vec3f,
  // Bush (1) or tree (0), the card's own random number, and half its width over its height.
  @location(3) @interpolate(flat) form: vec3f,
}
@vertex fn impostorVertex(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> ImpostorOut {
  let p = props[shown[${IMPOSTOR_BUCKET}u * propLimit + instance]];
  let corner = array<vec2f, 6>(vec2f(-1,0), vec2f(1,0), vec2f(-1,1), vec2f(-1,1), vec2f(1,0), vec2f(1,1))[vertex];
  let toEye = normalize(view.eye.xz - p.root.xz + vec2f(0.001, 0.0));
  let side = vec2f(-toEye.y, toEye.x);
  let half = max(p.shape.x, p.shape.y);
  let height = p.root.w;
  let world = p.root.xyz + vec3f(side.x * corner.x * half, corner.y * height, side.y * corner.x * half);
  let tint = rgb(u32(p.shape.w)) * ${LEAFY_GAIN.toFixed(2)};
  // Lit as a round crown seen from here: half towards the viewer, half upward.
  let normal = normalize(vec3f(toEye.x, 0.9, toEye.y));
  var out: ImpostorOut;
  out.position = project(world);
  out.q = vec2f(corner.x * half / height, corner.y);
  out.leaf = shade(vec3f(0.11, 0.16, 0.05) * tint, normal, world);
  out.bark = shade(vec3f(0.115, 0.085, 0.062) * tint, vec3f(toEye.x, 0.2, toEye.y), world);
  out.form = vec3f(select(0.0, 1.0, kind(p) == ${PROP.BUSH}u), hash21(p.root.xz), half / height);
  return out;
}
fn blob(q: vec2f, centre: vec2f, radius: f32) -> f32 {
  return length(q - centre) - radius;
}
@fragment fn impostorFragment(in: ImpostorOut) -> @location(0) vec4f {
  let q = in.q;
  let w = in.form.z;
  let r = in.form.y;
  let bush = in.form.x > 0.5;
  // Crown blobs, placed in the card's width so any proportion fills it.
  var d: f32;
  var top: f32;
  if (bush) {
    d = blob(q, vec2f(0.0, 0.52), 0.42);
    d = min(d, blob(q, vec2f(-w * 0.55, 0.36), w * 0.42));
    d = min(d, blob(q, vec2f(w * 0.55, 0.38 + 0.1 * r), w * 0.40));
    top = 0.95;
  } else {
    d = blob(q, vec2f(0.0, 0.76), w * 0.42);
    d = min(d, blob(q, vec2f(-w * 0.58, 0.60 + 0.08 * r), w * 0.38));
    d = min(d, blob(q, vec2f(w * 0.6, 0.62 - 0.06 * r), w * 0.36));
    d = min(d, blob(q, vec2f(-w * 0.22, 0.88), w * 0.30));
    d = min(d, blob(q, vec2f(w * 0.3, 0.86 + 0.04 * r), w * 0.30));
    d = min(d, blob(q, vec2f(w * 0.1 * (r - 0.5), 0.52), w * 0.34));
    top = 1.0;
  }
  // A ragged edge of leaves, and a few gaps.
  let cell = floor(q * vec2f(26.0, 22.0) + r * 17.0);
  let ragged = hash21(cell) - 0.5;
  let crown = d < 0.035 * ragged;
  let trunk = !bush && abs(q.x) < max(0.022, w * 0.07) && q.y < 0.62;
  if (!crown && !trunk) { discard; }
  if (crown) {
    // Lighter towards the top and the sunlit rim, darker inside.
    let light = clamp(0.55 + 0.6 * (q.y - 0.55) / top - 1.6 * max(-d - 0.12, 0.0) + 0.25 * ragged, 0.35, 1.15);
    return displayColor(in.leaf * light);
  }
  return displayColor(in.bark);
}
`;

// Grass: each record is a patch of tufts over one plant cell. The tufts follow the ground, take
// green grass or dry stubble by the cell's shares, and shrink away towards the grass distance.
export const grassPatches = camera + propData + atlasAddress + propHash + /* wgsl */ `
fn mixBits(a: u32) -> u32 {
  var x = a;
  x = (x ^ (x >> 16u)) * 0x7feb352du;
  x = (x ^ (x >> 15u)) * 0x846ca68bu;
  return x ^ (x >> 16u);
}
// 0-1 from an integer cell and a salt.
fn latticeHash(cell: vec2i, salt: u32) -> f32 {
  return f32(mixBits((bitcast<u32>(cell.x) * 0x9e3779b1u) ^ mixBits(bitcast<u32>(cell.y) + salt)) >> 8u) / 16777216.0;
}
@group(1) @binding(1) var<storage, read> shown: array<u32>;
@group(2) @binding(0) var heights: texture_2d<u32>;
fn heightAt(at: vec2i, layer: i32) -> f32 {
  return bitcast<f32>(textureLoad(heights, atlasAddress(at, layer), 0).x);
}
fn groundHeight(xz: vec2f, tile: vec4f) -> f32 {
  let uv = clamp((xz - tile.xy) / tile.z * 16.0, vec2f(0.0), vec2f(16.0));
  let q = min(vec2i(uv), vec2i(15));
  let t = uv - vec2f(q);
  let layer = i32(tile.w);
  let a = heightAt(q, layer);
  let b = heightAt(q + vec2i(1,0), layer);
  let c = heightAt(q + vec2i(0,1), layer);
  let d = heightAt(q + vec2i(1,1), layer);
  return select(d + (1.0-t.x)*(c-d) + (1.0-t.y)*(b-d),
    a + t.x*(b-a) + t.y*(c-a), t.x+t.y <= 1.0);
}
@vertex fn grassVertex(@location(0) point: vec4f, @location(1) face: vec4f, @location(2) paint: vec4f,
  @builtin(instance_index) instance: u32) -> VertexOut {
  let p = props[shown[${PROP.GRASS}u * propLimit + instance]];
  var out: VertexOut;
  out.color = vec3f(0.0);
  // Every patch shares one tuft layout, so each turns it its own way and nudges every tuft:
  // unturned, the 8 m patches lined their tufts up in rows across the ground. Integer hashes,
  // as a sine hash of world coordinates in the thousands repeats on a mobile GPU.
  let home = vec2i(floor(p.root.xz * 0.25));
  let turn = latticeHash(home, 17u) * 6.2831853;
  let tuft = vec2i(floor(paint.yz * 16.0));
  let mine = home * 131 + tuft;
  let nudge = (vec2f(latticeHash(mine, 3u), latticeHash(mine, 5u)) - 0.5) * 2.2;
  let offset = vec2f(cos(turn) * paint.y - sin(turn) * paint.z, sin(turn) * paint.y + cos(turn) * paint.z);
  let anchor = p.root.xz + offset + nudge;
  let roll = latticeHash(mine + vec2i(i32(point.w * 91.0), 0), 7u);
  let tone = latticeHash(mine, 11u);
  let density = view.surfaceQuality.w;
  let green = roll < p.detail.y * density;
  let dry = !green && roll < (p.detail.y + p.detail.z) * density;
  let range = distance(anchor, view.eye.xz);
  let reach = view.surfaceQuality.z;
  let fade = 1.0 - smoothstep(reach * 0.65, reach, range);
  if ((!green && !dry) || fade <= 0.0) {
    out.position = vec4f(0.0, 0.0, -2.0, 1.0);
    return out;
  }
  let size = select(0.55, 0.7, green) + 0.6 * latticeHash(mine, 13u);
  // The tuft's own blades, turned too.
  let spin = turn + latticeHash(mine, 19u) * 6.2831853;
  let blade = point.xz * 4.0 - paint.yz;
  let xz = anchor + vec2f(cos(spin) * blade.x - sin(spin) * blade.y, sin(spin) * blade.x + cos(spin) * blade.y) * size;
  let y = groundHeight(xz, p.ground) - 0.02 + point.y * size * fade;
  let world = vec3f(xz.x, y, xz.y);
  let color = select(vec3f(0.3 + tone * 0.1, 0.23 + tone * 0.08, 0.13 + tone * 0.05),
    vec3f(0.115 + tone * 0.06, 0.155 + tone * 0.055, 0.045 + tone * 0.025), green);
  out.position = project(world);
  out.color = shade(color * paint.x, normalize(face.xyz / vec3f(4.0, 1.0, 4.0)), world);
  return out;
}
`;

export const contactShadows = camera + propData + atlasAddress + /* wgsl */ `
@group(1) @binding(1) var<storage, read> shown: array<u32>;
@group(2) @binding(0) var heights: texture_2d<u32>;
struct ShadowOut {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) opacity: f32,
}
fn heightAt(at: vec2i, layer: i32) -> f32 {
  return bitcast<f32>(textureLoad(heights, atlasAddress(at, layer), 0).x);
}
fn groundHeight(xz: vec2f, tile: vec4f) -> f32 {
  let uv = clamp((xz - tile.xy) / tile.z * 16.0, vec2f(0.0), vec2f(16.0));
  let q = min(vec2i(uv), vec2i(15));
  let t = uv - vec2f(q);
  let layer = i32(tile.w);
  let a = heightAt(q, layer);
  let b = heightAt(q + vec2i(1,0), layer);
  let c = heightAt(q + vec2i(0,1), layer);
  let d = heightAt(q + vec2i(1,1), layer);
  return select(d + (1.0-t.x)*(c-d) + (1.0-t.y)*(b-d),
    a + t.x*(b-a) + t.y*(c-a), t.x+t.y <= 1.0);
}
@vertex fn shadowVertex(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> ShadowOut {
  let p = props[shown[${SHADOW_BUCKET}u * propLimit + instance]];
  let corner = array<vec2f, 6>(vec2f(0,0), vec2f(0,1), vec2f(1,0),
    vec2f(1,0), vec2f(0,1), vec2f(1,1))[vertex % 6u];
  let cell = vertex / 6u;
  let uv = corner + vec2f(f32(cell % 2u), f32(cell / 2u)) - 1.0;
  let extent = clamp(p.shape.xy * select(1.40, 1.18, kind(p) == ${PROP.RUIN}u), vec2f(0.3), vec2f(12.0));
  let center = p.root.xz - view.sun.xz * min(0.54, p.root.w * 0.095);
  let xz = clamp(center + rotation(p) * (uv * extent), p.ground.xy, p.ground.xy + p.ground.zz);
  let height = groundHeight(xz, p.ground) + 0.045;
  var out: ShadowOut;
  out.position = project(vec3f(xz.x, height, xz.y));
  out.uv = uv;
  out.opacity = 0.32 * view.sun.w * (1.0 - smoothstep(32.0, 62.0, distance(center, view.eye.xz)));
  return out;
}
@fragment fn shadowFragment(in: ShadowOut) -> @location(0) vec4f {
  let fade = 1.0 - smoothstep(0.20, 1.0, dot(in.uv, in.uv));
  return vec4f(0.15, 0.12, 0.08, fade * in.opacity);
}
`;

export const propsCull = camera + propData + /* wgsl */ `
@group(1) @binding(1) var<storage, read_write> shown: array<u32>;
struct Draw { vertices: u32, instances: atomic<u32>, firstVertex: u32, firstInstance: u32, indexedFirstInstance: u32 }
@group(1) @binding(2) var<storage, read_write> draw: array<Draw>;
@group(1) @binding(3) var<storage, read> propPages: array<vec2u>;
// The closed shell (facade box and gable prism) of a building that is drawn open.
fn openShell(p: Prop) -> bool {
  let surface = surfaceOf(p);
  if (surface != SURFACE_FACADE && surface != SURFACE_GABLE) { return false; }
  for (var i = 0u; i < ${MAX_OPEN / 2}u; i++) {
    let pair = view.open[i];
    if (all(abs(p.root.xz - pair.xy) < vec2f(0.01)) || all(abs(p.root.xz - pair.zw) < vec2f(0.01))) { return true; }
  }
  return false;
}
fn cullProp(index: u32) {
  let p = props[index];
  let center = p.root.xyz + vec3f(0, p.root.w * 0.5, 0);
  let rel = center - view.eye.xyz;
  let radius = length(vec3f(p.shape.x, p.root.w * 0.5, p.shape.y));
  let range = length(rel.xz);
  let z = dot(rel, view.forward.xyz);
  let margin = radius * 2.1;
  // Trees reach out to Distant trees (forward.w), past the object distance.
  let tall = kind(p) == ${PROP.TREE}u || kind(p) == ${PROP.SNAG}u;
  let reach = select(view.limits.x, max(view.limits.x, view.forward.w), tall && surfaceOf(p) == 0u);
  if (range > reach + radius || z < -radius
    || abs(dot(rel, view.right.xyz)) > z / view.lens.x + margin
    || abs(dot(rel, view.up.xyz)) > z / view.lens.y + margin
    || radius * view.limits.z < max(z, 1.0) * 0.6) { return; }
  // Only visible candidates need to check the list of open buildings.
  if (openShell(p)) { return; }
  let settings = u32(view.limits.w);
  let species = kind(p);
  if (species == ${PROP.GRASS}u) {
    // Grass only near the camera, in its own draw; none when its distance is zero.
    if (range < view.surfaceQuality.z + 6.0) {
      let slot = atomicAdd(&draw[${PROP.GRASS}u].instances, 1u);
      shown[${PROP.GRASS}u * propLimit + slot] = index;
    }
    return;
  }
  let pixelRadius = radius * view.limits.z / max(z, 1.0);
  let detailRange = view.quality.y * select(1.0, 1.75, species == ${PROP.RUIN}u);
  let detailedMode = (settings & 1u) != 0u;
  let detailed = detailedMode && species > 0u && species < ${TREE_MID_BUCKET}u
    && range < detailRange && pixelRadius >= 7.0;
  let leafy = species == ${PROP.TREE}u || species == ${PROP.BUSH}u;
  // Low dead wood and bones vanish beyond the detailed distance.
  let low = species == ${PROP.DEADWOOD}u || species == ${PROP.CARCASS}u || species == ${PROP.SKULL}u;
  if (low && !detailed) { return; }
  var bucket = 0u;
  if (detailed) {
    bucket = species;
    // Big leaves while the plant is large on screen (Graphics → Tree leaves), the solid crown beyond.
    let leafMode = (settings >> 2u) & 3u;
    let leafPixels = select(select(1.0e9, 80.0, leafMode == 1u), 30.0, leafMode == 0u);
    if (leafy && pixelRadius < leafPixels) {
      bucket = select(${BUSH_MID_BUCKET}u, ${TREE_MID_BUCKET}u, species == ${PROP.TREE}u);
    }
  } else if (detailedMode && leafy) {
    bucket = ${IMPOSTOR_BUCKET}u;
  }
  // Detailed meshes draw per form, so each plant runs only its own form's vertices.
  var drawSlot = bucket;
  if (detailed && species != ${PROP.RUIN}u && species != ${PROP.SKULL}u) {
    drawSlot = bucket + ${PROP_BUCKETS}u * min(u32(max(p.detail.y, 0.0)), ${VARIANTS - 1}u);
  }
  let slot = atomicAdd(&draw[drawSlot].instances, 1u);
  shown[drawSlot * propLimit + slot] = index;
  if ((settings & 2u) != 0u && (surfaceOf(p) == 0u || u32(p.detail.x) == ${VEHICLE.chassis}u) && !low && range < 62.0 && pixelRadius >= 3.0) {
    let shadow = atomicAdd(&draw[${SHADOW_BUCKET}u].instances, 1u);
    shown[${SHADOW_BUCKET}u * propLimit + shadow] = index;
  }
}
@compute @workgroup_size(${PROP_PAGE_SIZE}) fn cull(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < u32(view.limits.y)) { cullProp(id.x); }
}
@compute @workgroup_size(${PROP_PAGE_SIZE}) fn cullResident(
  @builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let page = propPages[group.x];
  if (lane < page.y) { cullProp(page.x + lane); }
}
`;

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

// Tyre marks (multiplied over the ground) and the dust and smoke puffs (blended over everything),
// laid and simulated by car-effects.js.
export const carEffectsShader = camera + /* wgsl */ `
struct MarkOut {
  @builtin(position) position: vec4f,
  @location(0) strength: f32,
  @location(1) @interpolate(flat) kind: f32,
  @location(2) tread: vec2f,
  @location(3) fog: f32,
}
@vertex fn markVertex(@location(0) world: vec3f, @location(1) mark: vec3f, @location(2) tread: vec2f) -> MarkOut {
  let life = select(${MARK_LIFE[ROAD].toFixed(1)}, ${MARK_LIFE[LOOSE].toFixed(1)}, mark.z > 0.5);
  let age = view.eye.w - mark.x;
  let strength = mark.y * (1.0 - smoothstep(life * 0.45, life, age)) * step(0.0, age);
  return MarkOut(project(world), strength, mark.z, tread, distanceFog(length(world - view.eye.xyz)));
}
@fragment fn markFragment(in: MarkOut) -> @location(0) vec4f {
  let across = abs(in.tread.x);
  let edge = 1.0 - smoothstep(0.62, 1.0, across);
  var shade: f32;
  var tint: vec3f;
  if (in.kind > 1.5) {
    let uv = abs(in.tread);
    shade = 1.0 - smoothstep(0.20, 1.0, max(uv.x, uv.y) * 0.62 + length(uv) * 0.38);
    tint = vec3f(0.09, 0.10, 0.13);
  } else if (in.kind > 0.5) {
    // A rut: tread blocks pressed into the ground, a raised lip along each side.
    let blocks = step(0.5, fract(in.tread.y * 4.5 + step(0.0, in.tread.x) * 0.5));
    shade = edge * (0.62 + 0.38 * blocks) * (1.0 - 0.35 * smoothstep(0.55, 0.85, across));
    tint = vec3f(0.6, 0.53, 0.45);
  } else {
    // Rubber: streaks along the slide.
    shade = edge * (0.75 + 0.25 * sin(in.tread.x * 19.0));
    tint = vec3f(0.16, 0.16, 0.17);
  }
  // A multiplier on the stored colour: its square root, as the target holds the root of light.
  let factor = mix(mix(vec3f(1.0), tint, clamp(in.strength * shade, 0.0, 1.0)), vec3f(1.0), in.fog);
  return vec4f(sqrt(factor), 1.0);
}
struct PuffOut {
  @builtin(position) position: vec4f,
  @location(0) color: vec4f,
  @location(1) corner: vec2f,
  @location(2) fog: f32,
}
@vertex fn puffVertex(@builtin(vertex_index) vertex: u32, @location(0) place: vec4f, @location(1) tint: vec4f) -> PuffOut {
  let corner = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1))[vertex];
  let world = place.xyz + (view.right.xyz * corner.x + view.up.xyz * corner.y) * place.w;
  // Thinned close to the camera: a puff filling the screen hides the road and costs the most.
  let range = length(world - view.eye.xyz);
  let near = smoothstep(1.5, 6.0, length(place.xyz - view.eye.xyz));
  return PuffOut(project(world), vec4f(tint.rgb, tint.a * (0.25 + 0.75 * near)), corner, distanceFog(range));
}
@fragment fn puffFragment(in: PuffOut) -> @location(0) vec4f {
  let alpha = in.color.a * (1.0 - smoothstep(0.15, 1.0, length(in.corner)));
  if (alpha < 0.004) { discard; }
  // Lit from above: a little brighter on top.
  let lit = in.color.rgb * (view.ambient.rgb + view.sunLight.rgb + view.moonLight.rgb) * (0.82 + 0.18 * in.corner.y);
  return vec4f(displayColor(mix(lit, view.horizon.rgb, in.fog)).rgb, alpha);
}
`;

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
