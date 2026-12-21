import { crossCountry, modes } from '../core/crosscountry.js';

// A map measurement stays with this view and does not change the simulation.
const surveys = new WeakMap();
export function surveyPanel(plan, cell) {
  const s = surveys.get(plan);
  let html = '<h3>Cross-country routes</h3>';
  if (!s || s.from !== cell.id) html += '<button id="pinCell">Start here</button>';
  if (!s) return html;
  html += '<button id="clearPin">Clear start · ' + plan.records[s.from].name + '</button>';
  if (s.from === cell.id) return html + '<p>Select a second cell to compare routes away from roads.</p>';
  if (s.to !== cell.id) {
    s.to = cell.id;
    s.mode = 0;
    s.paths = modes.map((mode) => crossCountry(plan, s.from, s.to, mode));
  }
  return (
    html +
    modes
      .map((mode, i) => {
        const p = s.paths[i];
        return p
          ? '<button data-survey="' +
              i +
              '">' +
              mode +
              ' · ' +
              (p.metres / 1000).toFixed(2) +
              ' km · ' +
              Math.ceil(p.seconds / 60) +
              ' min</button>'
          : '<p>' + mode + ' · No path</p>';
      })
      .join('')
  );
}
export function bindSurvey(plan, id, atlas, inspect) {
  const pin = document.getElementById('pinCell'),
    clear = document.getElementById('clearPin');
  if (pin)
    pin.onclick = () => {
      surveys.set(plan, { from: id });
      atlas.focus(id);
      inspect();
    };
  if (clear)
    clear.onclick = () => {
      surveys.delete(plan);
      atlas.focus(id);
      inspect();
    };
  for (const button of document.querySelectorAll('[data-survey]'))
    button.onclick = () => {
      const s = surveys.get(plan);
      s.mode = Number(button.dataset.survey);
      atlas.trace(s.paths[s.mode]);
    };
}
export function drawSurvey(plan, focus, scale) {
  const s = surveys.get(plan);
  if (!s) return '';
  const a = plan.records[s.from],
    path = s.to === focus ? s.paths?.[s.mode] : null;
  let html =
    '<circle cx="' +
    a.x +
    '" cy="' +
    a.y +
    '" r="' +
    9 / scale +
    '" fill="#703673" stroke="white" stroke-width="2" vector-effect="non-scaling-stroke" pointer-events="none"/>';
  if (path)
    html +=
      '<polyline class="surveyRoute" points="' +
      path.nodes.map((k) => plan.records[k].x + ',' + plan.records[k].y).join(' ') +
      '" fill="none" stroke="#703673" stroke-width="4" stroke-dasharray="7 4" vector-effect="non-scaling-stroke" pointer-events="none"/>';
  return html;
}
