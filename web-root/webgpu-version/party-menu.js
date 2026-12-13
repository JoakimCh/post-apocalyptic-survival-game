import { relief } from './world-relief.js?v=native-112-handling';
import { appearance } from './traveler-profile.js?v=native-112-handling';
import { identity } from './party-identity.js?v=native-112-handling';

const $ = id => document.getElementById('party-' + id);
const sessionKey = 'mosaic.party.session';
const profileKey = 'mosaic.party.profile';
const valid = code => /^[A-F0-9]{12}$/.test(code);
const clean = value => value.toUpperCase().replace(/[-\s]/g, '');

export function partyMenu(seed, view, open) {
  const params = new URLSearchParams(location.search);
  const status = text => { $('status').textContent = text; };
  const show = () => { open(); $('notice').hidden = true; };
  $('notice').onclick = show;
  const notice = text => {
    $('notice').hidden = !text;
    $('notice').textContent = text;
  };
  let saved, session;
  try {
    saved = JSON.parse(localStorage.getItem(profileKey));
    session = JSON.parse(sessionStorage.getItem(sessionKey));
  } catch { /* Private browsing may deny storage. */ }
  $('name').value = saved?.name ?? '';
  $('auto').checked = saved?.auto !== false;
  if (params.get('travel') === 'free') $('mode').value = 'free';
  $('destination').value = params.get('join') ?? saved?.destination ?? '';
  function remember() {
    const info = { name: $('name').value.trim() || 'Traveler', ...look, auto: $('auto').checked, destination: clean($('destination').value) };
    try { localStorage.setItem(profileKey, JSON.stringify(info)); }
    catch { document.getElementById('look-note').textContent = 'Storage unavailable. Changes last until reload.'; }
    return info;
  }
  function launch(role, code) {
    const info = remember();
    if (!valid(code)) return status('Enter the 12-character host code.');
    sessionStorage.setItem(sessionKey, JSON.stringify({ role, code, info, mode: $('mode').value, x: view.x, z: view.z, yaw: view.yaw }));
    const url = new URL(location.href);
    url.search = new URLSearchParams({ relief, seed, party: role });
    if (role === 'host' && params.has('slot')) url.searchParams.set('slot', params.get('slot'));
    location.assign(url);
  }
  function leave() {
    sessionStorage.removeItem(sessionKey);
    const url = new URL(location.href);
    url.search = new URLSearchParams({ relief, seed });
    if (hosting && params.has('slot')) url.searchParams.set('slot', params.get('slot'));
    location.replace(url);
  }
  $('leave').onclick = leave;
  const active = session && valid(session.code) && params.get('party') === session.role && ['host','join'].includes(session.role);
  const look = appearance(active ? session.info : saved);
  for (const field of Object.keys(look)) {
    $(field).selectedIndex = look[field];
    $(field).addEventListener('change', () => {
      look[field] = $(field).selectedIndex;
      remember();
    });
  }
  const hosting = active && session.role === 'host';
  if (active) {
    $('mode').disabled = true;
    $('mode').value = session.mode ?? 'nearby';
    $('profile').disabled = true;
    document.getElementById('appearance').disabled = true;
    document.getElementById('look-note').textContent = 'Leave the expedition to change your appearance.';
    $('join').hidden = true;
    $('host').hidden = !hosting;
    $('start').hidden = $('renew').hidden = true;
    $('leave').hidden = false;
    $('reload').hidden = false;
    $('reload').onclick = () => location.reload();
    status('Connecting…');
    document.body.classList.add('in-party');
  } else if (params.has('join')) show();

  let hostKey;
  if (hosting) $('code').textContent = session.code;

  async function hostIdentity(renew = false) {
    hostKey ??= identity(params.has('slot') ? 'host.' + params.get('slot') : 'host', renew);
    const key = await hostKey;
    $('code').textContent = key.code;
    return key;
  }
  function task(id, fn) {
    $(id).onclick = async () => {
      try { await fn(); } catch (e) { status(e.message || 'Storage or WebRTC unavailable.'); }
    };
  }
  $('tab').addEventListener('click', () => {
    if (!active || hosting) hostIdentity().catch(() => status('Persistent storage requires a secure browser context.'));
  });
  task('start', async () => launch('host', (await hostIdentity()).code));
  task('connect', () => launch('join', clean($('destination').value)));
  task('renew', async () => {
    hostKey = null;
    await hostIdentity(true);
    $('image').hidden = true;
    status('Code renewed. Share a new invite.');
  });
  $('auto').onchange = remember;
  async function invite() {
    const url = new URL(location.href);
    url.search = new URLSearchParams({ relief, seed, travel: $('mode').value, join: (await hostIdentity()).code });
    url.hash = '';
    return url.href;
  }
  task('copy', async () => {
    const url = await invite();
    try { await navigator.clipboard.writeText(url); status('Invite copied'); }
    catch { status(url); }
  });
  task('qr', async () => {
    const canvas = $('image');
    if (!canvas.hidden) { canvas.hidden = true; return; }
    const { qrcode } = await import('./qr-code.js?v=native-112-handling');
    const qr = qrcode(0, 'M');
    qr.addData(await invite(), 'Byte');
    qr.make();
    const n = qr.getModuleCount();
    canvas.width = canvas.height = (n + 8) * 5;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'black';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (qr.isDark(y, x)) ctx.fillRect((x + 4) * 5, (y + 4) * 5, 5, 5);
    }
    canvas.hidden = false;
  });
  const requests = new Map();
  function request(link, name, approve, deny) {
    const row = document.createElement('div');
    row.textContent = name;
    for (const [label, action] of [['Approve', approve], ['Decline', deny]]) {
      const button = document.createElement('button');
      button.textContent = label;
      button.onclick = action;
      row.append(button);
    }
    $('requests').append(row);
    requests.set(link, row);
    notice(name + ' wants to join · Review');
  }
  function clear(link) {
    requests.get(link)?.remove();
    requests.delete(link);
    if (!requests.size) notice('');
  }
  let lastNames;
  function roster(players, id, freeRoam, meeting) {
    const me = players.find(p => p.id === id);
    const names = [freeRoam ? 'Free Roam' : 'Nearby', ...players.map(p => {
      const name = p.profile.name + (p.host ? ' (host)' : '');
      return !me || me === p ? name : name + ' ' + bearing(me, p);
    })].join(' · ');
    const label = meeting && me ? names + ' · ' + meetingHint(me, meeting) : names;
    if (lastNames === label) return;
    lastNames = label;
    $('roster').textContent = label;
  }
  return { look, session: active ? session : null, hosting, hostIdentity, status, show, notice, request, clear, roster,
    auto: () => $('auto').checked, leave };
}

export function bearing(me, target) {
  const dx = target.x - me.x, dz = target.z - me.z;
  const direction = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][(Math.round(Math.atan2(dx, -dz) * 4 / Math.PI) + 8) % 8];
  return Math.round(Math.hypot(dx, dz)) + ' m ' + direction;
}

export function meetingHint(me, target, yaw) {
  const dx = target.x - me.x, dz = target.z - me.z;
  if (Math.hypot(dx, dz) <= 5) return 'At meeting point';
  const label = 'Meet ' + bearing(me, target);
  if (yaw == null) return label;
  // Camera yaw turns west from north. The arrow turns clockwise on screen.
  const octant = Math.round((Math.atan2(dx, -dz) + yaw) * 4 / Math.PI);
  return '↑↗→↘↓↙←↖'[(octant % 8 + 8) % 8] + ' ' + label;
}
