import { sections, snapshot } from './world-archive.js?v=native-112-handling';
import { worldRecord, reviewKeys, updateWorld } from './world-settings.js?v=native-112-handling';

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
function readProgress(keys) {
  const progress = {};
  keys.forEach((key, i) => {
    const raw = localStorage.getItem(key);
    if (raw !== null) progress[sections[i]] = JSON.parse(raw);
  });
  return progress;
}
export const captureWorld = world => snapshot(world, readProgress(progressKeys(world.id)));

export async function addWorld(input, { copy, legacy, progress = {} } = {}) {
  const world = { ...worldRecord(input), id: crypto.randomUUID(), created: Date.now() };
  if (copy) progress = captureWorld(copy).progress;
  if (legacy) {
    const sources = [];
    sources[legacy.index] = legacy.key;
    sources[1] = 'mosaic-map-visited-v1:' + legacy.seed;
    progress = readProgress(sources);
  }
  const data = snapshot(world, progress);
  const keys = progressKeys(world.id);
  const written = [];
  try {
    for (const [section, value] of Object.entries(data.progress)) {
      const key = keys[sections.indexOf(section)];
      localStorage.setItem(key, JSON.stringify(value));
      written.push(key);
    }
    // Publish only once every section is present. Keep an independent initial
    // recovery point for imported worlds in the same IndexedDB transaction.
    if (written.length) world.backups = [{ at: world.created, data }];
    await query('readwrite', store => store.add(world));
    return world;
  } catch (error) {
    for (const key of written) localStorage.removeItem(key);
    throw error;
  }
}

// Serialize edits and backup rotation in IndexedDB. A stale tab cannot
// recreate a deleted slot or overwrite backups created in another tab.
async function changeWorld(id, change) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const request = store.get(id);
    request.onsuccess = () => {
      try {
        if (!request.result) throw Error('World no longer exists.');
        const next = change(request.result);
        if (next) store.put(next);
      } catch (error) { tx.abort(); reject(error); }
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || Error('Unable to update this world.'));
  });
}
export function editWorld(world, input) {
  return changeWorld(world.id, current => updateWorld(current, input));
}
export function markPlayed(id) {
  return changeWorld(id, world => ({ ...world, lastPlayed: Date.now() }));
}
export function soloDay(id) {
  try {
    const hour = JSON.parse(localStorage.getItem('mosaic.position.' + slotKey(id)))?.hour;
    return Number.isFinite(hour) ? Math.floor(hour / 24) + 1 : null;
  } catch { return null; }
}
export function backupWorld(id) {
  return changeWorld(id, world => {
    const data = captureWorld(world);
    const previous = world.backups ?? [];
    if (JSON.stringify(previous[0]?.data) === JSON.stringify(data)) return;
    return { ...world, backups: [{ at: Date.now(), data }, ...previous.slice(0, 2)] };
  });
}
export async function deleteWorld(id) {
  await query('readwrite', store => store.delete(id));
  localStorage.removeItem('mosaic.identity.host.' + id);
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
