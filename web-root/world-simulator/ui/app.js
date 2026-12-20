import { day, position } from '../core/world.js';
import { update } from '../runtime/session.js';
import { library } from './library.js';
import { siteOf } from '../blueprint/community.js';
import { placePanel, results } from './places.js';
import { map } from './map.js';

const $ = (id) => document.getElementById(id);
const clock = (t) =>
  [Math.floor(t / 3600) % 24, Math.floor(t / 60) % 60, t % 60].map((n) => String(n).padStart(2, '0')).join(':');
const date = (t) => 'Day ' + (1 + Math.floor(t / day)) + ' · ' + clock(t);
const worker = new Worker(new URL('../runtime/worker.js', import.meta.url), { type: 'module' });
let view,
  selected,
  playing = false,
  pending = false,
  last,
  fraction = 0;
const atlas = map(select);
let deferred,
  saving = false,
  replaying = false;
const saves = library(date, (archive, replay) => {
  replaying = replay;
  send('restore', { archive });
});
$('saves').onclick = () => {
  playing = false;
  deferred = null;
  saving = true;
  $('saves').disabled = true;
  send('pause', { checkpoint: true });
};
function send(type, data = {}) {
  if (pending && (type === 'create' || type === 'advance')) {
    deferred = () => send(type, data);
    return;
  }
  pending = true;
  worker.postMessage({ type, revision: view?.revision ?? 0, ...data });
}
function select(id, center = false) {
  if (id) {
    selected = id;
    $('picker').hidden = true;
    atlas.follow(false);
    const { records, resident } = view.plan;
    if (records[id].kind === 'resident') $('people').checked = true;
    if (center) atlas.center(id === resident.id ? position(view) : siteOf(records, records[id]));
    atlas.focus(id);
    $('kind').value = '';
    $('search').value = '';
    $('results').replaceChildren();
  }
  inspect();
}

function profile(id) {
  const p = view.people[id];
  if (!p) return '';
  const link = (key) => `<button data-id="${key}">${view.plan.records[key].name}</button>`;
  const memory = p.memories[0];
  return `<details class="profile"><summary>Personal details · ${p.age} · ${p.trait}</summary>
    <dl>
    ${p.siblings.map((key) => `<dt>Sibling</dt><dd>${link(key)}</dd>`).join('')}
    ${p.workplace ? `<dt>Workplace</dt><dd>${link(p.workplace)}</dd>` : ''}
    <dt>Health</dt><dd>${p.health}%</dd>
    <dt>Morale</dt><dd>${p.morale}%</dd>
    <dt>Hunger</dt><dd>${p.hunger}%</dd>
    <dt>Thirst</dt><dd>${p.thirst}%</dd>
    <dt>Fatigue</dt><dd>${p.fatigue}%</dd>
    <dt>Skills</dt><dd>Farming ${p.skills.farming} · Cooking ${p.skills.cooking}</dd>
    <dt>Funds</dt><dd>${p.funds}</dd>
    <dt>Carrying</dt><dd>${p.possessions.join(', ')}</dd>
    </dl></details>
    ${
      memory
        ? `<section class="decision"><h3>First morning plan</h3>
    <small>${date(memory.at)} · ${view.plan.records[memory.place].name}</small>
    <p>${view.plan.records[memory.from].name} asked for ${memory.request} help.</p>
    <strong>${memory.choice}</strong>
    <p>${memory.reason}</p></section>`
        : ''
    }`;
}

