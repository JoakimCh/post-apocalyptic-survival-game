import * as THREE from 'three';
import { DOG_BONES } from './dog-model.js?v=mountain-river-1';

// Procedural animation for the dog, built like the survivor's: each state makes a target pose
// (bone Euler angles plus a pelvis offset, body pitch and how far the tongue hangs out, `tongueOut`) and the
// animator eases every bone towards it.
//
// Conventions (the dog faces -Z): positive X rotation swings a hanging leg forward, lifts the
// nose, tips the ears back and lowers the tail. Positive Y turns the head to the dog's left.
// States: stand, walk, trot, gallop, sit, lie, lick, scratch, air, hover, fly.

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const clamp01 = t => clamp(t, 0, 1);
const smooth = t => t * t * (3 - 2 * t);

function basePose() {
  const pose = { pelvisY: 0, pelvisZ: 0, pitch: 0, roll: 0, sink: 0, tongueOut: 0 };
  for (const name of DOG_BONES) pose[name] = [0, 0, 0];
  return pose;
}

// Head turned towards what the dog is watching, within what its neck allows.
function look(pose, target, reach = 1) {
  const { yaw = 0, pitch = 0 } = target ?? {};
  const turn = clamp(yaw, -1.2, 1.2) * reach;
  pose.neck[1] += turn * 0.45;
  pose.head[1] += turn * 0.55;
  pose.head[0] += clamp(pitch, -0.4, 0.7) * reach;
}

function wag(pose, time, rate, width, lift) {
  pose.tail1[0] = -lift;
  pose.tail1[1] = width * Math.sin(time * rate);
  pose.tail2[1] = width * 0.8 * Math.sin(time * rate - 0.9);
}

function stand(pose, time, state) {
  const breath = Math.sin(time * (state.panting ? 9 : 1.8));
  pose.chest[0] = 0.012 * breath;
  pose.pelvisY = 0.003 * breath;
  wag(pose, time, 5, 0.3, 0.55);
  pose.earR[2] = -0.06 * Math.max(0, Math.sin(time * 0.7) - 0.92) * 12;
  look(pose, state.look);
}

// Walk, trot and gallop. `phase` advances with distance travelled. Leg phases are in cycles.
const GAITS = {
  walk: { swing: 0.34, lift: 0.75, bob: 0.008, legs: { rearR: 0, frontR: 0.25, rearL: 0.5, frontL: 0.75 } },
  trot: { swing: 0.5, lift: 1.0, bob: 0.018, legs: { frontR: 0, rearL: 0, frontL: 0.5, rearR: 0.5 } },
  gallop: { swing: 0.78, lift: 1.25, bob: 0.04, legs: { frontL: 0, frontR: 0.1, rearR: 0.52, rearL: 0.62 } },
};
function gait(pose, time, state, name) {
  const { phase } = state;
  const g = GAITS[name];
  for (const [leg, offset] of Object.entries(g.legs)) {
    const p = phase + offset * TAU;
    const s = Math.sin(p);
    // The paw lifts while the leg swings forward (sin rising) and stays planted while it pushes back.
    const lift = Math.max(0, Math.cos(p)) ** 1.5;
    const side = leg.at(-1);
    if (leg.startsWith('front')) {
      pose[`frontUpper${side}`][0] = g.swing * s;
      pose[`frontLower${side}`][0] = -g.lift * 1.3 * lift;
      pose[`frontPaw${side}`][0] = -0.6 * lift + 0.15 * Math.max(0, -s);
    } else {
      pose[`rearUpper${side}`][0] = g.swing * s * 0.9;
      pose[`rearLower${side}`][0] = -g.lift * 0.9 * lift;
      pose[`rearFoot${side}`][0] = 0.9 * lift;
    }
  }
  const bounce = name === 'gallop' ? Math.sin(phase) : Math.abs(Math.cos(phase * 2));
  pose.pelvisY = -g.bob * bounce;
  if (name === 'gallop') {
    // The back flexes and stretches with each bound.
    pose.pelvis[0] = 0.1 * Math.sin(phase + 0.6);
    pose.chest[0] = -0.12 * Math.sin(phase + 0.6);
    pose.neck[0] = -0.25 + 0.08 * Math.sin(phase);
    pose.head[0] = 0.12;
    pose.earR[0] = pose.earL[0] = 0.7;
    pose.tail1[0] = -0.8;
    pose.tail1[1] = 0.1 * Math.sin(phase);
  } else {
    pose.neck[0] = name === 'trot' ? -0.12 : 0;
    pose.head[0] = 0.04 * Math.sin(phase * 2);
    wag(pose, time, name === 'trot' ? 7 : 5, 0.25, 0.6);
    look(pose, state.look, 0.35);
  }
  pose.tongueOut = state.panting ? 1 : 0;
}

