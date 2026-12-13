import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, presets, presetValues, parseSeed, reviewKeys, updateWorld, worldRecord }
  from '../../web-root/webgpu-version/world-settings.js';
import { slotKey, legacySlots, settingsFile, readSettings, playPath }
  from '../../web-root/webgpu-version/world-library.js';
import { loadInventory, saveInventory } from '../../web-root/shared/inventory.js';

const input = { name: 'Dunes', seed: -6, settings: presetValues('Hostile Territory') };
const world = { ...worldRecord(input), id: 'first' };

test('every preset covers the catalog and uses valid settings', () => {
  assert.equal(new Set(catalog.map(f => f.key)).size, catalog.length);
  for (const name of Object.keys(presets)) {
    const settings = presetValues(name);
    assert.deepEqual(worldRecord({ ...input, settings }).settings, settings);
    for (const [key, value] of Object.entries(presets[name])) assert.equal(settings[key], value);
  }
  assert.equal(parseSeed('-2147483648'), -2147483648);
  for (const seed of ['1e3', '', 1.1, 2147483648, null]) assert.throws(() => parseSeed(seed));
  assert.throws(() => worldRecord({ ...input, name: ' ' }));
  assert.throws(() => worldRecord({ ...input, settings: { weather: 'invalid' } }));
});

test('only reviewed worlds launch and active generation choices stay locked', () => {
  const old = { ...world, approved: ['hour', 'weather', 'duration'] };
  assert.deepEqual(reviewKeys(old), ['relief']);
  assert.throws(() => playPath(old), /Review/);
  const changed = { ...input, settings: { ...input.settings, relief: 'flat' } };
  assert.match(playPath(updateWorld(old, changed)), /slot=first&seed=-6&relief=flat/);
  assert.throws(() => updateWorld(world, changed), /fixed/);
  assert.throws(() => updateWorld(world, { ...input, seed: 9 }), /seed/);
  const settings = { ...world.settings, duration: '60', states: '8' };
  assert.deepEqual(updateWorld(world, { ...input, settings }).settings, settings);
});

test('settings files retain future choices and omit local identity and history', () => {
  const text = settingsFile({ ...world, privateKey: 'secret', inventory: [1] });
  assert.deepEqual(readSettings(text), worldRecord(input));
  assert.doesNotMatch(text, /secret|inventory|first/);
  assert.throws(() => readSettings('{"version":2,"kind":"mosaic-settings"}'));
  assert.throws(() => readSettings('[]'));
});

test('legacy saves stay separate by mode and same-seed inventory writes stay in their own slots', () => {
  const data = new Map([['mosaic.expedition.v1.-6/flat/free','{}'], ['mosaic.expedition.v1.-6','{}']]);
  const storage = { get length() { return data.size; }, key: i => [...data.keys()][i],
    getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  const inv = loadInventory(world.seed, storage);
  saveInventory(world.seed, inv, storage);
  inv.wrecks.test = [];
  saveInventory(slotKey(world.id), inv, storage);
  assert.deepEqual(loadInventory(slotKey(world.id), storage).wrecks.test, []);
  for (const key of [world.seed, slotKey('second')]) assert.equal(loadInventory(key, storage).wrecks.test, undefined);
  assert.deepEqual(legacySlots(storage).map(s => [s.seed, s.mode, s.relief]),
    [[-6, 'Free Roam', 'flat'], [-6, 'Nearby', 'normal'], [-6, 'Solo', 'normal']]);
});
