import { FORM } from './actor-meshes.js?v=native-102-traveler';
import { pushBox, wrapYaw } from './prop-record.js?v=native-102-traveler';

// Rigid joints in model space. Forward is -z. Each pose is uploaded in one batch.

// The original's colours are linear; the native packing stores linear channels.
const linear = ([r, g, b]) => Math.round(r * 255) | Math.round(g * 255) << 8 | Math.round(b * 255) << 16;
const MAN = Object.fromEntries(Object.entries({
  jacket: [0.15, 0.10, 0.075], shirt: [0.24, 0.21, 0.17], trousers: [0.30, 0.27, 0.21], belt: [0.06, 0.05, 0.04],
  boots: [0.065, 0.055, 0.045], skin: [0.55, 0.38, 0.28], hair: [0.09, 0.07, 0.055], glove: [0.10, 0.075, 0.06],
  strap: [0.20, 0.13, 0.08], lens: [0.018, 0.022, 0.028], pack: [0.17, 0.15, 0.1],
}).map(([name, rgb]) => [name, linear(rgb)]));
const DOG = Object.fromEntries(Object.entries({
  coat: [0.40, 0.27, 0.15], saddle: [0.13, 0.095, 0.07], pale: [0.62, 0.50, 0.35], muzzle: [0.10, 0.075, 0.06],
  nose: [0.025, 0.022, 0.02], collar: [0.30, 0.09, 0.06], eye: [0.03, 0.02, 0.015],
}).map(([name, rgb]) => [name, linear(rgb)]));

// The guns' colours, from the original's gun-models.js (sRGB hex, made linear).
const GUN = Object.fromEntries(Object.entries({
  steel: 0x3b3a37, grip: 0x3a2c22, wood: 0x6a4a2e, magazine: 0x2a2926, sight: 0x111110,
}).map(([name, hex]) => [name, linear([hex >> 16, hex >> 8 & 255, hex & 255].map(c => (c / 255) ** 2.2))]));
const SCARF = linear([0.36, 0.093, 0.036]);
const mix = (a, b, t) => a + (b - a) * t;

// Writes boxes for one figure at (x, y, z) turned by `yaw` (three.js sense: its back, +z, points
// along (sin yaw, cos yaw)).
function poser(out, { x, y, z, yaw, scale: k = 1 }) {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const box = (cx, cy, cz, w, h, d, color, pitch = 0, turn = 0, form = FORM.panel) => {
    pushBox(out, { x: x + (cx * cos + cz * sin) * k, y: y + (cy - h / 2) * k, z: z + (-cx * sin + cz * cos) * k,
      width: w * k, height: h * k, length: d * k, yaw: wrapYaw(-(yaw + turn)), color, code: 0, a: pitch, b: form });
  };
  // A limb of length `length` hanging from (jx, jy, jz), swung by `angle`; returns its far end.
  const limb = (jx, jy, jz, length, w, d, color, angle, turn = 0) => {
    const ey = jy - Math.cos(angle) * length;
    const ez = jz - Math.sin(angle) * length;
    // Turned about y at the joint (a tail's wag), the far end swings sideways.
    const ex = jx + Math.sin(turn) * (ez - jz);
    const ezTurned = jz + Math.cos(turn) * (ez - jz);
    box((jx + ex) / 2, (jy + ey) / 2, (jz + ezTurned) / 2, w, length, d, color, angle, turn, FORM.limb);
    return [ex, ey, ezTurned];
  };
  return { box, limb };
}

// Sets a figure's lowest part on the ground at y: a swinging leg lifts the body otherwise.
function plant(out, start, y) {
  let low = Infinity;
  for (let i = start; i < out.length; i += 12) low = Math.min(low, out[i + 1]);
  for (let i = start; i < out.length; i += 12) out[i + 1] += y - low;
}

