import { vehicleForm } from './vehicle-meshes.js?v=native-112-handling';
import { COMPANIONS } from './figures.js?v=native-112-handling';
import { FORM } from './actor-meshes.js?v=native-112-handling';
import { WHEEL_ANCHOR, WHEEL_LAYOUT } from '../shared/car-physics.js?v=roadside-28';
import { paletteColor, pushBox, wrapYaw } from './prop-record.js?v=native-112-handling';

// Local geometry uses metres above the ground at rest. Only moving parts
// and variant accessories need separate transforms.
export const RIDE = 0.685;
const FINISHES = [0x191b20, 0x913e29, 0x525639];
const TRIM = paletteColor(0x18191a);
const METAL = paletteColor(0x787572);
const LAMP = paletteColor(0xe3ce9d);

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
export function carRecords(out, car, { paint: finish = car.paint, coat = 0, carDetail = 'high', door = 0, passenger = false, time = 0, headlights = 0 } = {}) {
  const q = car.orientation;
  const p = car.position;
  // Almost every panel shares one rotation. Wheels and hinged parts
  // supply a different set of angles only when they turn.
  const chassis = eulerYXZ(q);
  const place = (x, y, z, w, h, d, color, angles = chassis, form = FORM.panel, glow = 0) => {
    const c = rotate(q, [x, y, z]);
    const { yaw, pitch, roll } = angles;
    pushBox(out, { x: p[0] + c[0], y: p[1] + c[1] - h / 2, z: p[2] + c[2], width: w, height: h, length: d,
      yaw: wrapYaw(-yaw), color, code: glow, a: pitch, b: form, c: roll });
  };
  const dust = car.dust ?? 0;
  const paint = paletteColor((FINISHES[finish] ?? FINISHES[0]) + (Math.round(54*dust) << 16)
    + (Math.round(37*dust) << 8) + Math.round(15*dust));
  const braking = car.controls.driving && (car.drivetrain?.braking || car.controls.handbrake);
  const reversing = car.controls.driving && car.drivetrain?.gear === 'R';
  // The shell and door use a unit scale. The shader applies nose damage
  // to the shell only. The door swings around its forward edge.
  place(0, -RIDE, 0, 2, 2, 2, paint, chassis, vehicleForm('shell',carDetail), car.dent ?? 0);
  const hinge = door ? eulerYXZ(multiply(q,turnY(-door))) : chassis;
  const dx = -.864, dz = -.59;
  const ox = dx * (1-Math.cos(door)) + dz * Math.sin(door);
  const oz = dz * (1-Math.cos(door)) - dx * Math.sin(door);
  place(ox, -RIDE, oz, 2, 2, 2, paint, hinge, vehicleForm('door',carDetail));
  for (const [i, spot] of WHEEL_LAYOUT.entries()) {
    const wheel = car.wheels[i];
    const spin = eulerYXZ(multiply(multiply(q, turnY(wheel.steer)), turnX(wheel.rotation)));
    place(spot.x, WHEEL_ANCHOR - wheel.length, spot.z, 2, 2, 2, TRIM, spin, vehicleForm('wheel',carDetail));
  }
  for (const side of [-1, 1]) {
    if (headlights) {
      const rake = eulerYXZ(multiply(q, turnX(Math.atan(0.66))));
      for (const x of [0.48, 0.69]) place(side*x, .617-RIDE, -2.139, .173, .149, .012, LAMP, rake, FORM.panel, headlights);
    }
    place(side*.558, .67-RIDE, 2.126, .419,.107,.024, paletteColor(braking ? 0xff4926 : 0xa12d23),
      chassis, FORM.panel, braking ? 1 : 0.42 * headlights);
    place(side*.278, .67-RIDE, 2.126, .107,.085,.023, reversing ? LAMP : METAL, chassis, FORM.panel, reversing ? 1 : 0);
    if (carDetail !== 'low') for (const x of [.482,.633]) place(side*x,.67-RIDE,2.14,.014,.12,.012,TRIM);
    if (finish === 1) {
      place(side*.36,.881-RIDE,-1.28,.145,.013,1.16,LAMP,eulerYXZ(multiply(q,turnX(-.052))));
      place(side*.793,1.029-RIDE,2.017,.041,.157,.236,TRIM);
    }
  }
  if (finish === 1) {
    place(0,1.112-RIDE,2.015,1.827,.042,.223,TRIM);
  } else if (finish === 2) {
    // Fuel drums strapped across the sloping rear deck.
    for (const z of [1.297,1.658]) {
      const y = 1.36 - (z-1.297)*.41;
      place(0,y-RIDE,z,1.082,.35,.35,paint,chassis,FORM.wheel);
      for (const side of [-1,1]) place(side*.351,y-RIDE,z,.051,.363,.363,TRIM,chassis,FORM.wheel);
    }
  }
  if (passenger) {
    // The companion rides at the passenger window, moving with the chassis.
    const bob = 0.012 * Math.sin(time * 3.4);
    const fur = (COMPANIONS[coat] ?? COMPANIONS[0]).coat;
    place(0.77, 0.316 + bob, 0.27, 0.24, 0.29, 0.24, fur, chassis, FORM.oval);
    place(0.884, 0.45 + bob, 0.2, 0.224, 0.223, 0.254, fur, chassis, FORM.head);
    place(0.932, 0.422 + bob, 0.067, 0.13, 0.11, 0.157, TRIM, chassis, FORM.oval);
    for (const side of [-1, 1]) place(0.884 + side * 0.076, 0.565 + bob, 0.228, 0.083, 0.166, 0.1, TRIM, chassis, FORM.ear);
  }
}
