import { worldWorker } from './world-relief.js?v=native-112-handling';
import { distanceToTile, makePlan, LOD_TILE_SIZES, BASE_TILES, terrainCapacity, MIN_TILE, orderedRequests, ROOT, sampleHeight, tileKey } from './tiles.js?v=native-112-handling';
import { OCCUPANT_RADIUS, pointBlocked, segmentBlocked, supportBelow, withinShell } from './collision.js?v=native-112-handling';
import { RUIN_FLAG } from './prop-meshes.js?v=native-112-handling';
import { FOOTPRINT_WORDS, RECORD_WORDS } from './prop-record.js?v=native-112-handling';

const QUERY_SIZES = [...LOD_TILE_SIZES, ROOT].toSorted((a, b) => a - b);

const UPLOAD_BATCH = 4;
// Half the finest tile, so a piece of a swept move never skips a tile.
const MAX_SWEEP_PIECE = MIN_TILE / 2;
export const WALKER_RADIUS = 0.26;
// The walker's body is tested at these heights above its feet: above a step or a stair ramp
// it can climb, and below the ceiling of a storey.
const BODY_HEIGHTS = [0.55, 1.1, 1.6];
const NO_OPEN = { open: [], centres: new Float64Array(0) };

export class CollisionQueries {
  heightAt(x, z) {
    const found = this.queryTile(x, z);
    return found ? sampleHeight(found, x, z) : null;
  }

  // Whether the walker's body fits at (x, z) with its feet at `feet`: ruins, building
  // shells and the parts of open buildings stop it.
  bodyClear(x, z, feet) {
    const tile = this.queryTile(x, z);
    if (!tile) return false;
    const props = tile.props;
    for (let i = tile.ruinStart ?? 0; i < props.length; i += RECORD_WORDS) {
      if (props[i + 7] < RUIN_FLAG) continue;
      if (Math.abs(x - props[i]) < props[i + 4] + WALKER_RADIUS
        && Math.abs(z - props[i + 2]) < props[i + 5] + WALKER_RADIUS) return false;
    }
    const { centres } = this.interiors;
    if (!tile.blockers.length && !this.interiors.open.length) return true;
    for (const lift of BODY_HEIGHTS) {
      if (pointBlocked(tile.blockers, x, feet + lift, z, WALKER_RADIUS, centres)) return false;
    }
    if (!this.interiors.open.length) return true;
    for (const building of this.openNear(x, z, x, z, WALKER_RADIUS)) {
      for (const lift of BODY_HEIGHTS) {
        if (pointBlocked(building.blockers, x, feet + lift, z, WALKER_RADIUS)) return false;
      }
    }
    return true;
  }

  // The highest ground or structure top at (x, z) no higher than `limit`: terrain, a step, a
  // floor, a stair ramp or a roof. Null where no tile has loaded.
  supportAt(x, z, limit, wheels = false) {
    const tile = this.queryTile(x, z);
    if (!tile) return null;
    // Inside a building the terrain does not count: a hillside or a coarse tile can rise
    // above the floor where the foundation is cut into a slope.
    if (!tile.blockers.length && !this.interiors.open.length) return sampleHeight(tile, x, z);
    const terrain = this.insideBuilding(x, z, tile) ? -Infinity : sampleHeight(tile, x, z);
    let top = Math.max(terrain, supportBelow(tile.blockers, x, z, limit, this.interiors.centres, wheels));
    if (this.interiors.open.length) {
      for (const building of this.openNear(x, z, x, z, 0)) {
        top = Math.max(top, supportBelow(building.blockers, x, z, limit));
      }
    }
    return top === -Infinity ? sampleHeight(tile, x, z) : top;
  }

  // Whether (x, z) lies in a building's footprint, open or closed (the tile lists the centres
  // of its buildings, and each one's shell blocker stands there).
  insideBuilding(x, z, tile = this.queryTile(x, z)) {
    const footprints = tile?.footprints;
    if (!footprints?.length || !tile.blockers?.length) return false;
    if (!tile.centres) {
      tile.centres = new Float64Array(footprints.length / FOOTPRINT_WORDS * 2);
      for (let i = 0, k = 0; i < footprints.length; i += FOOTPRINT_WORDS, k += 2) {
        tile.centres[k] = footprints[i];
        tile.centres[k + 1] = footprints[i + 1];
      }
    }
    return withinShell(tile.blockers, x, z, tile.centres);
  }

