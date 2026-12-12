// Injected into headless Chromium by tools/capture.mjs. Headless Chrome loses the WebGPU
// instance when a canvas texture is presented ("A valid external Instance reference no longer
// exists"), so the canvas renders into an offscreen texture instead, and the next submit after
// a request copies that texture back as a PNG data URL: `await window.captureFrame()`.
// The page must run with `gpuFence=on`, which paces frames on the GPU: an unpaced page starves
// the map callback in headless Chrome. Every native build since 2026-12-10 has the fence.
(() => {
  if (!globalThis.GPUCanvasContext) return;
  let requested = null;
  let context = null;
  let canvasId;
  window.captureFrame = (id = 'world') => new Promise(resolve => { requested = resolve; canvasId = id; });
  GPUCanvasContext.prototype.configure = function (configuration) { this.configuration = configuration; this.target = null; };
  GPUCanvasContext.prototype.unconfigure = function () {};
  GPUCanvasContext.prototype.getCurrentTexture = function () {
    const { device, format } = this.configuration;
    const { width, height } = this.canvas;
    if (!this.target || this.target.width !== width || this.target.height !== height) {
      this.target?.destroy();
      this.target = device.createTexture({ size: [width, height], format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING });
    }
    context = this;
    return this.target;
  };
  const submit = GPUQueue.prototype.submit;
  GPUQueue.prototype.submit = function (buffers) {
    const result = submit.call(this, buffers);
    if (!requested || !context?.target || context.canvas.id !== canvasId) return result;
    const resolve = requested;
    requested = null;
    const { device, format } = context.configuration;
    const texture = context.target;
    const textureAlpha = context.configuration.alphaMode === 'premultiplied';
    const { width, height } = texture;
    const bytesPerRow = Math.ceil(width * 4 / 256) * 256;
    const buffer = device.createBuffer({ size: bytesPerRow * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow }, [width, height]);
    submit.call(this, [encoder.finish()]);
    buffer.mapAsync(GPUMapMode.READ).then(() => {
      const source = new Uint8Array(buffer.getMappedRange());
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const draw = canvas.getContext('2d');
      const image = draw.createImageData(width, height);
      const bgra = format.startsWith('bgra');
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const s = y * bytesPerRow + x * 4;
          const o = (y * width + x) * 4;
          image.data[o] = source[s + (bgra ? 2 : 0)];
          image.data[o + 1] = source[s + 1];
          image.data[o + 2] = source[s + (bgra ? 0 : 2)];
          image.data[o + 3] = textureAlpha ? source[s + 3] : 255;
        }
      }
      draw.putImageData(image, 0, 0);
      buffer.destroy();
      resolve(canvas.toDataURL('image/png'));
    }, error => resolve('error:' + error.message));
    return result;
  };
})();
