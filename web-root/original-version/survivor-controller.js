// Moves the survivor. Flight is free movement above the terrain. On foot he is a Rapier
// kinematic capsule driven by the character controller: walking, running, jumping, falling,
// landing and pulling himself up onto ledges. Positions are in world metres at his feet.
// In water (`waterAt`, src/terrain.js) he wades, slower the deeper it is, and past chest depth
// swims: he floats with his head out, moves slowly and cannot jump.

export const SURVIVOR = {
  radius: 0.3,
  halfHeight: 0.6,
  walkSpeed: 2.0,
  runSpeed: 5.6,
  gravity: 25,
  terminalSpeed: 90,
  jumpSpeed: 7.4,
  flightSpeed: 65,
  fastFlightSpeed: 240,
  // Ledges he can grab: top between these heights above his feet.
  climbMin: 0.85,
  climbMax: 2.3,
  climbSeconds: 1.15,
  heavyLanding: 13,
  // Water deeper than this at his feet floats him (his chest at the surface); he stands again
  // where it is shallower than `standDepth`.
  swimDepth: 1.35,
  standDepth: 1.15,
  floatDepth: 1.3,
  swimSpeed: 1.3,
  fastSwimSpeed: 2.1,
};
// How much water slows him while he wades, by depth at his feet: hardly at all at the ankles,
// to about three-quarters of his pace at the knee and two-fifths at the chest.
export function wadeFactor(depth) {
  return 1 - 0.6 * smooth(Math.min(1, Math.max(0, (depth - 0.15) / 1.0)));
}
// Flight is slow near the ground, where there is detail to see and things to hit, and speeds up
// with height: about a running pace at head height, full speed from 120 m up.
export function flightSpeedAt(height, intent = {}) {
  const lift = smooth(Math.min(1, Math.max(0, height) / 120));
  const scale = 0.14 + 0.86 * Math.sqrt(lift);
  const top = intent.fast ? SURVIVOR.fastFlightSpeed
    : SURVIVOR.flightSpeed + (SURVIVOR.fastFlightSpeed - SURVIVOR.flightSpeed) * (intent.boost ?? 0);
  return top * scale;
}
const CENTER = SURVIVOR.radius + SURVIVOR.halfHeight;
const damp = (current, target, seconds, delta) => current + (target - current) * (1 - Math.exp(-delta / seconds));
const dampAngle = (current, target, seconds, delta) =>
  current + Math.atan2(Math.sin(target - current), Math.cos(target - current)) * (1 - Math.exp(-delta / seconds));
const smooth = t => t * t * (3 - 2 * t);

