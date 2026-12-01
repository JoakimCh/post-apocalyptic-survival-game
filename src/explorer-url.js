import { PRESETS } from './world-time.js';

export const MAX_PITCH = 1.48;
const FULL_TURN = 2 * Math.PI;
const MAX_COORDINATE = 10_000_000;

function readNumber(params, name, min, max) {
  const value = params.get(name);
  if (!value?.trim()) return undefined;
  const number = Number(value);
  return number >= min && number <= max ? number : undefined;
}

export function readExplorerState(params) {
  const weather = params.get('weather');
  return {
    x: readNumber(params, 'x', -MAX_COORDINATE, MAX_COORDINATE),
    y: readNumber(params, 'y', -MAX_COORDINATE, MAX_COORDINATE),
    z: readNumber(params, 'z', -MAX_COORDINATE, MAX_COORDINATE),
    pitch: readNumber(params, 'pitch', -MAX_PITCH, MAX_PITCH),
    yaw: readNumber(params, 'yaw', -FULL_TURN, FULL_TURN),
    time: readNumber(params, 'time', 0, Number.MAX_SAFE_INTEGER),
    weather: Object.hasOwn(PRESETS, weather) ? weather : 'auto',
    fog: params.get('fog') === '1',
  };
}

export function writeExplorerState(params, position, rotation, time, weather, fog) {
  params.set('x', position.x.toFixed(2));
  params.set('y', position.y.toFixed(2));
  params.set('z', position.z.toFixed(2));
  params.set('pitch', rotation.x.toFixed(4));
  const yaw = ((rotation.y + Math.PI) % FULL_TURN + FULL_TURN) % FULL_TURN - Math.PI;
  params.set('yaw', yaw.toFixed(4));
  // Keep the elapsed days because automatic weather depends on the full clock.
  params.set('time', time.toFixed(4));
  if (weather === 'auto') params.delete('weather');
  else params.set('weather', weather);
  if (fog) params.set('fog', '1');
  else params.delete('fog');
}
