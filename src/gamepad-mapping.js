// Gamepad layouts. The game reads every controller as the browser's "standard" layout (A, B, X, Y,
// shoulders, triggers, sticks in fixed places; see src/gamepad-controls.js). Controllers the
// browser already reports that way pass straight through. Others (many in D-input, Switch or
// macOS mode, such as 8BitDo pads) are translated: by a layout the player set up in the menu's
// Controller tab, or else by a guess from how the controller reports itself. Saved per
// controller name in local storage. Plain logic, tested in Node (test/gamepad-mapping.test.js).
//
// A binding: { buttons: [source | null] for standard buttons 0-15, axes: [source | null] for
// standard axes 0-3 }. A button source is { button: n }, { axis: n, dir: 1 | -1 } (a direction of
// a stick or hat), or { axis: n, trigger: true } (an analogue trigger resting at -1). An axis
// source is { axis: n, invert: bool }.

// The standard layout's controls, what each does in the game, and the setup order.
export const SLOTS = [
  { kind: 'button', index: 0, name: 'A', use: 'Jump or climb · accelerate' },
  { kind: 'button', index: 1, name: 'B', use: 'Call the car · brake · back' },
  { kind: 'button', index: 2, name: 'X', use: 'Tap to interact · hold to look with the D-pad' },
  { kind: 'button', index: 3, name: 'Y', use: 'Fly or land · handbrake' },
  { kind: 'button', index: 4, name: 'LB', use: 'Reload · fly down · zoom out' },
  { kind: 'button', index: 5, name: 'RB', use: 'Next gun · fly up · zoom in' },
  { kind: 'button', index: 6, name: 'LT', use: 'Aim (draws a gun)' },
  { kind: 'button', index: 7, name: 'RT', use: 'Fire · fly faster' },
  { kind: 'button', index: 8, name: 'Select', use: 'Map' },
  { kind: 'button', index: 9, name: 'Start', use: 'Interact: search, get in or out, board' },
  { kind: 'button', index: 10, name: 'L3', use: 'Heal' },
  { kind: 'button', index: 11, name: 'R3', use: 'Light on or off' },
  { kind: 'axis', index: 2, name: 'Right stick →', use: 'Look left and right', prompt: 'Push the right stick right' },
  { kind: 'axis', index: 3, name: 'Right stick ↓', use: 'Look up and down', prompt: 'Push the right stick down' },
  { kind: 'axis', index: 0, name: 'Left stick →', use: 'Move · steer', prompt: 'Push the left stick right' },
  { kind: 'axis', index: 1, name: 'Left stick ↓', use: 'Move', prompt: 'Push the left stick down' },
  { kind: 'button', index: 12, name: 'D-pad ↑', use: 'Move' },
  { kind: 'button', index: 13, name: 'D-pad ↓', use: 'Move' },
  { kind: 'button', index: 14, name: 'D-pad ←', use: 'Move · steer' },
  { kind: 'button', index: 15, name: 'D-pad →', use: 'Move · steer' },
];
const BUTTONS = 16;
const AXES = 4;
const STORAGE_KEY = 'wasteland-gamepad-v1';

const clamp01 = v => Math.max(0, Math.min(1, v));
const finite = v => (Number.isFinite(v) ? v : 0);

export function identityBinding() {
  return {
    buttons: Array.from({ length: BUTTONS }, (_, i) => ({ button: i })),
    axes: Array.from({ length: AXES }, (_, i) => ({ axis: i, invert: false })),
  };
}

// A guess for a controller that is not in the standard layout. `rest` is its axes when first
// seen, untouched: an axis resting near -1 is an analogue trigger. Buttons keep their numbers;
// the left stick is axes 0 and 1; the right stick is the next two axes that are not triggers;
// the triggers (if they are axes) become LT and RT.
export function guessBinding(raw, rest = raw.axes) {
  const binding = identityBinding();
  const count = raw.axes.length;
  const triggers = [];
  const sticks = [];
  for (let i = 2; i < count; i++) {
    if (finite(rest[i]) < -0.85) triggers.push(i);
    else sticks.push(i);
  }
  binding.axes[2] = sticks.length > 0 ? { axis: sticks[0], invert: false } : null;
  binding.axes[3] = sticks.length > 1 ? { axis: sticks[1], invert: false } : null;
  if (triggers.length >= 2) {
    binding.buttons[6] = { axis: triggers[0], trigger: true };
    binding.buttons[7] = { axis: triggers[1], trigger: true };
  }
  return binding;
}

// How hard a source is pressed, 0-1.
export function sourceValue(raw, source) {
  if (!source) return 0;
  if (source.button !== undefined) {
    const button = raw.buttons[source.button];
    if (!button) return 0;
    return button.pressed ? Math.max(0.6, finite(button.value)) : finite(button.value);
  }
  const v = finite(raw.axes[source.axis]);
  if (source.trigger) return clamp01((v + 1) / 2);
  return clamp01(v * source.dir);
}

