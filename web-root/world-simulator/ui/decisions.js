import { rules } from '../core/decisions.js';

export function explain(d, date) {
  if (!d) return '<p>Waiting for the first plan.</p>';
  const { rows, selected, rule, odds } = d;
  let text = 'Highest available priority wins. No draw.';
  if (rule) {
    const r = rules[rule.key];
    text =
      r.title +
      ' · ' +
      rule.chance +
      '% · ' +
      (rule.force
        ? 'Forced ' + rule.force + ' once. No draw.'
        : rule.draw === null
          ? 'Certain result. No draw.'
          : 'Draw ' +
            (rule.index + 1) +
            ' was ' +
            (rule.draw / 100).toFixed(2) +
            '%. Below ' +
            rule.chance +
            '% selects ' +
            r.alternative +
            '.');
  }
  return (
    '<h3>Last plan · ' +
    rows[selected].kind +
    '</h3><p>' +
    date(d.at) +
    '</p><p>' +
    text +
    '</p>' +
    '<table><thead><tr><th>Activity</th><th>Priority</th><th>Odds</th></tr></thead><tbody>' +
    rows
      .map(
        (r, i) =>
          `<tr class="${i === selected ? 'winner' : ''}"><th>${i === selected ? '✓ ' : ''}${r.kind}</th><td>${r.score}</td><td>${odds[i]}%</td></tr><tr><td colspan="3">${r.blocked ? 'Blocked · ' + r.blocked : r.reason}</td></tr>`,
      )
      .join('') +
    '</tbody></table>'
  );
}

export function experiments(p, apply) {
  const box = document.getElementById('odds');
  const signature = JSON.stringify(p.preferences);
  if (box.dataset.signature === signature) return;
  box.dataset.signature = signature;
  box.innerHTML = Object.entries(rules)
    .map(([key, r]) => {
      const s = p.preferences[key];
      return `<form data-rule="${key}"><strong>${r.title}</strong>
      <label>Chance (%) <input name="chance" type="number" min="0" max="100" required value="${s.chance}"></label>
      <label>Next eligible choice <select name="force"><option value="">Use chance</option>${[r.primary, r.alternative].map((k) => `<option value="${k}" ${s.force === k ? 'selected' : ''}>Force ${k}</option>`).join('')}</select></label>
      <button>Apply</button> <small>${s.draws} draws · ${s.chance}% active${s.force ? ' · ' + s.force + ' pending' : ''}</small></form>`;
    })
    .join('');
  box.onsubmit = (e) => {
    e.preventDefault();
    const form = e.target;
    apply({
      key: form.dataset.rule,
      chance: form.elements.chance.valueAsNumber,
      force: form.elements.force.value || null,
    });
  };
}
