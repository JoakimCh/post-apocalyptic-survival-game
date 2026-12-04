import * as THREE from 'three';
import { pistolModel, rifleModel } from './gun-models.js?v=mountain-river-1';

// The gun in his hands, and his hands on it. Runs each frame after the animator
// (src/survivor-animation.js), which sets the torso, head and legs: the rig places the gun from
// the chest (the rifle's butt in his right shoulder, the pistol at arm's length), points it where
// he aims, then bends both arms with two-bone inverse kinematics so the hands close on the grips.
//
// It also animates drawing and stowing (the hand fetches the gun from the thigh holster or his
// back), recoil (the gun kicks back and up, the pistol's slide cycles), and reloading (the left
// hand pulls the magazine, swaps it at the belt pouch and seats the fresh one).
//
// Everything is worked out in the survivor root's frame ("root space"), where he faces -Z.

const smooth = t => t * t * (3 - 2 * t);
const clamp01 = t => Math.max(0, Math.min(1, t));
const phase = (t, from, to) => smooth(clamp01((t - from) / (to - from)));

const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const quatFrom = (pitch, yaw, roll) => new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));

// Where the gun sits, in the chest bone's frame, and which way it points (pitch is added to the
// aim). `at`: the hold point (the rifle's butt plate, the pistol's grip).
const HOLDS = {
  pistol: {
    aimed: { at: vec(0.035, 0.19, -0.43), pitch: 0, yaw: 0.02, roll: 0 },
    ready: { at: vec(0.08, -0.13, -0.32), pitch: -0.72, yaw: 0.02, roll: 0 },
    reload: { at: vec(0.02, 0.02, -0.29), pitch: 0.35, yaw: 0.2, roll: -0.55 },
  },
  rifle: {
    aimed: { at: vec(0.13, 0.215, -0.1), pitch: 0, yaw: 0, roll: 0 },
    ready: { at: vec(0.16, 0.06, -0.11), pitch: -0.55, yaw: 0.2, roll: 0.08 },
    reload: { at: vec(0.16, 0.03, -0.14), pitch: 0.08, yaw: 0.34, roll: -0.45 },
  },
};

// Elbow hints, in the chest's frame: the IK bends each elbow towards these.
const POLES = {
  pistol: { R: vec(0.35, -1, 0.15), L: vec(-0.55, -1, 0.1) },
  rifle: { R: vec(1, -0.45, 0.3), L: vec(-0.25, -1, 0.05) },
  readyRifleR: vec(0.6, -1, 0.25),
  reachPistolR: vec(0.25, -0.1, 1),
  reachRifleR: vec(1, -0.2, 0.7),
  reloadL: vec(-0.7, -1, -0.1),
};

// How the hands hold each gun: which way the palm faces and the fingers point (gun space).
const GRIPS = {
  pistol: {
    R: { palm: vec(-1, 0, 0), fingers: vec(0, -0.92, -0.25) },
    L: { palm: vec(1, 0.15, 0), fingers: vec(0.25, -0.7, -0.6) },
  },
  rifle: {
    R: { palm: vec(-1, 0, 0), fingers: vec(0, -0.85, -0.45) },
    L: { palm: vec(0.15, 1, 0), fingers: vec(0.55, 0.1, -0.85) },
  },
};
// The left hand under the magazine well, palm up, fingers forward (gun space).
const UNDER_WELL = { palm: vec(0, 1, 0), fingers: vec(0.15, 0, -1) };

// A hand's orientation (root space) from where its palm faces and its fingers point. In the bind
// pose the hand's fingers run down its -Y; the right palm faces -X, the left +X.
const basis = new THREE.Matrix4();
const handX = new THREE.Vector3();
const handY = new THREE.Vector3();
const handZ = new THREE.Vector3();
function handQuaternion(side, palm, fingers, out) {
  handY.copy(fingers).negate().normalize();
  handX.copy(palm).addScaledVector(handY, -palm.dot(handY)).normalize();
  if (side === 'R') handX.negate();
  handZ.crossVectors(handX, handY);
  return out.setFromRotationMatrix(basis.makeBasis(handX, handY, handZ));
}