// Sitting on the haunches with the front legs straight. Shared by lick and scratch.
function sit(pose, time, state) {
  pose.pelvis[0] = 0.6;
  pose.pelvisY = -0.23;
  pose.pelvisZ = 0.02;
  pose.chest[0] = -0.1;
  for (const side of ['R', 'L']) {
    pose[`frontUpper${side}`][0] = -0.5;
    pose[`frontLower${side}`][0] = 0.02;
    pose[`frontPaw${side}`][0] = 0;
    pose[`rearUpper${side}`][0] = 1.05;
    pose[`rearLower${side}`][0] = -2.05;
    pose[`rearFoot${side}`][0] = 0.4;
  }
  pose.rearUpperR[2] = 0.18;
  pose.rearUpperL[2] = -0.18;
  pose.neck[0] = -0.2;
  pose.head[0] = -0.2;
  const breath = Math.sin(time * (state.panting ? 9 : 1.6));
  pose.chest[0] += 0.012 * breath;
  wag(pose, time, 3, 0.18, 0.75);
  look(pose, state.look);
  pose.tongueOut = state.panting ? 1 : 0;
}

// Lying down like a sphinx: front legs out ahead, hind legs folded under.
function lie(pose, time, state) {
  pose.pelvisY = -0.36;
  pose.pelvisZ = 0.02;
  for (const side of ['R', 'L']) {
    pose[`frontUpper${side}`][0] = 1.5;
    pose[`frontLower${side}`][0] = 0.05;
    pose[`frontPaw${side}`][0] = -1.45;
    pose[`rearUpper${side}`][0] = 1.25;
    pose[`rearLower${side}`][0] = -2.3;
    pose[`rearFoot${side}`][0] = 0.9;
  }
  pose.rearUpperR[2] = 0.35;
  pose.rearUpperL[2] = -0.35;
  pose.pelvis[2] = 0.08;
  pose.neck[0] = 0.15;
  pose.head[0] = -0.05;
  pose.tail1[0] = -0.5;
  pose.tail1[1] = 0.9 + 0.08 * Math.sin(time * 1.3);
  pose.tail2[1] = 0.5;
  pose.chest[0] = 0.015 * Math.sin(time * 1.4);
  look(pose, state.look, 0.8);
}

// Licking a front paw, sitting or lying.
function lick(pose, time, state) {
  if (state.base === 'lie') {
    lie(pose, time, { ...state, look: null });
    pose.frontUpperR[0] = 1.1;
    pose.frontLowerR[0] = -0.5;
    pose.frontPawR[0] = -0.6;
    pose.neck[0] = -0.35;
    pose.neck[1] = -0.2;
    pose.head[0] = -0.55 + 0.12 * Math.sin(time * 8);
    pose.head[1] = -0.25;
  } else {
    sit(pose, time, { ...state, look: null, panting: false });
    pose.frontUpperR[0] = 0.55;
    pose.frontLowerR[0] = -1.45;
    pose.frontPawR[0] = -0.6;
    pose.frontUpperR[2] = -0.1;
    pose.neck[0] = -1.15;
    pose.neck[1] = -0.2;
    pose.head[0] = -0.55 + 0.14 * Math.sin(time * 8);
    pose.head[1] = -0.3;
    pose.head[2] = 0.15;
  }
  pose.tongueOut = 0.75 + 0.25 * Math.sin(time * 8 + 1);
}

