import { drawWorkers } from './field-workers.js?v=native-112-handling';
import { bearing, meetingHint } from './party-menu.js?v=native-112-handling';
import { followCar } from './driving.js?v=native-112-handling';
import { MAX_PLAYERS } from './traveler-profile.js?v=native-112-handling';
import { darkness, headlights, TRAVEL_WORDS, updateLightButton } from './travel-light.js?v=native-112-handling';
import { startParty } from './party-session.js?v=native-112-handling';
import { survivorRecords, dogRecords } from './figures.js?v=native-112-handling';
import { carRecords } from './car-model.js?v=native-112-handling';
import { EYE_HEIGHT } from './movement.js?v=native-112-handling';
import { FOCAL, cameraBasis, shortestTurn } from './camera.js?v=native-112-handling';

const $ = id => document.getElementById(id);

// Blend only display coordinates. Neither these poses nor camera state
// are read back into host simulation.
export function displayPose(last, p, blend) {
  if (!last || last.driving !== p.driving || Math.hypot(last.x - p.x, last.z - p.z) > 10) return p;
  const out = { ...p };
  for (const k of ['x', 'y', 'z', 'pitch', 'phase']) out[k] = last[k] + (p[k] - last[k]) * blend;
  out.yaw = last.yaw + shortestTurn(p.yaw - last.yaw) * blend;
  if (p.facing != null && last.facing != null) {
    out.facing = last.facing + shortestTurn(p.facing - last.facing) * blend;
  }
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
  const d = 4;
  const lift = 0.35;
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
    if (depth < 1 || Math.hypot(x, z) > 180) continue;
    const factor = innerHeight * FOCAL / (2 * depth);
    const tag = tags.children[count++] ?? tags.appendChild(document.createElement('span'));
    if (tag.textContent !== p.profile.name) tag.textContent = p.profile.name;
    tag.style.transform = 'translate(' + (innerWidth / 2 + project(basis.right) * factor) + 'px,' +
      (innerHeight / 2 - project(basis.up) * factor) + 'px) translate(-50%,-100%)';
  }
  while (tags.children.length > count) tags.lastChild.remove();
}

export async function partyScene(menu, context) {
  const { view, stream, options, carAudio, worldMap, pollInput, clockHour, showTime, renderer, interiors,
    terrainMorph, horizon, frameHud, waterLayer, contacts } = context;
  const session = await startParty(menu, context);
  const chase = {};
  let driving = false, requestCar = false, nextCarSound = 0;
  let previous = [], requestLight = false;
  const beams = new Float32Array(MAX_PLAYERS * TRAVEL_WORDS);
  $('light-touch').addEventListener('click', () => requestLight = true);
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
    input.light ||= requestLight;
    requestLight = false;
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
    const host = players.find(p => p.host);
    let hint = '';
    if (state && (!me || me.loading)) hint = 'Loading terrain…';
    else if (me && host && !state.freeRoam && Math.hypot(me.x - host.x, me.z - host.z) >= 140)
      hint = 'Host ' + bearing(me, host) + ' · regroup at 180 m';
    else if (me?.host && !state.freeRoam) {
      const far = players.find(p => Math.hypot(me.x - p.x, me.z - p.z) >= 140);
      if (far) hint = far.profile.name + ' ' + bearing(me, far) + ' · regroup at 180 m';
    } else if (state?.freeRoam && me?.car && !me.driving) {
      const [x, , z] = me.car.position;
      if (Math.hypot(x - me.x, z - me.z) > 9) hint = 'Car ' + bearing(me, { x, z });
    }
    if (me?.driving && me.car) followCar(me.car, chase, view, stream, blocked ? {} : input, dt);
    else {
      chase.ready = false;
      if (me) camera(view, me, stream);
    }
    if (me && state.meeting && !me.loading) {
      const meeting = meetingHint(me, state.meeting, view.yaw);
      hint = hint ? hint + ' · ' + meeting : meeting;
    }
    const label = $('action-hint');
    if (label.textContent !== hint) label.textContent = hint;
    label.hidden = !hint;
    if (driving !== !!me?.driving) {
      driving = !!me?.driving;
      carAudio.setDriving(driving);
      nextCarSound = 0;
      $('drive').textContent = driving ? 'Get out' : 'Car';
      $('drive-menu').textContent = driving ? 'Get out' : 'Drive the car';
    }
    if (driving && me.car && now >= nextCarSound) {
      nextCarSound = now + 85;
      const { drivetrain, speed, loose = 0, slide = 0 } = me.car;
      carAudio.update({ load: 0, ...drivetrain }, speed, loose, slide);
    }
    pollInput.touch.update(driving ? 'drive' : 'walk', me?.car, now);
    const look = { ...view, fx: -Math.sin(view.yaw), fz: -Math.cos(view.yaw), horizontalScale: innerWidth / innerHeight / FOCAL };
    stream.keepDistances = options.lodDistances;
    const plan = stream.update(look, options.distance, options.lodDistances, true, 'nearby');
    interiors.update(view, plan.shown, { count: options.openBuildings, reach: options.openDistance });
    const transitions = terrainMorph.update(plan, now / 1000, options.lodSmooth === 'on');
    records.length = 0;
    const time = now / 1000;
    const lighting = state && !menu.hosting ? { ...options, hour: state.hour, weather: state.weather } : options;
    const dark = darkness(context.seed, lighting.hour, lighting.weather);
    updateLightButton($('light-touch'), me?.light);
    beams.fill(0);
    let slot = 0;
    contacts.vertices = 0;
    for (const p of players) {
      const near = Math.hypot(p.x - view.x, p.z - view.z) < options.distance;
      const carNear = p.car && Math.hypot(p.car.position[0] - view.x, p.car.position[2] - view.z) < options.distance;
      if (carNear) carRecords(records, p.car, { carDetail: options.carDetail, paint: p.profile.paint, coat: p.profile.coat, passenger: p.driving, headlights: p.driving ? dark : 0, time });
      if (!near) continue;
      let beam = p.driving && p.car ? headlights(p.car, dark) : null;
      if (!p.driving) {
        const facing = p.facing ?? p.yaw;
        const look = Math.max(-0.72, Math.min(0.72, shortestTurn(p.yaw - facing)));
        beam = survivorRecords(records, { ...p, yaw: facing, look,
          light: p.light && { ...p.light, pitch: p.pitch, yaw: p.yaw },
          y: p.y - EYE_HEIGHT, ...p.profile, time });
        if (p.dog) dogRecords(records, { ...p.dog, coat: p.profile.coat, time, wag: Math.sin(time * 6) * 0.45 });
        if (options.shadows === 'on') contacts.add(stream, p.x, p.y - EYE_HEIGHT, p.z, facing, 0.53, 0.46, time);
      }
      if (beam) beams.set(beam, slot++ * TRAVEL_WORDS);
    }
    drawWorkers(records, plan.shown, view, stream, lighting.hour, options.shadows === 'on' ? contacts : null, time);
    renderer.setActors(records);
    renderer.setContacts(contacts);
    showNames(players, session.id, view);
    worldMap?.update(now);
    waterLayer?.update(view.x, view.z, options.distance);
    const mountain = horizon.update(view, options.horizon, !horizon.resident || plan.gaps === 0, options.horizonDetail);
    if ($('menu').open) showTime(lighting.hour);
    const metrics = renderer.render(view, lighting, plan, time, mountain, transitions, undefined, holdForGpu, interiors.open, beams);
    frameHud.update(now, metrics, plan, !options.horizon || mountain?.distance === options.horizon, driving ? me.car : null);
    return metrics.gpuWait;
  };
}
