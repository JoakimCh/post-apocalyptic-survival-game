import assert from 'node:assert/strict';
import test from 'node:test';
import { formatSummary, summarizeProfile } from '../tools/cpu-profile.mjs';

const frame = (id, functionName, url, children = []) => ({ id, callFrame: { functionName, url, lineNumber: 0 }, children });

test('a CPU profile sums self and total time by function, file and area, per frame', () => {
  const profile = {
    nodes: [
      frame(1, '(root)', '', [2, 5]),
      frame(2, 'frame', 'http://x/webgpu-version/main.js?v=1', [3, 4]),
      frame(3, 'step', 'http://x/shared/car-physics.js?v=1', [6]),
      frame(4, 'render', 'http://x/webgpu-version/renderer.js'),
      frame(5, '(idle)', ''),
      frame(6, 'sqrt', ''),
    ],
    // 1 ms a sample: frame self 1, step 2 (one in a native helper), render 1, idle 4.
    samples: [2, 3, 6, 4, 5, 5, 5, 5],
    timeDeltas: [1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000],
    frames: 2,
  };
  const summary = summarizeProfile(profile);
  assert.equal(summary.spanMs, 8);
  assert.equal(summary.busyMs, 4);
  assert.equal(summary.busyPerFrame, 2);
  const area = name => summary.areas.find(row => row.name === name)?.ms;
  assert.equal(area('car physics'), 2, 'a native helper counts towards its caller');
  assert.equal(area('rendering (CPU side)'), 1);
  const total = summary.totalTime.find(row => row.name.startsWith('frame main.js'));
  assert.equal(total.ms, 4);
  assert.equal(total.perFrame, 2);
  assert.match(formatSummary(summary), /2 frames/);
});
