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
  connected: false, jump: false, flyToggle: false, summon: false, interact: false, toggleMap: false, mapBack: false, mapCenter: false, mapZoom: 0, drive: 0, steer: 0, handbrake: false,
  moveX: 0, moveZ: 0, climb: 0, lookX: 0, lookY: 0, fast: false, aim: false, fire: false, cycleWeapon: false, reload: false, heal: false, toggleLight: false,
});

// `mapper` (src/gamepad-mapping.js) turns controllers the browser does not report in the
// standard layout into it, so every read below can use standard button and axis numbers.
export function createGamepadControls(mapper = null) {
  let lastPadIndex;
  let wasStart = false;
  let wasSelect = false;
  let wasA = false;
  let wasB = false;
  let wasY = false;
  let wasLB = false;
  let wasRB = false;
  let wasRT = false;
  let wasL3 = false;
  let wasR3 = false;
  // A tap of X interacts; holding it (with the D-pad) looks around instead. When X went down,
  // and whether the D-pad was used while it was held.
  let xSince = null;
  let xLooked = false;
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
    if (pad && mapper) pad = mapper.translate(pad);
    if (!pad || !active) {
      lastPadIndex = undefined;
      wasStart = wasSelect = wasA = wasB = wasY = wasLB = wasRB = wasRT = wasL3 = wasR3 = false;
      xSince = null;
      return idle;
    }

    // The standard mapping describes button positions. Nintendo prints different letters on them.
    const standard = pad.mapping === 'standard';
    const nintendo = standard && !pad.remapped && /Nintendo|Switch|Vendor:\s*057e/i.test(pad.id);
    const a = nintendo ? 1 : 0;
    const b = nintendo ? 0 : 1;
    const x = nintendo ? 3 : 2;
    const y = nintendo ? 2 : 3;
    const [leftX, leftY] = stick(axis(pad, 0), axis(pad, 1));
    const dpadX = standard ? Number(pressed(pad, 15)) - Number(pressed(pad, 14)) : 0;
    const dpadY = standard ? Number(pressed(pad, 13)) - Number(pressed(pad, 12)) : 0;
    const [rightX, rightY] = standard ? stick(axis(pad, 2), axis(pad, 3)) : [0, 0];
    const start = pressed(pad, 9);
    const select = pressed(pad, 8);
    const aDown = pressed(pad, a);
    const bDown = pressed(pad, b);
    const yDown = pressed(pad, y);
    const samePad = lastPadIndex === pad.index;
    const horizontal = dpadX || leftX;
    const vertical = dpadY || leftY;
    const lookModifier = pressed(pad, x);

    state.connected = true;
    // Interact: Start, or a quick tap of X with no looking in between.
    const now = performance.now();
    let tapX = false;
    if (lookModifier) {
      if (xSince === null) {
        xSince = now;
        xLooked = !samePad;
      }
      if (dpadX || dpadY) xLooked = true;
    } else if (xSince !== null) {
      tapX = !xLooked && now - xSince < 350;
      xSince = null;
    }
    state.interact = samePad && ((start && !wasStart) || tapX);
    state.toggleMap = samePad && select && !wasSelect;
    state.mapBack = samePad && bDown && !wasB;
    state.mapCenter = samePad && aDown && !wasA;
    // On foot: A jumps, Y takes off or lands, B calls the car.
    state.jump = state.mapCenter;
    state.flyToggle = samePad && yDown && !wasY;
    state.summon = state.mapBack;
    state.mapZoom = Number(pressed(pad, 5)) - Number(pressed(pad, 4));
    state.drive = bDown ? -1 : Number(aDown);
    state.steer = horizontal;
    state.handbrake = pressed(pad, y);
    state.moveX = lookModifier ? 0 : horizontal;
    state.moveZ = lookModifier ? 0 : vertical;
    state.climb = Number(aDown || pressed(pad, 5)) - Number(bDown || pressed(pad, 4));
    state.lookX = rightX || (lookModifier ? horizontal : 0);
    state.lookY = rightY || (lookModifier ? vertical : 0);
    state.fast = standard && pressed(pad, 7);
    // On foot (the shoulder buttons climb and speed up only in flight): LT aims, RT fires,
    // RB draws the next gun or holsters, LB reloads.
    const lb = standard && pressed(pad, 4);
    const rb = standard && pressed(pad, 5);
    const rt = standard && pressed(pad, 7);
    state.aim = standard && (pad.buttons[6]?.value > 0.35 || pressed(pad, 6));
    state.fire = samePad && rt && !wasRT;
    state.cycleWeapon = samePad && rb && !wasRB;
    state.reload = samePad && lb && !wasLB;
    // Pressing the left stick in bandages a wound or uses a medkit.
    const l3 = standard && pressed(pad, 10);
    state.heal = samePad && l3 && !wasL3;
    wasL3 = l3;
    // Pressing the right stick in switches his light on or off.
    const r3 = standard && pressed(pad, 11);
    state.toggleLight = samePad && r3 && !wasR3;
    wasR3 = r3;
    wasLB = lb;
    wasRB = rb;
    wasRT = rt;
    lastPadIndex = pad.index;
    wasStart = start;
    wasSelect = select;
    wasA = aDown;
    wasB = bDown;
    wasY = yDown;
    return state;
  };
}
