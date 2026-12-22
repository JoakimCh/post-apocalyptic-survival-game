import { strategies } from '../core/encounters.js';
import { canStrike } from '../core/incident.js';
import { day, route, pace } from '../core/geography.js';
import { expires, wage } from '../core/supply.js';
import { nearby, destinations, townOf } from '../core/traveler.js';

export function traveler(send, date, locate) {
  const dialog = document.querySelector('#journey');
  const panel = dialog.querySelector('section');
  const launch = document.querySelector('#travel');
  const notice = dialog.querySelector('output');
  let w;
  launch.onclick = () => {
    notice.textContent = '';
    dialog.showModal();
    render(w, false);
    dialog.scrollTop = 0;
  };
  dialog.querySelector('button').onclick = () => {
    dialog.close();
    locate();
  };
  panel.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const { kind, target, price, until } = b.dataset;
    notice.textContent = '';
    if (until) send('advance', { until: Number(until) });
    else
      send('travel', {
        action: {
          kind,
          target,
          number: (w.traveler?.journal.length ?? 0) + 1,
          price: price ? Number(price) : undefined,
        },
      });
    for (const button of panel.querySelectorAll('button')) button.disabled = true;
  };
  function render(view, busy) {
    w = view;
    launch.hidden = !w.markets;
    launch.disabled = busy;
    if (!w.markets) return;
    const p = w.traveler,
      r = w.plan.records;
    const button = (kind, target, title, price) =>
      `<button data-kind="${kind}" data-target="${target}" ${price ? 'data-price="' + price + '"' : ''}>${title}</button>`;
    const wait = (until, label) => `<button data-until="${until}">${label}</button>`;
    function body() {
      if (!p)
        return (
          '<h2>Where will you arrive?</h2><p>Start at a trading post with 20 coins, one ration and one piece of scrap. The town keeps running while you travel and sleep.</p><div>' +
          Object.keys(w.markets)
            .map((id) => button('enter', id, r[id].name))
            .join('') +
          '</div>'
        );
      const at = p.location;
      const town = townOf(w.plan, at ?? p.trip.to),
        post = p.posts[town.id];
      const action = (kind, label, price) => button(kind, at, label, price);
      let html = `<small>${date(w.time)}</small><h2>${town.name} · ${p.trip ? 'On foot' : r[at].name}</h2>
    <div class="pack"><b>${p.funds} coins</b><span>Pack ${p.scrap + p.rations}/3</span><span>${p.rations} rations · ${p.scrap} scrap</span></div>
    <p>Hunger ${p.hunger}/100 · Fatigue ${p.fatigue}/100</p>`;
      if (p.strategy) {
        html += '<p><b>Health ' + p.health + '/100</b> · Wildlife response · ' + p.strategy + '</p>';
        const event = p.journal.findLast((e) => e.kind === 'wildlife');
        if (event) html += '<p>Last encounter · ' + date(event.at) + '<br>' + event.note + '</p>';
        if (!p.trip && !p.rest) {
          html +=
            '<p>Between towns, withdraw to return safely, approach and get hurt, or distract with one ration. Without food you’ll withdraw.</p><div>' +
            strategies
              .filter((mode) => mode !== p.strategy)
              .map((mode) => button('strategy', mode, mode))
              .join('') +
            '</div>';
          if (p.health < 100)
            html +=
              at === town.jobs[3]
                ? action('treat', 'Treat wound · 4 coins')
                : '<p>Seek care at the trade counter.</p>';
        }
      }
      if (p.trip || p.rest) {
        const end = p.rest || p.trip.eta;
        html += '<p>' + (p.rest ? 'Wake' : 'Arrive at ' + r[p.trip.to].name) + ' · ' + date(end) + '</p>';
        if (p.trip)
          html += `<progress max="${end - p.trip.start}" value="${w.time - p.trip.start}"></progress>`;
        if (p.trip?.exposed && end > w.time + 600) html += wait(w.time + 600, 'Walk 10 min');
        html += wait(end, p.rest ? 'Sleep until wake-up' : p.trip.turn ? 'Finish return' : 'Finish walk');
      } else {
        const hub = w.supply?.hubs[town.id];
        const load = hub && w.supply.orders[hub.order];
        const active = w.supply?.orders.find((o) => o.worker === 'traveler' && !o.paid);
        if (active && active !== load)
          html +=
            '<p>Return to ' +
            r[active.town].name +
            ' to collect load #' +
            active.number +
            ' before ' +
            date(expires(active.claimed)) +
            '</p>';
        if (
          load &&
          (active === load ||
            (!active && !load.worker && load.declined !== 'traveler' && at === town.jobs[3]))
        ) {
          const job = (kind, label) => button(kind, load.number, label);
          const deadline = expires(load.claimed ?? w.time);
          html += `<article class="ticket"><b>Load #${load.number} · ${load.units} fuel · ${wage} coins on delivery</b>`;
          if (load.picked) {
            html += '<p>In your care · take the load to ' + r[hub.pump].name + '</p>';
            if (at === hub.pump) html += job('Deliver', 'Deliver fuel');
          } else {
            html += `<p>${r[town.station].name} → ${r[hub.pump].name}<br>${load.eta > w.time ? 'Due ' + date(load.eta) : 'Ready at depot'} · collect before ${date(deadline)}</p>`;
            if (!active)
              html +=
                load.eta < deadline ? job('Claim', 'Claim delivery') : 'Train delayed beyond pickup window';
            else {
              if (at === town.station)
                html +=
                  load.eta <= w.time
                    ? job('Collect', 'Collect fuel')
                    : wait(Math.min(deadline, load.eta), 'Wait at depot');
              html += job('Withdraw', 'Release job');
            }
          }
          if (active) {
            const next = load.picked ? hub.pump : town.station;
            if (at !== next) {
              const path = route(w.plan, at, next, w.closed);
              const label = load.picked ? 'Walk to fuel station' : 'Walk to rail station';
              html += path
                ? button('walk', next, label + ' · ' + Math.ceil(path.length / pace / 60) + ' min')
                : '<p>Road blocked</p>';
            }
          }
          html += '</article>';
        }
        if (post.held) html += '<p>Reception holds ' + post.held + ' ration(s) for you after checkout.</p>';
        if (post.until) html += '<p>Room and locker until ' + date(post.until) + '</p>';
        if (at === town.jobs[3]) {
          html += `<h3>Post · ${post.stock} rations left</h3><div>${action('buy', 'Buy ration · 3')}${action('sell', 'Sell ration · 2')}${action('swap', 'Swap scrap for ration')}</div>
     <h3>Guest room</h3><p>One bed and a private locker until ${date((post.until || w.time) + day)}. Collect leftovers here free after checkout.</p><div>${action('rent', post.until ? 'Renew · 5' : 'Rent · 5')}${post.held ? action('collect', 'Collect ration · ' + post.held + ' held') : ''}</div>`;
        }
        if (at === town.jobs[1]) {
          const m = w.markets[town.id];
          html +=
            '<h3>' +
            m.meals +
            (m.meals === 1 ? ' meal left</h3>' : ' meals left</h3>') +
            (m.meals ? action('meal', 'Eat a meal · ' + m.price, m.price) : '<p>Sold out</p>');
        }
        if (at === town.bed && post.until)
          html += action('rest', 'Rest one hour · wake ' + date(w.time + 3600));
        if (at === town.locker && post.until)
          html +=
            '<h3>Private locker · ' +
            post.locker +
            '/3</h3><div>' +
            action('store', 'Store ration') +
            action('take', 'Take ration') +
            '</div>';
        html +=
          '<div>' +
          nearby(w, at)
            .map((id) => button('talk', id, 'Talk to ' + r[id].name))
            .join('') +
          '</div>';
        const targets = nearby(w, at).filter((id) => canStrike(w, id));
        if (targets.length)
          html +=
            '<details><summary>Conflict</summary><p>Striking someone injures them and can turn witnesses against you.</p>' +
            targets.map((id) => button('attack', id, 'Strike ' + r[id].name)).join('') +
            '</details>';
        html +=
          '<h3>Walk to</h3><div>' +
          destinations(w.plan, p, w.time)
            .map((id) => {
              const path = route(w.plan, at, id, w.closed);
              const name =
                (townOf(w.plan, id).id === town.id ? '' : townOf(w.plan, id).name + ' · ') + r[id].name;
              return path
                ? button('walk', id, name + ' · ' + Math.ceil(path.length / pace / 60) + ' min')
                : '<span>' + name + ' · blocked</span>';
            })
            .join('') +
          '</div><div>' +
          (p.rations ? action('eat', 'Eat packed ration') : '') +
          wait(w.time + 600, 'Wait 10 min') +
          wait(w.time + 3600, 'Wait 1 h') +
          '</div>';
      }
      return (
        html +
        '<h3>Journal · latest receipts</h3>' +
        p.journal
          .slice(-6)
          .reverse()
          .map((e) => `<p><small>#${e.number} · ${date(e.at)}</small><br>${e.note}</p>`)
          .join('')
      );
    }
    if (dialog.open) {
      const scroll = dialog.scrollTop;
      panel.innerHTML = body();
      dialog.scrollTop = notice.textContent ? 0 : scroll;
      for (const b of panel.querySelectorAll('button')) b.disabled = busy;
    }
  }
  return {
    render,
    error(reason) {
      notice.textContent = reason;
    },
  };
}
