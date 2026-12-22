import { returnDistance } from '../core/encounters.js';
import { path } from '../core/geography.js';
import { campMarkers } from './factions.js';
import { crossings, gateWindow } from '../core/rail.js';
import { board, trains } from './rail.js';
import { terrain, wildLayer, wildPanel } from './wilderness.js';
import { marketPanel, shipments } from './market.js';
import { gridBase, drawGrid, bypass } from './grid.js';
import { studies } from '../blueprint/research.js';
import { plots, markers, frontierPanel, describeSite } from './frontier.js';
import { region, choices, defaults } from '../blueprint/region.js';
import { symbol } from './places.js';
import { position, travelerPosition } from '../core/world.js';

const $ = (id) => document.getElementById(id);
const km = (n) => (n / 1000).toFixed(1) + ' km';
const hours = (n) => (n / 4500).toFixed(1) + ' h on foot';
const colors = ['#d6b576', '#80aa95', '#c8906d', '#98a8bc', '#b4b875', '#c69ea2'];
const line = (a, b) => 'M' + a.x + ' ' + a.y + ' L' + b.x + ' ' + b.y;
export function geography(area, records) {
  const byId = Object.fromEntries(area.towns.map((t) => [t.id, t]));
  const { x, y, width, height } = area.bounds;
  const span = Math.max(width, height * 1.4);
  const unit = span / 740;
  const states = area.states
    .map(
      (s, i) =>
        `<rect data-id="${s.id}" x="${s.x - s.width / 2}" y="${s.y - s.height / 2}" width="${s.width}" height="${s.height}" rx="230" fill="${colors[i % colors.length]}" fill-opacity=".37" stroke="#757356" stroke-width="${unit}" stroke-dasharray="${unit * 5} ${unit * 3}"/>`,
    )
    .join('');
  const land = area.land
    .map(
      (p) =>
        `<g transform="translate(${p.x} ${p.y}) scale(${p.radius / 100})">${
          p.lake
            ? '<path d="M-87 30Q-75 -83 1 -42T82 17Q68 50 10 42T-87 30" fill="#81b2ad" stroke="#609b99" stroke-width="6"/>'
            : '<path d="M-95 48L-49 -24L-18 7L13 -68L85 47Z" fill="#aaa079"/><path d="M13 -68L9 48H85Z" fill="#867e62"/><path d="M-5 -25L13 -68L36 -25L12 -37Z" fill="#f6eac9"/>'
        }</g>`,
    )
    .join('');
  const roads = area.crossings
    ? gridBase(area)
    : area.roads
        .map((r) => {
          const [a, b] = r.ends.map((id) => byId[id]);
          const d = line(a, r) + ' L' + b.x + ' ' + b.y;
          return `<g data-id="${r.id}" data-road="${r.id}">
    ${r.kind === 'bridge' ? `<ellipse cx="${r.x}" cy="${r.y}" rx="175" ry="110" fill="#74aaa8"/>` : ''}
    <path d="${d}" fill="none" stroke="#fff9dc" stroke-width="5" vector-effect="non-scaling-stroke"/>
    <path class="highway" d="${d}" fill="none" stroke="${r.kind === 'pass' ? '#ab6e41' : '#8b744b'}" stroke-width="2" vector-effect="non-scaling-stroke"/>
    <path d="${d}" stroke="transparent" fill="none" stroke-width="12" vector-effect="non-scaling-stroke"/></g>`;
        })
        .join('');
  const stop = (id) => records?.[byId[id].station] ?? byId[id];
  const rail = area.rails
    .map(
      ([a, b]) =>
        `<path d="${line(stop(a), stop(b))}" fill="none" stroke="#294543" stroke-dasharray="6 4" stroke-width="2" vector-effect="non-scaling-stroke" pointer-events="none"/>`,
    )
    .join('');
  const labels = area.states
    .map(
      (s) =>
        `<g data-id="${s.id}" transform="translate(${s.x} ${s.y - s.height / 2 + 420}) scale(${unit})"><text text-anchor="middle" font-weight="700" font-size="16" fill="#203e35" stroke="#f6f1d9" stroke-width="4" paint-order="stroke">${s.name}</text></g>`,
    )
    .join('');
  const dots = area.towns
    .map(
      (t) => `<g data-id="${t.id}" transform="translate(${t.x} ${t.y}) scale(${unit})">
 ${t.population ? `<circle r="${t.kind === 'city' ? 7 : t.kind === 'town' ? 4.5 : 3.5}" fill="${t.kind === 'city' ? '#114d47' : t.kind === 'farm' ? '#8c6425' : '#298672'}" stroke="#fff9e2" stroke-width="2"/>` : '<path d="M-4 -4L4 4M-4 4L4 -4" stroke="#94432d" stroke-width="2.6"/>'}
 </g>`,
    )
    .join('');
  return `<rect x="${x - width}" y="${y - height}" width="${width * 2}" height="${height * 2}" fill="#ece5cd"/>
 ${terrain(area)}<g class="borders">${states}</g><g pointer-events="none">${area.tiles ? '' : land}</g><g class="roads">${roads}</g><g class="rail">${rail}</g>${plots(area, unit)}
 <g class="overview"><g class="towns">${dots}</g><g class="stateNames">${labels}</g></g>`;
}

