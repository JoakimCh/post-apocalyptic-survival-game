import test from 'node:test';
import assert from 'node:assert/strict';
import { photoLink, photoPlace } from '../../web-root/webgpu-version/photo-mode.js';

test('photo links freeze the camera in the same world without restarting a drive or benchmark', () => {
  const source = new URL('https://example.org/game/webgpu-version/?seed=12&relief=flat&weather=clear&mode=walk&drive=1&suite=still&bench=flight&x=1&y=50&z=3&yaw=0&pitch=0.2');
  const url = new URL(photoLink(source, 43.5));
  assert.equal(url.pathname, '/game/webgpu-version/');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    seed: '12', relief: 'flat', weather: 'clear', x: '1', y: '50', z: '3', yaw: '0', pitch: '0.2', hour: '19.5', paused: '1',
  });
});

test('photo details use map bearings, wrap the clock and report height above ground when known', () => {
  const describe = ground => photoPlace({ x: 120, y: 108, z: -3, pitch: 0, yaw: Math.PI / 2 },
    ground, 12, 'local', { hour: 36, distance: 1024 });
  assert.match(describe(100), /12:00 · W 270°.*8.0 m above ground.*cell .*terrain 1024 m · seed 12/);
  assert.doesNotMatch(describe(null), /above ground/);
});
