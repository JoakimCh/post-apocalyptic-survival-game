import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadPlaywright } from '../../tools/load-playwright.mjs';
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const click = (selector) => page.click(selector);
  const wait = (time) =>
    page.waitForFunction((t) => document.querySelector('#clock').textContent.endsWith(t), time);
  const slots = page.locator('#slots section');
  const open = async () => {
    await click('#saves');
    await page.waitForSelector('#library[open]');
  };
  await page.goto((process.argv[2] ?? 'http://127.0.0.1:8123/world-simulator/') + '?walk');
  await wait('07:00:00');
  await page.fill('#target', '07:03');
  await click('#until button');
  await wait('07:03:00');
  const midway = await page.innerText('#inspect dl');
  await open();
  await page.fill('#name', 'Morning');
  await click('#save button');
  await slots.first().waitFor();
  const exportFile = async () => {
    const download = page.waitForEvent('download');
    await click('#export');
    return JSON.parse(await readFile(await (await download).path(), 'utf8'));
  };
  const archive = await exportFile();
  assert.equal(archive.version, 2);
  assert.equal(archive.state.people['resident:1'].memories[0].choice, 'Go to work');
  assert.equal(archive.state.trip.eta, 7 * 3600 + 447);
  await click('#close');
  await click('#step');
  await wait('07:07:27');
  const arrived = await page.innerText('#log');
  await page.reload();
  await open();
  await slots.first().getByText('Fork').click();
  await wait('07:03:00');
  assert.equal(await page.innerText('#inspect dl'), midway);
  await click('#step');
  await wait('07:07:27');
  assert.equal(await page.innerText('#log'), arrived);
  await open();
  await slots.nth(1).waitFor();
  assert.equal(await slots.count(), 2);
  assert.equal(await slots.last().locator('strong').innerText(), 'Morning');
  const upload = async (data) =>
    page.setInputFiles('#file', {
      name: 'branch.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    });
  await upload({ ...archive, version: 99 });
  await page.getByText(/Unsupported save/).waitFor();
  await upload({ ...archive, state: { ...archive.state, queue: [] } });
  await page.getByText(/does not match/).waitFor();
  assert.equal(await slots.count(), 2);
  await upload(archive);
  await slots.nth(2).waitFor();
  assert.equal(await page.innerText('#clock'), 'Day 1 · 07:07:27');
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args) {
      const request = add.apply(this, args);
      this.transaction.abort();
      return request;
    };
  });
  await click('#save button');
  await page.getByText(/Could not save locally/).waitFor();
  assert.equal((await exportFile()).state.location, 'field');
  await page.reload();
  await open();
  await slots.nth(2).waitFor();
  assert.equal(await slots.count(), 3);
  await slots.first().getByText('Open').click();
  await wait('07:03:00');
  assert.equal(await page.innerText('#inspect dl'), midway);
  await open();
  await slots.last().getByText('Replay').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Running');
  await click('#play');
  await click('#step');
  await wait('07:07:27');
  assert.equal(await page.innerText('#log'), arrived);
  // Request a checkpoint while the worker is still fast-forwarding.
  await page.fill('#days', '5000');
  await click('#until button');
  await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('To Day'));
  await open();
  const paused = await exportFile();
  assert.ok(paused.state.time < 5000 * 86400);
  await upload(paused);
  await slots.nth(3).waitFor();
  await slots.first().getByText('Open').click();
  await page.waitForSelector('#library', { state: 'hidden' });
  assert.equal(await page.innerText('#status'), 'Paused');
  await open();
  assert.deepEqual((await exportFile()).state, paused.state);
  assert.ok(await page.evaluate(() => {
    const dialog = document.querySelector('#library');
    return dialog.scrollWidth <= dialog.clientWidth;
  }));

  // A device with no IndexedDB can still export its current journey.
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
  await page.reload();
  await open();
  await page.getByText(/Local storage unavailable/).waitFor();
  assert.equal((await exportFile()).state.location, 'home');
  assert.deepEqual(errors, []);
  console.log('Checkpoint, fork, replay, file transfer, rejection and aborted write passed');
} finally {
  await browser.close();
}
