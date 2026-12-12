import { createWeapons, WEAPONS } from '../shared/weapons.js?v=roadside-27';
import { ITEMS, saveInventory } from '../shared/inventory.js?v=roadside-27';

// His guns in the native build, as in the original: 1 and 2 (or RB)
// draw the pistol or rifle, the right mouse button (or LT) raises it, a click (Fire, RT)
// shoots and R (LB) reloads. The gun logic is the original's (shared/weapons.js) over the gear
// (gear.js); a shot is a ray from the middle of the view against the terrain and the
// structures, ending in a puff of dirt and the original's sounds (shared/sound-effects.js).

// Where a shot from (ox, oy, oz) along unit (dx, dy, dz) first meets the ground or a structure,
// within `range`, or null. Marches in short steps, then narrows the step down to a few cm.
export function castShot(stream, ox, oy, oz, dx, dy, dz, range) {
  const STEP = 1.5;
  const at = t => [ox + dx * t, oy + dy * t, oz + dz * t];
  const under = t => {
    const [x, y, z] = at(t);
    const ground = stream.heightAt(x, z);
    return ground !== null && y < ground;
  };
  const blocked = (a, b) => {
    const [ax, ay, az] = at(a);
    const [bx, by, bz] = at(b);
    return !stream.pathClear(ax, ay, az, bx, by, bz, 0.02);
  };
  for (let t = 0; t < range; t += STEP) {
    const next = Math.min(range, t + STEP);
    const ground = under(next);
    const structure = !ground && blocked(t, next);
    if (!ground && !structure) continue;
    let low = t, high = next;
    for (let k = 0; k < 7; k++) {
      const mid = (low + high) / 2;
      if (ground ? under(mid) : blocked(low, mid)) high = mid;
      else low = mid;
    }
    const [x, y, z] = at(low);
    return { x, y, z, distance: low, terrain: ground };
  }
  return null;
}