// The survivor: 1.8 m tall. `phase` runs the walk cycle (radians), `stride` (0-1) how far it
// swings: 0 standing, about 0.6 walking, 1 running.
// Feral dogs (shared/feral-dogs.js) in the original's coats (dog-model.js FERAL_COATS).
export const FERAL_COATS = [
  { coat: [0.29, 0.23, 0.155], saddle: [0.11, 0.09, 0.07], pale: [0.45, 0.39, 0.30], muzzle: [0.10, 0.075, 0.06] },
  { coat: [0.33, 0.165, 0.08], saddle: [0.12, 0.065, 0.04], pale: [0.43, 0.30, 0.19], muzzle: [0.08, 0.05, 0.035] },
  { coat: [0.19, 0.18, 0.17], saddle: [0.05, 0.05, 0.048], pale: [0.34, 0.32, 0.29], muzzle: [0.05, 0.045, 0.04] },
  { coat: [0.38, 0.29, 0.18], saddle: [0.18, 0.13, 0.075], pale: [0.50, 0.43, 0.32], muzzle: [0.12, 0.09, 0.06] },
].map(coat => Object.fromEntries(Object.entries(coat).map(([name, rgb]) => [name, linear(rgb)])));

export const COMPANIONS = [DOG,
  { ...DOG, ...FERAL_COATS[2], pale: linear([0.78, 0.74, 0.66]), collar: linear([0.11, 0.33, 0.37]) },
  { ...DOG, coat: linear([0.8, 0.66, 0.46]), pale: linear([0.92, 0.84, 0.69]), saddle: linear([0.62, 0.46, 0.3]) },
];

const OUTFITS = [MAN,
  { ...MAN, jacket: linear([0.07, 0.15, 0.19]), trousers: linear([0.11, 0.10, 0.08]), hair: linear([0.43, 0.26, 0.09]) },
  { ...MAN, jacket: linear([0.25, 0.09, 0.04]), trousers: linear([0.10, 0.14, 0.09]), skin: linear([0.29, 0.15, 0.08]) },
];

