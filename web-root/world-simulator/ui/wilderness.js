import { surveyPanel, drawSurvey } from './survey.js';
import { costs } from '../blueprint/wilderness.js';
import { season, packPosition } from '../core/ecology.js';
import { garage } from '../core/mobility.js';
import { position } from '../core/world.js';
const palette = {
  plain: '#dbdfac',
  nature: '#b8cd94',
  lake: '#82b9ca',
  ridge: '#c5a586',
  massif: '#aa8c77',
  switchback: '#d2ae8b',
  pass: '#e0c99e',
  hills: '#e2d6b2',
};
const captions = {
  plain: 'Field',
  nature: 'Open country',
  lake: 'Reservoir',
  ridge: 'Ridge',
  massif: 'Massif',
  switchback: 'Switchback',
  pass: 'Pass',
  hills: 'Hills',
};
export function terrain(area) {
  if (!area.tiles) return '';
  return (
    '<g class="terrain">' +
    area.tiles
      .map(
        (t) =>
          `<rect data-id="${t.id}" x="${t.x - 576}" y="${t.y - 576}" width="1152" height="1152" fill="${palette[t.terrain]}" stroke="#978569" stroke-opacity=".35" stroke-width="5"><title>${t.name}</title></rect>`,
      )
      .join('') +
    '</g>'
  );
}
export const category = (s) =>
  ['mine', 'cave', 'vault'].includes(s.kind)
    ? 'portals'
    : s.kind === 'raider'
      ? 'camps'
      : s.kind === 'habitat'
        ? 'animals'
        : 'industry';
