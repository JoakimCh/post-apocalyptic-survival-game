import { CHUNK_SIZE } from './terrain.js?v=perf-1';

const chunkKey = (x, z) => `${x},${z}`;
const chunkDetail = chunk => chunk.coarseProps ? 2 : chunk.coarse ? 1 : 0;

export class ChunkStream {
  constructor({ radius, detailRadius = Infinity, maxPending = 1, request, add, remove }) {
    this.radius = radius;
    this.detailRadius = detailRadius;
    this.maxPending = maxPending;
    this.request = request;
    this.add = add;
    this.remove = remove;
    this.active = new Map();
    this.activeDetail = new Map();
    this.wanted = new Map();
    // Requests sent to a worker and not yet received, by chunk key and detail level.
    this.pending = new Map();
    this.center = null;
    this.previousRadius = null;
    this.previousDetailRadius = null;
    this.propsRadius = 0;
    this.previousPropsRadius = null;
    this.requests = this.wanted.entries();
    this.rescan = false;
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
    this.rescan = false;

    for (const [key, resource] of this.active) {
      if (this.wanted.has(key)) continue;
      this.remove(resource);
      this.active.delete(key);
      this.activeDetail.delete(key);
    }
  }

  pump() {
    while (this.pending.size < this.maxPending) {
      const next = this.nextRequest();
      if (!next) return;
      const [key, chunk] = next;
      this.pending.set(key, chunkDetail(chunk));
      this.request(chunk);
    }
  }

  nextRequest() {
    for (const entry of this.requests) {
      const [key, chunk] = entry;
      const detail = chunkDetail(chunk);
      if (this.activeDetail.get(key) === detail) continue;
      if (this.pending.has(key)) {
        // A different detail level is still in flight. Look again once it returns.
        if (this.pending.get(key) !== detail) this.rescan = true;
        continue;
      }
      return entry;
    }
    return null;
  }

  receive(chunk) {
    const key = chunkKey(chunk.x, chunk.z);
    const detail = chunkDetail(chunk);
    if (this.pending.get(key) !== detail) return;
    this.pending.delete(key);
    if (this.rescan) {
      this.rescan = false;
      this.requests = this.wanted.entries();
    }
    const target = this.wanted.get(key);
    if (!target || detail !== chunkDetail(target)) {
      this.requests = this.wanted.entries();
      return;
    }
    const previous = this.active.get(key);
    const resource = this.add(chunk);
    if (previous) this.remove(previous);
    this.active.set(key, resource);
    this.activeDetail.set(key, detail);
  }
}
