import * as THREE from 'three';
import { BONE_NAMES } from './survivor-model.js?v=mountain-river-1';

// Procedural animation for the survivor. Each state builds a target pose from code (bone Euler
// angles plus a hips offset and body pitch); the animator eases every bone towards it, so
// switching states blends instead of snapping.
//
// Conventions (he faces -Z): positive X rotation swings a hanging limb forward and bends a
// forearm up; negative X rotation bends a shin back and leans the torso forward.
// States: idle, walk, run, jump, fall, land, climb, hover, fly, swim.

const TAU = Math.PI * 2;
const smooth = t => t * t * (3 - 2 * t);
const clamp01 = t => Math.max(0, Math.min(1, t));

function basePose() {
  const pose = { hipsY: 0, hipsZ: 0, pitch: 0, roll: 0 };
  for (const name of BONE_NAMES) pose[name] = [0, 0, 0];
  // Relaxed arms hang slightly away from the body.
  pose.upperArmR[2] = 0.09;
  pose.upperArmL[2] = -0.09;
  pose.forearmR[0] = 0.12;
  pose.forearmL[0] = 0.12;
  return pose;
}

function idle(pose, time) {
  const breath = Math.sin(time * 1.6);
  pose.chest[0] = 0.015 * breath;
  pose.head[0] = -0.02 * breath;
  pose.upperArmR[2] += 0.015 * breath;
  pose.upperArmL[2] -= 0.015 * breath;
  pose.hipsY = -0.005 + 0.004 * breath;
  // Weight on one leg.
  pose.thighR[0] = 0.04;
  pose.shinR[0] = -0.08;
  pose.hips[2] = 0.02;
}

// One gait for walking and running. `phase` advances with distance travelled; `run` is 0-1.
function gait(pose, phase, run) {
  const swing = 0.42 + 0.32 * run;
  for (const [side, offset] of [['R', 0], ['L', Math.PI]]) {
    const p = phase + offset;
    const s = Math.sin(p);
    pose[`thigh${side}`][0] = swing * s - 0.08 * run;
    // The knee folds most while the leg swings forward, and stays nearly straight on contact.
    pose[`shin${side}`][0] = -(0.12 + (0.65 + 0.75 * run) * Math.max(0, Math.sin(p - 1.2)) ** 1.2);
    pose[`foot${side}`][0] = 0.2 * Math.cos(p) - 0.1;
    const arm = -s * (0.32 + 0.35 * run);
    pose[`upperArm${side}`][0] = arm;
    pose[`forearm${side}`][0] = 0.25 + 0.9 * run + Math.max(0, -arm) * 0.6;
  }
  pose.hipsY = -0.025 * run - (0.018 + 0.03 * run) * Math.abs(Math.cos(phase));
  pose.hips[1] = 0.08 * Math.sin(phase);
  pose.chest[1] = -0.12 * Math.sin(phase);
  pose.spine[0] = -0.05 - 0.17 * run;
  pose.head[0] = 0.04 + 0.12 * run;
}

function airborne(pose, rising, time) {
  // Knees up on the way up, legs reaching down and arms out while falling.
  const fall = 1 - rising;
  pose.thighR[0] = 0.55 * rising + 0.2 * fall;
  pose.shinR[0] = -0.9 * rising - 0.35 * fall;
  pose.thighL[0] = 0.25 * rising - 0.1 * fall;
  pose.shinL[0] = -0.5 * rising - 0.25 * fall;
  const flail = Math.sin(time * 9) * 0.18 * fall;
  pose.upperArmR[0] = 0.4 * rising + 0.3 * fall;
  pose.upperArmR[2] = 0.45 + 0.9 * fall + flail;
  pose.upperArmL[0] = -0.2 * rising + 0.3 * fall;
  pose.upperArmL[2] = -0.45 - 0.9 * fall + flail;
  pose.forearmR[0] = 0.6;
  pose.forearmL[0] = 0.6;
  pose.spine[0] = -0.12 * rising + 0.08 * fall;
  pose.head[0] = 0.1 * fall;
}

