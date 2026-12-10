export const FLIGHT_REFERENCE_SEED = 20261201;

export const RIVER_VALLEY_FLIGHT = Object.freeze({
  name: 'River valley flight v1',
  from: Object.freeze({ x: 7220, z: 1840 }),
  to: Object.freeze({ x: 4660, z: 1725 }),
  altitude: 145,
  pitch: -0.18,
});

// One lap around the reference city's built area, then straight into the centre.
// The shelf there is level at about 41 m, and the tall roofs are under 25 m, so 73 m
// looks down onto the buildings. Collision stays off: the sampled path sets the camera.
const CITY_ORBIT_RADIUS = 260;
const CITY_ORBIT_ALTITUDE = 73;
const CITY_ORBIT_PITCH = -0.32;
const CITY_ORBIT_SHARE = 0.7;

export function cityOrbitRoute(city) {
  const center = { x: city.x, z: city.z };
  return {
    name: 'City orbit',
    altitude: CITY_ORBIT_ALTITUDE,
    collision: false,
    pitch: CITY_ORBIT_PITCH,
    center,
    radius: CITY_ORBIT_RADIUS,
    sample(progress) {
      const p = Math.min(1, Math.max(0, progress));
      const angle = (p < CITY_ORBIT_SHARE ? p / CITY_ORBIT_SHARE : 1) * Math.PI * 2;
      const ring = p < CITY_ORBIT_SHARE ? CITY_ORBIT_RADIUS
        : CITY_ORBIT_RADIUS * (1 - (p - CITY_ORBIT_SHARE) / (1 - CITY_ORBIT_SHARE));
      return {
        x: center.x + Math.cos(angle) * ring,
        y: CITY_ORBIT_ALTITUDE,
        z: center.z + Math.sin(angle) * ring,
        yaw: Math.atan2(-Math.cos(angle), -Math.sin(angle)),
        pitch: CITY_ORBIT_PITCH,
      };
    },
  };
}

export function flightRoute(choice, metadata) {
  if (choice === 'river-valley') return RIVER_VALLEY_FLIGHT;
  if (choice === 'city-orbit') return cityOrbitRoute(metadata.city ?? { x: 13334.7, z: -590.7 });
  return { name: 'Mosaic flight v1', from: metadata.from, to: metadata.to, pitch: -0.21 };
}
