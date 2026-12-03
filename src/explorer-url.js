import { PRESETS } from './world-time.js?v=switchback-mountain-1';

export const MIN_DRAW_RADIUS = 2;
export const MAX_DRAW_RADIUS = 24;
export const DEFAULT_DRAW_RADIUS = 4;
export const MIN_OBJECT_DISTANCE = 64;
export const MAX_OBJECT_DISTANCE = 1024;
export const OBJECT_DISTANCE_STEP = 32;
export const DEFAULT_OBJECT_DISTANCE = 160;

export const MAX_PITCH = 1.48;
const FULL_TURN = 2 * Math.PI;
const MAX_COORDINATE = 10_000_000;
const MIN_PHOTO_ASPECT = 0.1;
const MAX_PHOTO_ASPECT = 10;

function readNumber(params, name, min, max) {
  const value = params.get(name);
  if (!value?.trim()) return undefined;
  const number = Number(value);
  return number >= min && number <= max ? number : undefined;
}

export function readExplorerState(params) {
  const weather = params.get('weather');
  const drawRadius = readNumber(params, 'draw', MIN_DRAW_RADIUS, MAX_DRAW_RADIUS);
  const objectDistance = readNumber(params, 'objects', MIN_OBJECT_DISTANCE, MAX_OBJECT_DISTANCE);
  return {
    x: readNumber(params, 'x', -MAX_COORDINATE, MAX_COORDINATE),
    y: readNumber(params, 'y', -MAX_COORDINATE, MAX_COORDINATE),
    z: readNumber(params, 'z', -MAX_COORDINATE, MAX_COORDINATE),
    pitch: readNumber(params, 'pitch', -MAX_PITCH, MAX_PITCH),
    yaw: readNumber(params, 'yaw', -FULL_TURN, FULL_TURN),
    time: readNumber(params, 'time', 0, Number.MAX_SAFE_INTEGER),
    weather: Object.hasOwn(PRESETS, weather) ? weather : 'auto',
    drawRadius: Number.isInteger(drawRadius) ? drawRadius : DEFAULT_DRAW_RADIUS,
    objectDistance: objectDistance % OBJECT_DISTANCE_STEP === 0 ? objectDistance : DEFAULT_OBJECT_DISTANCE,
    photo: params.get('photo') === '1',
    paused: params.get('paused') === '1',
    photoAspect: readNumber(params, 'aspect', MIN_PHOTO_ASPECT, MAX_PHOTO_ASPECT),
  };
}

export function writeExplorerState(params, position, rotation, time, weather,
  drawRadius = DEFAULT_DRAW_RADIUS, objectDistance = DEFAULT_OBJECT_DISTANCE, photoAspect = null, paused = false) {
  const isPhoto = photoAspect !== null;
  const positionPrecision = isPhoto ? 5 : 2;
  const viewPrecision = isPhoto ? 7 : 4;
  params.set('x', position.x.toFixed(positionPrecision));
  params.set('y', position.y.toFixed(positionPrecision));
  params.set('z', position.z.toFixed(positionPrecision));
  params.set('pitch', rotation.x.toFixed(viewPrecision));
  const yaw = ((rotation.y + Math.PI) % FULL_TURN + FULL_TURN) % FULL_TURN - Math.PI;
  params.set('yaw', yaw.toFixed(viewPrecision));
  // Keep the elapsed days because automatic weather depends on the full clock.
  params.set('time', time.toFixed(viewPrecision));
  if (isPhoto) {
    params.set('photo', '1');
    params.set('aspect', photoAspect.toFixed(7));
  } else {
    params.delete('photo');
    params.delete('aspect');
  }
  if (paused) params.set('paused', '1');
  else params.delete('paused');
  if (weather === 'auto') params.delete('weather');
  else params.set('weather', weather);
  params.delete('fog');
  if (drawRadius === DEFAULT_DRAW_RADIUS) params.delete('draw');
  else params.set('draw', drawRadius);
  if (objectDistance === DEFAULT_OBJECT_DISTANCE) params.delete('objects');
  else params.set('objects', objectDistance);
}
