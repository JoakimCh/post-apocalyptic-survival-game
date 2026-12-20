import { siteOf, search } from '../blueprint/community.js';

const $ = (id) => document.getElementById(id);
const colors = {
  home: '#a85338',
  'Care desk': '#aa5053',
  'Meal counter': '#bd782b',
  'Water tap': '#347777',
  'Trade counter': '#517675',
};

export function outdoor(records) {
  return Object.values(records).filter((p) => !p.parent || p.parent === 'town');
}

export function symbol(p) {
  const roof = colors[p.use] ?? '#736b58';
  const sign = { 'Care desk': '+', 'Meal counter': 'D', 'Water tap': 'W', 'Trade counter': 'T' }[p.use];
  const shapes = {
    building: `<g transform="scale(1 ${-p.direction})">
      <path fill="#554431" opacity=".25" d="M-9 -18h23v21h-23z"/>
      <rect x="-11" y="-18" width="22" height="18" rx="1" fill="${roof}" stroke="#574737"/>
      <path d="M-11 -9h22v9h-22z" fill="#382c22" opacity=".25"/>
      <path d="M-11 -9h22" stroke="#ffeac2"/>
      <path d="M-3 0h6" stroke="#fff6db" stroke-width="3"/>
      <rect x="5" y="-15" width="3" height="4" fill="#514537"/>
    </g>${sign ? `<text y="${9 * p.direction + 4}" text-anchor="middle" fill="white" font-weight="bold" font-size="12">${sign}</text>` : ''}`,
    ruin: '<path d="M-11 -9h22v18h-22z" fill="#b39b82"/><path d="M-11 2v-11h13m9 5v13h-10m-4 -6 -4 -5" fill="none" stroke="#6e5b4d" stroke-width="3"/>',
    wreck:
      '<g transform="rotate(18)"><rect x="-9" y="-5" width="18" height="10" rx="2" fill="#9e4f28" stroke="#594638"/><rect x="-2" y="-4" width="6" height="8" fill="#423e34"/><path d="M-7 -6h4m6 0h4m-14 12h4m6 0h4" stroke="#322d28" stroke-width="3"/></g>',
    town: '<circle r="8" fill="#184c45" stroke="white" stroke-width="2"/><circle r="3" fill="white"/>',
    junction: '<circle r="5" fill="#fcf0ce" stroke="#977f58" stroke-width="1.5"/>',
    plot: `<rect x="-58" y="-44" width="116" height="88" fill="#a57c47" stroke="#fff3ce" stroke-width="4"/>
      ${Array.from({ length: 10 }, (_, i) => `<path stroke="#dabc55" stroke-width="7" d="M${i * 11 - 50} -39v78"/>`).join('')}`,
  };
  return `<g data-id="${p.id}" transform="translate(${p.x} ${p.y}) ${p.town && p.kind === 'plot' ? 'scale(.32)' : ''}">${shapes[p.kind]}</g>`;
}

function describe(plan, item) {
  const site = siteOf(plan.records, item);
  if (item.town) return item.kind + ' · ' + plan.records[item.town].name;
  return item.kind + (site === item ? '' : ' · ' + site.name);
}

function link(plan, p) {
  return `<button data-id="${p.id}">${p.name}<span>${describe(plan, p)}</span></button>`;
}

export function results(plan) {
  const query = $('search').value;
  const kind = $('kind').value;
  const list = search(plan.records, query).filter((p) => !kind || p.kind === kind);
  $('results').innerHTML =
    kind || query.trim() ? list.map((p) => link(plan, p)).join('') || '<p>No matches</p>' : '';
}

// A cutaway of the same rooms used for access checks. Orient the entrance at the bottom.
function floor(site, items, selected) {
  const detail = items.filter((p) =>
    ['door', 'room', 'object', 'container', 'service', 'bed'].includes(p.kind),
  );
  return `<svg class="floor" viewBox="-12 -20 24 24" aria-label="Ground floor of ${site.name}">
    <rect x="-9" y="-16" width="18" height="16" fill="#efe3c6" stroke="#5a5041" stroke-width=".45"/>
    <path d="M-9 -8h8m2 0h8M-1 0h2" stroke="#5a5041" stroke-width=".38"/>
    ${detail
      .map((p) => {
        const x = (p.x - site.x) * 1.45,
          y = -(p.y - site.y) * site.direction;
        const label = p.name === 'Interior door' ? 'Door' : p.name;
        const room = p.kind === 'room',
          door = p.kind === 'door';
        return `<g data-id="${p.id}" transform="translate(${x} ${y})">
        <rect x="-2.7" y="-1.24" width="5.4" height="2.48" rx=".35" fill="${selected === p.id ? '#b04a1d' : room ? '#e0cdab' : door ? '#6c604e' : '#315e52'}"/>
        <text y=".25" text-anchor="middle" fill="${room && selected !== p.id ? '#362f24' : 'white'}" font-size=".73" textLength="${Math.min(4.9, label.length * 0.4)}" lengthAdjust="spacingAndGlyphs">${label}</text></g>`;
      })
      .join('')}
    </svg>`;
}

export function placePanel(plan, selected) {
  const { records } = plan;
  const item = records[selected],
    site = siteOf(records, item);
  const items = Object.values(records).filter((p) => siteOf(records, p) === site);
  const related = site.kind === 'town' ? outdoor(records).filter((p) => p.parent === site.id) : items;
  const links = plan.streets
    .filter((edge) => edge.includes(site.id))
    .map((edge) => records[edge.find((id) => id !== site.id)]);
  const people = items.filter((p) => p.kind === 'resident');
  const subtitle = ['resident', 'household'].includes(item.kind) ? 'Home' : 'Site';

  return `<small>${describe(plan, item)}</small>
    <div class="line"><h2>${item.name}</h2><button id="follow">${plan.area ? 'Settlement' : 'Farmer'}</button></div>
    <dl><dt>${subtitle}</dt><dd>${site.name}</dd>
    ${item.kind === 'resident' ? '<dt>Activity</dt><dd>At home</dd>' : ''}
    <dt>Here now</dt><dd id="present"></dd>
    <dt>Position</dt><dd>${item.x} m E · ${item.y} m S</dd>
    ${site.kind === 'building' ? `<dt>Use</dt><dd>${site.use === 'home' ? 'Home' : site.use}</dd>` : ''}
    ${people.length ? `<dt>Lives here</dt><dd>${people.map((p) => p.name).join(', ')}</dd>` : ''}
    </dl><p id="resources"></p>
    ${site.kind === 'building' ? floor(site, items, selected) : ''}
    <details><summary>Record ID</summary><code>${item.id}</code></details>
    <div class="related">
    ${related.length > 1 ? `<h3>${site.kind === 'town' ? 'On Main Street' : 'At this site'}</h3>` : ''}
    ${related
      .filter((p) => p !== item)
      .map((p) => link(plan, p))
      .join('')}
    ${links.length ? '<h3>Paths</h3>' : ''}${links.map((p) => link(plan, p)).join('')}</div>`;
}
