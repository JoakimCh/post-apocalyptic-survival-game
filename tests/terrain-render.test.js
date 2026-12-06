import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { Foreground, useEmptyPixels } from '../web-root/original-version/foreground.js';
import { createHorizonGrid } from '../web-root/shared/horizon-grid.js';
import { terrainDetailBounds, terrainNeedsDetail } from '../web-root/original-version/terrain-detail.js';
import { HORIZON_GRID_STEP as step, horizonVertex } from '../web-root/shared/terrain.js';

test('horizon scrolling only samples new heights and preserves every normal', () => {
  const stride = 13;
  const heights = new Float32Array(stride ** 2);
  const normals = new Float32Array(stride ** 2 * 3);
  let samples = 0;
  const heightAt = (x, z) => 15.3 * Math.sin(x / 339) - 27.8 * Math.cos(z / 219) + Math.sin((x + z) / 65);
  const scroll = createHorizonGrid(stride, (x, z) => {
    samples++;
    return heightAt(x, z);
  });
  for (const [left, top, expectedSamples] of [[0, 0, 169], [2 * step, 0, 26],
    [step, 3 * step, 49], [-15 * step, 17 * step, 169]]) {
    samples = 0;
    scroll(left, top, (i, height) => { heights[i] = height; },
      (i, x, y, z) => { normals.set([x, y, z], i * 3); });
    assert.equal(samples, expectedSamples);
    const reference = (x, z) => Math.fround(heightAt(
      Math.max(left, Math.min(left + (stride - 1) * step, x)),
      Math.max(top, Math.min(top + (stride - 1) * step, z)),
    ));
    for (let row = 0, i = 0; row < stride; row++) {
      for (let col = 0; col < stride; col++, i++) {
        const [height, ...normal] = horizonVertex(left + col * step, top + row * step, reference);
        assert.equal(heights[i], height);
        assert.deepEqual(normals.subarray(i * 3, i * 3 + 3), Float32Array.from(normal));
      }
    }
  }
});

test('horizon colours are worked out once per vertex and scroll with it', () => {
  const stride = 9;
  let shaded = 0;
  // A colour that depends on the position only, so a vertex keeps it wherever it lies in the window.
  const colourAt = (x, z) => [x / 1000, z / 1000, (x + z) / 2000];
  const scroll = createHorizonGrid(stride, (x, z) => ({ height: x / 50 + z / 70 }), step, (x, z, sample, nx, ny, nz, out, offset) => {
    shaded++;
    assert.equal(sample.height, x / 50 + z / 70);
    out.set(colourAt(x, z), offset);
  });
  for (const [left, top, expectedShaded] of [[0, 0, 81], [step, 0, 9], [step, 2 * step, 18], [20 * step, 0, 81]]) {
    shaded = 0;
    let colours = null;
    scroll(left, top, () => {}, () => {}, grid => { colours = grid.slice(); });
    assert.equal(shaded, expectedShaded);
    for (let row = 0, i = 0; row < stride; row++) {
      for (let col = 0; col < stride; col++, i++) {
        assert.deepEqual(colours.subarray(i * 3, i * 3 + 3), Float32Array.from(colourAt(left + col * step, top + row * step)));
      }
    }
  }
});

test('detail stays enabled if any morphed terrain can still be within range', () => {
  const positions = Float32Array.of(0, 70, 0, 128, 80, 128);
  const horizon = Float32Array.of(10, 0, 1, 0, 150, 0, 1, 0);
  const bounds = terrainDetailBounds(1000, 2300, positions, horizon);
  assert.deepEqual(bounds, { x: 1000, z: 2300, bottom: 10, top: 150 });
  assert.equal(terrainNeedsDetail(bounds, { x: 1064, y: 500, z: 2364 }), true);
  assert.equal(terrainNeedsDetail(bounds, { x: 1064, y: 535, z: 2364 }), false);
  assert.equal(terrainNeedsDetail(bounds, { x: 620, y: 50, z: 2364 }), true);
  assert.equal(terrainNeedsDetail(bounds, { x: 615, y: 50, z: 2364 }), false);
});

test('opaque foreground marks coverage and background only tests it', () => {
  const group = new Foreground(true);
  const worldMaterial = new THREE.MeshLambertMaterial();
  const transparent = new THREE.MeshBasicMaterial({ transparent: true });
  const world = new THREE.Mesh(new THREE.BoxGeometry(), [worldMaterial, transparent]);
  group.add(world);
  assert.ok(worldMaterial.stencilWrite && worldMaterial.stencilRef === 1);
  assert.equal(worldMaterial.stencilZPass, THREE.ReplaceStencilOp);
  assert.equal(transparent.stencilWrite, false);
  const horizon = new THREE.MeshLambertMaterial();
  useEmptyPixels(horizon);
  assert.equal(horizon.stencilWriteMask, 0);
  assert.equal(horizon.stencilFunc, THREE.EqualStencilFunc);
  assert.equal(horizon.stencilRef, 0);
  assert.equal(new Foreground(false).add(new THREE.Mesh()).children[0].material.stencilWrite, false);
  // The near distant layer marks its pixels; the far one keeps off both the world and the near layer.
  const nearLayer = new THREE.MeshLambertMaterial();
  useEmptyPixels(nearLayer, { mark: true });
  assert.equal(nearLayer.stencilWriteMask, 2);
  assert.equal(nearLayer.stencilRef & nearLayer.stencilFuncMask, 0);
  assert.equal(nearLayer.stencilZPass, THREE.ReplaceStencilOp);
  const farLayer = new THREE.MeshLambertMaterial();
  useEmptyPixels(farLayer, { avoidMarked: true });
  assert.equal(farLayer.stencilWriteMask, 0);
  assert.equal(farLayer.stencilFuncMask, 3);
  assert.equal(farLayer.stencilRef, 0);
});