export function survivorRecords(out, figure) {
  const outfit = OUTFITS[figure.character] ?? MAN;
  const start = out.length;
  const { box, limb } = poser(out, figure);
  const { phase = 0, stride = 0 } = figure;
  const time = figure.time ?? 0;
  const crouch = figure.crouch ?? 0;
  const run = Math.max(0, (stride - 0.55) / 0.45);
  const lean = -0.06 * stride - 0.18 * run - 0.32 * crouch;
  const breath = 0.012 * Math.sin(time * 2.7) * (1 - stride);
  const twist = Math.sin(phase) * stride * 0.12;
  const sway = Math.sin(time * 1.3) * 0.018 * (1 - stride);
  // `weapon`: weapons.pose() (shared/weapons.js) or null; `gear`: which guns hang on him.
  const gun = figure.weapon;
  const aimAngle = Math.PI / 2 + Math.max(-1, Math.min(1, gun?.pitch ?? 0));
  const kick = (gun?.recoil ?? 0) * 0.18;
  let rightHand = null;
  for (const side of [-1, 1]) {
    // Solve two rigid links to a planted ankle. A short probe at each
    // footprint lets the uphill boot lift independently on uneven ground.
    const beat = side * Math.sin(phase);
    const travel = 0.068 * side * (1 - stride) + beat * stride * (0.41 + 0.09 * run) * (1 - 0.36 * crouch);
    const lift = Math.max(0, side * Math.cos(phase)) ** 2 * stride * (0.16 + run * 0.17);
    const rise = figure.stepAt?.(side * 0.1, -travel) ?? 0;
    const drop = 0.812 - crouch * 0.35 - lift - rise - 0.083 * stride - (figure.airborne ? 0.095 : 0);
    const reach = Math.min(0.82, Math.hypot(drop, travel));
    const bend = Math.acos(Math.max(-1, Math.min(1, (reach * reach - 0.42 ** 2 - 0.4 ** 2) / (2 * 0.42 * 0.4))));
    const swing = Math.atan2(travel, drop) + Math.atan2(0.4 * Math.sin(bend), 0.42 + 0.4 * Math.cos(bend));
    const knee = limb(side * 0.095, 0.93, 0, 0.42, 0.15, 0.17, outfit.trousers, swing);
    const foot = limb(side * 0.1, knee[1], knee[2], 0.4, 0.12, 0.14, outfit.trousers, swing - bend);
    box(side * 0.1, foot[1] - 0.055, foot[2] - 0.05, 0.14, 0.12, 0.29, outfit.boots, 0, 0, FORM.boot);
    box(side * 0.1, foot[1] - 0.112, foot[2] - 0.05, 0.145, 0.03, 0.29, outfit.belt);
    box(...knee, 0.14, 0.14, 0.17, outfit.strap, swing, 0, FORM.oval);
    // Arms swing against the legs, the elbows a little bent; a drawn gun brings them up.
    let arm = -0.105 * (1 - stride) - beat * stride * 0.65 - run * 0.28;
    let fore = arm + 0.25 + 0.3 * stride + 0.77 * run;
    let turn = 0;
    if (gun && (side > 0 || gun.kind === 'rifle' || gun.aim > 0)) {
      const raised = side > 0 ? [mix(0.35, aimAngle, gun.aim), mix(1.2, aimAngle, gun.aim)]
        : gun.kind === 'rifle' ? [mix(0.3, aimAngle - 0.25, gun.aim), mix(1.35, aimAngle + 0.05, gun.aim)]
          : [aimAngle * 0.95, aimAngle];
      arm = mix(arm, raised[0] + kick, gun.draw);
      fore = mix(fore, raised[1] + kick, gun.draw);
      // Both hands meet on a pistol; on a rifle the left one reaches along the fore-end.
      turn = side * (gun.kind === 'pistol' ? 0.32 : 0.18) * gun.aim * gun.draw;
    }
    const elbow = limb(side * 0.23 + sway, 1.44 + breath, lean * 0.15 - side * twist * 0.22, 0.29, 0.133, 0.148, outfit.jacket, arm, turn);
    const hand = limb(elbow[0], elbow[1], elbow[2], 0.26, 0.115, 0.118, outfit.jacket, fore, turn * 1.6);
    box(hand[0], hand[1] + 0.02, hand[2], 0.105, 0.12, 0.115, outfit.glove, fore, turn, FORM.oval);
    if (side > 0) rightHand = { hand, fore };
  }
  if (gun && gun.draw > 0.35) {
    // The gun in his right hand, along the forearm.
    const [hx, hy, hz] = rightHand.hand;
    const pitch = rightHand.fore - Math.PI / 2;
    const along = (d, up = 0) => [hx, hy + Math.sin(pitch) * d + Math.cos(pitch) * up, hz - Math.cos(pitch) * d + Math.sin(pitch) * up];
    if (gun.kind === 'pistol') {
      box(...along(0.07, 0.07), 0.041, 0.042, 0.2, GUN.steel, pitch, 0, FORM.boot);
      box(...along(0.06, 0.046), 0.043, 0.018, 0.16, GUN.magazine, pitch);
      box(...along(0.0, 0.0), 0.03, 0.11, 0.045, GUN.grip, pitch);
    } else {
      box(...along(0.25, 0.06), 0.052, 0.075, 0.75, GUN.wood, pitch, 0, FORM.boot);
      box(...along(0.12, 0.07), 0.058, 0.083, 0.24, GUN.steel, pitch);
      box(...along(0.55, 0.08), 0.025, 0.025, 0.4, GUN.steel, pitch);
      box(...along(0.12, 0.13), 0.035, 0.035, 0.18, GUN.sight, pitch);
      box(...along(0.15, -0.02), 0.03, 0.1, 0.06, GUN.magazine, pitch);
    }
  }
  // Holstered: the pistol at his right hip, the rifle slung across his back.
  if (figure.gear?.pistol) box(0.22, 0.97, 0.02, 0.04, 0.17, 0.1, GUN.grip, 0.15);
  if (figure.gear?.rifle) {
    box(-0.19 + sway, 1.19 + breath, 0.22, 0.065, 0.63, 0.094, GUN.wood, 0.08, 0, FORM.limb);
    box(-0.19 + sway, 1.49 + breath, 0.245, 0.04, 0.47, 0.043, GUN.steel, 0.08);
  }
  box(0, 0.965, 0, 0.36, 0.20, 0.23, outfit.trousers, 0, 0, FORM.oval);
  box(0, 1.02, 0, 0.36, 0.065, 0.24, outfit.belt);
  const upper = 1.275 + breath;
  const z = lean * 0.25;
  box(sway, upper, z, 0.435, 0.52, 0.28, outfit.jacket, lean, twist, FORM.chest);
  box(sway, upper, z - 0.125, 0.119, 0.405, 0.045, outfit.shirt, lean, twist, FORM.limb);
  // Canvas pack, flap, rolled blanket and cinch straps.
  box(sway, upper, z + 0.19, 0.33, 0.40, 0.18, outfit.pack, lean, twist, FORM.boot);
  box(sway, upper + 0.10, z + 0.28, 0.34, 0.12, 0.035, outfit.trousers, lean);
  box(sway, upper - 0.092, z + 0.286, 0.26, 0.12, 0.07, outfit.strap, lean);
  box(sway, upper + 0.213, z + 0.20, 0.39, 0.115, 0.117, outfit.pack, 0, 0, FORM.wheel);
  for (const side of [-1, 1]) {
    box(sway + side * 0.104, upper, z + 0.306, 0.028, 0.34, 0.02, outfit.belt, lean);
    box(sway + side * 0.11, upper + 0.213, z + 0.20, 0.028, 0.124, 0.127, outfit.belt, 0, 0, FORM.wheel);
    box(sway + side * 0.14, upper, z - 0.12, 0.045, 0.42, 0.04, outfit.strap, lean);
  }
  const look = figure.look ?? 0;
  const head = (dy, dz, w, h, d, color, form = FORM.oval) =>
    box(sway + Math.sin(look) * dz, upper + dy, z * 1.7 + Math.cos(look) * dz, w, h, d, color, 0, look, form);
  head(0.247, -0.03, 0.31, 0.151, 0.308, SCARF);
  head(0.408, -0.01, 0.218, 0.267, 0.24, outfit.skin, FORM.head);
  head(0.374, -0.117, 0.048, 0.066, 0.071, outfit.skin);
  head(0.334, -0.057, 0.19, 0.113, 0.18, outfit.hair);
  const cap = figure.character === 1;
  head(0.49, 0, 0.25, cap ? 0.19 : 0.155, 0.275, cap ? outfit.jacket : outfit.hair);
  if (cap) head(0.47, 0, 0.259, 0.06, 0.283, outfit.strap);
  else head(0.46, -0.064, figure.character === 2 ? 0.41 : 0.253, 0.025, 0.32, outfit.strap, FORM.oval);
  head(0.422, -0.117, 0.216, 0.063, 0.06, outfit.lens, FORM.oval);
  plant(out, start, figure.y);
}

