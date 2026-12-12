export const IDLE_RPM = 850;
export const REDLINE_RPM = 5600;
export const TOP_SPEED = 50;
const RATIOS = [3.52, 2.09, 1.42, 1.00, 0.81];
const REVERSE_RATIO = 3.35;
const FINAL_DRIVE = 4.1;
const METRES_PER_ROTATION = 2 * Math.PI * 0.35;
const WHEEL_RPM = 60 / METRES_PER_ROTATION;

// Keep the original Rapier car as the lab reference. Native driving can
// scale forward torque and feed proportional demand into load, RPM and shifts.
export function createDrivetrain({ forwardGain = 1, analog = false } = {}) {
  let gear = 1;
  let shiftTime = 0;
  let pedal = 0;
  let rpm = IDLE_RPM;
  // `braking` is how hard the driver brakes (0 to 1); `brake` the force for the wheels, which the
  // physics scales by the grip of the surface.
  const state = { gear: '1', rpm, load: 0, force: 0, brake: 0, braking: 0 };

  return (delta, throttle, forwardSpeed) => {
    const braking = (throttle < 0 && forwardSpeed > 0.65) ||
      (throttle > 0 && forwardSpeed < -0.65);
    if (!braking && throttle !== 0 && Math.abs(forwardSpeed) < 0.7) {
      gear = throttle < 0 ? -1 : Math.max(1, gear);
    }
    if (gear < 0 && forwardSpeed > 0.7) gear = 1;
    const wheelRPM = Math.abs(forwardSpeed) * WHEEL_RPM * FINAL_DRIVE;
    shiftTime = Math.max(0, shiftTime - delta);
    const demand = braking || !throttle ? 0 : analog ? Math.min(1, Math.abs(throttle)) : 1;
    pedal += (demand - pedal) * (1 - Math.exp(-delta / (demand ? 0.13 : 0.08)));

    if (gear > 0 && shiftTime === 0) {
      const coupledRPM = wheelRPM * RATIOS[gear - 1];
      const upshiftRPM = 4250 + 800 * pedal;
      if (gear < RATIOS.length && coupledRPM > upshiftRPM) {
        gear++;
        shiftTime = 0.22;
      } else if (gear > 1 && coupledRPM < 1475 + 375 * pedal) {
        gear--;
        shiftTime = 0.15;
      }
    }

    const ratio = gear === -1 ? REVERSE_RATIO : RATIOS[gear - 1];
    const slip = pedal * Math.max(0, 1250 - wheelRPM * ratio * 0.55);
    const targetRPM = Math.max(IDLE_RPM, Math.min(REDLINE_RPM, wheelRPM * ratio + slip));
    rpm += (targetRPM - rpm) * (1 - Math.exp(-delta / (shiftTime ? 0.075 : 0.14)));

    const torque = (224 + 50 * Math.sin(Math.PI * Math.min(1, rpm / REDLINE_RPM))) *
      (1 - 0.24 * Math.max(0, (rpm - 4250) / (REDLINE_RPM - 4250)));
    const tractionLimit = gear < 0 ? 4150 : 8100;
    const driveForce = Math.min(tractionLimit, torque * ratio * FINAL_DRIVE / 0.35);
    const speed = Math.abs(forwardSpeed);
    const revLimit = gear < 0 ? Math.min(1, Math.max(0, 8 - speed))
      : Math.min(1, Math.max(0, (TOP_SPEED - speed) / 4));
    const shiftFactor = shiftTime === 0 ? 1 : 0.22 + 0.78 * (1 - shiftTime / 0.22) ** 2;
    state.gear = gear < 0 ? 'R' : String(gear);
    state.rpm = rpm;
    state.load = pedal * shiftFactor;
    state.force = throttle === 0 || braking ? 0 : (gear < 0 ? -1 : forwardGain) * driveForce * state.load * revLimit;
    // An analog trigger or stick brakes as hard as it is pressed.
    state.braking = braking ? Math.min(1, Math.abs(throttle)) : 0;
    state.brake = braking ? 104 * state.braking : throttle === 0 ? 5 + Math.min(12, wheelRPM / 175) : 0;
    return state;
  };
}