export function createSurvivorController({ x, y, z, yaw = 0, flying = true, groundAt, waterAt = () => null, currentAt = () => null }) {
  const state = {
    mode: flying ? 'fly' : 'air', // fly, ground, air, land, climb, car, swim
    // Water depth at his feet (0 on dry ground), and a splash's strength when he hits the water.
    depth: 0,
    splash: 0,
    x, y, z, yaw,
    vx: 0, vy: 0, vz: 0,
    grounded: false,
    landTime: 0,
    impact: 0,
    climb: null,
    coyote: 0,
    distance: 0,
  };
  const previous = { x, y, z };
  const blended = { x, y, z };
  let physics = null;
  let body;
  let collider;
  let controller;
  let jumpQueued = false;
  let swimTime = 0;
  // Horizontal velocity he is trying to reach on foot, set from input each frame.
  const wish = { x: 0, z: 0 };

  function physicalMode() {
    return state.mode === 'ground' || state.mode === 'air' || state.mode === 'land' || state.mode === 'swim';
  }

  function setColliderEnabled(enabled) {
    collider?.setEnabled(enabled);
  }

  function placeBody() {
    if (!body) return;
    const p = physics.toPhysics(state.x, state.y + CENTER, state.z);
    body.setTranslation(p, true);
    body.setNextKinematicTranslation(p);
  }

  // Shared by disembarking from the car and arriving by rail.
  function placeOnFoot(x, y, z, yaw) {
    if (state.mode === 'swim') controller?.enableSnapToGround(0.35);
    jumpQueued = false;
    wish.x = wish.z = 0;
    Object.assign(state, { x, y, z, yaw, vx: 0, vy: 0, vz: 0, depth: 0, splash: 0,
      landed: 0, landTime: 0, climb: null, coyote: 0, softLanding: false, mode: 'air', grounded: false });
    Object.assign(previous, { x, y, z });
    setColliderEnabled(true);
    placeBody();
  }

  // Look for a ledge in front: a wall at chest or head height with a walkable top within reach.
  function findLedge() {
    if (!physics) return null;
    const { RAPIER, world } = physics;
    const forward = { x: -Math.sin(state.yaw), z: -Math.cos(state.yaw) };
    const feet = physics.toPhysics(state.x, state.y, state.z);
    for (const height of [0.6, 1.1, 1.6]) {
      const wallRay = new RAPIER.Ray({ x: feet.x, y: feet.y + height, z: feet.z }, { x: forward.x, y: 0, z: forward.z });
      const wall = world.castRayAndGetNormal(wallRay, SURVIVOR.radius + 0.55, true, undefined, undefined, collider);
      if (!wall || Math.abs(wall.normal.y) > 0.6) continue;
      const reach = wall.timeOfImpact + 0.32;
      const topRay = new RAPIER.Ray({ x: feet.x + forward.x * reach, y: feet.y + SURVIVOR.climbMax + 0.4, z: feet.z + forward.z * reach },
        { x: 0, y: -1, z: 0 });
      const top = world.castRayAndGetNormal(topRay, SURVIVOR.climbMax + 0.4, true, undefined, undefined, collider);
      if (!top || top.normal.y < 0.7) return null;
      const ledgeY = feet.y + SURVIVOR.climbMax + 0.4 - top.timeOfImpact;
      const rise = ledgeY - feet.y;
      if (rise < SURVIVOR.climbMin || rise > SURVIVOR.climbMax) return null;
      // Make sure he fits standing on top.
      const standAt = { x: topRay.origin.x + forward.x * 0.15, y: ledgeY + CENTER + 0.05, z: topRay.origin.z + forward.z * 0.15 };
      let blocked = false;
      world.intersectionsWithShape(standAt, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Capsule(SURVIVOR.halfHeight, SURVIVOR.radius - 0.02),
        () => { blocked = true; return false; }, undefined, undefined, collider);
      if (blocked) return null;
      const wallDistance = Math.max(0, wall.timeOfImpact - SURVIVOR.radius - 0.02);
      return {
        start: { x: state.x, y: state.y, z: state.z },
        hang: { x: state.x + forward.x * wallDistance, z: state.z + forward.z * wallDistance },
        top: physics.toWorld({ x: standAt.x, y: ledgeY, z: standAt.z }),
        ledgeY,
        time: 0,
      };
    }
    return null;
  }

  const actor = {
    ready: () => !physicalMode() || physics.hasSupport(state.x, state.z, 0.6),

    beforeStep(step) {
      if (!physicalMode()) return;
      Object.assign(previous, { x: state.x, y: state.y, z: state.z });
      const water = waterAt(state.x, state.z);
      const wasDepth = state.depth;
      // How deep the water is here, to the bottom, and how far under it his feet are.
      const bed = water === null ? 0 : Math.max(0, water - groundAt(state.x, state.z));
      const under = water === null ? 0 : Math.max(0, water - state.y);
      const swimming = state.mode === 'swim';
      state.depth = swimming ? bed : under;
      swimTime += step;
      if (!swimming && bed > SURVIVOR.swimDepth && under > SURVIVOR.floatDepth - 0.2) {
        // Into deep water: it breaks a fall, and he floats.
        state.splash = Math.max(state.splash, Math.min(1, 0.25 + Math.max(0, -state.vy) / 14));
        state.mode = 'swim';
        state.vy *= 0.25;
        state.grounded = false;
        state.softLanding = true;
        controller.disableSnapToGround();
      } else if (swimming && under === 0 && water !== null && state.y > water + 0.55) {
        // Leaving a waterfall lip, fall until the lower water catches him again.
        state.mode = 'air';
        controller.enableSnapToGround(0.35);
      } else if (swimming && bed < SURVIVOR.standDepth) {
        state.mode = 'ground';
        controller.enableSnapToGround(0.35);
      } else if (!swimming && wasDepth < 0.05 && state.depth > 0.3 && state.vy < -4) {
        state.splash = Math.max(state.splash, Math.min(1, -state.vy / 14));
      }
      if (state.mode === 'swim') {
        // Floating: drawn to where his chest is at the surface, slowly, with a gentle bob.
        jumpQueued = false;
        const target = Math.max(groundAt(state.x, state.z) + 0.02, water - SURVIVOR.floatDepth + 0.04 * Math.sin(swimTime * 1.7));
        state.vy = damp(state.vy, (target - state.y) * 2.5, 0.25, step);
        const current = currentAt(state.x, state.z);
        state.vx = damp(state.vx, wish.x + (current?.currentX ?? 0), 0.5, step);
        state.vz = damp(state.vz, wish.z + (current?.currentZ ?? 0), 0.5, step);
        const desired = { x: state.vx * step, y: state.vy * step, z: state.vz * step };
        controller.computeColliderMovement(collider, desired);
        const moved = controller.computedMovement();
        const p = body.translation();
        const next = { x: p.x + moved.x, y: p.y + moved.y, z: p.z + moved.z };
        body.setNextKinematicTranslation(next);
        const world = physics.toWorld(next);
        state.distance += Math.hypot(world.x - state.x, world.z - state.z);
        state.x = world.x;
        state.y = next.y - CENTER;
        state.z = world.z;
        state.grounded = false;
        state.coyote = 0;
        return;
      }
      const onGround = state.grounded;
      const control = state.mode === 'land' ? 0 : 1;
      const response = onGround ? 0.09 : 0.45;
      state.vx = damp(state.vx, wish.x * control, response, step);
      state.vz = damp(state.vz, wish.z * control, response, step);
      if (jumpQueued && (onGround || state.coyote > 0) && state.mode !== 'land') {
        state.vy = SURVIVOR.jumpSpeed;
        state.grounded = false;
        state.coyote = 0;
        state.mode = 'air';
      }
      jumpQueued = false;
      state.vy = Math.max(-SURVIVOR.terminalSpeed, state.vy - SURVIVOR.gravity * step);
      const desired = { x: state.vx * step, y: state.vy * step, z: state.vz * step };
      controller.computeColliderMovement(collider, desired);
      const moved = controller.computedMovement();
      const grounded = controller.computedGrounded();
      const p = body.translation();
      const next = { x: p.x + moved.x, y: p.y + moved.y, z: p.z + moved.z };
      body.setNextKinematicTranslation(next);
      if (moved.y < desired.y - 1e-4 && state.vy > 0) state.vy = 0;
      // Blocked sideways: drop the matching velocity so he does not keep pushing into walls.
      if (Math.abs(moved.x) < Math.abs(desired.x) * 0.5) state.vx *= 0.5;
      if (Math.abs(moved.z) < Math.abs(desired.z) * 0.5) state.vz *= 0.5;
      const world = physics.toWorld(next);
      state.distance += Math.hypot(world.x - state.x, world.z - state.z);
      state.x = world.x;
      state.y = next.y - CENTER;
      state.z = world.z;
      if (grounded && state.vy <= 0) {
        if (!state.grounded) {
          state.impact = -state.vy;
          // For fall damage (src/health.js); dropping out of flight always lands softly.
          state.landed = state.softLanding ? 0 : state.impact;
          state.softLanding = false;
          if (state.impact > SURVIVOR.heavyLanding) {
            state.mode = 'land';
            state.landTime = 0;
          }
        }
        state.vy = 0;
        state.grounded = true;
        state.coyote = 0.12;
        if (state.mode === 'air') state.mode = 'ground';
      } else {
        state.grounded = false;
        state.coyote = Math.max(0, state.coyote - step);
        if (state.mode === 'ground') state.mode = 'air';
      }
    },

    rebase() {
      placeBody();
    },
  };

  return {
    state,

    // Join the physics world once Rapier is ready. Until then he walks on the terrain height.
    attachPhysics(world) {
      physics = world;
      const { RAPIER } = world;
      const p = world.toPhysics(state.x, state.y + CENTER, state.z);
      body = world.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z));
      collider = world.world.createCollider(RAPIER.ColliderDesc.capsule(SURVIVOR.halfHeight, SURVIVOR.radius).setFriction(0), body);
      controller = world.world.createCharacterController(0.02);
      controller.setSlideEnabled(true);
      controller.enableAutostep(0.38, 0.2, false);
      controller.setMaxSlopeClimbAngle(52 * Math.PI / 180);
      controller.setMinSlopeSlideAngle(58 * Math.PI / 180);
      controller.enableSnapToGround(0.35);
      setColliderEnabled(physicalMode());
      world.addActor(actor);
    },
    get collider() { return collider; },

    // `intent`: { x, z } stick or keys in camera space (-z forward), run, fast, boost, rise, jump,
    // and `face`: a heading to hold while aiming.
    update(delta, intent, cameraYaw) {
      state.distance = 0;
      const sin = Math.sin(cameraYaw);
      const cos = Math.cos(cameraYaw);
      const ix = intent.x * cos + intent.z * sin;
      const iz = -intent.x * sin + intent.z * cos;
      const amount = Math.min(1, Math.hypot(ix, iz));
      // Aiming, he faces where the camera looks and steps sideways or back instead of turning.
      if (intent.face !== undefined && state.mode !== 'fly') state.yaw = dampAngle(state.yaw, intent.face, 0.035, delta);
      else if (amount > 0.05) state.yaw = dampAngle(state.yaw, Math.atan2(-ix, -iz), state.mode === 'fly' ? 0.3 : 0.1, delta);

      if (state.mode === 'fly') {
        Object.assign(previous, { x: state.x, y: state.y, z: state.z });
        const speed = flightSpeedAt(state.y - groundAt(state.x, state.z), intent);
        const length = Math.max(1, Math.hypot(ix, intent.rise, iz));
        state.vx = ix / length * speed;
        state.vy = intent.rise / length * speed;
        state.vz = iz / length * speed;
        state.x += state.vx * delta;
        state.z += state.vz * delta;
        state.y = Math.max(groundAt(state.x, state.z) + 0.4, state.y + state.vy * delta);
        state.distance = Math.hypot(state.vx, state.vz) * delta;
        placeBody();
        return;
      }
      if (state.mode === 'climb') {
        const climb = state.climb;
        climb.time += delta / SURVIVOR.climbSeconds;
        const t = Math.min(1, climb.time);
        // Step to the wall, rise up its face, then move forward onto the top.
        const toWall = smooth(Math.min(1, t / 0.2));
        const rise = smooth(Math.min(1, Math.max(0, (t - 0.15) / 0.6)));
        const over = smooth(Math.max(0, (t - 0.7) / 0.3));
        const wallX = climb.start.x + (climb.hang.x - climb.start.x) * toWall;
        const wallZ = climb.start.z + (climb.hang.z - climb.start.z) * toWall;
        state.x = wallX + (climb.top.x - wallX) * over;
        state.z = wallZ + (climb.top.z - wallZ) * over;
        const hangY = Math.max(climb.start.y, climb.ledgeY - 1.95);
        state.y = climb.start.y + (hangY - climb.start.y) * toWall + (climb.ledgeY - hangY) * rise;
        Object.assign(previous, { x: state.x, y: state.y, z: state.z });
        if (t >= 1) {
          state.mode = 'ground';
          state.climb = null;
          state.vx = state.vy = state.vz = 0;
          setColliderEnabled(true);
          placeBody();
        }
        return;
      }
      if (state.mode === 'car') return;

      if (state.mode === 'land') {
        state.landTime += delta;
        if (state.landTime > 0.55) state.mode = state.grounded ? 'ground' : 'air';
      }
      // Keys walk, or run with Shift. A stick walks up to two-thirds of its travel, then runs.
      const speed = intent.run ? SURVIVOR.runSpeed
        : !intent.analog ? SURVIVOR.walkSpeed
          : amount <= 0.65 ? SURVIVOR.walkSpeed * amount / 0.65
            : SURVIVOR.walkSpeed + (SURVIVOR.runSpeed - SURVIVOR.walkSpeed) * (amount - 0.65) / 0.35;
      // Hurt badly, he cannot run (src/health.js). Water slows him; deep, he swims.
      let limited = intent.maxSpeed ? Math.min(speed, intent.maxSpeed) : speed;
      if (state.mode === 'swim') {
        limited = Math.min(limited, intent.run ? SURVIVOR.fastSwimSpeed : SURVIVOR.swimSpeed * (intent.analog ? Math.min(1, amount / 0.65) : 1));
      } else limited *= wadeFactor(state.depth);
      wish.x = amount > 0.05 ? ix / amount * limited : 0;
      wish.z = amount > 0.05 ? iz / amount * limited : 0;
      if (intent.jump && state.mode === 'swim') {
        // Climbing out onto a bank or a jetty works from the water; jumping does not.
        const ledge = findLedge();
        if (ledge) {
          state.mode = 'climb';
          state.climb = ledge;
          state.vx = state.vy = state.vz = 0;
          setColliderEnabled(false);
          controller.enableSnapToGround(0.35);
        }
      } else if (intent.jump) {
        const ledge = findLedge();
        if (ledge) {
          state.mode = 'climb';
          state.climb = ledge;
          state.vx = state.vy = state.vz = 0;
          setColliderEnabled(false);
        } else {
          jumpQueued = true;
        }
      } else if (state.mode === 'air' && state.vy < 2 && amount > 0.3) {
        // Grab a ledge automatically when falling or jumping into one while pushing towards it.
        const ledge = findLedge();
        if (ledge && ledge.ledgeY - state.y < 1.6) {
          state.mode = 'climb';
          state.climb = ledge;
          state.vx = state.vy = state.vz = 0;
          setColliderEnabled(false);
        }
      }
      if (!physics) {
        // No physics yet: follow the terrain directly.
        Object.assign(previous, { x: state.x, y: state.y, z: state.z });
        state.x += wish.x * delta;
        state.z += wish.z * delta;
        state.distance = Math.hypot(wish.x, wish.z) * delta;
        const ground = groundAt(state.x, state.z);
        state.vy -= SURVIVOR.gravity * delta;
        state.y += state.vy * delta;
        if (state.y <= ground) {
          state.y = ground;
          state.vy = 0;
          state.grounded = true;
          if (state.mode === 'air') state.mode = 'ground';
        }
      }
    },

    // Take off from the ground, or drop out of flight under gravity.
    toggleFlight() {
      if (state.mode === 'swim') controller.enableSnapToGround(0.35);
      if (state.mode === 'fly') {
        state.mode = 'air';
        state.grounded = false;
        state.vy = Math.min(0, state.vy);
        state.softLanding = true;
        wish.x = wish.z = 0;
        setColliderEnabled(true);
        placeBody();
      } else if (physicalMode()) {
        state.mode = 'fly';
        state.vy = 0;
        state.y += 0.3;
        setColliderEnabled(false);
      }
    },

    enterCar() {
      if (state.mode === 'swim') controller?.enableSnapToGround(0.35);
      state.mode = 'car';
      setColliderEnabled(false);
    },

    placeOnFoot,
    exitCar: placeOnFoot,

    // True when a standing capsule fits at a world position (feet).
    fits(x, y, z) {
      if (!physics) return true;
      const { RAPIER, world } = physics;
      let blocked = false;
      world.intersectionsWithShape(physics.toPhysics(x, y + CENTER + 0.05, z), { x: 0, y: 0, z: 0, w: 1 },
        new RAPIER.Capsule(SURVIVOR.halfHeight, SURVIVOR.radius), () => { blocked = true; return false; },
        undefined, undefined, collider);
      return !blocked;
    },

    render(alpha) {
      const t = physicalMode() && physics ? alpha : 1;
      blended.x = previous.x + (state.x - previous.x) * t;
      blended.y = previous.y + (state.y - previous.y) * t;
      blended.z = previous.z + (state.z - previous.z) * t;
      return blended;
    },

    // What the animator needs this frame.
    animation() {
      const speed = Math.hypot(state.vx, state.vz);
      const { mode } = state;
      if (mode === 'fly') return { mode: speed + Math.abs(state.vy) > 4 ? 'fly' : 'hover', speed: Math.hypot(speed, state.vy), vertical: state.vy, distance: state.distance };
      if (mode === 'climb') return { mode: 'climb', progress: Math.min(1, state.climb.time), speed: 0 };
      if (mode === 'land') return { mode: 'land', progress: state.landTime / 0.55, speed: 0 };
      if (mode === 'air') return { mode: state.vy > 0 ? 'jump' : 'fall', vertical: state.vy, speed };
      if (mode === 'swim') return { mode: 'swim', speed, distance: state.distance };
      return { mode: speed > 0.25 ? (speed > 3.6 ? 'run' : 'walk') : 'idle', speed, distance: state.distance };
    },
  };
}
