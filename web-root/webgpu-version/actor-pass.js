import { addVehicleMeshes } from './vehicle-meshes.js?v=native-104-fastback';
import { actorMeshes } from './actor-meshes.js?v=native-104-fastback';
import { cameraBasis } from './camera.js?v=native-104-fastback';
import { RECORD_WORDS, recordCount } from './prop-record.js?v=native-104-fastback';

export async function createActorPass({ device, format, depth, makeBuffer, layout, actorSource, makeFrameGroup, viewWords }) {
  const rings = actorMeshes();
  const parts = addVehicleMeshes(rings);
  const standard = { count: rings.indices.length, first: 0 };
  const actorIndex = makeBuffer(parts.indices.byteLength, GPUBufferUsage.INDEX, 'Actor topology');
  const forms = makeBuffer(parts.vertices.byteLength, GPUBufferUsage.STORAGE, 'Actor profiles');
  device.queue.writeBuffer(actorIndex, 0, parts.indices);
  device.queue.writeBuffer(forms, 0, parts.vertices);
  const actorLayout = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
  ] });
  const actorGroup = device.createBindGroup({ layout: actorLayout, entries: [{ binding: 0, resource: { buffer: forms } }] });
  const pipeline = await device.createRenderPipelineAsync({
    layout: layout(actorLayout), label: 'Animated actors',
    vertex: { module: actorSource, entryPoint: 'actorVertex', buffers: [{
      arrayStride: RECORD_WORDS * 4, stepMode: 'instance',
      attributes: [0, 1, 2].map(i => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' })),
    }] },
    fragment: { module: actorSource, entryPoint: 'litFragment', targets: [{ format }] },
    depthStencil: depth,
  });

  function draw(pass, buffer, count, staging) {
    pass.setPipeline(pipeline);
    pass.setVertexBuffer(0, buffer);
    pass.setBindGroup(1, actorGroup);
    pass.setIndexBuffer(actorIndex, 'uint16');
    // Adjacent instances sharing topology draw together (all four wheels,
    // or the whole run of ordinary actors). No copy or sort per frame.
    let draws = 0;
    for (let i = 0; i < count;) {
      const range = parts.ranges[staging[i*RECORD_WORDS+10]] ?? standard;
      let end = i+1;
      while (end < count && (parts.ranges[staging[end*RECORD_WORDS+10]] ?? standard) === range) end++;
      pass.drawIndexed(range.count, end-i, range.first, 0, i);
      draws++;
      i = end;
    }
    return draws;
  }

  // The queue copies the submitted range synchronously. Reuse the staging
  // array and upload only live records, even after a large party disperses.
  function batch(label) {
    let buffer, staging, count = 0;
    function upload(records) {
      count = recordCount(records);
      if (!count) return;
      if (!staging || records.length > staging.length) {
        buffer?.destroy();
        staging = new Float32Array(2 ** Math.ceil(Math.log2(Math.max(2048, records.length))));
        buffer = makeBuffer(staging.byteLength, GPUBufferUsage.VERTEX, label);
      }
      staging.set(records);
      device.queue.writeBuffer(buffer, 0, staging, 0, records.length);
    }
    function render(pass) {
      return count ? draw(pass, buffer, count, staging) : 0;
    }
    return { upload, render };
  }
  const world = batch('Actor poses');

  // The menu borrows the actor pipeline and mesh buffers. Only allocate a
  // second view on first use, with no terrain pass or recurring frame loop.
  function createPreview(target) {
    const surface = target.getContext('webgpu');
    surface.configure({ device, format, alphaMode: 'premultiplied' });
    const cameraBuffer = makeBuffer(viewWords * 4, GPUBufferUsage.UNIFORM, 'Preview camera');
    const group = makeFrameGroup(cameraBuffer);
    const depthTarget = device.createTexture({ size: [target.width, target.height], format: depth.format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT });
    const pose = batch('Preview pose');
    const view = new Float32Array(viewWords);
    return (records, yaw, elevation, distance, centre) => {
      const basis = cameraBasis(yaw, -elevation);
      view.set(basis.forward.map(v => -v * distance));
      view[1] += centre;
      view.set(basis.right, 4);
      view.set(basis.up, 8);
      view.set(basis.forward, 12);
      view.set([3 * target.height / target.width, 3, 1, 0.1], 16);
      view.set(basis.right.map((v, i) => -0.5 * v - 0.55 * basis.forward[i] + 0.67 * basis.up[i]), 20);
      view.set([0.77, 0.84, 0.95], 56);
      view.set([1.14, 1, 0.85], 60);
      view.set([0.33, 0.28, 0.23], 68);
      device.queue.writeBuffer(cameraBuffer, 0, view);
      pose.upload(records);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: surface.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store',
          clearValue: [0, 0, 0, 0] }],
        depthStencilAttachment: { view: depthTarget.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
      });
      pass.setBindGroup(0, group);
      pose.render(pass);
      pass.end();
      device.queue.submit([encoder.finish()]);
    };
  }

  return { createPreview, setActors: world.upload, drawActors: world.render };
}
