import { GRID, STRIDE } from './tiles.js?v=native-89-lab';
import { horizonStride } from './horizon.js?v=native-89-lab';

// Terrain tiles made on the GPU (terrain lab: Generator → GPU). A compute shader evaluates a
// height function written for the GPU (not the JS one: Joakim, 2026-12-11, "nice enough" will
// do) and packs each tile exactly as the world worker does; the result is read back, so the
// stream, collision and the renderer take it like any worker tile. Bare terrain for now: no
// rivers, roads, towns or plants.
const SAMPLES = STRIDE * STRIDE;
// Per sample: the atlas texel (height bits, colour, normal, 0) and the material texel.
const WORDS = 8;
const MAX_BATCH = 64;
// The finest horizon grid's side (horizon.js HORIZON_STRIDE).
const HORIZON_MAX = 193;
// No street within reach (packRoad with no street).
const NO_ROAD = (4095 | 511 << 23) >>> 0;

const shader = /* wgsl */ `
struct Job { x: f32, z: f32, step: f32, pad: f32 }
@group(0) @binding(0) var<storage, read> jobs: array<Job>;
@group(0) @binding(1) var<storage, read_write> result: array<u32>;
@group(0) @binding(2) var<uniform> seed: vec4u;

fn hash(p: vec2i, salt: u32) -> f32 {
  var h = (bitcast<u32>(p.x) * 0x8da6b343u) ^ (bitcast<u32>(p.y) * 0xd8163841u) ^ ((salt + seed.x) * 0xcb1ab31fu);
  h = (h ^ (h >> 16u)) * 0x7feb352du;
  h = (h ^ (h >> 15u)) * 0x846ca68bu;
  h = h ^ (h >> 16u);
  return f32(h >> 8u) / 16777215.0;
}
fn noise(p: vec2f, salt: u32) -> f32 {
  let i = vec2i(floor(p));
  let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i, salt), hash(i + vec2i(1, 0), salt), u.x),
    mix(hash(i + vec2i(0, 1), salt), hash(i + vec2i(1, 1), salt), u.x), u.y);
}
fn fbm(p: vec2f, octaves: i32, salt: u32) -> f32 {
  var sum = 0.0;
  var amp = 0.5;
  var q = p;
  for (var i = 0; i < octaves; i++) {
    sum += noise(q, salt + u32(i) * 101u) * amp;
    amp *= 0.5;
    q = q * 2.03 + vec2f(17.1, 9.7);
  }
  return sum / (1.0 - amp * 2.0 + 1e-6) ;
}
// Ridged multifractal: sharp crests, each octave weighted by the one before, so the detail
// gathers on the ridges and the valleys stay smooth.
fn ridges(p: vec2f, salt: u32) -> f32 {
  var sum = 0.0;
  var amp = 1.0;
  var weight = 1.0;
  var q = p;
  // Seven octaves: the finest is about 15 m across. Finer ones (nine reached 4 m) were below
  // the finest tiles' 4 m spacing, so each level of detail drew different bumps and popped.
  for (var i = 0; i < 7; i++) {
    var n = 1.0 - abs(noise(q, salt + u32(i) * 37u) * 2.0 - 1.0);
    n = n * n * weight;
    weight = clamp(n * 1.7, 0.0, 1.0);
    sum += n * amp;
    amp *= 0.5;
    q = q * 2.03 + vec2f(3.3, 7.9);
  }
  return sum;
}
struct Ground { height: f32, mountain: f32, moisture: f32 }
fn ground(xz: vec2f) -> Ground {
  let w = xz / 1000.0;
  let warp = vec2f(fbm(w * 0.35, 3, 11u), fbm(w * 0.35 + vec2f(5.2, 1.3), 3, 23u)) - 0.5;
  let q = w + warp * 1.4;
  let mountain = smoothstep(0.30, 0.56, fbm(q * 0.22, 3, 31u));
  let plains = fbm(q * 0.6, 4, 41u);
  let hills = fbm(q * 2.2, 5, 53u);
  let height = 40.0 + plains * 45.0 + hills * 30.0 * (1.0 - mountain) + mountain * ridges(q * 0.9, 61u) * 620.0;
  return Ground(height, mountain, fbm(q * 0.8 + vec2f(9.1, 2.7), 3, 71u));
}
fn packColor(c: vec3f) -> u32 {
  let b = vec3u(round(clamp(c, vec3f(0.0), vec3f(1.0)) * 255.0));
  return b.x | (b.y << 8u) | (b.z << 16u);
}
fn snormBits(v: f32) -> u32 {
  return u32(bitcast<u32>(i32(round(clamp(v, -1.0, 1.0) * 32767.0)))) & 0xffffu;
}

fn writeSample(o: u32, xz: vec2f, d: f32) {
  let g = ground(xz);
  let sx = ground(xz - vec2f(d, 0.0)).height - ground(xz + vec2f(d, 0.0)).height;
  let sz = ground(xz - vec2f(0.0, d)).height - ground(xz + vec2f(0.0, d)).height;
  let n = normalize(vec3f(sx, 2.0 * d, sz));
  let steep = 1.0 - smoothstep(0.66, 0.92, n.y);
  let grain = noise(xz / 37.0, 83u);
  let sand = mix(vec3f(0.70, 0.56, 0.40), vec3f(0.60, 0.46, 0.33), noise(xz / 410.0, 89u)) * (0.94 + 0.12 * grain);
  let rock = mix(vec3f(0.47, 0.45, 0.43), vec3f(0.55, 0.43, 0.36), noise(xz / 900.0, 97u)) * (0.85 + 0.25 * grain);
  let scrub = (1.0 - steep) * smoothstep(0.52, 0.72, g.moisture) * (1.0 - g.mountain * 0.6);
  var color = mix(sand, rock, max(steep, g.mountain * 0.35));
  color = mix(color, vec3f(0.42, 0.44, 0.29), scrub * 0.55);
  let packed = packColor(color);
  result[o] = bitcast<u32>(g.height);
  result[o + 1u] = packed;
  result[o + 2u] = snormBits(n.x) | (snormBits(n.z) << 16u);
  result[o + 3u] = 0u;
  result[o + 4u] = 0u;
  result[o + 5u] = 0u;
  result[o + 6u] = ${NO_ROAD}u;
  result[o + 7u] = packed | (u32(round(scrub * 255.0)) << 24u);
}

@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) lane: u32) {
  let job = jobs[wg.x];
  for (var s = lane; s < ${SAMPLES}u; s += 64u) {
    let col = f32(s % ${STRIDE}u);
    let row = f32(s / ${STRIDE}u);
    writeSample((wg.x * ${SAMPLES}u + s) * ${WORDS}u, vec2f(job.x + col * job.step, job.z + row * job.step), job.step);
  }
}

// The mountain horizon's grid (jobs[0]: left, top, step, stride), one sample per invocation.
@compute @workgroup_size(64)
fn horizon(@builtin(global_invocation_id) id: vec3u) {
  let job = jobs[0];
  let stride = u32(job.pad);
  if (id.x >= stride * stride) { return; }
  let col = f32(id.x % stride);
  let row = f32(id.x / stride);
  writeSample(id.x * ${WORDS}u, vec2f(job.x + col * job.step, job.z + row * job.step), job.step);
}
`;

