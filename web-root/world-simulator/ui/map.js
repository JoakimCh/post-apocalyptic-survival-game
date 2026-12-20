import { position } from '../core/world.js';

const $ = (id) => document.getElementById(id);
const svg = $('atlas');
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const house = (x, y, color) => `<g transform="translate(${x} ${y})">
  <rect x="-22" y="-15" width="53" height="38" fill="#635038" opacity=".25"/>
  <path fill="${color}" stroke="#594e3a" stroke-width="2" d="M-26 -17h52v34h-52z"/>
  <path d="M-26 0h52v17h-52z" fill="#382c22" opacity=".29"/>
  <path d="M-26 0h52" stroke="#fff0bf" stroke-width="2"/>
  <rect x="12" y="-10" width="6" height="7" fill="#544c3c"/></g>`;

function terrain(plan) {
  const { sites, roads } = plan;
  let state = plan.seed;
  const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const trees = repeat(85, () => {
    const x = rand() * 1500 - 350,
      y = rand() * 1100 - 300;
    if (Object.values(sites).some((p) => Math.hypot(p.x - x, p.y - y) < 107)) return '';
    return `<g transform="translate(${x} ${y})">${repeat(14, () => {
      const r = 5 + rand() * 9;
      return `<g transform="translate(${rand() * 80 - 40} ${rand() * 60 - 30})">
        <circle cx="3" cy="4" r="${r}" fill="#5b633f" opacity=".28"/>
        <circle r="${r}" fill="${rand() > 0.5 ? '#819762' : '#a1af73'}" stroke="#748854"/>
        <circle cx="-2" cy="-2" r="${r * 0.6}" fill="#cdd497" opacity=".38"/></g>`;
    })}</g>`;
  });
  const river = 'M-600 290 Q-130 250 80 420 T550 475 T1400 530';
  const road = roads.map(([a, b]) => `M${sites[a].x} ${sites[a].y} L${sites[b].x} ${sites[b].y}`).join(' ');
  const lines = (d, colors) =>
    colors
      .map(([stroke, width]) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}"/>`)
      .join('');
  return `<defs>
    <pattern id="grass" width="70" height="70" patternUnits="userSpaceOnUse">
      <path d="M12 11l-2 -4m4 4 2 -3M43 51l-1 -3m3 3 2 -4" stroke="#abae79" fill="none"/>
      ${repeat(50, () => `<circle cx="${rand() * 70}" cy="${rand() * 70}" r=".65" fill="#beb88b"/>`)}
    </pattern></defs>
    ${repeat(18, (i) => `<path fill="none" stroke="#c9c89f" d="M-500 ${i * 23 - 360}q500 510 790 228t780 64"/>`)}
    <rect x="-1500" y="-1500" width="4000" height="4000" fill="url(#grass)"/>
    ${trees}
    ${lines(river, [
      ['#b7be91', 69],
      ['#efe4bf', 49],
      ['#78a6a0', 39],
      ['#98c3bc', 34],
    ])}
    ${lines(road, [
      ['#bdaa7f', 18],
      ['#fcf0ce', 14],
    ])}
    <path id="route" fill="none" stroke="#126b59" stroke-width="4" stroke-dasharray="8 6"/>
    ${Object.values(sites)
      .map(
        (p) => `<g data-id="${p.id}" transform="translate(${p.x} ${p.y})">
    ${
      {
        home: house(-12, -25, '#bd6345') + house(28, -28, '#93765b').replace('translate', 'scale(.56) translate'),
        field: `<g transform="rotate(-10)"><rect x="-58" y="-44" width="116" height="88" fill="#a57c47" stroke="#fff3ce" stroke-width="4"/>
      ${repeat(10, (i) => `<path stroke="#dabc55" stroke-width="7" d="M${i * 11 - 50} -39v78"/>`)}</g>`,
        shop:
          house(0, -19, '#577f7d') +
          '<path d="M-26 -8h52" stroke="#fff1ce" stroke-width="10"/><path d="M-26 -8h52" stroke="#c85e42" stroke-width="10" stroke-dasharray="6 6"/>',
        fork: '<circle r="8" fill="#fcf0ce" stroke="#977f58" stroke-width="3"/>',
      }[p.id]
    }
    </g>`,
      )
      .join('')}
    <g id="names"></g><g id="person" data-id="${plan.resident.id}">
    <circle r="18" fill="#f18032" opacity=".32"/><circle r="11" fill="#d6531d" stroke="white" stroke-width="3"/>
    <circle cy="-3" r="3" fill="white"/><path d="M-5 5q0-8 5-5q5-3 5 5" fill="white"/>
    </g>`;
}

