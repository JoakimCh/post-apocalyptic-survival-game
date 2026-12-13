import { slotKey } from './world-library.js?v=native-112-handling';
import { PartyTerrain } from './party-terrain.js?v=native-112-handling';
import { relief } from './world-relief.js?v=native-112-handling';
import { RELIEF_SETTINGS } from '../shared/region-warp.js?v=roadside-28';
import { identity, fingerprint, verify } from './party-identity.js?v=native-112-handling';
import { openLinks } from './peer-link.js?v=native-112-handling';
import { createPartyWorld, MAX_PLAYERS, profile, acceptInput, supplies, transfer } from './party-world.js?v=native-112-handling';
import { ITEMS } from '../shared/inventory.js?v=roadside-28';

const $ = id => document.getElementById(id);
const protocol = 1;
// Preserve existing normal-world saves and proofs. Include non-default relief
// in the signed world identity so guests load the same terrain as the host.
const worldKey = (seed, mountains, free) =>
  (mountains === 'normal' ? String(seed) : seed + '/' + mountains) + (free ? '/free' : '');

export async function startParty(menu, { seed, slotId, stream, railway, view, options, clock, worldPlan, ribbon, buildingsShown, waterLayer }) {
  const { hosting, session, status, notice } = menu;
  const { code, info } = session;
  const key = hosting ? await menu.hostIdentity() : await identity('guest.' + code);
  if (hosting && key.code !== code) throw Error('The host code changed. Leave and host again.');
  const freeRoam = hosting && session.mode === 'free';
  const saveKey = 'mosaic.expedition.v1.' + (slotId
    ? slotKey(slotId) + (freeRoam ? '/free' : '') : worldKey(seed, relief, freeRoam));
  let saved;
  if (hosting) {
    const raw = localStorage.getItem(saveKey);
    if (raw) saved = JSON.parse(raw);
  }
  const spawn = { x: session.x, z: session.z, yaw: session.yaw };
  let me, state, remote, stopped = false, saveError = false;
  const terrain = freeRoam && new PartyTerrain({ seed, railway, world: worldPlan, ribbon,
    buildings: buildingsShown, waterLayer: !!waterLayer }, message => notice('Terrain error · ' + message));
  const world = hosting && createPartyWorld({ stream: terrain || stream, freeRoam, seed, railway, spawn, saved, onSave(data) {
    try { localStorage.setItem(saveKey, JSON.stringify({ ...data, paused: clock.paused })); }
    catch { if (!saveError) notice('Storage full · session not saved'); saveError = true; }
  } });
  if (hosting) {
    me = world.add('host', info);
    Object.assign(view, me.pose);
    status('Registering ' + code + '…');
    if (saved) {
      clock.start = saved.hour;
      clock.at = performance.now();
      clock.paused = saved.paused;
      $('weather').value = options.weather = saved.weather;
    }
  }
  const links = new Set();
  const checkpoint = () => { if (hosting && !stopped) world.save(options.hour, options.weather); };
  if (hosting) {
    $('party-meeting').hidden = false;
    $('party-mark').onclick = () => { if (!stopped && world.markMeeting()) checkpoint(); };
    $('party-unmark').onclick = () => { if (!stopped && world.markMeeting(true)) checkpoint(); };
  }
  const bag = $('supplies-dialog');
  let revision = 0;
  function showItems({ pack, trunk, light, reason, version }) {
    revision = version;
    const list = $('supplies-list');
    list.replaceChildren();
    $('supplies-status').textContent = reason || (trunk ? 'Tap to move supplies between pack and trunk.' : 'Come within 5 m of your car to access the trunk.');
    if (light) {
      const status = document.createElement('p');
      status.textContent = ITEMS[light.type].name + ' · ' + Math.ceil(light.charge * 100) + '% equipped';
      list.append(status);
    }
    for (const [area, items] of [['pack', pack], ['trunk', trunk]]) {
      if (!items) continue;
      const header = document.createElement('h3');
      header.textContent = area === 'pack' ? 'Backpack' : 'Car trunk';
      list.append(header);
      items.forEach((item, index) => {
        if (!item) return;
        const button = document.createElement('button');
        button.textContent = ITEMS[item.type].name + (item.count ? ' × ' + item.count : '');
        button.disabled = !trunk;
        button.onclick = () => gear({ type: 'gear', from: area, index, version: revision });
        list.append(button);
        if (trunk && ITEMS[item.type].fuel) {
          const equip = document.createElement('button');
          equip.textContent = 'Equip ' + ITEMS[item.type].name;
          equip.onclick = () => gear({ type: 'gear', from: area, index, equip: true, version: revision });
          list.append(equip);
        }
      });
    }
    if (!bag.open) bag.showModal();
  }
  function inventory(p, command) {
    p.version ??= 0;
    const result = command.from && command.version === p.version ? transfer(p, command) : null;
    if (result?.ok) { p.version++; checkpoint(); }
    return { type: 'items', version: p.version, ...supplies(p), reason: result?.reason };
  }
  function gear(command = { type: 'gear' }) {
    if (hosting) showItems(inventory(me, command));
    else if (remote?.accepted) remote.send(command);
  }

  function reject(link, reason) {
    menu.clear(link);
    link.phase = 'closed';
    link.send({ type: 'reject', reason });
    setTimeout(link.close, 400);
  }
  function approve(link) {
    if (!links.has(link) || link.phase !== 'pending') return;
    menu.clear(link);
    // A tab reload can reconnect before the previous SCTP association times out.
    for (const other of links) if (other.player?.key === link.key) other.close();
    if (world.people.size >= MAX_PLAYERS) return reject(link, 'Game full');
    clearTimeout(link.timer);
    link.player = world.add(link.key, link.info);
    link.phase = 'playing';
    link.send({ type: 'welcome', id: link.player.id });
    checkpoint();
  }
  async function hostReceive(link, msg, fast) {
    if (!links.has(link)) return;
    if (link.phase === 'playing') {
      if (fast && msg.type === 'input') acceptInput(link.player, msg, performance.now());
      else if (!fast && freeRoam && msg.type === 'regroup') {
        link.send({ type: 'regrouped', ok: world.regroup(link.player) });
        checkpoint();
      } else if (!fast && msg.type === 'gear') link.send(inventory(link.player, msg));
      return;
    }
    if (fast || msg.version !== protocol) return reject(link, 'Update both games and retry');
    if (link.phase === 'hello' && msg.type === 'hello' && typeof msg.nonce === 'string' && msg.nonce.length === 36) {
      link.phase = 'proof';
      link.nonce = crypto.randomUUID();
      const proof = await key.sign('host/' + msg.nonce + '/' + link.nonce + '/' + worldKey(seed, relief, freeRoam));
      link.send({ type: 'challenge', publicKey: key.publicKey, nonce: link.nonce, seed, relief, freeRoam, version: protocol, proof });
    } else if (link.phase === 'proof' && msg.type === 'proof') {
      link.phase = 'checking';
      if (!await verify(msg.publicKey, 'guest/' + code + '/' + link.nonce, msg.proof)) return link.close();
      if (!links.has(link)) return;
      link.key = msg.publicKey;
      link.info = profile(msg.info);
      link.phase = 'pending';
      if (menu.auto()) approve(link);
      else {
        link.send({ type: 'waiting' });
        menu.request(link, link.info.name, () => approve(link), () => reject(link, 'Request declined'));
      }
    }
  }

  async function guestReceive(link, msg, fast) {
    if (link !== remote) return;
    if (fast) {
      if (link.accepted && msg.type === 'state' && Number.isSafeInteger(msg.tick) && msg.tick > (state?.tick ?? 0)
          && Array.isArray(msg.players) && msg.players.length <= MAX_PLAYERS) state = msg;
      return;
    }
    if (msg.type === 'reject') {
      status(String(msg.reason));
      menu.show();
      stop();
    } else if (msg.type === 'challenge' && link.phase === 'hello') {
      link.phase = 'checking';
      const mountains = msg.relief ?? 'normal';
      if (!RELIEF_SETTINGS.includes(mountains) || msg.version !== protocol || !Number.isInteger(msg.seed) || (msg.seed | 0) !== msg.seed ||
          await fingerprint(msg.publicKey) !== code ||
          !await verify(msg.publicKey, 'host/' + link.nonce + '/' + msg.nonce + '/' + worldKey(msg.seed, mountains, msg.freeRoam === true), msg.proof)) {
        status('Host identity or version mismatch');
        menu.show();
        return stop();
      }
      if (msg.seed !== seed || mountains !== relief) {
        const url = new URL(location.href);
        url.searchParams.set('seed', msg.seed);
        url.searchParams.set('relief', mountains);
        location.replace(url);
        return;
      }
      if ($('party-regroup')) {
        $('party-regroup').hidden = msg.freeRoam !== true;
        $('party-regroup').onclick = () => link.send({ type: 'regroup' });
      }
      link.phase = 'proof';
      link.send({ type: 'proof', version: protocol, info: profile(info), publicKey: key.publicKey,
        proof: await key.sign('guest/' + code + '/' + msg.nonce) });
    } else if (msg.type === 'waiting' && link.phase === 'proof') {
      status('Waiting for host approval…');
    } else if (msg.type === 'welcome' && link.phase === 'proof') {
      link.phase = 'playing';
      link.accepted = true;
      me = { id: msg.id };
      state = null;
      notice('');
      status('Connected · ' + code);
      $('menu').open = false;
    } else if (msg.type === 'regrouped' && link.accepted) {
      if (msg.ok) $('menu').open = false;
      else status('Get out of the car and wait for clear ground near the host.');
    } else if (msg.type === 'items' && link.accepted) showItems(msg);
  }

  const controls = { type: 'input', seq: 0, jump: 0, car: 0, light: 0, turn: 0, tilt: 0 };
  const close = openLinks({ hosting, code, status,
    connected(link) {
      links.add(link);
      link.phase = 'hello';
      if (hosting) {
        link.timer = setTimeout(link.close, 90000);
        link.receive = (msg, fast) => hostReceive(link, msg, fast);
      } else {
        remote = link;
        link.receive = (msg, fast) => guestReceive(link, msg, fast);
        link.nonce = crypto.randomUUID();
        link.send({ type: 'hello', version: protocol, nonce: link.nonce });
      }
    },
    disconnected(link) {
      links.delete(link);
      clearTimeout(link.timer);
      menu.clear(link);
      if (hosting && link.player) {
        world.remove(link.key);
        checkpoint();
      } else if (link === remote) {
        remote = state = me = null;
        controls.turn = controls.tilt = controls.car = controls.light = controls.jump = 0;
        if (!stopped) notice('Disconnected · retrying…');
      }
    },
  });
  function stop() {
    if (stopped) return;
    checkpoint();
    stopped = true;
    close();
    if (terrain) terrain.dispose();
    if (hosting) world.remove('host');
  }
  addEventListener('pagehide', stop);
  addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) checkpoint(); });
  let nextSave = 0, nextPacket = 0, lastRosterFrame, nextRoster = 0;
  if (!hosting) menu.show();
  function update(now, dt, input) {
    if (stopped) return null;
    if (me) {
      controls.seq++;
      controls.x = input.x || 0;
      controls.z = input.z || 0;
      controls.fast = !!input.fast;
      controls.crouch = !!input.crouch;
      controls.handbrake = !!input.handbrake;
      if (input.jump) controls.jump++;
      if (input.light) controls.light++;
      if (input.car || input.interact) controls.car++;
      // Car orbit is local. Avoid feeding a backlog of turns to the walker on exit.
      if (!state?.players.find(p => p.id === me.id)?.driving) {
        controls.turn -= (input.lookX || 0) * 0.004 + (input.padX || 0) * dt * 2.2;
        controls.tilt -= (input.lookY || 0) * 0.004 + (input.padY || 0) * dt * 2;
      }
      if (hosting) {
        acceptInput(me, controls, now);
        state = world.step(now, dt, options.hour, options.weather);
        if (now >= nextSave) { checkpoint(); nextSave = now + 3000; }
      }
      if (now >= nextPacket) {
        nextPacket = now + (hosting ? 60 : 30);
        if (hosting) {
          for (const link of links) if (link.player) link.send(state, true);
        } else remote?.send(controls, true);
      }
    }
    if (state && state !== lastRosterFrame && now >= nextRoster) {
      menu.roster(state.players, me?.id, state.freeRoam, state.meeting);
      if (hosting) {
        $('party-mark').disabled = me.loading || !Number.isFinite(me.pose.y);
        $('party-unmark').disabled = !state.meeting;
      }
      lastRosterFrame = state;
      nextRoster = now + 500;
    }
    return state;
  }
  return { update, stop, gear, get id() { return me?.id; } };
}