// The mountain horizon from the GPU terrain, in place of horizon.js's worker (same windows).
export class GpuHorizonStream {
  constructor(gpu, upload) {
    this.gpu = gpu;
    this.upload = upload;
    this.resident = null;
    this.pending = null;
  }

  update(camera, distance, hasGround, detail = 'normal') {
    if (!distance) return null;
    const stride = horizonStride(detail);
    const cells = (stride - 1) / 2;
    const step = Math.ceil(distance * 1.152 / cells);
    const anchor = step * 8;
    const half = cells * step;
    const x = Math.round(camera.x / anchor) * anchor;
    const z = Math.round(camera.z / anchor) * anchor;
    const resident = this.resident;
    if (!this.pending && (resident?.x !== x || resident?.z !== z || resident.distance !== distance || resident.stride !== stride)) {
      const pending = this.pending = { x, z, left: x - half, top: z - half, step, stride, distance, margin: half - distance };
      this.gpu.buildHorizon(pending).then(samples => {
        this.resident = pending;
        this.pending = null;
        this.upload(samples, stride);
      }, error => {
        this.pending = null;
        console.warn('GPU horizon failed', error);
      });
    }
    return resident && Math.abs(camera.x - resident.x) <= resident.margin
      && Math.abs(camera.z - resident.z) <= resident.margin ? resident : null;
  }
}

