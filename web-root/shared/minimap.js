import { RIVER_HALF_WIDTH, riversInRegion } from './river-plan.js?v=roadside-28';
import { DISTRICT_SIZE, mosaicDistrictAt, mosaicRoadOpen, reservoirOutline } from './mosaic-layout.js?v=roadside-28';
import { ridgeRoadPlan } from './ridge-road.js?v=roadside-28';
import { REGION_SIZE, worldAtRegion } from './terrain.js?v=roadside-28';

const RANGE = 675;
const GOLD = '#ffc96e';

export function createMinimap(canvas, seed, gallery, railway, settlements = []) {
  const ctx = canvas.getContext('2d');
  const geometry = new Map();
  const tracks = [];
  for (let start = 0; start < (railway?.points.length ?? 0) - 1; start += 48) {
    const points = railway.points.slice(start, start + 49);
    tracks.push({ points,
      left: Math.min(...points.map(p => p.x)), right: Math.max(...points.map(p => p.x)),
      top: Math.min(...points.map(p => p.z)), bottom: Math.max(...points.map(p => p.z)),
    });
  }
  const world = point => worldAtRegion(point.u, point.v, seed);
  function cached(key, build) {
    if (geometry.has(key)) return geometry.get(key);
    if (geometry.size >= 128) geometry.delete(geometry.keys().next().value);
    const value = build();
    geometry.set(key, value);
    return value;
  }

  function roadLine(a, b) {
    const steps = Math.max(1, Math.ceil(Math.hypot(b.u - a.u, b.v - a.v) * 20));
    return Array.from({ length: steps + 1 }, (_, i) => world({
      u: a.u + (b.u - a.u) * i / steps,
      v: a.v + (b.v - a.v) * i / steps,
    }));
  }

  return (player, route, waypoint) => {
    const size = canvas.clientWidth;
    if (!size) return;
    const ratio = Math.min(window.devicePixelRatio, 2);
    const pixels = Math.round(size * ratio);
    if (canvas.width !== pixels || canvas.height !== pixels) canvas.width = canvas.height = pixels;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const radius = size / 2;
    ctx.fillStyle = '#222822';
    ctx.fillRect(0, 0, size, size);
    let cityDistance = gallery ? Math.hypot(gallery.x - player.x, gallery.z - player.z) : Infinity;
    for (const town of settlements) {
      cityDistance = Math.min(cityDistance, Math.hypot(town.x - player.x, town.z - player.z) - town.shelf.flat + 100);
    }
    const cityZoom = Math.min(1, Math.max(0, (cityDistance - 90) / 220));
    const range = 105 + (RANGE - 105) * cityZoom;
    const scale = radius / range;
    const cos = Math.cos(player.yaw);
    const sin = Math.sin(player.yaw);
    const project = p => {
      const x = (p.x - player.x) * scale;
      const z = (p.z - player.z) * scale;
      return { x: radius + x * cos - z * sin, y: radius + x * sin + z * cos };
    };
    function trace(points) {
      for (const [i, p] of points.entries()) {
        const { x, y } = project(p);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    }
    const reach = (range + 220) / REGION_SIZE;
    const left = Math.floor(player.u - reach);
    const right = Math.ceil(player.u + reach);
    const top = Math.floor(player.v - reach);
    const bottom = Math.ceil(player.v + reach);
    const ridgeRoads = [];
    for (let v = Math.floor(top / DISTRICT_SIZE); v <= Math.floor(bottom / DISTRICT_SIZE); v++) {
      for (let u = Math.floor(left / DISTRICT_SIZE); u <= Math.floor(right / DISTRICT_SIZE); u++) {
        const { lake, massif, traverse } = mosaicDistrictAt(u, v, seed);
        if (traverse) ridgeRoads.push(ridgeRoadPlan(traverse, seed).points);
        for (const water of [lake, massif?.summitLake]) {
          if (!water) continue;
          const outline = cached(`lake:${water.cellU},${water.cellV}`, () =>
            reservoirOutline(water, seed, 36).map(world));
          ctx.beginPath();
          trace(outline);
          ctx.closePath();
          ctx.fillStyle = '#40777c';
          ctx.fill();
        }
      }
    }
    for (const river of riversInRegion(left, top, right, bottom, seed)) {
      const { minU, maxU, minV, maxV } = river.bounds;
      if (maxU < left || minU > right || maxV < top || minV > bottom) continue;
      ctx.beginPath();
      trace(river.points);
      ctx.lineWidth = Math.max(1.5, 2 * RIVER_HALF_WIDTH * scale);
      ctx.strokeStyle = '#40777c';
      ctx.stroke();
    }
    ctx.beginPath();
    for (let v = top; v <= bottom; v++) {
      for (let u = left; u <= right; u++) {
        if (u < right && mosaicRoadOpen(u + 0.5, v, true, seed)) {
          trace(cached(`h:${u},${v}`, () => roadLine({ u, v }, { u: u + 1, v })));
        }
        if (v < bottom && mosaicRoadOpen(u, v + 0.5, false, seed)) {
          trace(cached(`v:${u},${v}`, () => roadLine({ u, v }, { u, v: v + 1 })));
        }
      }
    }
    ridgeRoads.forEach(trace);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#121814';
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#aba68d';
    ctx.stroke();

    for (const town of settlements) {
      if (Math.hypot(town.x - player.x, town.z - player.z) > range + town.shelf.flat + REGION_SIZE) continue;
      for (const street of town.streets) {
        ctx.beginPath();
        trace([{ x: street.x0, z: street.z0 }, { x: street.x1, z: street.z1 }]);
        ctx.lineWidth = Math.max(1, street.width * scale);
        ctx.strokeStyle = street.lined ? '#aba68d' : '#827b6b';
        ctx.stroke();
      }
    }
    if (gallery && cityDistance < range + 100) {
      ctx.fillStyle = '#827b6b';
      for (const street of gallery.streets) {
        ctx.beginPath();
        trace([
          { x: gallery.x + street.left, z: gallery.z + street.front },
          { x: gallery.x + street.right, z: gallery.z + street.front },
          { x: gallery.x + street.right, z: gallery.z + street.back },
          { x: gallery.x + street.left, z: gallery.z + street.back },
        ]);
        ctx.closePath();
        ctx.fill();
      }
    }

    if (tracks.length) {
      ctx.beginPath();
      for (const track of tracks) {
        if (track.left > player.x + range || track.right < player.x - range ||
            track.top > player.z + range || track.bottom < player.z - range) continue;
        trace(track.points);
      }
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#dd987a';
      ctx.stroke();
      ctx.fillStyle = '#f0b69b';
      for (const station of railway.stations) {
        if (Math.hypot(player.x - station.x, player.z - station.z) > range) continue;
        const { x, y } = project(station);
        ctx.fillRect(x - 2.5, y - 2.5, 5, 5);
      }
    }

    if (route?.length > 1) {
      ctx.beginPath();
      for (let i = 1; i < route.length; i++) {
        const a = route[i - 1];
        const b = route[i];
        if (Math.max(a.u, b.u) < left || Math.min(a.u, b.u) > right ||
            Math.max(a.v, b.v) < top || Math.min(a.v, b.v) > bottom) continue;
        trace(cached(`route:${a.u},${a.v}:${b.u},${b.v}`, () => roadLine(a, b)));
      }
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#342915';
      ctx.stroke();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = GOLD;
      ctx.stroke();
    }
    if (waypoint && route?.length) {
      const last = route.at(-1);
      if (Math.hypot(last.u - waypoint.u, last.v - waypoint.v) > 0.012) {
        ctx.beginPath();
        trace([world(last), waypoint]);
        ctx.strokeStyle = GOLD;
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    if (waypoint) {
      const { x, y } = project(waypoint);
      const dx = x - radius;
      const dy = y - radius;
      const outside = Math.hypot(dx, dy);
      const factor = outside > radius - 11 ? (radius - 11) / outside : 1;
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      ctx.arc(radius + dx * factor, radius + dy * factor, factor === 1 ? 4.5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.beginPath();
    ctx.moveTo(radius, radius - 9);
    ctx.lineTo(radius + 6, radius + 6);
    ctx.lineTo(radius, radius + 3);
    ctx.lineTo(radius - 6, radius + 6);
    ctx.closePath();
    ctx.strokeStyle = '#161918';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#f7eed7';
    ctx.fill();
    ctx.font = 'bold 10px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', radius + sin * (radius - 9), radius - cos * (radius - 9));
  };
}
