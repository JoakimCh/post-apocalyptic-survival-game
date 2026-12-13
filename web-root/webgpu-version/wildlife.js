import { worldWorker } from './world-relief.js?v=native-112-handling';
import { BIRD_VIEW_DISTANCE, WIND_DIRECTION, birdPose, gustAt } from '../shared/wildlife.js?v=roadside-28';
import { BIRD_MESH, TUMBLEWEED_MESH } from './prop-meshes.js?v=native-112-handling';

// Tumbleweeds rolling with the wind on open, dry ground near the camera, and vultures circling
// over the thermals, as in the original game (rules in shared/wildlife.js). A worker answers the
// questions about the world; this module moves them each frame and packs one instance each for
// the renderer: position and scale, yaw, pitch, roll and wing fold, and the mesh.
export const WILD_WORDS = 12;
export const WILD_LIMIT = 96;
const WEEDS = 6;
const REACH = 110;
// The weeds roll about the axis across the wind: turned to it, then pitched.
const ROLL_YAW = Math.atan2(WIND_DIRECTION.x, WIND_DIRECTION.z);

export class Wildlife {
  constructor(seed) {
    this.worker = worldWorker('./wildlife-worker.js?v=native-112-handling');
    this.worker.postMessage({ type: 'init', seed });
    this.worker.onmessage = ({ data }) => {
      if (data.type === 'thermals') this.thermals = data.thermals;
      else if (data.type === 'spawn') {
        this.spawning = false;
        this.spots.push(...data.spots);
      }
    };
    this.thermals = [];
    this.spots = [];
    this.spawning = false;
    this.round = 0;
    this.asked = { x: Infinity, z: Infinity };
    this.weeds = [];
    this.data = new Float32Array(WILD_LIMIT * WILD_WORDS);
  }

  // `camera` x and z, `delta` and `time` in seconds, `groundAt(x, z)` (null where unknown).
  // Returns the number of instances packed in `this.data`.
  update(camera, delta, time, groundAt) {
    const { x, z } = camera;
    if (Math.hypot(x - this.asked.x, z - this.asked.z) > 100) {
      this.asked = { x, z };
      this.worker.postMessage({ type: 'thermals', x, z });
    }
    const step = Math.min(delta, 0.1);
    // Weeds that rolled out of reach make room for new ones upwind.
    this.weeds = this.weeds.filter(weed => Math.hypot(weed.x - x, weed.z - z) <= REACH);
    while (this.weeds.length < WEEDS && this.spots.length) {
      const spot = this.spots.shift();
      if (Math.hypot(spot.x - x, spot.z - z) > REACH) continue;
      const y = groundAt(spot.x, spot.z);
      if (y === null) continue;
      this.weeds.push({ ...spot, y: y + spot.size * 0.85, vy: 0, roll: 0 });
    }
    if (this.weeds.length + this.spots.length < WEEDS && !this.spawning) {
      this.spawning = true;
      this.worker.postMessage({ type: 'spawn', x, z, count: WEEDS - this.weeds.length, anywhere: this.round === 0, round: this.round++ });
    }
    let count = 0;
    const put = (px, py, pz, scale, yaw, pitch, roll, flap, mesh) => {
      this.data.set([px, py, pz, scale, yaw, pitch, roll, flap, mesh, 0, 0, 0], count * WILD_WORDS);
      count++;
    };
    for (const weed of this.weeds) {
      // Rolls at a walking pace in a lull and much faster in a gust.
      const speed = weed.speed * (0.8 + 5.5 * gustAt(weed.x, weed.z, time));
      const side = Math.sin(time * 0.7 + weed.wobble) * 0.25;
      weed.x += (WIND_DIRECTION.x - WIND_DIRECTION.z * side) * speed * step;
      weed.z += (WIND_DIRECTION.z + WIND_DIRECTION.x * side) * speed * step;
      // Gravity and a bounce whenever it meets the ground fast enough.
      const ground = (groundAt(weed.x, weed.z) ?? weed.y) + weed.size * 0.85;
      weed.vy -= 9.8 * step;
      weed.y += weed.vy * step;
      if (weed.y < ground) {
        weed.y = ground;
        weed.vy = speed > 2.2 ? (0.9 + 0.5 * Math.abs(Math.sin(time * 3 + weed.wobble))) * Math.min(1, speed / 6) * 2.5 : 0;
      }
      weed.roll -= speed * step / weed.size;
      put(weed.x, weed.y, weed.z, weed.size, ROLL_YAW, weed.roll, 0, 0, TUMBLEWEED_MESH);
    }
    for (const thermal of this.thermals) {
      for (const bird of thermal.birds) {
        if (count >= WILD_LIMIT) break;
        const pose = birdPose(thermal, bird, time);
        if (Math.hypot(pose.x - x, pose.z - z) > BIRD_VIEW_DISTANCE) continue;
        put(pose.x, pose.y, pose.z, bird.size, pose.yaw, pose.pitch, pose.roll, pose.flap, BIRD_MESH);
      }
    }
    return count;
  }

  clear() {
    this.weeds = [];
  }

  dispose() {
    this.worker.terminate();
  }
}
