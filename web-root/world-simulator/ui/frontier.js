import { campCard } from './factions.js';
import { category } from './wilderness.js';
import { route } from '../core/geography.js';

const styles = {
  mine: ['#87512d', 'M-5 -4Q1 -7 6 2M-4 6L1 -3'],
  cave: ['#60574c', 'M-6 4Q0 -13 6 4H2Q0 -3 -2 4Z'],
  vault: ['#505482', 'M-5 -5H5V5H-5ZM-2 0H2M0 -2V2'],
  oilfield: ['#354650', 'M-6 -1L5 -5V4M-4 5L-1 -2L2 5'],
  refinery: ['#905032', 'M-6 5V-2L-1 1V-2L2 0V-6H5V5Z'],
  fuel: ['#a35a13', 'M-5 5V-5H1V5M-5 0H1M1 1Q5 7 5 -1L3 -4'],
  raider: ['#a0392d', 'M-5 5L5 -5M-5 -5L5 5M-3 -5H-5V-3M3 -5H5V-3'],
  habitat: ['#43663b', 'M-3 4Q0 -5 3 4ZM-5 -1V-3M0 -4V-6M5 -1V-3'],
};
const metres = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + ' km' : Math.round(n) + ' m');
const segment = (a, b) => 'M' + a.x + ' ' + a.y + 'L' + b.x + ' ' + b.y;
export function plots(area, unit) {
  return (area.features ?? [])
    .map((s) => {
      const gate = area.towns.find((t) => t.id === s.anchor) ?? area.crossings.find((t) => t.id === s.anchor);
      const color = styles[s.kind][0];
      return `<g class="${category(s)}"><g pointer-events="none">
   ${s.radius ? `<circle cx="${s.x}" cy="${s.y}" r="${s.radius}" fill="${color}" fill-opacity=".12" stroke="${color}" stroke-dasharray="6 5" vector-effect="non-scaling-stroke"/>` : ''}
   ${s.terrain === 'Rock outcrop' ? `<path transform="translate(${s.x} ${s.y})" d="M-76 12L-37 -58L-22 -31L14 -85L71 13Z" fill="#988667"/>` : ''}
   <path d="${segment(gate, s)}" stroke="${color}" stroke-opacity=".65" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>
   </g><g class="overviewPlot" data-id="${s.id}" transform="translate(${s.x} ${s.y}) scale(${unit})"><path d="M0 -5L5 0L0 5L-5 0Z" fill="${color}" stroke="#fff9e2"/></g></g>`;
    })
    .join('');
}

