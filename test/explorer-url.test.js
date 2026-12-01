import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readExplorerState, writeExplorerState } from '../src/explorer-url.js';

test('draw distance survives sharing and defaults safely for old or malformed URLs', () => {
  const params = new URLSearchParams('seed=42');
  const position = { x: 0, y: 100, z: 0 };
  const rotation = { x: 0, y: 0 };
  for (const drawRadius of [2, 4, 6, 12]) {
    params.set('fog', '1');
    writeExplorerState(params, position, rotation, 12, 'clear', drawRadius);
    assert.equal(params.has('fog'), false);
    assert.equal(readExplorerState(params).drawRadius, drawRadius);
    assert.equal(params.get('seed'), '42');
  }
  for (const query of ['', 'draw=', 'draw=2.5', 'draw=1', 'draw=13', 'draw=Infinity']) {
    assert.equal(readExplorerState(new URLSearchParams(query)).drawRadius, 4);
  }
});