function land(pose, progress) {
  // A heavy crouch that eases back up.
  const crouch = Math.sin(Math.min(1, progress) * Math.PI) ** 0.6 * (1 - 0.3 * progress);
  pose.hipsY = -0.42 * crouch;
  pose.hipsZ = 0.06 * crouch;
  for (const side of ['R', 'L']) {
    pose[`thigh${side}`][0] = 1.05 * crouch;
    pose[`shin${side}`][0] = -1.75 * crouch;
    pose[`foot${side}`][0] = 0.7 * crouch;
    pose[`upperArm${side}`][0] = 0.5 * crouch;
    pose[`forearm${side}`][0] = 0.4 + 0.5 * crouch;
  }
  pose.upperArmR[2] = 0.09 + 0.35 * crouch;
  pose.upperArmL[2] = -0.09 - 0.35 * crouch;
  pose.spine[0] = -0.45 * crouch;
  pose.head[0] = 0.3 * crouch;
}

// Hanging from a ledge (progress 0), pulling up (0-0.55), knee onto the top (0.55-0.8), standing (1).
function climb(pose, progress) {
  const pull = smooth(clamp01(progress / 0.55));
  const knee = smooth(clamp01((progress - 0.45) / 0.35));
  const stand = smooth(clamp01((progress - 0.75) / 0.25));
  const reach = 1 - stand;
  for (const side of ['R', 'L']) {
    // Arms overhead on the ledge, folding down as he rises.
    pose[`upperArm${side}`][0] = (2.9 - 1.6 * pull - 0.9 * knee) * reach;
    pose[`forearm${side}`][0] = (0.25 + 1.1 * Math.sin(pull * Math.PI)) * reach + 0.12 * stand;
  }
  pose.upperArmR[2] = 0.18 * reach + 0.09 * stand;
  pose.upperArmL[2] = -0.18 * reach - 0.09 * stand;
  pose.thighR[0] = (0.2 * (1 - knee) + 1.5 * knee) * reach;
  pose.shinR[0] = (-0.3 - 1.4 * knee) * reach;
  pose.thighL[0] = (-0.1 + 0.4 * knee) * reach;
  pose.shinL[0] = (-0.5 * pull - 0.3 * knee) * reach;
  pose.spine[0] = (-0.25 * pull - 0.3 * knee) * reach;
  pose.head[0] = (-0.35 * (1 - pull) + 0.2 * knee) * reach;
}

// Upright hovering with a gentle bob, tilting forward into the superhero pose with speed.
function flight(pose, time, speed, climbRate) {
  const forward = smooth(clamp01((speed - 4) / 40));
  const bob = Math.sin(time * 1.7);
  pose.hipsY = 0.04 * bob * (1 - forward);
  pose.pitch = -Math.PI / 2 * forward - 0.08 * (1 - forward) + 0.25 * Math.max(-1, Math.min(1, climbRate / 30)) * forward;
  // Hovering: one knee bent, arms loose and slightly out.
  pose.thighR[0] = 0.25 * (1 - forward);
  pose.shinR[0] = -0.55 * (1 - forward) - 0.05 * forward;
  pose.thighL[0] = 0.05 * (1 - forward) + 0.02 * bob;
  pose.shinL[0] = -0.2 * (1 - forward);
  pose.footR[0] = -0.25 * (1 - forward) - 0.5 * forward;
  pose.footL[0] = -0.15 * (1 - forward) - 0.5 * forward;
  pose.upperArmL[2] = -0.35 * (1 - forward) - 0.08 * forward;
  pose.forearmL[0] = 0.3 * (1 - forward) + 0.05 * forward;
  // Flying fast: right fist leads, overhead in the direction of travel.
  pose.upperArmR[0] = Math.PI * 0.97 * forward;
  pose.upperArmR[2] = 0.35 * (1 - forward) + 0.02 * forward;
  pose.forearmR[0] = 0.3 * (1 - forward);
  pose.head[0] = -0.75 * forward;
  pose.roll = 0.05 * Math.sin(time * 1.1) * (1 - forward);
}

