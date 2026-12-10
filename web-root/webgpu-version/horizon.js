// 96 cells each way from the centre (72 until 2026-12-11): finer distant ridges.
const HALF_CELLS = 96;
export const HORIZON_STRIDE = HALF_CELLS * 2 + 1;
export const LOWLAND_LIFT_START = 0.18;

export function horizonSampleHeight(center, left, right, upland, preserveLowlands) {
  const lifted = 0.55 * Math.max(center, left, right) + 0.15 * (center + left + right);
  if (!preserveLowlands) return lifted;
  // Keep the skyline bias on high slopes. A nearby ridge should not lift a valley floor.
  const slope = Math.max(0, Math.min(1, (upland - LOWLAND_LIFT_START) / 0.52));
  return center + (lifted - center) * slope * slope * (3 - 2 * slope);
}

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
  // `world`: the planned world definition (railway.js), so the worker need not plan it again.
  constructor(seed, upload, preserveLowlands = false, world = null) {
    this.world = world;
    this.preserveLowlands = preserveLowlands;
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
    // The window spans 1.15× the distance each way (16 km: 192 m cells).
    const step = Math.ceil(distance * 1.152 / HALF_CELLS);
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
          const worker = new Worker(new URL('./horizon-worker.js?v=native-85-ui', import.meta.url), { type: 'module' });
          this.worker = worker;
          worker.onmessage = ({ data }) => {
            this.resident = this.pending;
            this.upload(data.samples);
            this.pending = null;
          };
          worker.onerror = fail;
        }
        this.pending = { x, z, left: x - half, top: z - half, step, distance, margin: half - distance };
        this.worker.postMessage({ ...this.pending, seed: this.seed, preserveLowlands: this.preserveLowlands, world: this.world });
        this.world = null;
      } catch (error) {
        fail(error);
      }
    }
    // Keep the old window visible during ordinary movement while the next one streams in.
    return resident && Math.abs(camera.x - resident.x) <= resident.margin
      && Math.abs(camera.z - resident.z) <= resident.margin ? resident : null;
  }
}
