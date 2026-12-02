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
};

export function createFollowCamera(camera, groundAt) {
  const normalNear = camera.near;
  const look = new Vector3();
  const direction = new Vector3();
  const state = { heading: 0, height: 0, floor: undefined, pitch: 0, ready: false };

  return {
    state,
    reset() {
      state.ready = false;
    },
    // `target` is the followed point, `heading` the direction it faces (radians, 0 looks down -Z),
    // and `pitch` an optional extra tilt from the player's look input.
    update(delta, target, heading, settings, pitch = 0, cameraClearance) {
      const { distance, height, lookHeight, lookAhead, headingSeconds, heightSeconds, groundClearance } = settings;
      if (!state.ready) {
        state.floor = undefined;
        state.heading = heading;
        state.height = target.y;
        state.pitch = pitch;
        state.ready = true;
      }
      state.heading = dampAngle(state.heading, heading, headingSeconds, delta);
      // Suspension bounce and small bumps should not shake the view: follow height more slowly.
      state.height = damp(state.height, target.y, heightSeconds, delta);
      state.pitch = damp(state.pitch, pitch, 0.08, delta);
      const sin = Math.sin(state.heading);
      const cos = Math.cos(state.heading);
      const pitchOffset = Math.sin(state.pitch) * distance;
      const eyeX = target.x + sin * distance * Math.cos(state.pitch);
      const eyeZ = target.z + cos * distance * Math.cos(state.pitch);
      const desiredY = state.height + height - pitchOffset;
      const floor = groundAt(eyeX, eyeZ) + groundClearance;
      // Only the lift over terrain is smoothed: rise over a ridge quickly, settle back gently.
      // Following the target itself stays direct, so diving or climbing does not leave the camera behind.
      state.floor = state.floor !== undefined && Math.abs(state.floor - floor) < 20
        ? damp(state.floor, floor, floor > state.floor ? 0.05 : 0.3, delta) : floor;
      camera.position.set(eyeX, Math.max(desiredY, state.floor, floor - 0.6), eyeZ);
      look.set(target.x - sin * lookAhead, state.height + lookHeight, target.z - cos * lookAhead);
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
