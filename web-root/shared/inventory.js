// What the survivor carries, what the dog carries, and what waits in the car's trunk.
//
// The body has fixed slots, all visible on him: a pistol, a rifle, four magazine pouches (each
// takes a pistol or a rifle magazine), a backpack and a light (the lantern or a flashlight). The
// dog can wear saddlebags.
// The backpack and saddlebags hold loose items in a few slots each; the trunk holds more. Wrecks
// he has searched keep what he left in them (`wrecks`, by wreck id; see src/wreck-loot.js).
//
// Rules: an item can go into an empty body slot anywhere; changing what fills a body slot (a
// swap), taking the backpack off, or reaching into the trunk needs him at the trunk. The
// saddlebags need the dog beside him. Bulky things (guns, bags, fuel cans) never fit in a bag.
//
// Saved per world in the browser's local storage. Plain data only: no three.js, so it can be
// tested in Node.

export const ITEMS = {
  pistol: { name: 'Pistol', slot: 'pistol', weight: 1.0, bulky: true, magazine: 'pistol-mag' },
  rifle: { name: 'Rifle', slot: 'rifle', weight: 3.6, bulky: true, magazine: 'rifle-mag' },
  'pistol-mag': { name: 'Pistol magazine', slot: 'mag', weight: 0.25, rounds: 15 },
  'rifle-mag': { name: 'Rifle magazine', slot: 'mag', weight: 0.45, rounds: 30 },
  'small-backpack': { name: 'Small backpack', slot: 'backpack', weight: 1.0, capacity: 6, bulky: true },
  'large-backpack': { name: 'Large backpack', slot: 'backpack', weight: 1.8, capacity: 10, bulky: true },
  saddlebags: { name: 'Saddlebags', slot: 'saddlebags', weight: 0.8, capacity: 4, bulky: true },
  // Lights share one body slot (still called 'lantern'). `charge` (0-1) is what is left in them;
  // lit, they burn through it in `burn` seconds, then take one `fuel`.
  lantern: { name: 'Lantern', slot: 'lantern', weight: 0.8, fuel: 'lamp-oil', burn: 900 },
  flashlight: { name: 'Flashlight', slot: 'lantern', weight: 0.35, fuel: 'batteries', burn: 600 },
  'lamp-oil': { name: 'Lamp oil', weight: 0.5, stack: 3 },
  batteries: { name: 'Batteries', weight: 0.1, stack: 4 },
  'canned-food': { name: 'Canned food', weight: 0.4, stack: 4 },
  water: { name: 'Water bottle', weight: 1.0, stack: 2 },
  bandage: { name: 'Bandages', weight: 0.05, stack: 6 },
  medkit: { name: 'Medkit', weight: 0.6, stack: 2 },
  'dog-food': { name: 'Dog food', weight: 0.5, stack: 4 },
  'fuel-can': { name: 'Fuel can', weight: 5.0, bulky: true },
  tools: { name: 'Tool roll', weight: 1.6 },
};
export const MAG_POUCHES = 4;
export const TRUNK_SLOTS = 24;
export const WRECK_SLOTS = 8;
// Searched wrecks remembered per world; the oldest are forgotten past this many.
const WRECKS_REMEMBERED = 600;
const VERSION = 3;

let nextId = 1;
export function createItem(type, extra = {}) {
  const spec = ITEMS[type];
  if (!spec) throw new Error(`Unknown item ${type}`);
  const item = { id: `i${Date.now().toString(36)}${(nextId++).toString(36)}`, type };
  if (spec.stack) item.count = extra.count ?? 1;
  if (spec.rounds) item.rounds = extra.rounds ?? spec.rounds;
  if (spec.fuel) item.charge = extra.charge ?? 1;
  if (spec.capacity) item.contents = extra.contents ?? [];
  // A gun holds the magazine it is loaded with, or null.
  if (spec.magazine) item.mag = extra.mag !== undefined ? extra.mag : createItem(spec.magazine);
  return item;
}

// A new survivor: a loaded pistol and rifle, two spare magazines for each in the pouches, a small
// backpack with water, food and bandages, and the lantern. The trunk holds one more magazine for
// each gun, a medkit, a larger backpack, the dog's saddlebags, a flashlight, oil, batteries and
// supplies. There are no loose rounds:
// ammunition comes as loaded magazines, found in wrecks, and an empty one is used up.
export function startingInventory() {
  return {
    version: VERSION,
    body: {
      pistol: createItem('pistol'),
      rifle: createItem('rifle'),
      mags: [createItem('pistol-mag'), createItem('pistol-mag'), createItem('rifle-mag'), createItem('rifle-mag')],
      backpack: createItem('small-backpack', { contents: [
        createItem('water', { count: 2 }), createItem('canned-food', { count: 2 }), createItem('bandage', { count: 3 }),
      ] }),
      lantern: createItem('lantern'),
    },
    dog: { saddlebags: null },
    wrecks: {},
    lights: 1,
    trunk: [
      createItem('pistol-mag'), createItem('rifle-mag'), createItem('medkit'),
      createItem('large-backpack'), createItem('saddlebags', { contents: [createItem('dog-food', { count: 2 })] }),
      createItem('canned-food', { count: 4 }), createItem('water', { count: 2 }), createItem('fuel-can'), createItem('tools'),
      createItem('flashlight'), createItem('batteries', { count: 2 }), createItem('lamp-oil'),
    ],
  };
}

