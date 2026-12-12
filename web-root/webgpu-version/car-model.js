import { FORM } from './actor-meshes.js?v=native-101-party';
import { WHEEL_ANCHOR, WHEEL_LAYOUT, WHEEL_RADIUS } from '../shared/car-physics.js?v=roadside-27';
import { paletteColor, pushBox, wrapYaw } from './prop-record.js?v=native-101-party';

// The survivor's car as rigid parts, rebuilt from the physics pose every frame (drawn as
// actors, renderer.js setActors). After the original's dark car (vehicle-models.js): a low body,
// glass cabin, bonnet scoop, twin round headlamps and exhausts. Every part takes the body's full
// orientation (yaw, pitch and roll); the wheels sit where the physics puts them.
//
// Parts are in the model frame: x to the right, y up from the ground at rest, z backwards (the
// nose at -z), as in shared/car-physics.js. RIDE is the chassis origin's height above the ground
// at rest.
export const RIDE = 0.685;
const PAINT = paletteColor(0x485253);
const FINISHES = [null, paletteColor(0x974932), paletteColor(0x516638)];
const TRIM = paletteColor(0x1b1d1f);
const GLASS = paletteColor(0x273942);
const METAL = paletteColor(0x65615b);
const LAMP = paletteColor(0xdbcc9d);
const TAIL = paletteColor(0xb24835);
const RUBBER = paletteColor(0x252320);
const HUB = paletteColor(0x8a857a);

const BODY = [
  [0, 0.64, 0, 1.76, 0.36, 4.1, PAINT],
  [0, 0.4, 0, 1.66, 0.16, 3.96, TRIM],
  [0, 1.08, 0.38, 1.54, 0.48, 1.87, GLASS, FORM.cabin],
  [0, 1.345, 0.48, 1.32, 0.075, 1.24, PAINT],
  [0, 0.86, -1.3, 1.6, 0.08, 1.45, PAINT],
  [0, 0.96, -1.03, 0.42, 0.2, 0.57, METAL],
  [0, 0.86, 1.62, 1.62, 0.1, 0.8, PAINT],
  [0, 0.47, -2.06, 1.69, 0.16, 0.21, TRIM],
  [0, 0.47, 2.06, 1.69, 0.16, 0.21, TRIM],
  [0, 0.65, -2.07, 0.84, 0.18, 0.075, TRIM],
  [0, 0.665, 2.057, 0.44, 0.166, 0.036, LAMP],
  [0, 0.81, 2.02, 1.68, 0.043, 0.12, TRIM],
  // Rear screen louvres and a roof rack.
  ...[0, 1, 2].map(i => [0, 0.95 + i * 0.12, 1.41 - i * 0.08, 1.29 - i * 0.06, 0.036, 0.104, TRIM]),
  ...[-1, 1].flatMap(side => [
    [side * 0.56, 1.409, 0.49, 0.054, 0.08, 1.16, TRIM],
    [0, 1.453, 0.47 + side * 0.42, 1.32, 0.041, 0.061, METAL],
    [side * 0.698, 1.069, 0.52, 0.091, 0.499, 0.093, TRIM],
    [side * 0.927, 0.955, -0.32, 0.21, 0.105, 0.16, PAINT],
    [side * 0.927, 0.955, -0.234, 0.17, 0.075, 0.019, METAL],
    [side * 0.88, 0.379, 0, 0.12, 0.091, 1.77, TRIM],
    ...[-1.33,1.33].map(z => [side * 0.86, 0.764, z, 0.264, 0.144, 0.94, PAINT]),
    [side * 0.55, 0.68, -2.09, 0.14, 0.14, 0.05, LAMP, FORM.oval],
    [side * 0.72, 0.68, -2.09, 0.14, 0.14, 0.05, LAMP, FORM.oval],
    [side * 0.62, 0.7, 2.08, 0.34, 0.12, 0.05, TAIL],
    [side * 0.67, 0.37, 2.08, 0.12, 0.12, 0.25, METAL],
  ]),
];

export function rotate(q, v) {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

function multiply([ax, ay, az, aw], [bx, by, bz, bw]) {
  return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
}
const turnY = angle => [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)];
const turnX = angle => [Math.sin(angle / 2), 0, 0, Math.cos(angle / 2)];

// A quaternion as three.js 'YXZ' Euler angles: the native box turns by roll about its z axis,
// then pitch about x, then yaw (prop-record.js SURFACE.BOX).
export function eulerYXZ([x, y, z, w]) {
  const m13 = 2 * (x * z + w * y), m23 = 2 * (y * z - w * x), m33 = 1 - 2 * (x * x + y * y);
  const m21 = 2 * (x * y + w * z), m22 = 1 - 2 * (x * x + z * z);
  const pitch = Math.asin(Math.max(-1, Math.min(1, -m23)));
  if (Math.abs(m23) < 0.9999999) return { yaw: Math.atan2(m13, m33), pitch, roll: Math.atan2(m21, m22) };
  const m11 = 1 - 2 * (y * y + z * z), m31 = 2 * (x * z - w * y);
  return { yaw: Math.atan2(-m31, m11), pitch, roll: 0 };
}

