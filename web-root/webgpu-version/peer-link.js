// PeerServer signaling wire format from JoakimCh/tiny-peerserver-client.
// PeerServer only handles rendezvous. Use complete SDP (non-trickle ICE)
// so a candidate cannot race the remote description across a reconnect.
const prefix = 'mosaic1-';
const signalURL = 'wss://0.peerjs.com/peerjs';
const config = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };

export function openLinks({ hosting, code, status, connected, disconnected }) {
  const server = prefix + code;
  const links = new Map();
  let socket, retry, heartbeat, closed = false, ready = false, attempt = 0;
  // Keep the registration token through a reload while PeerServer may
  // still be retiring this tab's old socket.
  let token = crypto.randomUUID();
  if (hosting && globalThis.sessionStorage) {
    const slot = 'mosaic.signal.' + code;
    token = sessionStorage.getItem(slot) || token;
    sessionStorage.setItem(slot, token);
  }

  function drop(link) {
    if (links.get(link.id) !== link) return;
    links.delete(link.id);
    clearTimeout(link.timeout);
    clearTimeout(link.grace);
    link.pc.close();
    disconnected(link);
    if (!hosting && !closed) reconnect();
  }

  function reconnect() {
    if (closed || retry) return;
    ready = false;
    clearInterval(heartbeat);
    socket?.close();
    status('Reconnecting…');
    retry = setTimeout(connect, Math.min(10000, 1200 * 2 ** Math.min(4, attempt++)));
  }

  function makeLink(id) {
    const pc = new RTCPeerConnection(config);
    const link = { id, pc, close: () => drop(link) };
    links.set(id, link);
    link.timeout = setTimeout(link.close, 22000);
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') drop(link);
      if (pc.connectionState === 'disconnected') link.grace ??= setTimeout(link.close, 5500);
      if (pc.connectionState === 'connected') {
        clearTimeout(link.grace);
        link.grace = null;
      }
    };
    // Negotiated IDs give both sides the same two channels. Commands are
    // ordered. Expired movement and snapshots never get retransmitted.
    const commands = pc.createDataChannel('control', { negotiated: true, id: 0 });
    const frames = pc.createDataChannel('frames', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
    link.send = (message, fast = false) => {
      const channel = fast ? frames : commands;
      if (channel.readyState !== 'open') return;
      if (channel.bufferedAmount > (fast ? 16384 : 65536)) {
        if (!fast) drop(link);
        return;
      }
      channel.send(JSON.stringify(message));
    };
    commands.onopen = () => {
      clearTimeout(link.timeout);
      attempt = 0;
      connected(link);
    };
    commands.onclose = frames.onclose = link.close;
    for (const channel of [commands, frames]) {
      let start = 0, count = 0;
      channel.onmessage = event => {
        const now = performance.now();
        if (now - start >= 1000) { start = now; count = 0; }
        if (++count > 120 || typeof event.data !== 'string' || event.data.length > (hosting ? 2048 : 64000)) return drop(link);
        try {
          const packet = JSON.parse(event.data);
          if (packet && typeof packet === 'object') {
            Promise.resolve(link.receive?.(packet, channel === frames)).catch(link.close);
          }
        } catch { drop(link); }
      };
    }
    return link;
  }

  async function signal(link, offer) {
    const { pc, id } = link;
    try {
      if (offer) await pc.setRemoteDescription(offer);
      await pc.setLocalDescription();
      if (pc.iceGatheringState !== 'complete') await new Promise(resolve => {
        const timer = setTimeout(resolve, 4500);
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === 'complete') { clearTimeout(timer); resolve(); }
        };
      });
      if (links.get(id) !== link) return;
      // Keep negotiating. A peer can sometimes still establish a path
      // even if the browser advertised no addresses in its offer.
      if (!hosting && pc.iceGatheringState === 'complete' && typeof pc.localDescription.sdp === 'string' &&
          !/^a=candidate:/m.test(pc.localDescription.sdp)) {
        status('No WebRTC addresses available locally. Still trying to connect…');
      }
      if (!ready) return drop(link);
      socket.send(JSON.stringify({ type: offer ? 'ANSWER' : 'OFFER', dst: id, payload: { sdp: pc.localDescription } }));
    } catch { drop(link); }
  }

  function connect() {
    retry = null;
    if (closed) return;
    const id = hosting ? server : prefix + crypto.randomUUID();
    const ws = socket = new WebSocket(signalURL + '?' + new URLSearchParams({ id, key: 'peerjs', token }));
    const timeout = setTimeout(() => ws.close(), 12000);
    ws.onclose = () => {
      clearTimeout(timeout);
      if (ws !== socket || closed) return;
      ready = false;
      clearInterval(heartbeat);
      if (hosting || !links.size) reconnect();
    };
    ws.onmessage = event => {
      if (ws !== socket || closed || retry) return;
      let msg;
      try { msg = JSON.parse(event.data); } catch { return; }
      if (!msg || typeof msg !== 'object') return;
      const { type, src, payload } = msg;
      if (type === 'OPEN' && !ready) {
        clearTimeout(timeout);
        ready = true;
        heartbeat = setInterval(() => { if (ws.readyState === 1) ws.send('{"type":"HEARTBEAT"}'); }, 5000);
        if (hosting) { attempt = 0; status('Hosting · ' + code); }
        else { status('Calling ' + code + '…'); signal(makeLink(server)); }
      } else if (type === 'OFFER' && hosting && payload?.sdp?.type === 'offer' &&
          typeof src === 'string' && src.startsWith(prefix) && !links.has(src) && links.size < 8) {
        signal(makeLink(src), payload.sdp);
      } else if (type === 'ANSWER' && !hosting && src === server && payload?.sdp?.type === 'answer') {
        const link = links.get(src);
        if (link?.pc.signalingState === 'have-local-offer') link.pc.setRemoteDescription(payload.sdp).catch(link.close);
      } else if (type === 'EXPIRE' && !hosting) {
        links.get(server)?.close();
      } else if (type === 'ERROR' || type === 'ID-TAKEN') {
        reconnect();
        status('Signaling unavailable or code in use. Retrying…');
      }
    };
  }
  connect();
  return () => {
    closed = true;
    clearTimeout(retry);
    clearInterval(heartbeat);
    socket.close();
    for (const link of links.values()) drop(link);
  };
}
