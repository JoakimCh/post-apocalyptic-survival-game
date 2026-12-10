import { createGamepadControls } from '../shared/gamepad-controls.js?v=roadside-22';

// Keyboard, mouse, touch and controller. Keys are read as actions through the player's bindings
// (`bindings`, shared/key-bindings.js, set in the menu's Keyboard tab); controllers through the
// original's controls (shared/gamepad-controls.js) and the player's layout (`mapper`,
// shared/gamepad-mapping.js, set in the Controller tab).
export function setupInput(canvas, stick, rise, sink, { bindings, mapper = null } = {}) {
  const keys = new Set();
  // One-shot actions pressed since the last poll: a quick tap can start and end between frames.
  const tapped = new Set();
  const look = { x: 0, y: 0 };
  let currentLook;
  let currentStick;
  let sx = 0;
  let sz = 0;
  let vertical = 0;
  let padPaused = false;
  const readPad = createGamepadControls(mapper);
  const focus = () => canvas.focus({ preventScroll: true });

  addEventListener('keydown', event => {
    if (event.target.matches('input, select, textarea, button, summary') || document.querySelector('dialog[open]')) return;
    const action = bindings?.action(event.code);
    if (!action) return;
    event.preventDefault();
    keys.add(action);
    if (!event.repeat) tapped.add(action);
  });
  addEventListener('keyup', event => {
    const action = bindings?.action(event.code);
    if (action) keys.delete(action);
  });
  addEventListener('blur', () => { keys.clear(); vertical = 0; sx = sz = 0; });

  canvas.addEventListener('pointerdown', event => {
    if (currentLook !== undefined || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    currentLook = { id: event.pointerId, x: event.clientX, y: event.clientY };
    focus();
  });
  canvas.addEventListener('pointermove', event => {
    if (currentLook?.id !== event.pointerId) return;
    look.x += event.clientX - currentLook.x;
    look.y += event.clientY - currentLook.y;
    currentLook.x = event.clientX;
    currentLook.y = event.clientY;
  });
  canvas.addEventListener('lostpointercapture', event => {
    if (currentLook?.id === event.pointerId) currentLook = undefined;
  });

  const thumb = stick.querySelector('span');
  function drag(event) {
    if (event.pointerId !== currentStick) return;
    const rect = stick.getBoundingClientRect();
    let x = event.clientX - (rect.x + rect.width / 2);
    let y = event.clientY - (rect.y + rect.height / 2);
    const limit = 35;
    const normalizer = Math.max(limit, Math.hypot(x, y));
    sx = x / normalizer;
    sz = y / normalizer;
    thumb.style.transform = `translate(${sx * limit}px, ${sz * limit}px)`;
  }
  stick.addEventListener('pointerdown', event => {
    if (currentStick !== undefined) return;
    currentStick = event.pointerId;
    stick.setPointerCapture(event.pointerId);
    drag(event);
  });
  stick.addEventListener('pointermove', drag);
  stick.addEventListener('lostpointercapture', event => {
    if (currentStick !== event.pointerId) return;
    currentStick = undefined;
    sx = sz = 0;
    thumb.style.transform = '';
  });

  for (const [button, direction] of [[rise, 1], [sink, -1]]) {
    button.addEventListener('pointerdown', event => {
      vertical = direction;
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener('lostpointercapture', () => { if (vertical === direction) vertical = 0; });
  }

  const pressedOnce = id => tapped.has(id);
  const held = id => Number(keys.has(id));
  const poll = () => {
    const pad = readPad(navigator.getGamepads?.() ?? [], !padPaused);
    const result = {
      x: sx + held('right') - held('left') + pad.moveX,
      z: sz + held('back') - held('forward') + pad.moveZ,
      y: vertical + held('flyUp') + held('jump') - held('flyDown') + pad.climb,
      lookX: look.x, lookY: look.y, padX: pad.lookX, padY: pad.lookY,
      fast: Boolean(held('run') || pad.fast),
      toggle: pressedOnce('flight') || pad.flyToggle,
      interact: pressedOnce('interact') || pad.interact,
      car: pressedOnce('summon') || pad.summon,
      map: pressedOnce('map') || pad.toggleMap,
      gear: pressedOnce('gear'),
      handbrake: Boolean(held('jump') || pad.handbrake),
      pad,
    };
    tapped.clear();
    look.x = look.y = 0;
    return result;
  };
  // The Controller tab holds the pad while a button is being set.
  poll.pausePad = paused => { padPaused = paused; };
  return poll;
}
