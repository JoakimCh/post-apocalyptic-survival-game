import test from 'node:test';
import assert from 'node:assert/strict';
import { createCar } from '../../web-root/shared/car-physics.js';
import { collectBoxes } from '../../web-root/webgpu-version/car-world.js';
import { PROP } from '../../web-root/webgpu-version/prop-meshes.js';
import { pushPlant } from '../../web-root/webgpu-version/prop-record.js';
import { previewPose } from '../../web-root/webgpu-version/traveler-preview.js';
import { profile } from '../../web-root/webgpu-version/party-world.js';

test('preview choices generate distinct finite poses and old profiles get the default coat', () => {
  assert.equal(profile({}).coat, 0);
  assert.equal(profile({ coat: -4 }).coat, 0);
  for (const subject of ['character', 'paint', 'coat']) {
    const variants = [0, 1, 2].map(index => previewPose(subject, profile({ [subject]: index })));
    for (const [i, pose] of variants.entries()) {
      assert.ok(pose.length && pose.every(Number.isFinite));
      assert.notDeepEqual(pose, variants[(i + 1) % 3]);
    }
  }
});

test('a moving car hits solid scenery even when it falls between the chassis corners', () => {
  for (const [kind, h, radius] of [[PROP.TREE, 6, 3], [PROP.SNAG, 4, 1], [PROP.ROCK, 1, 1],
    [PROP.ROCK, 2.8, 4], [PROP.CACTUS, 2, 0.6], [PROP.BUSH, 1.4, 0.7]]) {
    const tile = { props: [] };
    pushPlant(tile.props, 0, kind === PROP.ROCK ? -radius * 0.1 : -0.035, -6, h, radius, radius, kind, 0, 0);
    const boxes = collectBoxes({ queryTile: () => tile }, 0, 0, 12);
    assert.equal(boxes.length, 1);
    const car = createCar({ ground: () => ({ height: 0, nx: 0, ny: 1, nz: 0, paved: true, drag: 0 }),
      boxesNear: () => boxes }, { x: 0, z: 0, yaw: 0 });
    car.velocity[2] = -14;
    for (let i = 0; i < 90; i++) car.step();
    assert.ok(car.position[2] > -5 && car.speed < 4, 'impact with kind ' + kind);
  }
});

test('small props remain passable and only the finest overlapping tile supplies a trunk', () => {
  const parent = { props: [] };
  for (const kind of [PROP.ROCK, PROP.GRASS, PROP.SCRUB, PROP.BUSH, PROP.CACTUS]) {
    pushPlant(parent.props, 2, 0, 0, 0.3, 0.25, 0.25, kind, 0, 0);
  }
  pushPlant(parent.props, 2, 0, 0, 4, 2, 2, PROP.TREE, 0, 0);
  const child = { props: [...parent.props] };
  const boxes = collectBoxes({ queryTile: x => x > 0 ? child : parent }, 0, 0, 12);
  assert.equal(boxes.length, 1);
  assert.ok(boxes[0].hx < 0.3);
});
