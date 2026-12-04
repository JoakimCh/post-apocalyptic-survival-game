// Keyboard bindings. Every key the game reads goes through an action here, so the player can set
// any of them in the menu's Keyboard tab. Each action has two slots (most have an arrow-key or
// right-hand alternative by default). Only the player's changes are saved, per device, in local
// storage; an action without changes follows the defaults, so new defaults reach old saves.
// Escape stays fixed: it always opens the menu or backs out. Plain logic, tested in Node
// (test/key-bindings.test.js).

// `hold` actions are read while held (movement); the rest fire once per press.
export const KEY_ACTIONS = [
  { id: 'forward', group: 'Move', name: 'Forward · accelerate', keys: ['KeyW', 'ArrowUp'], hold: true },
  { id: 'back', group: 'Move', name: 'Back · brake or reverse', keys: ['KeyS', 'ArrowDown'], hold: true },
  { id: 'left', group: 'Move', name: 'Left · steer left', keys: ['KeyA', 'ArrowLeft'], hold: true },
  { id: 'right', group: 'Move', name: 'Right · steer right', keys: ['KeyD', 'ArrowRight'], hold: true },
  { id: 'run', group: 'Move', name: 'Run · fly faster', keys: ['ShiftLeft', 'ShiftRight'], hold: true },
  { id: 'jump', group: 'Move', name: 'Jump or climb · handbrake', keys: ['Space', null], hold: true },
  { id: 'flyDown', group: 'Move', name: 'Fly down', keys: ['KeyQ', null], hold: true },
  { id: 'flyUp', group: 'Move', name: 'Fly up', keys: ['KeyE', null], hold: true },
  { id: 'interact', group: 'Act', name: 'Interact: search, get in or out, board', keys: ['KeyF', 'Enter'] },
  { id: 'summon', group: 'Act', name: 'Call the car', keys: ['KeyC', null] },
  { id: 'flight', group: 'Act', name: 'Fly or land', keys: ['KeyG', null] },
  { id: 'pistol', group: 'Act', name: 'Draw the pistol', keys: ['Digit1', null] },
  { id: 'rifle', group: 'Act', name: 'Draw the rifle', keys: ['Digit2', null] },
  { id: 'reload', group: 'Act', name: 'Reload', keys: ['KeyR', null] },
  { id: 'heal', group: 'Act', name: 'Heal (bandage or medkit)', keys: ['KeyH', null] },
  { id: 'light', group: 'Act', name: 'Light on or off', keys: ['KeyL', null] },
  { id: 'sleep', group: 'Act', name: 'Sleep in the car at night', keys: ['KeyZ', null] },
  { id: 'map', group: 'Screens', name: 'Map', keys: ['KeyM', null] },
  { id: 'gear', group: 'Screens', name: 'Gear', keys: ['KeyI', null] },
];
export const SLOTS_PER_ACTION = 2;
// Keys that cannot be bound: Escape is the way out of everything, Tab moves focus in menus.
export const RESERVED_KEYS = new Set(['Escape', 'Tab']);
const STORAGE_KEY = 'wasteland-keys-v1';
const byId = new Map(KEY_ACTIONS.map(action => [action.id, action]));

const NAMED = {
  Space: 'Space', Enter: 'Enter', Backspace: 'Backspace', CapsLock: 'Caps Lock',
  ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl',
  AltLeft: 'Left Alt', AltRight: 'Right Alt', MetaLeft: 'Left Meta', MetaRight: 'Right Meta',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: '\\',
  PageUp: 'Page Up', PageDown: 'Page Down', Home: 'Home', End: 'End', Insert: 'Insert', Delete: 'Delete',
};
// A short label for a key code, as printed on the key where possible.
export function keyLabel(code) {
  if (!code) return '—';
  if (NAMED[code]) return NAMED[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad/.test(code)) return `Num ${code.slice(6)}`;
  return code;
}

const validCode = code => code === null || (typeof code === 'string' && /^[A-Za-z0-9]{1,24}$/.test(code) && !RESERVED_KEYS.has(code));

export function createKeyBindings(storage = globalThis.localStorage) {
  // The player's changes: action id -> its slots.
  let changed = {};
  try {
    const raw = JSON.parse(storage?.getItem(STORAGE_KEY) ?? '{}');
    if (raw && typeof raw === 'object') {
      for (const [id, keys] of Object.entries(raw)) {
        if (byId.has(id) && Array.isArray(keys) && keys.length === SLOTS_PER_ACTION && keys.every(validCode)) changed[id] = keys;
      }
    }
  } catch { changed = {}; }
  let lookup = null;
  const write = () => {
    lookup = null;
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(changed));
    } catch { /* storage blocked: the keys last this visit */ }
  };
  const keysOf = id => changed[id] ?? byId.get(id).keys;
  // Which action each key does. A key the player moved onto one action leaves its default one,
  // so defaults never fire alongside the player's choice.
  const table = () => {
    if (lookup) return lookup;
    lookup = new Map();
    for (const action of KEY_ACTIONS) {
      for (const code of keysOf(action.id)) if (code && !lookup.has(code)) lookup.set(code, action.id);
    }
    return lookup;
  };
  const listeners = new Set();
  const changedNow = () => {
    write();
    for (const listener of listeners) listener();
  };

  return {
    // The two keys of an action (null where a slot is empty).
    keys: id => [...keysOf(id)],
    // The action a key does, or null.
    action: code => table().get(code) ?? null,
    isHold: code => Boolean(byId.get(table().get(code))?.hold),
    // The first key of an action as a label, for help text and prompts.
    label: id => keyLabel(keysOf(id).find(Boolean) ?? null),
    // Sets one slot. The key is taken off any other action or slot it was on.
    assign(id, slot, code) {
      if (!byId.has(id) || slot < 0 || slot >= SLOTS_PER_ACTION || !validCode(code)) return false;
      if (code) {
        for (const action of KEY_ACTIONS) {
          const keys = keysOf(action.id);
          if (keys.includes(code)) changed[action.id] = keys.map(other => (other === code ? null : other));
        }
      }
      const keys = [...keysOf(id)];
      keys[slot] = code;
      changed[id] = keys;
      changedNow();
      return true;
    },
    clear(id, slot) {
      return this.assign(id, slot, null);
    },
    reset() {
      changed = {};
      changedNow();
    },
    // True when the action's keys differ from the defaults.
    custom: id => Boolean(changed[id]) && changed[id].some((code, i) => code !== byId.get(id).keys[i]),
    onChange(listener) {
      listeners.add(listener);
    },
  };
}