function inspect() {
  const { plan, time, location, trip, next } = view;
  const { sites, resident } = plan;
  const panel = $('inspect');
  if (selected !== resident.id) {
    if (panel.dataset.id !== selected) {
      panel.dataset.id = selected;
      panel.innerHTML = placePanel(plan, selected);
      panel.querySelector('dl').insertAdjacentHTML('afterend', profile(selected));
      $('follow').onclick = () => select(resident.id, true);
    }
    const site = siteOf(plan.records, plan.records[selected]);
    const present = Object.values(plan.records).filter(
      (person) => person.kind === 'resident' && (person.id === resident.id ? location : person.home) === site.id,
    );
    $('present').textContent = present.map((person) => person.name).join(', ') || 'Nobody';
    return;
  }
  const p = position(view);
  const rows = {
    Activity: trip ? 'Walking' : 'At ' + sites[location].name,
    Home: sites[resident.home].name,
    ...(trip
      ? {
          Destination: sites[trip.to].name,
          Arrival: clock(trip.eta),
          'Walking speed': trip.speed + ' m/s',
          Remaining: Math.ceil(trip.length - (time - trip.start) * trip.speed) + ' m',
        }
      : { 'Next departure': clock(next.at) }),
  };
  rows.Position = Math.round(p.x) + ' m E · ' + Math.round(p.y) + ' m S';

  if (panel.dataset.id !== selected) {
    panel.dataset.id = selected;
    panel.innerHTML = `<small>${resident.occupation}</small>
      <div class="line"><h2>${resident.name}</h2><button id="follow"></button></div>
      <progress></progress><dl></dl>${profile(selected)}`;
    $('follow').onclick = () => {
      $('people').checked = true;
      atlas.follow(!atlas.following);
      inspect();
    };
  }
  $('follow').textContent = atlas.following ? 'Following' : 'Follow';
  $('follow').classList.toggle('active', atlas.following);
  const bar = panel.querySelector('progress');
  bar.hidden = !trip;
  if (trip) bar.value = (time - trip.start) / (trip.eta - trip.start);
  panel.querySelector('dl').innerHTML = Object.entries(rows)
    .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
    .join('');
}
function log() {
  const { plan, history } = view;
  $('log').innerHTML =
    history
      .slice()
      .reverse()
      .filter((e) => !$('filter').value || $('filter').value === e.type)
      .map(
        (e) => `<button data-id="${e.to}"><time>${clock(e.at)}<br>Day ${1 + Math.floor(e.at / day)}</time>
    ${plan.resident.name} ${e.type === 'depart' ? 'left ' + plan.sites[e.from].name + ' for' : 'arrived at'} ${plan.sites[e.to].name}</button>`,
      )
      .join('') || `<p>${history.length ? 'No matching events.' : 'Run or step to start the journey.'}</p>`;
}
function controls() {
  const busy = playing || view?.target != null;
  $('play').textContent = busy ? 'Ⅱ Pause' : '▶ Run';
  $('step').disabled = busy;
  $('status').textContent = view?.target != null ? 'To ' + date(view.target) : playing ? 'Running' : 'Paused';
}
let lastProgress = -Infinity;
worker.onmessage = ({ data }) => {
  pending = false;
  if (data.type === 'error') {
    playing = false;
    replaying = false;
    saves.error(data.reason);
    controls();
    $('status').textContent = data.reason;
    send('subscribe');
    return;
  }
  const next = update(view, data);
  if (!next) return send('subscribe');
  const changed = !view || view.plan.seed !== next.plan.seed;
  view = next;
  if (changed || data.restored) {
    $('kind').innerHTML =
      '<option value="">All types</option>' +
      [...new Set(Object.values(view.plan.records).map((p) => p.kind))]
        .sort()
        .map((k) => `<option value="${k}">${k}</option>`)
        .join('');
    $('results').replaceChildren();
    $('search').value = '';
    selected = view.plan.resident.id;
    delete $('inspect').dataset.id;
  }
  // Consume every delta, but leave time for input during multi-day advances.
  if (view.target !== null && performance.now() - lastProgress < 100) return;
  lastProgress = view.target === null ? -Infinity : performance.now();
  $('clock').textContent = date(view.time);
  atlas.render(view);
  if (changed) atlas.focus(selected);
  inspect();
  controls();
  if (data.type === 'snapshot' || data.events.length) log();
  if (data.checkpoint) {
    saving = false;
    saves.open(data.world, data.revision);
  }
  $('saves').disabled = saving;
  if (data.restored) {
    $('seed').value = view.plan.seed;
    $('fit').click();
    select(view.plan.resident.id);
    saves.close();
    if (replaying) $('play').click();
    replaying = false;
  }
  if (deferred) {
    const command = deferred;
    deferred = null;
    command();
  }
};
worker.onerror = () => ($('status').textContent = 'Worker failed to load');
$('filter').onchange = log;
$('search').oninput = $('kind').onchange = () => {
  if (view) results(view.plan);
};
for (const id of ['results', 'log', 'inspect'])
  $(id).onclick = (e) => {
    const key = e.target.closest('button[data-id],g[data-id]')?.dataset.id;
    if (key) select(key, true);
  };
$('create').onsubmit = (e) => {
  e.preventDefault();
  if (pending && !playing) return;
  playing = false;
  selected = view?.plan.resident.id;
  $('kind').value = '';
  if (view) atlas.focus(selected);
  $('search').value = '';
  $('results').replaceChildren();
  if (view) $('fit').click();
  saves.reset();
  send('create', { seed: $('seed').valueAsNumber });
};
$('step').onclick = () => {
  if (!pending) send('step');
};
$('until').onsubmit = (e) => {
  e.preventDefault();
  if (!view || view.target != null) return;
  playing = false;
  const seconds = $('target').valueAsNumber / 1000;
  const until = view.time - (view.time % day) + seconds + $('days').valueAsNumber * day;
  send('advance', { until: until <= view.time ? until + day : until });
};
$('play').onclick = () => {
  if (playing || view?.target != null) {
    playing = false;
    send('pause');
  } else {
    playing = true;
    last = performance.now();
    fraction = 0;
  }
  controls();
};
setInterval(() => {
  if (!playing || pending || !view) return;
  const now = performance.now();
  fraction += ((now - last) * parseInt($('speed').value, 10)) / 1000;
  last = now;
  const seconds = Math.floor(fraction);
  fraction -= seconds;
  if (seconds) send('advance', { until: view.time + seconds });
}, 50);
send('create', { seed: $('seed').valueAsNumber });
