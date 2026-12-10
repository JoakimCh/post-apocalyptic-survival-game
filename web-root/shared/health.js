// His health, without a health bar: plain logic here (tested in test/health.test.js); the game
// shows it on him (a limp, a stoop, a hand pressed to a wound, blood and bandages:
// src/injury-models.js and src/survivor-animation.js) and, when critical, at the screen's edges.
//
// Health runs 0-100. A hard hit opens a wound that bleeds until bandaged. Unhurt for a while,
// he heals slowly by himself, but only up to NATURAL_CEILING; above that takes a bandage
// (a little) or a medkit (a lot). At 0 he passes out and comes to, badly hurt.

export const LEVELS = [
  { name: 'fine', above: 70 },
  { name: 'hurt', above: 40 },
  { name: 'badly hurt', above: 15 },
  { name: 'critical', above: -1 },
];
export const NATURAL_CEILING = 55;
const REGEN_DELAY = 8;
const REGEN_RATE = 0.6;
const BLEED_RATE = 0.45;
// Bleeding alone never takes him below this.
const BLEED_FLOOR = 5;
const WAKE_HEALTH = 25;
// A fresh wound drips onto the ground for this long, fast at first, then slower.
const DRIP_SECONDS = 30;
// Where wounds show, in the order a fall finds them: legs first, then the body.
export const WOUND_SPOTS = ['shinL', 'thighR', 'forearmL', 'torso'];
export const TREATMENTS = {
  bandage: { item: 'bandage', seconds: 2.4, heal: 15 },
  medkit: { item: 'medkit', seconds: 4.5, heal: 60 },
};

// Damage from landing at `speed` m/s (down). A jump lands at about 7.5; a 4 m drop at about 14.
export function fallDamage(speed) {
  return Math.max(0, Math.round((speed - 15) * 7.5));
}

export function createHealth(saved = null) {
  const state = {
    health: 100, bleeding: false, wounds: [], sinceHurt: 99, sinceWound: 99,
    ...(saved && typeof saved.health === 'number' ? {
      health: Math.max(1, Math.min(100, saved.health)),
      bleeding: !!saved.bleeding,
      wounds: Array.isArray(saved.wounds) ? saved.wounds.filter(w => WOUND_SPOTS.includes(w?.spot)).slice(0, WOUND_SPOTS.length) : [],
    } : {}),
  };

  const level = () => LEVELS.find(({ above }) => state.health > above).name;

  return {
    state,
    get level() {
      return level();
    },
    // How hurt he looks, 0-1 each: a limp, a stoop, a hand on the wound, the screen's edges.
    get look() {
      const h = state.health;
      return {
        limp: Math.max(0, Math.min(1, (75 - h) / 45)),
        stoop: Math.max(0, Math.min(1, (45 - h) / 35)),
        clutch: state.bleeding || h < 30 ? Math.max(0.5, Math.min(1, (45 - h) / 25)) : 0,
        vignette: Math.max(0, Math.min(1, (30 - h) / 25)),
      };
    },
    // Takes `amount` damage. Returns 'out' when it knocks him out. `wound` opens a bleeding
    // wound whatever the damage (a bite); otherwise only a hit of 20 or more does.
    hurt(amount, { wound = false } = {}) {
      if (amount <= 0) return null;
      state.health = Math.max(0, state.health - amount);
      state.sinceHurt = 0;
      // A hard hit opens a wound (and bleeds); small knocks only bruise.
      if (amount >= 20 || wound) {
        const fresh = WOUND_SPOTS.find(spot => !state.wounds.some(wound => wound.spot === spot));
        const spot = fresh ?? WOUND_SPOTS[0];
        state.wounds = state.wounds.filter(wound => wound.spot !== spot).concat({ spot, bandaged: false });
        state.bleeding = true;
        state.sinceWound = 0;
      }
      if (state.health <= 0) return 'out';
      return null;
    },
    // A night's sleep: he heals as far as he would by himself, at least.
    rest() {
      if (!state.bleeding) state.health = Math.max(state.health, NATURAL_CEILING);
      state.sinceHurt = 99;
    },
    // He comes to after passing out: badly hurt, the bleeding stopped (he tied it off).
    wake() {
      state.health = WAKE_HEALTH;
      state.bleeding = false;
      for (const wound of state.wounds) wound.bandaged = true;
      state.sinceHurt = 0;
    },
    // Blood drops a second onto the ground: a fresh, untreated wound drips, then slows and stops.
    get drip() {
      if (!state.bleeding || state.sinceWound >= DRIP_SECONDS) return 0;
      return 2.5 * (1 - state.sinceWound / DRIP_SECONDS) ** 1.6;
    },
    update(delta) {
      state.sinceHurt += delta;
      state.sinceWound += delta;
      if (state.bleeding) {
        if (state.health > BLEED_FLOOR) state.health = Math.max(BLEED_FLOOR, state.health - BLEED_RATE * delta);
      } else if (state.sinceHurt > REGEN_DELAY && state.health < NATURAL_CEILING) {
        state.health = Math.min(NATURAL_CEILING, state.health + REGEN_RATE * delta);
      }
      // Healed: the wounds and their bandages go.
      if (state.health >= 95 && !state.bleeding) state.wounds = [];
    },
    // Whether he needs `kind` of treatment (a bandage while bleeding or below full; a medkit
    // when badly hurt).
    needs(kind) {
      if (kind === 'medkit') return state.health < 70 || state.bleeding;
      return state.bleeding || state.health < 100;
    },
    // A finished treatment: stops the bleeding, binds the wounds, and heals.
    treat(kind) {
      const treatment = TREATMENTS[kind];
      state.bleeding = false;
      for (const wound of state.wounds) wound.bandaged = true;
      state.health = Math.min(100, state.health + treatment.heal);
    },
    // For saving.
    toJSON() {
      return { health: Math.round(state.health * 10) / 10, bleeding: state.bleeding, wounds: state.wounds };
    },
  };
}
