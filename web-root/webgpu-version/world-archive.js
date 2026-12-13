import { catalog, worldRecord } from './world-settings.js?v=native-112-handling';
import * as inventory from '../shared/inventory.js?v=roadside-28';

// Only the five game records are portable. Never enumerate browser storage,
// copy invitations, or accept storage keys or destination IDs from a file.
export const sections = ['inventory', 'discoveries', 'solo', 'nearby', 'free'];
// Older cached shared modules may predate the strict import validator.
function validInventory(state) {
  if (!inventory.validInventory) throw Error('Reload the page to update the inventory validator.');
  return inventory.validInventory(state);
}
const weather = catalog.find(f => f.key === 'weather').values;
const vector = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
const point = p => Number.isFinite(p?.x) && Number.isFinite(p.z);
const pose = p => point(p) && Number.isFinite(p.yaw) && (p.y === undefined || Number.isFinite(p.y))
  && (p.pitch === undefined || Number.isFinite(p.pitch));
const clock = p => Number.isFinite(p?.hour) && p.hour >= 0 && weather.includes(p.weather);
function validParty(p) {
  if (!clock(p) || !Array.isArray(p.players) || (p.meeting != null && !point(p.meeting))) return false;
  const seen = new Set();
  for (const entry of p.players) {
    if (!Array.isArray(entry) || entry.length !== 2) return false;
    const [key, actor] = entry;
    if (typeof key !== 'string' || seen.has(key) || !pose(actor?.pose) || !validInventory(actor.inventory)) return false;
    seen.add(key);
    if (actor.car && !(vector(actor.car.position, 3) && vector(actor.car.orientation, 4)
      && vector(actor.velocity, 3) && vector(actor.spin, 3))) return false;
  }
  return true;
}
const checks = {
  inventory: validInventory,
  discoveries: data => Array.isArray(data) && data.every(cell => typeof cell === 'string'),
  solo: p => pose(p) && clock(p) && ['fly', 'walk'].includes(p.mode),
  nearby: validParty, free: validParty,
};
export function snapshot(world, progress) {
  const data = {};
  for (const key of sections) {
    if (!Object.hasOwn(progress, key)) continue;
    if (!checks[key](progress[key])) throw Error('Incompatible ' + key + ' save. The original is unchanged.');
    data[key] = progress[key];
  }
  return { kind: 'mosaic-world', version: 1, generator: 1, world: worldRecord(world), progress: data };
}

// Bound both compressed and expanded input before parsing untrusted files.
// Current saves use localStorage, normally capped at a few MiB per origin.
const maxBytes = 32 * 1024 * 1024;
export async function archiveFile(data) {
  const json = new Blob([JSON.stringify(snapshot(data.world, data.progress))]);
  if (json.size > maxBytes) throw Error('World exceeds the current archive size limit.');
  return new Response(json.stream().pipeThrough(new CompressionStream('gzip'))).blob();
}
export async function readArchive(file) {
  if (file.size > maxBytes) throw Error('World archive is too large.');
  let data;
  try {
    const reader = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBytes) { await reader.cancel(); throw Error(); }
      chunks.push(value);
    }
    data = JSON.parse(await new Blob(chunks).text(), (key, value) => {
      if (['__proto__', 'constructor', 'prototype'].includes(key) ||
          (typeof value === 'number' && !Number.isFinite(value))) throw Error();
      return value;
    });
  } catch { throw Error('Damaged or oversized world archive. Try another backup.'); }
  if (data?.kind !== 'mosaic-world' || data.version !== 1 || data.generator !== 1 ||
      data.world?.version !== 1 || !Array.isArray(data.world.approved) || !data.progress ||
      typeof data.progress !== 'object' || Array.isArray(data.progress) ||
      Object.keys(data.progress).some(key => !sections.includes(key))) throw Error('Unsupported world archive.');
  return snapshot(data.world, data.progress);
}
