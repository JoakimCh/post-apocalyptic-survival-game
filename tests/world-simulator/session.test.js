import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { once } from 'node:events';
import { session, update } from '../../web-root/world-simulator/runtime/session.js';
import { start, day } from '../../web-root/world-simulator/core/world.js';

test('module worker and in-process client deliver identical committed traces', async (t) => {
  const entry = new URL('../../web-root/world-simulator/runtime/worker.js', import.meta.url);
  const worker = new Worker(
    new URL(
      'data:text/javascript,' +
        encodeURIComponent(`
    import { parentPort } from 'node:worker_threads';
    globalThis.postMessage = data => parentPort.postMessage(data);
    globalThis.onmessage = null;
    await import('${entry}');
    parentPort.on('message', data => onmessage({ data }));
  `),
    ),
  );
  t.after(() => worker.terminate());
  const trace = [];
  const run = session((m) => trace.push(m));
  let view;
  for (const command of [
    { type: 'create', fixture: 'walk', seed: 42 },
    { type: 'step' },
    { type: 'advance', until: start + 200 },
    { type: 'step' },
    { type: 'subscribe' },
  ]) {
    command.revision = view?.revision ?? 0;
    run(command);
    worker.postMessage(command);
    const [message] = await once(worker, 'message');
    assert.deepEqual(message, trace.at(-1));
    view = update(view, message);
  }
  assert.equal(view.location, 'field');
  assert.equal(update(update(null, trace[0]), trace[2]), null);
  assert.equal(update(view, trace[0]), view);
  run({ type: 'step', revision: 1 });
  assert.match(trace.at(-1).reason, /Stale/);
  run({ type: 'subscribe' });
  assert.deepEqual(update(null, trace.at(-1)), view);
});

test('long advances yield to pause, resubscribe and resume without skipping events', async () => {
  let view;
  const run = session((m) => {
    view = update(view, m);
  });
  run({ type: 'create', fixture: 'walk', seed: 42, revision: 0 });
  const until = start + day * 2;
  run({ type: 'advance', until, revision: 1 });
  assert.equal(view.target, until);
  run({ type: 'pause' });
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(view.time, start + day);
  run({ type: 'advance', revision: view.revision, until });
  assert.equal(view.history.length, 13);
  const before = view;
  run({ type: 'subscribe' });
  assert.deepEqual(view, before);
});
