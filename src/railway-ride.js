import { railPose } from './railway-layout.js?v=railway-3';

const CRUISE_SPEED = 24;
const ACCELERATION = 0.72;
const BRAKING = 1;
const DWELL = 5;

export function createRailwayRide(plan) {
  if (!plan) return null;
  const { points, stations } = plan;
  let s = 0, speed = 0, remaining = 0, next = 1, direction = 1, destination = -1, arrived = false;
  function nearestStation(x, z) {
    let nearest = 0;
    for (let i = 1; i < stations.length; i++) {
      if (Math.hypot(stations[i].x - x, stations[i].z - z) <
          Math.hypot(stations[nearest].x - x, stations[nearest].z - z)) nearest = i;
    }
    return nearest;
  }
  return {
    nearestStation,
    get destination() { return stations[destination < 0 ? next : destination]; },
    start(x, z, metres, destinationId) {
      let nearest = nearestStation(x, z);
      destination = stations.findIndex(station => station.id === destinationId);
      arrived = false;
      if (Number.isFinite(metres)) {
        s = Math.max(stations[0].s, Math.min(stations.at(-1).s, metres));
        nearest = Math.max(0, stations.findLastIndex(station => station.s <= s));
      } else s = stations[nearest].s;
      if (destination === nearest) destination = -1;
      direction = destination >= 0 ? Math.sign(destination - nearest) : nearest === stations.length - 1 ? -1 : 1;
      next = nearest + direction;
      remaining = s === stations[nearest].s ? 1.5 : 0;
      speed = remaining ? 0 : CRUISE_SPEED;
    },
    update(dt) {
      const target = stations[next];
      if (arrived) speed = 0;
      else if (remaining > 0) remaining = Math.max(0, remaining - dt);
      else {
        const distance = Math.abs(s - target.s);
        const brakingSpeed = Math.sqrt(2 * BRAKING * distance);
        let desired = Math.min(CRUISE_SPEED, Math.max(1, brakingSpeed), railPose(points, s).speedLimit);
        for (let ahead = 20; ahead <= 240 && ahead < distance; ahead += 20) {
          const restriction = railPose(points, s + direction * ahead).speedLimit;
          desired = Math.min(desired, Math.sqrt(restriction ** 2 + 2 * BRAKING * ahead));
        }
        speed = Math.max(speed - dt * BRAKING, Math.min(desired, speed + dt * ACCELERATION));
        const travel = speed * dt;
        if (travel >= distance && dt > 0) {
          s = target.s;
          speed = 0;
          remaining = DWELL;
          arrived = next === destination;
          if (!arrived) {
            if (next === 0 || next === stations.length - 1) direction *= -1;
            next += direction;
          }
        } else s += travel * direction;
      }
      const car = railPose(points, s);
      const look = railPose(points, s + direction * 24);
      return { ...car, look, speed, station: stations[next], arrived: arrived ? stations[destination] : null, direction };
    },
  };
}
