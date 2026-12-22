import { sample } from './decisions.js';
import { durations } from './activities.js';

export const defaults = { wall: false, noise: false, range: 64, seat: 8 };
export function validConditions(c) {
  return (
    c &&
    typeof c.wall === 'boolean' &&
    typeof c.noise === 'boolean' &&
    [4, 16, 64, 96].includes(c.range) &&
    [6, 8, 11].includes(c.seat) &&
    Object.keys(c).length === 4
  );
}
export function incidents(p) {
  return p?.journal.filter((e) => e.kind === 'attack') ?? [];
}
export function trust(p, id) {
  return Math.max(
    -100,
    incidents(p).reduce(
      (n, e) => n - (e.target === id ? 40 : e.scene.rows.find((a) => a.id === id)?.identified ? 20 : 0),
      0,
    ),
  );
}
export function canStrike(w, id) {
  const p = w.traveler,
    v = w.people[id];
  if (
    !p?.location ||
    p.rest ||
    !v?.activity ||
    w.civic?.people[id]?.until > w.time ||
    v.location !== p.location ||
    v.activity.kind === 'Interrupted' ||
    v.health <= 24
  )
    return false;
  const town = w.plan.records[w.plan.records[p.location].town];
  return p.location === town?.jobs[1] || p.location === town?.jobs[3];
}

// Snapshot once before releasing any slots. Moving listeners use their position on the route.
export function snapshot(w, target, position) {
  const center = w.plan.records[w.traveler.location];
  const inputs = [];
  for (const [id, p] of Object.entries(w.people)) {
    if (id === target || w.civic?.people[id]?.dead) continue;
    const point = position(w, id);
    // Sample a seat at the long table without relocating the route endpoint.
    const table = w.plan.records[center.town].table;
    const dx =
        p.location === table && center.id === w.plan.records[center.town].jobs[1]
          ? (w.conditions ?? defaults).seat
          : point.x - center.x,
      dy = point.y - center.y;
    if (Math.hypot(dx, dy) > 96) continue;
    inputs.push({ id, dx, dy, place: p.location, task: p.activity?.kind ?? null });
  }
  return {
    inputs,
    before: w.people[target].health,
    task: w.people[target].activity.kind,
    conditions: { ...(w.conditions ?? defaults) },
  };
}

function invalid() {
  throw Error('Invalid incident evidence');
}
export function evaluate(plan, people, p, target, { inputs, before, task, conditions }) {
  const r = plan.records,
    origin = r[p.location],
    town = r[origin.town];
  if (
    !validConditions(conditions) ||
    !Array.isArray(inputs) ||
    !Object.hasOwn(people, target) ||
    ![town.jobs[1], town.jobs[3]].includes(p.location) ||
    !Number.isInteger(before) ||
    before <= 24 ||
    before > 100 ||
    typeof task !== 'string' ||
    !Object.hasOwn(durations, task) ||
    task === 'Interrupted'
  )
    invalid();
  const seen = new Set([target]),
    index = incidents(p).length;
  let helper = null;
  const rows = inputs.map(({ id, dx, dy, place, task }) => {
    if (
      typeof id !== 'string' ||
      !Object.hasOwn(people, id) ||
      seen.has(id) ||
      !Number.isFinite(dx) ||
      !Number.isFinite(dy) ||
      Math.hypot(dx, dy) > 96 ||
      (task !== null && (typeof task !== 'string' || !Object.hasOwn(durations, task)))
    )
      invalid();
    seen.add(id);
    const site = r[place];
    const expectedX =
      place === town.table && origin.id === town.jobs[1] ? conditions.seat : site?.x - origin.x;
    if (
      place !== null &&
      (typeof place !== 'string' || !site || expectedX !== dx || site.y - origin.y !== dy)
    )
      invalid();
    const distance = Math.hypot(dx, dy);
    const sameRoom = site?.parent === origin.parent;
    const barrier = !sameRoom ? 'Outside room' : conditions.wall && distance > 0 ? 'Partition' : null;
    const asleep = task === 'Sleep';
    const sight = Math.min(conditions.range, 24);
    const sound =
      Math.min(conditions.range, conditions.noise ? 6 : 80) * (barrier ? 0.5 : 1) * (asleep ? 0.25 : 1);
    const saw = !barrier && !asleep && distance <= sight;
    const heard = distance <= sound;
    const identified = saw && distance <= 10;
    const perception = saw ? 'Saw' : heard ? 'Heard only' : 'Unaware';
    const person = people[id];
    const kin = person.siblings.includes(target);
    const chance = Math.min(
      100,
      (person.trait === 'Caring' ? 80 : person.trait === 'Practical' ? 45 : 20) + (kin ? 20 : 0),
    );
    const draw = saw || heard ? sample(plan.seed, id, 'response', index) : null;
    let response = 'Continue';
    if (
      draw !== null &&
      task &&
      !['Interrupted', 'Meet', 'Share meal', 'Nurse', 'Check in', 'Visit', 'Care'].includes(task)
    ) {
      if (saw && !helper && draw < chance * 100) {
        helper = id;
        response = 'Give first aid';
      } else if (saw || draw < 6000) response = saw ? 'Take cover' : 'Stop and listen';
    }
    return {
      id,
      distance,
      barrier,
      asleep,
      sight,
      sound,
      saw,
      heard,
      identified,
      perception,
      kin,
      chance,
      draw,
      response,
    };
  });
  return {
    inputs: inputs.map(({ id, dx, dy, place, task }) => ({ id, dx, dy, place, task })),
    conditions,
    before,
    task,
    after: before - 24,
    rows,
    helper,
    place: p.location,
  };
}

// A save in the middle of a response must retain the actual interrupted tasks.
// At the exact deadline some finish events may already have run.
export function verifyResponse(s, entry) {
  const { at, target, scene } = entry;
  if (s.time >= at + durations.Interrupted) return;
  function check(id, kind) {
    const person = s.people[id];
    if (
      person.activity?.kind !== 'Interrupted' ||
      person.activity.start !== at ||
      person.lastInterruption?.kind !== kind
    )
      invalid();
  }
  check(target, scene.task);
  if (s.people[target].health !== scene.after || s.people[target].location !== scene.place) invalid();
  for (const [i, row] of scene.rows.entries())
    if (row.response !== 'Continue') check(row.id, scene.inputs[i].task);
}

// Both participants stay in the same room during the scheduled interruption.
export function finishCare(w, id) {
  if (!w.traveler) return;
  const e = incidents(w.traveler).find((e) => e.target === id && e.at + durations.Interrupted === w.time);
  if (!e?.scene.helper || w.civic?.people[id]?.dead) return;
  const patient = w.people[id];
  patient.health = Math.min(100, patient.health + 12);
  return 'First aid from ' + w.plan.records[e.scene.helper].name + ' · health +12';
}
