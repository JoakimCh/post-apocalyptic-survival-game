const HALF_CELLS = 72;
export const HORIZON_STRIDE = HALF_CELLS * 2 + 1;

export function horizonWindowUniforms(window) {
  return [window.left, window.top, window.step, HORIZON_STRIDE];
}

export function horizonIndices() {
  const indices = new Uint16Array((HORIZON_STRIDE - 1) ** 2 * 6);
  let offset = 0;
  for (let row = 0; row < HORIZON_STRIDE - 1; row++) {
    for (let col = 0; col < HORIZON_STRIDE - 1; col++) {
      const a = row * HORIZON_STRIDE + col;
      const b = a + HORIZON_STRIDE;
      indices.set([a, b, a + 1, a + 1, b, b + 1], offset);
      offset += 6;
    }
  }
  return indices;
}

export class HorizonStream {
  constructor(seed, upload) {
    this.seed = seed;
    this.upload = upload;
  }

  update(camera, distance, hasGround) {
    if (!distance) {
      this.worker?.terminate();
      this.worker = this.pending = null;
      this.failed = false;
      return null;
    }
    const step = Math.ceil(distance / 62.5);
    const anchor = step * 8;
    const half = HALF_CELLS * step;
    const x = Math.round(camera.x / anchor) * anchor;
    const z = Math.round(camera.z / anchor) * anchor;
    const resident = this.resident;
    if (hasGround && !this.failed && !this.pending && (resident?.x !== x || resident?.z !== z || resident.distance !== distance)) {
      const fail = error => {
        console.warn('Mountain horizon could not be generated', error);
        this.worker?.terminate();
        this.worker = this.pending = null;
        this.failed = true;
      };
      try {
        if (!this.worker) {
          const worker = new Worker(new URL('./horizon-worker.js?v=native-17', import.meta.url), { type: 'module' });
          this.worker = worker;
          worker.onmessage = ({ data }) => {
            this.resident = this.pending;
            this.upload(data.samples);
            this.pending = null;
          };
          worker.onerror = fail;
        }
        this.pending = { x, z, left: x - half, top: z - half, step, distance, margin: half - distance };
        this.worker.postMessage({ ...this.pending, seed: this.seed });
      } catch (error) {
        fail(error);
      }
    }
    // Keep the old window visible during ordinary movement while the next one streams in.
    return resident && Math.abs(camera.x - resident.x) <= resident.margin
      && Math.abs(camera.z - resident.z) <= resident.margin ? resident : null;
  }
}