const labels = {
  government: 'Local government',
  arms: 'Weapon supply',
  ownership: 'Civilian ownership',
  enforcement: 'Enforcement',
  corruption: 'Corruption',
  severity: 'Sentencing',
  crime: 'Local crime',

  size: 'Region',
  states: 'States',
  cities: 'Cities',
  spacing: 'State spacing',
  density: 'Settlement density',
  population: 'Households',
  household: 'Household size',
  recovery: 'Civilization',
  terrain: 'Geography',
  roads: 'Road network',
  wilderness: 'Mosaic wilderness',
  service: 'Passenger service',
  energy: 'Energy supply',
  crews: 'Dispatch staffing',
  traction: 'Train fuel',
  walking: 'Walking tolerance',
  motoring: 'Household vehicles',
  pressure: 'Ecology',
  resources: 'Starting supplies',
  frontier: 'Frontier farms',
  industry: 'Regional industry',
  underground: 'Mines, caves & vaults',
  fuel: 'Oil & fuel',
  raiders: 'Raider camps',
  wildlife: 'Wildlife ranges',
  vaultLife: 'Vault society',
  mineSize: 'Mine size',
  mineLife: 'Mine inhabitants',
  raiderStyle: 'Raider group',
  relations: 'Camp relations',
};
export function creator(start, library) {
  const form = $('setup'),
    dialog = $('creator');
  const sections = [
    ['Geography', 'size states cities spacing density terrain'],
    ['Settlements', 'population household recovery resources frontier industry'],
    ['Travel and energy', 'roads wilderness walking motoring service fuel energy traction crews'],
    [
      'Wildlife and frontier',
      'wildlife pressure underground vaultLife mineSize mineLife raiders raiderStyle relations',
    ],
    ['Public safety', 'government arms ownership enforcement corruption severity crime'],
  ];
  const control = (key) => `<label>${labels[key]}
 ${
   key === 'states'
     ? '<input name="states" type="number" min="1" max="12" value="5" required>'
     : `<select name="${key}">${choices[key].map((option) => `<option ${option === defaults[key] ? 'selected' : ''}>${option}</option>`).join('')}</select>`
 }</label>`;
  $('options').innerHTML = sections
    .map(
      ([title, keys]) =>
        `<fieldset><legend>${title}</legend>${keys.split(' ').map(control).join('')}</fieldset>`,
    )
    .join('');
  form.elements.service.closest('fieldset').querySelector('legend').after(form.querySelector('.rail'));
  const f = form.elements;
  f.relations.value = 'Local vote';
  const study = $('study');
  for (const item of studies) study.add(new Option(item.title, item.id));
  function loadSettings(config) {
    for (const [key, val] of Object.entries(config)) if (key !== 'rail') f[key].value = val;
    f.rail.checked = config.rail;
  }
  function custom() {
    study.value = '';
    $('question').hidden = true;
  }
  let draft;
  function preview() {
    f.states.disabled = f.size.value !== 'Custom';
    if (!form.checkValidity()) {
      draft = null;
      $('launch').disabled = true;
      return;
    }
    const config = Object.fromEntries(Object.keys(choices).map((k) => [k, f[k].value]));
    config.states = f.states.disabled ? 5 : f.states.valueAsNumber;
    config.rail = f.rail.checked;
    for (const key of ['vaultLife', 'mineSize', 'mineLife']) f[key].disabled = config.underground === 'Off';
    f.raiderStyle.disabled = config.raiders === 'Off';
    f.wilderness.disabled = config.roads !== 'Mosaic';
    for (const k of ['walking', 'motoring', 'pressure'])
      f[k].disabled = f.wilderness.disabled || config.wilderness === 'Legacy';
    for (const k of ['government', 'arms', 'ownership', 'enforcement', 'corruption', 'severity', 'crime'])
      f[k].disabled = f.walking.disabled || (k !== 'government' && config.government === 'Legacy');
    f.service.disabled = !config.rail || f.walking.disabled || config.government === 'Legacy';
    f.energy.disabled = f.service.disabled || config.service === 'Off' || config.fuel === 'Off';
    f.crews.disabled = f.energy.disabled || config.energy === 'Off';
    f.traction.disabled = f.crews.disabled;
    f.relations.disabled = f.raiderStyle.disabled || f.traction.disabled || config.traction !== 'Depot';
    draft = region(f.seed.valueAsNumber, config);
    const { states, towns, population, bounds, roads } = draft;
    if (f.states.disabled) f.states.value = states.length;
    const { x, y, width, height } = bounds;
    $('preview').setAttribute('viewBox', [x - width / 2, y - height / 2, width, height].join(' '));
    $('preview').innerHTML = geography(draft);
    const hubs = towns.filter((t) => t.kind === 'city').length;
    const vacant = towns.filter((t) => !t.population).length;
    $('summary').innerHTML = [
      [states.length, 'States'],
      [hubs, 'Cities'],
      [towns.length - hubs, 'Towns & farms'],
      [population, 'Residents'],
    ]
      .map(([n, label]) => `<div><strong>${n}</strong>${label}</div>`)
      .join('');
    $('span').textContent =
      km(width - (draft.crossings ? 0 : 1800)) +
      ' × ' +
      km(height - (draft.crossings ? 0 : 1800)) +
      ' · ' +
      vacant +
      ' abandoned · ◆ ' +
      draft.features.length +
      ' frontier sites';
    $('sample').textContent = roads[0].name + ' · ' + km(roads[0].metres) + ' · ' + hours(roads[0].metres);
    const samples = draft.features.filter((s) => s.profile);
    $('variants').hidden = !samples.length;
    $('profiles').innerHTML = samples
      .map((s) => '<p><b>' + s.name + '</b><br>' + describeSite(s) + '</p>')
      .join('');
    $('launch').disabled = false;
  }
  function random() {
    custom();
    f.seed.value = crypto.getRandomValues(new Uint32Array(1))[0];
    preview();
  }
  $('randomize').onclick = random;
  $('openSlots').onclick = library;
  form.oninput = (event) => {
    const item = event.target === study && studies.find((s) => s.id === study.value);
    if (item) {
      loadSettings(item.config);
      f.seed.value = item.seed;
      $('question').textContent = item.question;
      $('question').hidden = false;
    } else custom();
    preview();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    preview();
    if (draft) {
      $('launch').disabled = true;
      start(
        draft.seed,
        draft.tiles
          ? { traction: 'Independent', energy: 'Off', service: 'Off', government: 'Legacy', ...draft.config }
          : { ...draft.config, wilderness: 'Legacy' },
      );
    }
  };
  $('back').onclick = () => dialog.close();
  dialog.oncancel = (e) => {
    if ($('back').hidden) e.preventDefault();
  };
  return (world) => {
    $('back').hidden = !world;
    $('openSlots').hidden = !!world;
    if (world?.area)
      loadSettings({
        ...defaults,
        government: 'Legacy',
        service: 'Off',
        energy: 'Off',
        traction: 'Independent',
        wilderness: world.area.tiles ? 'Living' : 'Legacy',
        ...world.area.config,
      });
    random();
    dialog.showModal();
  };
}

