import { route } from '../core/geography.js';
const stroke = (path, color, width, extra = '') =>
  `<path d="${path}" vector-effect="non-scaling-stroke" stroke="${color}" stroke-width="${width}" fill="none" ${extra}/>`;
const segment = (r, points) =>
  r.ends.map((id, i) => (i ? 'L' : 'M') + points[id].x + ' ' + points[id].y).join('');
export function gridBase(area) {
  const points = Object.fromEntries(area.crossings.map((p) => [p.id, p]));
  const roads = area.roads.map((r) => segment(r, points)).join('');
  const spurs = area.towns
    .map((t) => 'M' + t.x + ' ' + t.y + 'L' + points[t.gate].x + ' ' + points[t.gate].y)
    .join('');
  return (
    stroke(roads, '#9d8d69', 0.85, 'opacity=".72"') + stroke(spurs, '#836645', 1.8) + '<g class="lanes"></g>'
  );
}
export function bypass(view, r) {
  return route(view.plan, ...r.ends, [...view.closed, r.id]);
}
export function drawGrid(view, x, y, w, h, scale, focus, paths) {
  const g = document.querySelector('#atlas .lanes');
  const { area, records } = view.plan;
  const key = [x, y, w, h, scale, focus, paths, ...view.closed].join('|');
  if (g.dataset.key === key) return;
  g.dataset.key = key;
  const near = scale > 0.026;
  let html = '';
  for (const r of area.roads) {
    const shut = view.closed.includes(r.id);
    if (
      !shut &&
      r.id !== focus &&
      (!near || Math.abs(r.x - x) > w / (2 * scale) + 580 || Math.abs(r.y - y) > h / (2 * scale) + 580)
    )
      continue;
    const d = segment(r, records);
    const color = shut ? '#b13722' : r.id === focus ? '#126e67' : r.kind === 'pass' ? '#aa6439' : '#8b744b';
    html +=
      '<g data-id="' +
      r.id +
      '">' +
      stroke(d, '#fff9dc', 5) +
      stroke(d, color, shut || r.id === focus ? 4 : 2, shut ? 'stroke-dasharray="7 4"' : '') +
      stroke(d, 'transparent', 12) +
      '</g>';
  }
  const r = records[focus];
  if (paths && r?.ends && view.closed.includes(focus)) {
    const trip = bypass(view, r);
    if (trip)
      html += stroke(
        trip.nodes.map((id, i) => (i ? 'L' : 'M') + records[id].x + ' ' + records[id].y).join(''),
        '#116653',
        4,
        'class="bypass" pointer-events="none"',
      );
  }
  g.innerHTML = html;
}