export function createGpuTerrain(device, seed) {
  const module = device.createShaderModule({ code: shader, label: 'GPU terrain' });
  module.getCompilationInfo?.().then(info => {
    for (const m of info.messages) if (m.type === 'error') console.error(`GPU terrain shader ${m.lineNum}:${m.linePos} ${m.message}`);
  });
  const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'main' } });
  const horizonPipeline = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'horizon' } });
  const bytes = Math.max(MAX_BATCH * SAMPLES, HORIZON_MAX ** 2) * WORDS * 4;
  const jobBuffer = device.createBuffer({ size: MAX_BATCH * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const output = device.createBuffer({ size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const seedBuffer = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(seedBuffer, 0, new Uint32Array([seed >>> 0, 0, 0, 0]));
  const group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
    { binding: 0, resource: { buffer: jobBuffer } }, { binding: 1, resource: { buffer: output } },
    { binding: 2, resource: { buffer: seedBuffer } },
  ] });
  const horizonGroup = device.createBindGroup({ layout: horizonPipeline.getBindGroupLayout(0), entries: [
    { binding: 0, resource: { buffer: jobBuffer } }, { binding: 1, resource: { buffer: output } },
    { binding: 2, resource: { buffer: seedBuffer } },
  ] });
  // Two read-back buffers, so one batch can be computed while the last is read.
  const readers = [0, 1].map(() => ({ buffer: device.createBuffer({ size: bytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), busy: false }));

  // Builds up to MAX_BATCH tiles; resolves with worker-shaped tile messages. Null when both
  // read-back buffers are still busy.
  function build(tiles) {
    const reader = readers.find(r => !r.busy);
    if (!reader || !tiles.length) return null;
    const batch = tiles.slice(0, MAX_BATCH);
    reader.busy = true;
    const started = performance.now();
    const jobs = new Float32Array(batch.length * 4);
    batch.forEach((t, i) => jobs.set([t.x, t.z, t.size / GRID, 0], i * 4));
    device.queue.writeBuffer(jobBuffer, 0, jobs);
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.dispatchWorkgroups(batch.length);
    pass.end();
    const used = batch.length * SAMPLES * WORDS * 4;
    encoder.copyBufferToBuffer(output, 0, reader.buffer, 0, used);
    device.queue.submit([encoder.finish()]);
    return reader.buffer.mapAsync(GPUMapMode.READ, 0, used).then(() => {
      const words = new Uint32Array(reader.buffer.getMappedRange(0, used).slice(0));
      reader.buffer.unmap();
      reader.busy = false;
      const ms = (performance.now() - started) / batch.length;
      return batch.map((t, i) => unpack(t, words.subarray(i * SAMPLES * WORDS, (i + 1) * SAMPLES * WORDS), ms));
    }, error => {
      reader.busy = false;
      throw error;
    });
  }
  // The horizon grid for a window (horizon.js): resolves with its samples in the horizon
  // worker's layout (height, colour, normal, 0 per texel).
  let horizonReader = null;
  async function buildHorizon({ left, top, step, stride }) {
    const count = stride * stride;
    const used = count * WORDS * 4;
    horizonReader ??= device.createBuffer({ size: HORIZON_MAX ** 2 * WORDS * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    // It shares the job and output buffers with the tile batches; the queue keeps each
    // write, dispatch and copy in order, so they cannot mix.
    device.queue.writeBuffer(jobBuffer, 0, new Float32Array([left, top, step, stride]));
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(horizonPipeline);
    pass.setBindGroup(0, horizonGroup);
    pass.dispatchWorkgroups(Math.ceil(count / 64));
    pass.end();
    encoder.copyBufferToBuffer(output, 0, horizonReader, 0, used);
    device.queue.submit([encoder.finish()]);
    await horizonReader.mapAsync(GPUMapMode.READ, 0, used);
    const words = new Uint32Array(horizonReader.getMappedRange(0, used));
    const samples = new Uint32Array(count * 4);
    for (let i = 0; i < count; i++) samples.set(words.subarray(i * WORDS, i * WORDS + 4), i * 4);
    horizonReader.unmap();
    return samples;
  }
  return { build, buildHorizon, maxBatch: MAX_BATCH };
}

const EMPTY = new Float32Array(0);
function unpack(t, words, buildMs) {
  const buffer = new ArrayBuffer(SAMPLES * 8);
  const pixels = new Uint32Array(buffer);
  const heights = new Float32Array(buffer);
  const atlas = new Uint32Array(SAMPLES * 4);
  const material = new Uint32Array(SAMPLES * 4);
  let low = Infinity;
  let high = -Infinity;
  for (let s = 0; s < SAMPLES; s++) {
    const o = s * WORDS;
    pixels[s * 2] = words[o];
    pixels[s * 2 + 1] = words[o + 1];
    atlas.set(words.subarray(o, o + 4), s * 4);
    material.set(words.subarray(o + 4, o + 8), s * 4);
    const y = heights[s * 2];
    low = Math.min(low, y);
    high = Math.max(high, y);
  }
  return { type: 'tile', ...t, buildMs, low, high, buffer, props: EMPTY, farTrees: EMPTY, blockers: EMPTY, footprints: EMPTY, material, atlas };
}