// A place an item can be: { area: 'body', slot: 'pistol' | 'rifle' | 'backpack' | 'lantern' },
// { area: 'body', slot: 'mag', index }, { area: 'dog', slot: 'saddlebags' }, or a list position
// { area: 'pack' | 'saddle' | 'trunk', index } (an index past the end means a free slot), or
// { area: 'wreck', id, index } in a searched wreck.
function list(state, { area, id }) {
  if (area === 'pack') return state.body.backpack?.contents ?? null;
  if (area === 'saddle') return state.dog.saddlebags?.contents ?? null;
  if (area === 'trunk') return state.trunk;
  if (area === 'wreck') return state.wrecks?.[id] ?? null;
  return null;
}
function capacity(state, area) {
  if (area === 'pack') return ITEMS[state.body.backpack?.type]?.capacity ?? 0;
  if (area === 'saddle') return ITEMS[state.dog.saddlebags?.type]?.capacity ?? 0;
  if (area === 'trunk') return TRUNK_SLOTS;
  if (area === 'wreck') return WRECK_SLOTS;
  return 0;
}

// Whether he has searched wreck `id`, and searching it: `loot` (a fresh roll) becomes what it
// holds, the first time only.
export const wreckSearched = (state, id) => !!state.wrecks?.[id];
export function searchWreck(state, id, loot) {
  state.wrecks ??= {};
  if (!state.wrecks[id]) {
    state.wrecks[id] = loot;
    const ids = Object.keys(state.wrecks);
    for (const old of ids.slice(0, Math.max(0, ids.length - WRECKS_REMEMBERED))) delete state.wrecks[old];
  }
  return state.wrecks[id];
}
export function itemAt(state, place) {
  if (place.area === 'body') return place.slot === 'mag' ? state.body.mags[place.index] ?? null : state.body[place.slot] ?? null;
  if (place.area === 'dog') return state.dog[place.slot] ?? null;
  return list(state, place)?.[place.index] ?? null;
}
function put(state, place, item) {
  if (place.area === 'body' && place.slot === 'mag') state.body.mags[place.index] = item;
  else if (place.area === 'body') state.body[place.slot] = item;
  else if (place.area === 'dog') state.dog[place.slot] = item;
  else {
    const items = list(state, place);
    if (item) {
      if (place.index < items.length) items[place.index] = item;
      else items.push(item);
    } else items.splice(place.index, 1);
  }
}

const slotOf = place => place.area === 'body' ? place.slot : place.area === 'dog' ? place.slot : null;
const isList = place => place.area === 'pack' || place.area === 'saddle' || place.area === 'trunk' || place.area === 'wreck';

// Whether `item` may sit at `place`.
function fits(state, item, place) {
  const spec = ITEMS[item.type];
  const slot = slotOf(place);
  if (slot) return spec.slot === slot;
  if (!list(state, place)) return false;
  // A bag never goes inside itself or another bag; bulky things only fit in the trunk (or are
  // left in a wreck).
  if (place.area !== 'trunk' && place.area !== 'wreck' && spec.bulky) return false;
  return true;
}

// Whether the survivor can reach a place, given where he is.
function reachable(state, place, { atTrunk = false, dogNear = false, wreck = null } = {}) {
  if (place.area === 'trunk') return atTrunk;
  if (place.area === 'wreck') return place.id === wreck;
  if (place.area === 'saddle' || place.area === 'dog') return dogNear || atTrunk;
  return true;
}

