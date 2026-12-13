import { worldWorker } from './world-relief.js?v=native-112-handling';
// Cells each way from the centre, by Graphics → Horizon detail. Fine (96) costs the tablet about
// 3 FPS where the horizon fills the view, so Normal keeps 72.
export const HORIZON_CELLS = Object.freeze({ normal: 72, fine: 96 });
export const horizonStride = (detail = 'fine') => (HORIZON_CELLS[detail] ?? HORIZON_CELLS.normal) * 2 + 1;
// The finest grid's vertices per side (the most a window holds).
export const HORIZON_STRIDE = horizonStride('fine');
export const LOWLAND_LIFT_START = 0.18;

export function horizonSampleHeight(center, left, right, upland, preserveLowlands) {
  const lifted = 0.55 * Math.max(center, left, right) + 0.15 * (center + left + right);
  if (!preserveLowlands) return lifted;
  // Keep the skyline bias on high slopes. A nearby ridge should not lift a valley floor.
  const slope = Math.max(0, Math.min(1, (upland - LOWLAND_LIFT_START) / 0.52));
  return center + (lifted - center) * slope * slope * (3 - 2 * slope);
}

export function horizonWindowUniforms(window) {
  return [window.left, window.top, window.step, window.stride];
}

export function horizonIndices(stride = HORIZON_STRIDE, heights = null) {
  const indices = new Uint16Array((stride - 1) ** 2 * 6);
  let offset = 0;
  for (let row = 0; row < stride - 1; row++) {
    for (let col = 0; col < stride - 1; col++) {
      const a = row * stride + col;
      const b = a + stride;
      // Connect the closer elevations. Cutting across a peak and a hollow
      // instead makes a long sawtooth crease. Both choices wind upwards.
      // Heights share the worker's four-word texels.
      const flip = heights && Math.abs(heights[4 * a] - heights[4 * (b + 1)]) <
        Math.abs(heights[4 * (a + 1)] - heights[4 * b]);
      indices[offset++] = a;
      indices[offset++] = b;
      indices[offset++] = flip ? b + 1 : a + 1;
      indices[offset++] = flip ? a : a + 1;
      indices[offset++] = flip ? b + 1 : b;
      indices[offset++] = flip ? a + 1 : b + 1;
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

  // `detail`: 'normal' or 'fine' (HORIZON_CELLS).
  update(camera, distance, hasGround, detail = 'fine') {
    if (!distance) {
      this.worker?.terminate();
      this.worker = this.pending = null;
      this.failed = false;
      return null;
    }
    // The window spans 1.15× the distance each way (16 km: 192 m cells fine, 256 m normal).
    const stride = horizonStride(detail);
    const cells = (stride - 1) / 2;
    const step = Math.ceil(distance * 1.152 / cells);
    const anchor = step * 8;
    const half = cells * step;
    const x = Math.round(camera.x / anchor) * anchor;
    const z = Math.round(camera.z / anchor) * anchor;
    const resident = this.resident;
    if (hasGround && !this.failed && !this.pending && (resident?.x !== x || resident?.z !== z || resident.distance !== distance || resident.stride !== stride)) {
      const fail = error => {
        console.warn('Mountain horizon could not be generated', error);
        this.worker?.terminate();
        this.worker = this.pending = null;
        this.failed = true;
      };
      try {
        if (!this.worker) {
          const worker = worldWorker('./horizon-worker.js?v=native-112-handling');
          this.worker = worker;
          worker.onmessage = ({ data }) => {
            if (this.worker !== worker || !this.pending) return;
            this.resident = this.pending;
            this.upload(data.samples, this.resident.stride, data.indices);
            this.pending = null;
          };
          worker.onerror = fail;
        }
        this.pending = { x, z, left: x - half, top: z - half, step, stride, distance, margin: half - distance };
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

// Spend two thirds of the cells on the middle third of a long view.
// The outer third pays for it with double spacing. The extent and vertex
// count are unchanged and both lattices stay aligned as the window moves.
export function horizonOffsets(stride, step, distance) {
  const rim = (stride - 1) / 6;
  return Float64Array.from({ length: stride }, (_, i) => {
    if (distance < 32000) return i * step;
    const outer = Math.min(i, rim) + Math.max(0, i - 5 * rim);
    return (i + 3 * outer) * (step / 2);
  });
}
