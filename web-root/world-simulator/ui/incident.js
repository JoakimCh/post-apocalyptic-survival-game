import { defaults, incidents, trust } from '../core/incident.js';
import { durations } from '../core/activities.js';

export function personalMemory(p, id, date) {
  const last = incidents(p)
    .reverse()
    .find((e) => e.target === id || e.scene.rows.some((row) => row.id === id && (row.saw || row.heard)));
  if (!last) return '';
  const row = last.scene.rows.find((row) => row.id === id);
  const memory = !row
    ? 'The traveler struck me.'
    : row.identified
      ? 'I saw the traveler strike someone.'
      : row.saw
        ? 'I saw a fight. I could not identify the attacker.'
        : 'I heard trouble. I do not know who was involved.';
  return `<p class="memory"><b>Trust in traveler · ${trust(p, id)}</b><br>${memory}<br><small>${date(last.at)}</small></p>`;
}
const describe = (c) =>
  [
    c.wall ? 'Partition' : 'Open room',
    c.noise ? 'Loud' : 'Quiet',
    c.range + ' m limit',
    c.seat + ' m seat',
  ].join(' · ');
function diagram(scene, records) {
  const { rows, inputs } = scene;
  // Both panels use the same incident-relative coordinates. Overlapping dots share a location.
  return ['saw', 'heard']
    .map((key, i) => {
      const color = i ? '#ab561c' : '#116656';
      const dots = rows
        .map((row, j) => {
          const { dx, dy } = inputs[j];
          return `<circle cx="${dx}" cy="${dy}" r="4" fill="${row[key] ? color : '#999b91'}" stroke="white"><title>${records[row.id].name} · ${row.perception}</title></circle>`;
        })
        .join('');
      const radius = Math.min(scene.conditions.range, i ? (scene.conditions.noise ? 6 : 80) : 24);
      return `<figure><figcaption style="color:${color}">${i ? 'Heard' : 'Saw'} · ${rows.filter((a) => a[key]).length}</figcaption>
 <svg viewBox="-103 -103 206 206" role="img" aria-label="${i ? 'Sound' : 'Sight'} at the time of the incident">
 <circle r="96" fill="#f1eddf"/><circle r="${radius}" fill="${color}" fill-opacity=".12" stroke="${color}" stroke-dasharray="4 3"/>
 <path d="M-96 0H96 M0 -96V96" stroke="#887c61" opacity=".28"/>
 <path d="M0 -5L5 0L0 5L-5 0Z" fill="#a12725"/>${dots}
 </svg></figure>`;
    })
    .join('');
}
function report(entry, w, date) {
  const { scene: s, at, target } = entry,
    r = w.plan.records;
  const link = (id) => `<button data-person="${id}">${r[id].name}</button>`;
  const aid = s.helper
    ? (w.time < at + durations.Interrupted
        ? 'First aid due ' + date(at + durations.Interrupted)
        : 'First aid completed · +12') +
      ' · ' +
      r[s.helper].name
    : 'No witness gave aid';
  return `<p>${describe(s.conditions)} · ${r[r[s.place].town].name}</p>
 <div class="injury">${link(target)} · ${s.task} interrupted<br>Health ${s.before} → ${s.after} · now ${w.people[target].health}<br>${aid}</div>
 <div class="senses">${diagram(s, r)}</div>
 <small>Red diamond marks the counter. Dots show residents within 96 m. Gray means undetected by that sense. Rings show maximum range before barriers and sleep.</small>
 ${
   s.rows
     .map((a, j) => {
       const input = s.inputs[j];
       const reason = [
         a.barrier,
         a.asleep ? 'Asleep' : null,
         a.distance > a.sight ? 'Beyond sight range' : null,
         !a.heard ? 'Beyond earshot' : null,
       ]
         .filter(Boolean)
         .join(' · ');
       const choice =
         a.draw === null
           ? ''
           : `<br>${w.people[a.id].trait}${a.kin ? ' · relative' : ''} · roll ${(a.draw / 100).toFixed(2)}% · ${a.saw ? 'aid chance ' + a.chance + '%' : 'listen chance 60%'}`;
       return `<article>${link(a.id)} · ${a.distance.toFixed(1)} m · ${input.task ?? 'Between tasks'}<br>
 <b>${a.perception} · ${a.response}</b><br>${a.identified ? 'Recognized traveler · trust −20' : a.saw ? 'Beyond 10 m · no identification' : 'No identification'}<br>
 <small>${reason ? reason + ' · ' : ''}Hearing ${a.sound} m${choice}</small></article>`;
     })
     .join('') || '<p>No bystanders within 96 m.</p>'
 }`;
}

export function casebook(send, date, select) {
  const $ = (id) => document.getElementById(id),
    dialog = $('casebook'),
    form = $('conditions'),
    panel = $('evidence'),
    launch = $('witnesses');
  let view, index;
  function show() {
    const entries = incidents(view.traveler).reverse();
    if (!entries.length) {
      panel.innerHTML = '<p>No incidents yet. Try Dry Hill in The food run at 11:10.</p>';
      return;
    }
    const entry = entries[index] ?? entries[0];
    panel.innerHTML =
      '<select aria-label="Incident">' +
      entries
        .map(
          (e, i) =>
            `<option value="${i}" ${e === entry ? 'selected' : ''}>${date(e.at)} · ${view.plan.records[e.target].name}</option>`,
        )
        .join('') +
      '</select>' +
      report(entry, view, date);
    panel.querySelector('select').onchange = (e) => {
      index = Number(e.target.value);
      show();
    };
  }
  launch.onclick = () => {
    index = 0;
    const c = view.conditions ?? defaults;
    form.elements.wall.checked = c.wall;
    form.elements.noise.checked = c.noise;
    form.elements.range.value = c.range;
    form.elements.seat.value = c.seat;
    $('experiment').open = !incidents(view.traveler).length;
    show();
    dialog.showModal();
    dialog.scrollTop = 0;
  };
  $('leaveCase').onclick = () => dialog.close();
  panel.onclick = (e) => {
    const id = e.target.dataset.person;
    if (id) {
      dialog.close();
      select(id, true);
    }
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    form.querySelector('button').disabled = true;
    send('conditions', {
      action: {
        wall: form.elements.wall.checked,
        noise: form.elements.noise.checked,
        range: Number(form.elements.range.value),
        seat: Number(form.elements.seat.value),
      },
    });
  };
  return (w, busy) => {
    view = w;
    launch.hidden = !w.traveler;
    launch.disabled = busy;
    if (!w.traveler) return;
    $('applied').textContent = 'Active · ' + describe(w.conditions ?? defaults);
    form.querySelector('button').disabled = busy;
  };
}