// Moves the item at `from` to `to`. Returns { ok, reason }. On success the state has changed
// in place. Stacks of the same kind merge; an occupied body slot swaps, at the trunk only.
export function moveItem(state, from, to, context = {}) {
  const item = itemAt(state, from);
  if (!item) return { ok: false, reason: 'Nothing there' };
  if (from.area === to.area && from.slot === to.slot && from.index === to.index && from.id === to.id) return { ok: false, reason: 'Already there' };
  if (!reachable(state, from, context) || !reachable(state, to, context)) {
    const where = [from.area, to.area];
    return { ok: false, reason: where.includes('trunk') ? 'Go to the trunk of the car' : where.includes('wreck') ? 'Go back to the wreck' : 'The dog must be beside you' };
  }
  const target = itemAt(state, to);
  if (!fits(state, item, to)) return { ok: false, reason: `The ${ITEMS[item.type].name.toLowerCase()} does not fit there` };
  // Taking off the backpack or saddlebags (rather than swapping them) happens at the trunk too.
  if ((from.slot === 'backpack' || from.slot === 'saddlebags') && !context.atTrunk) {
    return { ok: false, reason: 'Change bags at the trunk of the car' };
  }
  // A bag cannot be moved into its own contents.
  if (to.area === 'pack' && item === state.body.backpack) return { ok: false, reason: 'A bag cannot go inside itself' };
  if (to.area === 'saddle' && item === state.dog.saddlebags) return { ok: false, reason: 'A bag cannot go inside itself' };
  const spec = ITEMS[item.type];
  if (target && target.type === item.type && spec.stack) {
    const room = spec.stack - target.count;
    if (room <= 0) return { ok: false, reason: 'That stack is full' };
    const moved = Math.min(room, item.count);
    target.count += moved;
    item.count -= moved;
    if (!item.count) put(state, from, null);
    return { ok: true };
  }
  if (target) {
    // Swapping what fills a body slot is done at the trunk; in a list, items trade places.
    if (!isList(to) && !context.atTrunk) return { ok: false, reason: 'Swap gear at the trunk of the car' };
    if (!fits(state, target, from)) return { ok: false, reason: `The ${ITEMS[target.type].name.toLowerCase()} has nowhere to go` };
    put(state, to, item);
    put(state, from, target);
    return { ok: true };
  }
  if (isList(to)) {
    const items = list(state, to);
    if (items.length >= capacity(state, to.area)) return { ok: false, reason: 'No room' };
    // Remove before adding, so an item moved within the same list keeps the right index.
    put(state, from, null);
    items.push(item);
    return { ok: true };
  }
  put(state, from, null);
  put(state, to, item);
  return { ok: true };
}

// The weight he carries, in kilograms, for running and stamina later.
export function carriedWeight(state) {
  const weigh = item => item ? ITEMS[item.type].weight * (item.count ?? 1) + weigh(item.mag) +
    (item.contents ?? []).reduce((sum, inner) => sum + weigh(inner), 0) : 0;
  const { pistol, rifle, mags, backpack, lantern } = state.body;
  return [pistol, rifle, ...mags, backpack, lantern].reduce((sum, item) => sum + weigh(item), 0);
}

// What the body shows, for the gear models: which slots are filled, and with what. A gun in his
// hands (`drawn`) is not in its holster or on his back.
export function visibleGear(state, drawn = null) {
  return {
    pistol: !!state.body.pistol && drawn !== 'pistol',
    rifle: !!state.body.rifle && drawn !== 'rifle',
    mags: state.body.mags.map(mag => mag?.type ?? null),
    backpack: state.body.backpack?.type ?? null,
    lantern: !!state.body.lantern,
    saddlebags: !!state.dog.saddlebags,
  };
}

// ---- Shooting ------------------------------------------------------------------------------

// Rounds left in a gun's magazine (0 when it has none).
export const roundsIn = (state, weapon) => state.body[weapon]?.mag?.rounds ?? 0;

// Spends one round. Returns false when the gun is empty (or not carried).
export function fireRound(state, weapon) {
  const mag = state.body[weapon]?.mag;
  if (!mag || mag.rounds <= 0) return false;
  mag.rounds -= 1;
  return true;
}

// Swaps the gun's magazine for the fullest matching one in his pouches. The one taken out goes
// into that pouch, so empty magazines stay with him to be refilled. Works anywhere.
export function reloadWeapon(state, weapon) {
  const gun = state.body[weapon];
  if (!gun) return { ok: false, reason: 'No gun' };
  const kind = ITEMS[gun.type].magazine;
  const current = gun.mag?.rounds ?? -1;
  let best = -1;
  state.body.mags.forEach((mag, i) => {
    if (mag?.type === kind && mag.rounds > current && (best < 0 || mag.rounds > state.body.mags[best].rounds)) best = i;
  });
  if (best < 0) return { ok: false, reason: current >= ITEMS[kind].rounds ? 'Already full' : 'No loaded magazine' };
  const fresh = state.body.mags[best];
  // A magazine with rounds left goes back in the pouch; an empty one is used up and dropped.
  const dropped = !!gun.mag && gun.mag.rounds === 0;
  state.body.mags[best] = dropped ? null : gun.mag;
  gun.mag = fresh;
  return { ok: true, rounds: fresh.rounds, dropped };
}