// The raw controller read through a binding, as a standard-layout pad.
export function translatePad(raw, binding) {
  return {
    id: raw.id,
    index: raw.index,
    connected: raw.connected,
    mapping: 'standard',
    remapped: true,
    buttons: binding.buttons.map(source => {
      const value = sourceValue(raw, source);
      return { pressed: value > 0.5, value };
    }),
    axes: binding.axes.map(source => (source ? finite(raw.axes[source.axis]) * (source.invert ? -1 : 1) : 0)),
  };
}

// What changed between a controller at rest and now: the control the player just used, or null.
// For a stick slot (`kind` 'axis'), only axes count; the direction pushed sets `invert`.
export function detectSource(rest, now, kind = 'button') {
  if (kind === 'button') {
    for (let i = 0; i < now.buttons.length; i++) {
      const was = rest.buttons[i];
      const is = now.buttons[i];
      if (is && (is.pressed || is.value > 0.5) && !(was && (was.pressed || was.value > 0.5))) return { button: i };
    }
  }
  let best = null;
  for (let i = 0; i < now.axes.length; i++) {
    const from = finite(rest.axes[i]);
    const to = finite(now.axes[i]);
    const moved = Math.abs(to - from);
    if (moved > 0.6 && (!best || moved > best.moved)) best = { i, from, to, moved };
  }
  if (!best) return null;
  if (kind === 'axis') return { axis: best.i, invert: best.to < best.from };
  if (best.from < -0.85 && best.to > -0.2) return { axis: best.i, trigger: true };
  return { axis: best.i, dir: best.to > best.from ? 1 : -1 };
}

export function describeSource(source) {
  if (!source) return 'Not set';
  if (source.button !== undefined) return `Button ${source.button}`;
  if (source.trigger) return `Axis ${source.axis} (trigger)`;
  if (source.dir !== undefined) return `Axis ${source.axis} ${source.dir > 0 ? '+' : '−'}`;
  return `Axis ${source.axis}${source.invert ? ' (inverted)' : ''}`;
}

function validSource(source, kind) {
  if (source === null) return true;
  if (!source || typeof source !== 'object') return false;
  if (kind === 'axis') return Number.isInteger(source.axis) && typeof source.invert === 'boolean';
  if (Number.isInteger(source.button)) return true;
  return Number.isInteger(source.axis) && (source.trigger === true || source.dir === 1 || source.dir === -1);
}
export function validBinding(binding) {
  return !!binding && Array.isArray(binding.buttons) && Array.isArray(binding.axes) &&
    binding.buttons.length === BUTTONS && binding.axes.length === AXES &&
    binding.buttons.every(source => validSource(source, 'button')) && binding.axes.every(source => validSource(source, 'axis'));
}

// Translates controllers for the game and keeps the player's layouts.
export function createGamepadMapper(storage = globalThis.localStorage) {
  let saved = {};
  try {
    const raw = JSON.parse(storage?.getItem(STORAGE_KEY) ?? '{}');
    if (raw && typeof raw === 'object') for (const [id, binding] of Object.entries(raw)) if (validBinding(binding)) saved[id] = binding;
  } catch { saved = {}; }
  // Each controller's axes when first seen, for guessing which are triggers.
  const rests = new Map();
  const write = () => {
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch { /* storage blocked: the layout lasts this visit */ }
  };

  return {
    // 'standard' (the browser's own layout), 'custom' (set up by the player) or 'guessed'.
    kind(raw) {
      if (saved[raw.id]) return 'custom';
      return raw.mapping === 'standard' ? 'standard' : 'guessed';
    },
    binding(raw) {
      if (saved[raw.id]) return saved[raw.id];
      if (raw.mapping === 'standard') return identityBinding();
      if (!rests.has(raw.id)) rests.set(raw.id, [...raw.axes]);
      return guessBinding(raw, rests.get(raw.id));
    },
    translate(raw) {
      if (!raw) return raw;
      if (!saved[raw.id] && raw.mapping === 'standard') return raw;
      return translatePad(raw, this.binding(raw));
    },
    // Sets one control (`slot` from SLOTS) to a source, starting from the current layout.
    assign(raw, slot, source) {
      const binding = structuredClone(this.binding(raw));
      const list = slot.kind === 'axis' ? binding.axes : binding.buttons;
      // A button now used here is taken off any other control it was on.
      if (source && slot.kind === 'button') {
        binding.buttons.forEach((other, i) => {
          if (i !== slot.index && other && JSON.stringify(other) === JSON.stringify(source)) binding.buttons[i] = null;
        });
      }
      list[slot.index] = source;
      saved[raw.id] = binding;
      write();
    },
    reset(raw) {
      delete saved[raw.id];
      write();
    },
  };
}