// The dog: about 0.6 m at the shoulder. A trot moves diagonal legs together; `wag` swings the
// tail; `sit` (0-1) lowers the hindquarters; `lie` (0-1) folds the legs under it; `hostile`
// (0-1) drops the head and tail; `dead` lays the head down. `colors` a coat (FERAL_COATS) over
// his dog's; `collar` false for a feral dog. `scale` sizes the whole dog.
export function dogRecords(out, figure, colors = COMPANIONS[figure.coat] ?? DOG, collar = true) {
  const start = out.length;
  const { box, limb } = poser(out, figure);
  const { phase = 0, stride = 0, wag = 0, sit = 0, lie = 0, hostile = 0, dead = false } = figure;
  const time = figure.time ?? 0;
  if (figure.far) {
    // At 55 m a dog is only a few pixels high on the tablet.
    box(0, 0.48 - 0.29 * lie, 0.045, 0.25, 0.28, 0.65, colors.coat, 0, 0, FORM.oval);
    box(0, 0.69 - 0.42 * lie, -0.34, 0.22, 0.25, 0.31, colors.muzzle, 0, 0, FORM.head);
    if (lie < 0.5) for (const z of [-0.18, 0.24]) box(0, 0.23, z, 0.18, 0.46, 0.09, colors.pale, 0, 0, FORM.limb);
    return;
  }
  const gallop = Math.max(0, (stride - 0.7) / 0.3);
  const drop = 0.2 * sit + 0.27 * lie;
  const lift = dead ? 0 : 0.014 * Math.sin(time * 3.6) + gallop * 0.055 * Math.sin(phase);
  const breadth = collar ? 1 : 0.77 + 0.073 * (figure.build ?? 1);
  for (const [front, side, z, y] of [[true, 1, -0.2, 0.47], [true, -1, -0.2, 0.47], [false, 1, 0.26, 0.47], [false, -1, 0.26, 0.47]]) {
    const diagonal = front === (side > 0) ? 0 : Math.PI;
    const beat = phase + diagonal;
    const swing = mix(Math.sin(beat) * 0.60, Math.sin(phase + side * 0.4 + (front ? 0 : 2.7)) * 0.91, gallop) * stride;
    const hip = (front ? y - lie * 0.27 : y - drop) + lift;
    const upper = mix(front ? swing : swing - 0.35 - sit * 0.9, front ? 1.45 : 1.3, lie);
    const lower = mix(front ? swing * 0.5 : swing * 0.5 + 0.35 + sit * 1.1, front ? 1.5 : -1.4, lie);
    const knee = limb(side * (front ? 0.085 : 0.095), hip, z, front ? 0.22 : 0.2, 0.10, 0.13, colors.coat, upper);
    const foot = limb(knee[0], knee[1], knee[2], front ? 0.21 : 0.17, 0.05, 0.06, colors.pale, lower);
    box(foot[0], foot[1] - 0.02, foot[2] - 0.03, 0.075, 0.054, 0.106, colors.pale, 0, 0, FORM.boot);
  }
  const back = Math.atan2(0.2 * sit, 0.46);
  const spine = 0.50 - drop + sit * 0.10 + lift;
  box(0, spine, 0.045, 0.235 * breadth, 0.24, 0.61, colors.coat, back, 0, FORM.oval);
  box(0, spine + 0.074, 0.06, 0.234 * breadth, 0.135, 0.48, colors.saddle, back, 0, FORM.oval);
  box(0, spine - 0.022, -0.158, 0.246 * breadth, 0.32, 0.26, colors.coat, back, 0, FORM.oval);
  box(0, spine - 0.064, -0.245, 0.16, 0.23, 0.125, colors.pale, back, 0, FORM.oval);
  const sniff = !dead && !hostile && stride < 0.1 && !sit && !lie ? Math.max(0, Math.sin(time * 1.6)) ** 4 : 0;
  const nod = 0.037 * stride * Math.sin(phase * 2) - 0.095 * hostile - (dead ? 0.26 : 0) - 0.17 * sniff;
  const neck = 0.61 + lift - lie * 0.27;
  const shake = !dead && sit > 0.8 ? Math.max(0, Math.sin(time * 0.69)) ** 16 * Math.sin(time * 31) * 0.52 : 0;
  const look = dead ? 0 : (figure.look ?? 0) + shake;
  const reach = -0.06 * hostile - 0.065 * sniff;
  box(0, neck + nod * 0.5, -0.276 + reach / 2, 0.188, 0.31, 0.20, colors.coat, -0.69 + nod, 0, FORM.oval);
  if (collar) box(0, neck + nod * 0.5, -0.29, 0.208, 0.055, 0.205, DOG.collar, -0.68, 0, FORM.limb);
  const head = (dx, dy, dz, w, h, d, paint, pitch = 0, form = FORM.oval) =>
    box(dx * Math.cos(look) + dz * Math.sin(look), neck + 0.117 + nod + dy,
      -0.38 + reach + dz * Math.cos(look) - dx * Math.sin(look), w, h, d, paint, pitch, look, form);
  head(0, 0, 0, 0.196, 0.199, 0.227, colors.coat);
  head(0, -0.036 + nod * 0.28, -0.124, 0.118, 0.103, 0.17, colors.muzzle, nod);
  head(0, -0.02 + nod * 0.4, -0.206, 0.065, 0.047, 0.046, DOG.nose);
  for (const side of [-1, 1]) {
    const flick = dead ? 0 : 0.35 * Math.max(0, Math.sin(3 * time + side)) ** 18;
    head(side * 0.065, 0.105 - 0.037 * hostile, 0.021, 0.078, 0.155, 0.085, colors.saddle, 0.14 + flick + 0.9 * hostile, FORM.ear);
    head(side * 0.061, 0.014, -0.089, 0.027, 0.029, 0.026, DOG.eye);
  }
  const tail = mix(-2.12 + sit * 0.75, -0.54, Math.max(hostile, dead ? 1 : 0));
  const mid = limb(0, spine + 0.03 - sit * 0.1, 0.28, 0.185, 0.07, 0.065, colors.coat, tail, wag);
  limb(...mid, 0.16, 0.052, 0.05, colors.pale, tail + 0.46, wag * 1.42);
  plant(out, start, figure.y);
}
