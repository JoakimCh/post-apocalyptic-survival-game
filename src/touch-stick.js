export function radialInput(x, y, deadZone = 0.1) {
  const length = Math.hypot(x, y);
  if (!Number.isFinite(length) || length <= deadZone) return { x: 0, y: 0 };
  const scale = Math.min(1, (length - deadZone) / (1 - deadZone)) / length;
  return { x: x * scale, y: y * scale };
}

export function createTouchStick(element) {
  const base = element.querySelector('.stick-base');
  const thumb = element.querySelector('.stick-thumb');
  let pointerId = null;
  let originX;
  let originY;
  let travel;
  const axes = { x: 0, y: 0 };

  function reset() {
    const previous = pointerId;
    pointerId = null;
    axes.x = 0;
    axes.y = 0;
    element.removeAttribute('data-active');
    thumb.style.transform = '';
    base.style.left = '';
    base.style.top = '';
    if (previous !== null && element.hasPointerCapture(previous)) element.releasePointerCapture(previous);
  }

  element.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointerId !== null) return;
    event.preventDefault();
    pointerId = event.pointerId;
    originX = event.clientX;
    originY = event.clientY;
    const bounds = element.getBoundingClientRect();
    travel = base.offsetWidth * 0.36;
    base.style.left = `${originX - bounds.left}px`;
    base.style.top = `${originY - bounds.top}px`;
    element.setAttribute('data-active', '');
    element.setPointerCapture(pointerId);
  });
  element.addEventListener('pointermove', event => {
    if (event.pointerId !== pointerId) return;
    const x = (event.clientX - originX) / travel;
    const y = (event.clientY - originY) / travel;
    Object.assign(axes, radialInput(x, y));
    const length = Math.max(1, Math.hypot(x, y));
    thumb.style.transform = `translate(${x / length * travel}px, ${y / length * travel}px)`;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    element.addEventListener(type, event => {
      if (event.pointerId === pointerId) reset();
    });
  }
  return { axes, reset };
}
