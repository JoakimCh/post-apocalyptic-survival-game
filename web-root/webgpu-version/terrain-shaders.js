import { MORPH_SECONDS } from './terrain-morph.js?v=native-112-handling';
import { WATER_SURFACE_COLOR } from './surface-data.js?v=native-112-handling';
import { MAX_TILES, MIN_TILE } from './tiles.js?v=native-112-handling';
import { camera, atlasAddress, packedNormal } from './shader-common.js?v=native-112-handling';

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
  let base = g.base * bedLight(g) * cloudTransmission(g.world.xz) + localLight(g.world);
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
  @location(9) paving: vec4f,
}

@vertex fn surfaceVertex(@location(0) coord: vec4u, instance: Tile) -> SurfaceOut {
  let g = groundVertex(coord, instance);
  let range = length(g.world - view.eye.xyz);
  let light = slopeLight(g.normal) * bedLight(g) * cloudTransmission(g.world.xz) + localLight(g.world);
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
  let width = (data.z >> 12u) & 255u;
  let category = width & 3u;
  let halfWidth = select(f32(width) / 16.0, select(select(3.5, 4.2, category == 1u), 7.0, category == 2u), width >= 128u);
  out.paving = select(vec4f(0.0), vec4f(f32((width >> 2u) & 1u), f32((width >> 3u) & 1u),
    f32((width >> 4u) & 1u), f32((width >> 5u) & 3u) / 3.0), width >= 128u);
  out.street = vec4f((f32(data.z & 4095u) - 2048.0) / 64.0,
    halfWidth, f32((flags >> 2u) & 1u), f32(data.z >> 23u) / 16.0);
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
    city: bool, range: f32, pixel: f32, grit: f32, wheel: f32) -> vec3f {
  let near = 1.0 - smoothstep(110.0, 170.0, range);
  // Bleached by the sun; paint keeps its tone.
  let bleach = mix(1.42, 1.0, smoothstep(0.12, 0.3, max(base.r, base.g)));
  // Reuse the sky's filtered noise lattice for broad wear. Keep integer
  // hashes for the distinct crack cells, repair locations and potholes.
  let exposure = valueNoise(world * 0.11);
  var road = base * mix(1.0, bleach, near) * (0.87 + 0.26 * exposure);
  if (range < 75.0 && pixel < 0.09) {
    let worn = smoothstep(0.55, 0.82, valueNoise(world * 0.03 + 17.0));
    // Crazing: fine cracks round cells about 1.3 m across, faded out once a crack is under a pixel.
    let crackWidth = max(0.012, pixel * 0.5);
    // Crazing costs nine cell hashes a pixel: only close by.
    let crackFade = (1.0 - smoothstep(0.03, 0.09, pixel)) * (1.0 - smoothstep(45.0, 75.0, range));
    if (crackFade * worn > 0.01) {
      let border = cellBorder(world / 1.3) * 1.3;
      // Not every border has opened: the cracks come and go along their length.
      let open = smoothstep(0.35, 0.6, valueNoise(world * 1.7 + 3.0));
      road = mix(road, base * 0.55, (1.0 - smoothstep(crackWidth * 0.5, crackWidth, border)) * worn * open * crackFade);
    }
  }
  let tar = vec3f(0.028, 0.026, 0.024);
  if (!city && range < 170.0) {
    // Sealed cracks: tar lines wandering along the road in some 40 m stretches.
    let stretch = floor(along / 41.0);
    let roll = roadHash(vec2i(i32(stretch), 91)).x;
    if (roll > 0.45 && pixel < 0.2) {
      let wander = (valueNoise(vec2f(along * 0.045, stretch)) - 0.5) * 3.2 + (roll - 0.7) * 4.0;
      let seal = line(cross - wander, 0.03 + 0.025 * valueNoise(vec2f(along * 0.3, 5.0)), max(0.02, pixel));
      // In broken runs, not one unbroken line down the lane.
      let runs = smoothstep(0.4, 0.5, valueNoise(vec2f(along * 0.09, stretch + 7.0)));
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
      road = mix(road, base * (0.72 + 0.1 * valueNoise(world * 0.8)), inPatch * near);
    }
  }
  // Potholes: rare, with a dark hollow and a pale broken rim.
  let hole = roadHash(vec2i(floor(world / 9.0)) + vec2i(311, 17));
  if (range < 170.0 && hole.x > 0.86) {
    let centre = (floor(world / 9.0) + 0.2 + 0.6 * roadHash(vec2i(floor(world / 9.0)) + vec2i(5, 3))) * 9.0;
    let radius = 0.25 + hole.y * 0.45;
    let d = length(world - centre) / radius + (valueNoise(world * 3.0) - 0.5) * 0.5;
    road = mix(road, mix(base * 1.5, tar * 1.4, smoothstep(0.8, 0.6, d)), (1.0 - smoothstep(0.95, 1.1, d)) * near);
  }
  // Wind combs the shoulder sand into streaks. Vary the reach slowly
  // along the road, then break up the leading edge with finer crosswind
  // ripples. Leave the crown exposed, even on narrow streets.
  let inside = roadHalf - abs(cross);
  let limit = min(3.0, roadHalf * 0.74);
  if (inside >= limit) { return road; }
  let wind = vec2f(dot(world, vec2f(0.8, 0.6)), dot(world, vec2f(-0.6, 0.8)));
  let bank = valueNoise(wind * vec2f(0.052, 0.15) + 41.0);
  let reach = limit * (0.035 + 0.90 * bank * bank);
  if (inside > reach + 0.52) { return road; }
  let ripple = valueNoise(wind * vec2f(0.39, 2.25));
  let edge = reach + (ripple - 0.5) * 0.52 + (grit - 0.5) * 0.24;
  let sand = (1.0 - smoothstep(edge - 0.5, edge + 0.18, inside))
    * (1.0 - smoothstep(limit * 0.72, limit, inside)) * (1.0 - 0.58 * wheel);
  return mix(road, ground * 0.91, sand * (0.64 + 0.32 * ripple) * mix(0.55, 1.0, near));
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
  // Sample before road reconstruction so the projected coordinates and both
  // gradients can be released here. Asphalt uses grain to 205 m even when
  // ground textures stop sooner. The masks below decide where to apply it.
  var grain = vec4f(0.5);
  if (in.lighting.z < view.quality.x || in.lighting.z <= 205.0) {
    grain = textureSampleGrad(pattern, patternSampler, grainUV, du, dv);
  }
  // World-fixed macro stone, shared across tile boundaries and filtered using its own pixel footprint.
  let rockMacroUV = in.rockMacroUV;
  let macroDx = dpdx(rockMacroUV);
  let macroDy = dpdy(rockMacroUV);
  let offset = in.routes.xy - round(in.routes.xy / 1152.0) * 1152.0;
  let edges = select(vec2f(10000.0), abs(offset), in.routes.zw > vec2f(0.5));
  let northSouth = edges.x < edges.y;
  let highwayCross = select(offset.y, offset.x, northSouth);
  let highwayAlong = select(in.routes.x, in.routes.y, northSouth);
  // The street offset jumps between streets and past street ends; the segment distance (w) does
  // not, so the larger of the two keeps interpolation from painting a seam (surface-data.js).
  let streetCross = select(-1.0, 1.0, in.street.x >= 0.0) * max(abs(in.street.x), in.street.w);
  let city = in.street.z > 0.65 && abs(streetCross) < min(edges.x, edges.y);
  let along = select(highwayAlong, select(in.world.z, in.world.x, in.paving.z > 0.5), city);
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
  var tone = in.ground.rgb * rockTone;
  if (groundTextured) {
    let groundBlend = mix(grain.r, grain.g, 0.62);
    let dryDetail = mix(groundBlend, grain.b, stone);
    let grit = mix(dryDetail, grain.a, in.ground.a * 0.82);
    let textureFade = 1.0 - smoothstep(groundTextureRange * 0.22, groundTextureRange, range);
    tone *= 1.0 + (grit - 0.50) * (1.18 + 0.58 * stone) * textureFade;
  }

  let lit = in.light + travelLight(in.world);
  let fog = in.lighting.w;
  let groundStrength = max(cleanShoulder, 1.0 - smoothstep(590.0, max(780.0, groundTextureRange), range));
  let groundColor = mix(baked, mix(tone * lit, view.horizon.rgb, fog), groundStrength);
  if (!nearRoad) { return displayColor(groundColor); }

  let roadStrength = 1.0 - smoothstep(roadRange * 0.77, roadRange, range);
  let junction = select(smoothstep(8.0, 13.0, max(abs(offset.x), abs(offset.y))), smoothstep(0.45, 0.98, in.paving.x), city);
  let phase = fract(along / 9.5);
  let dash = smoothstep(0.14, 0.19, phase) * (1.0 - smoothstep(0.52, 0.57, phase));
  // Keep a thin edge and center stripe at flight altitude without chasing individual subpixels.
  let distantPaint = (1.0 - smoothstep(roadRange * 0.56, roadRange, range)) * junction;
  let edgeDistance = abs(cross) - (roadHalf - 0.31);
  let distantEdge = stripCoverage(edgeDistance, 0.16, pixelHalf) * distantPaint;
  let distantDash = mix(dash, 0.38, smoothstep(2.0, 10.0, alongPixel));
  let distantStripe = stripCoverage(cross, 0.17, pixelHalf) * distantDash * distantPaint;
  let distantAsphalt = mix(mix(vec3f(0.077, 0.074, 0.071), vec3f(0.49, 0.46, 0.36), distantEdge),
    vec3f(0.74, 0.51, 0.13), distantStripe);
  let roadColor = mix(distantAsphalt * lit, view.horizon.rgb, fog);
  let distant = mix(groundColor, roadColor, stripCoverage(cross, roadHalf, pixelHalf) * roadStrength);
  if (range >= 480.0) { return displayColor(distant); }
  {
    let roadGrain = select(vec4f(0.5), grain, roadTextured);
    // The signed road coordinates reconstruct a narrow strip between grid vertices.
    let shoulder = line(cross, roadHalf + 0.92, roadAA);
    let erodedEdge = (roadGrain.g - 0.5) * 0.30;
    let pavement = line(cross, roadHalf + erodedEdge, roadAA);
    let wear = smoothstep(0.43, 0.68, roadGrain.a * 0.73 + 0.25 * sin(along * 0.19));
    // A pair of worn tracks in each lane. Mottle the edges with the
    // gravel already sampled for asphalt instead of painting solid bands.
    let track = abs(abs(cross) - roadHalf * 0.5) - 0.78;
    let wheel = line(track, 0.32, 0.26) * (0.48 + 0.52 * roadGrain.b);
    let asphalt = vec3f(0.092, 0.089, 0.078) * (0.82 + roadGrain.g * 0.25 + wear * 0.25 + 0.18 * wheel);
    let paintFade = 1.0 - smoothstep(95.0, 540.0, range);
    let wornPaint = smoothstep(0.32, 0.60, roadGrain.r);
    let stripe = line(cross, 0.105, roadAA) * dash * junction * paintFade * wornPaint;
    let edge = line(abs(cross) - (roadHalf - 0.31), 0.075, roadAA) * junction
      * paintFade * (0.57 + 0.43 * wornPaint);
    let markings = mix(mix(asphalt, vec3f(0.49, 0.46, 0.36), edge), vec3f(0.74, 0.51, 0.13), stripe);
    var surfaceColor = markings;
    if (view.surfaceQuality.y > 0.5 && pavement > 0.0) {
      surfaceColor = agedRoad(markings, tone, in.world.xz, along, cross, roadHalf, city, range, pixelHalf, roadGrain.r, wheel);
    }
    tone *= 1.0 - 0.11 * shoulder;
    if (city) {
      let seam = smoothstep(0.01, 0.042, abs(fract(along / 1.65) - 0.5));
      let slab = vec3f(0.28,0.247,0.204) * (0.56 + 0.23 * seam + roadGrain.g * 0.36);
      let walk = line(cross, roadHalf + 1.78, roadAA) * smoothstep(0.35,0.92,in.paving.y);
      let drift = in.paving.w * smoothstep(roadHalf - 2.2, roadHalf + 1.6, abs(cross) + roadGrain.b + sin(along * 0.31));
      tone = mix(tone, mix(mix(tone, slab, walk), surfaceColor, pavement), 1.0 - drift);
    } else {
      tone = mix(tone, surfaceColor, pavement);
    }
  }
  let detailed = mix(tone * lit, view.horizon.rgb, fog);
  return displayColor(mix(detailed, distant, smoothstep(300.0, 480.0, range)));
}
`;
