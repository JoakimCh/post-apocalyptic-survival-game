import { actorMeshes } from './actor-meshes.js?v=native-96-watersheds';
import { createRenderTimer } from './render-timer.js?v=native-96-watersheds';
import { createGpuFence } from './gpu-fence.js?v=native-96-watersheds';
import { TerrainSubmission, TERRAIN_INSTANCE_WORDS } from './terrain-submission.js?v=native-96-watersheds';
import { PROP_PAGE_SIZE, PROP_WORDS, ResidentProps, packProps, selectPropTiles } from './prop-storage.js?v=native-96-watersheds';
import { gridGeometry, STRIDE, ATLAS_COLUMNS, BASE_TILES, MAX_TILES, distanceToTile, orderShadedTiles, texturedShadeDistance } from './tiles.js?v=native-96-watersheds';
import { RIBBON_VERTEX_WORDS } from './river-ribbon.js?v=native-96-watersheds';
import { actorShader, FALL_LIMIT, FALL_PUFFS, FALL_WORDS, WATER_VERTEX_WORDS, waterSurface, riverRibbonShader, terrain, texturedTerrain, sky, mountainHorizon, propsDraw, propsCull, detailedProps, contactShadows, carEffectsShader, grassPatches, leafyImpostors, wildlifeDraw } from './shaders.js?v=native-96-watersheds';
import { CONTACT_VERTICES, MARK_SEGMENTS, MARK_VERTEX_WORDS, PUFF_COUNT, PUFF_WORDS } from './car-effects.js?v=native-96-watersheds';
import { patternLevels } from './surface-data.js?v=native-96-watersheds';
import { leafCardPixels } from '../shared/plant-shapes.js?v=roadside-26';
import { WILD_LIMIT, WILD_WORDS } from './wildlife.js?v=native-96-watersheds';
import { DRAW_SLOTS, IMPOSTOR_BUCKET, MESH_VERTEX_WORDS, PROP, PROP_LIMIT, PROP_BUCKETS, SHADOW_BUCKET, bucketKind, propMeshes } from './prop-meshes.js?v=native-96-watersheds';
import { RECORD_WORDS, recordCount } from './prop-record.js?v=native-96-watersheds';
import { MAX_OPEN } from './building-interiors.js?v=native-96-watersheds';
import { skyLight, cloudDrift, cloudLattice, cloudShadow } from './sky-light.js?v=native-96-watersheds';
import { horizonWindowUniforms } from './horizon.js?v=native-96-watersheds';

export const FOCAL = 1 / Math.tan(57 * Math.PI / 360);
const PAGE_BYTES = PROP_PAGE_SIZE * PROP_WORDS * Float32Array.BYTES_PER_ELEMENT;
const INITIAL_RESIDENT_PAGES = 2 * PROP_LIMIT / PROP_PAGE_SIZE;
// Five words for drawIndexedIndirect in slot zero. Other slots use the first four.
const DRAW_BYTES = 20;
// The frame uniform, ending in the centres of up to MAX_OPEN open buildings, two per vec4.
const OPEN_WORDS = 72;
const VIEW_WORDS = OPEN_WORDS + MAX_OPEN * 2;
const FAR_AWAY = 1e9;

export function cameraBasis(yaw, pitch) {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const bank = Math.sin(pitch);
  const level = Math.cos(pitch);
  return { right: [cos, 0, -sin], up: [sin * bank, level, cos * bank],
    forward: [-sin * level, bank, -cos * level] };
}

async function compiled(device, source, label) {
  const shader = device.createShaderModule({ code: source, label });
  const messages = await shader.getCompilationInfo();
  const errors = messages.messages.filter(item => item.type === 'error');
  if (errors.length) throw new Error(errors.map(item => `${label} ${item.lineNum}: ${item.message}`).join('\n'));
  return shader;
}

