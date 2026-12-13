import assert from 'node:assert/strict';
import test from 'node:test';
import { dogRecords, survivorRecords } from '../../web-root/webgpu-version/figures.js';
import { RECORD_WORDS } from '../../web-root/webgpu-version/prop-record.js';

test('the survivor and the dog stand on their feet, mid-stride or still', () => {
  for (const stride of [0, 0.6, 1]) {
    for (const phase of [0, 1, 2.5, 4]) {
      const man = [];
      survivorRecords(man, { x: 3, y: 20, z: 4, yaw: 1.1, phase, stride });
      const dog = [];
      dogRecords(dog, { x: 3, y: 20, z: 4, yaw: -0.4, phase, stride, wag: 0.3, sit: stride ? 0 : 1 });
      for (const [records, top] of [[man, 1.9], [dog, 0.95]]) {
        assert.ok(records.length && records.every(Number.isFinite));
        assert.equal(records.length % RECORD_WORDS, 0);
        let low = Infinity, high = -Infinity;
        for (let i = 0; i < records.length; i += RECORD_WORDS) {
          assert.ok(records[i+3] > 0 && records[i+4] > 0 && records[i+5] > 0);
          low = Math.min(low, records[i + 1]);
          high = Math.max(high, records[i + 1] + records[i + 3]);
          assert.ok(Math.hypot(records[i] - 3, records[i + 2] - 4) < 1);
        }
        assert.ok(low >= 19.98 && low < 20.12, `lowest part at ${low}`);
        assert.ok(high > 20 + top - 0.25 && high < 20 + top + 0.1, `top at ${high}`);
      }
    }
  }
});
