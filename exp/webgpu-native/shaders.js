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
}
@group(0) @binding(0) var<uniform> view: View;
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
fn shade(base: vec3f, normal: vec3f, world: vec3f) -> vec3f {
  let daylight = view.sun.w;
  let light = 0.20 + 0.40 * daylight + max(0.0, dot(normal, view.sun.xyz)) * daylight * 0.53;
  let range = length(world - view.eye.xyz);
  let fog = 1.0 - exp2(-max(range - 130.0, 0.0) * view.horizon.w);
  return mix(base * light, view.horizon.rgb, fog);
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

export const terrain = camera + /* wgsl */ `
@group(1) @binding(0) var heights: texture_2d_array<u32>;
struct Tile {
  @location(1) origin: vec4f,
}
fn heightAt(uv: vec2i, layer: i32) -> f32 {
  return bitcast<f32>(textureLoad(heights, clamp(uv, vec2i(0), vec2i(16)), layer, 0).x);
}
@vertex fn terrainVertex(@location(0) coord: vec4u, instance: Tile) -> VertexOut {
  let grid = vec2i(coord.xy);
  let layer = i32(instance.origin.w);
  let data = textureLoad(heights, grid, layer, 0);
  let step = instance.origin.z / 16.0;
  let xz = instance.origin.xy + vec2f(grid) * step;
  let y = bitcast<f32>(data.x) - f32(coord.z) * max(9.0, step * 2.0);
  let water = (data.y >> 24u) != 0u;
  let slopes = vec2f(heightAt(grid - vec2i(1, 0), layer) - heightAt(grid + vec2i(1, 0), layer),
    heightAt(grid - vec2i(0, 1), layer) - heightAt(grid + vec2i(0, 1), layer));
  let normal = normalize(vec3f(slopes.x, 2.0 * step, slopes.y));
  let world = vec3f(xz.x, y, xz.y);
  let ripple = cos(dot(xz, vec2f(0.12, -0.13)) + view.eye.w * 1.4) * 0.08;
  let base = rgb(data.y) * select(1.0, 1.12 + ripple, water);
  var out: VertexOut;
  out.position = project(world);
  out.color = shade(base, normal, world);
  return out;
}
`;

const propData = /* wgsl */ `
struct Prop {
  root: vec4f,
  shape: vec4f,
}
@group(1) @binding(0) var<storage, read> props: array<Prop>;
`;

export const propsDraw = camera + propData + /* wgsl */ `
@group(1) @binding(1) var<storage, read> shown: array<u32>;
const corners = array<vec3f, 8>(
  vec3f(-1,0,-1), vec3f(1,0,-1), vec3f(1,0,1), vec3f(-1,0,1),
  vec3f(-1,1,-1), vec3f(1,1,-1), vec3f(1,1,1), vec3f(-1,1,1)
);
const order = array<u32, 36>(
  0,5,1, 0,4,5, 1,6,2, 1,5,6, 2,7,3, 2,6,7, 3,4,0, 3,7,4,
  4,6,5, 4,7,6, 0,1,2, 0,2,3
);
const normals = array<vec3f, 6>(
  vec3f(0,0,-1), vec3f(1,0,0), vec3f(0,0,1), vec3f(-1,0,0), vec3f(0,1,0), vec3f(0,-1,0)
);
@vertex fn propVertex(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> VertexOut {
  let p = props[shown[instance]];
  let pigment = u32(p.shape.w);
  let building = pigment >= 16777216u;
  let corner = order[vertex];
  let point = corners[corner];
  let top = select(1.0, select(0.30 + f32(corner % 3u) * 0.13, 0.93, building), point.y > 0.5);
  let damage = select(0.68 + f32(corner % 3u) * 0.13, 0.55 + f32((corner * 3u) % 4u) * 0.15, building);
  let c = cos(p.shape.z);
  let s = sin(p.shape.z);
  let turn = mat2x2f(vec2f(c,s), vec2f(-s,c));
  let xz = turn * (point.xz * p.shape.xy * top);
  let world = p.root.xyz + vec3f(xz.x, point.y * p.root.w * damage, xz.y);
  let n = normals[vertex / 6u];
  let rxz = turn * n.xz;
  var out: VertexOut;
  out.position = project(world);
  out.color = shade(rgb(pigment) * (0.80 + point.y * 0.20), vec3f(rxz.x, n.y, rxz.y), world);
  return out;
}
`;

export const propsCull = camera + propData + /* wgsl */ `
@group(1) @binding(1) var<storage, read_write> shown: array<u32>;
struct Draw { vertices: u32, instances: atomic<u32>, firstVertex: u32, firstInstance: u32 }
@group(1) @binding(2) var<storage, read_write> draw: Draw;
@compute @workgroup_size(64) fn cull(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u32(view.limits.y)) { return; }
  let p = props[id.x];
  let center = p.root.xyz + vec3f(0, p.root.w * 0.5, 0);
  let rel = center - view.eye.xyz;
  let radius = length(vec3f(p.shape.x, p.root.w * 0.5, p.shape.y));
  let range = length(rel.xz);
  let z = dot(rel, view.forward.xyz);
  let margin = radius * 2.1;
  if (range > view.limits.x + radius || z < -radius
    || abs(dot(rel, view.right.xyz)) > z / view.lens.x + margin
    || abs(dot(rel, view.up.xyz)) > z / view.lens.y + margin
    || radius * view.limits.z < max(z, 1.0) * 0.6) { return; }
  shown[atomicAdd(&draw.instances, 1u)] = id.x;
}
`;

export const sky = camera + /* wgsl */ `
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
  let zenith = mix(vec3f(0.013, 0.022, 0.048), vec3f(0.12, 0.30, 0.52), view.sun.w);
  let base = mix(view.horizon.rgb, zenith, pow(max(dir.y, 0.0), 0.55));
  let towardSun = max(0.0, dot(dir, view.sun.xyz));
  let disc = smoothstep(0.99945, 0.9998, towardSun);
  let glow = pow(towardSun, 16.0) * 0.16;
  return displayColor(base + vec3f(1.0, 0.54, 0.21) * (disc + glow) * view.sun.w);
}
`;
