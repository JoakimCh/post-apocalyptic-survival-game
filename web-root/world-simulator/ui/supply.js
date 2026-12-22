import { campCard } from './factions.js';
import { employer, activeJob, fee, fieldStatus } from '../core/expedition.js';
import { phase, workshop } from '../core/repair.js';
import { reserveStock } from '../core/traction.js';
import { awaitingRepair, lines, train } from '../core/rail.js';
import { stateOf, price, open, expires } from '../core/supply.js';

const $ = (id) => document.getElementById(id);
const service = ['Blackout', 'Clinic only', 'Clinic and water', 'Full power'];
const button = (kind, id, label = kind) => `<button data-action="${kind}" data-key="${id}">${label}</button>`;
const clock = (at) => new Date(at * 1000).toISOString().slice(11, 16);
export function workNote(w, id) {
  if (!w.supply) return '';
  const t = w.supply.hubs[w.plan.records[id].town];
  const o = w.supply.orders[t?.order];
  const balance = w.supply.accounts[id];
  const encounters = Object.values(w.supply.camps ?? {})
    .map((c) => {
      const e = c.log.at(-1);
      if (!e || (e.person !== id && e.helper !== id)) return '';
      return (
        '<p>' +
        w.plan.records[c.id].name +
        ' · ' +
        (e.helper === id
          ? e.aided
            ? 'Gave first aid'
            : 'Called to help'
          : e.intent === 'Trade'
            ? 'Sold ' + e.units + ' rations for ' + e.units * 2
            : 'Lost ' + e.units + ' rations · ' + (e.aided ? 'Received first aid' : 'Injured')) +
        '</p>'
      );
    })
    .join('');
  const refusal = o?.refusals?.[id];
  const works = employer(w.plan, w.supply, id);
  const mission = activeJob(works) && works.job.worker === id ? works.job : null;
  return (
    encounters +
    (mission
      ? `<p>Oil field · ${mission.failed ?? (mission.fixed ? 'Return to the station for ' + fee : 'Repair before ' + clock(mission.deadline) + ' · ' + fee + ' on return')}</p>`
      : '') +
    (o?.callback?.id === id
      ? '<p>Station callback · load #' + o.number + ' · ' + clock(o.callback.at) + '</p>'
      : '') +
    (refusal && !o.worker
      ? `<p>Declined load #${o.number} · case #${refusal.number} · ${refusal.until > w.time ? 'reconsider after ' + clock(refusal.until) : 'available again'}</p>`
      : '') +
    (w.supply.cans[id] ? '<p>Fuel can · ' + w.supply.cans[id] + ' units</p>' : '') +
    (o?.worker === id
      ? `<p>Load #${o.number} · ${o.units} fuel · ${stateOf(o, w.time)} · 4 on delivery</p>`
      : '') +
    (balance ? `<p>Trade and contracts · net ${balance}</p>` : '')
  );
}
export function supplyPanel(send, date, select) {
  const dialog = $('dispatch');
  let view, busy;
  $('supply').onclick = () => {
    dialog.showModal();
    render();
  };
  $('leaveSupply').onclick = () => dialog.close();
  dialog.addEventListener('click', (e) => {
    const { action, key, focus, delay } = e.target.dataset;
    if (e.target.dataset.jump) {
      const section = $(e.target.dataset.jump);
      section.scrollIntoView({ block: 'start' });
      section.focus({ preventScroll: true });
      return;
    }
    if (focus) {
      dialog.close();
      select(focus, true);
      return;
    }
    if (busy || (!action && !delay)) return;
    $('dispatchError').textContent = '';
    busy = true;
    render();
    if (delay) send('advance', { until: view.time + Number(delay) });
    else send('supply', { action: { kind: action, id: key } });
  });
  function alerts(w) {
    return {
      cuts: Object.values(w.supply.hubs).filter((t) => t.level < 3).length,
      held: Object.values(w.supply.holds).filter((list) => list.at(-1)?.until > w.time).length,
    };
  }
  function render() {
    if (!dialog.open) return;
    const w = view,
      s = w.supply,
      r = w.plan.records;
    const link = (id) =>
      id === 'traveler'
        ? 'Traveler'
        : `<button class="dispatchLink" data-focus="${id}">${r[id].name}</button>`;
    $('dispatchClock').textContent = date(w.time);
    const { cuts, held } = alerts(w);
    const stopped = Object.values(s.works).filter((f) => !f.online).length;
    const camps = Object.values(s.camps ?? {});
    const summary = [
      ...(camps.length
        ? [['campControls', 'Camps', camps.filter((c) => c.party?.intent === 'Raid').length, 'raids']]
        : []),
      ['trainControls', 'Trains', held, 'held'],
      ['stationControls', 'Stations', cuts, 'limited'],
      ['fieldControls', 'Fields', stopped, 'off'],
    ]
      .map(
        ([id, name, n, label]) =>
          `<button data-jump="${id}" class="${n ? 'alert' : ''}">${name}${n ? ' · ' + n + ' ' + label : ''}</button>`,
      )
      .join('');
    if ($('dispatchSummary').innerHTML !== summary) $('dispatchSummary').innerHTML = summary;
    const routes = lines(w.plan)
      .map((l) => {
        const t = train(w, l);
        const holds = s.holds[l.id];
        const transfers = Object.keys(w.people).filter((id) => {
          const p = w.people[id];
          return (
            p.trip &&
            p.activity.reason.startsWith(l.id + ' · ') &&
            p.activity.reason.includes('left platform')
          );
        });
        const last = holds.findLast((h) => h.repair)?.repair;
        const depot = workshop(holds, w.time);
        const parts = depot.kits.filter((at) => at <= w.time).length;
        const crew = last
          ? `<div class="workOrder"><strong>Mechanic ${l.id} · ${phase(last, w.time)}</strong>
        ${last.component ? '<p>' + last.component + ' · ' + (!last.waiting && last.done <= w.time ? 'repaired' : 'damaged') + '</p>' : ''}
        <p>${r[r[last.base].town].name} workshop · ${parts}/2 kits ready<br>Access · ${link(last.access)}</p>
        ${
          last.waiting
            ? '<p>Train stopped. Retrying hourly. ' +
              (parts ? '' : 'Next kit ready ' + date(Math.min(...depot.kits))) +
              '</p>'
            : `<p>Kit ${last.kit + 1} · ${(last.metres / 1000).toFixed(1)} km by truck · ${last.trail} m on foot<br>On site ${date(last.arrive)}<br>${w.time < last.done ? 'Service resumes' : 'Repaired'} ${date(last.done)}<br>Return ${date(last.home)}</p>`
        }</div>`
          : '';
        const tank = s.traction?.[l.id];
        const departure = s.hubs[r[t.from].town];
        const allocation = t.exhausted
          ? 'Service ended'
          : t.moving
            ? 'This run is funded'
            : t.fuel
              ? 'Fuel loaded'
              : departure
                ? `${departure.stock} at depot · ${l.cost + reserveStock} needed including reserve`
                : 'No depot';
        const controls =
          t.hold?.kind === 'No fuel'
            ? ''
            : t.hold?.repair
              ? last.waiting
                ? button('Dispatch', l.id, 'Retry dispatch')
                : ''
              : t.hold
                ? button('Reopen', l.id, 'Clear now')
                : button('Block', l.id, 'Block 4h') +
                  button('Breakdown', l.id, 'Breakdown') +
                  button('Shot', l.id, tank ? 'Shot damage' : 'Shot 1h') +
                  (t.moving ? '' : button('Cancel', l.id, 'Cancel cycle'));
        const cargo = s.orders.filter(
          (o) =>
            !o.cancelled &&
            o.eta > w.time &&
            o.legs.some((leg) => leg.line === l.id && leg.depart === t.depart),
        );
        return `<article data-line="${l.id}" ${t.hold ? 'data-held' : ''}><b>${l.id} · ${r[r[t.from].town].name} → ${r[r[t.to].town].name}</b>
 <p>${t.exhausted ? 'Out of service' : t.hold?.repair?.waiting ? 'Awaiting repair' : t.hold?.kind === 'No fuel' ? 'Fuel shortage · retry ' + date(t.hold.until) : t.hold ? t.hold.kind + ' until ' + date(t.hold.until) : t.moving ? 'Arrives ' + date(t.arrive) : 'Departs ' + date(t.depart)}<br>${t.passengers.length} passengers · ${cargo.reduce((n, o) => n + o.units, 0)}/48 fuel cargo · ${t.condition}% condition</p>
 ${tank ? `<p>Fuel per run · ${l.cost} units · ${tank.paid * l.cost} allocated to date<br>${tank.missed} missed departures · ${allocation}</p>` : ''}
 ${cargo.length ? '<p>' + cargo.map((o) => '#' + o.number + ' → ' + r[o.town].name + ' · ' + o.units + ' units').join('<br>') + '</p>' : ''}
 ${transfers.length ? `<p>Left the platform · ${transfers.map(link).join(', ')}</p>` : ''}
 ${crew}<div class="actions">${t.exhausted ? '' : controls}</div></article>`;
      })
      .join('');
    const stats = s.daily.at(-1);
    const works = Object.values(s.works)
      .map((f) => {
        const j = f.job,
          active = activeJob(f);
        const controls = active
          ? ''
          : button(
              f.online ? 'Shut down' : 'Restart',
              f.id,
              f.online ? 'Stop extraction' : 'Restart extraction',
            ) +
            (s.traction && s.hubs[f.town]?.source === f.id && f.extracted < 3600
              ? button('Pump failure', f.id, f.online ? 'Pump failure' : 'Post repair')
              : '');
        let job = '';
        if (j) {
          const state = fieldStatus(j);
          job = `<div class="workOrder"><strong>${state}</strong>${j.worker ? ' · ' + link(j.worker) : ''}
        <p>${j.failed ?? (j.fixed ? 'Pump restored ' + date(j.fixed) : 'Repair before ' + date(j.deadline))}${j.pack ? ' · ' + link(j.pack) : ''}${j.closed ? ' · closed ' + date(j.closed) : ''}</p>
        ${active && !j.failed ? '<p>' + fee + ' reserved · paid at ' + link(r[f.town].station) + ' on return. Retreat if predators are nearby.</p>' : ''}</div>`;
        }
        return `<article data-works="${f.id}">${link(f.field)} → ${link(f.id)}<p>${f.online ? 'Online' : 'Offline'} · ${f.extracted} of 3,600 extracted · ${f.crude} unprocessed · ${f.refined} refined · ${f.tank} in storage${s.traction ? ' · ' + f.transport + ' used by tankers' : ''}</p>${f.ready > w.time ? '<p>Tanker returns ' + date(f.ready) + '</p>' : ''}${job}<div class="actions">${controls}</div></article>`;
      })
      .join('');
    const responses = (order) => {
      if (!order?.refusals) return '';
      const rows = Object.entries(order.refusals).map(([id, entry]) => {
        const incident = w.civic.cases[entry.number - 1];
        const result =
          order.worker === id
            ? 'accepted on return'
            : !order.worker && entry.until > w.time
              ? 'reconsider after ' + date(entry.until)
              : 'declined';
        return `${link(id)} · ${incident.kind} #${entry.number} · ${incident.reports[id].channel} · ${result}`;
      });
      return `<p><b>Load #${order.number} · ${rows.length} declined</b><br>${rows.join('<br>')}${order.callback ? '<br>Station callback · ' + link(order.callback.id) + ' · ' + date(order.callback.at) : ''}</p>`;
    };
    const hubs = Object.values(s.hubs)
      .map((t) => {
        const o = s.orders[t.order];
        const recent = s.orders.filter((a) => a.town === t.town && (a.paid || a.cancelled)).at(-1);
        const job = o
          ? `<p><b>#${o.number} · ${o.units} fuel · ${stateOf(o, w.time)}</b><br>Depot ${awaitingRepair(w, o.legs) ? 'awaiting repair' : date(o.eta)} · ${o.worker ? link(o.worker) : '4 coins on delivery'}${o.attempts ? ' · claims ' + o.attempts : ''}${o.claimed && !o.picked ? '<br>Collect before ' + date(expires(o.claimed)) : ''}</p>${!o.worker && w.time < (o.legs[0]?.depart ?? o.at + 60) ? button('Recall', t.town, 'Return load') : ''}`
          : '';
        const last = recent
          ? `<p>Last load #${recent.number} · ${recent.units} · ${recent.paid ? 'paid 4 to ' + link(recent.worker) : 'returned'} · ${date(recent.paid ?? recent.cancelled)}</p>`
          : '';
        const chart = t.prices
          .map(
            (p) =>
              `<span title="${date(p.at)} · ${p.stock} units" style="height:${p.price * 5}px">${p.price}</span>`,
          )
          .join('');
        return `<article data-hub="${t.town}">${link(t.pump)} · <b class="power${t.level}">${service[t.level]}</b>
 <p>${t.stock} in tank · ${t.pumped} water pumped · ${t.received} received · ${t.used} burned · ${t.sold} sold<br>${open(t, w.time) ? (t.stock > 2 ? 'Open' : 'Rationed') : 'Closed'} · ${price(t)} coins per unit · till ${t.cash}</p>
 ${s.traction ? `<p>${t.rail} issued to trains · ${t.relief} by road</p>${button(t.automatic ? 'Pause relief' : 'Resume relief', t.town)} ${t.truck ? `<p>Road tanker · ${t.truck.units} fuel · arrives ${date(t.truck.eta)} · ${t.truck.cost} burned</p>` : button('Tanker', t.town, 'Send road tanker')}` : ''}
 ${job}${responses(o)}${last}${responses(recent)}<small>Hourly price from ${clock(t.prices[0].at)}</small><div class="priceBars">${chart}</div></article>`;
      })
      .join('');
    const politics = camps.length
      ? `<h3 id="campControls" tabindex="-1">Camp councils</h3><p>Set terms before 08:00. Parties already on the road keep their orders.</p>${camps.map((c) => `<article data-camp="${c.id}">${link(c.id)}${campCard(c, link, button)}</article>`).join('')}`
      : '';
    $('dispatchArea').innerHTML =
      politics +
      `<h3 id="trainControls" tabindex="-1">Train controls</h3>${routes || '<p>No rail links. Local tankers serve their own towns.</p>'}<h3 id="stationControls" tabindex="-1">Fuel stations and delivery work</h3><p>Power is allocated hourly. The clinic comes first, then water and businesses. Pumps sell from 06:00 to 20:00 and reserve two units.</p>${s.traction ? '<p>Trains leave three units for town services and retry every 30 minutes. After four consecutive misses, automatic relief requests a road tanker. It brings up to eight units from the refinery, using fuel for the drive.</p>' : ''}${hubs}<h3 id="fieldControls" tabindex="-1">Production</h3>${works}${stats ? '<p>Last midnight · ' + stats.delivered + ' delivered to date · ' + stats.pumped + ' water pumped to date · ' + stats.outageHours + ' town-hours without power in the preceding day</p>' : ''}`;
    for (const b of dialog.querySelectorAll('[data-action],[data-delay]')) b.disabled = busy;
  }
  return (w, locked) => {
    view = w;
    busy = locked;
    $('supply').hidden = !w.supply;
    if (!w.supply) dialog.close();
    else {
      const { cuts, held } = alerts(w);
      const problems = [cuts && cuts + ' stations below full power', held && held + ' held trains']
        .filter(Boolean)
        .join(' · ');
      $('supply').classList.toggle('alert', !!problems);
      $('supply').title = problems || 'Fuel, freight and power';
      $('supply').textContent = problems ? 'Supply !' : 'Supply';
    }
    render();
  };
}
