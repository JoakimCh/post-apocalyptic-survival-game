import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readExplorerState, writeExplorerState } from '../web-root/original-version/explorer-url.js';

test('draw distance survives sharing and defaults safely for old or malformed URLs', () => {
  const params = new URLSearchParams('seed=42');
  const position = { x: 0, y: 100, z: 0 };
  const rotation = { x: 0, y: 0 };
  for (const drawRadius of [2, 4, 6, 12, 24]) {
    params.set('fog', '1');
    writeExplorerState(params, position, rotation, 12, 'clear', drawRadius);
    assert.equal(params.has('fog'), false);
    assert.equal(readExplorerState(params).drawRadius, drawRadius);
    assert.equal(params.get('seed'), '42');
  }
  for (const query of ['', 'draw=', 'draw=2.5', 'draw=1', 'draw=25', 'draw=Infinity']) {
    assert.equal(readExplorerState(new URLSearchParams(query)).drawRadius, 4);
  }
});


test('object distance is independent of terrain distance and accepts only slider steps', () => {
  const params = new URLSearchParams();
  const position = { x: 0, y: 100, z: 0 };
  const rotation = { x: 0, y: 0 };
  for (const objectDistance of [64, 160, 512, 1024]) {
    writeExplorerState(params, position, rotation, 12, 'clear', 24, objectDistance);
    assert.equal(readExplorerState(params).objectDistance, objectDistance);
    assert.equal(readExplorerState(params).drawRadius, 24);
  }
  for (const value of ['', '32', '63', '161', '1056', 'Infinity']) {
    assert.equal(readExplorerState(new URLSearchParams({ objects: value })).objectDistance, 160);
  }
});

test('photo links preserve the frozen view and clear framing on resume', () => {
  const params = new URLSearchParams('seed=42');
  const position = { x: 358.12345, y: 121.12345, z: -64.12345 };
  const rotation = { x: -0.3123456, y: -1.7123456 };
  const time = 39.4123456;
  const aspect = 0.527027;
  writeExplorerState(params, position, rotation, time, 'wispy', 24, 512, aspect);

  assert.deepEqual(readExplorerState(params), {
    ...position,
    pitch: rotation.x,
    yaw: rotation.y,
    time,
    weather: 'wispy',
    drawRadius: 24,
    objectDistance: 512,
    photo: true,
    paused: false,
    photoAspect: aspect,
  });
  assert.equal(params.get('seed'), '42');

  writeExplorerState(params, position, rotation, time, 'wispy', 24, 512);
  assert.equal(readExplorerState(params).photo, false);
  assert.equal(params.has('aspect'), false);
  assert.equal(params.get('seed'), '42');
});

test('invalid photo frame dimensions fall back to the current viewport', () => {
  for (const aspect of ['', '-1', '0', '100000', 'Infinity', 'bad']) {
    const state = readExplorerState(new URLSearchParams({ photo: '1', aspect }));
    assert.equal(state.photo, true);
    assert.equal(state.photoAspect, undefined);
  }
});

test('a paused clock survives the link and resumes when cleared', () => {
  const params = new URLSearchParams();
  const position = { x: 1, y: 2, z: 3 };
  const rotation = { x: 0, y: 0 };
  writeExplorerState(params, position, rotation, 18.5, 'auto', 4, 160, null, true);
  assert.equal(params.get('paused'), '1');
  assert.equal(readExplorerState(params).paused, true);
  writeExplorerState(params, position, rotation, 18.5, 'auto', 4, 160, null, false);
  assert.equal(params.has('paused'), false);
  assert.equal(readExplorerState(params).paused, false);
});
