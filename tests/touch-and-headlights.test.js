import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCarHeadlights, headlightStrength } from '../web-root/original-version/car-headlights.js';
import { radialInput } from '../web-root/original-version/touch-stick.js';
import { skyState } from '../web-root/original-version/world-time.js';

test('analog touch movement has a dead zone and a gradual, bounded response', () => {
  assert.deepEqual(radialInput(0.05, 0.04), { x: 0, y: 0 });
  assert.deepEqual(radialInput(NaN, 0), { x: 0, y: 0 });
  assert.ok(radialInput(0, -0.4).y < 0);
  assert.ok(Math.abs(radialInput(0, -0.75).y) > Math.abs(radialInput(0, -0.4).y));
  const diagonal = radialInput(3, -3);
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 1e-9);
  assert.equal(diagonal.x, -diagonal.y);
});

test('headlights ramp up at twilight and shine in front of the car at night', () => {
  const sun = hour => skyState(20261201, hour, 'clear').sunY;
  assert.equal(headlightStrength(sun(12), true), 0);
  const dusk = headlightStrength(sun(18), true);
  assert.ok(dusk > 0 && dusk < 1);
  assert.equal(headlightStrength(sun(0), true), 1);
  assert.equal(headlightStrength(sun(0), false), 0);
  const car = new THREE.Group();
  const update = createCarHeadlights(car);
  const beams = car.children.filter(object => object.isSpotLight);
  assert.equal(beams.length, 2);
  update(sun(0), true);
  assert.ok(beams.every(beam => beam.visible && beam.intensity > 0 && beam.target.position.z < beam.position.z));
  // Beams stay registered while driving so daylight changes do not force shader recompiles.
  update(sun(12), true);
  assert.ok(beams.every(beam => beam.visible && beam.intensity === 0));
  update(sun(0), false);
  assert.ok(beams.every(beam => !beam.visible));
});
