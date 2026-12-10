import { WHEEL_ANCHOR, WHEEL_LAYOUT, WHEEL_RADIUS } from '../shared/car-physics.js?v=roadside-9';
import { paletteColor, pushBox, wrapYaw } from './prop-record.js?v=native-58-survivor';

// The survivor's car as native box records, rebuilt from the physics pose every frame (drawn as
// actors, renderer.js setActors). After the original's dark car (vehicle-models.js): a low body,
// glass cabin, bonnet scoop, twin round headlamps and exhausts. Native boxes yaw and pitch but do
// not roll, so the body keeps level across its width; the wheels sit where the physics puts them.
//
// Parts are in the model frame: x to the right, y up from the ground at rest, z backwards (the
// nose at -z), as in shared/car-physics.js. RIDE is the chassis origin's height above the ground
// at rest.
const RIDE = 0.685;
const PAINT = paletteColor(0x2a2e33);
const TRIM = paletteColor(0x1b1d1f);
const GLASS = paletteColor(0x39535c);
const METAL = paletteColor(0x65615b);
const LAMP = paletteColor(0xdbcc9d);
const TAIL = paletteColor(0xb24835);
const RUBBER = paletteColor(0x252320);
const HUB = paletteColor(0x8a857a);

const BODY = [
  [0, 0.64, 0, 1.76, 0.36, 4.1, PAINT],
  [0, 0.4, 0, 1.66, 0.16, 3.96, TRIM],
  [0, 1.08, 0.38, 1.3, 0.48, 1.7, GLASS],
  [0, 1.345, 0.48, 1.22, 0.07, 1.3, PAINT],
  [0, 0.86, -1.3, 1.6, 0.08, 1.45, PAINT],
  [0, 0.96, -1.03, 0.42, 0.2, 0.57, METAL],
  [0, 0.86, 1.62, 1.62, 0.1, 0.8, PAINT],
  [0, 0.47, -2.06, 1.69, 0.16, 0.21, TRIM],
  [0, 0.47, 2.06, 1.69, 0.16, 0.21, TRIM],
  [0, 0.65, -2.07, 0.84, 0.18, 0.075, TRIM],
  ...[-1, 1].flatMap(side => [
    [side * 0.55, 0.68, -2.09, 0.14, 0.14, 0.05, LAMP],
    [side * 0.72, 0.68, -2.09, 0.14, 0.14, 0.05, LAMP],
    [side * 0.62, 0.7, 2.08, 0.34, 0.12, 0.05, TAIL],
    [side * 0.67, 0.37, 2.08, 0.12, 0.12, 0.25, METAL],
  ]),
];

function rotate(q, v) {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

// Records for the car at its physics pose: position, orientation (a quaternion), and each
// wheel's suspension length, steering and spin.
export function carRecords(out, car) {
  const q = car.orientation;
  const p = car.position;
  const back = rotate(q, [0, 0, 1]);
  // Three.js yaw and pitch of the body's long axis; the native prop yaw turns the other way.
  const yaw = Math.atan2(back[0], back[2]);
  const pitch = Math.asin(Math.max(-1, Math.min(1, -back[1])));
  const place = (x, y, z, w, h, d, color, partYaw = yaw) => {
    const c = rotate(q, [x, y, z]);
    pushBox(out, { x: p[0] + c[0], y: p[1] + c[1] - h / 2, z: p[2] + c[2], width: w, height: h, length: d,
      yaw: wrapYaw(-partYaw), color, a: pitch });
  };
  for (const [x, y, z, w, h, d, color] of BODY) place(x, y - RIDE, z, w, h, d, color);
  for (const [i, spot] of WHEEL_LAYOUT.entries()) {
    const wheel = car.wheels[i];
    const y = WHEEL_ANCHOR - wheel.length;
    // The tyre, and a hub that turns with the wheel so rolling shows.
    place(spot.x, y, spot.z, 0.23, 2 * WHEEL_RADIUS, 2 * WHEEL_RADIUS, RUBBER, yaw + wheel.steer);
    const spin = wheel.rotation;
    const side = Math.sign(spot.x);
    place(spot.x + side * 0.12, y + Math.sin(spin) * 0.16, spot.z - Math.cos(spin) * 0.16, 0.03, 0.09, 0.09, HUB, yaw + wheel.steer);
  }
}