export function regionLayer(plan) {
  return (
    geography(plan.area, plan.records) +
    '<g id="local"></g><g id="rooms"></g><g id="travelers"></g><g id="fieldLife"></g><g id="captions"></g>'
  );
}

export function drawRegion(view, focus, x, y, scale, w, h) {
  const { plan } = view,
    { area, records } = plan;
  const visible = (p) =>
    Math.abs(p.x - x) < w / (2 * scale) + 400 && Math.abs(p.y - y) < h / (2 * scale) + 400;
  const towns = area.towns.filter(visible);
  const detail = scale > 0.17;
  const overview = scale < 0.065;
  const svg = $('atlas');
  svg.querySelector('.overview').style.display = overview ? '' : 'none';
  svg.querySelector('.stateNames').style.display = $('labels').checked ? '' : 'none';
  if (area.crossings) drawGrid(view, x, y, w, h, scale, focus, $('paths').checked);
  else
    for (const g of svg.querySelectorAll('[data-road]'))
      g.classList.toggle('closed', view.closed.includes(g.dataset.road));
  const local = $('local');
  const key = detail ? towns.map((t) => t.id).join('|') : '';
  if (local.dataset.key !== key) {
    local.dataset.key = key;
    const ids = new Set(towns.map((t) => t.id));
    const streets = plan.streets.filter(
      ([a, b]) =>
        (ids.has(records[a].town) && ids.has(records[b].town)) ||
        (ids.has(a) && records[b].town === a) ||
        (ids.has(b) && records[a].town === b),
    );
    local.innerHTML = !detail
      ? ''
      : `<path d="${streets.map(([a, b]) => line(records[a], records[b])).join(' ')}" stroke="#fff9e6" stroke-width="7" fill="none"/>` +
        Object.values(records)
          .filter((p) => ids.has(p.parent))
          .map(symbol)
          .join('');
  }
  const buildings =
    scale >= 4
      ? Object.values(records).filter(
          (p) =>
            p.kind === 'building' &&
            Math.abs(p.x - x) < w / (2 * scale) + 16 &&
            Math.abs(p.y - y) < h / (2 * scale) + 16,
        )
      : [];
  const rooms = $('rooms');
  const roomKey = focus + '|' + buildings.map((p) => p.id).join('|');
  if (rooms.dataset.key !== roomKey) {
    rooms.dataset.key = roomKey;
    rooms.innerHTML = buildings
      .map((b) => {
        const inside = Object.values(records).filter((r) => r.id.startsWith(b.id + '/'));
        return `<g transform="translate(${b.x} ${b.y})">
       ${inside
         .filter((r) => r.kind === 'room')
         .map(
           (r) =>
             `<rect data-id="${r.id}" x="-9" y="${r.y - b.y - 4}" width="18" height="8" fill="#ffedc2" stroke="#655640" stroke-width=".4"/>`,
         )
         .join('')}
       ${inside
         .filter((r) => r.kind !== 'room')
         .map(
           (r) =>
             `<rect data-id="${r.id}" x="${r.x - b.x - 1.35}" y="${r.y - b.y - 0.85}" width="2.7" height="1.7" rx=".3" fill="${r.id === focus ? '#c34e16' : r.kind === 'door' ? '#ac8652' : '#377069'}"><title>${r.name}</title></rect>`,
         )
         .join('')}
     </g>`;
      })
      .join('');
  }
  const actor = view.people[focus];
  const trip = actor?.trip;
  let travelers = '';
  if (trip && $('paths').checked)
    travelers = `<polyline fill="none" points="${trip.nodes.map((id) => records[id].x + ',' + records[id].y).join(' ')}" stroke="#197155" stroke-width="4" vector-effect="non-scaling-stroke" stroke-dasharray="6 5"/>`;
  const target = records[focus];
  if (detail && target?.town && !actor)
    travelers += `<circle cx="${target.x}" cy="${target.y}" r="${12 / scale}" fill="none" stroke="#bc5026" stroke-width="2" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
  if ($('people').checked)
    for (const [id, p] of Object.entries(view.people)) {
      if (!detail && id !== focus && !p.trip?.nodes.some((node) => node.startsWith('road:'))) continue;
      const a = position(view, id);
      if (visible(a))
        travelers += `<circle data-id="${id}" cx="${a.x}" cy="${a.y}" r="${(id === focus ? 8 : detail ? 5 : 3) / scale}" fill="${id === focus ? '#ce501e' : '#126061'}" stroke="white" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`;
    }
  if (view.traveler && $('people').checked) {
    const { trip } = view.traveler;
    const point = travelerPosition(view);
    if (trip && $('paths').checked) {
      const points = trip.nodes.map((id) => records[id]);
      if (trip.turn) {
        // The stored path is still the outward itinerary. Stop the line at the returning traveler.
        let remaining = returnDistance(trip, view.time);
        points.length = 1;
        for (const { b, metres } of path(view.plan, trip.nodes).legs) {
          if (remaining <= metres) break;
          points.push(b);
          remaining -= metres;
        }
        points.push(point);
      }
      travelers += `<polyline fill="none" points="${points.map((p) => p.x + ',' + p.y).join(' ')}" stroke="#703673" stroke-width="3" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
    }
    travelers += `<g id="travelerPin" transform="translate(${point.x} ${point.y}) scale(${1 / scale})" pointer-events="none"><path d="M0 0L-10 -13A12 12 0 1 1 10 -13Z" fill="#703673" stroke="white" stroke-width="2"/><text y="-15" fill="white" font-size="13" font-weight="bold" text-anchor="middle">T</text></g>`;
  }
  $('travelers').innerHTML =
    trains(view, scale) +
    travelers +
    campMarkers(view, scale, focus, $('paths').checked) +
    shipments(view, focus, scale, $('paths').checked);
  const captions = [];
  const occupied = [];
  function label(p, text, dy, fill = '#244b42') {
    const cy = p.y * scale + dy;
    if (
      p.id !== focus &&
      occupied.some(
        (other) =>
          Math.abs(cy - other.cy) < 24 &&
          Math.abs(p.x * scale - other.cx) < (text.length + other.n) * 3.7 + 18,
      )
    )
      return;
    occupied.push({ cy, cx: p.x * scale, n: text.length });
    const width = text.length * 7.4 + 16;
    captions.push(
      `<g data-id="${p.id}" transform="translate(${p.x} ${p.y}) scale(${1 / scale}) translate(0 ${dy})"><rect x="${-width / 2}" y="-11" width="${width}" height="22" fill="${fill}" rx="5"/><text text-anchor="middle" y="4" font-size="12" font-weight="600" fill="white">${text}</text></g>`,
    );
  }
  svg.classList.toggle('plotDetail', scale >= 0.04);
  captions.push(markers(view, target, visible, scale, label, $('labels').checked, $('paths').checked));
  const settlements = !svg.classList.contains('omit-towns');
  if (settlements && !overview)
    for (const t of towns) {
      if ($('labels').checked) label(t, t.name, -16, t.population ? '#204f47' : '#8a5338');
      captions.push(
        `<circle data-id="${t.id}" cx="${t.x}" cy="${t.y}" r="${7 / scale}" fill="#286257" stroke="white" vector-effect="non-scaling-stroke" stroke-width="2"/>`,
      );
    }
  if (settlements && detail && $('labels').checked && scale > 1.9)
    for (const p of Object.values(records))
      if (p.kind === 'building' && visible(p)) label(p, p.name, p.direction * (20 * scale + 10));
  if (actor && $('people').checked && $('labels').checked)
    label({ ...position(view, focus), id: focus }, records[focus].name, -24, '#aa481c');
  wildLayer(view, focus, visible, scale, $('labels').checked ? label : null);
  $('captions').innerHTML = captions.join('');
  const m =
    [20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2].find((n) => n * scale < 108) ?? 1;
  $('scale').style.width = m * scale + 'px';
  $('scale').textContent = m >= 1000 ? m / 1000 + ' km' : m + ' m';
}

