import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readExplorerState, writeExplorerState } from '../src/explorer-url.js';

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
  for (const objectDistance of [64, 160, 512]) {
    writeExplorerState(params, position, rotation, 12, 'clear', 24, objectDistance);
    assert.equal(readExplorerState(params).objectDistance, objectDistance);
    assert.equal(readExplorerState(params).drawRadius, 24);
  }
  for (const value of ['', '32', '63', '161', '544', 'Infinity']) {
    assert.equal(readExplorerState(new URLSearchParams({ objects: value })).objectDistance, 160);
  }
});
