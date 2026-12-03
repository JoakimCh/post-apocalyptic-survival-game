export const PILOT_RIVER_SEED = 20261201;

// This valley gives its north–south road to the river. The two east–west roads
// stop at the water until their bridge decks are built.
export function riverRoadClosed(u, v, acrossX, seed) {
  if (seed !== PILOT_RIVER_SEED) return false;
  if (!acrossX) return Math.round(u) === 12 && Math.floor(v) === -10;
  const lane = Math.round(v);
  const start = Math.floor(u);
  return (lane === -10 && start === 12) || (lane === -9 && start === 11);
}