export function map(select) {
  let plan,
    view,
    zoom = 1,
    x = 400,
    y = 248,
    scale,
    following = false;
  function draw() {
    if (!view || svg.style.visibility === 'hidden') return;
    const p = position(view);
    if (following) ({ x, y } = p);
    const w = svg.clientWidth,
      h = svg.clientHeight;
    scale = Math.min(w / 810, h / 520) * zoom;
    if (!scale) return;
    svg.setAttribute('viewBox', [x - w / scale / 2, y - h / scale / 2, w / scale, h / scale].join(' '));
    const factor = Math.min(1.45, 1 / scale);
    $('person').setAttribute('transform', `translate(${p.x} ${p.y}) scale(${factor})`);
    const { sites, resident } = plan;
    const labels = [...Object.values(sites), { ...resident, ...p }];
    $('names').innerHTML = !$('labels').checked
      ? ''
      : labels
          .map((a) => {
            const offset = a.id === resident.id ? -32 * factor : a.id === 'field' ? 68 : 32;
            const width = a.name.length * 8 + 20;
            return `<g data-id="${a.id}" transform="translate(${a.x} ${a.y + offset}) scale(${factor})">
        <rect x="${-width / 2}" y="-14" width="${width}" height="28" rx="6" fill="${a.id === resident.id ? '#ae4219' : '#223d35'}"/>
        <text y="5" text-anchor="middle" font-size="14" font-weight="600" fill="white">${a.name}</text></g>`;
          })
          .join('');
    const from = sites[view.trip?.from],
      to = sites[view.trip?.to];
    $('route').setAttribute(
      'd',
      view.trip && $('paths').checked
        ? `M${from.x} ${from.y} L${sites.fork.x} ${sites.fork.y} L${to.x} ${to.y}`
        : '',
    );
    const metres = [500, 200, 100, 50, 20, 10, 5].find((n) => n * scale <= 110) ?? 5;
    $('scale').style.width = metres * scale + 'px';
    $('scale').textContent = metres + ' m';
  }
  function pan(dx, dy) {
    following = false;
    x -= dx / scale;
    y -= dy / scale;
    draw();
    select(null);
  }
  function magnify(by) {
    zoom = Math.max(0.5, Math.min(10, zoom * by));
    draw();
  }
  $('plus').onclick = () => magnify(1.35);
  $('minus').onclick = () => magnify(1 / 1.35);
  $('fit').onclick = () => {
    x = 400;
    y = 248;
    zoom = 1;
    following = false;
    draw();
    select(null);
  };
  $('labels').onchange = $('paths').onchange = draw;
  $('hide').onclick = () => {
    svg.style.visibility = svg.style.visibility === 'hidden' ? 'visible' : 'hidden';
    $('hide').textContent = svg.style.visibility === 'hidden' ? 'Show map' : 'Hide map';
    draw();
  };
  svg.onwheel = (e) => {
    e.preventDefault();
    magnify(Math.exp(-e.deltaY * 0.001));
  };
  let drag;
  svg.onpointerdown = (e) => {
    svg.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, id: e.target.closest('[data-id]')?.dataset.id };
  };
  svg.onpointermove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (drag.id && Math.hypot(dx, dy) < 5) return;
    drag = { x: e.clientX, y: e.clientY };
    pan(dx, dy);
  };
  svg.onpointercancel = () => (drag = null);
  svg.onpointerup = () => {
    if (drag?.id) select(drag.id);
    drag = null;
  };
  svg.onkeydown = (e) => {
    const keys = { ArrowLeft: [50, 0], ArrowRight: [-50, 0], ArrowUp: [0, 50], ArrowDown: [0, -50] };
    if (keys[e.key]) {
      e.preventDefault();
      pan(...keys[e.key]);
    }
    if (['+', '='].includes(e.key)) $('plus').click();
    if (e.key === '-') $('minus').click();
    if (e.key === '0') $('fit').click();
  };
  new ResizeObserver(draw).observe(svg);
  return {
    render(next) {
      view = next;
      if (plan !== view.plan) {
        plan = view.plan;
        svg.innerHTML = terrain(plan);
      }
      draw();
    },
    follow(value) {
      following = value;
      draw();
    },
    get following() {
      return following;
    },
    center(site) {
      x = site.x;
      y = site.y;
      zoom = Math.max(zoom, 1.6);
      draw();
    },
  };
}
