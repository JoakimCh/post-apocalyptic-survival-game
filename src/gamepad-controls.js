const DEAD_ZONE = 0.19;
const clampAxis = value => Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
const pressed = (pad, index) => Boolean(pad.buttons[index]?.pressed || pad.buttons[index]?.value > 0.5);
const axis = (pad, index) => clampAxis(pad.axes[index]);

function stick(x, y) {
  const magnitude = Math.hypot(x, y);
  if (magnitude <= DEAD_ZONE) return [0, 0];
  const scale = Math.min(1, (magnitude - DEAD_ZONE) / (1 - DEAD_ZONE)) / magnitude;
  return [x * scale, y * scale];
}

const idle = Object.freeze({
  connected: false, toggleDrive: false, drive: 0, steer: 0, handbrake: false,
  moveX: 0, moveZ: 0, climb: 0, lookX: 0, lookY: 0, fast: false,
});

export function createGamepadControls() {
  let lastPadIndex;
  let wasStart = false;
  const state = { ...idle };

  return (pads, active = true) => {
    let pad;
    let first;
    for (const candidate of pads ?? []) {
      if (!candidate?.connected) continue;
      first ??= candidate;
      if (candidate.index === lastPadIndex) {
        pad = candidate;
        break;
      }
    }
    pad ??= first;
    if (!pad || !active) {
      lastPadIndex = undefined;
      wasStart = false;
      return idle;
    }

    // The standard mapping describes button positions. Nintendo prints different letters on them.
    const standard = pad.mapping === 'standard';
    const nintendo = standard && /Nintendo|Switch|Vendor:\s*057e/i.test(pad.id);
    const a = nintendo ? 1 : 0;
    const b = nintendo ? 0 : 1;
    const y = nintendo ? 2 : 3;
    const [leftX, leftY] = stick(axis(pad, 0), axis(pad, 1));
    const dpadX = standard ? Number(pressed(pad, 15)) - Number(pressed(pad, 14)) : 0;
    const dpadY = standard ? Number(pressed(pad, 13)) - Number(pressed(pad, 12)) : 0;
    const [rightX, rightY] = standard ? stick(axis(pad, 2), axis(pad, 3)) : [0, 0];
    const start = pressed(pad, 9);

    state.connected = true;
    state.toggleDrive = lastPadIndex === pad.index && start && !wasStart;
    state.drive = pressed(pad, b) ? -1 : Number(pressed(pad, a));
    state.steer = dpadX || leftX;
    state.handbrake = pressed(pad, y);
    state.moveX = dpadX || leftX;
    state.moveZ = dpadY || leftY;
    state.climb = Number(pressed(pad, a) || pressed(pad, 5)) - Number(pressed(pad, b) || pressed(pad, 4));
    state.lookX = rightX;
    state.lookY = rightY;
    state.fast = standard && pressed(pad, 7);
    lastPadIndex = pad.index;
    wasStart = start;
    return state;
  };
}
