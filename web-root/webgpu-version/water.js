import { worldWorker } from './world-relief.js?v=native-112-handling';
// The water layer (Graphics → Water: Detailed): the rivers and lakes within the terrain distance,
// built in water-worker.js and drawn by the renderer as their own surface, with waterfall spray.
export class WaterLayer {
  constructor(seed, renderer) {
    this.worker = worldWorker('./water-worker.js?v=native-112-handling');
    this.worker.onmessage = ({ data }) => renderer.setWater(data);
    this.worker.postMessage({ type: 'init', seed });
    this.asked = null;
  }

  // Asks again only after the camera has moved 64 m or the distance changed; the worker answers
  // only when the set of districts in reach changes.
  update(x, z, distance) {
    const asked = this.asked;
    if (asked && Math.hypot(x - asked.x, z - asked.z) < 64 && asked.distance === distance) return;
    this.asked = { x, z, distance };
    this.worker.postMessage({ type: 'near', x, z, distance });
  }
}
