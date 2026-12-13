import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { startingInventory } from '../../web-root/shared/inventory.js';
import { snapshot, archiveFile, readArchive } from '../../web-root/webgpu-version/world-archive.js';

const world = { seed: 72, name: 'Gulch', settings: { population: 'Low' }, id: 'old', privateKey: 'secret' };
const inventory = startingInventory();
inventory.wrecks.west = [];
const pose = { x: 17, y: 35, z: -90, yaw: 0.3 };
const time = { hour: 53, weather: 'wispy' };
const player = { pose, inventory, car: { position: [4, 5, 6], orientation: [0, 0, 0, 1] },
  velocity: [0, 0, 0], spin: [0, 0, 0] };
const nearby = { ...time, players: [['host', player]], meeting: { x: 1, z: 3 } };
const progress = { inventory, discoveries: ['0,2'], solo: { ...time, ...pose, mode: 'walk' }, nearby,
  free: { ...nearby, players: [['guest-public', player]] } };
const pack = data => new Blob([gzipSync(JSON.stringify(data))]);

test('gzip transfer preserves all five sections and excludes slot identity and device records', async () => {
  const data = snapshot(world, { ...progress, credentials: 'secret' });
  const copy = await readArchive(await archiveFile(data));
  assert.deepEqual(copy.progress, progress);
  assert.equal(copy.world.settings.population, 'Low');
  assert.equal(copy.world.id, undefined);
  assert.ok(!JSON.stringify(copy).includes('secret'));
});
test('damaged, incompatible and malformed saves fail before publication', async () => {
  const data = snapshot(world, progress);
  const blob = await archiveFile(data);
  await assert.rejects(readArchive(blob.slice(0, -5)), /Damaged/);
  for (const patch of [{ version: 99 }, { generator: 7 }, { progress: { arbitrary: 1 } },
    { progress: { solo: { ...progress.solo, x: null } } }, { progress: { inventory: {} } },
    { progress: { nearby: { ...nearby, players: [['host', { ...player, spin: [] }]] } } }]) {
    await assert.rejects(readArchive(pack({ ...data, ...patch })));
  }
});