// Sitting and scratching behind the right ear with a hind paw.
function scratch(pose, time, state) {
  sit(pose, time, { ...state, look: null, panting: false });
  pose.pelvis[2] = -0.12;
  pose.rearUpperR[0] = 1.1;
  pose.rearUpperR[2] = 0.5;
  pose.rearLowerR[0] = 1.6 + 0.3 * Math.sin(time * 24);
  pose.rearFootR[0] = 0.3;
  pose.neck[1] = -0.35;
  pose.neck[2] = 0.25;
  pose.head[1] = -0.3;
  pose.head[2] = 0.45;
  pose.head[0] = -0.1;
  pose.earR[0] = 0.4;
  pose.tail1[1] = 0;
}

// Jumping or falling: front legs reach forward, hind legs trail.
function air(pose, time, state) {
  const rising = clamp01(state.vertical / 4 + 0.5);
  for (const side of ['R', 'L']) {
    pose[`frontUpper${side}`][0] = 0.55 * rising + 0.3;
    pose[`frontLower${side}`][0] = -0.7 * rising;
    pose[`rearUpper${side}`][0] = -0.5;
    pose[`rearLower${side}`][0] = -0.2 + 0.4 * rising;
    pose[`rearFoot${side}`][0] = 0.4;
  }
  pose.earR[0] = pose.earL[0] = 0.5 * (1 - rising);
  pose.tail1[0] = -0.6;
}

// Paddling in the air while hovering, stretching out like a flying hero at speed.
function flight(pose, time, state) {
  const forward = smooth(clamp01((state.speed - 3) / 25));
  const hover = 1 - forward;
  for (const [side, offset] of [['R', 0], ['L', Math.PI]]) {
    const paddle = Math.sin(time * 9 + offset);
    pose[`frontUpper${side}`][0] = (0.7 + 0.45 * paddle) * hover + 1.5 * forward;
    pose[`frontLower${side}`][0] = -0.8 * Math.max(0, Math.cos(time * 9 + offset)) * hover;
    pose[`frontPaw${side}`][0] = -0.3 * hover - 0.4 * forward;
    pose[`rearUpper${side}`][0] = (0.2 - 0.4 * Math.sin(time * 9 + offset + 1)) * hover - 1.25 * forward;
    pose[`rearLower${side}`][0] = -0.6 * hover + 0.35 * forward;
    pose[`rearFoot${side}`][0] = 0.5 * hover + 0.7 * forward;
  }
  pose.earR[0] = pose.earL[0] = 0.3 * hover + 1.2 * forward + 0.12 * forward * Math.sin(time * 23);
  pose.tail1[0] = -0.5 * hover - 1.1 * forward;
  pose.tail1[1] = 0.25 * Math.sin(time * (forward > 0.5 ? 17 : 6));
  pose.tail2[1] = 0.2 * Math.sin(time * 6 - 1);
  pose.neck[0] = -0.1 * forward;
  pose.head[0] = 0.15 * forward;
  pose.pitch = -0.1 * hover + 0.35 * clamp(state.vertical / 30, -1, 1) * forward;
  pose.roll = 0.05 * Math.sin(time * 1.3) * hover;
  pose.tongueOut = forward;
  if (hover > 0.5) look(pose, state.look, 0.7);
}

// ---- Feral dogs (src/feral-dogs.js) ---------------------------------------------------------

const mix = (a, b, t) => a + (b - a) * t;

// Hostile, 0-1: head low and forward, ears pinned back, crouched, tail low and still.
function hostile(pose, amount, time) {
  // The head drops below the shoulders, eyes still on him.
  pose.neck[0] -= 0.75 * amount;
  pose.head[0] += 0.55 * amount;
  pose.earR[0] = mix(pose.earR[0], 1.0, amount);
  pose.earL[0] = mix(pose.earL[0], 1.0, amount);
  pose.tail1[0] = mix(pose.tail1[0], 0.35, amount);
  pose.tail1[1] *= 1 - amount;
  pose.tail2[1] *= 1 - amount;
  pose.tail2[0] = mix(pose.tail2[0], 0.3, amount);
  pose.pelvisY -= 0.05 * amount;
  pose.chest[0] -= 0.1 * amount;
  for (const side of ['R', 'L']) {
    pose[`frontUpper${side}`][0] += 0.12 * amount;
    pose[`frontLower${side}`][0] -= 0.18 * amount;
    pose[`rearUpper${side}`][0] += 0.18 * amount;
    pose[`rearLower${side}`][0] -= 0.22 * amount;
  }
  // A growl shivers through the head.
  pose.head[0] += 0.015 * amount * Math.sin(time * 41);
}

