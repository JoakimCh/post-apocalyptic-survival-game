// How the explorer moves: a flying camera whose speed follows its height above whatever is
// below it, and a walker that stands on terrain, steps, floors and stair ramps.

// Flying speed in m/s: slow enough near the ground to line up with a doorway, the old cruising
// speed from about 48 m up, then faster with height up to `max` from about 800 m. `clearance` is
// the height above the terrain or the structure below. Fast (Shift, or the pad's stick click)
// multiplies it.
export const FLIGHT_SPEED = Object.freeze({ min: 2.5, perMetre: 1.25, cruise: 62, perMetreHigh: 0.25, max: 250, fast: 3.4 });

export function flightSpeed(clearance, fast = false) {
  const { min, perMetre, cruise, perMetreHigh, max } = FLIGHT_SPEED;
  const above = Math.max(0, clearance);
  const low = min + perMetre * above;
  const speed = low <= cruise ? low : Math.min(max, cruise + perMetreHigh * (above - (cruise - min) / perMetre));
  return fast ? speed * FLIGHT_SPEED.fast : speed;
}

export const EYE_HEIGHT = 1.7;
// The tallest step the walker climbs without a ramp; the plan's steps rise 0.18 m.
export const STEP_HEIGHT = 0.45;
export const WALK_SPEED = 5;
export const WALK_FAST = 9;
const GRAVITY = 9.8;

// One walker step. `world` answers supportAt(x, z, limit) (the highest top at or below limit,
// or null with no terrain loaded) and bodyClear(x, z, feet). The walker slides along walls one
// axis at a time, climbs anything up to STEP_HEIGHT, follows ramps and floors down, and falls
// from higher ledges.
export function walkStep(walker, world, view, nextX, nextZ, dt, jump = false) {
  let feet = view.y - EYE_HEIGHT;
  for (const axis of ['x', 'z']) {
    const x = axis === 'x' ? nextX : view.x;
    const z = axis === 'z' ? nextZ : view.z;
    if (x === view.x && z === view.z) continue;
    const ground = world.supportAt(x, z, feet + STEP_HEIGHT);
    if (ground === null || !world.bodyClear(x, z, Math.max(feet, ground))) continue;
    view.x = x;
    view.z = z;
  }
  const ground = world.supportAt(view.x, view.z, feet + STEP_HEIGHT);
  if (ground === null) return;
  if (jump && Math.abs(ground - feet) < 0.05 && !walker.fall) walker.fall = -4.1;
  if (walker.fall < 0) {
    walker.fall += GRAVITY * dt;
    const next = feet - walker.fall * dt;
    if (world.bodyClear(view.x, view.z, next)) feet = next;
    else walker.fall = 0;
  } else if (ground >= feet || (!walker.fall && ground >= feet - STEP_HEIGHT)) {
    feet = ground;
    walker.fall = 0;
  } else {
    walker.fall = (walker.fall ?? 0) + GRAVITY * dt;
    feet = Math.max(ground, feet - walker.fall * dt);
    if (feet === ground) walker.fall = 0;
  }
  view.y = feet + EYE_HEIGHT;
}
