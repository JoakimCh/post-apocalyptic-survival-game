// Moves the dog that follows the survivor. On foot it is a small Rapier kinematic ball driven by
// its own character controller. Its collider stays disabled, so it collides with the world for
// its own movement but never blocks the survivor, the car or any ray. It flies beside him when he
// flies, jumps into the car when he gets in and hops out after him. Positions are at its feet.

export const DOG = {
  radius: 0.24,
  gravity: 25,
  terminalSpeed: 60,
  // Speeds for its gaits, in m/s.
  walkSpeed: 1.9,
  trotSpeed: 4.4,
  gallopSpeed: 9,
  // It sets off when the survivor is further than `startFollow` and stops at `stopFollow`.
  startFollow: 2.8,
  stopFollow: 1.7,
  // Further than this it gives up on finding a way and reappears behind him.
  lostDistance: 45,
  boardSeconds: 0.5,
  exitSeconds: 0.45,
};

const damp = (current, target, seconds, delta) => current + (target - current) * (1 - Math.exp(-delta / seconds));
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const dampAngle = (current, target, seconds, delta) => current + wrap(target - current) * (1 - Math.exp(-delta / seconds));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// A small seeded random source, so a test run is repeatable.
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createDogController({ x, y, z, yaw = 0, groundAt, seed = 1 }) {
  const state = {
    mode: 'ground', // ground, air, fly, board, car
    x, y, z, yaw,
    vx: 0, vy: 0, vz: 0,
    grounded: false,
    // What it does while waiting: stand, sit, lie, lick, scratch, or rise (getting up).
    activity: 'stand',
    activityTime: 0,
    // Whether it sits or lies while licking, and what it does after getting up.
    base: 'sit',
    following: false,
    idleTime: 0,
    distance: 0,
    look: { yaw: 0, pitch: 0 },
  };
  const rand = random(seed);
  const previous = { x, y, z };
  const blended = { x, y, z };
  const wish = { x: 0, z: 0 };
  let physics = null;
  let body;
  let collider;
  let controller;
  let boarding = null;
  // Set while hopping out of the car, so the leap keeps its momentum until it lands.
  let hopping = false;
  let nextActivity = 3;
  // Seconds spent pushing against something, and where he stood when it gave up nearby.
  let stuckTime = 0;
  let gaveUpAt = null;

  const physical = () => state.mode === 'ground' || state.mode === 'air';

  function placeBody() {
    if (!body) return;
    const p = physics.toPhysics(state.x, state.y + DOG.radius, state.z);
    body.setTranslation(p, true);
    body.setNextKinematicTranslation(p);
  }

  function setActivity(activity) {
    state.activity = activity;
    state.activityTime = 0;
  }

  // A surface to stand on at (x, z) near height y: a roof, rock or car when physics knows one.
  function surfaceAt(px, py, pz) {
    const hit = physics?.castDown(px, py + 1.5, pz, 6);
    return hit ? hit.y : groundAt(px, pz);
  }

  // Reappear a step behind the survivor, as if it had caught up out of sight.
  function catchUp(owner, platformHeight) {
    const backX = Math.sin(owner.yaw) * 1.6 + Math.cos(owner.yaw) * 0.7;
    const backZ = Math.cos(owner.yaw) * 1.6 - Math.sin(owner.yaw) * 0.7;
    const px = owner.x + backX;
    const pz = owner.z + backZ;
    Object.assign(state, { x: px, y: platformHeight ?? surfaceAt(px, owner.y, pz), z: pz, vx: 0, vy: 0, vz: 0, mode: 'air', grounded: false });
    hopping = false;
    Object.assign(previous, { x: state.x, y: state.y, z: state.z });
    collider?.setEnabled(false);
    placeBody();
    stuckTime = 0;
    gaveUpAt = null;
  }

  // Free movement after him in the air, keeping to his right and a little behind.
  function flyAlongside(delta, owner) {
    Object.assign(previous, { x: state.x, y: state.y, z: state.z });
    const sin = Math.sin(owner.yaw);
    const cos = Math.cos(owner.yaw);
    const tx = owner.x + cos * 1.3 + sin * 0.7;
    const tz = owner.z - sin * 1.3 + cos * 0.7;
    const ty = owner.y + 0.5;
    const k = 1 - Math.exp(-delta / 0.25);
    let nx = state.x + owner.vx * delta + (tx - state.x - owner.vx * delta) * k;
    let ny = state.y + owner.vy * delta + (ty - state.y - owner.vy * delta) * k;
    let nz = state.z + owner.vz * delta + (tz - state.z - owner.vz * delta) * k;
    // Never fall far behind, however fast he goes.
    const gap = Math.hypot(nx - tx, ny - ty, nz - tz);
    if (gap > 6) {
      const pull = 6 / gap;
      nx = tx + (nx - tx) * pull;
      ny = ty + (ny - ty) * pull;
      nz = tz + (nz - tz) * pull;
    }
    ny = Math.max(groundAt(nx, nz) + 0.3, ny);
    state.vx = (nx - state.x) / delta;
    state.vy = (ny - state.y) / delta;
    state.vz = (nz - state.z) / delta;
    state.distance = Math.hypot(nx - state.x, nz - state.z);
    state.x = nx;
    state.y = ny;
    state.z = nz;
    const speed = Math.hypot(state.vx, state.vz);
    state.yaw = dampAngle(state.yaw, speed > 2 ? Math.atan2(-state.vx, -state.vz) : owner.yaw, 0.25, delta);
    lookAt(owner, 1.0);
    placeBody();
  }

  // Turn the head towards his face.
  function lookAt(owner, height) {
    const dx = owner.x - state.x;
    const dz = owner.z - state.z;
    const reach = Math.hypot(dx, dz);
    state.look.yaw = wrap(Math.atan2(-dx, -dz) - state.yaw);
    state.look.pitch = Math.atan2(owner.y + height - state.y - 0.75, Math.max(0.5, reach));
  }

  // Waiting near him: stand, then sit, now and then lick a paw or scratch, and lie down in the end.
  function idle(delta) {
    state.idleTime += delta;
    state.activityTime += delta;
    const t = state.activityTime;
    switch (state.activity) {
      case 'rise':
        if (t > 0.5) setActivity('stand');
        break;
      case 'stand':
        if (t > nextActivity) {
          setActivity('sit');
          nextActivity = 3 + rand() * 4;
        }
        break;
      case 'sit':
        if (t > nextActivity) {
          const roll = rand();
          const sleepy = state.idleTime > 20;
          if (roll < (sleepy ? 0.45 : 0.15)) {
            setActivity('lie');
            state.base = 'lie';
          } else if (roll < 0.65) {
            setActivity('lick');
            state.base = 'sit';
          } else setActivity('scratch');
          nextActivity = 3 + rand() * 5;
        }
        break;
      case 'lie':
        if (t > nextActivity) {
          setActivity('lick');
          nextActivity = 6 + rand() * 8;
        }
        break;
      case 'lick':
        if (t > 3.2) {
          setActivity(state.base);
          nextActivity = state.base === 'lie' ? 8 + rand() * 8 : 3 + rand() * 4;
        }
        break;
      case 'scratch':
        if (t > 2.2) {
          setActivity('sit');
          nextActivity = 3 + rand() * 4;
        }
        break;
    }
  }

  const actor = {
    beforeStep(step) {
      if (!physical()) return;
      Object.assign(previous, { x: state.x, y: state.y, z: state.z });
      if (!hopping) {
        const response = state.grounded ? 0.12 : 0.5;
        state.vx = damp(state.vx, wish.x, response, step);
        state.vz = damp(state.vz, wish.z, response, step);
      }
      state.vy = Math.max(-DOG.terminalSpeed, state.vy - DOG.gravity * step);
      // Off the loaded colliders: walk on the terrain height instead.
      if (!physics.hasSupport(state.x, state.z, 0.6)) {
        state.x += state.vx * step;
        state.z += state.vz * step;
        state.y += state.vy * step;
        state.distance += Math.hypot(state.vx, state.vz) * step;
        const ground = groundAt(state.x, state.z);
        if (state.y <= ground) land(ground);
        placeBody();
        return;
      }
      const desired = { x: state.vx * step, y: state.vy * step, z: state.vz * step };
      // He is the only kinematic body: the dog passes through his legs, as if he stepped over it,
      // instead of being shoved aside when he walks into it.
      controller.computeColliderMovement(collider, desired, physics.RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC);
      const moved = controller.computedMovement();
      const p = body.translation();
      const next = { x: p.x + moved.x, y: p.y + moved.y, z: p.z + moved.z };
      body.setNextKinematicTranslation(next);
      if (moved.y < desired.y - 1e-4 && state.vy > 0) state.vy = 0;
      if (Math.abs(moved.x) < Math.abs(desired.x) * 0.5) state.vx *= 0.5;
      if (Math.abs(moved.z) < Math.abs(desired.z) * 0.5) state.vz *= 0.5;
      const world = physics.toWorld(next);
      state.distance += Math.hypot(world.x - state.x, world.z - state.z);
      state.x = world.x;
      state.y = next.y - DOG.radius;
      state.z = world.z;
      // Never sink through the ground where a collider is missing.
      const ground = groundAt(state.x, state.z);
      if (state.y < ground - 0.5) {
        land(ground);
        placeBody();
      } else if (controller.computedGrounded() && state.vy <= 0) land(state.y);
      else {
        state.grounded = false;
        if (state.mode === 'ground') state.mode = 'air';
      }
    },
    rebase() {
      placeBody();
    },
  };

  function land(y) {
    hopping = false;
    state.y = y;
    state.vy = 0;
    state.grounded = true;
    if (state.mode === 'air') state.mode = 'ground';
  }

  return {
    state,

    attachPhysics(world) {
      physics = world;
      const { RAPIER } = world;
      const p = world.toPhysics(state.x, state.y + DOG.radius, state.z);
      body = world.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z));
      collider = world.world.createCollider(RAPIER.ColliderDesc.ball(DOG.radius).setFriction(0), body);
      // Disabled colliders are invisible to everything else but still move with the character controller.
      collider.setEnabled(false);
      controller = world.world.createCharacterController(0.02);
      controller.setSlideEnabled(true);
      controller.enableAutostep(0.3, 0.15, false);
      controller.setMaxSlopeClimbAngle(55 * Math.PI / 180);
      controller.setMinSlopeSlideAngle(60 * Math.PI / 180);
      controller.enableSnapToGround(0.3);
      world.addActor(actor);
    },

    // `owner` is the survivor's state.
    update(delta, owner) {
      state.distance = 0;
      // The first frame can take no time at all; velocities below divide by it.
      if (!(delta > 0)) return;
      if (state.mode === 'car') return;
      if (state.mode === 'board') {
        boarding.time = Math.min(1, boarding.time + delta / DOG.boardSeconds);
        const t = boarding.time;
        const { from } = boarding;
        const door = boarding.door();
        Object.assign(previous, { x: state.x, y: state.y, z: state.z });
        state.x = from.x + (door.x - from.x) * t;
        state.z = from.z + (door.z - from.z) * t;
        state.y = from.y + (door.y - from.y) * t + 0.9 * Math.sin(Math.PI * t);
        state.vy = (state.y - previous.y) / delta;
        state.yaw = dampAngle(state.yaw, Math.atan2(from.x - door.x, from.z - door.z), 0.08, delta);
        if (t >= 1) {
          state.mode = 'car';
          boarding = null;
        }
        return;
      }
      if (owner.mode === 'fly') {
        if (state.mode !== 'fly') {
          state.mode = 'fly';
          setActivity('stand');
          state.following = false;
        }
        flyAlongside(delta, owner);
        return;
      }
      if (state.mode === 'fly') {
        // He stopped flying: drop to the ground with him.
        state.mode = 'air';
        state.grounded = false;
        state.vy = Math.min(0, state.vy);
        Object.assign(previous, { x: state.x, y: state.y, z: state.z });
        placeBody();
      }

      const dx = owner.x - state.x;
      const dz = owner.z - state.z;
      const reach = Math.hypot(dx, dz);
      // Lost him (far behind a wall, or he landed far away): catch up out of sight.
      if (reach > DOG.lostDistance || (state.following && Math.abs(owner.y - state.y) > 25)) {
        catchUp(owner);
        return;
      }
      // Blocked: it moves much slower than it is trying to, against a wall or up a ledge it cannot take.
      const trying = Math.hypot(wish.x, wish.z);
      const blocked = state.following && state.grounded && trying > 1 && Math.hypot(state.vx, state.vz) < trying * 0.35;
      stuckTime = blocked ? stuckTime + delta : 0;
      if (stuckTime > 4 && reach > 6) {
        catchUp(owner);
        return;
      }
      if (stuckTime > 1.5 && reach <= 6) {
        // He is close but out of reach, say up on a roof: wait here until he moves on.
        state.following = false;
        stuckTime = 0;
        gaveUpAt = { x: owner.x, z: owner.z };
      }
      if (gaveUpAt && Math.hypot(owner.x - gaveUpAt.x, owner.z - gaveUpAt.z) > 2.5) gaveUpAt = null;

      const ownerSpeed = Math.hypot(owner.vx, owner.vz);
      const resting = ['sit', 'lie', 'lick', 'scratch'].includes(state.activity);
      if (!state.following && !gaveUpAt && reach > DOG.startFollow) state.following = true;
      else if (state.following && reach < DOG.stopFollow && ownerSpeed < 1) state.following = false;
      // Getting up from sitting or lying takes a moment before it sets off.
      if (state.following && resting) setActivity('rise');

      if (state.following && state.activity !== 'rise') {
        // Faster the further behind it is, and at least as fast as he moves.
        const speed = clamp((reach - DOG.stopFollow) * 1.6 + ownerSpeed * 0.9, DOG.walkSpeed * 0.7, DOG.gallopSpeed);
        wish.x = dx / reach * speed;
        wish.z = dz / reach * speed;
        state.yaw = dampAngle(state.yaw, Math.atan2(-dx, -dz), 0.12, delta);
        state.idleTime = 0;
        state.activityTime = 0;
        nextActivity = 2 + rand() * 3;
      } else {
        wish.x = wish.z = 0;
        if (state.grounded || !physics || state.activity === 'rise') idle(delta);
        // Turn to face him while standing; sitting and lying dogs only turn their heads.
        const facing = wrap(Math.atan2(-dx, -dz) - state.yaw);
        if (state.activity === 'stand' && Math.abs(facing) > 0.9) {
          state.yaw = dampAngle(state.yaw, Math.atan2(-dx, -dz), 0.3, delta);
        }
      }
      lookAt(owner, owner.mode === 'ground' ? 1.65 : 1.2);

      if (!physics) {
        // No physics yet: follow the terrain directly.
        Object.assign(previous, { x: state.x, y: state.y, z: state.z });
        state.vx = damp(state.vx, wish.x, 0.12, delta);
        state.vz = damp(state.vz, wish.z, 0.12, delta);
        state.x += state.vx * delta;
        state.z += state.vz * delta;
        state.distance = Math.hypot(state.vx, state.vz) * delta;
        state.vy -= DOG.gravity * delta;
        state.y += state.vy * delta;
        const ground = groundAt(state.x, state.z);
        if (state.y <= ground) land(ground);
        else state.grounded = false;
      }
    },

    // Leap through the open door; `door()` gives its world position as the car moves.
    enterCar(door) {
      const target = door();
      if (state.mode === 'car') return;
      collider?.setEnabled(false);
      const far = Math.hypot(target.x - state.x, target.z - state.z) > 14 || state.mode === 'fly';
      if (far) {
        state.mode = 'car';
        return;
      }
      state.mode = 'board';
      setActivity('stand');
      state.following = false;
      boarding = { from: { x: state.x, y: state.y, z: state.z }, door, time: 0 };
    },

    rejoin(owner, platformHeight) {
      boarding = null;
      wish.x = wish.z = 0;
      state.yaw = owner.yaw;
      setActivity('stand');
      catchUp(owner, platformHeight);
    },

    // Hop out of the door at `from` and land at `to` (world positions, feet).
    exitCar(from, to) {
      const t = DOG.exitSeconds;
      Object.assign(state, {
        x: from.x, y: from.y, z: from.z,
        vx: (to.x - from.x) / t, vz: (to.z - from.z) / t,
        vy: (to.y - from.y) / t + 0.5 * DOG.gravity * t,
        mode: 'air', grounded: false, following: false,
      });
      state.yaw = Math.atan2(from.x - to.x, from.z - to.z);
      wish.x = wish.z = 0;
      hopping = true;
      setActivity('stand');
      Object.assign(previous, { x: from.x, y: from.y, z: from.z });
      placeBody();
    },

    render(alpha) {
      const t = physical() && physics ? alpha : 1;
      blended.x = previous.x + (state.x - previous.x) * t;
      blended.y = previous.y + (state.y - previous.y) * t;
      blended.z = previous.z + (state.z - previous.z) * t;
      return blended;
    },

    // What the animator needs this frame.
    animation() {
      const speed = Math.hypot(state.vx, state.vz);
      const { mode, activity } = state;
      const base = { speed, distance: state.distance, vertical: state.vy, look: state.look, base: state.base };
      if (mode === 'fly') return { ...base, mode: speed + Math.abs(state.vy) > 3 ? 'fly' : 'hover', speed: Math.hypot(speed, state.vy) };
      if (mode === 'board' || (mode === 'air' && (hopping || Math.abs(state.vy) > 1.5))) return { ...base, mode: 'air' };
      if (speed > 0.3) return { ...base, mode: speed > 5.5 ? 'gallop' : speed > 2.4 ? 'trot' : 'walk' };
      return { ...base, mode: activity === 'rise' ? 'stand' : activity };
    },
  };
}
