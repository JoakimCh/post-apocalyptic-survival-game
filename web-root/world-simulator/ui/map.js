import { layersMenu } from './wilderness.js';
import { packPosition } from '../core/ecology.js';
import { approach } from './frontier.js';
import { regionLayer, drawRegion } from './region.js';
import { position } from '../core/world.js';

import { outdoor, symbol } from './places.js';
import { siteOf } from '../blueprint/community.js';

const $ = (id) => document.getElementById(id);
const svg = $('atlas');
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
function terrain(plan) {
  const { records: sites, streets: roads } = plan;
  let state = plan.seed;
  const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const anchors = outdoor(sites);
  const trees = repeat(85, () => {
    const x = rand() * 1500 - 350,
      y = rand() * 1100 - 300;
    if (anchors.some((p) => Math.hypot(p.x - x, p.y - y) < 107)) return '';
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
      ['#bdaa7f', 10],
      ['#fcf0ce', 7],
    ])}
    <path id="route" fill="none" stroke="#126b59" stroke-width="4" stroke-dasharray="8 6"/>
    ${anchors.map(symbol).join('')}
    ${Object.values(sites)
      .filter((p) => p.parent === 'field')
      .map(
        (p) =>
          `<rect data-id="${p.id}" x="${p.x - 5}" y="${p.y - 4}" width="10" height="8" rx="2" fill="${p.kind === 'object' ? '#387477' : '#945731'}" stroke="#f2e1b5"/>`,
      )
      .join('')}
    <circle id="focusSite" fill="none" stroke="#cc4d16" stroke-width="2" pointer-events="none"/>
    <g id="neighbors">${Object.values(sites)
      .filter((p) => p.kind === 'resident' && p.id !== plan.resident.id)
      .map(
        (p) =>
          `<g data-id="${p.id}" transform="translate(${p.x} ${p.y})">
        <circle r="6" fill="#225e5e" stroke="#fff" stroke-width="1.4"/>
        <circle cy="-1.8" r="1.6" fill="white"/><path d="M-3 3q0-5 3-3q3-2 3 3" fill="white"/>
      </g>`,
      )
      .join('')}</g>
    <g id="names"></g><g id="person" data-id="${plan.resident.id}">
    <circle r="18" fill="#f18032" opacity=".32"/><circle r="11" fill="#d6531d" stroke="white" stroke-width="3"/>
    <circle cy="-3" r="3" fill="white"/><path d="M-5 5q0-8 5-5q5-3 5 5" fill="white"/>
    </g>`;
}

export function map(select) {
  let selected,
    plan,
    view,
    zoom = 1,
    x = 400,
    y = 248,
    scale,
    following = false;
  function draw() {
    if (!view || svg.style.visibility === 'hidden') return;
    const p = position(view);
    const actor = view.people[selected]?.version ? selected : plan.resident.id;
    const tracked = view.wild?.packs[selected] ? packPosition(view, selected) : position(view, actor);
    if (following) ({ x, y } = tracked);
    if (!plan.area)
      for (const marker of $('neighbors').children) {
        const q = position(view, marker.dataset.id);
        marker.setAttribute('transform', 'translate(' + q.x + ' ' + q.y + ')');
      }
    const { width: w, height: h } = svg.getBoundingClientRect();
    const bounds = plan.area?.bounds;
    scale = Math.min(w / (bounds?.width ?? 810), h / (bounds?.height ?? 520)) * zoom;
    if (!scale) return;
    svg.setAttribute('viewBox', [x - w / scale / 2, y - h / scale / 2, w / scale, h / scale].join(' '));
    if (plan.area) return drawRegion(view, selected, x, y, scale, w, h);
    const factor = Math.min(1.45, 1 / scale);
    $('person').setAttribute('transform', `translate(${p.x} ${p.y}) scale(${factor})`);
    const { sites, resident } = plan;
    const focus = plan.records[selected];
    const anchor =
      focus && selected !== resident.id
        ? focus.kind === 'resident'
          ? tracked
          : siteOf(plan.records, focus)
        : null;
    $('focusSite').setAttribute('r', anchor ? 16 : 0);
    if (anchor) {
      $('focusSite').setAttribute('cx', anchor.x);
      $('focusSite').setAttribute('cy', anchor.y + (anchor.direction ?? 0) * 9);
    }
    const showPeople = $('people').checked;
    $('neighbors').style.display = $('person').style.display = showPeople ? '' : 'none';
    const labels = [...Object.values(sites), plan.records.town];
    if (showPeople) labels.push({ ...tracked, id: actor, name: plan.records[actor].name });
    if (scale >= 3.5 && $('labels').checked)
      labels.push(...outdoor(plan.records).filter((a) => a.parent === 'town' && a.kind !== 'junction'));
    $('names').innerHTML = !$('labels').checked
      ? ''
      : labels
          .map((a) => {
            const offset =
              a.id === actor
                ? -32 * factor
                : a.id === 'town'
                  ? -66
                  : a.parent === 'town'
                    ? Math.sign(a.y - plan.records.town.y) * 27
                    : a.id === 'field'
                      ? 68
                      : a.id === 'shop'
                        ? 40
                        : 32;
            const width = a.name.length * 8 + 20;
            return `<g data-id="${a.id}" transform="translate(${a.x} ${a.y + offset}) scale(${factor})">
        <rect x="${-width / 2}" y="-14" width="${width}" height="28" rx="6" fill="${a.id === actor ? '#ae4219' : '#223d35'}"/>
        <text y="5" text-anchor="middle" font-size="14" font-weight="600" fill="white">${a.name}</text></g>`;
          })
          .join('');
    const trip = view.people[actor].trip ?? view.trip;
    const points = trip && (trip.nodes ?? [trip.from, 'fork', trip.to]).map((id) => plan.records[id]);
    $('route').setAttribute(
      'd',
      points && $('paths').checked ? 'M' + points.map((r) => r.x + ' ' + r.y).join(' L') : '',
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
  const limitZoom = (value) => Math.max(0.5, Math.min(plan?.area ? 3000 : 10, value));
  function magnify(by, event) {
    const next = limitZoom(zoom * by);
    if (event && plan?.area && scale && !following) {
      const rect = svg.getBoundingClientRect();
      x += ((event.clientX - rect.left - rect.width / 2) * (1 - zoom / next)) / scale;
      y += ((event.clientY - rect.top - rect.height / 2) * (1 - zoom / next)) / scale;
    }
    zoom = next;
    draw();
  }
  $('plus').onclick = () => magnify(1.35);
  $('minus').onclick = () => magnify(1 / 1.35);
  $('fit').onclick = () => {
    x = plan?.area?.bounds.x ?? 400;
    y = plan?.area?.bounds.y ?? 248;
    zoom = 1;
    following = false;
    draw();
    select(null);
  };
  $('labels').onchange =
    $('paths').onchange =
    $('people').onchange =
      () => {
        picker.hidden = true;
        draw();
      };
  $('hide').onclick = () => {
    svg.style.visibility = svg.style.visibility === 'hidden' ? 'visible' : 'hidden';
    $('hide').textContent = svg.style.visibility === 'hidden' ? 'Show map' : 'Hide map';
    draw();
  };
  svg.onwheel = (e) => {
    e.preventDefault();
    magnify(Math.exp(-e.deltaY * 0.001), e);
  };
  const picker = $('picker');
  function pick(ids) {
    if (!ids.length) return;
    if (plan.area && ids.length > 1) {
      if (
        ids.some(
          (id) => plan.records[id].kind !== 'cell' && (scale < 0.03 || plan.records[id].kind !== 'state'),
        )
      )
        ids = ids.filter((id) => plan.records[id].kind !== 'cell');
      const above = ids.filter((id) => plan.records[id].kind !== 'state');
      if (above.length) ids = above;
      const towns = ids.filter((id) => plan.records[id].families);
      if (towns.length) ids = towns;
    }
    if (ids.length === 1) return select(ids[0], !!plan.area);
    picker.innerHTML =
      '<strong>Choose a target</strong>' +
      ids.map((id) => `<button data-id="${id}">${plan.records[id].name}</button>`).join('');
    picker.hidden = false;
  }
  picker.onclick = (e) => {
    const id = e.target.closest('button')?.dataset.id;
    if (id) select(id, !!plan.area);
  };
  const pointers = new Map();
  let tap, pinch;
  function pair() {
    const [a, b] = pointers.values();
    const rect = svg.getBoundingClientRect();
    return {
      dx: (a.x + b.x - rect.width) / 2 - rect.left,
      dy: (a.y + b.y - rect.height) / 2 - rect.top,
      span: Math.hypot(a.x - b.x, a.y - b.y),
    };
  }
  function anchorPinch() {
    const { dx, dy, span } = pair();
    // Hold the world point beneath the midpoint even when zoom hits a limit.
    pinch = span >= 1 ? { x: x + dx / scale, y: y + dy / scale, span, zoom } : null;
  }
  svg.onpointerdown = (e) => {
    if (e.button !== 0) return;
    svg.setPointerCapture(e.pointerId);
    picker.hidden = true;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size > 1) {
      tap = null;
      if (pointers.size === 2) anchorPinch();
      return;
    }
    tap = new Set();
    for (const el of document.elementsFromPoint(e.clientX, e.clientY)) {
      const id = el.closest('#atlas [data-id]')?.dataset.id;
      if (id) tap.add(id);
    }
  };
  svg.onpointermove = (e) => {
    const previous = pointers.get(e.pointerId);
    if (!previous) return;
    const dx = e.clientX - previous.x,
      dy = e.clientY - previous.y;
    if (tap && Math.hypot(dx, dy) < 5) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    tap = null;
    if (pointers.size === 1) return pan(dx, dy);
    if (pointers.size > 2) return;
    if (!pinch) return anchorPinch();
    const mid = pair();
    const next = limitZoom((pinch.zoom * mid.span) / pinch.span);
    const nextScale = (scale * next) / zoom;
    zoom = next;
    following = false;
    x = pinch.x - mid.dx / nextScale;
    y = pinch.y - mid.dy / nextScale;
    draw();
    select(null);
  };
  function release(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size === 2) anchorPinch();
    else pinch = null;
    if (tap && e.type === 'pointerup') pick([...tap]);
    tap = null;
  }
  svg.onpointercancel = svg.onlostpointercapture = svg.onpointerup = release;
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
  layersMenu(draw);
  new ResizeObserver(draw).observe(svg);
  return {
    render(next) {
      view = next;
      $('landLayers').hidden = !view.wild;
      if (!view.wild && plan !== view.plan) {
        for (const el of $('landMenu').querySelectorAll('input')) svg.classList.remove('omit-' + el.name);
      }
      if (plan !== view.plan) {
        picker.hidden = true;
        plan = view.plan;
        if (view.wild)
          for (const el of $('landMenu').querySelectorAll('input'))
            svg.classList.toggle('omit-' + el.name, !el.checked);
        svg.innerHTML = plan.area ? regionLayer(plan) : terrain(plan);
        $('count').textContent = Object.values(plan.records).filter((p) => p.kind === 'resident').length;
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
    focus(id) {
      selected = id;
      draw();
    },
    trace(trip = approach(view, plan.records[selected]).trip) {
      if (!trip) return;
      const points = trip.nodes.map((id) => plan.records[id]);
      const xs = points.map((p) => p.x),
        ys = points.map((p) => p.y);
      const left = Math.min(...xs),
        right = Math.max(...xs),
        top = Math.min(...ys),
        bottom = Math.max(...ys);
      x = (left + right) / 2;
      y = (top + bottom) / 2;
      const { width, height } = svg.getBoundingClientRect();
      const b = plan.area.bounds;
      const base = Math.min(width / b.width, height / b.height);
      zoom = limitZoom((0.78 * Math.min(width / (right - left || 1), height / (bottom - top || 1))) / base);
      $('paths').checked = true;
      draw();
    },
    center(site) {
      if (view.wild?.packs[site.id]) site = { ...site, ...packPosition(view, site.id) };
      x = site.x;
      y = site.y;
      if (plan.area) {
        const b = plan.area.bounds;
        const rect = svg.getBoundingClientRect();
        const base = Math.min(rect.width / b.width, rect.height / b.height);
        const span =
          site.kind === 'cell' || site.cell || site.kind === 'crossing' || (site.ends && plan.area.crossings)
            ? 3100
            : site.anchor || site.site
              ? site.profile?.levels
                ? 136
                : 112
              : site.kind === 'building'
                ? 56
                : site.kind === 'state'
                  ? Math.max(site.width, site.height) * 1.25
                  : site.families
                    ? 520
                    : site.ends
                      ? site.metres * 1.3
                      : 170;
        if (site.profile?.levels) y += (site.profile.levels.length - 1) * 9 - 8;
        if (site.families) y += 125;
        zoom = site.kind === 'world' ? 1 : limitZoom(Math.min(rect.width, rect.height) / (span * base));
      } else zoom = site.kind === 'town' ? 2.05 : site.parent === 'town' ? 4 : 1.6;
      draw();
    },
  };
}