// In deep water. Still, he treads water upright, sculling with his hands and cycling his legs.
// Moving, he leans forward into a breaststroke: arms reach ahead and sweep round, legs kick, head
// up out of the water.
function swim(pose, time, speed) {
  const moving = smooth(clamp01((speed - 0.15) / 0.9));
  const t = time * (2.1 + 1.1 * moving);
  const s = Math.sin(t);
  const c = Math.cos(t);
  pose.pitch = -0.85 * moving;
  pose.hipsY = 0.02 * Math.sin(time * 1.7) * (1 - moving);
  pose.spine[0] = 0.12 * moving;
  pose.neck[0] = 0.2 * moving;
  pose.head[0] = 0.6 * moving + 0.03 * s;
  const reach = Math.max(0, s);
  const sweep = Math.max(0, -s);
  for (const [side, sign] of [['R', 1], ['L', -1]]) {
    // Treading: forearms out in front, hands sculling in and out.
    const treadUpper = [0.45, 0, sign * (0.55 + 0.12 * s)];
    const treadFore = [0.85, -sign * 0.25 * c, 0];
    // Stroke: reach forward (overhead once he leans), then sweep out and back to the chest.
    const strokeUpper = [1.25 + 0.95 * reach - 0.4 * sweep, 0, sign * (0.15 + 0.75 * sweep)];
    const strokeFore = [0.25 + 1.1 * sweep, 0, 0];
    for (let i = 0; i < 3; i++) {
      pose[`upperArm${side}`][i] = mix(treadUpper[i], strokeUpper[i], moving);
      pose[`forearm${side}`][i] = mix(treadFore[i], strokeFore[i], moving);
    }
    // Legs: cycling under him, or a frog kick behind as he moves.
    const p = t + (sign > 0 ? 0 : Math.PI);
    const cycle = Math.sin(p);
    pose[`thigh${side}`][0] = mix(0.35 + 0.3 * cycle, 0.15 + 0.55 * Math.max(0, c), moving);
    pose[`thigh${side}`][2] = mix(0, sign * 0.25 * Math.max(0, c), moving);
    pose[`shin${side}`][0] = mix(-0.6 - 0.45 * Math.max(0, Math.cos(p)), -0.2 - 1.3 * Math.max(0, c), moving);
    pose[`foot${side}`][0] = mix(0.3, -0.6, moving);
  }
}

