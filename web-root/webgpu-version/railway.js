import { worldWorker, relief } from './world-relief.js?v=native-112-handling';
// The world definition and railway plan for a seed (shared/world-definition.js,
// shared/railway-plan.js): from the browser's cache when this build has planned them before,
// otherwise from a worker, then cached. The plan shapes the terrain (cuts, fills and
// embankments), so the terrain workers need it before they build any tile; the world definition
// saves each worker planning it again. The cache key holds both builds' cache tags, so a new
// version of the code plans afresh (rotating the tags rewrites the shared one below).
const SHARED_TAG = 'roadside-28';
const PLAN_VERSION = `world-1:${SHARED_TAG}:${new URL(import.meta.url).searchParams.get('v')}`;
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
    const worker = worldWorker('./railway-worker.js?v=native-112-handling');
    worker.onmessage = ({ data }) => { worker.terminate(); resolve(data); };
    worker.onerror = event => {
      worker.terminate();
      console.error('Railway planning failed', event.message);
      resolve(null);
    };
    worker.postMessage(seed);
  });
}

// { world, railway }, or null when planning failed.
export async function loadWorldPlan(seed) {
  const key = `${PLAN_VERSION}:${seed}:${relief}`;
  const db = await openCache();
  const hit = db && await cached(db, key);
  if (hit) return hit;
  const result = await plan(seed);
  if (db && result) {
    try {
      // Older versions' plans are of no further use.
      const store = db.transaction(STORE, 'readwrite').objectStore(STORE);
      store.clear();
      store.put(result, key);
    } catch { /* cache is optional */ }
  }
  return result;
}
