import { policies } from '../core/factions.js';
import { metresBetween } from '../core/geography.js';
const time = (at) =>
  'Day ' + (1 + Math.floor(at / 86400)) + ' · ' + new Date(at * 1000).toISOString().slice(11, 16);
export function campCard(c, link, button) {
  const e = c.log.at(-1),
    p = c.party;
  const vote = e?.votes.filter((v) => v === 'Raid').length;
  const change =
    c.log.length > 1 && c.log.at(-2).leader !== c.leader
      ? '<p>Two failed runs · ' + c.members[c.log.at(-2).leader].name + ' replaced</p>'
      : '';
  const result = e
    ? `<p><b>${time(e.at)} · ${e.intent}</b><br>${e.policy} · ${vote} raid / ${c.members.length - vote} trade${e.pressure ? ' · rival raid' : ''}<br>${e.shortage} hungry · ${e.result}${e.returned ? ' · home ' + time(e.returned) : ''}</p>`
    : '<p>First council at 08:00</p>';
  const travel = p
    ? `<p>${p.crew.map((i) => c.members[i].name).join(' and ')} · ${p.drive ? 'by vehicle' : 'on foot'}<br>${(p.metres / 1000).toFixed(1)} km · ${p.cargo} rations aboard<br>${e.contact ? 'Home ' + time(p.home) : 'Arrival ' + time(p.arrival)}</p>`
    : '';
  const encounter = e?.person
    ? `<p>${link(e.person)} · ${e.units} rations ${e.intent === 'Trade' ? 'sold for ' + 2 * e.units : 'lost · injured'}${e.helper ? '<br>' + link(e.helper) + (e.aided ? ' · aided ' + time(e.aided) : ' · called for aid') : ''}</p>`
    : '';
  const roster = c.members
    .map(
      (m, i) =>
        `<li>${m.name} · ${m.stance} · influence ${m.influence}${e ? ' · ' + e.votes[i] : ''}${m.hunger ? ' · hungry' : ''}</li>`,
    )
    .join('');
  return `<p><strong>${c.members[c.leader].name}</strong> · leader · ${c.members.length} members<br>${c.food} rations · ${c.cash} coins · ${c.fuel} L · standing ${c.standing}</p>${change}
 <p>Market ${link(c.town)}${c.rival ? '<br>Rival ' + link(c.rival) : ''}</p>${result}${travel}${encounter}
 <details><summary>Members and votes</summary><ul>${roster}</ul></details>
 <p>Next council · ${c.policy}</p>${
   button
     ? '<div class="actions">' +
       policies
         .filter((k) => k !== c.policy)
         .map((k) => button(k, c.id, k))
         .join('') +
       '</div>'
     : ''
 }`;
}
export function campMarkers(w, scale, focus, paths) {
  const r = w.plan.records;
  if (!w.supply?.camps || document.getElementById('atlas').classList.contains('omit-camps')) return '';
  let html = '';
  for (const c of Object.values(w.supply.camps)) {
    const p = c.party;
    if (!p) continue;
    const returning = w.time >= p.arrival;
    let remaining = (p.metres * (returning ? p.home - w.time : w.time - p.depart)) / (p.arrival - p.depart);
    const nodes = p.nodes.map((id) => r[id]);
    let point = nodes.at(-1);
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1],
        b = nodes[i],
        d = metresBetween(a, b);
      if (remaining <= d) {
        const f = remaining / (d || 1);
        point = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
        break;
      }
      remaining -= d;
    }
    const color = p.intent === 'Trade' ? '#176b56' : '#ab3427';
    if (paths && focus === c.id)
      html += `<polyline points="${nodes.map((n) => n.x + ',' + n.y).join(' ')}" fill="none" stroke="${color}" stroke-width="3" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
    html += `<g class="campParty" data-id="${c.id}" transform="translate(${point.x} ${point.y}) scale(${1 / scale})"><title>${r[c.id].name} · ${p.intent}</title><path d="M0 -12L12 0 0 12 -12 0Z" fill="${color}" stroke="white" stroke-width="2"/><text y="4" text-anchor="middle" font-size="12" font-weight="bold" fill="white">${p.intent[0]}</text></g>`;
  }
  return html;
}
