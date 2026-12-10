// The railway plan for a seed (shared/railway-plan.js): from the browser's cache when this build
// has planned it before, otherwise from a worker, then cached. The plan shapes the terrain (cuts,
// fills and embankments), so the terrain workers need it before they build any tile.
// Change PLAN_VERSION whenever the plan's code or the terrain it samples changes.
const PLAN_VERSION = 'rail-1';
const STORE = 'plans';

function openCache() {
  return new Promise(resolve => {
    if (!globalThis.indexedDB) { resolve(null); return; }
    const request = indexedDB.open('native-railway', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

function cached(db, key) {
  return new Promise(resolve => {
    try {
      const request = db.transaction(STORE).objectStore(STORE).get(key);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

function plan(seed) {
  return new Promise(resolve => {
    const worker = new Worker(new URL('./railway-worker.js?v=native-53-road-furniture', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { worker.terminate(); resolve(data); };
    worker.onerror = event => {
      worker.terminate();
      console.error('Railway planning failed', event.message);
      resolve(null);
    };
    worker.postMessage(seed);
  });
}

export async function loadRailway(seed) {
  const key = `${PLAN_VERSION}:${seed}`;
  const db = await openCache();
  const hit = db && await cached(db, key);
  if (hit) return hit;
  const result = await plan(seed);
  if (db && result) {
    try { db.transaction(STORE, 'readwrite').objectStore(STORE).put(result, key); } catch { /* cache is optional */ }
  }
  return result;
}
