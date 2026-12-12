// A short tap advances one slot. Holding reveals the options above the
// thumb. Pointer capture keeps dragging separate from looking and moving.
const HOLD_MS = 250;
const SLOP = 12;

export function setupTouchPicker(button, tray, { choices, choose, cycle }) {
  let press;

  function cancel() {
    if (!press) return;
    clearTimeout(press.timer);
    press = null;
    tray.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    button.classList.remove('pressed');
  }

  function highlight(x, y) {
    const { bounds, items } = press;
    // Tolerate a little overshoot above the row. Return to the button to cancel.
    const inside = y < bounds.bottom + 6 && y >= bounds.top - 32 &&
      x >= bounds.left - 10 && x <= bounds.right + 10;
    const column = Math.floor((x - bounds.left) * items.length / bounds.width);
    const index = inside ? Math.max(0, Math.min(items.length - 1, column)) : -1;
    if (press.index === index) return;
    press.index = index;
    for (let i = 0; i < items.length; i++) tray.children[i].classList.toggle('selected', i === index);
  }

  function reveal() {
    clearTimeout(press.timer);
    press.items = choices();
    if (!press.items.length) return;
    tray.replaceChildren(...press.items.map(item => {
      const label = document.createElement('span');
      label.textContent = item.label;
      return label;
    }));
    const anchor = button.getBoundingClientRect();
    tray.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    // Clamp to the viewport on both thumb layouts. Read geometry once per hold.
    const width = tray.offsetWidth;
    const left = Math.min(innerWidth - width - 8, Math.max(8, anchor.left + (anchor.width - width) / 2));
    tray.style.left = left + 'px';
    tray.style.top = Math.max(4, anchor.top - tray.offsetHeight - 14) + 'px';
    press.bounds = tray.getBoundingClientRect();
  }

  button.addEventListener('pointerdown', event => {
    if (press || event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    button.classList.add('pressed');
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, timer: setTimeout(reveal, HOLD_MS) };
  });
  button.addEventListener('pointermove', event => {
    if (event.pointerId !== press?.id) return;
    if (!press.items && press.y - event.clientY > SLOP) reveal();
    if (press.bounds) highlight(event.clientX, event.clientY);
  });
  button.addEventListener('pointerup', event => {
    if (event.pointerId !== press?.id) return;
    if (!press.items && press.y - event.clientY > SLOP) reveal();
    if (press.bounds) highlight(event.clientX, event.clientY);
    const item = press.items?.[press.index];
    const tap = !press.items && Math.hypot(event.clientX - press.x, event.clientY - press.y) <= SLOP;
    cancel();
    if (item) choose(item.value);
    else if (tap) cycle();
  });
  for (const type of ['lostpointercapture', 'pointercancel']) {
    button.addEventListener(type, event => { if (event.pointerId === press?.id) cancel(); });
  }
  button.addEventListener('contextmenu', event => event.preventDefault());
  // Keyboard and assistive activation have no pointerup.
  button.addEventListener('click', event => { if (!event.detail && !event.pointerType) cycle(); });
  return cancel;
}
