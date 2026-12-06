import assert from 'node:assert/strict';
import test from 'node:test';
import { createAdaptiveResolution } from '../web-root/original-version/adaptive-resolution.js';
import { DEFAULT_GRAPHICS, loadGraphics, saveGraphics } from '../web-root/original-version/graphics-settings.js';

function memoryStorage() {
  const items = new Map();
  return { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
}

test('the frame rate limit and the wildlife toggle are remembered and validated', () => {
  const storage = memoryStorage();
  assert.equal(loadGraphics(storage).frameLimit, 'off');
  assert.equal(loadGraphics(storage).wildlife, true);
  saveGraphics({ ...DEFAULT_GRAPHICS, frameLimit: '30', wildlife: false }, storage);
  assert.equal(loadGraphics(storage).frameLimit, '30');
  assert.equal(loadGraphics(storage).wildlife, false);
  storage.setItem('wasteland-graphics', JSON.stringify({ frameLimit: '45', wildlife: 'no' }));
  assert.equal(loadGraphics(storage).frameLimit, 'off');
  assert.equal(loadGraphics(storage).wildlife, true);
});

test('automatic resolution aims at the frame rate limit instead of fighting it', () => {
  const feed = (resolution, frameMs, seconds) => {
    let changed = null;
    for (let now = 0; now < seconds * 1000; now += frameMs) changed = resolution.frame(now, frameMs) ?? changed;
    return changed;
  };
  // Steady 30 FPS frames: too slow for 60, fine when limited to 30.
  const unlimited = createAdaptiveResolution({ max: 1.5 });
  assert.ok(feed(unlimited, 33.3, 4) < 1.5, 'lowers the scale when 60 is the target');
  const limited = createAdaptiveResolution({ max: 1.5, targetFps: 30 });
  assert.equal(feed(limited, 33.3, 4), null, 'keeps the full scale at a 30 FPS limit');
  assert.ok(feed(limited, 50, 4) < 1.5, 'still lowers it when frames fall well below 30');
});

test('the lantern light mode is remembered and unknown modes fall back to lit surfaces', () => {
  const store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(loadGraphics(storage).lantern, 'lit-surfaces');
  saveGraphics({ ...loadGraphics(storage), lantern: 'real' }, storage);
  assert.equal(loadGraphics(storage).lantern, 'real');
  saveGraphics({ ...loadGraphics(storage), lantern: 'bogus' }, storage);
  assert.equal(loadGraphics(storage).lantern, 'lit-surfaces');
});

test('ground cover defaults to sparse and remembers the choice', () => {
  const store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(loadGraphics(storage).groundCover, 'sparse');
  saveGraphics({ ...loadGraphics(storage), groundCover: 'dense' }, storage);
  assert.equal(loadGraphics(storage).groundCover, 'dense');
  saveGraphics({ ...loadGraphics(storage), groundCover: 'lush' }, storage);
  assert.equal(loadGraphics(storage).groundCover, 'sparse');
});

test('foliage defaults to simple and remembers detailed leaves', () => {
  const store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(loadGraphics(storage).foliage, 'simple');
  saveGraphics({ ...loadGraphics(storage), foliage: 'detailed' }, storage);
  assert.equal(loadGraphics(storage).foliage, 'detailed');
});

test('distant trees are off by default and remembered when turned on', () => {
  const store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(loadGraphics(storage).distantTrees, false);
  saveGraphics({ ...loadGraphics(storage), distantTrees: true }, storage);
  assert.equal(loadGraphics(storage).distantTrees, true);
});

test('car effects default to marks, dust and smoke, and unknown values fall back', () => {
  const store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(loadGraphics(storage).carEffects, 'marks-dust');
  saveGraphics({ ...loadGraphics(storage), carEffects: 'marks' }, storage);
  assert.equal(loadGraphics(storage).carEffects, 'marks');
  saveGraphics({ ...loadGraphics(storage), carEffects: 'sparkles' }, storage);
  assert.equal(loadGraphics(storage).carEffects, 'marks-dust');
});
