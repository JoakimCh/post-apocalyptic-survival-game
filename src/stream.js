import { CHUNK_SIZE } from './terrain.js?v=landscape-range-1';

const chunkKey = (x, z) => `${x},${z}`;
const chunkDetail = chunk => chunk.coarseProps ? 2 : chunk.coarse ? 1 : 0;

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
    this.propsRadius = 0;
    this.previousPropsRadius = null;
    this.requests = this.wanted.entries();
  }

  update(worldX, worldZ) {
    const x = Math.floor(worldX / CHUNK_SIZE);
    const z = Math.floor(worldZ / CHUNK_SIZE);
    const center = chunkKey(x, z);
    if (center === this.center && this.radius === this.previousRadius &&
        this.detailRadius === this.previousDetailRadius && this.propsRadius === this.previousPropsRadius) return;
    this.center = center;
    this.previousRadius = this.radius;
    this.previousDetailRadius = this.detailRadius;
    this.previousPropsRadius = this.propsRadius;

    const candidates = [];
    for (let dz = -this.radius; dz <= this.radius; dz++) {
      for (let dx = -this.radius; dx <= this.radius; dx++) {
        const distance = dx ** 2 + dz ** 2;
        // Keep every tile the circular draw range could touch from anywhere in the center tile.
        const gapX = Math.max(0, Math.abs(dx) - 1);
        const gapZ = Math.max(0, Math.abs(dz) - 1);
        if (gapX ** 2 + gapZ ** 2 >= this.radius ** 2 && distance !== 0) continue;
        const chunk = { x: x + dx, z: z + dz, distance };
        if (Math.max(Math.abs(dx), Math.abs(dz)) > this.detailRadius) {
          chunk.coarse = true;
          if (gapX ** 2 + gapZ ** 2 < this.propsRadius ** 2) chunk.coarseProps = true;
        }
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
      const detail = chunkDetail(chunk);
      if (this.activeDetail.get(key) === detail) continue;
      this.pending = { key, detail };
      this.request(chunk);
      return;
    }
  }

  receive(chunk) {
    const key = chunkKey(chunk.x, chunk.z);
    const detail = chunkDetail(chunk);
    if (key !== this.pending?.key || detail !== this.pending.detail) return;
    this.pending = null;
    const target = this.wanted.get(key);
    if (!target || detail !== chunkDetail(target)) return;
    const previous = this.active.get(key);
    const resource = this.add(chunk);
    if (previous) this.remove(previous);
    this.active.set(key, resource);
    this.activeDetail.set(key, detail);
  }
}