// A gun in his hands replaces the arm swing. `weapon`: { kind: 'pistol' | 'rifle', aim (0-1),
// pitch (radians, up is positive), recoil (0-1, decaying), reload (0-1 through a reload, or 0),
// draw (0-1 while the gun comes out or goes away) }. The torso leans with the aim pitch. These
// arm angles are only a rough start: the weapon rig (src/weapon-rig.js) then puts the hands
// on the gun.
const mix = (a, b, t) => a + (b - a) * t;
const ARMS = {
  // [ready, aimed] Euler angles for each arm bone.
  pistol: {
    upperArmR: [[0.35, 0, 0.06], [Math.PI / 2, 0, -0.12]], forearmR: [[0.6, 0, 0], [0.04, 0, 0]],
    upperArmL: [[0.1, 0, -0.08], [Math.PI / 2 - 0.22, 0, 0.52]], forearmL: [[0.25, 0, 0], [0.45, 0, 0]],
  },
  rifle: {
    upperArmR: [[0.45, 0, 0.32], [0.5, 0, 0.8]], forearmR: [[1.15, 0, 0], [1.55, 0, 0]],
    upperArmL: [[0.75, 0, 0.42], [1.02, 0, 0.95]], forearmL: [[0.95, 0, 0], [0.42, 0, 0]],
  },
};
function holdWeapon(pose, { kind, aim = 0, pitch = 0, recoil = 0, reload = 0, draw = 1 }) {
  const arms = ARMS[kind];
  if (!arms) return;
  // Out of the holster (or going back), the arms ease in from what they were doing.
  const held = smooth(clamp01((draw - 0.3) / 0.7));
  aim *= held;
  for (const [bone, [ready, aimed]] of Object.entries(arms)) {
    for (let k = 0; k < 3; k++) pose[bone][k] = mix(pose[bone][k], mix(ready[k], aimed[k], aim), held);
  }
  const lean = pitch * aim;
  pose.spine[0] += lean * 0.45;
  pose.chest[0] += lean * 0.45;
  // The rifle is shot bladed: hips, spine and chest turn the left shoulder forward and the
  // head turns back to look down the sights. Pistols are held square.
  const blade = kind === 'rifle' ? held * (0.45 + 0.55 * aim) : 0;
  pose.hips[1] = mix(pose.hips[1], -0.15, blade);
  pose.spine[1] = mix(pose.spine[1], kind === 'rifle' ? -0.2 : 0, kind === 'rifle' ? blade : aim);
  pose.chest[1] = mix(pose.chest[1], kind === 'rifle' ? -0.2 : 0, kind === 'rifle' ? blade : aim);
  pose.head[1] += 0.5 * blade;
  pose.neck[1] += 0.05 * blade;
  pose.head[0] -= lean * 0.5;
  if (kind === 'rifle') {
    // Cheek down onto the stock, looking along the sights.
    pose.head[0] -= 0.3 * aim;
    pose.head[2] -= 0.2 * aim;
    pose.neck[2] -= 0.08 * aim;
  } else {
    pose.head[0] -= 0.08 * aim;
  }
  // A slightly wider, bladed stance while aiming at a standstill.
  if (pose.thighL[0] === 0 && pose.shinL[0] === 0) {
    pose.thighL[0] += 0.1 * aim;
    pose.shinL[0] -= 0.06 * aim;
    pose.thighL[2] -= 0.05 * aim;
    pose.thighR[2] += 0.04 * aim;
  }
  // The shot kicks the gun up; the support arm follows.
  pose.upperArmR[0] += recoil * (kind === 'rifle' ? 0.12 : 0.3);
  pose.upperArmL[0] += recoil * (kind === 'rifle' ? 0.12 : 0.25);
  pose.chest[0] += recoil * (kind === 'rifle' ? 0.06 : 0.02);
  if (reload > 0) {
    // The gun dips while the left hand fetches a magazine from the belt and pushes it in.
    const reach = Math.sin(reload * Math.PI);
    pose.upperArmR[0] -= 0.35 * reach;
    pose.upperArmL[0] = mix(pose.upperArmL[0], 0.1, reach);
    pose.upperArmL[2] = mix(pose.upperArmL[2], 0.25, reach);
    pose.forearmL[0] = mix(pose.forearmL[0], 1.2, reach);
    pose.head[0] += 0.25 * reach;
  }
}

// A flashlight held out in his right hand, `weight` 0-1: forearm up and forward, the light at
// chest height in front of him (main.js turns the light itself to where he looks).
function holdTorch(pose, weight, mode, time) {
  if (mode !== 'idle' && mode !== 'walk' && mode !== 'run' && mode !== 'land' && mode !== 'jump' && mode !== 'fall') return;
  const sway = 0.03 * Math.sin(time * 1.7);
  pose.upperArmR[0] = mix(pose.upperArmR[0], 0.55 + sway, weight);
  pose.upperArmR[1] = mix(pose.upperArmR[1], 0, weight);
  pose.upperArmR[2] = mix(pose.upperArmR[2], 0.12, weight);
  pose.forearmR[0] = mix(pose.forearmR[0], 0.95, weight);
  pose.forearmR[1] = mix(pose.forearmR[1], 0.15, weight);
  pose.handR[0] = mix(pose.handR[0], -0.1, weight);
}

