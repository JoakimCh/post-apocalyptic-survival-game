// Flying speed in metres per second for a camera `clearance` metres above the floor under it:
// walking pace indoors and along the street, 64 m/s at 100 m, and 250 m/s from about 800 m.
export const FLIGHT_SPEED = Object.freeze({ floor: 4, perMetreLow: 0.6, lowLimit: 100, perMetreHigh: 0.27, max: 250 });
export function flightSpeed(clearance) {
  const { floor, perMetreLow, lowLimit, perMetreHigh, max } = FLIGHT_SPEED;
  const above = Math.max(0, clearance);
  return Math.min(max, floor + perMetreLow * Math.min(above, lowLimit) + perMetreHigh * Math.max(0, above - lowLimit));
}

export function setupInput(canvas, stick, rise, sink) {
  const keys = new Set();
  const look = { x: 0, y: 0 };
  let currentLook;
  let currentStick;
  let sx = 0;
  let sz = 0;
  let vertical = 0;
  const focus = () => canvas.focus({ preventScroll: true });

  addEventListener('keydown', event => {
    if (event.target.matches('input, select, textarea, button, summary') || document.querySelector('dialog[open]')) return;
    if (['KeyW','KeyA','KeyS','KeyD','Space','ControlLeft','ShiftLeft','ShiftRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyF'].includes(event.code)) {
      event.preventDefault();
      keys.add(event.code);
    }
  });
  addEventListener('keyup', event => keys.delete(event.code));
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

  let previousToggle = false;
  const axis = value => Math.abs(value ?? 0) > 0.16 ? value : 0;
  const press = key => Number(keys.has(key));
  return () => {
    const pad = navigator.getGamepads?.().find(p => p?.connected);
    const toggleKey = Boolean(press('KeyF') || pad?.buttons[3]?.pressed);
    const result = {
      x: sx + press('KeyD') + press('ArrowRight') - press('KeyA') - press('ArrowLeft') + axis(pad?.axes[0]),
      z: sz + press('KeyS') + press('ArrowDown') - press('KeyW') - press('ArrowUp') + axis(pad?.axes[1]),
      y: vertical + press('Space') - press('ControlLeft') + Number(Boolean(pad?.buttons[7]?.pressed)) - Number(Boolean(pad?.buttons[6]?.pressed)),
      lookX: look.x, lookY: look.y, padX: axis(pad?.axes[2]), padY: axis(pad?.axes[3]),
      fast: Boolean(press('ShiftLeft') || press('ShiftRight') || pad?.buttons[10]?.pressed),
      toggle: toggleKey && !previousToggle,
    };
    previousToggle = toggleKey;
    look.x = look.y = 0;
    return result;
  };
}
