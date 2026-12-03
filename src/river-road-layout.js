export const PILOT_RIVER_SEED = 20261201;
export const PILOT_BRIDGE_CROSSINGS = [
  { lane: -10, start: 12, halfSpan: 46, approach: 65 },
  { lane: -9, start: 11, halfSpan: 55, approach: 95 },
];

// The river occupies the north–south highway between the two crossings.
export function riverRoadClosed(u, v, acrossX, seed) {
  return seed === PILOT_RIVER_SEED && !acrossX && Math.round(u) === 12 && Math.floor(v) === -10;
}
