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
  const state = { heading: 0, height: 0, eyeY: 0, pitch: 0, ready: false };

  return {
    state,
    reset() {
      state.ready = false;
    },
    // `target` is the followed point, `heading` the direction it faces (radians, 0 looks down -Z),
    // and `pitch` an optional extra tilt from the player's look input.
    update(delta, target, heading, settings, pitch = 0) {
      const { distance, height, lookHeight, lookAhead, headingSeconds, heightSeconds, groundClearance } = settings;
      if (!state.ready) {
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
      const eyeY = Math.max(desiredY, floor);
      // Rise over terrain quickly, settle back down gently.
      state.eyeY = state.eyeY && Math.abs(state.eyeY - eyeY) < 20
        ? damp(state.eyeY, eyeY, eyeY > state.eyeY ? 0.06 : 0.25, delta) : eyeY;
      camera.position.set(eyeX, Math.max(state.eyeY, floor - 0.6), eyeZ);
      camera.lookAt(target.x - sin * lookAhead, state.height + lookHeight, target.z - cos * lookAhead);
    },
  };
}
