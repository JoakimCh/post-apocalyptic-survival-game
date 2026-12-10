import { fireRound, reloadWeapon, roundsIn } from '../shared/inventory.js?v=roadside-22';

// The gun in his hands: which one is drawn, how far it is raised to aim, recoil, and reloading.
// Plain logic over the inventory (src/inventory.js), so it runs in Node tests. The game turns its
// pose into arm angles (src/survivor-animation.js) and its shots into rays and sounds.
//
// Press a weapon's key to draw it and again to holster it. He fires only while aiming, so a
// stray tap or click never shoots. Both guns are semi-automatic: one shot per press.

export const WEAPONS = {
  pistol: { draw: 0.35, cooldown: 0.2, reload: 1.3, spread: 0.01, range: 120 },
  rifle: { draw: 0.6, cooldown: 0.32, reload: 1.9, spread: 0.0025, range: 400 },
};
const AIM_SECONDS = 0.12;
const RECOIL_SECONDS = 0.09;

export function createWeapons(inventory) {
  // `ready`: seconds left drawing the gun; `stowing`/`stowLeft`: a gun on its way back to the
  // holster or his back.
  const state = { drawn: null, aim: 0, recoil: 0, ready: 0, cooldown: 0, reload: 0, reloadTotal: 0, dropped: false, stowing: null, stowLeft: 0 };

  // Puts the gun away: animated, or at once (getting into the car, taking off).
  function holster(immediate = false) {
    if (state.drawn && !immediate) {
      state.stowing = state.drawn;
      state.stowLeft = WEAPONS[state.drawn].draw * 0.8;
    }
    if (immediate) state.stowing = null;
    state.drawn = null;
    state.aim = 0;
    state.reload = 0;
  }

  return {
    state,
    get drawn() {
      return state.drawn;
    },
    // Draws `kind`, or holsters it when it is already drawn. Returns a short message on failure.
    select(kind) {
      if (state.drawn === kind) {
        holster();
        return { ok: true, holstered: true };
      }
      if (!inventory().body[kind]) return { ok: false, reason: kind === 'rifle' ? 'No rifle on your back' : 'No pistol in the holster' };
      state.drawn = kind;
      state.ready = WEAPONS[kind].draw;
      state.stowing = null;
      state.reload = 0;
      return { ok: true };
    },
    // Holster, then pistol, then rifle, then holster again (for one touch button or a pad button).
    cycle() {
      const order = [null, 'pistol', 'rifle'].filter(kind => !kind || inventory().body[kind]);
      const next = order[(order.indexOf(state.drawn) + 1) % order.length];
      if (!next) {
        holster();
        return { ok: true, holstered: true };
      }
      return this.select(next);
    },
    holster,
    // Called every frame. `aiming`: the aim control is held (or toggled on).
    update(delta, aiming) {
      // A gun taken off in the Gear panel leaves his hands too.
      if (state.drawn && !inventory().body[state.drawn]) holster(true);
      if (state.stowing) {
        state.stowLeft -= delta;
        if (state.stowLeft <= 0 || !inventory().body[state.stowing]) state.stowing = null;
      }
      state.ready = Math.max(0, state.ready - delta);
      state.cooldown = Math.max(0, state.cooldown - delta);
      if (state.reload > 0) state.reload = Math.max(0, state.reload - delta);
      const target = state.drawn && aiming && state.reload === 0 ? 1 : 0;
      const step = delta / AIM_SECONDS;
      state.aim = target > state.aim ? Math.min(target, state.aim + step) : Math.max(target, state.aim - step);
      state.recoil *= Math.exp(-delta / RECOIL_SECONDS);
    },
    // Raised far enough to shoot straight.
    get aimed() {
      return !!state.drawn && state.aim > 0.8 && state.ready === 0 && state.reload === 0;
    },
    // Returns 'shot', 'empty' (a dry click), or null when he cannot fire now.
    fire() {
      if (!this.aimed || state.cooldown > 0) return null;
      state.cooldown = WEAPONS[state.drawn].cooldown;
      if (!fireRound(inventory(), state.drawn)) return 'empty';
      state.recoil = 1;
      return 'shot';
    },
    reload() {
      if (!state.drawn || state.reload > 0) return { ok: false };
      const result = reloadWeapon(inventory(), state.drawn);
      if (result.ok) {
        state.reloadTotal = WEAPONS[state.drawn].reload;
        state.reload = state.reloadTotal;
        state.dropped = result.dropped;
      }
      return result;
    },
    rounds() {
      return state.drawn ? roundsIn(inventory(), state.drawn) : 0;
    },
    // For the animator and the weapon rig. `draw` runs 0 to 1 while the gun comes out, and back
    // down to 0 while it goes away; `empty` locks the pistol's slide back.
    pose(pitch = 0) {
      const kind = state.drawn ?? state.stowing;
      if (!kind) return null;
      const time = WEAPONS[kind].draw;
      return {
        kind,
        aim: state.aim,
        pitch,
        recoil: state.recoil,
        reload: state.reload > 0 ? 1 - state.reload / state.reloadTotal : 0,
        draw: state.drawn ? 1 - state.ready / time : Math.max(0, state.stowLeft / (time * 0.8)),
        empty: roundsIn(inventory(), kind) === 0,
        // The magazine pulled in this reload was empty: he lets it fall.
        dropped: state.reload > 0 && state.dropped,
      };
    },
  };
}