export async function createRenderer(canvas, seed, onFailure, riverMode = null, profileGpu = false) {
  if (!navigator.gpu) throw new Error('This browser has no WebGPU API.');
  const core = await navigator.gpu.requestAdapter();
  const adapter = core ?? await navigator.gpu.requestAdapter({ featureLevel: 'compatibility' });
  if (!adapter) throw new Error('This browser could not obtain a WebGPU adapter.');
  const timestampQuery = profileGpu && adapter.features.has('timestamp-query');
  const device = await adapter.requestDevice({ requiredFeatures: timestampQuery ? ['timestamp-query'] : [] });
  const renderTimer = timestampQuery ? createRenderTimer(device) : null;
  const gpuFence = createGpuFence(device.queue);
  device.lost.then(({ reason, message }) => {
    if (reason !== 'destroyed') onFailure(message || 'The WebGPU device was lost.');
  });
  device.addEventListener('uncapturederror', event => onFailure(event.error.message));
  const context = canvas.getContext('webgpu');
  if (!context) throw new Error('This browser could not start a WebGPU canvas.');
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'opaque' });

  const makeBuffer = (size, usage, label) => device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST, label });
  const { vertices, indices } = gridGeometry();
  const vertex = makeBuffer(vertices.byteLength, GPUBufferUsage.VERTEX, 'Shared terrain grid');
  const index = makeBuffer(indices.byteLength, GPUBufferUsage.INDEX, 'Terrain topology');
  device.queue.writeBuffer(vertex, 0, vertices);
  device.queue.writeBuffer(index, 0, indices);
  const uniforms = makeBuffer(VIEW_WORDS * 4, GPUBufferUsage.UNIFORM, 'Frame view');
  const tileInstances = makeBuffer(MAX_TILES * 48, GPUBufferUsage.VERTEX, 'Visible tile slots');
  let atlasCapacity = BASE_TILES;
  function makeAtlas(format, label) {
    return device.createTexture({
      size: [STRIDE * ATLAS_COLUMNS, STRIDE * Math.ceil(atlasCapacity / ATLAS_COLUMNS)],
      format, label,
      usage: GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
    });
  }
  let samples = makeAtlas('rgba32uint', 'Packed height, surface and normal atlas');
  let materials = makeAtlas('rgba32uint', 'Near terrain and road coordinates');
  const levels = patternLevels(seed);
  const surfacePattern = device.createTexture({
    size: [levels[0].size, levels[0].size], mipLevelCount: levels.length, format: 'rgba8unorm',
    usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING, label: 'Sand, gravel, rock and scrub',
  });
  levels.forEach(({ size, pixels }, mipLevel) => device.queue.writeTexture({ texture: surfacePattern, mipLevel },
    pixels, { bytesPerRow: size * 4 }, [size, size, 1]));
  const patternSampler = device.createSampler({
    addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear',
  });
  const { meshes, slots: drawSlots, forms: meshForms, vertices: meshVertices, ranges: meshRanges, wild: wildMeshes } = propMeshes();
  const wildVertices = Math.max(...Object.values(wildMeshes));
  const meshBuffer = makeBuffer(meshVertices.byteLength, GPUBufferUsage.VERTEX | GPUBufferUsage.STORAGE, 'Low-poly prop mesh library');
  device.queue.writeBuffer(meshBuffer, 0, meshVertices);
  const meshRangeBuffer = makeBuffer(meshRanges.byteLength, GPUBufferUsage.STORAGE, 'Prop mesh variants');
  device.queue.writeBuffer(meshRangeBuffer, 0, meshRanges);
  // One uniform slot per bucket, picked with a dynamic offset for each mesh draw.
  const MESH_DRAW_STRIDE = 256;
  const meshDraws = makeBuffer(DRAW_SLOTS * MESH_DRAW_STRIDE, GPUBufferUsage.UNIFORM, 'Mesh draw slots');
  const meshDrawData = new Uint32Array(DRAW_SLOTS * MESH_DRAW_STRIDE / 4);
  for (let slot = 0; slot < DRAW_SLOTS; slot++) meshDrawData.set([slot % PROP_BUCKETS, slot], slot * MESH_DRAW_STRIDE / 4);
  device.queue.writeBuffer(meshDraws, 0, meshDrawData);
  const meshLayout = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
    { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
    { binding: 2, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 16 } },
    { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: {} },
    { binding: 4, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
  ] });
  const leafTexture = leafCardTexture(device);
  const meshGroup = device.createBindGroup({ layout: meshLayout, entries: [
    { binding: 0, resource: { buffer: meshBuffer } },
    { binding: 1, resource: { buffer: meshRangeBuffer } },
    { binding: 2, resource: { buffer: meshDraws, size: 16 } },
    { binding: 3, resource: leafTexture.createView() },
    { binding: 4, resource: device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' }) },
  ] });
  // Tumbleweeds and birds, rewritten every frame (wildlife.js).
  const wildBuffer = makeBuffer(WILD_LIMIT * WILD_WORDS * 4, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, 'Wildlife');
  const wildLayout = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
  ] });
  const wildGroup = device.createBindGroup({ layout: wildLayout, entries: [{ binding: 0, resource: { buffer: wildBuffer } }] });
  let wildCount = 0;
  function setWildlife(data, count) {
    wildCount = Math.min(count, WILD_LIMIT);
    if (wildCount) device.queue.writeBuffer(wildBuffer, 0, data, 0, wildCount * WILD_WORDS);
  }
  const propBuffer = makeBuffer(PROP_LIMIT * PROP_WORDS * 4, GPUBufferUsage.STORAGE, 'Props in range');
  const propPages = makeBuffer(PROP_LIMIT * 8, GPUBufferUsage.STORAGE, 'Active prop pages');
  const visible = makeBuffer(PROP_LIMIT * DRAW_SLOTS * 4, GPUBufferUsage.STORAGE, 'Culled prop buckets');
  const args = makeBuffer(DRAW_SLOTS * DRAW_BYTES, GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT, 'Prop indirect draws');
  // Six independent quads. Keep face normals and material tags separate across seams.
  const quadIndices = Uint16Array.from({ length: 36 }, (_, i) =>
    Math.floor(i / 6) * 4 + [0, 1, 2, 0, 3, 1][i % 6]);
  const propIndex = makeBuffer(quadIndices.byteLength, GPUBufferUsage.INDEX, 'Prop faces');
  device.queue.writeBuffer(propIndex, 0, quadIndices);
  const drawTemplate = Uint32Array.from(drawSlots.flatMap(mesh => [mesh.count, 0, mesh.first, 0, 0]));
  device.queue.writeBuffer(args, 0, drawTemplate);
  const masks = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE;
  const lattice = device.createTexture({
    label: 'Cloud lattice', size: [256, 256], format: 'r8unorm',
    usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
  });
  device.queue.writeTexture({ texture: lattice }, cloudLattice(), { bytesPerRow: 256 }, [256, 256]);
  const graphics = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const frameLayout = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: masks, buffer: { type: 'uniform' } },
    { binding: 1, visibility: graphics, texture: { sampleType: 'float' } },
    { binding: 2, visibility: graphics, sampler: { type: 'filtering' } },
  ] });
  const frameGroup = device.createBindGroup({ layout: frameLayout, entries: [
    { binding: 0, resource: { buffer: uniforms } },
    { binding: 1, resource: lattice.createView() },
    { binding: 2, resource: patternSampler },
  ] });
  const depth = { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' };
  const [terrainSource, surfaceSource, skySource, propsSource, cullSource, meshSource, shadowSource] = await Promise.all([
    compiled(device, terrain, 'terrain'), compiled(device, texturedTerrain, 'textured terrain'), compiled(device, sky, 'sky'),
    compiled(device, propsDraw, 'props'), compiled(device, propsCull, 'prop culling'),
    compiled(device, detailedProps, 'prop meshes'), compiled(device, contactShadows, 'contact shadows'),
  ]);
  const [grassSource, impostorSource, wildSource] = await Promise.all([
    compiled(device, grassPatches, 'grass patches'), compiled(device, leafyImpostors, 'leafy impostors'),
    compiled(device, wildlifeDraw, 'wildlife'),
  ]);
  const horizonLayout = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: GPUShaderStage.VERTEX, texture: { sampleType: 'uint' } },
    { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
  ] });
  const terrainLayout = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, texture: { sampleType: 'uint' } }],
  });
  const surfaceLayout = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: GPUShaderStage.VERTEX, texture: { sampleType: 'uint' } },
    { binding: 1, visibility: GPUShaderStage.VERTEX, texture: { sampleType: 'uint' } },
    { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
    { binding: 3, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
  ] });
  let terrainGroup;
  let surfaceGroup;
  function bindAtlas() {
    const heightView = samples.createView();
    terrainGroup = device.createBindGroup({
      layout: terrainLayout, entries: [{ binding: 0, resource: heightView }],
    });
    surfaceGroup = device.createBindGroup({ layout: surfaceLayout, entries: [
      { binding: 0, resource: heightView },
      { binding: 1, resource: materials.createView() },
      { binding: 2, resource: surfacePattern.createView() },
      { binding: 3, resource: patternSampler },
    ] });
  }
  bindAtlas();

  function growAtlas(layer) {
    if (layer < atlasCapacity) return;
    const oldSamples = samples;
    const oldMaterials = materials;
    while (layer >= atlasCapacity) atlasCapacity = Math.min(MAX_TILES, atlasCapacity * 2);
    samples = makeAtlas(oldSamples.format, oldSamples.label);
    materials = makeAtlas(oldMaterials.format, oldMaterials.label);
    const encoder = device.createCommandEncoder();
    const oldSize = [oldSamples.width, oldSamples.height];
    encoder.copyTextureToTexture({ texture: oldSamples }, { texture: samples }, oldSize);
    encoder.copyTextureToTexture({ texture: oldMaterials }, { texture: materials }, oldSize);
    device.queue.submit([encoder.finish()]);
    bindAtlas();
    device.queue.onSubmittedWorkDone().then(() => {
      oldSamples.destroy();
      oldMaterials.destroy();
    });
  }

  function propLayout(compute) {
    const stage = compute ? GPUShaderStage.COMPUTE : GPUShaderStage.VERTEX;
    const entries = [
      { binding: 0, visibility: stage, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: stage, buffer: { type: compute ? 'storage' : 'read-only-storage' } },
    ];
    if (compute) entries.push(
      { binding: 2, visibility: stage, buffer: { type: 'storage' } },
      { binding: 3, visibility: stage, buffer: { type: 'read-only-storage' } },
    );
    else entries.push(
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: {} },
      { binding: 3, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
    );
    return device.createBindGroupLayout({ entries });
  }
  const wearView = surfacePattern.createView();
  function propsGroup(layout, buffers) {
    const entries = buffers.map((buffer, binding) => ({ binding, resource: { buffer } }));
    if (layout === propDrawLayout) entries.push(
      { binding: 2, resource: wearView }, { binding: 3, resource: patternSampler });
    return device.createBindGroup({ layout, entries });
  }
  const propDrawLayout = propLayout(false);
  const propCullLayout = propLayout(true);
  const packedDrawGroup = propsGroup(propDrawLayout, [propBuffer, visible]);
  const packedCullGroup = propsGroup(propCullLayout, [propBuffer, visible, args, propPages]);
  // One indexed draw, with a compact instance per rigid joint. No tile
  // padding, identity lookup or truncation if a pack joins the scene.
  const parts = actorMeshes();
  const actorIndex = makeBuffer(parts.indices.byteLength, GPUBufferUsage.INDEX, 'Actor topology');
  const forms = makeBuffer(parts.vertices.byteLength, GPUBufferUsage.STORAGE, 'Actor profiles');
  device.queue.writeBuffer(actorIndex, 0, parts.indices);
  device.queue.writeBuffer(forms, 0, parts.vertices);
  const actorLayout = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
  ] });
  const actorGroup = device.createBindGroup({ layout: actorLayout, entries: [{ binding: 0, resource: { buffer: forms } }] });
  let actorBuffer, actorCount = 0;
  function setActors(records) {
    actorCount = recordCount(records);
    if (!actorCount) return;
    if (!actorBuffer || records.byteLength > actorBuffer.size) {
      actorBuffer?.destroy();
      actorBuffer = makeBuffer(2 ** Math.ceil(Math.log2(Math.max(8192, records.byteLength))), GPUBufferUsage.VERTEX, 'Actor poses');
    }
    device.queue.writeBuffer(actorBuffer, 0, records);
  }
  let residentDrawGroup;
  let residentCullGroup;
  let residentBuffer;
  const pageLimit = Math.min(MAX_TILES * 2,
    Math.floor(Math.min(device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize) / PAGE_BYTES));
  const residency = new ResidentProps(pageLimit, uploadPropPage, INITIAL_RESIDENT_PAGES);
  let propDataBytes = 0;
  let propPageBytes = 0;

  // The resident buffer starts with room for two full candidate sets and doubles when the
  // page cache needs more; reserving the full page limit up front would hold tens of
  // megabytes on a tablet that usually needs a few.
  function reserveResidentPages(pages) {
    if (residentBuffer && pages * PAGE_BYTES <= residentBuffer.size) return;
    const old = residentBuffer;
    const current = old ? old.size / PAGE_BYTES : 0;
    const capacity = Math.min(pageLimit, Math.max(pages, INITIAL_RESIDENT_PAGES, current * 2));
    residentBuffer = makeBuffer(capacity * PAGE_BYTES,
      GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST, 'Resident prop data');
    if (old) {
      const encoder = device.createCommandEncoder();
      encoder.copyBufferToBuffer(old, 0, residentBuffer, 0, old.size);
      device.queue.submit([encoder.finish()]);
      device.queue.onSubmittedWorkDone().then(() => old.destroy(), () => old.destroy());
    }
    residentDrawGroup = propsGroup(propDrawLayout, [residentBuffer, visible]);
    residentCullGroup = propsGroup(propCullLayout, [residentBuffer, visible, args, propPages]);
  }

  function uploadPropPage(page, data, words) {
    reserveResidentPages(page + 1);
    device.queue.writeBuffer(residentBuffer, page * PAGE_BYTES, data, 0, words);
    propDataBytes += words * Float32Array.BYTES_PER_ELEMENT;
  }
  const layout = (...rest) => device.createPipelineLayout({ bindGroupLayouts: [frameLayout, ...rest] });
  const terrainBuffers = [
    { arrayStride: 4, attributes: [{ shaderLocation: 0, offset: 0, format: 'uint8x4' }] },
    { arrayStride: 48, stepMode: 'instance', attributes: [
      { shaderLocation: 1, offset: 0, format: 'float32x4' },
      { shaderLocation: 2, offset: 16, format: 'float32x4' },
      { shaderLocation: 3, offset: 32, format: 'float32x4' },
    ] },
  ];
  const meshBuffers = [{
    arrayStride: MESH_VERTEX_WORDS * 4, attributes: [
      { shaderLocation: 0, offset: 0, format: 'float32x4' },
      { shaderLocation: 1, offset: 16, format: 'float32x4' },
      { shaderLocation: 2, offset: 32, format: 'float32x4' },
    ],
  }];
  const actorSource = await compiled(device, actorShader, 'Actor profiles');
  const [actorPipeline, terrainPipeline, distantPipeline, surfacePipeline, skyPipeline, propPipeline, cullPipeline, residentCullPipeline, meshPipeline, shadowPipeline, horizonPipeline, grassPipeline, wildPipeline, impostorPipeline] = await Promise.all([
    device.createRenderPipelineAsync({
      layout: layout(actorLayout), label: 'Animated actors',
      vertex: { module: actorSource, entryPoint: 'actorVertex', buffers: [{
        arrayStride: RECORD_WORDS * 4, stepMode: 'instance',
        attributes: [0, 1, 2].map(i => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' })),
      }] },
      fragment: { module: actorSource, entryPoint: 'litFragment', targets: [{ format }] },
      depthStencil: depth,
    }),
    device.createRenderPipelineAsync({
      layout: layout(terrainLayout), label: 'Terrain grid',
      vertex: { module: terrainSource, entryPoint: 'terrainVertex', buffers: terrainBuffers },
      fragment: { module: terrainSource, entryPoint: 'litFragment', targets: [{ format }] },
      depthStencil: depth,
    }),
    device.createRenderPipelineAsync({
      layout: layout(terrainLayout), label: 'Distant textured terrain',
      vertex: { module: terrainSource, entryPoint: 'distantVertex', buffers: terrainBuffers },
      fragment: { module: terrainSource, entryPoint: 'litFragment', targets: [{ format }] },
      depthStencil: depth,
    }),
    device.createRenderPipelineAsync({
      layout: layout(surfaceLayout), label: 'Textured terrain and road strips',
      vertex: { module: surfaceSource, entryPoint: 'surfaceVertex', buffers: terrainBuffers },
      fragment: { module: surfaceSource, entryPoint: 'surfaceFragment', targets: [{ format }] },
      depthStencil: depth,
    }),
    device.createRenderPipelineAsync({
      layout: layout(), label: 'Sky through empty depth',
      vertex: { module: skySource, entryPoint: 'skyVertex' },
      fragment: { module: skySource, entryPoint: 'skyFragment', targets: [{ format }] },
      depthStencil: { ...depth, depthCompare: 'equal', depthWriteEnabled: false },
    }),
    device.createRenderPipelineAsync({
      layout: layout(propDrawLayout), label: 'Indirect prop draw',
      vertex: { module: propsSource, entryPoint: 'propVertex' },
      fragment: { module: propsSource, entryPoint: 'propFragment', targets: [{ format }] },
      depthStencil: depth,
    }),
    device.createComputePipelineAsync({
      layout: layout(propCullLayout), label: 'Prop visibility',
      compute: { module: cullSource, entryPoint: 'cull' },
    }),
    device.createComputePipelineAsync({
      layout: layout(propCullLayout), label: 'Resident prop visibility',
      compute: { module: cullSource, entryPoint: 'cullResident' },
    }),
    device.createRenderPipelineAsync({
      layout: layout(propDrawLayout, meshLayout), label: 'Near props by mesh type',
      vertex: { module: meshSource, entryPoint: 'meshVertex' },
      fragment: { module: meshSource, entryPoint: 'meshFragment', targets: [{ format }] },
      depthStencil: depth,
    }),
    device.createRenderPipelineAsync({
      layout: layout(propDrawLayout, terrainLayout), label: 'Ground contact shadows',
      vertex: { module: shadowSource, entryPoint: 'shadowVertex' },
      fragment: { module: shadowSource, entryPoint: 'shadowFragment', targets: [{ format, blend: {
        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
      } }] },
      depthStencil: { ...depth, depthWriteEnabled: false, depthCompare: 'less-equal' },
    }),
    compiled(device, mountainHorizon, 'mountain horizon').then(module => device.createRenderPipelineAsync({
      layout: layout(horizonLayout), label: 'Mountain horizon',
      vertex: { module, entryPoint: 'horizonVertex' },
      fragment: { module, entryPoint: 'horizonFragment', targets: [{ format }] },
      // Seen only from above: down in a deep valley the lifted mountain mesh can pass over the
      // camera, and its underside then filled the sky with ground colour.
      primitive: { cullMode: 'back' },
      depthStencil: depth,
    })),
    device.createRenderPipelineAsync({
      layout: layout(propDrawLayout, terrainLayout), label: 'Grass patches on the ground',
      vertex: { module: grassSource, entryPoint: 'grassVertex', buffers: meshBuffers },
      fragment: { module: grassSource, entryPoint: 'litFragment', targets: [{ format }] },
      depthStencil: depth,
    }),
    device.createRenderPipelineAsync({
      layout: layout(wildLayout, meshLayout), label: 'Tumbleweeds and birds',
      vertex: { module: wildSource, entryPoint: 'wildVertex' },
      fragment: { module: wildSource, entryPoint: 'litFragment', targets: [{ format }] },
      depthStencil: depth,
    }),
    device.createRenderPipelineAsync({
      layout: layout(propDrawLayout), label: 'Distant leafy plants as cards',
      vertex: { module: impostorSource, entryPoint: 'impostorVertex' },
      fragment: { module: impostorSource, entryPoint: 'impostorFragment', targets: [{ format }] },
      depthStencil: depth,
    }),
  ]);

  const riverPipeline = riverMode && await compiled(device, riverRibbonShader, 'river ribbon')
    .then(module => device.createRenderPipelineAsync({
      layout: layout(), label: 'River ribbon',
      vertex: {
        module, entryPoint: riverMode === 'ribbon' ? 'riverVertex' : 'riverFlatVertex',
        buffers: [{ arrayStride: RIBBON_VERTEX_WORDS * 4, attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x2' },
        ] }],
      },
      fragment: { module, entryPoint: riverMode === 'ribbon' ? 'riverFragment' : 'litFragment', targets: [{ format }] },
      depthStencil: depth,
    }));
  // Rivers and lakes as their own surface, and the waterfalls' spray (Graphics → Water: Detailed).
  const waterModule = await compiled(device, waterSurface, 'water');
  const fallBuffer = makeBuffer(FALL_LIMIT * FALL_WORDS * 4, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, 'Waterfalls');
  const fallLayout = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
  ] });
  const fallGroup = device.createBindGroup({ layout: fallLayout, entries: [{ binding: 0, resource: { buffer: fallBuffer } }] });
  const [waterPipeline, sprayPipeline] = await Promise.all([
    device.createRenderPipelineAsync({
      layout: layout(), label: 'Rivers and lakes',
      vertex: { module: waterModule, entryPoint: 'waterVertex', buffers: [{ arrayStride: WATER_VERTEX_WORDS * 4, attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'float32x4' },
        { shaderLocation: 2, offset: 28, format: 'float32x4' },
      ] }] },
      fragment: { module: waterModule, entryPoint: 'waterFragment', targets: [{ format }] },
      depthStencil: depth,
    }),
    device.createRenderPipelineAsync({
      layout: layout(fallLayout), label: 'Waterfall spray',
      vertex: { module: waterModule, entryPoint: 'sprayVertex' },
      fragment: { module: waterModule, entryPoint: 'sprayFragment', targets: [{ format, blend: {
        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
        alpha: { srcFactor: 'zero', dstFactor: 'one' },
      } }] },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less' },
    }),
  ]);
  // The car's tyre marks, multiplied over the ground, and its dust and smoke, blended over all.
  const effectsModule = await compiled(device, carEffectsShader, 'car effects');
  const [markPipeline, puffPipeline] = await Promise.all([
    device.createRenderPipelineAsync({
      layout: layout(), label: 'Tyre marks',
      vertex: { module: effectsModule, entryPoint: 'markVertex', buffers: [{ arrayStride: MARK_VERTEX_WORDS * 4, attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'float32x3' },
        { shaderLocation: 2, offset: 24, format: 'float32x2' },
      ] }] },
      fragment: { module: effectsModule, entryPoint: 'markFragment', targets: [{ format, blend: {
        color: { srcFactor: 'dst', dstFactor: 'zero' },
        alpha: { srcFactor: 'zero', dstFactor: 'one' },
      } }] },
      depthStencil: { ...depth, depthWriteEnabled: false, depthCompare: 'less-equal', depthBias: -40, depthBiasSlopeScale: -2 },
    }),
    device.createRenderPipelineAsync({
      layout: layout(), label: 'Dust and smoke',
      vertex: { module: effectsModule, entryPoint: 'puffVertex', buffers: [{ arrayStride: PUFF_WORDS * 4, stepMode: 'instance', attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x4' },
        { shaderLocation: 1, offset: 16, format: 'float32x4' },
      ] }] },
      fragment: { module: effectsModule, entryPoint: 'puffFragment', targets: [{ format, blend: {
        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
        alpha: { srcFactor: 'zero', dstFactor: 'one' },
      } }] },
      depthStencil: { ...depth, depthWriteEnabled: false },
    }),
  ]);
  const markBuffer = makeBuffer((MARK_SEGMENTS * 6 + CONTACT_VERTICES) * MARK_VERTEX_WORDS * 4, GPUBufferUsage.VERTEX, 'Tyre marks');
  const puffBuffer = makeBuffer(PUFF_COUNT * PUFF_WORDS * 4, GPUBufferUsage.VERTEX, 'Dust and smoke');
  let markVertices = 0;
  let puffCount = 0;
  let groundContacts;
  function setContacts(batch) {
    groundContacts = batch;
  }
  function uploadContacts(camera, basis) {
    if (!groundContacts?.vertices || !groundContacts.aboveBottom(camera, basis, FOCAL)) return 0;
    const count = groundContacts.vertices;
    const offset = (CONTACT_VERTICES - count) * MARK_VERTEX_WORDS;
    device.queue.writeBuffer(markBuffer, offset * 4, groundContacts.data, offset, count * MARK_VERTEX_WORDS);
    return count;
  }
  function uploadMarks(offsetWords, words) {
    device.queue.writeBuffer(markBuffer, (CONTACT_VERTICES * MARK_VERTEX_WORDS + offsetWords) * 4, words);
  }
  function setCarEffects(marks, puffData, puffs) {
    markVertices = marks;
    puffCount = puffs;
    if (puffs) device.queue.writeBuffer(puffBuffer, 0, puffData, 0, puffs * PUFF_WORDS);
  }
  let waterVertexBuffer;
  let waterIndexBuffer;
  let waterIndices = 0;
  let fallCount = 0;
  // The rivers and lakes in reach and their waterfalls (water.js), or nothing to leave the water
  // painted on the terrain.
  function setWater(water) {
    waterVertexBuffer?.destroy();
    waterIndexBuffer?.destroy();
    waterVertexBuffer = waterIndexBuffer = null;
    waterIndices = 0;
    fallCount = 0;
    if (!water?.indices.length) return;
    waterVertexBuffer = makeBuffer(water.vertices.byteLength, GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, 'Water surfaces');
    device.queue.writeBuffer(waterVertexBuffer, 0, water.vertices);
    waterIndexBuffer = makeBuffer(water.indices.byteLength, GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST, 'Water triangles');
    device.queue.writeBuffer(waterIndexBuffer, 0, water.indices);
    waterIndices = water.indices.length;
    fallCount = Math.min(FALL_LIMIT, water.falls.length / FALL_WORDS);
    if (fallCount) device.queue.writeBuffer(fallBuffer, 0, water.falls, 0, fallCount * FALL_WORDS);
  }
  let riverBuffer;
  let riverVertices = 0;
  function uploadRiver(vertices) {
    if (!vertices.length) return;
    riverBuffer?.destroy();
    riverBuffer = makeBuffer(vertices.byteLength, GPUBufferUsage.VERTEX, 'River ribbon');
    device.queue.writeBuffer(riverBuffer, 0, vertices);
    riverVertices = vertices.length / RIBBON_VERTEX_WORDS;
  }

  const frame = new Float32Array(VIEW_WORDS);
  const terrainSubmission = new TerrainSubmission();
  let terrainInstanceBytes = 0;
  let shadeCache = null;
  const packedProps = new Float32Array(PROP_LIMIT * PROP_WORDS);
  const batches = new Uint32Array(PROP_LIMIT * 2);
  let depthTexture;
  let depthView;
  let propCount = 0;
  let propTypes = 0;
  let propBatchCount = 0;
  let usingResident = false;
  let propStorageMode = 'resident';
  let stagedMode;
  const lastSelection = {};
  const stagedCounts = new Map();
  const candidates = [];
  const distantTrees = [];
  let visibilityStamp;
  let width = 0;
  let height = 0;

  function uploadTile(layer, data, material) {
    if (residency.release(layer) && usingResident) stagedMode = undefined;
    growAtlas(layer);
    const origin = [layer % ATLAS_COLUMNS * STRIDE, Math.floor(layer / ATLAS_COLUMNS) * STRIDE];
    device.queue.writeTexture({ texture: samples, origin }, data,
      { bytesPerRow: STRIDE * 16, rowsPerImage: STRIDE }, [STRIDE, STRIDE, 1]);
    if (material) device.queue.writeTexture({ texture: materials, origin }, material,
      { bytesPerRow: STRIDE * 16, rowsPerImage: STRIDE }, [STRIDE, STRIDE, 1]);
  }

  function resize(scale) {
    const max = device.limits.maxTextureDimension2D;
    const nextWidth = Math.max(2, Math.min(max, Math.round(canvas.clientWidth * scale)));
    const nextHeight = Math.max(2, Math.min(max, Math.round(canvas.clientHeight * scale)));
    if (width === nextWidth && height === nextHeight) return;
    width = canvas.width = nextWidth;
    height = canvas.height = nextHeight;
    depthTexture?.destroy();
    depthTexture = device.createTexture({ size: [width, height], format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT });
    depthView = depthTexture.createView();
  }

  // An open building's records, staged like a tile's. Its ground words are unused: only
  // plants and rocks read the ground, for their contact shadows.
  const openSources = new WeakMap();
  function openSource(building) {
    let source = openSources.get(building);
    if (!source) {
      source = { key: building.key, residentKey: building.key, layer: 0, x: 0, z: 0, size: 1, props: building.props };
      openSources.set(building, source);
    }
    return source;
  }

  // A tile's trees alone (the worker's farTrees), for tiles beyond the object distance.
  const farSources = new WeakMap();
  function farSource(tile) {
    let source = farSources.get(tile);
    if (!source) {
      const key = 'far:' + tile.key;
      source = { key, residentKey: key + ':' + tile.layer, layer: tile.layer, x: tile.x, z: tile.z, size: tile.size, props: tile.farTrees };
      farSources.set(tile, source);
    }
    return source;
  }

  function stageProps(shown, camera, objects, mode, open, treeReach = 0) {
    // Both arrays are replaced when their membership changes. Looking around
    // in place only needs a new cull, even when the camera pitch changes.
    const last = lastSelection;
    if (mode === stagedMode && last.shown === shown && last.open === open
      && last.x === camera.x && last.z === camera.z && last.objects === objects
      && last.treeReach === treeReach) return false;
    last.shown = shown;
    last.open = open;
    last.x = camera.x;
    last.z = camera.z;
    last.objects = objects;
    last.treeReach = treeReach;
    // Open buildings come first: they are the nearest records and must never be cut.
    candidates.length = distantTrees.length = 0;
    let reserved = 0;
    for (const building of open) {
      candidates.push(openSource(building));
      reserved += recordCount(building.props);
    }
    // The plan is nearest first. Preserve that order within each group, with
    // tree-only pages last so they never crowd out nearby objects.
    for (const tile of shown) {
      const near = objects > 0 && tile.props.length && (tile.size <= 256 || objects > 1024);
      const far = treeReach > 0 && tile.farTrees?.length;
      if (!near && !far) continue;
      const distance = distanceToTile(camera.x, camera.z, tile);
      if (near && distance <= objects + 96) candidates.push(tile);
      else if (far && distance <= treeReach + 64) distantTrees.push(farSource(tile));
    }
    for (const source of distantTrees) candidates.push(source);
    const selection = selectPropTiles(candidates, reserved, mode === stagedMode ? stagedCounts : null);
    if (!selection) return false;
    const { selected, count } = selection;
    stagedMode = mode;
    stagedCounts.clear();
    for (const entry of selected) stagedCounts.set(entry.tile, entry.count);
    propCount = count;
    propTypes = 0;
    propBatchCount = 0;
    usingResident = false;
    propStorageMode = mode;
    if (!count) return true;
    if (mode === 'resident') {
      const result = residency.prepare(selected, batches);
      if (result) {
        usingResident = true;
        propTypes = result.types;
        propBatchCount = result.batchCount;
        device.queue.writeBuffer(propPages, 0, batches, 0, propBatchCount * 2);
        propPageBytes += propBatchCount * 8;
        return true;
      }
      propStorageMode = 'packed-fallback';
    }
    let offset = 0;
    for (const { tile, count } of selected) {
      propTypes |= packProps(tile, 0, count, packedProps, offset);
      offset += count * PROP_WORDS;
    }
    device.queue.writeBuffer(propBuffer, 0, packedProps, 0, offset);
    propDataBytes += offset * Float32Array.BYTES_PER_ELEMENT;
    return true;
  }

  let backdrop;
  // `stride`: vertices per side of this window (Graphics → Horizon detail).
  function uploadHorizon(samples, stride, indices) {
    if (backdrop?.stride !== stride) {
      backdrop?.texture.destroy();
      backdrop?.index.destroy();
      backdrop = null;
      const texture = device.createTexture({
        size: [stride, stride], format: 'rgba32uint',
        usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING, label: 'Mountain heights, palette and normals',
      });
      const index = makeBuffer(indices.byteLength, GPUBufferUsage.INDEX, 'Mountain topology');
      const group = device.createBindGroup({
        layout: horizonLayout, entries: [
          { binding: 0, resource: texture.createView() },
          { binding: 1, resource: surfacePattern.createView() },
        ],
      });
      backdrop = { texture, index, group, count: indices.length, stride };
    }
    device.queue.writeBuffer(backdrop.index, 0, indices);
    device.queue.writeTexture({ texture: backdrop.texture }, samples,
      { bytesPerRow: stride * 16 }, [stride, stride, 1]);
  }

  // The culler writes fresh counts into args. Record the stable draw sequence once,
  // rebuilding when the selection of pipelines, resident buffer or atlas changes.
  let lastBundle;
  function propBundle(drawGroup, detailed, cast, grass) {
    if (lastBundle && lastBundle.drawGroup === drawGroup && lastBundle.terrainGroup === terrainGroup
      && lastBundle.types === propTypes && lastBundle.detailed === detailed
      && lastBundle.cast === cast && lastBundle.grass === grass) return lastBundle;
    const bundle = device.createRenderBundleEncoder({
      colorFormats: [format], depthStencilFormat: depth.format, label: 'World props',
    });
    bundle.setBindGroup(0, frameGroup);
    bundle.setBindGroup(1, drawGroup);
    let propDraws = 0;
    if (cast) {
      bundle.setPipeline(shadowPipeline);
      bundle.setBindGroup(2, terrainGroup);
      bundle.drawIndirect(args, SHADOW_BUCKET * DRAW_BYTES);
      propDraws++;
    }
    bundle.setPipeline(propPipeline);
    bundle.setIndexBuffer(propIndex, 'uint16');
    bundle.drawIndexedIndirect(args, 0);
    propDraws++;
    if (detailed) {
      bundle.setPipeline(meshPipeline);
      for (let bucket = 1; bucket < IMPOSTOR_BUCKET; bucket++) {
        if (bucket === PROP.GRASS || (propTypes & (1 << bucketKind(bucket))) === 0) continue;
        for (let form = 0; form < (meshForms[bucket] ?? 1); form++) {
          const slot = form * PROP_BUCKETS + bucket;
          bundle.setBindGroup(2, meshGroup, [slot * MESH_DRAW_STRIDE]);
          bundle.drawIndirect(args, slot * DRAW_BYTES);
          propDraws++;
        }
      }
      if (propTypes & (1 << PROP.TREE | 1 << PROP.BUSH)) {
        bundle.setPipeline(impostorPipeline);
        bundle.drawIndirect(args, IMPOSTOR_BUCKET * DRAW_BYTES);
        propDraws++;
      }
    }
    if (grass) {
      bundle.setPipeline(grassPipeline);
      bundle.setVertexBuffer(0, meshBuffer);
      bundle.setBindGroup(2, terrainGroup);
      bundle.drawIndirect(args, PROP.GRASS * DRAW_BYTES);
      propDraws++;
    }
    lastBundle = { drawGroup, terrainGroup, types: propTypes, detailed, cast, grass,
      commands: [bundle.finish()], draws: propDraws };
    return lastBundle;
  }

  function render(camera, options, plan, seconds, mountainWindow, transitions, timingToken, waitForGpu = false, open = []) {
    const started = performance.now();
    resize(options.scale);
    // Distant trees: how far trees reach beyond the object distance ('edge': the terrain's).
    const treeReach = options.treeDistance === 'edge' ? options.distance : Number(options.treeDistance ?? 0);
    const aspect = width / height;
    const basis = cameraBasis(camera.yaw, camera.pitch);
    const contacts = uploadContacts(camera, basis);
    const light = skyLight(seed, options.hour, options.weather);
    const far = options.distance + 1100;
    frame.set([camera.x, camera.y, camera.z, seconds], 0);
    frame.set(basis.right, 4);
    frame.set(basis.up, 8);
    frame.set(basis.forward, 12);
    frame[15] = treeReach;
    frame.set([FOCAL / aspect, FOCAL, far / (far - 0.35), 0.35 * far / (far - 0.35)], 16);
    // The sun, sky and lights of the hour and weather (sky-light.js, after the original's sky).
    frame.set([...light.direction, light.daylight], 20);
    frame.set([...light.horizon, 0.00029], 24);
    const propStarted = performance.now();
    const changed = stageProps(plan.shown, camera, options.objects, options.propStorage, open, treeReach);
    const propPreparationMs = performance.now() - propStarted;
    const detailed = options.props === 'detailed';
    const shadows = options.shadows === 'on';
    // Tree leaves: big leaves from 30 px on screen, only close up (80 px), or solid crowns.
    const leafMode = { big: 0, close: 1, solid: 2 }[options.leaves] ?? 0;
    const propSettings = Number(detailed) | Number(shadows) << 1 | leafMode << 2;
    frame.set([options.objects, propCount, FOCAL * height * 0.5, propSettings], 28);
    const propDetail = detailed ? options.propDetail : 0;
    const hasHorizon = Boolean(backdrop && mountainWindow && options.horizon);
    frame.set([options.groundTexture, propDetail, options.distance, mountainWindow?.distance ?? 0], 32);
    if (hasHorizon) frame.set(horizonWindowUniforms(mountainWindow), 36);
    frame[40] = options.roadDetail;
    frame[41] = options.roads === 'simple' ? 0 : 1;
    // Grass: how far it reaches (0 for none) and the share of its tufts that are drawn.
    const grassDistance = options.grass === 'off' ? 0 : Number(options.grassDistance ?? 60);
    frame[42] = grassDistance;
    frame[43] = options.grass === 'sparse' ? 0.5 : 1;
    // Clouds drift with the hour and the camera, as in the original.
    const driftX = cloudDrift(options.hour, camera.x, 0.041);
    const driftZ = cloudDrift(options.hour, camera.z, 0.023);
    frame.set([...light.zenith, light.night], 44);
    frame.set([...light.cloudLight, driftX], 48);
    frame.set([...light.clouds, driftZ], 52);
    frame.set([...light.ambient, light.twilight], 56);
    const [shadowX, shadowZ, strength] = cloudShadow(light, options.hour);
    frame.set([...light.sun, shadowX], 60);
    frame.set([...light.moon, shadowZ], 64);
    frame.set([...light.ground, strength], 68);
    // The culling pass skips the closed shells of open buildings.
    frame.fill(FAR_AWAY, OPEN_WORDS);
    open.forEach((building, i) => frame.set([building.x, building.z], OPEN_WORDS + i * 2));
    device.queue.writeBuffer(uniforms, 0, frame);

    const terrainStarted = performance.now();
    terrainSubmission.updateTopology(plan.shown);
    const afterTopology = performance.now();
    const inView = terrainSubmission.visibleAt(camera, basis, aspect / FOCAL, 1 / FOCAL, options.distance);
    const afterVisibility = performance.now();
    const textured = options.surface === 'textured';
    const shadeLimit = texturedShadeDistance(options.roadDetail, options.groundTexture);
    let shading = shadeCache;
    if (!textured) shading = { ordered: inView, near: inView.length, far: 0 };
    else if (!shading || shading.tiles !== inView || shading.limit !== shadeLimit) {
      const split = orderShadedTiles(inView, camera.x, camera.z, shadeLimit);
      shading = shadeCache = { tiles: inView, limit: shadeLimit, ...split };
    }
    terrainSubmission.stageEdges(shading.ordered);
    const afterEdges = performance.now();
    if (terrainSubmission.pack(shading.ordered, transitions) && shading.ordered.length) {
      const words = shading.ordered.length * TERRAIN_INSTANCE_WORDS;
      device.queue.writeBuffer(tileInstances, 0, terrainSubmission.data, 0, words);
      terrainInstanceBytes += words * Float32Array.BYTES_PER_ELEMENT;
    }
    const afterTerrain = performance.now();
    const terrainPreparationMs = afterTerrain - terrainStarted;
    const terrainEdgeMs = afterTopology - terrainStarted + afterEdges - afterVisibility;
    const terrainVisibilityMs = afterVisibility - afterTopology;
    const terrainInstancesMs = afterTerrain - afterEdges;
    const encoder = device.createCommandEncoder();
    const nextVisibility = [camera.x, camera.y, camera.z, camera.yaw, camera.pitch,
      width, height, options.objects, propSettings, propDetail, grassDistance, treeReach].join('/');
    if (propCount && (changed || nextVisibility !== visibilityStamp)) {
      visibilityStamp = nextVisibility;
      device.queue.writeBuffer(args, 0, drawTemplate);
      const compute = encoder.beginComputePass();
      compute.setPipeline(usingResident ? residentCullPipeline : cullPipeline);
      compute.setBindGroup(0, frameGroup);
      compute.setBindGroup(1, usingResident ? residentCullGroup : packedCullGroup);
      compute.dispatchWorkgroups(usingResident ? propBatchCount : Math.ceil(propCount / PROP_PAGE_SIZE));
      compute.end();
    }

    const timestampWrites = renderTimer?.sample(timingToken);
    const pass = encoder.beginRenderPass({
      timestampWrites,
      colorAttachments: [{
        view: context.getCurrentTexture().createView(), clearValue: { r: 0, g: 0, b: 0, a: 1 },
        loadOp: 'clear', storeOp: 'store',
      }],
      depthStencilAttachment: { view: depthView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    });
    pass.setBindGroup(0, frameGroup);
    // Keep foreground depth precision and assign the silhouettes their own band behind it.
    if (hasHorizon) pass.setViewport(0, 0, width, height, 0, 0.998);
    if (shading.ordered.length) {
      pass.setVertexBuffer(0, vertex);
      pass.setVertexBuffer(1, tileInstances);
      pass.setIndexBuffer(index, 'uint16');
      if (shading.far) {
        pass.setPipeline(distantPipeline);
        pass.setBindGroup(1, terrainGroup);
        pass.drawIndexed(indices.length, shading.far, 0, 0, shading.near);
      }
      if (shading.near) {
        pass.setPipeline(textured ? surfacePipeline : terrainPipeline);
        pass.setBindGroup(1, textured ? surfaceGroup : terrainGroup);
        pass.drawIndexed(indices.length, shading.near);
      }
    }
    if (waterIndices) {
      pass.setPipeline(waterPipeline);
      pass.setVertexBuffer(0, waterVertexBuffer);
      pass.setIndexBuffer(waterIndexBuffer, 'uint32');
      pass.drawIndexed(waterIndices);
    }
    if (riverVertices) {
      pass.setPipeline(riverPipeline);
      pass.setVertexBuffer(0, riverBuffer);
      pass.draw(riverVertices);
    }
    if (markVertices || contacts) {
      pass.setPipeline(markPipeline);
      pass.setVertexBuffer(0, markBuffer);
      pass.draw(markVertices + contacts, 1, CONTACT_VERTICES - contacts);
    }
    let propDraws = 0;
    if (propCount) {
      const drawGroup = usingResident ? residentDrawGroup : packedDrawGroup;
      const batch = propBundle(drawGroup, detailed, shadows && inView.length > 0,
        grassDistance > 0 && Boolean(propTypes & (1 << PROP.GRASS)) && inView.length > 0);
      pass.executeBundles(batch.commands);
      // Executing a bundle clears the pass bindings, including the common frame.
      pass.setBindGroup(0, frameGroup);
      propDraws += batch.draws;
    }
    if (wildCount) {
      pass.setPipeline(wildPipeline);
      pass.setBindGroup(1, wildGroup);
      pass.setBindGroup(2, meshGroup, [0]);
      pass.draw(wildVertices, wildCount);
      propDraws++;
    }
    if (actorCount) {
      pass.setPipeline(actorPipeline);
      pass.setVertexBuffer(0, actorBuffer);
      pass.setBindGroup(1, actorGroup);
      pass.setIndexBuffer(actorIndex, 'uint16');
      pass.drawIndexed(parts.indices.length, actorCount);
      propDraws++;
    }
    if (hasHorizon) {
      pass.setViewport(0, 0, width, height, 0, 1);
      pass.setPipeline(horizonPipeline);
      pass.setBindGroup(1, backdrop.group);
      pass.setIndexBuffer(backdrop.index, 'uint16');
      pass.drawIndexed(backdrop.count);
    }
    pass.setPipeline(skyPipeline);
    pass.draw(3);
    if (fallCount) {
      pass.setPipeline(sprayPipeline);
      pass.setBindGroup(1, fallGroup);
      pass.draw(6, fallCount * FALL_PUFFS);
    }
    if (puffCount) {
      pass.setPipeline(puffPipeline);
      pass.setVertexBuffer(0, puffBuffer);
      pass.draw(6, puffCount);
    }
    pass.end();
    if (timestampWrites) renderTimer.resolve(encoder);
    device.queue.submit([encoder.finish()]);
    if (timestampWrites) renderTimer.submitted(timingToken);
    const gpuWait = waitForGpu ? gpuFence.wait() : null;
    return { gpuRenderSample: renderTimer?.take(), gpuWait, submitMs: performance.now() - started, tiles: inView.length, width, height,
      propCandidates: propCount, propPreparationMs, terrainPreparationMs, terrainEdgeMs, terrainVisibilityMs, terrainInstancesMs,
      terrainInstanceBytes, terrainEdgeCacheRebuilds: terrainSubmission.edgeCacheRebuilds, propStorageMode, propDataBytes, propPageBytes, drawCommands: 1 + Number(shading.near > 0) + Number(shading.far > 0) + propDraws + Number(hasHorizon) + Number(riverVertices > 0) + Number(waterIndices > 0) + Number(fallCount > 0) + Number(markVertices + contacts > 0) + Number(puffCount > 0) };
  }

  return { uploadTile, uploadHorizon, uploadRiver, setWater, render, setActors, setWildlife, uploadMarks, setContacts, setCarEffects, timestampQuery, adapterMode: core ? 'core adapter' : 'compatibility adapter',
    gpuFenceReason: () => gpuFence.reason, timestampError: () => renderTimer?.failure ?? null,
    dispose: () => device.destroy() };
}

// The original's Large leaves texture with its mipmaps (each level the average of the one above),
// for the leaf cards of nearby leafy plants.
function leafCardTexture(device) {
  const { size, data } = leafCardPixels('large');
  const levels = Math.log2(size) + 1;
  const texture = device.createTexture({ size: [size, size], format: 'rgba8unorm', mipLevelCount: levels,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, label: 'Leaf cards' });
  let level = data;
  for (let mip = 0, width = size; mip < levels; mip++, width >>= 1) {
    device.queue.writeTexture({ texture, mipLevel: mip }, level, { bytesPerRow: width * 4 }, [width, width]);
    if (width === 1) break;
    const half = width >> 1;
    const next = new Uint8Array(half * half * 4);
    for (let y = 0; y < half; y++) {
      for (let x = 0; x < half; x++) {
        for (let k = 0; k < 4; k++) {
          const at = (dx, dy) => level[((2 * y + dy) * width + 2 * x + dx) * 4 + k];
          next[(y * half + x) * 4 + k] = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1) + 2) >> 2;
        }
      }
    }
    level = next;
  }
  return texture;
}