// Hurt (src/health.js), 0-1 each: he favours his left leg, stoops, and presses his left hand
// to his side when it is free.
function injured(pose, { limp = 0, stoop = 0, clutch = 0 }, mode, phase, time, weapon) {
  if (limp > 0) {
    if (mode === 'walk' || mode === 'run') {
      // The left leg swings short and stiff; he dips and leans over the right as he steps.
      pose.thighL[0] *= 1 - 0.4 * limp;
      pose.shinL[0] *= 1 - 0.55 * limp;
      const onLeft = Math.max(0, Math.sin(phase + Math.PI / 2));
      pose.hipsY -= 0.03 * limp * onLeft;
      pose.hips[2] += 0.07 * limp * (onLeft - 0.4);
      pose.spine[2] -= 0.08 * limp * onLeft;
      pose.head[2] += 0.04 * limp * onLeft;
    } else if (mode === 'idle') {
      // Weight off the left leg.
      pose.thighL[0] += 0.1 * limp;
      pose.shinL[0] -= 0.2 * limp;
      pose.footL[0] += 0.12 * limp;
      pose.hips[2] += 0.04 * limp;
    }
  }
  if (stoop > 0 && mode !== 'climb' && mode !== 'jump' && mode !== 'fall') {
    pose.spine[0] -= 0.16 * stoop;
    pose.chest[0] -= 0.1 * stoop;
    pose.head[0] += 0.18 * stoop;
    pose.neck[0] += 0.06 * stoop;
    pose.hipsY -= 0.02 * stoop;
  }
  // The left hand pressed to his side, unless it is busy with a gun.
  const free = clutch * (weapon ? 1 - smooth(clamp01((weapon.draw ?? 1) * 1.5)) : 1);
  if (free > 0 && (mode === 'idle' || mode === 'walk' || mode === 'run' || mode === 'land')) {
    const press = 0.02 * Math.sin(time * 2.3);
    pose.upperArmL[0] = mix(pose.upperArmL[0], 0.22 + press, free);
    pose.upperArmL[1] = mix(pose.upperArmL[1], 0.25, free);
    pose.upperArmL[2] = mix(pose.upperArmL[2], 0.32, free);
    pose.forearmL[0] = mix(pose.forearmL[0], 1.45, free);
    pose.forearmL[1] = mix(pose.forearmL[1], -0.4, free);
    pose.handL[0] = mix(pose.handL[0], -0.2, free);
    pose.handL[2] = mix(pose.handL[2], 0.35, free);
  }
}

// Treating a wound, `progress` 0-1: he crouches, winds a bandage round his leg with both
// hands, and gets back up.
function treating(pose, progress, time) {
  const down = smooth(clamp01(progress / 0.15)) * (1 - smooth(clamp01((progress - 0.88) / 0.12)));
  const wind = Math.sin(time * 7) * down;
  pose.hipsY = mix(pose.hipsY, -0.3, down);
  pose.hipsZ = mix(pose.hipsZ, 0.05, down);
  pose.thighR[0] = mix(pose.thighR[0], 1.2, down);
  pose.shinR[0] = mix(pose.shinR[0], -1.9, down);
  pose.footR[0] = mix(pose.footR[0], 0.6, down);
  pose.thighL[0] = mix(pose.thighL[0], 0.25, down);
  pose.shinL[0] = mix(pose.shinL[0], -1.55, down);
  pose.footL[0] = mix(pose.footL[0], 0.5, down);
  pose.spine[0] = mix(pose.spine[0], -0.5, down);
  pose.chest[0] = mix(pose.chest[0], -0.2, down);
  pose.head[0] = mix(pose.head[0], 0.45, down);
  for (const [side, sign] of [['R', 1], ['L', -1]]) {
    pose[`upperArm${side}`][0] = mix(pose[`upperArm${side}`][0], 0.75 + 0.12 * wind * sign, down);
    pose[`upperArm${side}`][2] = mix(pose[`upperArm${side}`][2], sign * 0.08, down);
    pose[`forearm${side}`][0] = mix(pose[`forearm${side}`][0], 0.75 - 0.15 * wind * sign, down);
    pose[`forearm${side}`][1] = mix(pose[`forearm${side}`][1], -sign * 0.3, down);
  }
}

