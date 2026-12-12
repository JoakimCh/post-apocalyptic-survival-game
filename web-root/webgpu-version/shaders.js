import { VEHICLE_START } from './vehicle-meshes.js?v=native-104-fastback';
import { FORM_VERTICES } from './actor-meshes.js?v=native-104-fastback';
import { LOOSE, MARK_LIFE, ROAD } from '../shared/car-effects.js?v=roadside-27';
import { camera } from './shader-common.js?v=native-104-fastback';

// Public shader entry point. Pass families share the camera and packing code.
export { terrain, texturedTerrain, riverRibbonShader } from './terrain-shaders.js?v=native-104-fastback';
export { sky, mountainHorizon } from './sky-shaders.js?v=native-104-fastback';
export { propsDraw, detailedProps, wildlifeDraw, leafyImpostors, grassPatches, contactShadows, propsCull }
  from './prop-shaders.js?v=native-104-fastback';
export { waterSurface, WATER_VERTEX_WORDS, FALL_WORDS, FALL_LIMIT, FALL_PUFFS } from './water-shaders.js?v=native-104-fastback';

export const actorShader = camera + /* wgsl */ `
struct PartVertex { point: vec4f, normal: vec4f }
@group(1) @binding(0) var<storage, read> forms: array<PartVertex>;
@vertex fn actorVertex(@builtin(vertex_index) vertex: u32, @location(0) root: vec4f,
    @location(1) shape: vec4f, @location(2) detail: vec4f) -> VertexOut {
  let vehicle = u32(detail.z) >= ${VEHICLE_START}u;
  let part = forms[select(u32(detail.z) * ${FORM_VERTICES}u, 0u, vehicle) + vertex];
  let scale = vec3f(shape.x, root.w * 0.5, shape.y);
  let c = cos(vec3f(detail.y, shape.z, detail.w));
  let s = sin(vec3f(detail.y, shape.z, detail.w));
  let yaw = mat3x3f(vec3f(c.y, 0, s.y), vec3f(0,1,0), vec3f(-s.y,0,c.y));
  let pitch = mat3x3f(vec3f(1,0,0), vec3f(0,c.x,s.x), vec3f(0,-s.x,c.x));
  let roll = mat3x3f(vec3f(c.z,s.z,0), vec3f(-s.z,c.z,0), vec3f(0,0,1));
  let turn = yaw * pitch * roll;
  var local = part.point.xyz * scale;
  if (vehicle && local.z < -1.85) {
    let crush = detail.x * smoothstep(1.85, 2.2, -local.z) * (0.16 + local.x * 0.13);
    local += vec3f(0.0, crush * 0.42, crush);
  }
  let world = root.xyz + vec3f(0,scale.y,0) + turn * local;
  let n = normalize(turn * (part.normal.xyz / scale));
  let paint = rgb(u32(select(shape.w, part.point.w, vehicle && part.point.w >= 0.0)));
  var color = shade(paint, n, world);
  if (vehicle && part.normal.w > 0.0) {
    // Sky and warm ground reflected across the shoulder crease. Reuse the
    // frame lighting so the metal and glass darken naturally at night.
    let ray = reflect(normalize(world - view.eye.xyz), n);
    let sky = smoothstep(-0.04, 0.37, ray.y);
    let glint = pow(max(dot(ray, view.sun.xyz), 0.0), 32.0);
    color += part.normal.w * (mix(view.groundLight.rgb * 0.035, view.ambient.rgb * 0.28, sky)
      + view.sunLight.rgb * glint * 0.8);
  } else if (!vehicle) {
    color = mix(color, paint, detail.x);
  }
  return VertexOut(project(world), color);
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
