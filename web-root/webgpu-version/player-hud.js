import { ITEMS } from '../shared/inventory.js?v=roadside-27';

// Keep presentation state and the delayed blackout transition out of the simulation.
export function createPlayerHud() {
  const healthStatus = document.getElementById('health-status');
  const healButton = document.getElementById('heal-touch');
  const flash = document.getElementById('hit-flash');
  const blackout = document.getElementById('blackout');
  const weaponStatus = document.getElementById('weapon-status');
  const gunButton = document.getElementById('gun-touch');
  const crosshair = document.getElementById('crosshair');
  const fireButton = document.getElementById('fire-touch');

  // His health when hurt, a red rim as he is hit, and black while he is out cold.
  let healthText = null;
  function updateHealthHud(survival) {
    const { health } = survival;
    const h = health.state.health;
    const text = survival.knockedOut ? '' : survival.treating ? `${survival.treating.kind === 'medkit' ? 'Using the medkit' : 'Bandaging'}…`
      : h < 99.5 || health.state.bleeding ? `${health.level[0].toUpperCase()}${health.level.slice(1)} · ${Math.round(h)}${health.state.bleeding ? ' · bleeding' : ''}` : '';
    if (text !== healthText) {
      healthText = text;
      healthStatus.textContent = text;
      healthStatus.hidden = !text;
      healButton.hidden = !(h < 99.5 || health.state.bleeding);
    }
    const red = survival.redness;
    if (flash.hidden !== (red < 0.01)) flash.hidden = red < 0.01;
    if (red >= 0.01) flash.style.opacity = red.toFixed(2);
    const black = survival.knockedOut;
    if (black && blackout.hidden) {
      blackout.hidden = false;
      requestAnimationFrame(() => { blackout.style.opacity = '1'; });
    } else if (!black && !blackout.hidden && blackout.style.opacity === '1') {
      blackout.style.opacity = '0';
      setTimeout(() => { if (blackout.style.opacity === '0') blackout.hidden = true; }, 700);
    }
  }

  // The gun's HUD line, the crosshair while aiming, and the touch selector and action button.
  let weaponText = null;
  function updateWeaponHud(shooting, armed) {
    const kind = armed ? shooting.weapons.drawn : null;
    const text = kind ? shooting.hud() : '';
    if (text !== weaponText) {
      weaponText = text;
      weaponStatus.textContent = text;
      weaponStatus.hidden = !text;
    }
    const next = shooting.nextTouch();
    const label = next ? ITEMS[next].name : kind ? 'Holster' : 'Weapon';
    if (gunButton.textContent !== label) {
      gunButton.textContent = label;
      gunButton.setAttribute('aria-label', label + '. Hold and slide up to choose');
    }
    const hideCrosshair = !(kind && shooting.weapons.state.aim > 0.6);
    if (crosshair.hidden !== hideCrosshair) crosshair.hidden = hideCrosshair;
    const empty = shooting.empty();
    if (fireButton.hidden !== !kind) fireButton.hidden = !kind;
    fireButton.classList.toggle('reserved', !shooting.aimToggled);
    const fireLabel = empty ? 'Reload' : 'Fire';
    if (fireButton.textContent !== fireLabel) fireButton.textContent = fireLabel;
  }

  return { updateHealthHud, updateWeaponHud };
}
