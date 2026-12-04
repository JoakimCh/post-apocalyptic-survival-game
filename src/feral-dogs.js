// Feral dogs: the first enemies. Packs of two to four live in dens out in the open desert, away
// from roads and towns. By day they rest at the den; at dusk and through the night they roam
// around it. Plain logic (no three.js), tested in Node (test/feral-dogs.test.js); the bodies
// and their animation are in src/feral-dog-view.js.
//
// A pack that notices him (closer when he runs, much further when he shoots) stalks: the dogs
// circle him, growling, and close in. Then one at a time a dog charges, lunges and bites, and
// backs off again. Shots and losses scare them: a hit dog flinches and yelps, a badly hurt one
// limps away, and when the pack has had enough it runs. In the car or up in the air he is out of
// reach: they circle and give up. Run them over and they die.
//
// Dens are seeded by place, like wreck loot. A pack he has killed stays gone for a while.

export const FERAL = {
  cell: 360,
  denChance: 0.42,
  // Packs exist only while he is this close to their den.
  spawnDistance: 240,
  despawnDistance: 330,
  // Seeing him on foot (further when he runs or at night), and hearing a shot.
  notice: 30,
  hearShot: 150,
  // How far they follow him from the den before giving up.
  leash: 170,
  walkSpeed: 1.6,
  trotSpeed: 4.3,
  gallopSpeed: 9.8,
  circle: 10,
  closeCircle: 6.5,
  lungeReach: 2.6,
  lungeSeconds: 0.5,
  biteReach: 1.25,
  bite: [7, 14],
  health: 60,
  // Damage from each gun; a head shot does more.
  damage: { pistol: 34, rifle: 80 },
  headShot: 1.8,
  respawnSeconds: 1200,
};

const TAU = Math.PI * 2;
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// A small seeded generator (mulberry32) from a string, as for wreck loot.
function generator(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The den in a cell, or null. `site(x, z)` says what is there: { city, roadDistance, submerged }.
export function denAt(cx, cz, seed, site) {
  const random = generator(`${seed}:den:${cx}:${cz}`);
  if (random() > FERAL.denChance) return null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const x = (cx + 0.15 + random() * 0.7) * FERAL.cell;
    const z = (cz + 0.15 + random() * 0.7) * FERAL.cell;
    const here = site(x, z);
    if (here.city || here.submerged || here.roadDistance < 70) continue;
    const roll = random();
    const size = roll < 0.35 ? 2 : roll < 0.75 ? 3 : 4;
    return {
      id: `${cx}:${cz}`, x, z, size,
      coats: Array.from({ length: size }, () => Math.floor(random() * 4)),
      scales: Array.from({ length: size }, () => 0.9 + random() * 0.22),
      courage: 1.3 + random() * 0.9,
    };
  }
  return null;
}

// Where a ray (origin, unit direction) first meets a capsule from a to b with radius r, or null.
function rayCapsule(o, d, a, b, r) {
  // Closest approach between the ray and the segment, by sampling the segment finely enough for
  // a capsule this small; then the entry point on the sphere at that spot.
  let best = null;
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const c = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const oc = [c[0] - o[0], c[1] - o[1], c[2] - o[2]];
    const along = oc[0] * d[0] + oc[1] * d[1] + oc[2] * d[2];
    if (along < 0) continue;
    const miss2 = oc[0] ** 2 + oc[1] ** 2 + oc[2] ** 2 - along * along;
    if (miss2 > r * r) continue;
    const distance = along - Math.sqrt(r * r - miss2);
    if (!best || distance < best) best = distance;
  }
  return best;
}

