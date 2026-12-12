import { setupTouchPicker } from './touch-picker.js?v=native-99-shortcuts';
import { IDLE_RPM, REDLINE_RPM } from '../shared/drivetrain.js?v=roadside-27';

export function axes(dx, dy, radius, driving) {
  const distance = Math.hypot(dx, dy);
  const magnitude = Math.max(0, Math.min(1, (distance / radius - 0.08) / 0.92));
  const scale = magnitude / (distance || 1);
  // The thumb follows both axes. read() takes drive demand exclusively from the pedals.
  return { x: dx * scale, z: dy * scale, sprint: !driving && distance > radius * 1.23 };
}

export function setupTouch() {
  const $ = id => document.getElementById(id);
  const panel = $('touch'), zone = $('move-zone'), stick = $('stick'), thumb = stick.querySelector('span');
  const held = new Map();
  let drag, mode, jump = false, sprint = false, x = 0, z = 0, auto = false, crouch = false;
  let nextGauge = 0;
  let cancelPicker;
  const touch = matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  document.body.classList.toggle('touch', touch);
  const setAuto = value => {
    if (auto === value) return;
    auto = value;
    $('run-lock').setAttribute('aria-pressed', String(auto));
  };
  const setCrouch = value => {
    if (crouch === value) return;
    crouch = value;
    $('crouch').setAttribute('aria-pressed', String(crouch));
  };
  const release = () => {
    drag = null;
    x = z = 0;
    sprint = false;
    stick.style.transform = thumb.style.transform = '';
    stick.classList.remove('sprinting');
  };
  const reset = () => {
    cancelPicker?.();
    if (drag) release();
    jump = false;
    for (const id of held.keys()) $(id).classList.remove('pressed');
    held.clear();
    setAuto(false);
    setCrouch(false);
  };
  for (const key of ['steering', 'hand', 'size', 'opacity', 'inset', 'stats']) {
    const field = $('touch-' + key);
    // The old opacity setting dimmed the entire touch layer, including text.
    const storage = key === 'opacity' ? 'mosaic.hud-opacity' : 'mosaic.' + field.id;
    const apply = () => {
      if (key === 'stats') document.body.classList.toggle('stats', field.checked);
      else if (key === 'steering' || key === 'hand') panel.dataset[key] = field.value;
      else if (key === 'opacity') document.body.style.setProperty('--hud-alpha', field.value / 100);
      else panel.style.setProperty('--touch-' + key, Number(field.value) * (key === 'size' ? 0.55 : 1) + 'px');
    };
    try {
      const saved = localStorage.getItem(storage);
      if (saved !== null) {
        if (key === 'stats') field.checked = saved === 'true';
        else field.value = key === 'steering' && saved === 'slide' ? 'stick' : saved;
      }
    } catch { /* Storage may be disabled. */ }
    apply();
    field.addEventListener('input', () => {
      apply();
      try { localStorage.setItem(storage, key === 'stats' ? field.checked : field.value); } catch {}
    });
  }
  const mirrored = () => panel.dataset.hand === 'left' ? -1 : 1;
  function move(event) {
    if (event.pointerId !== drag?.id) return;
    const state = axes(event.clientX - drag.x, event.clientY - drag.y, drag.radius, mode === 'drive');
    x = state.x;
    z = state.z;
    sprint = state.sprint && mode === 'walk';
    stick.classList.toggle('sprinting', sprint);
    thumb.style.transform = 'translate(' + x * drag.radius * mirrored() + 'px,' + z * drag.radius + 'px)';
  }
  zone.addEventListener('pointerdown', e => {
    if (drag || (e.target !== zone && e.target !== stick) || (mode === 'drive' && panel.dataset.steering === 'buttons')) return;
    setAuto(false);
    zone.setPointerCapture(e.pointerId);
    const rect = stick.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    const fixed = e.target === stick;
    const originX = fixed ? cx : e.clientX, originY = fixed ? cy : e.clientY;
    drag = { id: e.pointerId, x: originX, y: originY, radius: (rect.width - thumb.offsetWidth) / 2 };
    stick.style.transform = 'translate(' + (originX - cx) * mirrored() + 'px,' + (originY - cy) + 'px)';
    move(e);
  });
  zone.addEventListener('pointermove', move);
  zone.addEventListener('lostpointercapture', e => { if (drag?.id === e.pointerId) release(); });
  for (const id of ['steer-left', 'steer-right', 'gas', 'brake', 'handbrake', 'rise', 'sink']) {
    const button = $(id);
    button.addEventListener('pointerdown', e => {
      if (held.has(id)) return;
      button.setPointerCapture(e.pointerId);
      held.set(id, e.pointerId);
      button.classList.add('pressed');
    });
    button.addEventListener('lostpointercapture', e => {
      if (held.get(id) !== e.pointerId) return;
      held.delete(id);
      button.classList.remove('pressed');
    });
  }
  $('run-lock').onclick = () => { setCrouch(false); setAuto(!auto); };
  $('crouch').onclick = () => { setAuto(false); setCrouch(!crouch); };
  $('leap').onpointerdown = () => { setCrouch(false); jump = true; };
  $('land').onclick = () => $('walk').click();
  addEventListener('blur', reset);
  addEventListener('resize', reset);
  document.addEventListener('visibilitychange', reset);
  $('menu').addEventListener('toggle', reset);
  document.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') document.body.classList.remove('pad-active');
  }, true);
  const down = id => Number(held.has(id));
  return {
    reset,
    bindWeaponPicker(actions) {
      const button = $('gun-touch');
      cancelPicker = setupTouchPicker(button, $('weapon-choices'), actions);
      button.hidden = false;
    },
    read(pad) {
      if (touch && !document.body.classList.contains('pad-active') &&
          (pad.moveX || pad.moveZ || pad.lookX || pad.lookY || pad.drive || pad.interact || pad.summon)) {
        reset();
        document.body.classList.add('pad-active');
      }
      const tapped = jump;
      jump = false;
      return {
        x: x + down('steer-right') - down('steer-left'),
        z: mode === 'drive' ? (held.has('brake') ? 1 : held.has('gas') ? -1 : 0) : auto ? -1 : z,
        y: down('rise') - down('sink'), handbrake: held.has('handbrake'),
        fast: sprint || auto, jump: tapped, crouch,
      };
    },
    update(next, car, now) {
      if (mode !== next) {
        reset();
        mode = panel.dataset.mode = next;
        $('instruments').hidden = next !== 'drive';
        stick.setAttribute('aria-label', mode === 'drive' ? 'Drag to steer. Reach farther up for finer control.' : 'Drag to move');
      }
      if (mode !== 'drive' || now < nextGauge) return;
      nextGauge = now + 80;
      const { gear, rpm } = car.drivetrain ?? { gear: '1', rpm: IDLE_RPM };
      $('speed').textContent = Math.round(car.speed * 3.6);
      $('gear-number').textContent = gear;
      $('rpm').textContent = Math.round(rpm / 50) * 50 + ' RPM';
      $('revs').firstElementChild.style.transform = 'scaleX(' + Math.min(1, rpm / REDLINE_RPM) + ')';
    },
  };
}
