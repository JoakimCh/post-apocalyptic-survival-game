import { RIBBON_VERTEX_WORDS } from './river-ribbon.js?v=native-99-shortcuts';
import { patternLevels } from './surface-data.js?v=native-99-shortcuts';
import { leafCardPixels } from '../shared/plant-shapes.js?v=roadside-27';
import { FALL_LIMIT, FALL_WORDS } from './water-shaders.js?v=native-99-shortcuts';

// Procedural textures are uploaded once. Keep their CPU-side mip chains
// local to initialization so the render loop only holds GPU handles.
export function createSurfacePattern(device, seed) {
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
  return { surfacePattern, patternSampler };
}

// The original's Large leaves texture with its mipmaps (each level the average of the one above),
// for the leaf cards of nearby leafy plants.
export function leafCardTexture(device) {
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

// Reuse buffers for nearby windows of similar size. Release them when the
// layer disappears or shrinks below half capacity.
export function createLandscapeBuffers(device, makeBuffer, fallBuffer, horizonLayout, surfacePattern) {
  function upload(buffer, data, usage, label) {
    if (!buffer || buffer.size < data.byteLength || buffer.size > data.byteLength * 2) {
      buffer?.destroy();
      buffer = makeBuffer(data.byteLength, usage, label);
    }
    device.queue.writeBuffer(buffer, 0, data);
    return buffer;
  }

  let waterVertexBuffer;
  let waterIndexBuffer;
  let waterIndices = 0;
  let fallCount = 0;
  // The rivers and lakes in reach and their waterfalls (water.js), or nothing to leave the water
  // painted on the terrain.
  function setWater(water) {
    if (!water?.indices.length) {
      waterVertexBuffer?.destroy();
      waterIndexBuffer?.destroy();
      waterVertexBuffer = waterIndexBuffer = null;
      waterIndices = fallCount = 0;
      return;
    }
    waterVertexBuffer = upload(waterVertexBuffer, water.vertices, GPUBufferUsage.VERTEX, 'Water surfaces');
    waterIndexBuffer = upload(waterIndexBuffer, water.indices, GPUBufferUsage.INDEX, 'Water triangles');
    waterIndices = water.indices.length;
    fallCount = Math.min(FALL_LIMIT, water.falls.length / FALL_WORDS);
    if (fallCount) device.queue.writeBuffer(fallBuffer, 0, water.falls, 0, fallCount * FALL_WORDS);
  }
  let riverBuffer;
  let riverVertices = 0;
  function uploadRiver(vertices) {
    if (!vertices.length) return;
    riverBuffer = upload(riverBuffer, vertices, GPUBufferUsage.VERTEX, 'River ribbon');
    riverVertices = vertices.length / RIBBON_VERTEX_WORDS;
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

  return {
    uploadRiver, setWater, uploadHorizon,
    get backdrop() { return backdrop; },
    get waterVertexBuffer() { return waterVertexBuffer; },
    get waterIndexBuffer() { return waterIndexBuffer; },
    get waterIndices() { return waterIndices; },
    get riverBuffer() { return riverBuffer; },
    get riverVertices() { return riverVertices; },
    get fallCount() { return fallCount; },
  };
}