// Inspect the same access graph as the scheduler, including current closures.
// Cache the last query while time advances with the same selection.
let last;
export function approach(view, target) {
  const { plan, closed } = view;
  const key = [target.id, ...closed].join('|');
  if (last?.plan === plan && last.key === key) return last;
  const site = plan.records[target.site] ?? target;
  const from = target.site ? site.id : (site.profile?.partner ?? site.source ?? site.anchor);
  const trip = route(plan, from, target.id, closed);
  last = { plan, key, site, from, trip };
  return last;
}
export function markers(view, target, visible, scale, label, labels, paths) {
  const { area, records } = view.plan;
  if (!area.features?.length) return '';
  const focus = target?.site || target?.anchor ? approach(view, target) : null;
  let html = '';
  if (paths && focus?.trip)
    html += `<path class="trace" pointer-events="none" d="${focus.trip.legs.map((l) => segment(l.a, l.b)).join(' ')}" stroke="#c14d1a" stroke-width="3" vector-effect="non-scaling-stroke"/>`;
  if (scale >= 0.04)
    for (const s of area.features.filter(visible)) {
      if (document.getElementById('atlas').classList.contains('omit-' + category(s))) continue;
      const [color, path] = styles[s.kind];
      const size = Math.min(1, scale * 12);
      html += `<g data-id="${s.id}" transform="translate(${s.x} ${s.y}) scale(${size / scale})"><title>${s.name}</title><circle r="11" fill="${color}" stroke="#fff5d6" stroke-width="2"/><path d="${path}" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></g>`;
      if (labels && scale > 0.09) label(s, s.name, -26, color);
      if (scale < 1.4) continue;
      for (const p of Object.values(records).filter((p) => p.site === s.id)) {
        const parent = records[p.parent];
        html += `<path d="${segment(parent, p)}" pointer-events="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke"/><circle data-id="${p.id}" cx="${p.x}" cy="${p.y}" r="${6 / scale}" fill="${target === p ? '#de561a' : color}" stroke="white" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
        if (labels)
          label(p, p.monsters ? p.monsters + ' · ' + p.species : p.name, p.y < s.y ? -20 : 20, color);
      }
    }
  return html;
}

export function describeSite(s) {
  const p = s.profile;
  if (!p) return '';
  if (p.levels)
    return (
      p.type +
      ' · ' +
      p.levels.length +
      (p.levels.length === 1 ? ' level' : ' levels') +
      ' · ' +
      p.monsters +
      ' monsters'
    );
  if (p.members) return p.type + ' · ' + p.members + ' members';
  return p.type + ' · ' + p.residents + ' inhabitants';
}

export function frontierPanel(view, target, link, metrics) {
  const { site, from, trip } = approach(view, target);
  const { area, records } = view.plan;
  const inside = !!target.site;
  const next = area.features.filter((s) => s.source === site.id);
  const parts = Object.values(records).filter((p) => p.site === site.id);
  const level = (p) => (p.z ? p.z + ' m' : 'Surface');
  const p = site.profile;
  let html = metrics({
    ...(p ? { Variant: p.type } : {}),
    ...(p?.contact
      ? { Inhabitants: p.residents, Power: p.power, 'Surface contact': p.contact, 'Surface teams': p.teams }
      : {}),
    ...(p?.members ? { Members: p.members, Vehicles: p.vehicles } : {}),
    ...(p?.levels
      ? { Levels: p.levels.length, Depth: p.levels.at(-1).depth + ' m', Monsters: p.monsters }
      : {}),
    ...(target.species ? { Habitat: target.species, Here: target.monsters } : {}),
    Terrain: site.terrain,
    ...(site.radius ? { 'Range radius': metres(site.radius) } : {}),
    ...(inside ? { Elevation: level(target) } : {}),
    [inside ? 'From entrance' : site.source ? 'Supply route' : p?.partner ? 'Contact route' : 'Approach']:
      trip ? metres(trip.length) : 'No open route',
  });
  const camp = view.supply?.camps?.[site.id];
  if (camp) html += campCard(camp, (id) => link(records[id]));
  const works = Object.values(view.supply?.works ?? {}).find((w) => [w.id, w.field].includes(site.id));
  const tank = view.supply?.hubs[site.anchor];
  html +=
    '<p>' +
    site.reason +
    (camp
      ? '. Set terms in Supply → Camps.'
      : works || tank?.pump === site.id
        ? '. See Supply for live rates and deliveries.'
        : '. Blueprint only.') +
    '</p>';
  if (works)
    html += metrics({
      Extracted: works.extracted,
      Crude: works.crude,
      Refined: works.refined,
      Stored: works.tank,
    });
  if (tank?.pump === site.id)
    html += metrics({ Fuel: tank.stock, Delivered: tank.received, Sold: tank.sold, Consumed: tank.used });
  if (p?.road) html += link(records[p.road], 'Toll road');
  if (p?.levels)
    html +=
      '<h3>Mine survey</h3>' +
      parts
        .filter((r) => r.species)
        .map((r) => link(r, r.species === 'Empty' ? 'Empty' : r.monsters + ' · ' + r.species))
        .join('');
  html +=
    '<h3>' +
    (inside ? 'Entrance' : site.source ? 'Supplied from' : p?.partner ? 'Surface contact' : 'Access via') +
    '</h3>' +
    link(records[from]);
  if (trip && !inside) html += '<button id="traceRoute">Show full route on map →</button>';
  if (trip)
    html += trip.nodes
      .filter((id) => records[id].ends)
      .map((id) => link(records[id], records[id].kind))
      .join('');
  if (site.anchor !== from) html += link(records[site.anchor], 'Surface access');
  if (site.destination) html += link(records[site.destination], 'Transport connection');
  if (next.length) html += '<h3>Supplies</h3>' + next.map((s) => link(s)).join('');
  if (inside) {
    html +=
      '<h3>Direct connections</h3>' +
      [records[target.parent], ...parts.filter((p) => p.parent === target.id)]
        .map((p) => link(p, level(p)))
        .join('');
  }
  html +=
    '<h3>Site layout</h3>' +
    parts.map((p) => link(p, (p.id === target.id ? 'Selected · ' : '') + level(p))).join('');
  return html;
}
