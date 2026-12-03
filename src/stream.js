import { CHUNK_SIZE } from './terrain.js?v=switchback-mountain-1';

const chunkKey = (x, z) => `${x},${z}`;
// 0 detailed, 1 coarse, 2 coarse with props, 3 coarse with trees only (for distant stand-ins).
const chunkDetail = chunk => chunk.coarseProps ? 2 : chunk.coarseTrees ? 3 : chunk.coarse ? 1 : 0;

export class ChunkStream {
  constructor({ radius, detailRadius = Infinity, maxPending = 1, prefetch = 0, request, add, remove }) {
    this.radius = radius;
    this.detailRadius = detailRadius;
    this.maxPending = maxPending;
    // Extra rings loaded beyond the draw range, so crossing into a new tile reveals terrain that is already there.
    this.prefetch = prefetch;
    this.request = request;
    this.add = add;
    this.remove = remove;
    this.active = new Map();
    this.activeDetail = new Map();
    this.wanted = new Map();
    // Everything to keep loaded: the wanted tiles first, then the prefetch ring.
    this.queue = new Map();
    // Requests sent to a worker and not yet received, by chunk key and detail level.
    this.pending = new Map();
    this.center = null;
    this.previousRadius = null;
    this.previousDetailRadius = null;
    this.propsRadius = 0;
    this.previousPropsRadius = null;
    this.treesRadius = 0;
    this.previousTreesRadius = null;
    this.requests = this.queue.entries();
    this.rescan = false;
  }

  update(worldX, worldZ) {
    const x = Math.floor(worldX / CHUNK_SIZE);
    const z = Math.floor(worldZ / CHUNK_SIZE);
    const center = chunkKey(x, z);
    if (center === this.center && this.radius === this.previousRadius &&
        this.detailRadius === this.previousDetailRadius && this.propsRadius === this.previousPropsRadius &&
        this.treesRadius === this.previousTreesRadius) return;
    this.center = center;
    this.previousRadius = this.radius;
    this.previousDetailRadius = this.detailRadius;
    this.previousPropsRadius = this.propsRadius;
    this.previousTreesRadius = this.treesRadius;

    const candidates = [];
    const reach = this.radius + this.prefetch;
    for (let dz = -reach; dz <= reach; dz++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const distance = dx ** 2 + dz ** 2;
        // Keep every tile the circular draw range could touch from anywhere in the center tile.
        const gapX = Math.max(0, Math.abs(dx) - 1);
        const gapZ = Math.max(0, Math.abs(dz) - 1);
        const gap = gapX ** 2 + gapZ ** 2;
        if (gap >= reach ** 2 && distance !== 0) continue;
        const chunk = { x: x + dx, z: z + dz, distance };
        if (gap >= this.radius ** 2 && distance !== 0) chunk.prefetch = true;
        if (Math.max(Math.abs(dx), Math.abs(dz)) > this.detailRadius) {
          chunk.coarse = true;
          if (gap < this.propsRadius ** 2) chunk.coarseProps = true;
          else if (gap < this.treesRadius ** 2) chunk.coarseTrees = true;
        }
        candidates.push(chunk);
      }
    }
    // Wanted tiles load before prefetched ones, each nearest first.
    candidates.sort((a, b) => Number(Boolean(a.prefetch)) - Number(Boolean(b.prefetch)) || a.distance - b.distance);
    this.queue = new Map(candidates.map(chunk => [chunkKey(chunk.x, chunk.z), chunk]));
    this.wanted = new Map(candidates.filter(chunk => !chunk.prefetch).map(chunk => [chunkKey(chunk.x, chunk.z), chunk]));
    this.requests = this.queue.entries();
    this.rescan = false;

    for (const [key, resource] of this.active) {
      if (this.queue.has(key)) continue;
      this.remove(resource);
      this.active.delete(key);
      this.activeDetail.delete(key);
    }
  }

  // Wanted tiles that are not on screen yet.
  get missing() {
    let count = 0;
    for (const key of this.wanted.keys()) if (!this.active.has(key)) count++;
    return count;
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
      this.requests = this.queue.entries();
    }
    const target = this.queue.get(key);
    if (!target || detail !== chunkDetail(target)) {
      this.requests = this.queue.entries();
      return;
    }
    const previous = this.active.get(key);
    const resource = this.add(chunk);
    if (previous) this.remove(previous);
    this.active.set(key, resource);
    this.activeDetail.set(key, detail);
  }
}
