import { pushBox, wrapYaw } from './prop-record.js?v=native-93-weathering';

// The survivor and his dog as native box records, rebuilt each frame (drawn as actors with the
// car). Colours and joint positions follow the original's survivor-model.js and dog-model.js.
// Each figure faces -z in its own frame (x to its right, y up from the feet); a limb is a box
// hanging from its joint, swung forward by a positive angle about x. Native boxes yaw and pitch
// but do not roll, which is all a walk needs.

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
const mix = (a, b, t) => a + (b - a) * t;

// Writes boxes for one figure at (x, y, z) turned by `yaw` (three.js sense: its back, +z, points
// along (sin yaw, cos yaw)).
function poser(out, { x, y, z, yaw, scale: k = 1 }) {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const box = (cx, cy, cz, w, h, d, color, pitch = 0, turn = 0) => {
    pushBox(out, { x: x + (cx * cos + cz * sin) * k, y: y + (cy - h / 2) * k, z: z + (-cx * sin + cz * cos) * k,
      width: w * k, height: h * k, length: d * k, yaw: wrapYaw(-(yaw + turn)), color, a: pitch });
  };
  // A limb of length `length` hanging from (jx, jy, jz), swung by `angle`; returns its far end.
  const limb = (jx, jy, jz, length, w, d, color, angle, turn = 0) => {
    const ey = jy - Math.cos(angle) * length;
    const ez = jz - Math.sin(angle) * length;
    // Turned about y at the joint (a tail's wag), the far end swings sideways.
    const ex = jx + Math.sin(turn) * (ez - jz);
    const ezTurned = jz + Math.cos(turn) * (ez - jz);
    box((jx + ex) / 2, (jy + ey) / 2, (jz + ezTurned) / 2, w, length, d, color, angle, turn);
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

export function survivorRecords(out, figure) {
  const start = out.length;
  const { box, limb } = poser(out, figure);
  const { phase = 0, stride = 0 } = figure;
  const lean = 0.08 * stride;
  // `weapon`: weapons.pose() (shared/weapons.js) or null; `gear`: which guns hang on him.
  const gun = figure.weapon;
  const aimAngle = Math.PI / 2 + Math.max(-1, Math.min(1, gun?.pitch ?? 0));
  const kick = (gun?.recoil ?? 0) * 0.18;
  let rightHand = null;
  for (const side of [-1, 1]) {
    const swing = side * Math.sin(phase) * 0.55 * stride;
    // The knee bends as the leg comes forward and lifts the foot.
    const bend = Math.max(0, Math.sin(phase + (side > 0 ? 0 : Math.PI) - 0.9)) * 0.95 * stride;
    const knee = limb(side * 0.095, 0.93, 0, 0.42, 0.15, 0.17, MAN.trousers, swing);
    const foot = limb(side * 0.1, knee[1], knee[2], 0.4, 0.12, 0.14, MAN.trousers, swing - bend);
    box(side * 0.1, foot[1] - 0.055, foot[2] - 0.05, 0.13, 0.11, 0.27, MAN.boots, 0);
    // Arms swing against the legs, the elbows a little bent; a drawn gun brings them up.
    let arm = -swing * 0.75;
    let fore = arm + 0.25 + 0.2 * stride;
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
    const elbow = limb(side * 0.235, 1.44, 0, 0.29, 0.11, 0.12, MAN.jacket, arm, turn);
    const hand = limb(elbow[0], elbow[1], elbow[2], 0.26, 0.09, 0.1, MAN.jacket, fore, turn * 1.6);
    box(hand[0], hand[1] + 0.02, hand[2], 0.09, 0.1, 0.1, MAN.glove);
    if (side > 0) rightHand = { hand, fore };
  }
  if (gun && gun.draw > 0.35) {
    // The gun in his right hand, along the forearm.
    const [hx, hy, hz] = rightHand.hand;
    const pitch = rightHand.fore - Math.PI / 2;
    const along = (d, up = 0) => [hx, hy + Math.sin(pitch) * d + Math.cos(pitch) * up, hz - Math.cos(pitch) * d + Math.sin(pitch) * up];
    if (gun.kind === 'pistol') {
      box(...along(0.07, 0.07), 0.035, 0.035, 0.2, GUN.steel, pitch);
      box(...along(0.0, 0.0), 0.03, 0.11, 0.045, GUN.grip, pitch);
    } else {
      box(...along(0.25, 0.06), 0.045, 0.06, 0.85, GUN.wood, pitch);
      box(...along(0.55, 0.08), 0.025, 0.025, 0.4, GUN.steel, pitch);
      box(...along(0.12, 0.13), 0.035, 0.035, 0.18, GUN.sight, pitch);
      box(...along(0.15, -0.02), 0.03, 0.1, 0.06, GUN.magazine, pitch);
    }
  }
  // Holstered: the pistol at his right hip, the rifle slung across his back.
  if (figure.gear?.pistol) box(0.22, 0.97, 0.02, 0.04, 0.17, 0.1, GUN.grip, 0.15);
  if (figure.gear?.rifle) box(0.05, 1.25, 0.27, 0.05, 0.95, 0.06, GUN.wood, 0.08);
  box(0, 0.965, 0, 0.34, 0.17, 0.21, MAN.trousers);
  box(0, 1.02, 0, 0.35, 0.05, 0.22, MAN.belt);
  box(0, 1.27, 0.01, 0.42, 0.46, 0.25, MAN.jacket, lean);
  box(0, 1.3, -0.115, 0.16, 0.36, 0.03, MAN.shirt, lean);
  box(0, 1.25, 0.18, 0.3, 0.32, 0.13, MAN.pack, lean);
  for (const side of [-1, 1]) box(side * 0.12, 1.32, -0.13, 0.04, 0.4, 0.02, MAN.strap, lean);
  box(0, 1.54, 0, 0.1, 0.1, 0.1, MAN.skin);
  box(0, 1.69, -0.01, 0.2, 0.24, 0.22, MAN.skin);
  box(0, 1.815, 0, 0.215, 0.06, 0.235, MAN.hair);
  box(0, 1.73, 0.1, 0.215, 0.16, 0.04, MAN.hair);
  box(0, 1.715, -0.125, 0.17, 0.045, 0.02, MAN.lens);
  plant(out, start, figure.y);
}

// The dog: about 0.6 m at the shoulder. A trot moves diagonal legs together; `wag` swings the
// tail; `sit` (0-1) lowers the hindquarters; `lie` (0-1) folds the legs under it; `hostile`
// (0-1) drops the head and tail; `dead` lays the head down. `colors` a coat (FERAL_COATS) over
// his dog's; `collar` false for a feral dog. `scale` sizes the whole dog.
export function dogRecords(out, figure, colors = DOG, collar = true) {
  const start = out.length;
  const { box, limb } = poser(out, figure);
  const { phase = 0, stride = 0, wag = 0, sit = 0, lie = 0, hostile = 0, dead = false } = figure;
  const drop = 0.2 * sit;
  for (const [front, side, z, y] of [[true, 1, -0.2, 0.47], [true, -1, -0.2, 0.47], [false, 1, 0.26, 0.47], [false, -1, 0.26, 0.47]]) {
    const diagonal = front === (side > 0) ? 0 : Math.PI;
    const swing = Math.sin(phase + diagonal) * 0.6 * stride;
    const hip = front ? y : y - drop;
    const upper = mix(front ? swing : swing - 0.35 - sit * 0.9, front ? 1.45 : 1.3, lie);
    const lower = mix(front ? swing * 0.5 : swing * 0.5 + 0.35 + sit * 1.1, front ? 1.5 : -1.4, lie);
    const knee = limb(side * (front ? 0.085 : 0.095), hip, z, front ? 0.22 : 0.2, 0.07, 0.08, colors.coat, upper);
    const foot = limb(knee[0], knee[1], knee[2], front ? 0.21 : 0.17, 0.05, 0.06, colors.pale, lower);
    box(foot[0], foot[1] - 0.02, foot[2] - 0.03, 0.06, 0.04, 0.08, colors.pale);
  }
  const back = Math.atan2(drop, 0.36);
  box(0, 0.5 - drop / 2, 0.04, 0.21, 0.22, 0.52, colors.coat, -back);
  box(0, 0.615 - drop / 2, 0.06, 0.17, 0.03, 0.42, colors.saddle, -back);
  box(0, 0.42 - drop / 2, -0.06, 0.15, 0.06, 0.36, colors.pale, -back);
  // Neck and head, nodding a little with the trot; low and forward when hostile, down when dead.
  const nod = 0.06 * stride * Math.sin(phase * 2) - 0.1 * hostile - (dead ? 0.2 : 0);
  const reach = -0.06 * hostile;
  box(0, 0.62, -0.3, 0.12, 0.2, 0.12, colors.coat, -0.6 - 0.4 * hostile);
  if (collar) box(0, 0.64, -0.26, 0.14, 0.04, 0.06, DOG.collar, -0.6);
  box(0, 0.75 + nod, -0.4 + reach, 0.15, 0.15, 0.17, colors.coat);
  box(0, 0.71 + nod, -0.52 + reach, 0.09, 0.08, 0.13, colors.muzzle);
  box(0, 0.735 + nod, -0.585 + reach, 0.04, 0.03, 0.02, DOG.nose);
  for (const side of [-1, 1]) {
    box(side * 0.055, 0.85 + nod - 0.04 * hostile, -0.37 + reach, 0.04, 0.08, 0.05, colors.saddle, -0.5 * hostile);
    box(side * 0.05, 0.78 + nod, -0.486 + reach, 0.02, 0.02, 0.01, DOG.eye);
  }
  // The tail, held up and wagging, or low behind a hostile dog.
  limb(0, 0.57 - drop, 0.29, 0.3, 0.05, 0.05, colors.coat, mix(-2.3 + sit * 0.8, -0.5, Math.max(hostile, dead ? 1 : 0)), wag);
  plant(out, start, figure.y);
}
