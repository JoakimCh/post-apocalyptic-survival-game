import { distanceToTile, makePlan, MAX_TILES, ROOT, sampleHeight } from './tiles.js?v=native-1';

export class TerrainStream {
  constructor(renderer, seed, onFailure, workers = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))) {
    this.renderer = renderer;
    this.available = new Map();
    this.pending = new Set();
    this.errors = new Map();
    this.free = Array.from({ length: MAX_TILES }, (_, i) => MAX_TILES - i - 1);
    this.plan = { shown: [], requested: new Map(), gaps: 1, refinements: 0 };
    this.dirty = true;
    this.tick = 0;
    this.inbox = [];
    this.workers = Array.from({ length: workers }, () => {
      const worker = new Worker(new URL('./world-worker.js?v=native-1', import.meta.url), { type: 'module' });
      const slot = { worker, key: null, ready: false };
      worker.onmessage = ({ data }) => {
        if (data.type === 'ready') {
          slot.ready = true;
          slot.metadata = data;
          return;
        }
        this.pending.delete(slot.key);
        slot.key = null;
        if (data.type === 'tile') {
          this.inbox.push(data);
          this.dirty = true;
        } else {
          const errors = (this.errors.get(data.key) ?? 0) + 1;
          this.errors.set(data.key, errors);
          if (errors === 2) onFailure(`Terrain tile failed: ${data.message}`);
          this.dirty = true;
        }
      };
      worker.onerror = event => {
        slot.ready = false;
        this.pending.delete(slot.key);
        onFailure(event.message || 'A terrain worker stopped.');
        worker.terminate();
      };
      worker.postMessage({ type: 'init', seed });
      return slot;
    });
  }

  get metadata() { return this.workers.find(slot => slot.metadata)?.metadata; }

  store(data, view) {
    if (!this.plan.requested.has(data.key) || this.available.has(data.key)) return;
    if (!this.free.length) {
      // Protect drawn tiles and any ancestors that can cover refinement or a camera reversal.
      const protectedKeys = this.protectedKeys;
      let candidate;
      let score = -Infinity;
      for (const item of this.available.values()) {
        if (protectedKeys.has(item.key)) continue;
        const age = this.tick - item.used;
        const value = age + distanceToTile(view.x, view.z, item);
        if (value > score) {
          score = value;
          candidate = item;
        }
      }
      if (!candidate) return;
      this.available.delete(candidate.key);
      this.free.push(candidate.layer);
    }
    const layer = this.free.pop();
    this.renderer.uploadTile(layer, data.buffer);
    this.available.set(data.key, {
      ...data, layer, heights: new Float32Array(data.buffer), used: this.tick,
    });
  }

  update(view, distance, quality) {
    const stamp = [Math.floor(view.x / 16), Math.floor(view.z / 16),
      Math.round(view.fx * 8), Math.round(view.fz * 8), distance, quality].join('/');
    if (this.stamp !== stamp || this.dirty) {
      this.stamp = stamp;
      this.tick++;
      this.protectedKeys = new Set();
      for (const t of this.plan.shown) {
        for (let size = t.size; size <= ROOT; size *= 2) {
          const x = Math.floor(t.x / size) * size;
          const z = Math.floor(t.z / size) * size;
          this.protectedKeys.add(`${size}/${x}/${z}`);
        }
      }
      // Treat completed siblings as one refinement. Do not evict a sibling while its partner arrives.
      for (const entry of this.plan.requested.values()) {
        if (entry.size === ROOT) continue;
        const size = entry.size;
        const x = Math.floor(entry.x / (size * 2)) * (size * 2);
        const z = Math.floor(entry.z / (size * 2)) * (size * 2);
        for (const dx of [0, size]) for (const dz of [0, size]) {
          this.protectedKeys.add(`${size}/${x + dx}/${z + dz}`);
        }
      }
      // Keep uploads bounded so a batch of worker completions cannot swamp a frame.
      for (const result of this.inbox.splice(0, 3)) this.store(result, view);
      this.plan = makePlan(view, distance, quality, this.available);
      for (const item of this.plan.shown) item.used = this.tick;
      this.queue = [...this.plan.requested.values()].sort((a, b) => a.priority - b.priority);
      this.dirty = this.inbox.length > 0;
    }
    for (const slot of this.workers) {
      if (!slot.ready || slot.key !== null) continue;
      const next = this.queue?.find(t => !this.pending.has(t.key) && (this.errors.get(t.key) ?? 0) < 2);
      if (!next) break;
      this.pending.add(next.key);
      slot.key = next.key;
      slot.worker.postMessage({ type: 'tile', tile: next });
    }
    return this.plan;
  }

  tileAt(x, z) {
    return this.plan.shown.find(t => x >= t.x && x < t.x + t.size && z >= t.z && z < t.z + t.size);
  }

  heightAt(x, z) {
    const found = this.tileAt(x, z);
    return found ? sampleHeight(found, x, z) : null;
  }

  canWalk(x, z) {
    const tile = this.tileAt(x, z);
    if (!tile) return false;
    const props = tile.props;
    for (let i = 0; i < props.length; i += 8) {
      if (props[i + 7] < 16777216) continue;
      if (Math.abs(x - props[i]) < props[i + 4] + 0.26
        && Math.abs(z - props[i + 2]) < props[i + 5] + 0.26) return false;
    }
    return true;
  }

  dispose() {
    for (const slot of this.workers) slot.worker.terminate();
  }
}
