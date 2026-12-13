import { worldRecord, reviewKeys, updateWorld } from './world-settings.js?v=native-109-worlds';

// Named slots live alongside legacy seed saves. Neither opening the library
// nor copying a legacy expedition changes its original storage keys.
const storeName = 'worlds';
let dbPromise;
function database() {
  return dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('mosaic.world-library', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: 'id' });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}
async function query(mode, run) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = run(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error || Error('Could not save this world.'));
  });
}
export const listWorlds = () => query('readonly', store => store.getAll());
export async function getWorld(id) {
  const world = await query('readonly', store => store.get(id));
  if (!world) throw Error('World not found in this browser.');
  if (world.version !== 1) throw Error('This world requires a different library version.');
  return { ...world, ...worldRecord(world) };
}
export const slotKey = id => 'slot-' + id;
const progressKeys = id => {
  const key = slotKey(id);
  return ['wasteland-inventory-v3:' + key, 'mosaic-map-visited-v1:' + key, 'mosaic.position.' + key,
    'mosaic.expedition.v1.' + key, 'mosaic.expedition.v1.' + key + '/free'];
};
export function legacySlots(storage = localStorage) {
  const slots = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    const match = /^(wasteland-inventory-v3:|mosaic\.expedition\.v1\.)(-?\d+)(?:\/(flat|dramatic))?(\/free)?$/.exec(key);
    if (!match) continue;
    const index = match[1].startsWith('wasteland') ? 0 : match[4] ? 4 : 3;
    slots.push({ seed: Number(match[2]), relief: match[3] || 'normal', key, index,
      mode: index === 0 ? 'Solo' : index === 3 ? 'Nearby' : 'Free Roam' });
  }
  return slots;
}
export async function addWorld(input, { copy, legacy } = {}) {
  const world = { ...worldRecord(input), id: crypto.randomUUID(), created: Date.now() };
  const keys = progressKeys(world.id);
  try {
    const sources = copy ? progressKeys(copy.id) : [];
    if (legacy) {
      sources[legacy.index] = legacy.key;
      sources[1] = 'mosaic-map-visited-v1:' + legacy.seed;
    }
    sources.forEach((from, i) => {
      const value = localStorage.getItem(from);
      if (value !== null) {
        const data = JSON.parse(value);
        if (i === 0 && (data?.version !== 3 || !data.body || !data.dog || !Array.isArray(data.trunk)))
          throw Error('Incompatible inventory. The source save has been preserved.');
        if (i >= 3 && (!Array.isArray(data?.players) || !Number.isFinite(data.hour)))
          throw Error('Incompatible party checkpoint. The source save has been preserved.');
        localStorage.setItem(keys[i], value);
      }
    });
    await query('readwrite', store => store.add(world));
    return world;
  } catch (error) {
    if (copy || legacy) for (const key of keys) localStorage.removeItem(key);
    throw error;
  }
}
export async function editWorld(world, input) {
  const next = updateWorld(world, input);
  await query('readwrite', store => store.put(next));
}
export async function deleteWorld(id) {
  await query('readwrite', store => store.delete(id));
  for (const key of progressKeys(id)) localStorage.removeItem(key);
}
export function settingsFile(world) {
  return JSON.stringify({ kind: 'mosaic-settings', ...worldRecord(world) }, null, 2);
}
export function readSettings(text) {
  const file = JSON.parse(text);
  if (file?.kind !== 'mosaic-settings' || file.version !== 1) throw Error('Select a Mosaic settings file (version 1).');
  return worldRecord(file);
}
export function playPath(world) {
  if (reviewKeys(world).length) throw Error('Review newly active settings before playing.');
  return './index.html?' + new URLSearchParams({ slot: world.id, seed: world.seed, relief: world.settings.relief });
}
export async function loadSlot(params) {
  if (!params.has('slot')) return null;
  const world = await getWorld(params.get('slot'));
  const canonical = new URL(playPath(world), location.href);
  if (params.get('seed') !== String(world.seed) || params.get('relief') !== world.settings.relief) {
    location.replace(canonical);
    return null;
  }
  return world;
}
