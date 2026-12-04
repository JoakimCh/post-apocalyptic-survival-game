import { SLOTS, describeSource, detectSource } from './gamepad-mapping.js?v=mountain-river-1';

// The menu's Controller tab: which controller is connected and how the game reads it, a live
// view of its raw buttons and sticks, and a list of the game's controls, each of which can be
// set by pressing the button wanted ("Change", or "Set up all" to go through every one).
// While a control is being set, the controller does nothing else in the game.

const snapshot = pad => ({
  buttons: pad.buttons.map(button => ({ pressed: button.pressed, value: button.value })),
  axes: [...pad.axes],
});
// True once every button is up and every axis is back near where it rested.
const settled = (rest, pad) => pad.buttons.every(button => !button.pressed && button.value < 0.3) &&
  pad.axes.every((value, i) => Math.abs(value - (rest.axes[i] ?? 0)) < 0.3);

export function createGamepadMenu({ panel, mapper, pausePad, isVisible }) {
  const status = panel.querySelector('#pad-status');
  const live = panel.querySelector('#pad-live');
  const list = panel.querySelector('#pad-slots');
  const prompt = panel.querySelector('#pad-prompt');
  const setupAll = panel.querySelector('#pad-setup-all');
  const skip = panel.querySelector('#pad-skip');
  const cancel = panel.querySelector('#pad-cancel');
  const reset = panel.querySelector('#pad-reset');

  const rows = new Map();
  for (const slot of SLOTS) {
    const row = document.createElement('tr');
    const change = document.createElement('button');
    change.type = 'button';
    change.className = 'photo-button';
    change.textContent = 'Change';
    change.addEventListener('click', () => begin([slot]));
    row.innerHTML = `<th scope="row">${slot.name}</th><td>${slot.use}</td><td class="pad-source"></td><td></td>`;
    row.lastElementChild.append(change);
    list.append(row);
    rows.set(slot, { row, source: row.querySelector('.pad-source'), change });
  }

  // Setting controls: the ones still to do, the controller at rest, and whether it must be let
  // go of before the next control is read.
  let queue = [];
  let rest = null;
  let waitRelease = false;
  let shownId = null;
  let shownKind = null;

  const currentPad = () => {
    let pads = [];
    try {
      pads = navigator.getGamepads?.() ?? [];
    } catch { /* not allowed here */ }
    return [...pads].find(pad => pad?.connected) ?? null;
  };

  function begin(slots) {
    const pad = currentPad();
    if (!pad) return;
    queue = [...slots];
    rest = null;
    waitRelease = true;
    pausePad(true);
    showPrompt();
  }
  function finish() {
    queue = [];
    rest = null;
    pausePad(false);
    showPrompt();
  }
  function showPrompt() {
    const slot = queue[0];
    const busy = Boolean(slot);
    prompt.hidden = !busy;
    skip.hidden = !busy;
    cancel.hidden = !busy;
    setupAll.hidden = busy;
    reset.hidden = busy;
    for (const [other, entry] of rows) {
      entry.row.classList.toggle('pad-active', other === slot);
      entry.change.disabled = busy;
    }
    if (!busy) return;
    prompt.textContent = waitRelease
      ? 'Let go of the controller…'
      : `${slot.prompt ?? `Press the button for ${slot.name}`} (${slot.use}). ${queue.length > 1 ? `${queue.length - 1} more after this.` : ''}`;
  }
  setupAll.addEventListener('click', () => begin(SLOTS));
  skip.addEventListener('click', () => {
    queue.shift();
    waitRelease = true;
    if (!queue.length) finish();
    else showPrompt();
  });
  cancel.addEventListener('click', finish);
  reset.addEventListener('click', () => {
    const pad = currentPad();
    if (pad) mapper.reset(pad);
    shownId = null;
  });

  function render(pad) {
    if (!pad) {
      status.textContent = 'No controller found. Connect one and press any button on it.';
      live.textContent = '';
      for (const entry of rows.values()) entry.source.textContent = '—';
      shownId = null;
      return;
    }
    const kind = mapper.kind(pad);
    const layout = {
      standard: 'the browser knows its layout',
      guessed: 'layout guessed, since the browser does not know this controller; set up any control that is wrong',
      custom: 'your own layout',
    }[kind];
    status.textContent = `${pad.id.trim()} · ${layout}`;
    const down = pad.buttons.flatMap((button, i) => (button.pressed || button.value > 0.5 ? [i] : []));
    const axes = pad.axes.map((value, i) => `${i}: ${value >= 0 ? ' ' : ''}${value.toFixed(2)}`).join('  ');
    live.textContent = `Buttons held: ${down.length ? down.join(', ') : 'none'} (of ${pad.buttons.length})\nAxes  ${axes}`;
    if (shownId === pad.id && shownKind === kind && !queue.length) return;
    shownId = pad.id;
    shownKind = kind;
    const binding = mapper.binding(pad);
    for (const [slot, entry] of rows) {
      entry.source.textContent = describeSource((slot.kind === 'axis' ? binding.axes : binding.buttons)[slot.index]);
    }
  }

  function poll() {
    const pad = currentPad();
    render(pad);
    const slot = queue[0];
    if (!slot) return;
    if (!pad) return finish();
    if (waitRelease) {
      // The axes the controller rests at are taken once nothing is held.
      const candidate = snapshot(pad);
      if (pad.buttons.every(button => !button.pressed && button.value < 0.3) && (!rest || settled(rest, pad))) {
        rest ??= candidate;
        waitRelease = false;
        showPrompt();
      }
      return;
    }
    const source = detectSource(rest, snapshot(pad), slot.kind);
    if (!source) return;
    mapper.assign(pad, slot, source);
    queue.shift();
    waitRelease = true;
    if (!queue.length) finish();
    else showPrompt();
  }

  (function frame() {
    if (isVisible()) poll();
    else if (queue.length) finish();
    requestAnimationFrame(frame);
  })();
}