// `probe(x, y, z, dx, dz, distance)` (optional) says whether something solid (a rock, a wreck,
// a wall) stands within `distance` along the unit direction (dx, dz) at knee height.
export function createFeralDogs({ seed, groundAt, site, probe = null, random = Math.random }) {
  const packs = new Map();
  const cleared = new Map();
  // Each cell's den (or null), worked out once.
  const dens = new Map();
  const events = [];
  let clock = 0;
  let nextDog = 1;

  const emit = (type, dog, extra = {}) => events.push({ type, x: dog.x, y: dog.y + 0.5, z: dog.z, dog, ...extra });

  function spawn(den) {
    const dogs = [];
    const gone = cleared.get(den.id);
    const dead = gone && clock - gone.at < FERAL.respawnSeconds ? gone.dead : 0;
    for (let i = 0; i < den.size - dead; i++) {
      const angle = i / den.size * TAU + 0.4;
      const x = den.x + Math.cos(angle) * 2.5;
      const z = den.z + Math.sin(angle) * 2.5;
      dogs.push({
        id: nextDog++, x, y: groundAt(x, z), z, yaw: angle, vx: 0, vz: 0, speed: 0, distance: 0, hop: 0,
        health: FERAL.health, state: 'rest', time: random() * 3, action: 0, slot: i,
        coat: den.coats[i], scale: den.scales[i], hostile: 0, limp: 0, lieDown: random() < 0.7,
        lastGrowl: -99, deadAt: 0, wounds: [], sinceHit: 99,
      });
    }
    return {
      den, dogs, mode: 'rest', fear: 0, attackAt: 0, turn: random() * TAU, stalkTime: 0, lostTime: 0,
      roam: { x: den.x, z: den.z, at: 0 }, calmUntil: 0, alive: dogs.length,
    };
  }

  // Keeps the packs whose dens are near him, and lets the far ones go (remembering the dead).
  function stream(px, pz) {
    const cx = Math.floor(px / FERAL.cell);
    const cz = Math.floor(pz / FERAL.cell);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const id = `${cx + dx}:${cz + dz}`;
        if (packs.has(id)) continue;
        if (!dens.has(id)) dens.set(id, denAt(cx + dx, cz + dz, seed, site));
        const den = dens.get(id);
        if (den && Math.hypot(den.x - px, den.z - pz) < FERAL.spawnDistance) packs.set(id, spawn(den));
      }
    }
    for (const [id, pack] of packs) {
      const near = pack.dogs.some(dog => Math.hypot(dog.x - px, dog.z - pz) < FERAL.despawnDistance);
      if (near || Math.hypot(pack.den.x - px, pack.den.z - pz) < FERAL.despawnDistance) continue;
      remember(pack);
      packs.delete(id);
    }
  }
  function remember(pack) {
    const dead = pack.den.size - pack.alive;
    if (dead > 0) cleared.set(pack.den.id, { dead, at: clock });
  }

  // Steers a dog towards a point at a speed, turning smoothly, and follows the ground.
  function move(dog, delta, tx, tz, speed, face = null) {
    const dx = tx - dog.x;
    const dz = tz - dog.z;
    const far = Math.hypot(dx, dz);
    let want = far < 0.3 ? 0 : Math.min(speed, far * 2.5);
    const k = 1 - Math.exp(-delta / 0.25);
    let ux = far > 0.05 ? dx / far : 0;
    let uz = far > 0.05 ? dz / far : 0;
    // Something in the way: go round it to one side for a moment.
    if (probe && want > 0.5) {
      if (clock >= (dog.probeAt ?? 0)) {
        dog.probeAt = clock + 0.1;
        const reach = 0.7 + want * 0.3;
        if (probe(dog.x, dog.y + 0.35, dog.z, ux, uz, reach)) {
          const turns = random() < 0.5 ? [1.2, -1.2] : [-1.2, 1.2];
          const free = turns.find(turn => !probe(dog.x, dog.y + 0.35, dog.z,
            ux * Math.cos(turn) - uz * Math.sin(turn), ux * Math.sin(turn) + uz * Math.cos(turn), reach));
          dog.detour = { turn: free ?? turns[0] * 2, until: clock + 0.8 };
        }
      }
      if (dog.detour && clock < dog.detour.until) {
        const { turn } = dog.detour;
        [ux, uz] = [ux * Math.cos(turn) - uz * Math.sin(turn), ux * Math.sin(turn) + uz * Math.cos(turn)];
      }
    }
    // They will not go into deep water: a swimmer is out of their reach, and they wait on the bank.
    if (want > 0.3 && clock >= (dog.wetAt ?? 0)) {
      dog.wetAt = clock + 0.2;
      const ahead = site(dog.x + ux * 1.5, dog.z + uz * 1.5);
      dog.bank = ahead.waterLevel != null && ahead.waterLevel - ahead.height > 0.45;
    }
    if (dog.bank && want > 0.3) want = 0;
    const heading = far > 0.05 ? Math.atan2(-ux, -uz) : dog.yaw;
    const wx = ux * want;
    const wz = uz * want;
    dog.vx += (wx - dog.vx) * k;
    dog.vz += (wz - dog.vz) * k;
    step(dog, delta);
    const target = face ?? (dog.speed > 0.4 ? heading : dog.yaw);
    dog.yaw += wrap(target - dog.yaw) * (1 - Math.exp(-delta / (dog.speed > 6 ? 0.12 : 0.2)));
  }
  function step(dog, delta) {
    dog.x += dog.vx * delta;
    dog.z += dog.vz * delta;
    dog.speed = Math.hypot(dog.vx, dog.vz);
    dog.distance = dog.speed * delta;
    dog.y = groundAt(dog.x, dog.z) + dog.hop;
  }
  const facing = (dog, x, z) => Math.atan2(-(x - dog.x), -(z - dog.z));

  // Living dogs keep a little apart.
  function spread(pack, delta) {
    const { dogs } = pack;
    for (let i = 0; i < dogs.length; i++) {
      for (let j = i + 1; j < dogs.length; j++) {
        const a = dogs[i];
        const b = dogs[j];
        if (a.state === 'dead' || b.state === 'dead') continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.01 && d < 1.1) {
          const push = (1.1 - d) * 0.5 * Math.min(1, delta * 8);
          a.x -= dx / d * push;
          a.z -= dz / d * push;
          b.x += dx / d * push;
          b.z += dz / d * push;
        }
      }
    }
  }

  function startStalk(pack, player) {
    if (pack.mode === 'stalk' || pack.mode === 'flee' || clock < pack.calmUntil) return;
    pack.mode = 'stalk';
    pack.stalkTime = 0;
    pack.lostTime = 0;
    pack.turn = Math.atan2(pack.dogs[0].z - player.z, pack.dogs[0].x - player.x);
    pack.attackAt = clock + 3 + random() * 2.5;
    const leader = pack.dogs.find(dog => dog.state !== 'dead');
    if (leader) growl(leader, true);
    for (const dog of pack.dogs) if (dog.state === 'rest' || dog.state === 'roam') dog.state = 'stalk';
  }
  function growl(dog, force = false) {
    if (!force && clock - dog.lastGrowl < 2.2) return;
    dog.lastGrowl = clock;
    emit('growl', dog);
  }
  function flee(pack, player) {
    if (pack.mode === 'flee') return;
    pack.mode = 'flee';
    for (const dog of pack.dogs) {
      if (dog.state === 'dead') continue;
      dog.state = 'flee';
      const away = Math.atan2(dog.z - player.z, dog.x - player.x) + (random() - 0.5) * 0.8;
      dog.fleeTo = { x: player.x + Math.cos(away) * 110, z: player.z + Math.sin(away) * 110 };
    }
  }
  function settle(pack, calmSeconds) {
    pack.mode = 'roam';
    pack.fear = 0;
    pack.calmUntil = clock + calmSeconds;
    for (const dog of pack.dogs) {
      if (dog.state !== 'dead') {
        dog.state = 'roam';
        dog.hostile = 0;
      }
    }
  }

  function updatePack(pack, delta, player, night) {
    const living = pack.dogs.filter(dog => dog.state !== 'dead');
    pack.fear = Math.max(0, pack.fear - delta * 0.05);
    if (!living.length) return;
    const nearest = living.reduce((best, dog) => {
      const d = Math.hypot(dog.x - player.x, dog.z - player.z);
      return d < best.d ? { dog, d } : best;
    }, { dog: null, d: Infinity });

    if (pack.mode === 'rest' || pack.mode === 'roam') {
      const sight = FERAL.notice * (night ? 1.35 : 1) * (player.running ? 1.6 : 1) * (player.exposed ? 1 : 0.5);
      if (nearest.d < sight && clock >= pack.calmUntil && player.onGround) startStalk(pack, player);
    }
    // Out roaming from dusk; back to rest at the den by day.
    if (pack.mode === 'rest' && night) {
      pack.mode = 'roam';
      for (const dog of living) dog.state = 'roam';
    }
    if (pack.mode === 'roam' && !night && Math.hypot(living[0].x - pack.den.x, living[0].z - pack.den.z) < 8) {
      pack.mode = 'rest';
      for (const dog of living) dog.state = 'rest';
    }
    if (pack.mode === 'roam' && !night && clock - pack.roam.at > 2) pack.roam = { x: pack.den.x, z: pack.den.z, at: clock };
    if (pack.mode === 'stalk') {
      pack.stalkTime += delta;
      // Too far from home, or he got away: they give up.
      const fromDen = Math.hypot(player.x - pack.den.x, player.z - pack.den.z);
      pack.lostTime = player.exposed ? Math.max(0, pack.lostTime - delta) : pack.lostTime + delta;
      if (fromDen > FERAL.leash || pack.lostTime > 18 || nearest.d > 70) settle(pack, 40);
      else if (pack.fear >= pack.den.courage) flee(pack, player);
    }
    if (pack.mode === 'flee' && living.every(dog => dog.state !== 'flee')) settle(pack, 150);
    // Out of the fight and calm again, a hurt dog rejoins the pack's wandering.
    if (pack.mode !== 'stalk' && pack.mode !== 'flee') for (const dog of living) if (dog.state === 'gone') dog.state = 'roam';

    // One dog at a time charges (two in a big pack, now and then), more boldly at a hurt man.
    if (pack.mode === 'stalk' && player.exposed && clock >= pack.attackAt &&
        !living.some(dog => dog.state === 'charge' || dog.state === 'lunge')) {
      const ready = living.filter(dog => dog.state === 'stalk' && dog.limp < 0.5)
        .sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z));
      const count = ready.length >= 3 && random() < 0.3 ? 2 : 1;
      for (const dog of ready.slice(0, count)) {
        dog.state = 'charge';
        dog.action = 0;
        emit('snarl', dog);
      }
      const bold = player.health < 40 ? 0.6 : 1;
      pack.attackAt = clock + (2.6 + random() * 2.8) * bold;
    }

    pack.turn += delta * 0.18;
    const ring = Math.max(FERAL.closeCircle, FERAL.circle - pack.stalkTime * 0.25);
    living.forEach((dog, i) => updateDog(pack, dog, i, living.length, delta, player, ring));
    spread(pack, delta);
  }

  function updateDog(pack, dog, index, count, delta, player, ring) {
    dog.time += delta;
    dog.action += delta;
    const toPlayer = Math.hypot(player.x - dog.x, player.z - dog.z);
    const hostile = pack.mode === 'stalk' && dog.state !== 'flee' && dog.state !== 'retreatHurt';
    dog.hostile += ((hostile ? 1 : 0) - dog.hostile) * (1 - Math.exp(-delta / 0.4));
    dog.hop = 0;

    switch (dog.state) {
      case 'rest': {
        // Lying or standing about the den, now and then shifting.
        const angle = dog.slot / pack.den.size * TAU + 0.4;
        move(dog, delta, pack.den.x + Math.cos(angle) * 2.5, pack.den.z + Math.sin(angle) * 2.5, FERAL.walkSpeed);
        if (random() < delta * 0.03) dog.lieDown = !dog.lieDown;
        break;
      }
      case 'roam': {
        // The pack drifts between points around the den; each dog trails the first.
        if (index === 0) {
          if (Math.hypot(pack.roam.x - dog.x, pack.roam.z - dog.z) < 2 || clock - pack.roam.at > 40) {
            const angle = random() * TAU;
            const reach = 15 + random() * 45;
            pack.roam = { x: pack.den.x + Math.cos(angle) * reach, z: pack.den.z + Math.sin(angle) * reach, at: clock };
          }
          move(dog, delta, pack.roam.x, pack.roam.z, FERAL.walkSpeed * 1.1);
        } else {
          const lead = pack.dogs.find(other => other.state !== 'dead');
          const side = index % 2 ? 1 : -1;
          const back = 1.6 * Math.ceil(index / 2);
          const tx = lead.x + Math.sin(lead.yaw) * back + Math.cos(lead.yaw) * side * 0.9;
          const tz = lead.z + Math.cos(lead.yaw) * back - Math.sin(lead.yaw) * side * 0.9;
          const gap = Math.hypot(tx - dog.x, tz - dog.z);
          move(dog, delta, tx, tz, gap > 4 ? FERAL.trotSpeed : FERAL.walkSpeed * 1.2);
        }
        break;
      }
      case 'stalk': {
        // A place on a ring round him, the ring turning slowly and drawing in.
        const angle = pack.turn + index / count * TAU;
        const r = ring + Math.sin(dog.time * 0.7 + index) * 1.2;
        const tx = player.x + Math.cos(angle) * r;
        const tz = player.z + Math.sin(angle) * r;
        const gap = Math.hypot(tx - dog.x, tz - dog.z);
        const speed = (gap > 6 ? FERAL.trotSpeed : FERAL.walkSpeed) * (1 - 0.5 * dog.limp);
        move(dog, delta, tx, tz, speed, gap < 3 ? facing(dog, player.x, player.z) : null);
        if (toPlayer < 16 && random() < delta * 0.35) growl(dog);
        break;
      }
      case 'charge': {
        // Straight at him, leading a little where he is going.
        const lead = Math.min(0.5, toPlayer / FERAL.gallopSpeed);
        move(dog, delta, player.x + player.vx * lead, player.z + player.vz * lead, FERAL.gallopSpeed);
        if (toPlayer < FERAL.lungeReach) {
          dog.state = 'lunge';
          dog.action = 0;
          const d = Math.max(0.01, toPlayer);
          dog.lungeFrom = { x: dog.x, z: dog.z };
          // The leap carries it to where he stood, and a little past.
          dog.lungeTo = { x: player.x + (player.x - dog.x) / d * 0.5, z: player.z + (player.z - dog.z) / d * 0.5 };
          dog.bit = false;
          emit('lunge', dog);
        } else if (dog.action > 6 || !player.exposed) {
          dog.state = 'stalk';
        }
        break;
      }
      case 'lunge': {
        const t = Math.min(1, dog.action / FERAL.lungeSeconds);
        const { lungeFrom: a, lungeTo: b } = dog;
        const nx = a.x + (b.x - a.x) * t;
        const nz = a.z + (b.z - a.z) * t;
        dog.vx = (nx - dog.x) / Math.max(delta, 1e-3);
        dog.vz = (nz - dog.z) / Math.max(delta, 1e-3);
        dog.hop = Math.sin(t * Math.PI) * 0.35;
        step(dog, delta);
        dog.yaw = facing(dog, b.x, b.z) || dog.yaw;
        // The jaws close at the top of the leap: a bite if he is still there.
        if (!dog.bit && t > 0.55) {
          dog.bit = true;
          if (player.exposed && toPlayer < FERAL.biteReach) {
            const [lo, hi] = FERAL.bite;
            emit('bite', dog, { damage: Math.round(lo + random() * (hi - lo)), wound: random() < 0.45 });
          } else emit('miss', dog);
        }
        if (t >= 1) {
          dog.state = dog.bit && toPlayer < FERAL.biteReach + 0.3 && player.exposed && random() < 0.35 ? 'hold' : 'retreat';
          dog.action = 0;
        }
        break;
      }
      case 'hold': {
        // Jaws locked on for a moment, shaking.
        dog.vx = dog.vz = 0;
        step(dog, delta);
        dog.yaw += wrap(facing(dog, player.x, player.z) - dog.yaw) * Math.min(1, delta * 10);
        if (dog.action > 0.55 || toPlayer > 1.8 || !player.exposed) {
          if (dog.action > 0.3 && toPlayer < 1.8 && player.exposed) emit('bite', dog, { damage: 5, wound: true });
          dog.state = 'retreat';
          dog.action = 0;
        }
        break;
      }
      case 'retreat': {
        // Back off out of reach, then take up the circle again.
        const away = Math.atan2(dog.z - player.z, dog.x - player.x);
        move(dog, delta, player.x + Math.cos(away) * 9, player.z + Math.sin(away) * 9, FERAL.gallopSpeed * 0.8);
        if (dog.action > 1.3 || toPlayer > 8) dog.state = pack.mode === 'stalk' ? 'stalk' : 'roam';
        break;
      }
      case 'flinch': {
        dog.vx *= Math.exp(-delta * 6);
        dog.vz *= Math.exp(-delta * 6);
        step(dog, delta);
        if (dog.action > 0.4) {
          dog.state = dog.limp > 0.5 ? 'retreatHurt' : pack.mode === 'flee' ? 'flee' : 'retreat';
          if (dog.state === 'retreatHurt') {
            const away = Math.atan2(dog.z - player.z, dog.x - player.x);
            dog.fleeTo = { x: player.x + Math.cos(away) * 90, z: player.z + Math.sin(away) * 90 };
            emit('whimper', dog);
          }
          dog.action = 0;
        }
        break;
      }
      case 'flee':
      case 'retreatHurt': {
        move(dog, delta, dog.fleeTo.x, dog.fleeTo.z, FERAL.gallopSpeed * (1 - 0.55 * dog.limp));
        // Far enough: it slinks about out there (a hurt dog does not come back).
        if (Math.hypot(dog.fleeTo.x - dog.x, dog.fleeTo.z - dog.z) < 4 || toPlayer > 100) {
          dog.state = 'gone';
          dog.fleeTo = null;
        } else if (dog.state === 'retreatHurt' && random() < delta * 0.25) emit('whimper', dog);
        break;
      }
      case 'gone': {
        dog.vx *= Math.exp(-delta * 3);
        dog.vz *= Math.exp(-delta * 3);
        step(dog, delta);
        break;
      }
    }
  }

  // Shot or run over. `wound`: { part: 'head' | 'body' | 'legs', side: 1 (right) | -1 }.
  function damage(dog, amount, push, wound = null) {
    const pack = [...packs.values()].find(p => p.dogs.includes(dog));
    if (!pack || dog.state === 'dead') return;
    dog.health -= amount;
    dog.sinceHit = 0;
    if (wound && dog.wounds.length < 3) dog.wounds.push(wound);
    if (push) {
      dog.vx += push.x;
      dog.vz += push.z;
    }
    if (dog.health <= 0) {
      dog.state = 'dead';
      dog.deadAt = clock;
      dog.action = 0;
      dog.hostile = 0;
      dog.hop = 0;
      pack.alive -= 1;
      pack.fear += 1.0;
      emit('death', dog);
    } else {
      dog.state = 'flinch';
      dog.action = 0;
      dog.limp = Math.max(dog.limp, dog.health < FERAL.health * 0.45 ? 1 : 0);
      pack.fear += 0.5;
      emit('yelp', dog);
    }
    if (pack.mode === 'rest' || pack.mode === 'roam') {
      // Shot from afar: most packs run, a bold one comes for him.
      pack.fear += 0.3;
    }
  }

  return {
    // Every dog, for drawing: id, x, y, z, yaw, state, speed, distance, hostile, limp, coat, scale.
    get dogs() {
      return [...packs.values()].flatMap(pack => pack.dogs);
    },
    get packs() {
      return [...packs.values()];
    },
    // `player`: { x, y, z, vx, vz, running, exposed (on foot, within reach), onGround, health }.
    // `night`: dusk to dawn. Returns events since the last call: growl, snarl, lunge, bite
    // (damage, wound), miss, yelp, whimper, death.
    update(delta, player, night = false) {
      clock += delta;
      events.length = 0;
      stream(player.x, player.z);
      for (const pack of packs.values()) {
        for (const dog of pack.dogs) dog.sinceHit += delta;
        updatePack(pack, delta, player, night);
        for (const dog of pack.dogs) {
          if (dog.state !== 'dead') continue;
          dog.action += delta;
          dog.vx *= Math.exp(-delta * 5);
          dog.vz *= Math.exp(-delta * 5);
          step(dog, delta);
        }
      }
      return events.slice();
    },
    // A gunshot he fired at (x, z): packs that hear it come to see, or scare off.
    shotFired(x, z) {
      for (const pack of packs.values()) {
        const d = Math.min(...pack.dogs.map(dog => Math.hypot(dog.x - x, dog.z - z)));
        if (d > FERAL.hearShot) continue;
        if (pack.mode === 'stalk') pack.fear += 0.12;
        else if (pack.mode !== 'flee' && clock >= pack.calmUntil) startStalk(pack, { x, z });
      }
    },
    // The first living dog a shot from `origin` along unit `direction` hits within `range`.
    // Returns { dog, distance, head } or null.
    raycast(origin, direction, range) {
      let best = null;
      for (const dog of this.dogs) {
        if (dog.state === 'dead') continue;
        if (Math.hypot(dog.x - origin[0], dog.z - origin[2]) > range + 2) continue;
        const s = dog.scale;
        const sin = Math.sin(dog.yaw);
        const cos = Math.cos(dog.yaw);
        // Local (x right, z back) to world, as the model faces -Z.
        const at = (lx, ly, lz) => [dog.x + lx * cos + lz * sin, dog.y + ly * s, dog.z - lx * sin + lz * cos];
        const body = rayCapsule(origin, direction, at(0, 0.5, -0.2 * s), at(0, 0.52, 0.32 * s), 0.16 * s);
        const head = rayCapsule(origin, direction, at(0, 0.74, -0.4 * s), at(0, 0.73, -0.55 * s), 0.09 * s);
        const legs = rayCapsule(origin, direction, at(0, 0.15, -0.2 * s), at(0, 0.15, 0.27 * s), 0.12 * s);
        for (const [distance, part] of [[head, 'head'], [body, 'body'], [legs, 'legs']]) {
          if (distance !== null && distance <= range && (!best || distance < best.distance)) best = { dog, distance, part, head: part === 'head' };
        }
      }
      return best;
    },
    // A bullet hit: `kind` is the gun, `direction` the shot's unit direction.
    shoot(hit, kind, direction) {
      const amount = FERAL.damage[kind] * (hit.head ? FERAL.headShot : 1);
      // The bullet goes in on the side facing him.
      const { dog } = hit;
      const right = direction[0] * Math.cos(dog.yaw) - direction[2] * Math.sin(dog.yaw);
      damage(dog, amount, { x: direction[0] * 2.5, z: direction[2] * 2.5 }, { part: hit.part ?? 'body', side: right > 0 ? -1 : 1 });
    },
    // The car at speed runs dogs down: { x, z, speed (m/s), yaw }.
    car(car) {
      if (Math.abs(car.speed) < 5) return;
      for (const dog of this.dogs) {
        if (dog.state === 'dead') continue;
        // In the car's frame: 1 m to each side, 2.3 m ahead and behind.
        const dx = dog.x - car.x;
        const dz = dog.z - car.z;
        const along = -dx * Math.sin(car.yaw) - dz * Math.cos(car.yaw);
        const across = dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw);
        if (Math.abs(across) < 1.15 && Math.abs(along) < 2.4) {
          damage(dog, FERAL.health * 2, { x: -Math.sin(car.yaw) * car.speed * 0.6, z: -Math.cos(car.yaw) * car.speed * 0.6 },
            { part: 'body', side: across > 0 ? -1 : 1 });
        }
      }
    },
    // He passed out: whatever was attacking loses interest.
    scatter(player) {
      for (const pack of packs.values()) if (pack.mode === 'stalk') flee(pack, player);
    },
    // The nearest hostile dog within `range` of (x, z), for his own dog to growl at.
    threat(x, z, range) {
      let best = null;
      for (const dog of this.dogs) {
        if (dog.state === 'dead' || dog.hostile < 0.5) continue;
        const d = Math.hypot(dog.x - x, dog.z - z);
        if (d < range && (!best || d < best.d)) best = { dog, d };
      }
      return best?.dog ?? null;
    },
    // How fast a dog bleeds onto the ground, in drops a second: a fresh wound drips, slowing over
    // 25 s; a badly hurt dog keeps dripping. The dead bleed into a pool instead.
    bleeding(dog) {
      if (dog.state === 'dead') return 0;
      const fresh = dog.sinceHit < 25 ? 3 * (1 - dog.sinceHit / 25) ** 1.5 : 0;
      return dog.limp > 0 ? Math.max(fresh, 1.2) : fresh;
    },
    // How the body should move this frame (for src/dog-animation.js).
    animation(dog) {
      const base = { speed: dog.speed, distance: dog.distance, hostile: dog.hostile, limp: dog.limp };
      switch (dog.state) {
        case 'dead': return { ...base, mode: 'dead', progress: Math.min(1, dog.action / 0.5), hostile: 0 };
        case 'lunge': return { ...base, mode: 'lunge', progress: Math.min(1, dog.action / FERAL.lungeSeconds) };
        case 'hold': return { ...base, mode: 'bite' };
        case 'flinch': return { ...base, mode: 'flinch', progress: Math.min(1, dog.action / 0.4) };
        case 'rest': if (dog.speed < 0.3) return { ...base, mode: dog.lieDown ? 'lie' : 'stand' };
      }
      const mode = dog.speed < 0.3 ? 'stand' : dog.speed < 2.6 ? 'walk' : dog.speed < 6.5 ? 'trot' : 'gallop';
      return { ...base, mode };
    },
  };
}
