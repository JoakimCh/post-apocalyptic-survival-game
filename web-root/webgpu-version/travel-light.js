import { ITEMS, carriedLight, burnLight, refuelLight } from '../shared/inventory.js?v=roadside-28';
import { skyState, smoothstep } from '../shared/world-time.js?v=roadside-28';
import { rotate, RIDE } from './car-model.js?v=native-112-handling';

// Use the same twilight transition as the original car.
export function darkness(seed, hour, weather) {
  return 1 - smoothstep(-0.20, 0.065, skyState(seed, hour, weather).sunY);
}

// Two pairs of vec4s. A zero direction means omnidirectional lantern light.
export const TRAVEL_WORDS = 16;
export const lens = side => [side * 0.58, 0.617 - RIDE, -2.14];

export function headlights(car, strength) {
  if (!strength) return null;
  const beams = [];
  for (const side of [-1, 1]) {
    const origin = rotate(car.orientation, lens(side)).map((v, i) => v + car.position[i]);
    const direction = rotate(car.orientation, [side * 0.065, -0.055, -1]);
    const length = Math.hypot(...direction);
    beams.push(...origin, 95, ...direction.map(n => n / length), strength);
  }
  return beams;
}

// Follow dusk until the player explicitly operates the switch. Keep the
// switch setting across short trips in the car, but burn only while on foot.
export function createTravelLight({ inventory, context, save, hint, click, onRefill }) {
  let manual = null, dirty = 0;
  function flush() {
    if (dirty) save();
    dirty = 0;
  }
  function update({ onFoot, dark, toggle, seconds, paused }) {
    const item = carriedLight(inventory);
    if (!item || !onFoot) {
      if (toggle && onFoot) hint('Equip a lantern or flashlight in Gear');
      flush();
      return null;
    }
    const spec = ITEMS[item.type];
    let active = manual ?? dark > 0.15;
    if (toggle && !paused) {
      manual = active = !active;
      click();
      hint(active ? `${spec.name} on` : `${spec.name} off`);
    }
    if (active && !paused) {
      if (seconds > 0 && item.charge > 0) {
        burnLight(inventory, seconds);
        dirty += seconds;
      }
      if (item.charge <= 0) {
        const result = refuelLight(inventory, context());
        if (!result.ok) {
          manual = active = false;
          hint(`Out of ${ITEMS[spec.fuel].name.toLowerCase()}. Search wrecks and switch on again`);
        } else {
          onRefill?.();
          hint(item.type === 'lantern' ? 'Lantern refilled' : 'Fresh batteries installed');
          save();
          dirty = 0;
        }
      }
    }
    if (!active || dirty >= 5 || paused) flush();
    return { type: item.type, active: active && item.charge > 0, charge: item.charge };
  }
  return { update, flush };
}

export function updateLightButton(button, light) {
  if (button.hidden !== !light) button.hidden = !light;
  if (!light) return;
  const label = light.active ? Math.ceil(light.charge * 100) + '%' : 'Light';
  if (button.textContent !== label) button.textContent = label;
  if (button.getAttribute('aria-pressed') !== String(light.active)) {
    button.setAttribute('aria-pressed', String(light.active));
  }
}
