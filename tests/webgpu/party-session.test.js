import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { startParty } from '../../web-root/webgpu-version/party-session.js';
import { identity } from '../../web-root/webgpu-version/party-identity.js';

// In-memory PeerServer routing and paired channels. No public rendezvous,
// browser, network or live credentials are used by these tests.
function setup(t) {
  const sockets = new Map(), peers = new Map(), data = new Map();
  const replace = (key, value) => {
    const old = globalThis[key];
    globalThis[key] = value;
    t.after(() => { if (old === undefined) delete globalThis[key]; else globalThis[key] = old; });
  };
  replace('document', { getElementById: () => ({}), addEventListener() {} });
  replace('addEventListener', () => {});
  replace('localStorage', { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) });
  replace('Worker', class {
    postMessage({ tile }) {
      if (tile) queueMicrotask(() => this.onmessage({ data: { ...tile, rooms: [], blockers: [], props: [], heights: new Float32Array(578) } }));
    }
    terminate() {}
  });
  replace('WebSocket', class {
    constructor(url) {
      this.id = new URL(url).searchParams.get('id');
      sockets.set(this.id, this);
      this.readyState = 1;
      queueMicrotask(() => this.onmessage({ data: '{"type":"OPEN"}' }));
    }
    send(value) {
      const { type, dst, payload } = JSON.parse(value);
      const target = sockets.get(dst);
      queueMicrotask(() => target?.onmessage({ data: JSON.stringify({ type, src: this.id, payload }) }));
    }
    close() { sockets.delete(this.id); this.onclose(); }
  });
  replace('RTCPeerConnection', class {
    constructor() {
      this.id = peers.size;
      this.channels = [];
      peers.set(this.id, this);
      this.iceGatheringState = 'complete';
    }
    createDataChannel(name, options) {
      const channel = { readyState: 'open', bufferedAmount: 0, send: data => {
        queueMicrotask(() => this.other.channels[options.id].onmessage({ data }));
      } };
      this.channels[options.id] = channel;
      return channel;
    }
    async setLocalDescription() {
      this.localDescription = { type: this.other ? 'answer' : 'offer', sdp: this.id };
      if (!this.other) this.signalingState = 'have-local-offer';
    }
    async setRemoteDescription(description) {
      this.other = peers.get(description.sdp);
      if (description.type === 'answer') {
        this.other.channels[0].onopen();
        this.channels[0].onopen();
      }
    }
    close() {}
  });
}

async function until(fn) {
  for (let i = 0; i < 200 && !fn(); i++) await sleep(5);
  assert.ok(fn());
}

for (const mode of ['nearby', 'free']) for (const auto of [true, false]) test(mode + ' host and guest negotiate, approve and replicate input · auto=' + auto, async t => {
  setup(t);
  const hostKey = await identity('host');
  const context = { seed: 13, view: {}, options: { hour: 9, weather: 'clear' }, clock: {},
    stream: { heightAt: () => 0, supportAt: () => 0, bodyClear: () => true } };
  let approve;
  const menu = {
    session: { mode, code: hostKey.code, x: 10, z: 10, yaw: 0, info: { name: 'Scout' } },
    hostIdentity: () => hostKey, status() {}, notice() {}, show() {}, roster() {}, clear() {},
    request(link, name, accept) { approve = accept; }, auto: () => auto,
  };
  const host = await startParty({ ...menu, hosting: true }, context);
  const info = { name: 'Guest', character: 1, build: 2, skin: 3, hair: 2, hat: 4, paint: 2, coat: 1 };
  const guest = await startParty({ ...menu, session: { ...menu.session, info }, hosting: false }, context);
  try {
    if (mode === 'free') {
      host.update(0, 0.05, {});
      await sleep(0);
    }
    if (!auto) {
      await until(() => approve);
      assert.equal(guest.id, undefined);
      assert.equal(host.update(0, 0.05, {}).players.length, 1);
      approve();
    }
    await until(() => guest.id);
    guest.update(100, 0.05, { x: 1 });
    await sleep(0);
    const expected = host.update(performance.now() + 100, 0.05, {});
    await sleep(0);
    const frame = guest.update(150, 0.05, {});
    assert.equal(frame.freeRoam, mode === 'free');
    assert.equal(frame.players.length, 2);
    assert.equal(frame.players[1].x, 12.25);
    assert.equal(frame.players[1].x, expected.players[1].x);
    assert.equal(frame.players[1].id, guest.id);
    assert.equal(frame.players[1].yaw, 0);
    assert.ok(frame.players[1].facing < 0);
    assert.equal(frame.players[1].facing, expected.players[1].facing);
    assert.deepEqual(frame.players[1].profile, info);
  } finally { guest.stop(); host.stop(); }
});