  // Open buildings whose footprint the segment from a to b, grown by `radius`, may touch.
  *openNear(ax, az, bx, bz, radius) {
    const dx = bx - ax, dz = bz - az;
    const length2 = dx * dx + dz * dz;
    for (const building of this.interiors.open) {
      const reach = building.radius + radius + 0.5;
      const x = building.x - ax, z = building.z - az;
      const t = length2 ? Math.max(0, Math.min(1, (x * dx + z * dz) / length2)) : 0;
      if ((dx * t - x) ** 2 + (dz * t - z) ** 2 < reach * reach) yield building;
    }
  }

  // Whether a sphere can move from a to b without touching a building. Mountains are not
  // blockers: the camera is held above the terrain after each move. A long move (a frame
  // hitch) is split so that each piece starts or ends in every tile it can touch.
  pathClear(ax, ay, az, bx, by, bz, radius = OCCUPANT_RADIUS) {
    const { centres } = this.interiors;
    const pieces = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / MAX_SWEEP_PIECE));
    for (let k = 0; k < pieces; k++) {
      const t0 = k / pieces;
      const t1 = (k + 1) / pieces;
      const x0 = ax + (bx - ax) * t0, y0 = ay + (by - ay) * t0, z0 = az + (bz - az) * t0;
      const x1 = ax + (bx - ax) * t1, y1 = ay + (by - ay) * t1, z1 = az + (bz - az) * t1;
      const first = this.queryTile(x0, z0);
      const last = this.queryTile(x1, z1);
      for (const tile of first === last ? [first] : [first, last]) {
        if (tile?.blockers?.length && segmentBlocked(tile.blockers, x0, y0, z0, x1, y1, z1, radius, centres)) return false;
      }
    }
    if (!this.interiors.open.length) return true;
    for (const building of this.openNear(ax, az, bx, bz, radius)) {
      if (segmentBlocked(building.blockers, ax, ay, az, bx, by, bz, radius)) return false;
    }
    return true;
  }
}

export class TerrainStream extends CollisionQueries {
  constructor(renderer, seed, onFailure, workers = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)), ribbon = false, buildings = true, railway = null, waterLayer = false, world = null) {
    super();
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
    // Open buildings (building-interiors.js) replace their shells' blockers with their parts.
    this.interiors = NO_OPEN;
    this.workers = Array.from({ length: workers }, () => {
      const worker = worldWorker('./world-worker.js?v=native-112-handling');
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
          // How long the workers spend on tiles, and how long a tile waits from request to arrival.
          this.built = (this.built ?? 0) + 1;
          this.buildMs = (this.buildMs ?? 0) + (data.buildMs ?? 0);
          this.roundTripMs = (this.roundTripMs ?? 0) + performance.now() - slot.sent;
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
      worker.postMessage({ type: 'init', seed, ribbon, buildings, railway, waterLayer, world });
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
    // writeTexture copies both arrays before returning. Retaining them in
    // the CPU cache kept another 9,248 bytes alive per 17 × 17 tile.
    const { atlas, material, buffer, ...tile } = data;
    this.renderer.uploadTile(layer, atlas, material);
    this.available.set(data.key, { ...tile, layer, heights: new Float32Array(buffer), used: this.tick });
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
      // Fast flight requests by shrunk bands but keeps resident detail out to the full ones.
      if (this.keepDistances) planning.keepDistances = this.keepDistances;
      // Accept worker results against the previous plan, then plan once for the new view and
      // the new tiles together. (Planning before and after the uploads cost twice the time for
      // a plan that moved at most one camera cell; on the tablet a plan is several ms.)
      const completed = this.inbox.splice(0, UPLOAD_BATCH);
      for (const result of completed) {
        this.inboxKeys.delete(result.key);
        this.store(result, view);
      }
      if (changed || completed.length) {
        this.plan = makePlan(view, distance, lodDistances, this.available, planning);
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
      slot.sent = performance.now();
      slot.worker.postMessage({ type: 'tile', tile: next });
      return;
    }
  }

  tileAt(x, z) {
    return this.plan.shown.find(t => x >= t.x && x < t.x + t.size && z >= t.z && z < t.z + t.size);
  }

  // The finest resident tile at (x, z), drawn or not. World queries (ground, floors, collision)
  // use it, so they hold the same answer while the drawn level of detail changes: the finest
  // tiles sample the terrain every 4 m, as the original game's near chunks do. Rendering uses
  // tileAt (the drawn tile) instead.
  queryTile(x, z) {
    for (const size of QUERY_SIZES) {
      const found = this.available.get(tileKey(Math.floor(x / size) * size, Math.floor(z / size) * size, size));
      if (found) return found;
    }
    return this.tileAt(x, z);
  }

  dispose() {
    for (const slot of this.workers) slot.worker.terminate();
  }
}
