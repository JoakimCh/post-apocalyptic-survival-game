import { RIVER_HALF_WIDTH, basinRivers, plannedRiversInRegion } from './river-plan.js?v=procedural-3';
import { cityGallery, cityGallerySite } from './city-gallery.js?v=procedural-3';
import { TILE_SAMPLES, tileSpan } from './map-relief.js?v=procedural-3';
import { createMinimap } from './minimap.js?v=procedural-3';
import { nearestRoad, planRoadRoute, routeInstructions, waypointRoads } from './road-navigation.js?v=procedural-3';
import { DISTRICT_SIZE, mosaicDistrictAt, mosaicRoadOpen, reservoirOutline } from './mosaic-layout.js?v=procedural-3';
import { ridgeRoadPlan } from './ridge-road.js?v=procedural-3';
import { roadsideStopAt } from './roadside-sites.js?v=procedural-3';
import { REGION_SIZE, regionAtWorld, reliefSettingName, worldAtRegion } from './terrain.js?v=procedural-3';
import { stateAt, worldCities } from './world-definition.js?v=procedural-3';

const MIN_ZOOM = 14;
const MAX_ZOOM = 460;
const RELIEF_WORKER = new URL('./map-worker.js?v=procedural-3', import.meta.url);
// Relief tiles are built in a worker and kept, so panning back is instant.
const MIN_LEVEL = -2;
const MAX_LEVEL = 4;
const KEPT_TILES = 600;
const formatDistance = metres => metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${Math.round(metres / 5) * 5} m`;
const label = { fuel: 'Fuel stop', motel: 'Motel', diner: 'Diner', works: 'Industrial site' };
const colors = { grid: '#e8dcc017', road: '#b7a47c', station: '#eeaf8d', city: '#e5b474', stop: '#cdd0b3' };

export function createWorldMap(definition, playerPosition, { teleport } = {}) {
  const { seed, states } = definition;
  const dialog = document.querySelector('#map-dialog');
  const canvas = document.querySelector('#map-canvas');
  const context = canvas.getContext('2d');
  const drawMinimap = createMinimap(document.querySelector('#minimap-canvas'), seed, cityGallery(definition), definition.railway);
  const mapStatus = document.querySelector('#map-status');
  const waypointStatus = document.querySelector('#map-waypoint');
  const clearButton = document.querySelector('#map-clear');
  const teleportButton = document.querySelector('#map-teleport');
  const destinations = document.querySelector('#map-destinations');
  const visited = new Set();
  const progressKey = `mosaic-map-visited-v1:${seed}`;
  try {
    const saved = JSON.parse(localStorage.getItem(progressKey) ?? '[]');
    if (Array.isArray(saved)) for (const cell of saved.slice(-4096)) if (typeof cell === 'string') visited.add(cell);
  } catch { /* play still works with browser storage disabled */ }

  let center;
  let zoom = 64;
  let waypoint;
  let marker;
  let approaches;
  let lastStart;
  let planned;
  let route;
  let lastCell;
  let refreshDistance = 0;
  let hits = [];
  let queued = false;
  const pointers = new Map();
  let dragged = false;
  const relief = createReliefTiles(seed, () => schedule());
  const mapLines = new WeakMap();
  const cellKey = (u, v) => `${Math.floor(u)},${Math.floor(v)}`;
  const known = point => visited.has(cellKey(point.u, point.v));
  const galleryCity = cityGallerySite(definition);
  // A development build: every city shows its name, visited or not.
  const cityName = city => city.id === galleryCity?.id ? city.name + ' · Building gallery' : city.name;

  function districtVisited(dx, dz) {
    for (let row = 0; row < DISTRICT_SIZE; row++) {
      for (let col = 0; col < DISTRICT_SIZE; col++) {
        if (visited.has(cellKey(dx * DISTRICT_SIZE + col, dz * DISTRICT_SIZE + row))) return true;
      }
    }
    return false;
  }

  function updateDestinations() {
    destinations.length = 1;
    for (const state of states) {
      for (const city of state.cities) destinations.add(new Option(`${state.name} · ${cityName(city)}`, city.id));
    }
    for (const station of definition.railway?.stations ?? []) destinations.add(new Option(station.name, station.id));
    const towns = [...(definition.towns ?? [])].sort((p, q) => p.name.localeCompare(q.name));
    for (const town of towns) destinations.add(new Option(`Open country · ${town.name}`, town.id));
    destinations.value = waypoint?.id ?? '';
  }

  function updatePlayer(now = 0) {
    if (now && now < refreshDistance) return;
    refreshDistance = now + 120;
    const player = playerPosition();
    const point = regionAtWorld(player.x, player.z, seed);
    const key = cellKey(point.u, point.v);
    if (key !== lastCell) {
      lastCell = key;
      if (!visited.has(key)) {
        if (visited.size >= 4096) visited.delete(visited.values().next().value);
        visited.add(key);
        try { localStorage.setItem(progressKey, JSON.stringify([...visited])); } catch { /* optional storage */ }
      }
    }
    marker = { ...point, ...player };
    if (waypoint) {
      const start = nearestRoad(point, seed);
      if (!lastStart || lastStart.edge !== start.edge || Math.abs(lastStart.along - start.along) > (start.plan ? 0.004 : 0.055)) {
        planned = planRoadRoute(start, approaches, seed);
        lastStart = start;
      }
      route = planned ? [start.snap, ...planned.slice(planned.length === 1 ? 0 : 1)] : null;
      // Into town along the spoke the route arrived by.
      const entry = route && approaches.find(road => road.inTown && road.snap.u === route.at(-1).u && road.snap.v === route.at(-1).v);
      if (entry) route.push(...entry.inTown);
      const city = waypoint.id && worldCities(definition).find(site => site.id === waypoint.id);
      const name = city ? cityName(city) : waypoint.name;
      const metres = Math.hypot(waypoint.x - player.x, waypoint.z - player.z);
      const { turn, distance } = routeInstructions(route ?? []);
      const roadOffset = start.offset * REGION_SIZE;
      let wrongWay = false;
      if (player.driving && route?.length > 1) {
        const a = route[0];
        const b = route[1];
        const length = Math.hypot(b.u - a.u, b.v - a.v);
        if (length > 0.03) {
          const sample = Math.min(1, 0.045 / length);
          const onRoad = worldAtRegion(a.u, a.v, seed);
          const ahead = worldAtRegion(a.u + (b.u - a.u) * sample, a.v + (b.v - a.v) * sample, seed);
          const dx = ahead.x - onRoad.x;
          const dz = ahead.z - onRoad.z;
          wrongWay = (dx * Math.sin(player.yaw) + dz * Math.cos(player.yaw)) / Math.hypot(dx, dz) > 0.65;
        }
      }
      let guidance;
      if (metres < 25) guidance = 'Arrived';
      else if (!route) guidance = `Waypoint · ${formatDistance(metres)} direct`;
      else if (distance < 28) guidance = `Waypoint off road · ${formatDistance(metres)}`;
      else if (roadOffset > 46 && player.driving) guidance = `Join road · ${formatDistance(roadOffset)}`;
      else if (wrongWay) guidance = 'Turn around';
      else if (turn) guidance = turn.distance < 32 ? `Turn ${turn.direction}`
        : `Turn ${turn.direction} in ${formatDistance(turn.distance)}`;
      else guidance = `Continue · ${formatDistance(distance)}`;
      waypointStatus.textContent = guidance;
      waypointStatus.title = name;
    }
    drawMinimap(marker, route, waypoint);
  }

  // A city is reached by the highway junctions where its spokes begin, then along a spoke into town.
  function cityApproaches(point) {
    const city = point.id && worldCities(definition).find(site => site.id === point.id);
    if (!city) return null;
    const roads = city.streets.filter(street => street.kind === 'spoke').map(spoke => {
      const junction = regionAtWorld(spoke.x1, spoke.z1, seed);
      const road = nearestRoad(junction, seed);
      return { ...road, offset: 0, inTown: [regionAtWorld(spoke.x0, spoke.z0, seed), { u: city.u, v: city.v }] };
    });
    return roads.length ? roads : null;
  }

  function setWaypoint(point) {
    waypoint = point ? { ...point, ...worldAtRegion(point.u, point.v, seed) } : null;
    approaches = waypoint ? cityApproaches(waypoint) ?? waypointRoads(waypoint, seed) : null;
    lastStart = null;
    planned = null;
    route = null;
    destinations.value = waypoint?.id ?? '';
    clearButton.disabled = !waypoint;
    teleportButton.disabled = !waypoint || !teleport;
    waypointStatus.hidden = !waypoint;
    if (!waypoint) waypointStatus.textContent = '';
    updatePlayer();
    schedule();
  }

  function schedule() {
    if (!dialog.open || queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (dialog.open) render();
    });
  }

  function drawReservoir(lake, px, py) {
    context.beginPath();
    reservoirOutline(lake, seed).forEach(({ u, v }, i) => {
      if (i === 0) context.moveTo(px(u), py(v));
      else context.lineTo(px(u), py(v));
    });
    context.closePath();
    context.fillStyle = '#356869';
    context.fill();
    context.strokeStyle = '#528f92';
    context.lineWidth = 1;
    context.stroke();
  }

  function render() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio, 2);
    const w = Math.round(width * ratio);
    const h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.fillStyle = '#212921';
    context.fillRect(0, 0, width, height);
    const px = u => width / 2 + (u - center.u) * zoom;
    const py = v => height / 2 + (v - center.v) * zoom;
    const left = Math.floor(center.u - width / (2 * zoom));
    const right = Math.ceil(center.u + width / (2 * zoom));
    const top = Math.floor(center.v - height / (2 * zoom));
    const bottom = Math.ceil(center.v + height / (2 * zoom));
    hits = [];
    const inside = p => p.u >= left && p.u <= right && p.v >= top && p.v <= bottom;
    relief.draw(context, zoom, px, py, center.u - width / (2 * zoom), center.v - height / (2 * zoom),
      center.u + width / (2 * zoom), center.v + height / (2 * zoom));
    if (zoom >= 18) {
      context.beginPath();
      for (let u = left; u <= right; u++) { context.moveTo(px(u), 0); context.lineTo(px(u), height); }
      for (let v = top; v <= bottom; v++) { context.moveTo(0, py(v)); context.lineTo(width, py(v)); }
      context.strokeStyle = colors.grid;
      context.lineWidth = 1;
      context.stroke();
    }
    // Rivers are planned basin by basin; one more is planned after each frame until the view is full.
    const { rivers, missing } = plannedRiversInRegion(left, top, right, bottom, seed);
    if (missing) {
      setTimeout(() => {
        basinRivers(...missing, seed);
        schedule();
      }, 0);
    }
    for (const river of rivers) {
      const { minU, maxU, minV, maxV } = river.bounds;
      if (maxU < left || minU > right || maxV < top || minV > bottom) continue;
      context.beginPath();
      for (const [i, { u, v }] of river.points.entries()) {
        if (i) context.lineTo(px(u), py(v));
        else context.moveTo(px(u), py(v));
      }
      context.lineWidth = Math.max(1.5, 2 * RIVER_HALF_WIDTH * zoom / REGION_SIZE);
      context.strokeStyle = '#528f92';
      context.stroke();
    }
    context.beginPath();
    for (let v = top; v <= bottom; v++) {
      for (let u = left; u <= right; u++) {
        if (u < right && mosaicRoadOpen(u + 0.5, v, true, seed)) {
          context.moveTo(px(u), py(v)); context.lineTo(px(u + 1), py(v));
        }
        if (v < bottom && mosaicRoadOpen(u, v + 0.5, false, seed)) {
          context.moveTo(px(u), py(v)); context.lineTo(px(u), py(v + 1));
        }
      }
    }
    context.lineWidth = zoom >= 45 ? 1.6 : 0.9;
    context.strokeStyle = colors.road;
    context.stroke();
    // City streets and the roads that join them to the highways, drawn to width when zoomed in.
    if (zoom >= 20) {
      context.strokeStyle = colors.road;
      context.lineCap = 'square';
      for (const city of worldCities(definition)) {
        // A town spans the highway between cells, so cull by its reach rather than by its cell.
        const reach = city.shelf.edge / REGION_SIZE + 0.05;
        if (city.u - reach > right || city.u + reach < left || city.v - reach > bottom || city.v + reach < top) continue;
        // Streets are straight in the world, so they bend slightly on the map: draw them in pieces.
        if (!mapLines.has(city)) mapLines.set(city, city.streets.map(street => {
          const pieces = Math.max(1, Math.ceil(Math.hypot(street.x1 - street.x0, street.z1 - street.z0) / 40));
          return {
            width: street.width, minor: street.kind === 'street',
            points: Array.from({ length: pieces + 1 }, (_, i) => regionAtWorld(
              street.x0 + (street.x1 - street.x0) * i / pieces, street.z0 + (street.z1 - street.z0) * i / pieces, seed)),
          };
        }));
        for (const { width, minor, points } of mapLines.get(city)) {
          context.beginPath();
          points.forEach(({ u, v }, i) => (i ? context.lineTo(px(u), py(v)) : context.moveTo(px(u), py(v))));
          context.lineWidth = Math.max(minor ? 0.7 : 1.1, width / REGION_SIZE * zoom);
          context.stroke();
        }
      }
      context.lineCap = 'butt';
    }

    for (let dz = Math.floor(top / DISTRICT_SIZE); dz <= Math.floor(bottom / DISTRICT_SIZE); dz++) {
      for (let dx = Math.floor(left / DISTRICT_SIZE); dx <= Math.floor(right / DISTRICT_SIZE); dx++) {
        const { lake, massif, traverse } = mosaicDistrictAt(dx, dz, seed);
        if (traverse) {
          const { points } = ridgeRoadPlan(traverse, seed);
          context.beginPath();
          for (const [i, { u, v }] of points.entries()) {
            if (i) context.lineTo(px(u), py(v));
            else context.moveTo(px(u), py(v));
          }
          context.strokeStyle = colors.road;
          context.lineWidth = zoom >= 45 ? 1.6 : 0.9;
          context.stroke();
        }
        for (const water of [lake, massif?.summitLake]) {
          if (!water || water.u + water.radiusU < left || water.u - water.radiusU > right ||
              water.v + water.radiusV < top || water.v - water.radiusV > bottom) continue;
          drawReservoir(water, px, py);
          const name = water === massif?.summitLake ? 'Summit lake' : known(water) ? 'Discovered reservoir' : 'Reservoir';
          hits.push({ ...water, name, type: 'water' });
        }
        if (zoom >= 67 && districtVisited(dx, dz)) {
          const stop = roadsideStopAt(dx, dz, seed, definition);
          if (stop && inside(stop) && known(stop)) {
            hits.push({ u: stop.u, v: stop.v, name: label[stop.buildings[0].type], type: 'stop' });
          }
        }
      }
    }
    for (const state of states) {
      if (state.right < left || state.left > right || state.bottom < top || state.top > bottom) continue;
      // A light wash inside, then a dark casing under a bright dashed line, so the border reads
      // over both pale flats and dark mountains.
      const box = [px(state.left), py(state.top), (state.right - state.left) * zoom, (state.bottom - state.top) * zoom];
      context.fillStyle = 'rgba(255, 214, 140, 0.08)';
      context.fillRect(...box);
      context.lineWidth = 5;
      context.strokeStyle = 'rgba(30, 22, 12, 0.75)';
      context.strokeRect(...box);
      context.lineWidth = 2.5;
      context.strokeStyle = '#ffd27a';
      context.setLineDash([9, 4]);
      context.strokeRect(...box);
      context.setLineDash([]);
      if (zoom >= 20) {
        context.font = 'bold 13px system-ui';
        context.fillStyle = '#f0ca88';
        context.fillText(state.name, px(state.left) + 6, py(state.top) + 17);
      }
    }
    if (definition.railway) {
      const { points, stations } = definition.railway;
      for (const underground of [false, true]) {
        context.beginPath();
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1], b = points[i];
          if (Boolean(a.bore && a.s >= a.bore.start && b.s <= a.bore.end) !== underground) continue;
          if (!inside(a) && !inside(b)) continue;
          context.moveTo(px(a.u), py(a.v));
          context.lineTo(px(b.u), py(b.v));
        }
        context.strokeStyle = underground ? '#806b61' : '#e39b7b';
        context.lineWidth = underground ? 1.35 : 2.1;
        context.stroke();
      }
      for (const station of stations) {
        if (!inside(station)) continue;
        const x = px(station.u), y = py(station.v);
        context.fillStyle = '#412d29';
        context.fillRect(x - 5, y - 5, 10, 10);
        context.fillStyle = '#eeaf8d';
        context.fillRect(x - 3, y - 3, 6, 6);
        hits.push({ ...station, type: 'station' });
      }
    }
    for (const city of worldCities(definition)) {
      if (inside(city)) hits.push({ ...city, name: `${cityName(city)} · ${city.profile.size}`, type: 'city' });
    }
    if (route?.length) {
      context.beginPath();
      route.forEach(({ u, v }, i) => {
        if (i === 0) context.moveTo(px(u), py(v));
        else context.lineTo(px(u), py(v));
      });
      context.strokeStyle = '#4a371e';
      context.lineWidth = 7;
      context.stroke();
      context.strokeStyle = '#ffc96e';
      context.lineWidth = 4;
      context.stroke();
      const end = route.at(-1);
      if (Math.hypot(end.u - waypoint.u, end.v - waypoint.v) > 0.012) {
        context.beginPath();
        context.moveTo(px(end.u), py(end.v));
        context.lineTo(px(waypoint.u), py(waypoint.v));
        context.setLineDash([4, 4]);
        context.lineWidth = 2;
        context.stroke();
        context.setLineDash([]);
      }
    }
    // Larger places are labelled first. Each label tries four spots round its marker and is left
    // out where it would cover one already placed, so neighbouring names never run together.
    const rank = target => target.type === 'station' ? 1 : target.type !== 'city' ? 3 : { city: 0, town: 1, hamlet: 2 }[target.profile.size];
    const placed = [];
    context.font = '12px system-ui';
    for (const target of hits.filter(target => target.type !== 'water').sort((a, b) => rank(a) - rank(b))) {
      const x = px(target.u);
      const y = py(target.v);
      context.fillStyle = colors[target.type];
      const size = target.type !== 'city' ? 5 : { city: 9, town: 7, hamlet: 5 }[target.profile.size];
      context.fillRect(x - size / 2, y - size / 2, size, size);
      placed.push({ left: x - size / 2, right: x + size / 2, top: y - size / 2, bottom: y + size / 2 });
      // Hamlets are named only closer in, so the overview stays readable.
      if (zoom < (target.profile?.size === 'hamlet' ? 90 : 34)) continue;
      const width = context.measureText(target.name).width;
      const spot = [[9, 13], [9, -4], [-9 - width, 13], [-9 - width, -4]].map(([dx, dy]) => ({
        x: x + dx, y: y + dy, left: x + dx - 2, right: x + dx + width + 2, top: y + dy - 11, bottom: y + dy + 3,
      })).find(box => !placed.some(other => box.left < other.right && other.left < box.right &&
        box.top < other.bottom && other.top < box.bottom));
      if (!spot) continue;
      placed.push(spot);
      context.strokeStyle = '#1c241f';
      context.lineWidth = 3;
      context.strokeText(target.name, spot.x, spot.y);
      context.fillText(target.name, spot.x, spot.y);
    }
    if (waypoint) {
      context.strokeStyle = '#e36958';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(px(waypoint.u), py(waypoint.v), 10, 0, Math.PI * 2);
      context.stroke();
    }
    context.save();
    context.translate(px(marker.u), py(marker.v));
    context.rotate(-marker.yaw);
    context.fillStyle = '#f9efc9';
    context.strokeStyle = '#242622';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(0, -10);
    context.lineTo(7, 7);
    context.lineTo(0, 3);
    context.lineTo(-7, 7);
    context.closePath();
    context.stroke();
    context.fill();
    context.restore();
    const state = stateAt(definition, marker.u, marker.v);
    mapStatus.textContent = `${state?.name ?? 'Open country'} · ${Math.floor(marker.u)}, ${Math.floor(marker.v)}`;
  }

  function zoomAt(factor, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
    const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom * factor));
    center.u += (x - canvas.clientWidth / 2) * (1 / zoom - 1 / next);
    center.v += (y - canvas.clientHeight / 2) * (1 / zoom - 1 / next);
    zoom = next;
    schedule();
  }

  function showStates() {
    const left = Math.min(...states.map(state => state.left));
    const right = Math.max(...states.map(state => state.right));
    const top = Math.min(...states.map(state => state.top));
    const bottom = Math.max(...states.map(state => state.bottom));
    center = { u: (left + right) / 2, v: (top + bottom) / 2 };
    zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, (canvas.clientWidth - 34) / (right - left),
      (canvas.clientHeight - 34) / (bottom - top)));
    schedule();
  }

  const position = event => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    if (!pointers.size) dragged = false;
    pointers.set(event.pointerId, position(event));
    canvas.setPointerCapture(event.pointerId);
    if (pointers.size > 1) dragged = true;
  });
  canvas.addEventListener('pointermove', event => {
    const old = pointers.get(event.pointerId);
    if (!old) return;
    const next = position(event);
    if (pointers.size === 2) {
      const other = [...pointers].find(([id]) => id !== event.pointerId)[1];
      const before = gap(next, other);
      const after = gap(old, other);
      if (before > 5 && after > 5) zoomAt(before / after, (next.x + other.x) / 2, (next.y + other.y) / 2);
    } else {
      if (gap(old, next) > 2) dragged = true;
      center.u -= (next.x - old.x) / zoom;
      center.v -= (next.y - old.y) / zoom;
      schedule();
    }
    pointers.set(event.pointerId, next);
  });
  canvas.addEventListener('pointerup', event => {
    pointers.delete(event.pointerId);
    if (dragged) return;
    const { x, y } = position(event);
    const u = center.u + (x - canvas.clientWidth / 2) / zoom;
    const v = center.v + (y - canvas.clientHeight / 2) / zoom;
    const target = hits.find(p => Math.hypot(p.u - u, p.v - v) * zoom < (p.type === 'water' ? zoom * 0.2 : 13));
    setWaypoint(target ?? { u, v, name: 'Waypoint' });
  });
  for (const event of ['lostpointercapture', 'pointercancel']) {
    canvas.addEventListener(event, event => pointers.delete(event.pointerId));
  }
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    const { x, y } = position(event);
    zoomAt(event.deltaY < 0 ? 1.22 : 1 / 1.22, x, y);
  }, { passive: false });
  canvas.addEventListener('keydown', event => {
    const directions = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    const step = directions[event.key];
    if (!step) return;
    event.preventDefault();
    center.u += step[0] * 60 / zoom;
    center.v += step[1] * 60 / zoom;
    schedule();
  });
  document.querySelector('#map-minus').addEventListener('click', () => zoomAt(1 / 1.35));
  document.querySelector('#map-plus').addEventListener('click', () => zoomAt(1.35));
  function centerOnPlayer() {
    updatePlayer();
    center = { ...marker };
    schedule();
  }

  document.querySelector('#map-center').addEventListener('click', centerOnPlayer);
  document.querySelector('#map-states').addEventListener('click', showStates);
  destinations.addEventListener('change', () => {
    const city = [...worldCities(definition), ...(definition.railway?.stations ?? [])].find(site => site.id === destinations.value);
    if (city) {
      center = { u: city.u, v: city.v };
      setWaypoint({ ...city, name: cityName(city) });
    } else setWaypoint(null);
  });
  clearButton.addEventListener('click', () => setWaypoint(null));
  // Developer fast travel to the waypoint.
  teleportButton.addEventListener('click', () => { if (waypoint) teleport?.(waypoint); });
  document.querySelector('#map-close').addEventListener('click', () => dialog.close());
  window.addEventListener('resize', schedule);
  dialog.addEventListener('close', () => pointers.clear());

  return {
    get open() { return dialog.open; },
    update: updatePlayer,
    gamepad(pad, delta) {
      if (pad.mapCenter) centerOnPlayer();
      const x = pad.moveX || pad.lookX;
      const y = pad.moveZ || pad.lookY;
      if (x || y) {
        center.u += x * delta * 480 / zoom;
        center.v += y * delta * 480 / zoom;
        schedule();
      }
      if (pad.mapZoom) zoomAt(Math.exp(pad.mapZoom * delta * 1.9));
    },
    toggle() {
      if (dialog.open) dialog.close();
      else {
        updatePlayer();
        updateDestinations();
        dialog.showModal();
        if (!center) showStates();
        schedule();
      }
    },
  };
}

// Requests the relief tiles a view needs and draws what is ready, filling gaps from coarser tiles.
function createReliefTiles(seed, ready) {
  const tiles = new Map();
  const wanted = [];
  const waiting = new Set();
  let worker;
  let busy = 0;
  let failed = typeof Worker !== 'function';

  function start() {
    if (worker || failed) return;
    try {
      worker = new Worker(RELIEF_WORKER, { type: 'module' });
    } catch {
      failed = true;
      return;
    }
    worker.onerror = () => { failed = true; };
    worker.onmessage = ({ data: { key, pixels } }) => {
      busy--;
      waiting.delete(key);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = TILE_SAMPLES;
      canvas.getContext('2d').putImageData(new ImageData(pixels, TILE_SAMPLES, TILE_SAMPLES), 0, 0);
      tiles.set(key, canvas);
      if (tiles.size > KEPT_TILES) tiles.delete(tiles.keys().next().value);
      send();
      ready();
    };
  }

  function send() {
    // Two in flight keeps the worker busy while new views can still jump the queue.
    while (worker && busy < 2 && wanted.length) {
      const job = wanted.shift();
      if (tiles.has(job.key) || waiting.has(job.key)) continue;
      waiting.add(job.key);
      busy++;
      worker.postMessage({ ...job, seed, relief: reliefSettingName() });
    }
  }

  function tile(level, tileU, tileV) {
    const key = `${level}:${tileU}:${tileV}`;
    const found = tiles.get(key);
    if (found) {
      // Keep recently drawn tiles at the end, so the oldest are dropped first.
      tiles.delete(key);
      tiles.set(key, found);
    }
    return { key, found };
  }

  return {
    draw(context, zoom, px, py, left, top, right, bottom) {
      start();
      const target = Math.max(MIN_LEVEL, Math.min(MAX_LEVEL, Math.round(Math.log2(TILE_SAMPLES * 2 / zoom))));
      const backdrop = Math.min(MAX_LEVEL, target + 2);
      const middleU = (left + right) / 2;
      const middleV = (top + bottom) / 2;
      const missing = [];
      // Coarser levels first, as a backdrop for tiles still being built.
      for (let level = Math.min(MAX_LEVEL, target + 3); level >= target; level--) {
        const span = tileSpan(level);
        for (let tileV = Math.floor(top / span); tileV * span < bottom; tileV++) {
          for (let tileU = Math.floor(left / span); tileU * span < right; tileU++) {
            const { key, found } = tile(level, tileU, tileV);
            if (found) {
              const x0 = Math.floor(px(tileU * span));
              const y0 = Math.floor(py(tileV * span));
              context.drawImage(found, x0, y0, Math.ceil(px((tileU + 1) * span)) - x0, Math.ceil(py((tileV + 1) * span)) - y0);
            } else if (level === target || level === backdrop) {
              // A few coarse tiles go first, so the whole view fills quickly.
              const distance = Math.hypot((tileU + 0.5) * span - middleU, (tileV + 0.5) * span - middleV) -
                (level === backdrop && level !== target ? 1e6 : 0);
              missing.push({ key, level, tileU, tileV, distance });
            }
          }
        }
      }
      // Build the tiles nearest the middle of the view first; forget requests for earlier views.
      missing.sort((a, b) => a.distance - b.distance);
      wanted.length = 0;
      for (const { key, level, tileU, tileV } of missing) wanted.push({ key, level, tileU, tileV });
      send();
    },
  };
}
