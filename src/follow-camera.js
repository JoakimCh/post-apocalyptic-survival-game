import { Vector3 } from 'three';

// A third-person camera that eases towards its target instead of copying it each frame.
// Each value follows with exponential damping, so the result is independent of frame rate.
// The car and the walking or flying character share it with different settings.

const damp = (current, target, seconds, delta) => current + (target - current) * (1 - Math.exp(-delta / seconds));

function dampAngle(current, target, seconds, delta) {
  const difference = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + difference * (1 - Math.exp(-delta / seconds));
}

export const CAR_CAMERA = {
  distance: 7.2, height: 3.8, lookHeight: 1.05, lookAhead: 3.5,
  headingSeconds: 0.22, heightSeconds: 0.28, groundClearance: 1.8,
  // How much of the ground's slope along the heading tilts the whole camera rig, so that driving
  // up a hill still shows the road ahead instead of the bonnet and the hillside under it.
  slopeTilt: 0.85,
};

// Ground samples this far ahead of and behind the target measure the slope.
const SLOPE_REACH = 6;
const MAX_TILT = 0.5;

export function createFollowCamera(camera, groundAt) {
  const normalNear = camera.near;
  const look = new Vector3();
  const direction = new Vector3();
  const state = { heading: 0, height: 0, floor: undefined, pitch: 0, tilt: 0, ready: false };

  return {
    state,
    reset() {
      state.ready = false;
    },
    // `target` is the followed point, `heading` the direction it faces (radians, 0 looks down -Z),
    // and `pitch` an optional extra tilt from the player's look input. `settings.side` shifts the
    // view sideways for an over-the-shoulder aim.
    update(delta, target, heading, settings, pitch = 0, cameraClearance) {
      const { distance, height, lookHeight, lookAhead, headingSeconds, heightSeconds, groundClearance, slopeTilt = 0, side = 0 } = settings;
      if (!state.ready) {
        state.floor = undefined;
        state.heading = heading;
        state.height = target.y;
        state.pitch = pitch;
        state.tilt = 0;
        state.ready = true;
      }
      state.heading = dampAngle(state.heading, heading, headingSeconds, delta);
      // Suspension bounce and small bumps should not shake the view: follow height more slowly.
      state.height = damp(state.height, target.y, heightSeconds, delta);
      state.pitch = damp(state.pitch, pitch, 0.08, delta);
      const sin = Math.sin(state.heading);
      const cos = Math.cos(state.heading);
      let tilt = 0;
      if (slopeTilt) {
        const rise = groundAt(target.x - sin * SLOPE_REACH, target.z - cos * SLOPE_REACH)
          - groundAt(target.x + sin * SLOPE_REACH, target.z + cos * SLOPE_REACH);
        tilt = Math.max(-MAX_TILT, Math.min(MAX_TILT, Math.atan2(rise, 2 * SLOPE_REACH) * slopeTilt));
      }
      state.tilt = damp(state.tilt, tilt, 0.35, delta);
      const tiltSin = Math.sin(state.tilt);
      const tiltCos = Math.cos(state.tilt);
      // Boom behind and above the target on level ground, then turned up or down with the slope.
      const back = distance * Math.cos(state.pitch);
      const up = height - Math.sin(state.pitch) * distance;
      const behind = back * tiltCos + up * tiltSin;
      const eyeX = target.x + sin * behind;
      const eyeZ = target.z + cos * behind;
      const desiredY = state.height + up * tiltCos - back * tiltSin;
      const floor = groundAt(eyeX, eyeZ) + groundClearance;
      // Only the lift over terrain is smoothed: rise over a ridge quickly, settle back gently.
      // Following the target itself stays direct, so diving or climbing does not leave the camera behind.
      state.floor = state.floor !== undefined && Math.abs(state.floor - floor) < 20
        ? damp(state.floor, floor, floor > state.floor ? 0.05 : 0.3, delta) : floor;
      camera.position.set(eyeX, Math.max(desiredY, state.floor, floor - 0.6), eyeZ);
      const ahead = lookAhead * tiltCos - lookHeight * tiltSin;
      look.set(target.x - sin * ahead, state.height + lookAhead * tiltSin + lookHeight * tiltCos, target.z - cos * ahead);
      // Over the shoulder: the whole view slides to his right (`side` metres).
      if (side) {
        camera.position.x += cos * side;
        camera.position.z -= sin * side;
        look.x += cos * side;
        look.z -= sin * side;
      }
      let near = normalNear;
      if (cameraClearance) {
        direction.subVectors(camera.position, look);
        const boom = direction.length();
        if (boom > 0) {
          direction.divideScalar(boom);
          const clear = cameraClearance(look, direction, boom);
          camera.position.copy(look).addScaledVector(direction, clear);
          if (clear < boom) near = Math.min(normalNear, 0.18);
        }
      }
      if (camera.near !== near) {
        camera.near = near;
        camera.updateProjectionMatrix();
      }
      camera.lookAt(look);
    },
  };
}