// Supplies he can use where he stands: the backpack, the saddlebags with the dog beside him,
// and the trunk when he is at it. Returns where one `type` is, or null.
function findSupply(state, type, { atTrunk = false, dogNear = false } = {}) {
  const lists = [state.body.backpack?.contents];
  if (dogNear || atTrunk) lists.push(state.dog.saddlebags?.contents);
  if (atTrunk) lists.push(state.trunk);
  for (const items of lists) {
    const index = items?.findIndex(item => item.type === type) ?? -1;
    if (index >= 0) return { items, index };
  }
  return null;
}
export function hasSupply(state, type, context) {
  return !!findSupply(state, type, context);
}
// Uses up one `type` (a bandage, a medkit). Returns whether there was one.
export function useSupply(state, type, context) {
  const found = findSupply(state, type, context);
  if (!found) return false;
  const item = found.items[found.index];
  if (item.count > 1) item.count -= 1;
  else found.items.splice(found.index, 1);
  return true;
}

// ---- Lights ------------------------------------------------------------------------------

// The light he carries (lantern or flashlight), or null.
export const carriedLight = state => state.body.lantern ?? null;
// What is left in it, 0-1 (0 with none).
export const lightCharge = state => carriedLight(state)?.charge ?? 0;
// Burns `seconds` of it. Returns the charge left.
export function burnLight(state, seconds) {
  const light = carriedLight(state);
  if (!light) return 0;
  light.charge = Math.max(0, (light.charge ?? 1) - seconds / ITEMS[light.type].burn);
  return light.charge;
}
// Fills the light from its fuel (oil or batteries) where he can reach one (see useSupply).
export function refuelLight(state, context) {
  const light = carriedLight(state);
  if (!light) return { ok: false, reason: 'No light' };
  const fuel = ITEMS[light.type].fuel;
  if (!useSupply(state, fuel, context)) return { ok: false, fuel };
  light.charge = 1;
  return { ok: true, fuel };
}

// ---- Saving -------------------------------------------------------------------------------

const storageKey = seed => `wasteland-inventory-v${VERSION}:${seed}`;

function valid(item, depth = 0) {
  if (item === null) return true;
  if (!item || typeof item !== 'object' || !ITEMS[item.type] || typeof item.id !== 'string') return false;
  if (item.contents && (depth > 0 || !Array.isArray(item.contents) || !item.contents.every(inner => valid(inner, 1) && inner))) return false;
  if (ITEMS[item.type].fuel && item.charge !== undefined && !(item.charge >= 0 && item.charge <= 1)) return false;
  if (ITEMS[item.type].magazine && item.mag !== null && !(valid(item.mag, depth + 1) && item.mag?.type === ITEMS[item.type].magazine)) return false;
  return true;
}
function validState(state) {
  if (!state || state.version !== VERSION || !state.body || !state.dog || !Array.isArray(state.trunk)) return false;
  const { pistol, rifle, mags, backpack, lantern } = state.body;
  if (!Array.isArray(mags) || mags.length !== MAG_POUCHES) return false;
  return [pistol, rifle, ...mags, backpack, lantern, state.dog.saddlebags ?? null].every(item => valid(item)) &&
    state.trunk.every(item => item && valid(item));
}
// Searched wrecks are a side record: bad data there forgets them rather than his gear.
function validWrecks(wrecks) {
  return !!wrecks && typeof wrecks === 'object' && !Array.isArray(wrecks) &&
    Object.values(wrecks).every(items => Array.isArray(items) && items.length <= WRECK_SLOTS && items.every(item => item && valid(item)));
}

// Strict check for portable saves. Do not silently replace damaged imports with starter gear.
export function validInventory(state) {
  return validState(state) && (state.wrecks === undefined || validWrecks(state.wrecks));
}

// The saved inventory for this world, or a new one. Storage can be missing or blocked.
export function loadInventory(seed, storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(storageKey(seed));
    if (raw) {
      const state = JSON.parse(raw);
      if (validState(state)) {
        if (!validWrecks(state.wrecks)) state.wrecks = {};
        // Saved before lights burned: full.
        if (state.body.lantern && state.body.lantern.charge === undefined) state.body.lantern.charge = 1;
        // Saved before there were flashlights: one, with oil and batteries, waits in the trunk.
        if (!state.lights) {
          state.lights = 1;
          const extra = [createItem('flashlight'), createItem('batteries', { count: 2 }), createItem('lamp-oil')];
          state.trunk.push(...extra.slice(0, Math.max(0, TRUNK_SLOTS - state.trunk.length)));
        }
        return state;
      }
    }
  } catch { /* private mode or corrupt data: start fresh */ }
  return startingInventory();
}

export function saveInventory(seed, state, storage = globalThis.localStorage) {
  try {
    storage?.setItem(storageKey(seed), JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
