import { mechanic, phase } from '../core/repair.js';
import { awaitingRepair, lines, train } from '../core/rail.js';
const stamp = (t) =>
  'D' +
  (Math.floor(t / 86400) + 1) +
  ' ' +
  [Math.floor(t / 3600) % 24, Math.floor(t / 60) % 60, t % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
function stop(w, id) {
  const r = w.plan.records;
  return r[r[id].town].name;
}
export function ticket(w, trip) {
  if (!trip?.rail) return '';
  return (
    '<section class="ticket"><b>Passenger itinerary</b>' +
    trip.rail.legs
      .map(
        (leg) =>
          `<p><strong>${leg.line}</strong> · ${stop(w, leg.from)} → ${stop(w, leg.to)}<br>${awaitingRepair(w, trip.rail.legs) && leg.arrive > w.time ? 'Awaiting repair' : stamp(leg.depart) + ' – ' + stamp(leg.arrive)}</p>`,
      )
      .join('') +
    '</section>'
  );
}
export function board(w, station) {
  const records = w.plan.records;
  const entries = lines(w.plan).filter((l) => !station || l.ends.includes(station));
  if (!entries.length) return '';
  return (
    '<h3>Passenger trains</h3>' +
    entries
      .map((l) => {
        const t = train(w, l);
        const damage = t.hold?.repair?.component;
        const freight = w.supply?.orders
          .filter(
            (o) =>
              !o.cancelled &&
              o.eta > w.time &&
              o.legs.some((leg) => leg.line === l.id && leg.depart === t.depart),
          )
          .reduce((n, o) => n + o.units, 0);
        const riders = t.passengers
          .map((id) => `<button data-id="${id}">${records[id].name}</button>`)
          .join(' ');
        return `<section class="ticket"><b>${l.id} · ${stop(w, t.from)} → ${stop(w, t.to)}</b>
 <p>${t.exhausted ? 'Out of service' : t.hold?.repair?.waiting ? 'Awaiting repair' : t.hold?.kind === 'No fuel' ? 'Waiting for fuel' : t.moving ? 'Arrives ' + stamp(t.arrive) : 'Departs ' + stamp(t.depart)}<br>${t.passengers.length}/${l.seats} ${t.moving ? 'aboard' : 'reserved'} · ${w.supply?.traction ? 'fuel per run ' + l.cost : 'fuel ' + t.fuel} · condition ${t.condition}%${freight ? ' · ' + freight + ' fuel cargo' : ''}${damage ? '<br>' + damage + ' damaged' : ''}${t.hold?.repair?.waiting ? '<br>' + t.hold.repair.waiting + ' · see Supply' : t.hold ? '<br>' + t.hold.kind + ' until ' + stamp(t.hold.until) : ''}</p>${riders}</section>`;
      })
      .join('')
  );
}
export function trains(w, scale) {
  return lines(w.plan)
    .map((l) => {
      const t = train(w, l);
      const job = w.supply?.holds[l.id].findLast((h) => h.repair?.depart)?.repair;
      const point = mechanic(w.plan, job, w.time);
      const crew = point
        ? `<g class="rail mechanic" data-id="${job.access}" transform="translate(${point.x} ${point.y}) scale(${1 / scale})">
      <title>Mechanic ${l.id} · ${phase(job, w.time)}</title>
      <circle cy="-19" r="9" fill="#ffca62" stroke="#51371c" stroke-width="1.5"/>
      <path d="M-4 -15L2 -21 M-1 -24L-1 -21L2 -18L5 -18" fill="none" stroke="#51371c" stroke-width="2.5" stroke-linecap="round"/>
      </g>`
        : '';
      if (!t.moving && !t.hold && scale < 0.12) return crew;
      return `<g class="rail" data-id="${t.from}" transform="translate(${t.x} ${t.y}) scale(${1 / scale})"><title>${l.id} · ${stop(w, t.from)} → ${stop(w, t.to)}</title>
 <rect x="-15" y="-10" width="30" height="18" rx="4" fill="${t.exhausted || t.hold ? '#733331' : '#193453'}" stroke="white" stroke-width="1.5"/>
 <path d="M-10 9h5m10 0h5" stroke="#193453" stroke-width="4" />
 <text text-anchor="middle" y="3" fill="white" font-weight="bold" font-size="11">${l.id}</text></g>${crew}`;
    })
    .join('');
}
