import { carRecords, RIDE } from './car-model.js?v=native-104-fastback';
import { survivorRecords, dogRecords } from './figures.js?v=native-104-fastback';
import { WHEEL_ANCHOR, WHEEL_LAYOUT, WHEEL_RADIUS } from '../shared/car-physics.js?v=roadside-27';

const standing = { x: 0, y: 0, z: 0, yaw: 0 };
const parked = {
  position: [0, RIDE, 0], orientation: [0, 0, 0, 1], controls: {},
  wheels: WHEEL_LAYOUT.map(() => ({ length: RIDE + WHEEL_ANCHOR - WHEEL_RADIUS, steer: 0, rotation: 0 })),
};

export function previewPose(subject, look) {
  const parts = [];
  if (subject === 'paint') carRecords(parts, parked, look);
  else if (subject === 'coat') dogRecords(parts, { ...standing, coat: look.coat, wag: 0.3 });
  else survivorRecords(parts, { ...standing, character: look.character, gear: { pistol: true, rifle: true } });
  return Float32Array.from(parts);
}

export function travelerPreview(renderer, look, options) {
  const canvas = document.getElementById('turntable');
  const fields = document.querySelectorAll('#appearance select');
  let draw, scheduled, drag;
  let subject = 'character', yaw = 2.55;
  const request = () => {
    if (scheduled || !canvas.clientWidth) return;
    scheduled = requestAnimationFrame(() => {
      scheduled = null;
      draw ??= renderer.createPreview(canvas);
      const car = subject === 'paint', dog = subject === 'coat';
      draw(previewPose(subject, { ...look, carDetail: options.carDetail }), car ? yaw - 0.21 : yaw, car ? 0.19 : 0.13,
        car ? 5.72 : dog ? 2.13 : 3.56, car ? 0.67 : dog ? 0.45 : 0.91);
    });
  };
  for (const field of fields) {
    const select = () => {
      subject = field.id.slice('party-'.length);
      for (const el of fields) el.parentElement.toggleAttribute('data-preview', el === field);
      request();
    };
    field.addEventListener('change', select);
    field.addEventListener('focus', select);
    field.parentElement.addEventListener('pointerdown', select);
  }
  fields[0].parentElement.toggleAttribute('data-preview', true);
  canvas.onpointerdown = event => {
    if (!event.isPrimary) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, yaw };
  };
  canvas.onpointermove = event => {
    if (!drag || !canvas.hasPointerCapture(event.pointerId)) return;
    yaw = drag.yaw - (event.clientX - drag.x) * Math.PI * 2 / canvas.clientWidth;
    request();
  };
  canvas.onlostpointercapture = () => { drag = null; };
  document.getElementById('turn-left').onclick = () => { yaw -= Math.PI / 6; request(); };
  document.getElementById('turn-right').onclick = () => { yaw += Math.PI / 6; request(); };
  new ResizeObserver(request).observe(canvas);
}
