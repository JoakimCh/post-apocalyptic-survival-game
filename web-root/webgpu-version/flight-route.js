export const FLIGHT_REFERENCE_SEED = 20261201;

export const RIVER_VALLEY_FLIGHT = Object.freeze({
  name: 'River valley flight v1',
  from: Object.freeze({ x: 7220, z: 1840 }),
  to: Object.freeze({ x: 4660, z: 1725 }),
  altitude: 145,
  pitch: -0.18,
});

export function flightRoute(choice, metadata) {
  if (choice === 'river-valley') return RIVER_VALLEY_FLIGHT;
  return { name: 'Mosaic flight v1', from: metadata.from, to: metadata.to, pitch: -0.21 };
}
