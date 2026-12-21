const $ = (id) => document.getElementById(id);
const text = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const name = (w, id) => (id === 'traveler' ? 'Traveler' : (w.plan.records[id]?.name ?? 'Unknown'));
export function safetyPanel(w, id, date) {
  const a = w.civic?.people[id];
  if (!a) return '';
  const g = w.civic.guns[a.gun],
    t = w.civic.towns[w.plan.records[id].town];
  const belief = w.civic.cases
    .filter((c) => c.reports[id])
    .slice(-3)
    .reverse()
    .map((c) => {
      const r = c.reports[id];
      return (
        '#' +
        c.number +
        ' · ' +
        r.channel +
        (r.source ? ' from ' + name(w, r.source) : '') +
        ' · ' +
        (r.corrected ? 'Retracted' : name(w, r.suspect))
      );
    });
  return (
    '<details class="protection"><summary>' +
    (a.dead ? 'Deceased' : a.until > w.time ? 'Custody until ' + date(a.until) : 'Fear ' + a.fear + '%') +
    ' · ' +
    (g ? g.model + ' / ' + g.place : 'Unarmed') +
    '</summary>' +
    (a.alert > w.time ? '<p>' + text(a.reply) + (a.ally ? ' · ' + name(w, a.ally) : '') + '</p>' : '') +
    (g
      ? '<p>' +
        g.id +
        ' · ' +
        g.ammo +
        ' rounds · ' +
        g.condition +
        '% condition</p>' +
        g.history
          .slice(-4)
          .map((h) => date(h.at) + ' · ' + h.place)
          .join('<br>')
      : '<p>' +
        (t.stock.length ? 'Local price ' + t.price + ' · funds ' + w.people[id].funds : 'No local stock') +
        '</p>') +
    (a.grudge ? '<p>Grudge against ' + name(w, a.grudge) + '</p>' : '') +
    '<p>' +
    belief.join('<br>') +
    '</p></details>'
  );
}
export function society(send, date, select) {
  const dialog = $('society'),
    district = $('district');
  let view, disabled, plan;
  $('law').onclick = () => {
    dialog.showModal();
    render();
  };
  $('leaveLaw').onclick = () => dialog.close();
  district.onchange = () => {
    $('lawNotice').textContent = '';
    render();
  };
  for (const kind of ['Shooting', 'Theft', 'Mistaken identity', 'Murder']) {
    const b = document.createElement('button');
    b.textContent = kind;
    b.onclick = () => {
      $('lawNotice').textContent = '';
      send('incident', { action: { kind, town: district.value } });
    };
    $('eventsLab').append(b);
  }
  dialog.addEventListener('click', (e) => {
    const id = e.target.dataset.person;
    if (id) {
      dialog.close();
      select(id, true);
    }
  });
  function render() {
    if (!dialog.open || !view.civic) return;
    const w = view,
      s = w.civic;
    const who = (id) =>
      w.people[id] ? '<button data-person="' + id + '">' + name(w, id) + '</button>' : name(w, id);
    if (plan !== w.plan) {
      plan = w.plan;
      district.replaceChildren(...Object.keys(s.towns).map((id) => new Option(name(w, id), id)));
    }
    const t = s.towns[district.value];
    const cases = s.cases.filter((c) => c.town === t.id);
    const people = t.members.map((id) => s.people[id]);
    const receipts = s.receipts
      .filter((r) => t.members.includes(r.id))
      .slice(-8)
      .reverse();
    $('ledger').innerHTML =
      `<p><b>${t.government}</b> · ${t.officer ? who(t.officer) : 'Community enforcement'} · ${people.filter((a) => a.until > w.time).length}/${t.capacity} held · ${t.meals} jail meals</p>
 <div class="figures"><span><b>${people.filter((a) => a.gun && !a.dead).length}</b> owners</span><span><b>${t.stock.length}</b> for sale</span><span><b>${t.price || '—'}</b> price</span><span><b>${t.cash}</b> revenue</span></div>
 <details><summary>Residents and transactions</summary>
 ${t.members
   .map((id) => {
     const a = s.people[id],
       g = s.guns[a.gun];
     return (
       '<div>' +
       who(id) +
       ' · ' +
       (a.dead ? 'Deceased' : a.fear + '% fear · ' + (g ? g.id + ' / ' + g.place : 'Unarmed')) +
       ' · standing ' +
       (t.standing[id] ?? 0) +
       '</div>'
     );
   })
   .join('')}
 <h3>Recent transactions</h3>${receipts.map((r) => date(r.at) + ' · ' + name(w, r.id) + ' → ' + name(w, r.to) + ' · ' + r.kind + ' ' + r.amount + (r.gun ? ' · ' + r.gun : '')).join('<br>') || 'None'}</details>
 <details><summary>Regional trends · last 30 days</summary>${s.daily.map((d) => '<div>Day ' + d.at / 86400 + ' <meter min="0" max="100" value="' + d.fear + '"></meter> ' + d.fear + '% fear · ' + d.armed + ' owners · ' + d.sales + ' sales · ' + d.cases + ' cases · ' + d.jailed + ' jailed · ' + d.deaths + ' deaths</div>').join('') || 'First reading at midnight'}</details>`;
    for (const b of $('eventsLab').children) b.disabled = disabled;
    $('inquiries').innerHTML =
      '<h3>Case files · ' +
      cases.length +
      '</h3>' +
      cases
        .slice(-12)
        .reverse()
        .map(
          (
            c,
          ) => `<article><b>#${c.number} · ${c.kind} · ${text(c.status) + (c.release ? (c.release > w.time ? ' until ' : ' · released ') + date(c.release) : '')}</b>
 <p>${date(c.at)} · ${name(w, c.origin)}<br>${c.retaliation ? 'Retaliation · ' : ''}Actual actor ${who(c.actor)} · victim ${who(c.victim)}${c.kind === 'Shooting' ? ' · ' + text(c.weapon ?? 'experiment gunshot') : ''}<br>${c.correction ? 'Cleared' : 'Suspect'} ${who(c.suspect)} · ${text(c.evidence)} direct identifications · standing ${t.standing[c.suspect] ?? 0}</p>
 <details><summary>Sources · ${Object.keys(c.reports).length} reports</summary>${Object.entries(c.reports)
   .map(
     ([id, r]) =>
       '<div>' +
       who(id) +
       ' · ' +
       r.channel +
       (r.source ? ' via ' + who(r.source) : '') +
       ' · ' +
       name(w, r.suspect) +
       (r.corrected ? ' · corrected' : '') +
       '</div>',
   )
   .join('')}</details></article>`,
        )
        .join('');
  }
  return (w, busy) => {
    view = w;
    disabled = busy;
    $('law').hidden = !w.civic;
    if (!w.civic) dialog.close();
    render();
  };
}
