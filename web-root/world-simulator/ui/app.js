import { supplyPanel, workNote } from './supply.js';
import { pooled } from '../core/mobility.js';
import { awaitingRepair, roadDistance, railPhase, railDistance, waitingAt } from '../core/rail.js';
import { ticket, board } from './rail.js';
import { society, safetyPanel } from './society.js';
import { bindSurvey } from './survey.js';
import { vehicleInfo } from './wilderness.js';
import { casebook, personalMemory } from './incident.js';
import { traveler } from './traveler.js';
import { explain, experiments } from './decisions.js';
import { creator, directory } from './region.js';
import { available, latest, members, windowSeconds } from '../core/family.js';
import { needs } from '../core/activities.js';
import { day, position } from '../core/world.js';
import { update } from '../runtime/session.js';
import { library } from './library.js';
import { siteOf } from '../blueprint/community.js';
import { placePanel, results } from './places.js';
import { map } from './map.js';

const params = new URLSearchParams(location.search);
const fixture = params.has('walk') ? 'walk' : params.has('small') ? 'small' : undefined;
const $ = (id) => document.getElementById(id);
const clock = (t) =>
  [Math.floor(t / 3600) % 24, Math.floor(t / 60) % 60, t % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
const date = (t) => 'Day ' + (1 + Math.floor(t / day)) + ' · ' + clock(t);
const worker = new Worker(new URL('../runtime/worker.js', import.meta.url), { type: 'module' });
let view,
  selected,
  playing = false,
  pending = false,
  last,
  fraction = 0;
const atlas = map(select);
const cases = casebook(send, date, select);
const dispatch = supplyPanel(send, date, select);
const safety = society(send, date, select);
const journey = traveler(send, date, () => {
  const p = view.traveler;
  if (!p) return;
  atlas.follow(false);
  $('people').checked = true;
  if (p.trip) atlas.trace(p.trip);
  else atlas.center(view.plan.records[p.location]);
});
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
    if (center || (view.plan.area && !view.people[id]))
      atlas.center(view.people[id] ? position(view, id) : siteOf(records, records[id]));
    atlas.focus(id);
    $('kind').value = '';
    $('search').value = '';
    $('results').replaceChildren();
  }
  inspect();
  controls();
}