// A wounded dog holds up its right foreleg.
function limping(pose, amount) {
  pose.frontUpperR[0] = mix(pose.frontUpperR[0], 0.55, amount);
  pose.frontLowerR[0] = mix(pose.frontLowerR[0], -1.3, amount);
  pose.frontPawR[0] = mix(pose.frontPawR[0], -0.5, amount);
  pose.chest[2] = mix(pose.chest[2], -0.08, amount);
}

// The leap at him, `progress` 0-1: legs stretched fore and aft, head up and jaws first.
function lunge(pose, time, state) {
  const p = clamp01(state.progress);
  const stretch = Math.sin(Math.min(1, p * 1.4) * Math.PI / 2);
  for (const side of ['R', 'L']) {
    pose[`frontUpper${side}`][0] = 1.25 * stretch;
    pose[`frontLower${side}`][0] = -0.3 * stretch;
    pose[`frontPaw${side}`][0] = -0.5 * stretch;
    pose[`rearUpper${side}`][0] = -0.95 * stretch;
    pose[`rearLower${side}`][0] = 0.25 * stretch;
    pose[`rearFoot${side}`][0] = 0.6 * stretch;
  }
  pose.neck[0] = -0.15;
  pose.head[0] = 0.25 - 0.4 * Math.max(0, p - 0.6);
  pose.earR[0] = pose.earL[0] = 1.1;
  pose.tail1[0] = -0.2;
  pose.pitch = 0.18 * Math.sin(p * Math.PI) - 0.1 * stretch;
}

// Jaws locked on: the head shakes side to side.
function bite(pose, time, state) {
  stand(pose, time, { ...state, look: null });
  hostile(pose, 1, time);
  pose.neck[0] -= 0.2;
  pose.neck[1] = 0.25 * Math.sin(time * 28);
  pose.head[1] = 0.35 * Math.sin(time * 28 - 0.5);
  pose.head[2] = 0.2 * Math.sin(time * 28);
  pose.pelvisY -= 0.04;
  pose.rearUpperR[0] += 0.25;
  pose.rearUpperL[0] += 0.25;
}

// Hit by a bullet: it twists away, head up, a hind leg buckling.
function flinch(pose, time, state) {
  stand(pose, time, { ...state, look: null });
  const k = Math.sin(clamp01(state.progress) * Math.PI);
  pose.pelvis[2] = 0.25 * k;
  pose.chest[2] = -0.2 * k;
  pose.neck[1] = 0.5 * k;
  pose.head[0] = 0.4 * k;
  pose.earR[0] = pose.earL[0] = 1.0;
  pose.rearUpperL[0] = 0.5 * k;
  pose.rearLowerL[0] = -0.9 * k;
  pose.pelvisY = -0.08 * k;
  pose.tail1[0] = 0.6;
}

// Dead: on its side, legs loose, head down. `progress` 0-1 is the fall.
function dead(pose, time, state) {
  const fall = smooth(clamp01(state.progress));
  pose.roll = Math.PI / 2 * 0.94 * fall;
  pose.sink = 0.37 * fall;
  for (const [side, k] of [['R', 1], ['L', 0.7]]) {
    pose[`frontUpper${side}`][0] = 0.35 * k * fall;
    pose[`frontLower${side}`][0] = -0.35 * fall;
    pose[`rearUpper${side}`][0] = -0.25 * k * fall;
    pose[`rearLower${side}`][0] = -0.35 * fall;
  }
  pose.neck[0] = 0.2 * fall;
  pose.neck[2] = -0.25 * fall;
  pose.head[0] = 0.15 * fall;
  pose.earR[0] = pose.earL[0] = 0.6 * fall;
  pose.tail1[0] = 0.25 * fall;
  pose.tongueOut = 0.6 * fall;
}

