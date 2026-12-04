import { createGamepadControls } from './gamepad-controls.js?v=mountain-river-1';
import { createTouchStick } from './touch-stick.js?v=mountain-river-1';

const MOVEMENT_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE',
  'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ShiftLeft', 'ShiftRight',
]);

// Combines keyboard, on-screen buttons, the touch stick, pointer look, and gamepads.
export function createExplorerInput({ canvas, stickElement, gamepadHint, canLook, look, gamepadMapper = null }) {
  const keyboard = new Set();
  const touch = new Map();
  const stick = createTouchStick(stickElement);
  const readPad = createGamepadControls(gamepadMapper);
  // While the menu sets up a controller, its buttons do nothing in the game.
  let padPaused = false;
  let gamepadAvailable = typeof navigator.getGamepads === 'function';
  const held = (...codes) => codes.some(code => keyboard.has(code) || touch.has(code));
  const axis = (plus, minus) => Number(held(...plus)) - Number(held(...minus));

  for (const button of document.querySelectorAll('[data-key]')) {
    const code = button.dataset.key;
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
    // Returns true when the key is one the explorer tracks while held.
    press(code) {
      if (!MOVEMENT_KEYS.has(code) && code !== 'Space') return false;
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
      const keysX = axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']);
      const keysZ = axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']);
      const analog = !keysX && !keysZ;
      const flight = this.flight(pad);
      return {
        x: keysX || stick.axes.x || pad.moveX,
        z: keysZ || stick.axes.y || pad.moveZ,
        analog,
        run: held('ShiftLeft', 'ShiftRight'),
        fast: flight.fast,
        boost: flight.boost,
        rise: flight.y,
      };
    },
    flight(pad) {
      // The last quarter of stick travel ramps from cruising up to top speed.
      const t = Math.max(0, Math.min(1, (Math.hypot(stick.axes.x, stick.axes.y) - 0.75) / 0.25));
      return {
        x: axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']) || stick.axes.x || pad.moveX,
        y: axis(['KeyE'], ['KeyQ']) || pad.climb,
        z: axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']) || stick.axes.y || pad.moveZ,
        fast: held('ShiftLeft', 'ShiftRight') || pad.fast,
        boost: t * t * (3 - 2 * t),
      };
    },
    // True while a finger or the mouse is dragging the view.
    get looking() {
      return lookPointer !== null;
    },
    drive(pad) {
      return {
        forward: axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']) || -stick.axes.y || pad.drive,
        steer: axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']) || stick.axes.x || pad.steer,
        handbrake: held('Space') || pad.handbrake,
      };
    },
    clear() {
      keyboard.clear();
      for (const button of document.querySelectorAll('[data-key]')) {
        const pointer = touch.get(button.dataset.key);
        if (pointer !== undefined && button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer);
      }
      touch.clear();
      stick.reset();
      if (lookPointer !== null && canvas.hasPointerCapture(lookPointer)) canvas.releasePointerCapture(lookPointer);
      lookPointer = null;
    },
  };
}
