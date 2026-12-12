import { startParty } from './party-session.js?v=native-106-clock';
import { survivorRecords, dogRecords } from './figures.js?v=native-106-clock';
import { carRecords } from './car-model.js?v=native-106-clock';
import { EYE_HEIGHT } from './movement.js?v=native-106-clock';
import { FOCAL, cameraBasis, shortestTurn } from './camera.js?v=native-106-clock';

const $ = id => document.getElementById(id);

// Blend only display coordinates. Neither these poses nor camera state
// are read back into host simulation.
function displayPose(last, p, blend) {
  if (!last || last.driving !== p.driving || Math.hypot(last.x - p.x, last.z - p.z) > 10) return p;
  const out = { ...p };
  for (const k of ['x', 'y', 'z', 'pitch', 'phase']) out[k] = last[k] + (p[k] - last[k]) * blend;
  const turn = p.yaw - last.yaw;
  out.yaw = last.yaw + shortestTurn(turn) * blend;
  if (p.driving) {
    const position = [...p.car.position];
    position[0] += out.x - p.x;
    position[1] += out.y - p.y;
    position[2] += out.z - p.z;
    out.car = { ...p.car, position };
  }
  return out;
}

function camera(view, p, stream) {
  const d = p.driving ? 6.6 : 4;
  const lift = p.driving ? 1.2 : 0.35;
  const horizontal = d * Math.cos(p.pitch);
  const dx = Math.sin(p.yaw) * horizontal, dz = Math.cos(p.yaw) * horizontal;
  let scale = 1;
  const dy = lift - d * Math.sin(p.pitch);
  while (scale > 0.15 && !stream.pathClear(p.x, p.y, p.z, p.x + dx*scale, p.y + dy*scale, p.z + dz*scale, 0.2)) scale *= 0.55;
  view.x = p.x + dx * scale;
  view.z = p.z + dz * scale;
  view.y = Math.max(p.y + dy * scale, (stream.heightAt(view.x, view.z) ?? -Infinity) + 0.6);
  view.yaw = p.yaw;
  view.pitch = p.pitch;
}

function showNames(players, me, view) {
  const basis = cameraBasis(view.yaw, view.pitch);
  const tags = $('party-tags');
  let count = 0;
  for (const p of players) {
    if (p.id === me) continue;
    const x = p.x - view.x, y = p.y + 0.7 - view.y, z = p.z - view.z;
    const project = axis => x * axis[0] + y * axis[1] + z * axis[2];
    const depth = project(basis.forward);
    if (depth < 1) continue;
    const factor = innerHeight * FOCAL / (2 * depth);
    const tag = tags.children[count++] ?? tags.appendChild(document.createElement('span'));
    if (tag.textContent !== p.profile.name) tag.textContent = p.profile.name;
    tag.style.transform = 'translate(' + (innerWidth / 2 + project(basis.right) * factor) + 'px,' +
      (innerHeight / 2 - project(basis.up) * factor) + 'px) translate(-50%,-100%)';
  }
  while (tags.children.length > count) tags.lastChild.remove();
}

export async function partyScene(menu, context) {
  const { view, stream, options, worldMap, pollInput, clockHour, showTime, renderer, interiors,
    terrainMorph, horizon, frameHud, waterLayer, contacts } = context;
  const session = await startParty(menu, context);
  let driving = false, requestCar = false;
  let previous = [];
  const records = [];
  function toggleCar() {
    requestCar = true;
    $('menu').open = false;
  }
  for (const id of ['drive', 'drive-menu', 'gear-touch', 'open-gear']) {
    $(id).addEventListener('click', event => {
      event.stopImmediatePropagation();
      $('menu').open = false;
      if (id.startsWith('drive')) toggleCar();
      else session.gear();
    }, true);
  }
  for (const id of ['home', 'city', 'walk', 'flight', 'still', 'map-teleport', 'seed', 'share']) $(id).disabled = true;
  if (!menu.hosting) for (const id of ['hour', 'weather', 'pause-clock']) $(id).disabled = true;
  $('party-leave').addEventListener('click', session.stop, true);

  return (now, dt, holdForGpu) => {
    const input = pollInput(driving);
    if (input.map && !$('menu').open && !$('supplies-dialog').open) worldMap?.toggle();
    if (input.gear && !$('menu').open && !document.querySelector('dialog[open]')) session.gear();
    const blocked = $('menu').open || !!worldMap?.open || $('supplies-dialog').open || document.hidden;
    if (blocked) pollInput.touch.reset();
    input.car ||= requestCar;
    requestCar = false;
    options.hour = clockHour(now);
    const state = session.update(now, dt, blocked ? { handbrake: true } : input);
    let players = state?.players ?? [];
    if (!menu.hosting) {
      const blend = 1 - Math.exp(-dt * 24);
      // The party is capped at four. Keep the previous display array itself.
      players = players.map(p => displayPose(previous.find(last => last.id === p.id), p, blend));
      previous = players;
    }
    const me = players.find(p => p.id === session.id);
    if (me) camera(view, me, stream);
    if (driving !== !!me?.driving) {
      driving = !!me?.driving;
      $('drive').textContent = driving ? 'Get out' : 'Car';
      $('drive-menu').textContent = driving ? 'Get out' : 'Drive the car';
    }
    pollInput.touch.update(driving ? 'drive' : 'walk', me?.car, now);
    const look = { ...view, fx: -Math.sin(view.yaw), fz: -Math.cos(view.yaw), horizontalScale: innerWidth / innerHeight / FOCAL };
    stream.keepDistances = options.lodDistances;
    const plan = stream.update(look, options.distance, options.lodDistances, true, 'nearby');
    interiors.update(view, plan.shown, { count: options.openBuildings, reach: options.openDistance });
    const transitions = terrainMorph.update(plan, now / 1000, options.lodSmooth === 'on');
    records.length = 0;
    const time = now / 1000;
    contacts.vertices = 0;
    for (const p of players) {
      if (p.car) carRecords(records, p.car, { carDetail: options.carDetail, paint: p.profile.paint, coat: p.profile.coat, passenger: p.driving, time });
      if (!p.driving) {
        survivorRecords(records, { ...p, y: p.y - EYE_HEIGHT, character: p.profile.character, time });
        if (p.dog) dogRecords(records, { ...p.dog, coat: p.profile.coat, time, wag: Math.sin(time * 6) * 0.45 });
        if (options.shadows === 'on') contacts.add(stream, p.x, p.y - EYE_HEIGHT, p.z, p.yaw, 0.53, 0.46, time);
      }
    }
    renderer.setActors(records);
    renderer.setContacts(contacts);
    showNames(players, session.id, view);
    worldMap?.update(now);
    waterLayer?.update(view.x, view.z, options.distance);
    const mountain = horizon.update(view, options.horizon, !horizon.resident || plan.gaps === 0, options.horizonDetail);
    const lighting = state && !menu.hosting ? { ...options, hour: state.hour, weather: state.weather } : options;
    if ($('menu').open) showTime(lighting.hour);
    const metrics = renderer.render(view, lighting, plan, time, mountain, transitions, undefined, holdForGpu, interiors.open);
    frameHud.update(now, metrics, plan, !options.horizon || mountain?.distance === options.horizon, driving ? me.car : null);
    return metrics.gpuWait;
  };
}