export function directory(view, id) {
  const { plan, people, stores, closed } = view;
  const { area, records } = plan;
  const r = records[id];
  const link = (item, detail = '') =>
    `<button data-id="${item.id}">${item.name}<span>${detail}</span></button>`;
  const town = (t) =>
    link(t, t.kind + ' · ' + t.condition + ' · ' + t.population + ' people · ' + t.industry);
  const metrics = (rows) =>
    '<dl>' +
    Object.entries(rows)
      .map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`)
      .join('') +
    '</dl>';
  const roads = area.roads.filter((e) => e.ends.includes(id));
  const route = (e) => link(e, (closed.includes(e.id) ? 'Closed · ' : '') + e.kind + ' · ' + km(e.metres));
  const header = `<small>${r.kind}</small><h2>${r.name}</h2>`;
  let html = '';
  const frontier = area.features ?? [];
  if ((r.cell && !r.anchor) || r.kind === 'cell')
    return header + '<div class="related">' + wildPanel(view, r, link, metrics) + '</div>';
  if (r.anchor || r.site) html = frontierPanel(view, r, link, metrics);
  else if (id === 'world') {
    html = metrics({
      Seed: plan.seed,
      Region: area.config.size,
      ...(area.crossings ? { 'Mosaic roads': area.roads.length, Junctions: area.crossings.length } : {}),
      Residents: area.population,
      Settlements: area.towns.length,
      Water: view.water,
      Payroll: view.payroll,
    });
    if (area.crossings)
      html +=
        '<p>Zoom into a state to select a road segment. Closed roads are dashed red. Select one to see the detour in green.</p>' +
        closed.map((id) => route(records[id])).join('');
    html +=
      '<h3>States</h3>' +
      area.states
        .map((s) =>
          link(s, s.industry + ' · ' + area.towns.filter((t) => t.parent === s.id).length + ' settlements'),
        )
        .join('');
  } else if (r.kind === 'state') {
    const places = area.towns.filter((t) => t.parent === id);
    html =
      metrics({
        Economy: r.industry,
        Residents: places.reduce((n, t) => n + t.population, 0),
        Span: km(r.width) + ' × ' + km(r.height),
      }) +
      '<h3>Settlements</h3>' +
      places.map(town).join('');
  } else if (r.kind === 'crossing') {
    html =
      '<h3>Connecting roads</h3>' +
      roads.map(route).join('') +
      area.towns
        .filter((t) => t.gate === id)
        .map(town)
        .join('');
  } else if (r.ends) {
    const alternate = area.crossings ? bypass(view, r) : null;
    const gates = (crossings(plan).get(id) ?? [])
      .map((g) => {
        const window = gateWindow(g, view.time, view.supply.holds[g.line.id]);
        return (
          '<p>Level crossing · ' +
          g.line.id +
          ' · ' +
          (!window
            ? 'Service ended'
            : window.close <= view.time
              ? 'Closed for ' + (window.clear - view.time) + ' s'
              : 'Next closure in ' + Math.ceil((window.close - view.time) / 60) + ' min') +
          '</p>'
        );
      })
      .join('');
    html =
      metrics({
        Length: km(r.metres),
        ...(area.crossings ? { 'Without segment': alternate ? km(alternate.length) : 'Isolated' } : {}),
        Travel: hours(r.metres),
        Access: closed.includes(id) ? 'Closed' : 'Open',
      }) +
      gates +
      `<button id="roadAction">Experiment · ${closed.includes(id) ? 'Reopen road' : 'Close to new trips'}</button><p>Travelers already on a journey can finish it.</p>` +
      r.ends.map((key) => (area.crossings ? link(records[key]) : town(records[key]))).join('') +
      (alternate
        ? '<h3>Alternate route</h3>' +
          alternate.nodes
            .filter((k) => records[k].ends)
            .map((k) => route(records[k]))
            .join('')
        : '') +
      '<h3>Travelers</h3>' +
      Object.keys(people)
        .filter((key) => people[key].trip?.nodes.includes(id))
        .map((key) => link(records[key]))
        .join('');
  } else {
    const water = r.tap ? records[records[r.tap].town] : null;
    html = metrics({
      Status: r.condition,
      Economy: r.industry,
      Population: r.population,
      Households: r.families.length,
      Payroll: stores[id].payroll,
      Water: water ? stores[water.id].water + ' · ' + water.name : 'None',
    });
    const residents = Object.keys(people).filter((key) => records[key].town === id);
    if (r.employer) html += '<h3>Regional employer</h3>' + town(records[r.employer]);
    html +=
      '<h3>Residents</h3>' +
      residents
        .map((key) =>
          link(records[key], records[key].occupation + ' · ' + (people[key].activity?.kind ?? 'Ready')),
        )
        .join('');
    const incoming = Object.keys(people).filter(
      (key) => records[key].town !== id && records[people[key].job].town === id,
    );
    if (incoming.length)
      html +=
        '<h3>Incoming workers</h3>' +
        incoming.map((key) => link(records[key], records[records[key].town].name)).join('');
    html +=
      (r.field ? link(records[r.field], 'Farm terrain') : '') +
      '<h3>Connections</h3>' +
      (r.gate
        ? link(records[r.gate], 'Mosaic grid') +
          area.roads
            .filter((e) => e.ends.includes(r.gate))
            .map(route)
            .join('')
        : roads.map(route).join(''));
    if (r.station) {
      html +=
        (board(view, r.station) || '<h3>Rail links · no passenger service</h3>') +
        area.rails
          .filter((edge) => edge.includes(id))
          .map((edge) => town(records[edge.find((key) => key !== id)]))
          .join('');
    }
    html +=
      '<h3>Sites</h3>' +
      Object.values(records)
        .filter((p) => p.parent === id)
        .map((p) => link(p, p.kind))
        .join('');
  }
  html += marketPanel(view, id, link, metrics);
  if (id === 'world') html += board(view) + wildPanel(view, r, link, metrics);
  const sites = frontier.filter(
    (s) => id === 'world' || s.parent === id || s.anchor === id || s.profile?.partner === id,
  );
  if (sites.length)
    html +=
      '<h3>Frontier sites · ' +
      sites.length +
      '</h3>' +
      sites.map((s) => link(s, describeSite(s) || records[s.anchor].name)).join('');
  return header + '<div class="related">' + html + '</div>';
}
