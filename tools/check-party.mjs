// Run with node tools/check-party.mjs. Two isolated browser profiles share
// only local signaling. Chromium handles real WebRTC data channels and ICE.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { loadPlaywright } from './load-playwright.mjs';

const { chromium } = await loadPlaywright();
const browser = await chromium.launch({
  args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (!/^\/(shared|webgpu-version)\/[\w-]+\.(js|html|css)$/.test(path)) return res.writeHead(404).end();
  try {
    const content = await readFile(new URL('../web-root' + path, import.meta.url), 'utf8');
    const mime = { js: 'text/javascript', html: 'text/html', css: 'text/css' }[path.split('.').pop()];
    // Load the actual controls without starting a GPU renderer.
    res.writeHead(200, { 'Content-Type': mime }).end(content.replace(/<script type="module".*?<\/script>/g, ''));
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = 'http://127.0.0.1:' + server.address().port + '/webgpu-version/index.html';
const errors = [];
const simulated = process.argv.includes('--simulated');
const transport = simulated ? 'simulated channels' : 'local WebRTC';
console.log('Testing ' + transport);

async function peer(routes) {
  const page = await browser.newPage();
  page.on('pageerror', error => errors.push(error.message));

  await page.routeWebSocket('wss://0.peerjs.com/**', socket => {
    const src = new URL(socket.url()).searchParams.get('id');
    routes.set(src, socket);
    socket.onClose(() => { if (routes.get(src) === socket) routes.delete(src); });
    socket.onMessage(raw => {
      const { type, dst, payload } = JSON.parse(raw);

      if (dst) routes.get(dst)?.send(JSON.stringify({ type, src, payload }));
    });
    socket.send('{"type":"OPEN"}');
  });
  // Optional fallback for machines where Chromium cannot gather ICE candidates.
  // Keep separate storage, real pages, clocks, signatures and terrain workers.
  if (simulated) await page.routeWebSocket('ws://127.0.0.1/channel/*', socket => {
    const id = new URL(socket.url()).pathname;
    const other = routes.get(id);
    if (!other) return routes.set(id, socket);
    routes.delete(id);
    socket.onMessage(data => other.send(data));
    other.onMessage(data => socket.send(data));
    socket.onClose(() => other.close());
    other.onClose(() => socket.close());
    for (const end of [other, socket]) end.send('open');
  });
  await page.addInitScript(mock => {
    if (!mock) {
      window.RTCPeerConnection = class extends RTCPeerConnection {
        constructor() { super({ iceServers: [] }); }
      };
      return;
    }
    window.RTCPeerConnection = class {
      channels = [];
      iceGatheringState = 'complete';
      createDataChannel(name, { id }) {
        return this.channels[id] = { bufferedAmount: 0, send: data => this.socket.send(JSON.stringify({ id, data })) };
      }
      async setLocalDescription() {
        const offer = !this.socket;
        const sdp = this.id ?? "a=candidate:" + crypto.randomUUID();
        this.localDescription = { type: offer ? 'offer' : 'answer', sdp };
        if (offer) {
          this.signalingState = 'have-local-offer';
          this.connect(sdp);
        }
      }
      async setRemoteDescription({ type, sdp }) {
        if (type === 'offer') this.connect(sdp);
      }
      connect(id) {
        this.id = id;
        const socket = this.socket = new WebSocket('ws://127.0.0.1/channel/' + id);
        socket.onmessage = ({ data }) => {
          if (data === 'open') {
            for (const channel of this.channels) channel.readyState = 'open';
            this.channels[0].onopen();
          } else {
            const msg = JSON.parse(data);
            this.channels[msg.id].onmessage({ data: msg.data });
          }
        };
        socket.onclose = () => this.channels[0].onclose();
      }
      close() { this.socket?.close(); }
    };
  }, simulated);
  return page;
}

async function start(page, mode, code) {
  await page.goto(url);
  return page.evaluate(async ({ mode, code }) => {
    const { identity } = await import('./party-identity.js');
    const { startParty } = await import('./party-session.js');
    const hosting = !code;
    const key = hosting && await identity('host');
    const menu = {
      hosting, hostIdentity: () => key, auto: () => true,
      session: { mode, code: code || key.code, x: 10, z: 10, yaw: 0, info: { name: hosting ? 'Host' : 'Guest' } },
      status: text => window.statusText = text, notice: text => window.noticeText = text,
      show() {}, clear() {}, roster() {},
    };
    const stream = { heightAt: () => 0, supportAt: () => 0, bodyClear: () => true };
    const party = await startParty(menu, { seed: 13, view: {}, options: { hour: 10, weather: 'clear' }, clock: {}, stream });
    window.input = {};
    setInterval(() => {
      window.frame = party.update(performance.now(), 0.03, window.input);
      window.selfPose = window.frame?.players.find(p => p.id === party.id);
    }, 30);
    return menu.session.code;
  }, { mode, code });
}

try {
  for (const mode of ['nearby', 'free']) {
    const routes = new Map();
    const host = await peer(routes), guest = await peer(routes);
    const code = await start(host, mode);
    await host.waitForFunction(() => window.statusText?.startsWith('Hosting') && window.selfPose);
    await start(guest, mode, code);
    await guest.waitForFunction(() => window.statusText?.includes('No WebRTC') ||
      (window.frame?.players.length === 2 && window.selfPose));
    const status = await guest.evaluate(() => window.statusText);
    if (status.includes('No WebRTC')) throw Error(status);
    assert.equal(await guest.evaluate(() => window.frame.freeRoam), mode === 'free');
    await host.waitForFunction(() => !document.getElementById('party-mark').disabled);
    await host.evaluate(() => document.getElementById('party-mark').click());
    await guest.waitForFunction(() => window.frame?.meeting?.x === 10);
    await guest.evaluate(() => window.input = { x: 1 });
    await guest.waitForFunction(() => window.selfPose?.x > 18 && window.selfPose.facing < -1);
    const x = await guest.evaluate(() => { window.input = {}; return window.selfPose.x; });
    await host.waitForFunction(x => window.frame.players[1]?.x >= x, x);
    await start(guest, mode, code);
    await guest.waitForFunction(x => window.selfPose?.x >= x && window.frame.meeting?.x === 10, x);
    assert.equal(await start(host, mode), code);
    await host.waitForFunction(() => window.frame?.players.length === 2 && window.frame.meeting?.x === 10);
    await host.waitForFunction(() => !document.getElementById('party-unmark').disabled);
    await host.evaluate(() => document.getElementById('party-unmark').click());
    await guest.waitForFunction(x => window.selfPose?.x >= x && window.frame.meeting === null, x);
    await guest.context().close();
    await host.context().close();
    console.log(mode + ' ' + transport + ' · turning, guest and host reload, meeting point and clearing passed');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.close();
  if (errors.length) console.error(errors);
}
