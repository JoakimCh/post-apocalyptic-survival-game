import { WHEEL_ANCHOR, WHEEL_LAYOUT, WHEEL_RADIUS } from '../shared/car-physics.js?v=roadside-24';
import { paletteColor, pushBox, wrapYaw, VEHICLE } from './prop-record.js?v=native-93-weathering';

// The survivor's car as native box records, rebuilt from the physics pose every frame (drawn as
// actors, renderer.js setActors). After the original's dark car (vehicle-models.js): a low body,
// glass cabin, bonnet scoop, twin round headlamps and exhausts. Every part takes the body's full
// orientation (yaw, pitch and roll); the wheels sit where the physics puts them.
//
// Parts are in the model frame: x to the right, y up from the ground at rest, z backwards (the
// nose at -z), as in shared/car-physics.js. RIDE is the chassis origin's height above the ground
// at rest.
export const RIDE = 0.685;
const PAINT = paletteColor(0x2a2e33);
const TRIM = paletteColor(0x1b1d1f);
const GLASS = paletteColor(0x39535c);
const METAL = paletteColor(0x65615b);
const LAMP = paletteColor(0xdbcc9d);
const TAIL = paletteColor(0xb24835);
const RUBBER = paletteColor(0x252320);
const HUB = paletteColor(0x8a857a);

const BODY = [
  [0, 0.64, 0, 1.76, 0.36, 4.1, PAINT, VEHICLE.playerBody],
  [0, 0.4, 0, 1.66, 0.16, 3.96, TRIM],
  [0, 1.08, 0.38, 1.3, 0.48, 1.7, GLASS, VEHICLE.playerCabin],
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

// A tyre is a dozen-sided prism: six slabs across the wheel, each turned a further 30 degrees,
// whose overlap is round. The hub is a smaller, wider hexagon in the same way, which shows the
// spin.
const TYRE_SLABS = 6;
const HUB_SLABS = 3;
const slab = (radius, slabs) => 2 * radius * Math.tan(Math.PI / (2 * slabs));

// Records for the car at its physics pose: position, orientation (a quaternion), and each
// wheel's suspension length, steering and spin.
export function carRecords(out, car) {
  const q = car.orientation;
  const p = car.position;
  const place = (x, y, z, w, h, d, color, turn = q, code) => {
    const c = rotate(q, [x, y, z]);
    const { yaw, pitch, roll } = eulerYXZ(turn);
    pushBox(out, { x: p[0] + c[0], y: p[1] + c[1] - h / 2, z: p[2] + c[2], width: w, height: h, length: d,
      yaw: wrapYaw(-yaw), color, code, a: pitch, c: roll });
  };
  for (const [x, y, z, w, h, d, color, code] of BODY) place(x, y - RIDE, z, w, h, d, color, q, code);
  for (const [i, spot] of WHEEL_LAYOUT.entries()) {
    const wheel = car.wheels[i];
    const y = WHEEL_ANCHOR - wheel.length;
    const steered = multiply(q, turnY(wheel.steer));
    const side = Math.sign(spot.x);
    for (let k = 0; k < TYRE_SLABS; k++) {
      place(spot.x, y, spot.z, 0.23, slab(WHEEL_RADIUS, TYRE_SLABS), 2 * WHEEL_RADIUS, RUBBER,
        multiply(steered, turnX(wheel.rotation + k * Math.PI / TYRE_SLABS)));
    }
    const hub = rotate(turnY(wheel.steer), [side * 0.02, 0, 0]);
    for (let k = 0; k < HUB_SLABS; k++) {
      place(spot.x + hub[0], y, spot.z + hub[2], 0.24, slab(0.2, HUB_SLABS), 0.4, HUB,
        multiply(steered, turnX(wheel.rotation + k * Math.PI / HUB_SLABS)));
    }
  }
}
