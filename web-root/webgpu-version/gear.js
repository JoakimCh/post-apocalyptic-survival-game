import { settlementWrecks } from './settlement-models.js?v=native-112-handling';
import { CHUNK_SIZE } from '../shared/terrain.js?v=roadside-28';
import { WRECK_TYPES, wrecksForChunk } from '../shared/road-furniture.js?v=roadside-28';
import { furnitureClear } from '../shared/furniture-clearance.js?v=roadside-28';
import { loadInventory, saveInventory, searchWreck, wreckSearched } from '../shared/inventory.js?v=roadside-28';
import { createInventoryPanel } from '../shared/inventory-panel.js?v=roadside-28';
import { rollLoot, wreckId } from '../shared/wreck-loot.js?v=roadside-28';

// His gear and the wrecks he can search, as in the original (shared/inventory.js,
// inventory-panel.js, wreck-loot.js; saved per world in this browser, shared with the original).
// `state()` gives { x, z, onFoot, car: { x, z, yaw } | null, dog: { x, z } | null }.
const WRECK_REACH = 1.4;
const TRUNK_REACH = 2.2;

export function createGear({ seed, saveId = seed, world, dialog, state, onOpenChange = () => {} }) {
  const inventory = loadInventory(saveId);
  const chunks = new Map();
  let near = null;
  let checkAt = 0;
  // A chunk's wrecks that stand clear of stops, towns and the railway, as the terrain shows them.
  function wrecksIn(cx, cz) {
    const key = `${cx},${cz}`;
    let list = chunks.get(key);
    if (!list) {
      list = wrecksForChunk(cx, cz, seed, world).filter(wreck => furnitureClear(wreck.x, wreck.z, seed, world));
      list.push(...settlementWrecks(world, cx, cz));
      if (chunks.size > 64) chunks.clear();
      chunks.set(key, list);
    }
    return list;
  }
  function update(now) {
    if (now < checkAt) return near;
    checkAt = now + 200;
    const { x, z, onFoot } = state();
    near = null;
    if (!onFoot) return near;
    let best = WRECK_REACH;
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    for (let j = cz - 1; j <= cz + 1; j++) {
      for (let i = cx - 1; i <= cx + 1; i++) {
        for (const wreck of wrecksIn(i, j)) {
          // Distance from the wreck's outline, in its own frame.
          const { length, width } = WRECK_TYPES[wreck.style] ?? WRECK_TYPES[1];
          const dx = x - wreck.x;
          const dz = z - wreck.z;
          const cos = Math.cos(wreck.yaw);
          const sin = Math.sin(wreck.yaw);
          const across = Math.abs(dx * cos - dz * sin) - width / 2;
          const along = Math.abs(dx * sin + dz * cos) - length / 2;
          const distance = Math.hypot(Math.max(across, 0), Math.max(along, 0));
          if (distance < best) {
            best = distance;
            near = { wreck, id: wreckId(wreck), searched: wreckSearched(inventory, wreckId(wreck)) };
          }
        }
      }
    }
    return near;
  }
  function context() {
    const { x, z, onFoot, car, dog } = state();
    // The trunk is at the back of the car (its backward axis is (sin yaw, cos yaw)).
    const atTrunk = Boolean(onFoot && car &&
      Math.hypot(x - (car.x + Math.sin(car.yaw) * 2.3), z - (car.z + Math.cos(car.yaw) * 2.3)) < TRUNK_REACH);
    const dogNear = Boolean(onFoot && dog && Math.hypot(dog.x - x, dog.z - z) < 4);
    const wreck = onFoot && near && wreckSearched(inventory, near.id) ? near.id : null;
    return { atTrunk, dogNear, wreck };
  }
  const panel = createInventoryPanel({
    dialog, getState: () => inventory, getContext: context,
    onChange: () => saveInventory(saveId, inventory),
  });
  dialog.querySelector('#inventory-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => onOpenChange(false));
  function open() {
    if (dialog.open) return;
    panel.show();
    onOpenChange(true);
  }
  return {
    inventory,
    save: () => saveInventory(saveId, inventory),
    context,
    get open() { return dialog.open; },
    get near() { return near; },
    update,
    show: open,
    toggle() { if (dialog.open) dialog.close(); else open(); },
    // Searches the wreck within reach (the same loot every time for the same wreck), then shows
    // what is in it. Returns a line for the HUD, or null when no wreck is in reach.
    search() {
      if (!near) return null;
      checkAt = 0;
      let note = '';
      if (!wreckSearched(inventory, near.id)) {
        const items = searchWreck(inventory, near.id, rollLoot(seed, near.wreck));
        saveInventory(saveId, inventory);
        near.searched = true;
        if (!items.length) note = 'Picked clean long ago';
      }
      open();
      return note;
    },
  };
}