// `onDrop(magazine)`: an empty magazine falls out of the gun; `magazine` is posed in the world
// and can be cloned for a falling copy.
export function createWeaponRig({ root, bones }, gear, { onDrop = () => {} } = {}) {
  const guns = { pistol: pistolModel(gear.byName), rifle: rifleModel(gear.byName) };
  // Where a flashlight clips on (gun space): under the pistol's frame, on the rifle's right side.
  const mounts = {};
  for (const [kind, [x, y, z, scale]] of Object.entries({ pistol: [0, 0.003, -0.097, 0.7], rifle: [0.031, 0.058, -0.47, 0.85] })) {
    mounts[kind] = new THREE.Group();
    mounts[kind].position.set(x, y, z);
    mounts[kind].scale.setScalar(scale);
    guns[kind].group.add(mounts[kind]);
  }
  // The magazine in his left hand while he swaps it: a copy of the gun's own.
  const loose = {};
  for (const [kind, gun] of Object.entries(guns)) {
    gun.group.visible = false;
    root.add(gun.group);
    loose[kind] = gun.magazine.clone();
    loose[kind].visible = false;
    root.add(loose[kind]);
  }

  const arms = Object.fromEntries(['R', 'L'].map(side => [side, {
    side,
    upper: bones[`upperArm${side}`], fore: bones[`forearm${side}`], hand: bones[`hand${side}`],
    upperLength: bones[`forearm${side}`].position.length(),
    foreLength: bones[`hand${side}`].position.length(),
    upperDir: bones[`forearm${side}`].position.clone().normalize(),
    foreDir: bones[`hand${side}`].position.clone().normalize(),
    // From the wrist (the hand bone) to the middle of the fist (src/survivor-model.js).
    centre: vec(side === 'R' ? 0.011 : -0.011, -0.025, -0.008),
    rest: bones[`upperArm${side}`].position.clone(),
  }]));
  // Reaching forward, the shoulder blade slides forward too (chest frame).
  const PROTRACT = { pistol: { R: vec(0, 0, -0.035), L: vec(0.01, 0, -0.045) }, rifle: { R: vec(0, 0.01, 0.0), L: vec(0.015, 0, -0.07) } };

  // Scratch values, reused every frame.
  const rootInverse = new THREE.Matrix4();
  const matrix = new THREE.Matrix4();
  const chest = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3() };
  const hips = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3() };
  const shoulder = new THREE.Vector3();
  const elbow = new THREE.Vector3();
  const reach = new THREE.Vector3();
  const side = new THREE.Vector3();
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const swing = new THREE.Quaternion();
  const upperQ = new THREE.Quaternion();
  const foreQ = new THREE.Quaternion();
  const local = new THREE.Quaternion();
  const twist = new THREE.Quaternion();
  const scratchQ = new THREE.Quaternion();
  const unitScale = new THREE.Vector3(1, 1, 1);

  function boneInRoot(bone, out) {
    matrix.multiplyMatrices(rootInverse, bone.matrixWorld);
    matrix.decompose(out.position, out.quaternion, out.scale);
    return out;
  }

  // Bends one arm so its fist reaches `centre` with the hand turned to `handQ` (root space).
  // `weight` blends from the animator's arm (0) to the IK arm (1).
  function solveArm(arm, centre, handQ, poleHint, weight) {
    if (weight <= 0.001) return;
    const wrist = reach.copy(arm.centre).applyQuaternion(handQ).negate().add(centre);
    matrix.multiplyMatrices(rootInverse, arm.upper.matrixWorld);
    shoulder.setFromMatrixPosition(matrix);
    const { upperLength: a, foreLength: b } = arm;
    const toWrist = to.subVectors(wrist, shoulder);
    const distance = Math.min(Math.max(toWrist.length(), 0.05), (a + b) * 0.999);
    toWrist.normalize();
    // The elbow, on the circle the two bones allow, towards the pole.
    const along = (a * a - b * b + distance * distance) / (2 * distance);
    const out = Math.sqrt(Math.max(0, a * a - along * along));
    pole.copy(poleHint).applyQuaternion(chest.quaternion);
    pole.addScaledVector(toWrist, -pole.dot(toWrist));
    if (pole.lengthSq() < 1e-6) pole.set(0, -1, 0);
    pole.normalize();
    elbow.copy(shoulder).addScaledVector(toWrist, along).addScaledVector(pole, out);
    // Upper arm: from its bind direction (carried by the chest) to the elbow.
    from.copy(arm.upperDir).applyQuaternion(chest.quaternion);
    swing.setFromUnitVectors(from, side.subVectors(elbow, shoulder).normalize());
    upperQ.multiplyQuaternions(swing, chest.quaternion);
    // Forearm: from the elbow to the wrist.
    from.copy(arm.foreDir).applyQuaternion(upperQ);
    const wristReached = side.copy(shoulder).addScaledVector(toWrist, distance);
    swing.setFromUnitVectors(from, wristReached.sub(elbow).normalize());
    foreQ.multiplyQuaternions(swing, upperQ);
    // Hand, with half of its twist about the forearm taken by the forearm, as a real wrist does.
    local.copy(foreQ).invert().multiply(handQ);
    const axis = arm.foreDir;
    const d = local.x * axis.x + local.y * axis.y + local.z * axis.z;
    twist.set(axis.x * d, axis.y * d, axis.z * d, local.w).normalize();
    twist.slerp(scratchQ.identity(), 0.5);
    foreQ.multiply(twist);
    // Into each bone's own (parent-relative) frame, blended with the animator's pose.
    local.copy(chest.quaternion).invert().multiply(upperQ);
    arm.upper.quaternion.slerp(local, weight);
    local.copy(upperQ).invert().multiply(foreQ);
    arm.fore.quaternion.slerp(local, weight);
    local.copy(foreQ).invert().multiply(handQ);
    arm.hand.quaternion.slerp(local, weight);
    arm.upper.updateMatrixWorld(true);
  }

  // A hold (HOLDS) in root space: the gun's origin and turn.
  const aimLocal = new THREE.Vector3();
  const holdAt = new THREE.Vector3();
  function placeHold(gun, hold, pitch, out, yaw = 0) {
    out.quaternion.copy(quatFrom(hold.pitch + pitch, hold.yaw + yaw, hold.roll));
    holdAt.copy(hold.at).applyQuaternion(chest.quaternion).add(chest.position);
    // The rifle is held by its butt; the pistol by its grip (the gun's origin).
    if (gun.points.butt) holdAt.sub(reach.copy(gun.points.butt.position).applyQuaternion(out.quaternion));
    out.position.copy(holdAt);
    return out;
  }
  const pose = () => ({ position: new THREE.Vector3(), quaternion: new THREE.Quaternion() });
  const ready = pose();
  const aimed = pose();
  const reloading = pose();
  const stowed = pose();
  const held = pose();
  function blend(a, b, t) {
    a.position.lerp(b.position, t);
    a.quaternion.slerp(b.quaternion, t);
  }

  // Hand targets (root space).
  const hand = { R: { centre: new THREE.Vector3(), q: new THREE.Quaternion() }, L: { centre: new THREE.Vector3(), q: new THREE.Quaternion() } };
  const gunHand = { centre: new THREE.Vector3(), q: new THREE.Quaternion() };
  const pouchHand = { centre: new THREE.Vector3(), q: new THREE.Quaternion() };
  const wellHand = { centre: new THREE.Vector3(), q: new THREE.Quaternion() };
  const gripFrame = new THREE.Vector3();
  const fingerFrame = new THREE.Vector3();
  function onGun(gunPose, point, grip, sideName, out, lift = 0) {
    out.centre.copy(point).setY(point.y - lift).applyQuaternion(gunPose.quaternion).add(gunPose.position);
    gripFrame.copy(grip.palm).applyQuaternion(gunPose.quaternion);
    fingerFrame.copy(grip.fingers).applyQuaternion(gunPose.quaternion);
    handQuaternion(sideName, gripFrame, fingerFrame, out.q);
    return out;
  }
  function blendHand(a, b, t) {
    a.centre.lerp(b.centre, t);
    a.q.slerp(b.q, t);
  }

  let lockedSlide = false;
  let lastReload = 0;
  let droppedThisReload = false;
  const magazineOffset = new THREE.Matrix4();
  const handMatrix = new THREE.Matrix4();
  const seatDrop = new THREE.Matrix4().makeTranslation(0, -0.045, 0);
  let shown = null;
  let liftReady = 0;

  return {
    // The muzzle of the gun in his hands, or null.
    muzzle(kind) {
      return shown === kind ? guns[kind].points.muzzle : null;
    },
    // A group on gun `kind` that moves with it, for a flashlight.
    mount(kind) {
      return mounts[kind];
    },
    // The ejection port, for spent cases.
    port(kind) {
      return shown === kind ? guns[kind].points.port : null;
    },
    // `state`: weapons.pose() (src/weapons.js), or null when no gun is out. `target`: the world
    // point under the crosshair, which the aimed gun points at. `lit`: a flashlight is clipped
    // on and on, so he carries the gun higher at the ready and the beam reaches ahead.
    update(state, target = null, lit = false) {
      for (const [kind, gun] of Object.entries(guns)) {
        gun.group.visible = state?.kind === kind;
        loose[kind].visible = false;
      }
      shown = state?.kind ?? null;
      for (const arm of Object.values(arms)) arm.upper.position.copy(arm.rest);
      if (!state) return;
      const { kind, aim = 0, pitch = 0, recoil = 0, reload = 0, draw = 1 } = state;
      const gun = guns[kind];
      const out = phase(draw, 0.4, 1);
      for (const arm of Object.values(arms)) arm.upper.position.addScaledVector(PROTRACT[kind][arm.side], out * (0.4 + 0.6 * aim));
      root.updateMatrixWorld(true);
      rootInverse.copy(root.matrixWorld).invert();
      boneInRoot(bones.chest, chest);
      boneInRoot(bones.hips, hips);

      // Where the gun is: ready or aimed, lowered to reload, drawn from or going to its holster.
      const holds = HOLDS[kind];
      liftReady += ((lit ? 1 : 0) - liftReady) * 0.3;
      placeHold(gun, holds.ready, pitch * 0.4 + liftReady * (kind === 'rifle' ? 0.35 : 0.55), ready);
      let aimPitch = pitch;
      let aimYaw = 0;
      if (target) {
        // From the shoulder towards the target, so the barrel and the crosshair meet out there.
        aimLocal.copy(target).applyMatrix4(rootInverse);
        holdAt.copy(holds.aimed.at).applyQuaternion(chest.quaternion).add(chest.position);
        aimLocal.sub(holdAt);
        aimYaw = Math.atan2(-aimLocal.x, -aimLocal.z);
        aimPitch = Math.atan2(aimLocal.y, Math.hypot(aimLocal.x, aimLocal.z));
        if (Math.abs(aimYaw) > 0.5) aimYaw = 0;
      }
      placeHold(gun, holds.aimed, aimPitch, aimed, aimYaw);
      held.position.copy(ready.position);
      held.quaternion.copy(ready.quaternion);
      blend(held, aimed, smooth(aim));
      const lowered = reload > 0 ? phase(reload, 0, 0.12) * (1 - phase(reload, 0.86, 1)) : 0;
      if (lowered > 0) blend(held, placeHold(gun, holds.reload, 0, reloading), lowered);
      const fetch = phase(draw, 0, 0.35);
      const move = phase(draw, 0.35, 1);
      if (move < 1) {
        const holster = gear.holsters[kind];
        holster.updateMatrixWorld(true);
        matrix.multiplyMatrices(rootInverse, holster.matrixWorld);
        matrix.decompose(stowed.position, stowed.quaternion, side);
        // Up and out of the holster first, then round to the front.
        const lift = Math.sin(move * Math.PI) * (kind === 'rifle' ? 0.16 : 0.09);
        blend(stowed, held, move);
        stowed.position.y += lift;
        held.position.copy(stowed.position);
        held.quaternion.copy(stowed.quaternion);
      }
      // Recoil: back along the gun and the muzzle up, about the grip.
      if (recoil > 0.001) {
        const kick = kind === 'rifle' ? { back: 0.035, rise: 0.08 } : { back: 0.03, rise: 0.32 };
        held.position.add(reach.set(0, 0, kick.back * recoil).applyQuaternion(held.quaternion));
        held.quaternion.multiply(scratchQ.setFromAxisAngle(handX.set(1, 0, 0), kick.rise * recoil * recoil));
      }
      gun.group.position.copy(held.position);
      gun.group.quaternion.copy(held.quaternion);
      gun.group.updateMatrixWorld(true);

      // The pistol's slide cycles back on each shot and locks back on an empty magazine, until
      // the reload is done.
      if (reload > 0 && lastReload === 0) lockedSlide = !!state.empty || lockedSlide;
      if (reload === 0) {
        lockedSlide = !!state.empty;
        droppedThisReload = false;
      }
      if (reload > 0.86) lockedSlide = false;
      lastReload = reload;
      if (gun.slide) gun.slide.position.z = lockedSlide ? 0.034 : 0.034 * clamp01((recoil - 0.4) / 0.35);

      // Right hand on the grip; in the draw it reaches for the gun in the holster first.
      onGun(held, gun.points.handR.position, GRIPS[kind].R, 'R', hand.R);
      const rightPole = pole.copy(kind === 'rifle' ? POLES.readyRifleR : POLES.pistol.R);
      if (kind === 'rifle') rightPole.lerp(POLES.rifle.R, smooth(aim)).normalize();
      if (move < 1) rightPole.lerp(kind === 'rifle' ? POLES.reachRifleR : POLES.reachPistolR, 1 - move);
      solveArm(arms.R, hand.R.centre, hand.R.q, rightPole, fetch);

      // Left hand: on the gun once it is out; through a reload, to the magazine, the belt pouch
      // and back.
      const support = phase(draw, 0.6, 1);
      onGun(held, gun.points.handL.position, GRIPS[kind].L, 'L', hand.L);
      const leftPole = pole.copy(POLES[kind].L);
      gun.magazine.visible = true;
      if (lowered > 0) {
        onGun(held, gun.points.well.position, UNDER_WELL, 'L', wellHand, 0.045);
        onGun(held, gun.points.well.position, UNDER_WELL, 'L', gunHand);
        // At his left belt pouch (the hips bone's frame), palm in.
        pouchHand.centre.set(-0.115, 0.0, -0.165).applyQuaternion(hips.quaternion).add(hips.position);
        handQuaternion('L', gripFrame.set(0, 0.2, 1).applyQuaternion(hips.quaternion), fingerFrame.set(0.1, -1, -0.2).applyQuaternion(hips.quaternion), pouchHand.q);
        // 0-0.12 to the magazine, 0.12-0.4 down to the pouch, 0.52-0.78 back under the well,
        // 0.78-0.84 push it home, 0.86-1 back on the gun.
        const r = reload;
        if (r < 0.12) blendHand(hand.L, gunHand, phase(r, 0, 0.12));
        else if (r < 0.4) { hand.L.centre.copy(gunHand.centre); hand.L.q.copy(gunHand.q); blendHand(hand.L, pouchHand, phase(r, 0.12, 0.4)); }
        else if (r < 0.52) { hand.L.centre.copy(pouchHand.centre); hand.L.q.copy(pouchHand.q); }
        else if (r < 0.78) { hand.L.centre.copy(pouchHand.centre); hand.L.q.copy(pouchHand.q); blendHand(hand.L, wellHand, phase(r, 0.52, 0.78)); }
        else if (r < 0.86) { hand.L.centre.copy(wellHand.centre); hand.L.q.copy(wellHand.q); blendHand(hand.L, gunHand, phase(r, 0.78, 0.84)); }
        else blendHand(hand.L, gunHand, 1 - phase(r, 0.86, 1));
        leftPole.lerp(POLES.reloadL, lowered);
        // The magazine leaves the gun at 0.12 and the fresh one is home at 0.84. An empty one
        // is let fall, and the hand comes back from the pouch with the fresh one.
        if (state.dropped && r > 0.12 && !droppedThisReload) {
          droppedThisReload = true;
          onDrop(gun.magazine);
        }
        const inHand = r > (state.dropped ? 0.42 : 0.12) && r < 0.84;
        gun.magazine.visible = r <= 0.12 || r >= 0.84;
        if (inHand) {
          // Held in the fingers as it will sit in the well: the offset from the hand under the
          // well to the seated magazine, 4.5 cm lower.
          const wrist = reach.copy(arms.L.centre).applyQuaternion(wellHand.q).negate().add(wellHand.centre);
          handMatrix.compose(wrist, wellHand.q, unitScale).invert();
          matrix.compose(held.position, held.quaternion, unitScale).multiply(seatDrop);
          magazineOffset.multiplyMatrices(handMatrix, matrix);
          loose[kind].visible = true;
        }
      }
      solveArm(arms.L, hand.L.centre, hand.L.q, leftPole, Math.max(support, lowered));
      if (loose[kind].visible) {
        bones.handL.updateMatrixWorld(true);
        matrix.multiplyMatrices(rootInverse, bones.handL.matrixWorld).multiply(magazineOffset);
        matrix.decompose(loose[kind].position, loose[kind].quaternion, side);
      }
    },
  };
}