export function survivorPose(state, pose = basePose()) {
  const { mode, time = 0, phase = 0, speed = 0, progress = 0, vertical = 0, weapon, injury, treat, torch = 0 } = state;
  if (mode === 'idle') idle(pose, time);
  else if (mode === 'walk' || mode === 'run') gait(pose, phase, clamp01((speed - 1.8) / 3.5));
  else if (mode === 'jump' || mode === 'fall') airborne(pose, clamp01(vertical / 4 + 0.5), time);
  else if (mode === 'land') land(pose, progress);
  else if (mode === 'climb') climb(pose, progress);
  else if (mode === 'hover' || mode === 'fly') flight(pose, time, speed, vertical);
  else if (mode === 'swim') swim(pose, time, speed);
  if (weapon && mode !== 'climb' && mode !== 'hover' && mode !== 'fly' && mode !== 'swim') holdWeapon(pose, weapon);
  else if (torch > 0) holdTorch(pose, torch, mode, time);
  if (injury && mode !== 'hover' && mode !== 'fly' && mode !== 'swim') injured(pose, injury, mode, phase, time, weapon);
  if (treat > 0) treating(pose, treat, time);
  return pose;
}

const euler = new THREE.Euler();
const target = new THREE.Quaternion();

export function createSurvivorAnimator({ root, bones, hipsHeight }) {
  const rest = Object.fromEntries(BONE_NAMES.map(name => [name, bones[name].position.clone()]));
  const current = { hipsY: 0, hipsZ: 0, pitch: 0, roll: 0 };
  let time = 0;
  let phase = 0;

  return {
    // `state`: { mode, speed (m/s), distance (m travelled this frame), progress (0-1), vertical (m/s) }
    update(delta, state) {
      time += delta;
      const run = clamp01((state.speed - 1.8) / 3.5);
      // A stride covers about 1.4 m walking and 2.6 m running.
      phase = (phase + (state.distance ?? 0) / (1.4 + 1.2 * run) * Math.PI) % TAU;
      const pose = survivorPose({ ...state, time, phase });
      // Fast states (gait, landing) follow closely; slow ones blend over a few tenths of a second.
      const seconds = state.treat > 0 ? 0.1 : state.weapon?.aim > 0.5 || state.weapon?.recoil > 0.05 ? 0.035
        : state.mode === 'walk' || state.mode === 'run' || state.mode === 'land' ? 0.06 : 0.16;
      const k = 1 - Math.exp(-delta / seconds);
      for (const name of BONE_NAMES) {
        euler.set(...pose[name], 'XYZ');
        target.setFromEuler(euler);
        bones[name].quaternion.slerp(target, k);
      }
      for (const key of ['hipsY', 'hipsZ', 'pitch', 'roll']) current[key] += (pose[key] - current[key]) * k;
      bones.hips.position.set(rest.hips.x, hipsHeight + current.hipsY, rest.hips.z + current.hipsZ);
      // Pitch the whole body around his middle for flight.
      root.rotation.x = current.pitch;
      root.rotation.z = current.roll;
      root.position.y = hipsHeight * (1 - Math.cos(current.pitch));
      root.position.z = -hipsHeight * Math.sin(current.pitch);
    },
  };
}
