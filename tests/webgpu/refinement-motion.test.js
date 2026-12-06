import test from 'node:test';
import assert from 'node:assert/strict';
import { RefinementMotion } from '../../web-root/webgpu-version/refinement-motion.js';

test('auto waits for steady fast horizontal motion and holds through the hysteresis band', () => {
  const motion = new RefinementMotion();
  for (let i = 0; i < 120; i++) assert.equal(motion.update(62 / 60, 0, 1 / 60), false);
  for (let i = 0; i < 20; i++) assert.equal(motion.update(214 / 60, 0, 1 / 60), false);
  for (let i = 0; i < 3; i++) motion.update(214 / 60, 0, 1 / 60);
  assert.equal(motion.active, true);
  assert.equal(motion.x, 1);
  assert.equal(motion.update(90 / 60, 0, 1 / 60), true);
  assert.equal(motion.update(62 / 60, 0, 1 / 60), false);
});

test('a sharp turn and a single long frame cannot keep or trigger View ahead', () => {
  const motion = new RefinementMotion();
  assert.equal(motion.update(214, 0, 1), false);
  for (let i = 0; i < 24; i++) motion.update(214 / 60, 0, 1 / 60);
  assert.equal(motion.active, true);
  assert.equal(motion.update(0, -214 / 60, 1 / 60), false);
  for (let i = 0; i < 24; i++) motion.update(0, -214 / 60, 1 / 60);
  assert.equal(motion.active, true);
  assert.equal(motion.z, -1);
  motion.reset();
  assert.equal(motion.active, false);
});
