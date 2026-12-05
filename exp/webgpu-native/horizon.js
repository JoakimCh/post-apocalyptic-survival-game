export const HORIZON_DISTANCE = 16000;
export const HORIZON_STEP = 256;
const ANCHOR_STEP = 2048;
const HALF_WIDTH = 18432;
export const HORIZON_STRIDE = HALF_WIDTH * 2 / HORIZON_STEP + 1;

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

  update(camera, enabled, hasGround) {
    if (!enabled) {
      this.worker?.terminate();
      this.worker = this.pending = null;
      this.failed = false;
      return null;
    }
    const x = Math.round(camera.x / ANCHOR_STEP) * ANCHOR_STEP;
    const z = Math.round(camera.z / ANCHOR_STEP) * ANCHOR_STEP;
    const resident = this.resident;
    if (hasGround && !this.failed && !this.pending && (resident?.x !== x || resident?.z !== z)) {
      const fail = error => {
        console.warn('Mountain horizon could not be generated', error);
        this.worker?.terminate();
        this.worker = this.pending = null;
        this.failed = true;
      };
      try {
        if (!this.worker) {
          const worker = new Worker(new URL('./horizon-worker.js?v=native-7', import.meta.url), { type: 'module' });
          this.worker = worker;
          worker.onmessage = ({ data }) => {
            this.resident = { x: data.x, z: data.z, left: data.left, top: data.top };
            this.upload(data.heights);
            this.pending = null;
          };
          worker.onerror = fail;
        }
        this.pending = { x, z };
        this.worker.postMessage({ x, z, left: x - HALF_WIDTH, top: z - HALF_WIDTH, seed: this.seed });
      } catch (error) {
        fail(error);
      }
    }
    // Keep the old window visible during ordinary movement while the next one streams in.
    const margin = HALF_WIDTH - HORIZON_DISTANCE;
    return resident && Math.abs(camera.x - resident.x) <= margin
      && Math.abs(camera.z - resident.z) <= margin ? resident : null;
  }
}