// `targets` (optional): the feral dogs (survival.js): shotFired(x, z), raycast(origin,
// direction, range) and shoot(hit, kind, direction, at).
export function createShooting({ seed, inventory, stream, sounds, effects, hint, targets = null }) {
  const weapons = createWeapons(inventory);
  const slots = Object.keys(WEAPONS).slice(0, 3);
  const carried = () => slots.filter(kind => inventory().body[kind]);
  function nextTouch() {
    const start = weapons.drawn ? slots.indexOf(weapons.drawn) + 1 : 0;
    for (let i = start; i < slots.length; i++) if (inventory().body[slots[i]]) return slots[i];
    return null;
  }
  let aimToggled = false;
  let fireRequested = false;

  function draw(kind) {
    const result = kind ? weapons.select(kind) : weapons.cycle();
    if (!result.ok) hint(result.reason);
    else if (!result.holstered) sounds.play('reload-out');
    if (!weapons.drawn) aimToggled = false;
  }
  function reload() {
    if (!weapons.drawn) return;
    const result = weapons.reload();
    if (result.ok) {
      sounds.play('reload-out');
      sounds.play('reload-in', null, { delay: WEAPONS[weapons.drawn].reload * 0.6 });
      saveInventory(seed, inventory());
    } else if (result.reason) {
      hint(result.reason === 'No loaded magazine' ? 'No loaded magazine. Take some from the trunk, or find more' : result.reason);
    }
  }
  const empty = () => !!weapons.drawn && weapons.rounds() === 0 && weapons.state.reload === 0;
  const reloadNeeded = () => empty()
    && inventory().body.mags.some(mag => mag?.type === `${weapons.drawn}-mag` && mag.rounds > 0);

  // `eye` the camera (x, y, z), `forward` the unit view direction, `body` where he stands,
  // `moving` whether he walks (a wider spread).
  function shoot(eye, forward, body, moving) {
    if (reloadNeeded()) return reload();
    const result = weapons.fire();
    if (!result) return;
    if (result === 'empty') {
      sounds.play('empty');
      hint('Empty. No loaded magazine: take some from the trunk, or find more');
      return;
    }
    const kind = weapons.drawn;
    const spec = WEAPONS[kind];
    sounds.play(kind);
    const spread = spec.spread * (moving ? 2.5 : 1);
    let [dx, dy, dz] = forward.map(v => v + (Math.random() - 0.5) * 2 * spread);
    const length = Math.hypot(dx, dy, dz);
    dx /= length; dy /= length; dz /= length;
    // From about where he stands along the view, so nothing behind him stops the shot.
    const skip = Math.max(0, Math.hypot(eye[0] - body.x, eye[1] - body.y - 1.5, eye[2] - body.z) - 0.4);
    const origin = [eye[0] + dx * skip, eye[1] + dy * skip, eye[2] + dz * skip];
    const hit = castShot(stream, ...origin, dx, dy, dz, spec.range);
    // Smoke at the muzzle: a step ahead of his hands along the shot.
    const muzzle = [body.x + dx * (kind === 'rifle' ? 1.1 : 0.6), body.y + 1.45 + dy * 0.6, body.z + dz * (kind === 'rifle' ? 1.1 : 0.6)];
    effects.burst(...muzzle, { count: 3, color: [0.8, 0.79, 0.76], size: 0.07, grow: 1.6, alpha: 0.35, life: 0.5, speed: 0.3, rise: 0.25 });
    targets?.shotFired(body.x, body.z);
    const dogHit = targets?.raycast(origin, [dx, dy, dz], hit ? hit.distance : spec.range);
    if (dogHit) {
      targets.shoot(dogHit, kind, [dx, dy, dz], origin.map((v, i) => v + [dx, dy, dz][i] * dogHit.distance));
      saveInventory(seed, inventory());
      return;
    }
    globalThis.nativeDebug ??= {};
    globalThis.nativeDebug.lastShot = { origin, direction: [dx, dy, dz], hit };
    if (hit) {
      const back = [hit.x - dx * 0.05, hit.y - dy * 0.05, hit.z - dz * 0.05];
      effects.burst(...back, { count: 6, size: 0.12, alpha: 0.6, life: 0.8, speed: 1.1, rise: 0.8 });
      sounds.play('dirt', hit);
      // Now and then the bullet skips off a stone and whines away.
      if (Math.random() < (hit.terrain ? 0.18 : 0.3)) sounds.play('ricochet', hit, { delay: 0.015 });
    }
    saveInventory(seed, inventory());
  }

  return {
    weapons,
    draw,
    reload,
    get aimToggled() { return aimToggled; },
    set targets(value) { targets = value; },
    setAimToggle(on) { aimToggled = on && !!weapons.drawn; },
    // Touch selection enters aim immediately. Keep keyboard and pad
    // selection independent of the touch toggle.
    nextTouch,
    touchChoices() {
      const items = carried().filter(kind => kind !== weapons.drawn)
        .map(kind => ({ value: kind, label: ITEMS[kind].name }));
      if (weapons.drawn) items.push({ value: null, label: 'Holster' });
      if (!items.length) hint('No weapon equipped');
      return items;
    },
    selectTouch(kind) {
      if (kind === undefined) {
        kind = nextTouch();
        if (!kind && !weapons.drawn) return hint('No weapon equipped');
      }
      if (kind === null) {
        weapons.holster();
        aimToggled = false;
      } else {
        if (weapons.drawn !== kind) draw(kind);
        aimToggled = weapons.drawn === kind;
      }
    },
    // The touch Fire button: shoots, or reloads an empty gun.
    requestFire() {
      if (empty()) reload();
      else fireRequested = true;
    },
    // One frame on foot: `aiming` held (mouse or pad), `fire` pressed, `canUse` false in the
    // car or in flight (the gun goes away at once).
    update(delta, { aiming, fire, canUse, eye, forward, body, moving }) {
      if (!canUse) {
        if (weapons.drawn) weapons.holster(true);
        aimToggled = false;
        fireRequested = false;
        weapons.update(delta, false);
        return;
      }
      weapons.update(delta, aiming || aimToggled);
      if (fire || fireRequested) shoot(eye, forward, body, moving);
      fireRequested = false;
    },
    // The HUD line: rounds in the gun and loaded spare magazines.
    hud() {
      const kind = weapons.drawn;
      if (!kind) return '';
      const capacity = inventory().body[kind]?.mag ? { pistol: 15, rifle: 30 }[kind] : 0;
      const spares = inventory().body.mags.filter(mag => mag?.type === `${kind}-mag` && mag.rounds > 0).length;
      return `${kind === 'pistol' ? 'Pistol' : 'Rifle'} ${weapons.rounds()}/${capacity} · ${spares} spare`;
    },
    empty,
  };
}
