import { CHUNK_SIZE } from './terrain.js?v=rock-relief-1';

const chunkKey = (x, z) => `${x},${z}`;

export class ChunkStream {
  constructor({ radius, detailRadius = Infinity, request, add, remove }) {
    this.radius = radius;
    this.detailRadius = detailRadius;
    this.request = request;
    this.add = add;
    this.remove = remove;
    this.active = new Map();
    this.activeDetail = new Map();
    this.wanted = new Map();
    this.pending = null;
    this.center = null;
    this.previousRadius = null;
    this.previousDetailRadius = null;
    this.requests = this.wanted.entries();
  }

  update(worldX, worldZ) {
    const x = Math.floor(worldX / CHUNK_SIZE);
    const z = Math.floor(worldZ / CHUNK_SIZE);
    const center = chunkKey(x, z);
    if (center === this.center && this.radius === this.previousRadius &&
        this.detailRadius === this.previousDetailRadius) return;
    this.center = center;
    this.previousRadius = this.radius;
    this.previousDetailRadius = this.detailRadius;

    const candidates = [];
    for (let dz = -this.radius; dz <= this.radius; dz++) {
      for (let dx = -this.radius; dx <= this.radius; dx++) {
        const distance = dx ** 2 + dz ** 2;
        // Keep every tile the circular draw range could touch from anywhere in the center tile.
        const gapX = Math.max(0, Math.abs(dx) - 1);
        const gapZ = Math.max(0, Math.abs(dz) - 1);
        if (gapX ** 2 + gapZ ** 2 >= this.radius ** 2 && distance !== 0) continue;
        const chunk = { x: x + dx, z: z + dz, distance };
        if (Math.max(Math.abs(dx), Math.abs(dz)) > this.detailRadius) chunk.coarse = true;
        candidates.push(chunk);
      }
    }
    candidates.sort((a, b) => a.distance - b.distance);
    this.wanted = new Map(candidates.map(chunk => [chunkKey(chunk.x, chunk.z), chunk]));
    this.requests = this.wanted.entries();

    for (const [key, resource] of this.active) {
      if (this.wanted.has(key)) continue;
      this.remove(resource);
      this.active.delete(key);
      this.activeDetail.delete(key);
    }
  }

  pump() {
    if (this.pending) return;
    for (const [key, chunk] of this.requests) {
      if (this.activeDetail.get(key) === Boolean(chunk.coarse)) continue;
      this.pending = { key, coarse: Boolean(chunk.coarse) };
      this.request(chunk);
      return;
    }
  }

  receive(chunk) {
    const key = chunkKey(chunk.x, chunk.z);
    const coarse = Boolean(chunk.coarse);
    if (key !== this.pending?.key || coarse !== this.pending.coarse) return;
    this.pending = null;
    const target = this.wanted.get(key);
    if (!target || Boolean(target.coarse) !== coarse) return;
    const previous = this.active.get(key);
    const resource = this.add(chunk);
    if (previous) this.remove(previous);
    this.active.set(key, resource);
    this.activeDetail.set(key, coarse);
  }
}
