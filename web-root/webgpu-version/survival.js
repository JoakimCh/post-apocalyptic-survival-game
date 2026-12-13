import { createFeralDogs } from '../shared/feral-dogs.js?v=roadside-28';
import { createHealth, TREATMENTS } from '../shared/health.js?v=roadside-28';
import { hasSupply, saveInventory, useSupply } from '../shared/inventory.js?v=roadside-28';
import { terrainAt } from '../shared/terrain.js?v=roadside-28';
import { dogRecords, FERAL_COATS } from './figures.js?v=native-112-handling';

// Feral dogs and his health in the native build, as in the original: the packs' logic
// (shared/feral-dogs.js) and his health (shared/health.js) are the original's own. Bites hurt
// and open wounds that bleed until bandaged (H, or the Heal button); at 0 he passes out and comes
// to badly hurt. Shots hit dogs (`raycast`/`shoot`, called by shooting.js), the car runs them
// down. The dogs are drawn as box figures like his own dog, in the feral coats.

const BLOOD = [0.25, 0.02, 0.015];

export function createSurvival({ seed, saveId = seed, world, stream, gear, sounds, effects, hint }) {
  const inventory = gear.inventory;
  const health = createHealth(inventory.condition);
  inventory.condition = health;
  let lastGround = 0;
  const ferals = createFeralDogs({
    seed,
    groundAt: (x, z) => {
      const ground = stream.heightAt(x, z);
      if (ground !== null) lastGround = ground;
      return ground ?? lastGround;
    },
    site: (x, z) => terrainAt(x, z, seed, world),
    // Rocks, wrecks and walls at knee height, where structures are loaded.
    probe: (x, y, z, dx, dz, distance) => !stream.pathClear(x, y, z, x + dx * distance, y, z + dz * distance, 0.05),
  });
  let treatment = null;
  let knockedOut = null;
  let flash = 0;
  let warned = false;
  let saved = 0;
  const save = () => {
    saveInventory(saveId, inventory);
    saved = performance.now();
  };

  function hurt(damage, { wound = false, bite = false } = {}) {
    const bleeding = health.state.bleeding;
    const result = health.hurt(damage, { wound });
    if (!bite) sounds.play('thud', null, { level: Math.min(1.3, 0.6 + damage / 60) });
    flash = Math.max(flash, Math.min(1, 0.35 + damage / 25));
    treatment = null;
    if (result === 'out') {
      ferals.scatter(lastPlayer);
      knockedOut = { time: 0 };
    } else if (health.state.bleeding && !bleeding) hint('Bleeding. Bandage it: H, or Heal');
    save();
  }
  function chooseTreatment() {
    const context = gear.context();
    const medkit = hasSupply(inventory, 'medkit', context);
    const bandage = hasSupply(inventory, 'bandage', context);
    if (medkit && (health.state.health <= 40 || !bandage)) return 'medkit';
    return bandage ? 'bandage' : null;
  }
  let lastPlayer = { x: 0, z: 0 };

  return {
    health,
    ferals,
    get knockedOut() { return !!knockedOut; },
    get treating() { return treatment; },
    // H or Heal: a bandage, or a medkit when badly hurt. `onFoot` standing on the ground,
    // `aiming` the gun raised, `running` moving fast.
    heal({ onFoot, aiming, running }) {
      if (treatment || knockedOut) return false;
      if (!onFoot) return hint('Get out of the car first'), false;
      if (!health.needs('bandage')) return hint('Not hurt'), false;
      if (aiming) return hint('Lower the gun first'), false;
      if (running) return hint('Stop running first'), false;
      const kind = chooseTreatment();
      if (!kind) return hint('No bandages or medkit. Search wrecks, or check the trunk'), false;
      treatment = { kind, time: 0 };
      sounds.play('tear');
      sounds.play('tear', null, { delay: TREATMENTS[kind].seconds * 0.45 });
      return true;
    },
    // One frame. `player`: { x, y, z, vx, vz, onFoot, raised (height above the ground) };
    // `car`: { x, z, yaw, speed } while driving, else null; `night` dusk to dawn.
    update(delta, player, car, night, moving) {
      lastPlayer = player;
      if (treatment) {
        treatment.time += delta;
        if (!player.onFoot) treatment = null;
        else if (moving) {
          treatment = null;
          hint('Stopped. The wound still needs seeing to');
        } else if (treatment.time >= TREATMENTS[treatment.kind].seconds) {
          const { kind } = treatment;
          treatment = null;
          if (useSupply(inventory, TREATMENTS[kind].item, gear.context())) {
            const bleeding = health.state.bleeding;
            health.treat(kind);
            save();
            hint(kind === 'medkit' ? 'Medkit used: patched up' : bleeding ? 'Bandaged. The bleeding has stopped' : 'Bandaged');
          }
        }
      }
      if (knockedOut) {
        knockedOut.time += delta;
        if (knockedOut.time > 3.2) {
          knockedOut = null;
          health.wake();
          save();
          hint('You came to. Badly hurt: bandage up, rest in the car');
        }
      } else health.update(delta);
      // Now and then the condition is saved while it changes (bleeding, healing).
      if (performance.now() - saved > 10000 && (health.state.bleeding || health.state.sinceHurt < 60)) save();
      flash = Math.max(0, flash - delta * 1.6);

      if (car) ferals.car(car);
      const feralPlayer = {
        x: player.x, y: player.y, z: player.z, vx: player.vx, vz: player.vz,
        running: Math.hypot(player.vx, player.vz) > 3.6,
        exposed: player.onFoot && !knockedOut && player.raised < 1.4,
        onGround: player.onFoot && !knockedOut && player.raised < 3,
        health: health.state.health,
      };
      for (const event of ferals.update(delta, feralPlayer, night)) {
        if (event.type === 'bite') {
          sounds.play('bite');
          hurt(event.damage, { wound: event.wound, bite: true });
        } else if (event.type === 'miss') sounds.play('bite', event, { level: 0.6 });
        else if (event.type === 'death') {
          sounds.play('yelp', event, { count: 3 + Math.floor(Math.random() * 2) });
          effects.burst(event.x, event.dog.y + 0.3, event.z, { count: 5, color: BLOOD, size: 0.1, alpha: 0.7, life: 0.6, speed: 0.8, rise: 0.2 });
        } else if (event.type !== 'lunge') sounds.play(event.type, event);
        if (event.type === 'growl' && !warned && player.onFoot) {
          warned = true;
          hint('Feral dogs! Draw a gun: 1 or 2');
        }
      }
    },
    // For shooting.js: a shot at (x, z) is heard; the first dog along it within `range`.
    shotFired: (x, z) => ferals.shotFired(x, z),
    raycast: (origin, direction, range) => ferals.raycast(origin, direction, range),
    shoot(hit, kind, direction, at) {
      ferals.shoot(hit, kind, direction);
      effects.burst(...at, { count: 5, color: BLOOD, size: 0.08, alpha: 0.75, life: 0.5, speed: 0.9, rise: 0.3 });
      save();
    },
    // How red the screen's edges are (0-1): a flush when hurt, a steady rim when critical.
    get redness() {
      return Math.max(flash, health.look.vignette * 0.6);
    },
    records(out, eye = lastPlayer, time = 0) {
      for (const dog of ferals.dogs) {
        const range2 = (dog.x - eye.x) ** 2 + (dog.z - eye.z) ** 2;
        if (range2 > 260 ** 2) continue;
        const pose = ferals.animation(dog);
        const lie = pose.mode === 'lie' || pose.mode === 'dead' ? (pose.mode === 'dead' ? pose.progress : 1) : 0;
        // Drawn once its ground has loaded (not floating in an empty sky), on that ground.
        const ground = stream.heightAt(dog.x, dog.z);
        if (ground === null) continue;
        dogRecords(out, {
          x: dog.x, y: ground + (dog.hop ?? 0), z: dog.z, yaw: dog.yaw, scale: dog.scale,
          far: range2 > 55 ** 2, time: time + dog.scale * 13, build: dog.coat % 4,
          phase: dog.distance * Math.PI * 2 / 1.36, stride: Math.min(1, dog.speed / 7),
          hostile: pose.hostile ?? 0, lie, dead: pose.mode === 'dead',
          wag: pose.mode === 'dead' ? 0 : Math.sin(dog.distance * 3) * 0.1,
        }, FERAL_COATS[dog.coat % FERAL_COATS.length], false);
      }
    },
  };
}
