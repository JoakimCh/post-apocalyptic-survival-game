import { ITEMS, createItem } from './inventory.js?v=mountain-river-1';

// What a wreck holds when he first searches it: a roll of the dice on a loot table, the same
// roll every time for the same wreck in the same world (seeded by the world seed and the wreck's
// place), so reloading never rerolls it. About a third of wrecks were picked clean long ago.
// Magazines are rarely full. Pickups (style 2) carry more tools and fuel; vans (style 3) more
// of everything. Plain data, tested in Node (test/wreck-loot.test.js).

// The wreck's stable name, from where it stands.
export const wreckId = wreck => `${Math.round(wreck.x * 4)}:${Math.round(wreck.z * 4)}`;

// [type, weight, extra(random)]
const TABLE = [
  ['canned-food', 24, random => ({ count: 1 + Math.floor(random() * 2) })],
  ['water', 18, random => ({ count: 1 + Math.floor(random() * 2) })],
  ['bandage', 16, random => ({ count: 1 + Math.floor(random() * 3) })],
  ['medkit', 4, () => ({ count: 1 })],
  ['pistol-mag', 13, random => ({ rounds: 3 + Math.floor(random() * 13) })],
  ['rifle-mag', 8, random => ({ rounds: 5 + Math.floor(random() * 26) })],
  ['dog-food', 6, () => ({ count: 1 })],
  ['fuel-can', 4, () => ({})],
  ['tools', 4, () => ({})],
  ['batteries', 9, random => ({ count: 1 + Math.floor(random() * 2) })],
  ['lamp-oil', 6, () => ({ count: 1 })],
  ['flashlight', 2, random => ({ charge: Math.round(random() * 60) / 100 })],
];
const PICKUP_EXTRA = { 'fuel-can': 6, tools: 6 };

// A small seeded generator (mulberry32) from a string.
function generator(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rollLoot(seed, wreck) {
  const random = generator(`${seed}:${wreckId(wreck)}`);
  if (random() < 0.32) return [];
  // One to four finds, mostly one or two; vans hold one more.
  const roll = random();
  let count = roll < 0.45 ? 1 : roll < 0.8 ? 2 : roll < 0.95 ? 3 : 4;
  if (wreck.style === 3) count += 1;
  const table = TABLE.map(([type, weight, extra]) => [type, weight + (wreck.style === 2 ? PICKUP_EXTRA[type] ?? 0 : 0), extra]);
  const total = table.reduce((sum, [, weight]) => sum + weight, 0);
  const items = [];
  for (let i = 0; i < count; i++) {
    let pick = random() * total;
    const [type, , extra] = table.find(([, weight]) => (pick -= weight) < 0) ?? table[0];
    // A second find of the same stackable kind joins the first.
    const item = createItem(type, extra(random));
    if (item.count !== undefined) item.count = Math.min(item.count, ITEMS[type].stack);
    const same = items.find(other => other.type === type && other.count !== undefined && other.count + item.count <= ITEMS[type].stack);
    if (same) same.count += item.count;
    else items.push(item);
  }
  return items;
}
