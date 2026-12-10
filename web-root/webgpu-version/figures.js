import { pushBox, wrapYaw } from './prop-record.js?v=native-68-vegetation';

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

// Writes boxes for one figure at (x, y, z) turned by `yaw` (three.js sense: its back, +z, points
// along (sin yaw, cos yaw)).
function poser(out, { x, y, z, yaw }) {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const box = (cx, cy, cz, w, h, d, color, pitch = 0, turn = 0) => {
    pushBox(out, { x: x + cx * cos + cz * sin, y: y + cy - h / 2, z: z - cx * sin + cz * cos,
      width: w, height: h, length: d, yaw: wrapYaw(-(yaw + turn)), color, a: pitch });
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
export function survivorRecords(out, figure) {
  const start = out.length;
  const { box, limb } = poser(out, figure);
  const { phase = 0, stride = 0 } = figure;
  const lean = 0.08 * stride;
  for (const side of [-1, 1]) {
    const swing = side * Math.sin(phase) * 0.55 * stride;
    // The knee bends as the leg comes forward and lifts the foot.
    const bend = Math.max(0, Math.sin(phase + (side > 0 ? 0 : Math.PI) - 0.9)) * 0.95 * stride;
    const knee = limb(side * 0.095, 0.93, 0, 0.42, 0.15, 0.17, MAN.trousers, swing);
    const foot = limb(side * 0.1, knee[1], knee[2], 0.4, 0.12, 0.14, MAN.trousers, swing - bend);
    box(side * 0.1, foot[1] - 0.055, foot[2] - 0.05, 0.13, 0.11, 0.27, MAN.boots, 0);
    // Arms swing against the legs, the elbows a little bent.
    const arm = -swing * 0.75;
    const elbow = limb(side * 0.235, 1.44, 0, 0.29, 0.11, 0.12, MAN.jacket, arm);
    const hand = limb(side * 0.24, elbow[1], elbow[2], 0.26, 0.09, 0.1, MAN.jacket, arm + 0.25 + 0.2 * stride);
    box(side * 0.24, hand[1] + 0.02, hand[2], 0.09, 0.1, 0.1, MAN.glove);
  }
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
// tail; `sit` (0-1) lowers the hindquarters.
export function dogRecords(out, figure) {
  const start = out.length;
  const { box, limb } = poser(out, figure);
  const { phase = 0, stride = 0, wag = 0, sit = 0 } = figure;
  const drop = 0.2 * sit;
  for (const [front, side, z, y] of [[true, 1, -0.2, 0.47], [true, -1, -0.2, 0.47], [false, 1, 0.26, 0.47], [false, -1, 0.26, 0.47]]) {
    const diagonal = front === (side > 0) ? 0 : Math.PI;
    const swing = Math.sin(phase + diagonal) * 0.6 * stride;
    const hip = front ? y : y - drop;
    const knee = limb(side * (front ? 0.085 : 0.095), hip, z, front ? 0.22 : 0.2, 0.07, 0.08, DOG.coat,
      front ? swing : swing - 0.35 - sit * 0.9);
    const foot = limb(knee[0], knee[1], knee[2], front ? 0.21 : 0.17, 0.05, 0.06, DOG.pale,
      front ? swing * 0.5 : swing * 0.5 + 0.35 + sit * 1.1);
    box(foot[0], foot[1] - 0.02, foot[2] - 0.03, 0.06, 0.04, 0.08, DOG.pale);
  }
  const back = Math.atan2(drop, 0.36);
  box(0, 0.5 - drop / 2, 0.04, 0.21, 0.22, 0.52, DOG.coat, -back);
  box(0, 0.615 - drop / 2, 0.06, 0.17, 0.03, 0.42, DOG.saddle, -back);
  box(0, 0.42 - drop / 2, -0.06, 0.15, 0.06, 0.36, DOG.pale, -back);
  // Neck and head, nodding a little with the trot.
  const nod = 0.06 * stride * Math.sin(phase * 2);
  box(0, 0.62, -0.3, 0.12, 0.2, 0.12, DOG.coat, -0.6);
  box(0, 0.64, -0.26, 0.14, 0.04, 0.06, DOG.collar, -0.6);
  box(0, 0.75 + nod, -0.4, 0.15, 0.15, 0.17, DOG.coat);
  box(0, 0.71 + nod, -0.52, 0.09, 0.08, 0.13, DOG.muzzle);
  box(0, 0.735 + nod, -0.585, 0.04, 0.03, 0.02, DOG.nose);
  for (const side of [-1, 1]) {
    box(side * 0.055, 0.85 + nod, -0.37, 0.04, 0.08, 0.05, DOG.saddle);
    box(side * 0.05, 0.78 + nod, -0.486, 0.02, 0.02, 0.01, DOG.eye);
  }
  // The tail, held up and wagging.
  limb(0, 0.57 - drop, 0.29, 0.3, 0.05, 0.05, DOG.coat, -2.3 + sit * 0.8, wag);
  plant(out, start, figure.y);
}