function profile(id) {
  let p = view.people[id];
  if (p?.version) p = { ...p, ...needs(p, view.time) };
  if (!p) return '';
  const link = (key) => `<button data-id="${key}">${view.plan.records[key].name}</button>`;
  const memory = p.memories[0];
  return `<details class="profile"><summary>Personal details · ${p.age} · ${p.trait}</summary>
    <dl>
    ${p.siblings.map((key) => `<dt>Sibling</dt><dd>${link(key)}</dd>`).join('')}
    ${p.workplace ? `<dt>Workplace</dt><dd>${link(p.workplace)}</dd>` : ''}
    ${p.visitAt ? `<dt>First visit</dt><dd>${date(p.visitAt)}</dd>` : ''}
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

function roster() {
  $('community').hidden = !view.reservations;
  $('byPerson').hidden = !view.reservations;
  if (!view.reservations) return;
  const town = view.plan.records[selected]?.town ?? selected;
  const html = Object.entries(view.people)
    .filter(([id]) => !view.plan.area || view.plan.records[id].town === town)
    .map(([id, p]) => {
      const at = p.location ?? p.trip.to;
      const place = siteOf(view.plan.records, view.plan.records[at]).name;
      const task = p.trip?.eta ? '→ ' + place : (p.activity?.kind ?? 'Ready') + ' · ' + place;
      return `<button data-id="${id}" aria-pressed="${id === selected}"><b>${view.plan.records[id].name}</b><span>${task}</span></button>`;
    })
    .join('');
  $('community').hidden = !html;
  if ($('roster').innerHTML !== html) $('roster').innerHTML = html;
}
function familyPanel(p, link) {
  const box = $('family');
  if (!p.siblings.length) return;
  const r = latest(view, selected);
  const content = r
    ? `
    <h3>${r.kind} · ${r.status}</h3>
    <p>${r.experiment ? 'Experiment · ' : ''}${date(r.at)}</p>
    <p>${view.plan.records[r.host].name} asked for help · ${r.reason}</p>
    <dl>${members(r)
      .map((id, i) => `<dt>${link(id)}</dt><dd>${r.decisions[i]}</dd>`)
      .join('')}
    <dt>Meet at</dt><dd>${link(r.place)}</dd>
    ${r.started !== null ? `<dt>Started</dt><dd>${date(r.started)}</dd>` : ''}
    ${r.ended !== null ? `<dt>Ended</dt><dd>${date(r.ended)}</dd>` : ''}
    ${r.status === 'Agreed' ? `<dt>Meet by</dt><dd>${date(r.at + windowSeconds)}</dd>` : ''}
    </dl><p>${r.outcome}</p>`
    : `<h3>Family requests</h3><p>${p.visitAt ? 'Ask a sibling to meet at home. Both can decline.' : 'The first visit is still pending.'}</p>`;
  if (box.dataset.content !== content) {
    box.innerHTML = content;
    box.dataset.content = content;
  }
  box.hidden = false;
  $('ask').hidden = !available(view, selected);
}

function livePanel(panel, p) {
  const { plan, time } = view;
  const r = plan.records[selected],
    a = p.activity,
    t = p.trip;
  const link = (id) => `<button data-id="${id}">${plan.records[id].name}</button>`;
  if (panel.dataset.id !== selected) {
    panel.dataset.id = selected;
    panel.innerHTML = `<small>${r.occupation ?? plan.records[p.workplace].name + ' worker'}</small>
      <div class="line"><h2>${r.name}</h2><button id="follow"></button></div>
      <progress></progress><section id="task"></section>
      <button id="interrupt">Experiment · Interrupt for 1 hour</button>
      <section id="family" hidden></section>
      <button id="ask" hidden>Experiment · Ask sibling for help</button>
      <details id="decisionPanel" open><summary>Why this plan?</summary><div id="decision"></div>
      <details><summary>Experiment · Change odds</summary>
      <p>Only this resident changes. Both options must be feasible. A forced choice applies once. Save the world to keep changes.</p>
      <div id="odds"></div></details></details>
      <div id="details"></div>`;
    $('follow').onclick = () => {
      $('people').checked = true;
      atlas.follow(!atlas.following);
      inspect();
    };
    $('ask').onclick = () => {
      if (!pending) send('ask', { subject: selected });
    };
    $('interrupt').onclick = () => {
      if (!pending) send('interrupt', { subject: selected });
    };
  }
  $('interrupt').textContent =
    t?.rail || pooled(view, selected)
      ? 'Experiment · Cancel task after ride'
      : 'Experiment · Interrupt for 1 hour';
  $('follow').textContent = atlas.following ? 'Following' : 'Follow';
  $('follow').classList.toggle('active', atlas.following);
  familyPanel(p, link);
  const explanation = explain(p.decision, date);
  if ($('decision').dataset.content !== explanation) {
    $('decision').innerHTML = explanation;
    $('decision').dataset.content = explanation;
  }
  experiments(p, (settings) => {
    if (!pending) send('tune', { subject: selected, ...settings });
  });
  const bar = panel.querySelector('progress');
  bar.hidden = !a;
  if (a) bar.value = t?.eta ? (time - t.start) / (t.eta - t.start) : (time - a.start) / a.duration;
  const place = t?.to ?? p.location;
  const site = siteOf(plan.records, plan.records[place]);
  const paused = t?.paused !== undefined;
  const activity =
    t && !paused
      ? (t.rail
          ? railPhase(t, time) + ' · '
          : t.ride
            ? 'Riding with ' + plan.records[t.ride].name + ' · '
            : t.vehicle
              ? 'Driving · '
              : 'Walking · ') + (a.kind === 'Interrupted' ? 'replanning' : a.kind)
      : (a?.kind ?? 'Choosing next task');
  const until = t?.eta ?? (a && a.start + a.duration);
  const stats = needs(p, time);
  const taskHTML = `${safetyPanel(view, selected, date)}${personalMemory(view.traveler, selected, date)}<h3>${activity}</h3>${workNote(view, selected)}${t?.gates?.waits.map((g) => '<p>Level crossing · ' + g.line + ' · ' + g.seconds + ' s wait</p>').join('') ?? ''}${ticket(view, t)}${vehicleInfo(view, selected)}
    <p>${a?.reason ?? 'Ready to decide'}</p>
    ${a?.rejected.map((reason) => '<p>Skipped ' + reason + '</p>').join('') ?? ''}
    <dl><dt>${t ? 'Destination' : 'Here now'}</dt><dd>${link(site.id)} ${site.id !== place ? link(place) : ''}</dd>
    ${until ? `<dt>${t?.eta ? 'Arrival' : paused ? 'Resume' : 'Review'}</dt><dd>${awaitingRepair(view, t?.rail?.legs) ? 'Awaiting repair' : date(until)}</dd>` : ''}
    ${t ? `<dt>Remaining</dt><dd>${Math.max(0, Math.ceil(t.length - (t.rail ? railDistance(plan, t, time) : roadDistance(t, time))))} m</dd>` : ''}
    <dt>Home</dt><dd>${link(r.home)}</dd>
    ${r.town ? `<dt>Works in</dt><dd>${link(plan.records[p.job].town)}</dd>` : ''}
    <dt>Hunger / thirst</dt><dd>${stats.hunger}% / ${stats.thirst}%</dd>
    <dt>Carrying</dt><dd>${p.food} rations · ${p.water} water</dd>
    ${p.visitAt ? `<dt>First visit</dt><dd>${date(p.visitAt)}</dd>` : ''}
    ${p.lastInterruption ? `<dt>Last interruption</dt><dd>${p.lastInterruption.kind} · ${date(p.lastInterruption.at)}</dd>` : ''}
    <dt>Paid shifts</dt><dd>${p.shifts} · earned ${p.earned}</dd>
    </dl>`;
  if ($('task').innerHTML !== taskHTML) $('task').innerHTML = taskHTML;
  const open = panel.querySelector('.profile')?.open;
  const html = profile(selected);
  if ($('details').dataset.content !== html) {
    $('details').innerHTML = html;
    $('details').dataset.content = html;
    panel.querySelector('.profile').open = !!open;
  }
}
function inspect() {
  roster();
  const { plan, time, location, trip, next } = view;
  const { sites, resident } = plan;
  const panel = $('inspect');
  if (plan.area) {
    const item = plan.records[selected];
    const chain = [];
    for (let p = item; p; p = plan.records[p.parent]) chain.unshift(p);
    const crumbs = chain
      .filter(
        (p) =>
          p.id !== selected &&
          (p.kind === 'world' || p.kind === 'state' || p.families || p.anchor || p.kind === 'building'),
      )
      .map((p) => `<button data-id="${p.id}">${p.name}</button>`)
      .join('');
    if ($('crumbs').innerHTML !== crumbs) $('crumbs').innerHTML = crumbs;
    if (!item.town) {
      panel.dataset.id = selected;
      const html = directory(view, selected);
      if (panel.innerHTML !== html) panel.innerHTML = html;
      if (item.kind === 'cell') bindSurvey(plan, selected, atlas, inspect);
      if ($('trackPack')) {
        $('trackPack').textContent = atlas.following ? 'Stop following' : 'Follow group';
        $('trackPack').onclick = () => {
          atlas.follow(!atlas.following);
          inspect();
        };
      }
      if ($('traceRoute')) $('traceRoute').onclick = () => atlas.trace();
      for (const button of panel.querySelectorAll('[data-cargo]'))
        button.onclick = () => atlas.trace(view.markets[selected].cargo[Number(button.dataset.cargo)]);
      if ($('roadAction'))
        $('roadAction').onclick = () => {
          if (!pending) send('road', { subject: selected });
        };
      return;
    }
  } else $('crumbs').replaceChildren();
  if (view.people[selected]?.version) return livePanel(panel, view.people[selected]);
  if (selected !== resident.id) {
    if (panel.dataset.id !== selected) {
      panel.dataset.id = selected;
      panel.innerHTML = placePanel(plan, selected);
      panel.querySelector('dl').insertAdjacentHTML('afterend', profile(selected));
      $('follow').onclick = () => select(plan.area ? plan.records[selected].town : resident.id, true);
    }
    const site = siteOf(plan.records, plan.records[selected]);
    const station = plan.records[site.town]?.station;
    if (station?.split('/')[0] === site.id) {
      if (!$('departures')) panel.insertAdjacentHTML('beforeend', '<section id="departures"></section>');
      $('departures').innerHTML = board(view, station);
    }
    const atSite = (person) =>
      view.people[person.id].location ?? waitingAt(view.people[person.id].trip, time);
    const present = Object.values(plan.records).filter(
      (person) =>
        person.kind === 'resident' &&
        (view.people[person.id].version
          ? atSite(person)?.split('/')[0]
          : person.id === resident.id
            ? location
            : person.home) === site.id,
    );
    if (view.reservations) {
      const stock = view.stores?.[site.town] ?? view;
      const holder = Object.entries(view.reservations).find(
        ([key]) => key === selected || (selected === site.id && key.split('/')[0] === site.id),
      );
      $('resources').textContent = [
        holder ? 'Reserved by ' + plan.records[holder[1]].name : '',
        stock && (plan.records[site.town]?.tap ?? view.tap).split('/')[0] === site.id
          ? 'Water remaining · ' + stock.water
          : '',
        Object.values(view.people).some((p) => p.workplace === site.id)
          ? 'Town payroll · ' + stock.payroll
          : '',
      ]
        .filter(Boolean)
        .join(' · ');
    }
    if (plan.area) {
      const room = plan.records[selected].kind === 'room' ? selected : null;
      const inside = present.filter(
        (person) => !room || atSite(person) === room || plan.records[atSite(person)].parent === room,
      );
      $('present').innerHTML =
        inside.map((person) => `<button data-id="${person.id}">${person.name}</button>`).join(' ') ||
        'Nobody';
    } else $('present').textContent = present.map((person) => person.name).join(', ') || 'Nobody';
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
      .filter((e) => !$('byPerson').value || $('byPerson').value === e.subject)
      .filter((e) => !$('filter').value || $('filter').value === e.type)
      .map((e) =>
        e.cursor
          ? `<button data-id="${e.subject}"><time>${clock(e.at)}<br>Day ${1 + Math.floor(e.at / day)}</time>
    ${plan.records[e.subject].name} · ${e.type} · ${e.detail} · ${siteOf(plan.records, plan.records[e.to]).name}</button>`
          : `<button data-id="${e.to}"><time>${clock(e.at)}<br>Day ${1 + Math.floor(e.at / day)}</time>
    ${plan.resident.name} ${e.type === 'depart' ? 'left ' + plan.sites[e.from].name + ' for' : 'arrived at'} ${plan.sites[e.to].name}</button>`,
      )
      .join('') || `<p>${history.length ? 'No matching events.' : 'Run or step to start the journey.'}</p>`;
}
function controls() {
  const busy = playing || view?.target != null;
  $('play').textContent = busy ? 'Ⅱ Pause' : '▶ Run';
  $('step').disabled = busy;
  if (view) {
    journey.render(view, busy || pending);
    dispatch(view, busy || pending);
    safety(view, busy || pending);
    cases(view, busy || pending);
  }
  if ($('roadAction')) $('roadAction').disabled = busy;
  for (const el of document.querySelectorAll('#odds input,#odds select,#odds button'))
    el.disabled = busy || pending;
  if ($('ask')) $('ask').disabled = busy;
  if ($('interrupt'))
    $('interrupt').disabled =
      busy || !view.people[selected]?.activity || view.people[selected].activity.kind === 'Interrupted';
  $('status').textContent = view?.target != null ? 'To ' + date(view.target) : playing ? 'Running' : 'Paused';
}
let lastProgress = -Infinity;
worker.onmessage = ({ data }) => {
  pending = false;
  if (data.type === 'error') {
    playing = false;
    replaying = false;
    $('launch').disabled = false;
    saves.error(data.reason);
    if ($('dispatch').open) $('dispatchError').textContent = data.reason;
    if ($('society').open) $('lawNotice').textContent = data.reason;
    journey.error(data.reason);
    controls();
    $('status').textContent = data.reason;
    send('subscribe');
    return;
  }
  const next = update(view, data);
  if (!next) return send('subscribe');
  const changed =
    data.created ||
    data.restored ||
    !view ||
    !!view.reservations !== !!next.reservations ||
    view.plan.seed !== next.plan.seed;
  view = next;
  if (changed) {
    $('byPerson').innerHTML =
      '<option value="">Everyone</option>' +
      Object.keys(view.people)
        .map((id) => `<option value="${id}">${view.plan.records[id].name} · ${id}</option>`)
        .join('');
    $('kind').innerHTML =
      '<option value="">All types</option>' +
      [...new Set(Object.values(view.plan.records).map((p) => p.kind))]
        .sort()
        .map((k) => `<option value="${k}">${k}</option>`)
        .join('');
    $('results').replaceChildren();
    $('search').value = '';
    selected = view.plan.area ? 'world' : view.plan.resident.id;
    $('community').open = !view.plan.area;
    $('kind').value = '';
    $('seed').value = view.plan.seed;
    $('creator').close();
    $('launch').disabled = false;
    delete $('inspect').dataset.id;
  }
  // Consume every delta, but leave time for input during multi-day advances.
  if (view.target !== null && performance.now() - lastProgress < 100) return;
  lastProgress = view.target === null ? -Infinity : performance.now();
  $('clock').textContent = date(view.time);
  atlas.render(view);
  if (changed) {
    atlas.focus(selected);
    $('fit').click();
  }
  inspect();
  controls();
  if (data.type === 'snapshot' || data.events.length) log();
  if (data.checkpoint) {
    saving = false;
    saves.open(data.world, data.revision);
  }
  $('saves').disabled = saving;
  if (data.restored) {
    select(selected);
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
$('byPerson').onchange = $('filter').onchange = log;
$('search').oninput = $('kind').onchange = () => {
  if (view) results(view.plan);
};
for (const id of ['results', 'log', 'inspect', 'roster', 'crumbs'])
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
  send('create', { fixture, seed: $('seed').valueAsNumber });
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
const openCreator = creator(
  (seed, config) => {
    saves.reset();
    send('create', { seed, config });
  },
  () => saves.open(null, 0),
);
$('create').hidden = !fixture;
$('newWorld').hidden = !!fixture;
$('newWorld').onclick = () => {
  playing = false;
  deferred = null;
  if (view) send('pause');
  openCreator(view?.plan);
};
if (fixture) send('create', { fixture, seed: $('seed').valueAsNumber });
else openCreator();
