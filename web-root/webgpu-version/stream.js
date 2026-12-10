import { distanceToTile, makePlan, LOD_TILE_SIZES, BASE_TILES, terrainCapacity, orderedRequests, sampleHeight } from './tiles.js?v=native-36-fuel-collision';
import { OCCUPANT_RADIUS, OCCUPANT_STEP, sphereBlocked } from './roadside-shop.js?v=native-36-fuel-collision';

const UPLOAD_BATCH = 4;

export class TerrainStream {
  constructor(renderer, seed, onFailure, workers = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)), ribbon = false, shop = true) {
    this.renderer = renderer;
    this.available = new Map();
    this.pending = new Set();
    this.errors = new Map();
    this.capacity = BASE_TILES;
    this.free = Array.from({ length: this.capacity }, (_, i) => this.capacity - i - 1);
    this.plan = { shown: [], requested: new Map(), gaps: 1, refinements: 0 };
    this.dirty = true;
    this.tick = 0;
    this.inboxKeys = new Set();
    this.inbox = [];
    this.queue = [];
    this.queueIndex = 0;
    this.inboxLimit = Math.max(UPLOAD_BATCH, workers * 3);
    this.refinementUploads = 0;
    this.workers = Array.from({ length: workers }, () => {
      const worker = new Worker(new URL('./world-worker.js?v=native-36-fuel-collision', import.meta.url), { type: 'module' });
      const slot = { worker, key: null, ready: false };
      worker.onmessage = ({ data }) => {
        if (data.type === 'ready') {
          slot.ready = true;
          slot.metadata = data;
          this.dispatch(slot, false);
          return;
        }
        this.pending.delete(slot.key);
        slot.key = null;
        if (data.type === 'tile') {
          this.inbox.push(data);
          this.inboxKeys.add(data.key);
          this.dirty = true;
        } else {
          const errors = (this.errors.get(data.key) ?? 0) + 1;
          this.errors.set(data.key, errors);
          if (errors === 2) onFailure(`Terrain tile failed: ${data.message}`);
          this.dirty = true;
        }
        this.dispatch(slot, false);
      };
      worker.onerror = event => {
        slot.ready = false;
        this.pending.delete(slot.key);
        onFailure(event.message || 'A terrain worker stopped.');
        worker.terminate();
      };
      worker.postMessage({ type: 'init', seed, ribbon, shop });
      return slot;
    });
  }

  get metadata() { return this.workers.find(slot => slot.metadata)?.metadata; }

  store(data, view) {
    if (!this.plan.requested.has(data.key) || this.available.has(data.key)) return;
    if (!this.free.length) {
      // Protect drawn tiles and any ancestors that can cover refinement or a camera reversal.
      const protectedKeys = this.plan.retained;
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
    if (this.plan.requested.get(data.key).phase === 'detail') this.refinementUploads++;
    const layer = this.free.pop();
    this.renderer.uploadTile(layer, data.atlas, data.material);
    this.available.set(data.key, {
      ...data, layer, heights: new Float32Array(data.buffer), used: this.tick,
    });
  }

  update(view, distance, lodDistances, prefetch = true, refinementPriority = 'nearby') {
    const stamp = [Math.floor(view.x / 16), Math.floor(view.z / 16),
      Math.round(view.fx * 8), Math.round(view.fz * 8), distance, ...LOD_TILE_SIZES.map(size => lodDistances[size]), prefetch, refinementPriority,
      refinementPriority === 'view-ahead' ? view.horizontalScale : 0,
      Math.round((view.aheadX ?? 0) * 8), Math.round((view.aheadZ ?? 0) * 8)].join('/');
    // Recheck the exact resting point once. A refinement boundary can run through a
    // camera cell, so stopping inside that cell must not leave the old plan in place.
    const stoppedAtUnplannedPoint = view.x === this.lastX && view.z === this.lastZ
      && (view.x !== this.plannedX || view.z !== this.plannedZ);
    if (distance !== this.lastDistance || lodDistances !== this.lastLod) {
      this.lastDistance = distance;
      this.lastLod = lodDistances;
      const capacity = terrainCapacity(distance, lodDistances);
      if (capacity > this.capacity) {
        this.free.unshift(...Array.from({ length: capacity - this.capacity }, (_, i) => capacity - i - 1));
        this.capacity = capacity;
      }
    }
    this.lastX = view.x;
    this.lastZ = view.z;
    const changed = this.stamp !== stamp || stoppedAtUnplannedPoint;
    if (changed || this.dirty) {
      this.stamp = stamp;
      this.tick++;
      const planning = { prefetch, refinementPriority };
      // Classify the new view before accepting worker results or deciding what can be evicted.
      // The active quadtree includes drawn parents and siblings already waiting for refinement.
      if (changed) this.plan = makePlan(view, distance, lodDistances, this.available, planning);
      const completed = this.inbox.splice(0, UPLOAD_BATCH);
      for (const result of completed) {
        this.inboxKeys.delete(result.key);
        this.store(result, view);
      }
      if (completed.length) this.plan = makePlan(view, distance, lodDistances, this.available, planning);
      if (changed || completed.length) {
        this.plannedX = view.x;
        this.plannedZ = view.z;
      }
      for (const item of this.plan.shown) item.used = this.tick;
      this.queue = orderedRequests(this.plan.requested);
      this.queueIndex = 0;
      this.dirty = this.inbox.length > 0;
    }
    for (const slot of this.workers) this.dispatch(slot, true);
    return this.plan;
  }

  dispatch(slot, allowPrefetch) {
    if (!slot.ready || slot.key !== null || this.inbox.length + this.pending.size >= this.inboxLimit) return;
    while (this.queueIndex < this.queue.length) {
      const next = this.queue[this.queueIndex];
      if (!allowPrefetch && next.phase === 'prefetch') return;
      this.queueIndex++;
      if (this.pending.has(next.key) || this.inboxKeys.has(next.key) || (this.errors.get(next.key) ?? 0) >= 2) continue;
      this.pending.add(next.key);
      slot.key = next.key;
      slot.worker.postMessage({ type: 'tile', tile: next });
      return;
    }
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

  // The flying camera, and anything else that should not pass through the fuel stop.
  // Mountains are not in this list: the camera is already held above the terrain height.
  canOccupy(x, y, z, radius = OCCUPANT_RADIUS) {
    const tile = this.tileAt(x, z);
    if (!tile?.blockers?.length) return true;
    return !sphereBlocked(tile.blockers, x, y, z, radius);
  }

  // Sample the segment. A single end test misses a thin wall when the frame moves farther than the wall.
  pathClear(fromX, fromY, fromZ, toX, toY, toZ, radius = OCCUPANT_RADIUS) {
    const distance = Math.hypot(toX - fromX, toY - fromY, toZ - fromZ);
    const steps = Math.ceil(distance / OCCUPANT_STEP);
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      if (!this.canOccupy(
        fromX + (toX - fromX) * t,
        fromY + (toY - fromY) * t,
        fromZ + (toZ - fromZ) * t,
        radius,
      )) return false;
    }
    return true;
  }

  dispose() {
    for (const slot of this.workers) slot.worker.terminate();
  }
}
