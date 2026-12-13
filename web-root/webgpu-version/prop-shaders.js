import { PROP_PAGE_SIZE } from './prop-storage.js?v=native-112-handling';
import { ANGLE_STRIDE, BUSH_MID_BUCKET, DESERT_GAIN, IMPOSTOR_BUCKET, LEAFY_GAIN, PROP_LIMIT, PROP, RUIN_FLAG, SHADOW_BUCKET, TREE_MID_BUCKET, VARIANTS, PROP_BUCKETS } from './prop-meshes.js?v=native-112-handling';
import { VEHICLE, STYLE, SURFACE, SURFACE_BITS } from './prop-record.js?v=native-112-handling';
import { MAX_OPEN } from './building-interiors.js?v=native-112-handling';
import { buildingShading } from './building-shading.js?v=native-112-handling';
import { camera, atlasAddress } from './shader-common.js?v=native-112-handling';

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
const SURFACE_FURNITURE = ${SURFACE.FURNITURE}u;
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
  return (surfaceOf(p) == SURFACE_BOX || surfaceOf(p) == SURFACE_FURNITURE) && ((u32(p.detail.z) >> face) & 1u) != 0u;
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
  @location(6) world: vec3f,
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
  return PropOut(position, color, vec4f(0.0), vec3f(0.0), vec4u(0u), vec4f(0.0), 0.0, vec3f(0.0));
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
  } else if (surface == SURFACE_BOX || surface == SURFACE_FURNITURE) {
    if (u32(p.detail.x) == ${VEHICLE.cabin}u) {
      placed.x *= 1.0 - 0.16 * point.y;
      placed.z *= 1.0 - 0.38 * point.y;
      // Interpolate actual glass coordinates across the two triangles.
      local = placed;
    } else if (u32(p.detail.x) == ${VEHICLE.chassis}u) {
      placed.x *= 0.93 + 0.07 * point.y;
      placed.z *= 0.96 + 0.04 * point.y;
      local = placed;
    }
    // Roll about local z, then pitch about x. Sleepers store track distance in the roll slot.
    let roll = select(0.0, p.detail.w, ((u32(p.detail.x) >> ${SURFACE_BITS}u) & 7u) != ${STYLE.sleepers}u);
    let pitch = select(p.detail.y, 0.0, surface == SURFACE_FURNITURE);
    if (roll != 0.0 || pitch != 0.0) {
      var centred = vec3f(placed.x, placed.y - height * 0.5, placed.z);
      let cr = cos(roll);
      let sr = sin(roll);
      centred = vec3f(centred.x * cr - centred.y * sr, centred.x * sr + centred.y * cr, centred.z);
      normal = vec3f(normal.x * cr - normal.y * sr, normal.x * sr + normal.y * cr, normal.z);
      let c = cos(pitch);
      let s = sin(pitch);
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
  let glow = select(0.0, 2.4 * view.skyZenith.w, surface == ${SURFACE.LAMP}u);
  out.light = vec4f(lit + localLight(world) + vec3f(glow), distanceFog(length(world - view.eye.xyz)));
  out.local = local;
  out.world = world;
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
  if (surface == ${SURFACE.GLASS}u) {
    // Screen-door coverage keeps both sides visible in the opaque depth pass.
    let pixel = vec2u(in.position.xy);
    if (((pixel.x + 3u * pixel.y) & 7u) > 1u) { discard; }
    albedo = mix(albedo, view.skyZenith.rgb, 0.55);
  }
  if (surface == SURFACE_FACADE) {
    albedo = facadeAlbedo(face, in.local, half, code, in.color, rgb(in.tag.w), in.value, u32(in.dims.w), footprint);
  } else if (surface == SURFACE_GABLE) {
    let end = face == 1u || face == 3u;
    let seam = abs(fract(in.local.x * 2.2) - 0.5);
    let rib = 1.0 - smoothstep(0.025, 0.055 + footprint, seam);
    let sheet = 0.87 + 0.17 * hashAt(i32(floor(in.local.x * 2.2 + 0.5)), 0, 179u);
    let roof = rgb(in.tag.z) * mix(sheet - 0.32 * rib, 0.93, smoothstep(0.04, 0.21, footprint));
    albedo = select(roof, in.color * wallTone(style, along, in.local.y, footprint), end);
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
    } else if (code == ${VEHICLE.chassis}u && side) {
      let seam = 1.0 - smoothstep(0.006, 0.013 + footprint, abs(abs(along) - 0.64));
      let trim = 1.0 - smoothstep(0.032, 0.065 + footprint, abs(up - 0.74));
      albedo *= 1.0 - (0.54 * seam + 0.35 * trim) * (1.0 - smoothstep(0.02, 0.09, footprint));
    } else if (code == ${VEHICLE.cabin}u) {
      let u = abs(along / select(half.x, half.y, side));
      let edge = 1.0 - select(0.16, 0.38, side) * up;
      let frame = u > edge - 0.085 || (side && u < 0.049) || up < 0.09 || up > 0.92;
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
    let indoor = (surface == SURFACE_BOX || surface == SURFACE_FURNITURE) && ((u32(in.dims.w) >> face) & 1u) != 0u;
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
    if (surface == SURFACE_FURNITURE) {
      let age = f32(in.tag.z & 3u);
      let finish = in.tag.z >> 3u;
      let grime = smoothstep(0.71 - age * 0.105, 0.85 - age * 0.105, wear.a + wear.g * 0.12);
      var stain = albedo * vec3f(0.58, 0.46, 0.34);
      if (finish == 1u) {
        albedo *= 1.0 + 0.11 * sin(uv.y * 165.0 + wear.g * 13.0) * (1.0 - smoothstep(0.006,0.03,footprint));
      } else if (finish == 2u) {
        albedo *= 0.92 + wear.b * 0.16;
      } else if (finish == 3u) {
        stain = vec3f(0.24,0.069,0.025);
      }
      albedo = mix(albedo, stain, grime * age * 0.48 * fade);
      albedo *= 1.0 + grain * fade * (0.22 + age * 0.5);
    } else {
      albedo *= 1.0 + grain * fade;
    }
    if (!indoor && face < 4u && style >= 1u && style <= 4u) {
      // Old paint flakes along the grain. Earth plaster exposes darker clay as it erodes.
      if (style == 3u || style == 4u) {
        let exposed = smoothstep(0.59, 0.69, wear.a + (wear.g - 0.46) * 0.28);
        let undercoat = select(vec3f(0.20, 0.115, 0.064), vec3f(0.26, 0.14, 0.076), style == 4u);
        albedo = mix(albedo, undercoat * (0.7 + wear.b * 0.5), exposed * fade * 0.58);
      }
    }
  }
  return displayColor(mix(albedo * (in.light.rgb + travelLight(in.world)), view.horizon.rgb, in.light.w));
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
  if (surfaceOf(p) == SURFACE_FURNITURE && (u32(p.detail.y) & 4u) != 0u && (settings & 32u) == 0u) { return; }
  if (u32(p.detail.x) == ${VEHICLE.trim}u && ((settings & 16u) == 0u || range > 80.0)) { return; }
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
