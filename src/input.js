import { createGamepadControls } from './gamepad-controls.js?v=rail-route-2';
import { createTouchStick } from './touch-stick.js?v=rail-route-2';

// Combines keyboard, on-screen buttons, the touch stick, pointer look, and gamepads. Keys are
// read through the player's bindings (`keys`, src/key-bindings.js) as actions.
export function createExplorerInput({ canvas, stickElement, gamepadHint, canLook, look, keys, gamepadMapper = null }) {
  const keyboard = new Set();
  // On-screen buttons hold actions directly ("flyUp", "jump"), whatever keys are bound.
  const touch = new Map();
  const stick = createTouchStick(stickElement);
  const readPad = createGamepadControls(gamepadMapper);
  // While the menu sets up a controller, its buttons do nothing in the game.
  let padPaused = false;
  let gamepadAvailable = typeof navigator.getGamepads === 'function';
  const held = (...actions) => actions.some(action => touch.has(action) || keys.keys(action).some(code => code && keyboard.has(code)));
  const axis = (plus, minus) => Number(held(plus)) - Number(held(minus));

  for (const button of document.querySelectorAll('[data-action]')) {
    const code = button.dataset.action;
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      if (touch.has(code)) return;
      touch.set(code, event.pointerId);
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener('lostpointercapture', event => {
      if (touch.get(code) === event.pointerId) touch.delete(code);
    });
  }

  let lookPointer = null;
  let lastX;
  let lastY;
  canvas.addEventListener('pointerdown', event => {
    if (!canLook() || event.button !== 0 || lookPointer !== null) return;
    lookPointer = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(lookPointer);
  });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerId !== lookPointer || !canLook()) return;
    look(event.clientX - lastX, event.clientY - lastY);
    lastX = event.clientX;
    lastY = event.clientY;
  });
  canvas.addEventListener('lostpointercapture', () => { lookPointer = null; });

  return {
    held,
    // Returns true when the key does an action the explorer tracks while held.
    press(code) {
      if (!keys.isHold(code)) return false;
      keyboard.add(code);
      return true;
    },
    release(code) {
      keyboard.delete(code);
    },
    pausePad(paused) {
      padPaused = paused;
    },
    pollGamepad() {
      const focused = !document.hidden && document.hasFocus();
      let pads;
      if (focused && gamepadAvailable) {
        try {
          pads = navigator.getGamepads();
        } catch {
          gamepadAvailable = false;
        }
      }
      const state = readPad(pads, focused && !padPaused);
      if (!padPaused && gamepadHint.hidden === state.connected) gamepadHint.hidden = !state.connected;
      return state;
    },
    // On foot: walk with keys (Shift runs) or the stick. In flight the same keys and stick fly.
    walk(pad) {
      const keysX = axis('right', 'left');
      const keysZ = axis('back', 'forward');
      const analog = !keysX && !keysZ;
      const flight = this.flight(pad);
      return {
        x: keysX || stick.axes.x || pad.moveX,
        z: keysZ || stick.axes.y || pad.moveZ,
        analog,
        run: held('run'),
        fast: flight.fast,
        boost: flight.boost,
        rise: flight.y,
      };
    },
    flight(pad) {
      // The last quarter of stick travel ramps from cruising up to top speed.
      const t = Math.max(0, Math.min(1, (Math.hypot(stick.axes.x, stick.axes.y) - 0.75) / 0.25));
      return {
        x: axis('right', 'left') || stick.axes.x || pad.moveX,
        y: axis('flyUp', 'flyDown') || pad.climb,
        z: axis('back', 'forward') || stick.axes.y || pad.moveZ,
        fast: held('run') || pad.fast,
        boost: t * t * (3 - 2 * t),
      };
    },
    // True while a finger or the mouse is dragging the view.
    get looking() {
      return lookPointer !== null;
    },
    drive(pad) {
      return {
        forward: axis('forward', 'back') || -stick.axes.y || pad.drive,
        steer: axis('right', 'left') || stick.axes.x || pad.steer,
        handbrake: held('jump') || pad.handbrake,
      };
    },
    clear() {
      keyboard.clear();
      for (const button of document.querySelectorAll('[data-action]')) {
        const pointer = touch.get(button.dataset.action);
        if (pointer !== undefined && button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer);
      }
      touch.clear();
      stick.reset();
      if (lookPointer !== null && canvas.hasPointerCapture(lookPointer)) canvas.releasePointerCapture(lookPointer);
      lookPointer = null;
    },
  };
}