// Records for the car at its physics pose: position, orientation (a quaternion), and each
// wheel's suspension length, steering and spin.
export function carRecords(out, car, { door = 0, passenger = false, time = 0 } = {}) {
  const q = car.orientation;
  const p = car.position;
  const place = (x, y, z, w, h, d, color, turn = q, form = FORM.panel, glow = 0) => {
    const c = rotate(q, [x, y, z]);
    const { yaw, pitch, roll } = eulerYXZ(turn);
    pushBox(out, { x: p[0] + c[0], y: p[1] + c[1] - h / 2, z: p[2] + c[2], width: w, height: h, length: d,
      yaw: wrapYaw(-yaw), color, code: glow, a: pitch, b: form, c: roll });
  };
  const dust = car.dust ?? 0;
  const paint = FINISHES[car.paint] ?? paletteColor((72 + Math.round(53 * dust)) << 16 | (82 + Math.round(26 * dust)) << 8 | 83);
  const braking = car.controls.driving && (car.drivetrain?.braking || car.controls.handbrake);
  const reversing = car.controls.driving && car.drivetrain?.gear === 'R';
  for (const [x, y, z, w, h, d, color, form] of BODY) {
    const lamp = color === TAIL && braking;
    const dent = z < -1.95 ? (car.dent ?? 0) * (0.16 + x * 0.13) : 0;
    const pigment = lamp ? paletteColor(0xff4023) : color === PAINT ? paint : color;
    place(x, y - RIDE + dent * 0.42, z + dent, w, h, d, pigment, q, form, lamp ? 1 : 0);
  }
  for (const side of [-1, 1]) {
    place(side * 0.38, 0.69 - RIDE, 2.075, 0.109, 0.086, 0.048, reversing ? LAMP : METAL, q, FORM.panel, reversing ? 1 : 0);
    const angle = side < 0 ? -door : 0;
    const hinge = multiply(q, turnY(angle));
    const panel = (offset, y, w, h, d, color) =>
      place(side * 0.88 + offset * Math.sin(angle), y - RIDE, -0.59 + offset * Math.cos(angle), w, h, d, color, hinge);
    panel(0.57, 0.626, 0.056, 0.42, 1.14, paint);
    panel(0.94, 0.741, 0.082, 0.036, 0.199, METAL);
  }
  // Co-op variants share all suspension and collision dimensions.
  if (car.paint === 1) {
    for (const side of [-1, 1]) {
      place(side * 0.52, 1.04 - RIDE, 1.81, 0.065, 0.31, 0.14, TRIM);
      place(side * 0.39, 0.912 - RIDE, -1.33, 0.16, 0.015, 1.36, LAMP);
    }
    place(0, 1.2 - RIDE, 1.81, 1.72, 0.068, 0.3, TRIM);
  } else if (car.paint === 2) {
    place(0, 1.62 - RIDE, 0.49, 1.04, 0.3, 0.9, paint);
    for (const side of [-1, 1]) place(side * 0.32, 1.624 - RIDE, 0.49, 0.064, 0.31, 0.915, TRIM);
  }
  if (passenger) {
    // The companion rides at the passenger window, moving with the chassis.
    const bob = 0.012 * Math.sin(time * 3.4);
    const fur = paletteColor(0xb68b5e);
    place(0.77, 0.316 + bob, 0.27, 0.24, 0.29, 0.24, fur, q, FORM.oval);
    place(0.884, 0.45 + bob, 0.2, 0.224, 0.223, 0.254, fur, q, FORM.head);
    place(0.932, 0.422 + bob, 0.067, 0.13, 0.11, 0.157, TRIM, q, FORM.oval);
    for (const side of [-1, 1]) place(0.884 + side * 0.076, 0.565 + bob, 0.228, 0.083, 0.166, 0.1, TRIM, q, FORM.ear);
  }
  for (const [i, spot] of WHEEL_LAYOUT.entries()) {
    const wheel = car.wheels[i];
    const y = WHEEL_ANCHOR - wheel.length;
    const steered = multiply(q, turnY(wheel.steer));
    const side = Math.sign(spot.x);
    const spin = multiply(steered, turnX(wheel.rotation));
    const diameter = 2 * WHEEL_RADIUS;
    place(spot.x, y, spot.z, 0.238, diameter, diameter, RUBBER, spin, FORM.wheel);
    const hub = rotate(turnY(wheel.steer), [side * 0.035, 0, 0]);
    place(spot.x + hub[0], y, spot.z + hub[2], 0.24, 0.412, 0.412, HUB, spin, FORM.wheel);
    place(spot.x + hub[0], y, spot.z + hub[2], 0.25, 0.29, 0.29, TRIM, spin, FORM.wheel);
  }
}
