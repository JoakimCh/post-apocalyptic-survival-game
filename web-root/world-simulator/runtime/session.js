import { restore } from '../core/archive.js';
import { advance, createWorld, day, historyLimit, step } from '../core/world.js';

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
  function commit(action) {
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
        events: world.history.filter((e) => e.seq > seq),
        target,
      }),
    );
  }
  function chunk() {
    commit(() => {
      advance(world, Math.min(world.time + day, target));
      if (world.time === target) target = null;
    });
    if (target !== null) timer = setTimeout(chunk, 0);
  }
  return ({ type, seed, until, archive, checkpoint, revision: expected }) => {
    try {
      if (type === 'subscribe') return snapshot();
      if (type === 'pause') {
        stop();
        return snapshot({ checkpoint });
      }
      if (expected !== revision) throw Error('Stale revision');
      if (type === 'create' || type === 'restore') {
        const fresh = type === 'create' ? createWorld(seed) : restore(archive);
        stop();
        world = fresh;
        revision++;
        return snapshot({ restored: type === 'restore' });
      }
      if (!world || target !== null) throw Error('World unavailable or busy');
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
    const { plan, people, time, trip, location, queue, history } = message.world;
    return { revision, target, plan, people, time, trip, location, next: queue[0], history };
  }
  if (message.type !== 'delta' || revision !== view?.revision + 1) return null;
  const { time, trip, location, next, events } = message;
  return {
    revision,
    target,
    plan: view.plan,
    people: view.people,
    time,
    trip,
    location,
    next,
    history: [...view.history, ...events].slice(-historyLimit),
  };
}
