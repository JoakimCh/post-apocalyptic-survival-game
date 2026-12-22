import { act } from '../core/traveler.js';
import { restore } from '../core/archive.js';
import {
  advance,
  configure,
  ask,
  tune,
  toggleRoad,
  createWalk,
  stage,
  disrupt,
  interrupt,
  createWorld,
  day,
  historyLimit,
  step,
} from '../core/world.js';

// A revision belongs to the session, even when a new seed replaces the world.
export function session(send) {
  let world,
    revision = 0,
    timer,
    target = null;
  function stop() {
    clearTimeout(timer);
    target = null;
  }
  function snapshot(flags = {}) {
    send(structuredClone({ type: 'snapshot', revision, world, target, ...flags }));
  }
  function resources() {
    const { closed, stores, requests, reservations, water, payroll, tap } = world;
    return {
      traveler: world.traveler,
      conditions: world.conditions,
      markets: world.markets,
      wild: world.wild,
      civic: world.civic,
      supply: world.supply,
      closed,
      stores,
      requests,
      reservations,
      water,
      payroll,
      tap,
    };
  }
  function commit(action, edited) {
    const cursor = world.cursor;
    // A visit also changes the recipient without rescheduling their own activity.
    const versions = new Map(
      Object.entries(world.people).map(([id, p]) => [
        id,
        [p.version, p.visitAt, p.activity?.kind, p.funds, p.health, p.morale],
      ]),
    );
    const seq = world.history.at(-1)?.seq ?? -1;
    action();
    const { time, trip, location, queue } = world;
    send(
      structuredClone({
        type: 'delta',
        revision: ++revision,
        time,
        trip,
        location,
        next: queue[0],
        ...resources(),
        changes: Object.fromEntries(
          Object.entries(world.people).filter(([id, p]) => {
            const [version, visitAt, kind, funds, health, morale] = versions.get(id);
            return (
              funds !== p.funds ||
              health !== p.health ||
              morale !== p.morale ||
              id === edited ||
              version !== p.version ||
              visitAt !== p.visitAt ||
              kind !== p.activity?.kind
            );
          }),
        ),
        events: world.history.filter((e) => (cursor === undefined ? e.seq > seq : e.cursor > cursor)),
        target,
      }),
    );
  }
  function chunk() {
    commit(() => {
      const end = Math.min(world.time + day, target);
      // Bound event work even on busy days. Never skip same-second events at the target.
      for (let i = 0; i < 128 && world.queue[0]?.at <= end; i++) step(world);
      if (world.queue[0]?.at <= end) return;
      advance(world, end);
      if (world.time === target) target = null;
    });
    if (target !== null) timer = setTimeout(chunk, 0);
  }
  return ({
    type,
    seed,
    config,
    fixture,
    action,
    subject,
    key,
    chance,
    force,
    until,
    archive,
    checkpoint,
    revision: expected,
  }) => {
    try {
      if (type === 'subscribe') return snapshot();
      if (type === 'pause') {
        stop();
        return snapshot({ checkpoint });
      }
      if (expected !== revision) throw Error('Stale revision');
      if (type === 'create' || type === 'restore') {
        const fresh =
          type === 'create'
            ? fixture === 'walk'
              ? createWalk(seed)
              : createWorld(seed, config)
            : restore(archive);
        stop();
        world = fresh;
        revision++;
        return snapshot({ created: type === 'create', restored: type === 'restore' });
      }
      if (!world || target !== null) throw Error('World unavailable or busy');
      if (type === 'supply') return commit(() => disrupt(world, action));
      if (type === 'incident') return commit(() => stage(world, action));
      if (type === 'conditions') return commit(() => configure(world, action));
      if (type === 'travel') return commit(() => act(world, action));
      if (type === 'tune') return commit(() => tune(world, subject, key, chance, force), subject);
      if (type === 'road') return commit(() => toggleRoad(world, subject));
      if (type === 'ask') return commit(() => ask(world, subject));
      if (type === 'interrupt') return commit(() => interrupt(world, subject));
      if (type === 'step') return commit(() => step(world));
      if (type !== 'advance') throw Error('Unknown command');
      if (!Number.isSafeInteger(until) || until < world.time || until > Number.MAX_SAFE_INTEGER - 2 * day)
        throw Error('Invalid target time');
      target = until;
      chunk();
    } catch (error) {
      send({ type: 'error', reason: error.message, revision });
    }
  };
}

export function update(view, message) {
  if (message.revision < (view?.revision ?? 0)) return view;
  const { revision, target } = message;
  if (message.type === 'snapshot') {
    const {
      plan,
      markets,
      wild,
      civic,
      supply,
      traveler,
      conditions,
      people,
      time,
      trip,
      location,
      queue,
      history,
      closed,
      stores,
      requests,
      reservations,
      water,
      payroll,
      tap,
    } = message.world;
    return {
      revision,
      target,
      plan,
      markets,
      wild,
      civic,
      supply,
      traveler,
      conditions,
      people,
      closed,
      stores,
      requests,
      reservations,
      water,
      payroll,
      tap,
      time,
      trip,
      location,
      next: queue[0],
      history,
    };
  }
  if (message.type !== 'delta' || revision !== view?.revision + 1) return null;
  const { time, trip, location, next, events } = message;
  return {
    revision,
    target,
    plan: view.plan,
    people: { ...view.people, ...message.changes },
    closed: message.closed,
    stores: message.stores,
    markets: message.markets,
    wild: message.wild,
    civic: message.civic,
    supply: message.supply,
    traveler: message.traveler,
    conditions: message.conditions,
    requests: message.requests,
    reservations: message.reservations,
    water: message.water,
    payroll: message.payroll,
    tap: message.tap,
    time,
    trip,
    location,
    next,
    history: [...view.history, ...events].slice(-historyLimit),
  };
}
