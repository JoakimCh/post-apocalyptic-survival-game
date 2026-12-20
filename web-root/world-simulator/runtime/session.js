import { advance, createWorld, day, step } from '../core/world.js';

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
  function snapshot() {
    send(structuredClone({ type: 'snapshot', revision, world, target }));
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
  return ({ type, seed, until, revision: expected }) => {
    try {
      if (type === 'subscribe') return snapshot();
      if (type === 'pause') {
        stop();
        return snapshot();
      }
      if (expected !== revision) throw Error('Stale revision');
      if (type === 'create') {
        const fresh = createWorld(seed);
        stop();
        world = fresh;
        revision++;
        return snapshot();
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
    const { plan, time, trip, location, queue, history } = message.world;
    return { revision, target, plan, time, trip, location, next: queue[0], history };
  }
  if (message.type !== 'delta' || revision !== view?.revision + 1) return null;
  const { time, trip, location, next, events } = message;
  return {
    revision,
    target,
    plan: view.plan,
    time,
    trip,
    location,
    next,
    history: [...view.history, ...events].slice(-100),
  };
}
