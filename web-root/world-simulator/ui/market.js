import { day, route, path } from '../core/geography.js';
import { totals } from '../core/market.js';

const titles = {
  shifts: 'State shifts',
  wages: 'Wages',
  water: 'Irrigation used',
  harvest: 'Harvest',
  storage: 'Farm stores',
  transit: 'In transit',
  stock: 'Shop stock',
  ingredients: 'Ingredients',
  meals: 'Meals ready',
  served: 'Meals sold',
  demand: 'Meals needed',
  spoiled: 'Spoiled',
  price: 'Meal price',
};
const time = (t) => new Date(t * 1000).toISOString().slice(11, 19);
const distance = (m) => (m / 1000).toFixed(2) + ' km';
function chart(m, now) {
  const values = totals(m);
  const rows = Object.entries(titles)
    .map(([k, title]) => {
      const last = m.days.map((d) => d[k]);
      const max = Math.max(1, ...last);
      const bars = last
        .map((n, i) => {
          const h = (22 * n) / max;
          return `<rect x="${i * 13}" y="${23 - h}" width="10" height="${h}" rx="1" fill="#367663"><title>${n}</title></rect>`;
        })
        .join('');
      return `<tr><th>${title}</th><td>${values[k]}</td><td><svg viewBox="0 0 90 24" width="90" height="24" aria-label="${last.join(', ')}">${bars}</svg></td></tr>`;
    })
    .join('');
  return (
    `<table class="ledger"><thead><tr><th>Measure</th><th>Now</th><th>Midnights</th></tr></thead><tbody>${rows}</tbody></table>` +
    (m.days.length
      ? '<h3>Closing balances</h3><div class="books"><table class="ledger"><thead><tr><th>Day</th>' +
        m.days.map((_, i) => '<th>' + (Math.floor(now / day) - m.days.length + i + 1) + '</th>').join('') +
        '</tr></thead><tbody>' +
        Object.entries(titles)
          .map(
            ([k, title]) =>
              '<tr><th>' + title + '</th>' + m.days.map((d) => '<td>' + d[k] + '</td>').join('') + '</tr>',
          )
          .join('') +
        '</tbody></table></div>'
      : '') +
    '<p>Bars show the last seven daily closes, scaled per row. Shifts, wages, irrigation, harvest, sales, demand and spoilage accumulate. Demand counts meals eaten by hub residents at home or at the diner.</p>'
  );
}
export function marketPanel(view, id, link, metrics) {
  const { markets, plan } = view;
  if (!markets) return '';
  const r = plan.records[id];
  if (id === 'world')
    return (
      '<h3>Food markets</h3>' +
      Object.entries(markets)
        .map(([hub, m]) => link(plan.records[hub], m.meals + ' ready · ' + m.served + ' sold'))
        .join('')
    );
  const hub = plan.records[r.hub ?? plan.records[r.parent]?.hub];
  const m = markets[hub?.id];
  if (!m) return '';
  if (id !== hub.id) return link(hub, 'State food market');
  const farms = Object.entries(m.farms)
    .map(([key, f]) => {
      const town = plan.records[key];
      const trip = route(plan, town.jobs[0], hub.jobs[3], view.closed);
      const roads = trip?.nodes.filter((k) => plan.records[k].ends) ?? [];
      return (
        link(town, trip ? distance(trip.length) : 'No delivery route') +
        '<p>' +
        f.seed +
        ' seed · ' +
        f.water +
        ' water · ' +
        f.stored +
        ' stored · ' +
        f.sold +
        ' sold · ' +
        f.lost +
        ' spoiled</p>' +
        roads.map((k) => link(plan.records[k], 'Supply route')).join('')
      );
    })
    .join('');
  return (
    '<h3>Food market · ' +
    hub.name +
    '</h3>' +
    metrics({
      'Shop cash': m.shopCash,
      'Diner cash': m.dinerCash,
      'Diner revenue': m.revenue,
      'Kitchen fuel': m.fuel,
    }) +
    '<h3>Deliveries</h3>' +
    m.cargo
      .map(
        (c, i) =>
          '<button data-cargo="' +
          i +
          '">Trace ' +
          plan.records[c.farm].name +
          '<span>' +
          c.units +
          ' crops · due ' +
          time(c.eta) +
          '</span></button>',
      )
      .join('') +
    (farms || '<p>No inhabited fields in this state.</p>') +
    link(plan.records[hub.jobs[3]], 'Trading post') +
    link(plan.records[hub.jobs[1]], 'Diner') +
    chart(m, view.time)
  );
}

export function shipments(view, focus, scale, paths) {
  if (!view.markets) return '';
  let html = '';
  for (const [hub, m] of Object.entries(view.markets)) {
    const pump = view.supply?.hubs[hub];
    const truck = pump?.truck;
    const loads = truck ? [...m.cargo, truck] : m.cargo;
    for (const c of loads) {
      const tanker = c === truck;
      const start = tanker ? c.at + 300 : c.start;
      const { legs, length } = path(view.plan, c.nodes);
      let remaining = (Math.max(0, view.time - start) / (c.eta - start)) * length;
      if (
        paths &&
        (focus === hub || (tanker ? focus === pump.pump || focus === pump.source : focus === c.farm))
      )
        html += `<polyline fill="none" points="${c.nodes.map((id) => view.plan.records[id].x + ',' + view.plan.records[id].y).join(' ')}" stroke="#ad550d" stroke-width="3" vector-effect="non-scaling-stroke" stroke-dasharray="5 3" pointer-events="none"/>`;
      for (const { a, b, metres } of legs) {
        if (metres && remaining <= metres) {
          const x = a.x + ((b.x - a.x) * remaining) / metres,
            y = a.y + ((b.y - a.y) * remaining) / metres;
          if (tanker)
            html += `<g class="tanker" data-id="${pump.pump}" transform="translate(${x} ${y}) scale(${1 / scale})"><title>${c.units} fuel to ${view.plan.records[hub].name}</title><rect x="-11" y="-6" width="15" height="11" rx="4" fill="#276758" stroke="white" stroke-width="1.5"/><path d="M5 -4H10L13 0V5H5Z" fill="#db872a" stroke="white"/><circle cx="-6" cy="6" r="3" fill="#263b3b"/><circle cx="8" cy="6" r="3" fill="#263b3b"/></g>`;
          else
            html += `<g class="cargo"  data-id="${hub}" transform="translate(${x} ${y}) scale(${1 / scale})"><title>${c.units} crops to ${view.plan.records[hub].name}</title><rect x="-7" y="-7" width="14" height="14" fill="#b05210" stroke="white" stroke-width="2"/><path d="M-4 -4L4 4M4 -4L-4 4" stroke="white"/></g>`;
          break;
        }
        remaining -= metres;
      }
    }
  }
  return html;
}