// Paddling in deep water: front legs churn in turn, back legs kick, head held high, tail out
// behind. Only its head and back show above the surface.
function swim(pose, time, state) {
  const moving = clamp((state.speed ?? 0) / 1.5, 0, 1);
  const t = time * (4.5 + 2.5 * moving);
  for (const [side, offset] of [['R', 0], ['L', Math.PI]]) {
    const s = Math.sin(t + offset);
    pose[`frontUpper${side}`][0] = 0.55 + 0.45 * s;
    pose[`frontLower${side}`][0] = -0.9 - 0.6 * Math.max(0, Math.cos(t + offset));
    pose[`frontPaw${side}`][0] = -0.5;
    pose[`rearUpper${side}`][0] = -0.25 + 0.35 * Math.sin(t * 0.8 + offset + 1);
    pose[`rearLower${side}`][0] = -0.3;
    pose[`rearFoot${side}`][0] = 0.6;
  }
  pose.pitch = -0.12;
  pose.neck[0] = -0.45;
  pose.head[0] = 0.3 + 0.04 * Math.sin(t);
  pose.tail1[0] = -0.15;
  pose.tail1[1] = 0.12 * Math.sin(time * 2);
  pose.earR[0] = pose.earL[0] = 0.35;
  look(pose, state.look, 0.4);
}

const POSES = { swim, stand, sit, lie, lick, scratch, air, hover: flight, fly: flight, lunge, bite, flinch, dead };

// `state.hostile` (0-1) and `state.limp` (0-1) are for feral dogs.
export function dogPose(state, pose = basePose()) {
  const mode = state.mode ?? 'stand';
  const time = state.time ?? 0;
  const full = { phase: 0, speed: 0, vertical: 0, ...state, time };
  if (GAITS[mode]) gait(pose, time, full, mode);
  else (POSES[mode] ?? stand)(pose, time, full);
  const calm = mode === 'dead' || mode === 'lunge' || mode === 'flinch' || mode === 'bite';
  if (state.hostile > 0 && !calm) hostile(pose, state.hostile * (mode === 'gallop' ? 0.4 : 1), time);
  if (state.limp > 0 && mode !== 'dead' && mode !== 'lunge') limping(pose, state.limp);
  return pose;
}

const euler = new THREE.Euler();
const target = new THREE.Quaternion();
const STRIDE = { walk: 0.75, trot: 1.25, gallop: 2.1 };
const SLOW = new Set(['sit', 'lie', 'lick', 'scratch', 'stand']);

export function createDogAnimator({ root, bones, pelvis }) {
  const rest = bones.pelvis.position.clone();
  const current = { pelvisY: 0, pelvisZ: 0, pitch: 0, roll: 0, sink: 0, tongueOut: 0 };
  let time = 0;
  let phase = 0;
  // Seconds of panting left after a run.
  let panting = 0;

  return {
    // `state`: { mode, speed, distance, vertical, look: { yaw, pitch }, base }
    update(delta, state) {
      time += delta;
      const stride = STRIDE[state.mode];
      if (stride) phase = (phase + (state.distance ?? 0) / stride * TAU) % TAU;
      if (state.mode === 'gallop' || state.mode === 'fly') panting = Math.min(8, panting + delta * 2);
      else panting = Math.max(0, panting - delta);
      const pose = dogPose({ ...state, time, phase, panting: panting > 0.5 });
      // Lying down and sitting settle slowly; gaits follow closely.
      const seconds = stride ? 0.05 : state.mode === 'lunge' || state.mode === 'flinch' || state.mode === 'bite' ? 0.04
        : SLOW.has(state.mode) ? 0.18 : 0.1;
      const k = 1 - Math.exp(-delta / seconds);
      for (const name of DOG_BONES) {
        euler.set(...pose[name], 'XYZ');
        target.setFromEuler(euler);
        bones[name].quaternion.slerp(target, k);
      }
      for (const key of Object.keys(current)) {
        // One bad input frame must not leave the body stuck at NaN.
        if (Number.isFinite(pose[key])) current[key] += (pose[key] - current[key]) * k;
      }
      bones.pelvis.position.set(rest.x, rest.y + current.pelvisY, rest.z + current.pelvisZ);
      bones.tongue.scale.setScalar(Math.max(0.001, current.tongueOut));
      // Pitch the whole dog about the middle of its body for flight.
      const h = pelvis.y;
      root.rotation.x = current.pitch;
      root.rotation.z = current.roll;
      root.position.y = h * (1 - Math.cos(current.pitch)) + h * (1 - Math.cos(current.roll)) - current.sink;
      root.position.z = -h * Math.sin(current.pitch);
      root.position.x = h * Math.sin(current.roll);
    },
  };
}
