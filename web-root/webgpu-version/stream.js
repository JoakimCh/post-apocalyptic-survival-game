import { distanceToTile, makePlan, LOD_TILE_SIZES, BASE_TILES, terrainCapacity, MIN_TILE, orderedRequests, sampleHeight } from './tiles.js?v=native-43-open-buildings';
import { OCCUPANT_RADIUS, pointBlocked, segmentBlocked, supportBelow, withinBuilding } from './collision.js?v=native-43-open-buildings';
import { RUIN_FLAG } from './prop-meshes.js?v=native-43-open-buildings';
import { RECORD_WORDS } from './prop-record.js?v=native-43-open-buildings';

const UPLOAD_BATCH = 4;
// Half the finest tile, so a piece of a swept move never skips a tile.
const MAX_SWEEP_PIECE = MIN_TILE / 2;
const WALKER_RADIUS = 0.26;
// The walker's body is tested at the knee and the eye; anything lower is a step to stand on.
export const EYE_HEIGHT = 1.8;
export const STEP_HEIGHT = 0.5;
const KNEE_HEIGHT = STEP_HEIGHT + 0.05;
// The open buildings are rechecked when the camera crosses a cell of this size.
const ROOM_CELL = 4;
const NO_ROOMS = Object.freeze({ key: '', ids: [], centres: [], props: new Float32Array(0), blockers: new Float32Array(0) });

export class TerrainStream {
  constructor(renderer, seed, onFailure, workers = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)), ribbon = false, buildings = true) {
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
    // Buildings near the camera drawn and collided from their real parts (site-models.js).
    this.rooms = NO_ROOMS;
    this.roomCell = null;
    this.roomRequest = 0;
    this.roomsPending = false;
    this.workers = Array.from({ length: workers }, () => {
      const worker = new Worker(new URL('./world-worker.js?v=native-43-open-buildings', import.meta.url), { type: 'module' });
      const slot = { worker, key: null, ready: false };
      worker.onmessage = ({ data }) => {
        if (data.type === 'ready') {
          slot.ready = true;
          slot.metadata = data;
          this.dispatch(slot, false);
          return;
        }
        if (data.type === 'rooms') {
          this.receiveRooms(data);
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
      worker.postMessage({ type: 'init', seed, ribbon, buildings });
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
    this.requestRooms(view);
    return this.plan;
  }

  // Ask a worker which buildings to open whenever the camera enters a new cell. One request
  // is in flight at a time; a cell crossed meanwhile is asked for when it returns.
  requestRooms(view) {
    const cell = [view.x, view.y, view.z].map(v => Math.floor(v / ROOM_CELL)).join('/');
    if (this.roomsPending || cell === this.roomCell) return;
    const slot = this.workers.find(entry => entry.ready);
    if (!slot) return;
    this.roomCell = cell;
    this.roomsPending = true;
    slot.worker.postMessage({ type: 'rooms', x: view.x, y: view.y, z: view.z, request: ++this.roomRequest });
  }

  receiveRooms(data) {
    this.roomsPending = false;
    if (data.error) {
      // Ask again on the next cell rather than retrying a failing spot every frame.
      console.warn(`Opening buildings failed: ${data.error}`);
      return;
    }
    if (data.key === this.rooms.key) return;
    this.rooms = data;
    this.renderer.setRooms?.(data);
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

  // The walker stops at ruins and at solid boxes between knee and eye height. `y` is the eye.
  canWalk(x, z, y) {
    const tile = this.tileAt(x, z);
    if (!tile) return false;
    const props = tile.props;
    for (let i = 0; i < props.length; i += RECORD_WORDS) {
      if (props[i + 7] < RUIN_FLAG) continue;
      if (Math.abs(x - props[i]) < props[i + 4] + WALKER_RADIUS
        && Math.abs(z - props[i + 2]) < props[i + 5] + WALKER_RADIUS) return false;
    }
    const { ids, blockers } = this.rooms;
    const knee = y - EYE_HEIGHT + KNEE_HEIGHT;
    for (const at of [knee, y]) {
      if (pointBlocked(tile.blockers, x, at, z, WALKER_RADIUS, ids)) return false;
      if (pointBlocked(blockers, x, at, z, WALKER_RADIUS)) return false;
    }
    return true;
  }

  // The floor under (x, z) for someone standing at `foot`: a floor, stair or step that is at
  // most a step above the feet, or the terrain. Inside a building the terrain is ignored: a
  // slope or a coarse tile can rise above the floor where the foundation is cut into a hill.
  floorAt(x, z, foot, ground) {
    const tile = this.tileAt(x, z);
    const limit = foot + STEP_HEIGHT;
    const { ids, blockers } = this.rooms;
    const indoors = tile?.blockers?.length ? withinBuilding(tile.blockers, x, z) : false;
    const floor = Math.max(indoors ? -Infinity : ground,
      tile?.blockers?.length ? supportBelow(tile.blockers, x, z, limit, ids) : -Infinity,
      supportBelow(blockers, x, z, limit));
    return floor === -Infinity ? ground : floor;
  }

  // Whether a sphere can move from a to b without touching a building. Mountains are not
  // blockers: the camera is held above the terrain after each move. A long move (a frame
  // hitch) is split so that each piece starts or ends in every tile it can touch.
  pathClear(ax, ay, az, bx, by, bz, radius = OCCUPANT_RADIUS) {
    const { ids, blockers } = this.rooms;
    if (blockers.length && segmentBlocked(blockers, ax, ay, az, bx, by, bz, radius)) return false;
    const pieces = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / MAX_SWEEP_PIECE));
    for (let k = 0; k < pieces; k++) {
      const t0 = k / pieces;
      const t1 = (k + 1) / pieces;
      const x0 = ax + (bx - ax) * t0, y0 = ay + (by - ay) * t0, z0 = az + (bz - az) * t0;
      const x1 = ax + (bx - ax) * t1, y1 = ay + (by - ay) * t1, z1 = az + (bz - az) * t1;
      const first = this.tileAt(x0, z0);
      const last = this.tileAt(x1, z1);
      for (const tile of first === last ? [first] : [first, last]) {
        if (tile?.blockers?.length && segmentBlocked(tile.blockers, x0, y0, z0, x1, y1, z1, radius, ids)) return false;
      }
    }
    return true;
  }

  dispose() {
    for (const slot of this.workers) slot.worker.terminate();
  }
}