const layers = {
  terrain: 'Mosaic terrain',
  borders: 'States',
  roads: 'Roads',
  rail: 'Rail',
  towns: 'Settlements',
  cars: 'Vehicles',
  animals: 'Wildlife',
  tracks: 'Migration trails',
  camps: 'Raiders',
  portals: 'Mines & vaults',
  industry: 'Oil & fuel',
  plants: 'Wild food',
  salvage: 'Wrecks & ruins',
  risk: 'Danger',
  access: 'Road car barriers',
};
export function layersMenu(draw) {
  const b = document.getElementById('landLayers'),
    d = document.getElementById('landMenu');
  d.querySelector('section').innerHTML = Object.entries(layers)
    .map(
      ([key, title]) =>
        `<label><input type="checkbox" name="${key}" ${['risk', 'access', 'tracks'].includes(key) ? '' : 'checked'}> ${title}</label>`,
    )
    .join('');
  d.querySelector('footer').innerHTML = Object.entries(palette)
    .map(([k, c]) => `<span><i style="background:${c}"></i>${captions[k]}</span>`)
    .join('');
  b.onclick = () => d.showModal();
  d.querySelector('button').onclick = () => d.close();
  d.onchange = () => {
    for (const el of d.querySelectorAll('input'))
      document.getElementById('atlas').classList.toggle('omit-' + el.name, !el.checked);
    draw();
  };
  d.onchange();
}
function marker(p, id, scale, color, icon, title) {
  return `<g data-id="${id}" transform="translate(${p.x} ${p.y}) scale(${1 / scale})"><title>${title}</title><circle r="8" fill="${color}" stroke="white" stroke-width="1.4"/><path d="${icon}" stroke="white" stroke-width="1.5" fill="none" stroke-linecap="round"/></g>`;
}
const icons = {
  plant: 'M0 5V-5M0 1Q-5 1 -4 -3M0 3Q5 2 4 -2',
  homestead: 'M-5 0L0 -5L5 0V4H-5Z',
  hulk: 'M-5 2V-1L-2 -4H2L5 -1V2ZM-3 2V4M3 2V4',
  shelter: 'M-4 4V-4H0V0H4V4Z',
  pack: 'M-4 3Q0 -5 4 3ZM-4 -2V-3M0 -4V-5M4 -2V-3',
};
export function wildLayer(w, focus, visible, scale, label) {
  const layer = document.getElementById('fieldLife');
  if (!layer || !w.wild) return;
  const { records: r, area } = w.plan,
    state = w.wild;
  const on = (key) => !document.getElementById('atlas').classList.contains('omit-' + key);
  let html = '';
  if (on('terrain') && (scale > 0.08 || on('access')))
    for (const t of area.tiles) {
      if (!visible(t)) continue;
      if (on('access') && !costs[t.terrain][2])
        html += `<rect x="${t.x - 576}" y="${t.y - 576}" width="1152" height="1152" fill="#a53026" opacity=".22" pointer-events="none"/>`;
      if (label && scale > 0.08 && scale < 1)
        html += `<text x="${t.x}" y="${t.y - 310}" text-anchor="middle" font-size="${12 / scale}" fill="#3b332a" pointer-events="none">${captions[t.terrain]}</text>`;
    }
  for (const site of area.wild) {
    const { id, kind } = site,
      p = state.packs[id];
    if (!on(p ? 'animals' : kind === 'plant' ? 'plants' : kind === 'homestead' ? 'towns' : 'salvage'))
      continue;
    if (p && (!p.population || p.below)) continue;
    if (!p && scale < 0.034 && focus !== id && kind !== 'homestead') continue;
    const at = p ? packPosition(w, id) : site;
    if (p && (on('tracks') || focus === id)) {
      const pts = [...p.trail.map((k) => r[k]), at].map((q) => q.x + ',' + q.y).join(' ');
      html += `<polyline points="${pts}" fill="none" stroke="#704622" stroke-dasharray="4 4" stroke-width="2" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
    }
    if (!visible(at)) continue;
    const danger = ['Wolves', 'Feral dogs', 'Mutant stalkers', 'Burrowers'].includes(site.type);
    if (on('risk') && danger)
      html += `<circle cx="${at.x}" cy="${at.y}" r="1200" fill="#ab3a24" opacity=".25" pointer-events="none"/>`;
    const bird = site.type === 'Vultures';
    if (p && !bird && scale > 0.09)
      for (let j = 1; j < p.population; j++) {
        const a = j * 2.4;
        html += `<circle data-id="${id}" cx="${at.x + Math.cos(a) * Math.sqrt(j) * 16}" cy="${at.y + Math.sin(a) * Math.sqrt(j) * 16}" r="${2.5 / scale}" fill="${danger ? '#9b3920' : '#315e5a'}" stroke="#fffbe9" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
      }
    if (bird && scale > 0.03)
      for (let j = 0; j < p.population; j++) {
        const a = w.time / 65 + j * 2.4;
        html += `<path data-id="${id}" transform="translate(${at.x + Math.cos(a) * (90 + j * 7)} ${at.y + Math.sin(a) * (90 + j * 7)}) scale(${1 / scale})" d="M-4 -2Q-1 -2 0 1Q1 -2 4 -2" fill="none" stroke="#473239" stroke-width="1.6"/>`;
      }
    html += marker(
      at,
      id,
      scale,
      p
        ? danger
          ? '#9b3920'
          : bird
            ? '#594478'
            : '#315e5a'
        : !state.stock[id].amount
          ? '#888074'
          : kind === 'plant'
            ? '#42702d'
            : '#815729',
      bird ? 'M-5 -2Q-1 -2 0 2Q1 -2 5 -2' : icons[kind],
      site.name,
    );
    if (label && (scale > 0.07 || focus === id)) label({ ...at, id }, site.name, -20);
  }
  if (on('animals'))
    for (const [id, c] of Object.entries(state.carcasses))
      if (c.amount && visible(r[id]))
        html += marker(r[id], id, scale, '#522a23', 'M-4 -4L4 4M4 -4L-4 4', 'Carcass');
  if (on('cars'))
    for (const c of Object.values(state.cars)) {
      const at = c.driver ? position(w, c.driver) : r[c.location];
      if (visible(at) && (c.driver || scale > 0.18))
        html += marker(at, c.driver ?? c.owner, scale, '#315578', icons.hulk, c.type + ' · ' + c.fuel + ' L');
    }
  layer.innerHTML = html + drawSurvey(w.plan, focus, scale);
}
export function vehicleInfo(w, id) {
  const c = garage(w, id);
  if (!w.wild) return '';
  if (!c) return '<p>No household vehicle</p>';
  const r = w.plan.records;
  const driver = r[id].pickupDriver ?? id;
  const passenger = r[driver].pickupPassenger;
  const hold = w.people[driver].activity;
  let pickup = '';
  if (passenger && hold?.kind === 'Hold seat') {
    const rider = w.people[passenger],
      partner = id === driver ? passenger : driver;
    const status =
      rider.activity?.kind === 'Interrupted'
        ? 'Passenger delayed'
        : rider.location === hold.to
          ? 'Passenger at door'
          : rider.trip?.to === hold.to
            ? 'Walking to door'
            : 'Waiting for passenger';
    pickup = `<p>Seat held until 07:05 · ${status}<br>${id === driver ? 'Passenger' : 'Driver'} <button data-id="${partner}">${r[partner].name}</button></p>`;
  }
  const riders = c.driver
    ? Object.entries(w.people)
        .filter(([, p]) => p.trip?.ride === c.driver)
        .map(([k]) => r[k].name)
    : [];
  return (
    pickup +
    (riders.length ? '<p>Passengers · ' + riders.join(', ') + '</p>' : '') +
    (w.wild.carry[id] ? '<p>Carrying ' + w.wild.carry[id] + ' to vehicle</p>' : '') +
    `<p><b>Shared ${c.type} · ${c.fuel} L · ${c.condition}%</b><br>${c.seats} seats · ${c.cargo}/${c.capacity} cargo · ${(c.metres / 1000).toFixed(1)} km<br>${c.driver ? 'Driven by ' + r[c.driver].name : 'Parked at ' + r[c.location].name}</p>`
  );
}
export function wildPanel(w, o, link, metrics) {
  if (!w.wild) return '';
  const s = w.wild,
    r = w.plan.records,
    p = s.packs[o.id],
    b = s.stock[o.id];
  if (o.kind === 'world') {
    const all = w.plan.area.wild;
    const sum = (set, key) => Object.values(set).reduce((n, b) => n + b[key], 0);
    const activity = metrics({
      ...(w.plan.area.config.pressure === 'Seasonal'
        ? {
            Season: season(s.hour),
            Contacts: sum(s.packs, 'contacts'),
            Displacements: sum(s.packs, 'displacements'),
          }
        : {}),
      Animals: sum(s.packs, 'population'),
      Births: sum(s.packs, 'births'),
      Losses: sum(s.packs, 'deaths'),
      Migrations: sum(s.packs, 'migrations'),
      Carcasses: Object.values(s.carcasses).filter((c) => c.amount).length,
      'Resident collections': sum(s.stock, 'picked'),
      'Wildlife consumption': sum(s.stock, 'eaten'),
      Regrowth: sum(s.stock, 'grown'),
      'Vehicle journeys': sum(s.cars, 'trips'),
      'Fuel used': sum(s.cars, 'spent') + ' L',
      Repairs: sum(s.cars, 'repairs'),
      Refills: sum(s.cars, 'refills'),
    });
    return (
      metrics({
        'Mosaic cells': w.plan.area.tiles.length,
        'Household vehicles': Object.keys(s.cars).length,
        'Moving groups': Object.values(s.packs).filter((g) => g.population).length,
        'Unclaimed sites': w.plan.area.features.filter((f) => f.parent === 'world').length,
      }) +
      activity +
      '<h3>Out in the wasteland</h3>' +
      s.events
        .slice(0, 4)
        .map((e) => '<p>Day ' + (1 + Math.floor(e.hour / 24)) + ' · ' + e.text + '</p>')
        .join('') +
      all
        .filter((t) => ['pack', 'homestead'].includes(t.kind))
        .map((t) => link(t, s.packs[t.id]?.behavior ?? 'Independent farm'))
        .join('')
    );
  }
  if (o.kind === 'cell') {
    const names = ['Foot', 'Buggy', 'Road car'];
    return (
      metrics({
        Terrain: captions[o.terrain],
        Jurisdiction: o.parent === 'world' ? 'Unclaimed' : r[o.parent].name,
        ...Object.fromEntries(
          costs[o.terrain].map((v, i) => [names[i], v ? '×' + v + ' travel time' : 'Blocked']),
        ),
        Carrion: s.carcasses[o.id]?.amount ?? 0,
      }) +
      surveyPanel(w.plan, o) +
      w.plan.area.wild
        .filter((t) => (s.packs[t.id]?.cell ?? t.cell) === o.id)
        .map((t) => link(t, t.kind))
        .join('')
    );
  }
  if (p)
    return (
      metrics({
        Group: o.type,
        ...(p.contacts !== undefined
          ? {
              Season: season(s.hour),
              Contacts: p.contacts,
              Displacements: p.displacements,
              ...(o.type === 'Burrowers'
                ? { Emergences: p.emergences, Position: p.below ? 'Underground' : 'Surface' }
                : {}),
            }
          : {}),
        Population: p.population,
        Births: p.births,
        Losses: p.deaths,
        Hunts: p.kills,
        Behavior: p.behavior,
        Health: p.health,
        Hunger: p.hunger,
        Migrations: p.migrations,
      }) +
      (p.den && o.type === 'Burrowers' ? link(r[p.den], 'Den') : '') +
      link(r[p.home], 'Territory') +
      link(r[p.cell], 'Current leg') +
      (p.goal ? link(r[p.goal], 'Goal') : '') +
      '<button id="trackPack">Follow group</button>'
    );
  if (b)
    return (
      metrics({
        Contents: b.item,
        Available: b.amount,
        Capacity: b.capacity,
        ...(o.kind === 'plant' ? { Stage: b.stage } : {}),
        Collected: b.picked,
        'Eaten by wildlife': b.eaten,
        Regrown: b.grown,
      }) +
      link(r[o.cell], 'Terrain') +
      (b.occupant ? link(r[b.occupant], 'Occupied by') : '')
    );
  return '';
}
