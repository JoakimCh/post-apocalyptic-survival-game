import { CollisionQueries } from './stream.js?v=native-112-handling';
import { MIN_TILE as size, tileKey } from './tiles.js?v=native-112-handling';
import { worldWorker } from './world-relief.js?v=native-112-handling';

const origin = x => Math.floor(x / size) * size;

// Only the Free Roam host needs this cache. One outstanding request lets
// urgent work jump ahead of speculative tiles after a turn or disconnect.
export class PartyTerrain extends CollisionQueries {
  constructor(plan, failure) {
    super();
    this.tiles = new Map();
    this.wanted = new Map();
    this.retryAt = new Map();
    this.interiors = { open: [], centres: new Float64Array() };
    const worker = this.worker = worldWorker('./world-worker.js?v=native-112-handling');
    worker.onerror = event => failure(event.message);
    worker.onmessage = ({ data }) => {
      if (data.type === 'ready') return;
      this.pending = false;
      if (data.type === 'error') {
        failure(data.message);
        this.retryAt.set(data.key, performance.now() + 2000);
      } else if (this.wanted.has(data.key)) {
        this.retryAt.delete(data.key);
        this.tiles.set(data.key, data);
        this.rooms();
      }
      this.dispatch();
    };
    worker.postMessage({ type: 'init', ...plan });
  }

  rooms() {
    const rooms = new Map();
    for (const tile of this.tiles.values()) {
      for (const room of tile.rooms) rooms.set(room.x + '/' + room.z, room);
    }
    const open = [...rooms.values()];
    this.interiors = { open, centres: Float64Array.from(open.flatMap(room => [room.x, room.z])) };
  }

  focus(areas) {
    this.wanted.clear();
    for (const area of areas) {
      const reach = area.radius + 36;
      for (let x = origin(area.x - reach); x <= area.x + reach; x += size) {
        for (let z = origin(area.z - reach); z <= area.z + reach; z += size) {
          const key = tileKey(x, z, size);
          const priority = Math.max(Math.abs(area.x - x - size/2), Math.abs(area.z - z - size/2)) - area.radius;
          if (!this.wanted.has(key) || priority < this.wanted.get(key).priority)
            this.wanted.set(key, { key, x, z, size, priority, collision: true });
        }
      }
    }
    for (const key of this.retryAt.keys()) if (!this.wanted.has(key)) this.retryAt.delete(key);
    let changed = false;
    for (const key of this.tiles.keys()) if (!this.wanted.has(key)) {
      this.tiles.delete(key);
      changed = true;
    }
    if (changed) this.rooms();
    this.dispatch();
  }

  dispatch() {
    if (this.pending) return;
    const now = performance.now();
    let next;
    for (const t of this.wanted.values()) {
      if (this.tiles.has(t.key) || this.retryAt.get(t.key) > now) continue;
      if (!next || t.priority < next.priority) next = t;
    }
    if (!next) return;
    this.pending = true;
    this.worker.postMessage({ type: 'collision', tile: next });
  }

  queryTile(x, z) {
    return this.tiles.get(tileKey(origin(x), origin(z), size));
  }

  ready({ x, z, radius }) {
    for (let a = origin(x - radius); a <= x + radius; a += size)
      for (let b = origin(z - radius); b <= z + radius; b += size)
        if (!this.queryTile(a, b)) return false;
    return true;
  }

  dispose() { this.worker.terminate(); }
}
