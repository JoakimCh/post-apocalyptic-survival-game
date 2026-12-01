import { CHUNK_SIZE } from './terrain.js';

const chunkKey = (x, z) => `${x},${z}`;

export class ChunkStream {
  constructor({ radius, request, add, remove }) {
    this.radius = radius;
    this.request = request;
    this.add = add;
    this.remove = remove;
    this.active = new Map();
    this.wanted = new Map();
    this.pending = null;
    this.center = null;
    this.previousRadius = null;
  }

  update(worldX, worldZ) {
    const x = Math.floor(worldX / CHUNK_SIZE);
    const z = Math.floor(worldZ / CHUNK_SIZE);
    const center = chunkKey(x, z);
    if (center === this.center && this.radius === this.previousRadius) return;
    this.center = center;
    this.previousRadius = this.radius;

    const candidates = [];
    for (let dz = -this.radius; dz <= this.radius; dz++) {
      for (let dx = -this.radius; dx <= this.radius; dx++) {
        candidates.push({ x: x + dx, z: z + dz, distance: dx ** 2 + dz ** 2 });
      }
    }
    candidates.sort((a, b) => a.distance - b.distance);
    this.wanted = new Map(candidates.map(chunk => [chunkKey(chunk.x, chunk.z), chunk]));

    for (const [key, resource] of this.active) {
      if (this.wanted.has(key)) continue;
      this.remove(resource);
      this.active.delete(key);
    }
  }

  pump() {
    if (this.pending) return;
    for (const [key, chunk] of this.wanted) {
      if (this.active.has(key)) continue;
      this.pending = key;
      this.request(chunk);
      return;
    }
  }

  receive(chunk) {
    const key = chunkKey(chunk.x, chunk.z);
    if (key !== this.pending) return;
    this.pending = null;
    if (this.wanted.has(key)) this.active.set(key, this.add(chunk));
  }
}
