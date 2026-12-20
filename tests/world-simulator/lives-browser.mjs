import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadPlaywright } from '../../tools/load-playwright.mjs';
import { restore } from '../../web-root/world-simulator/core/archive.js';
import { createWorld, advance, interrupt, day } from '../../web-root/world-simulator/core/world.js';
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.goto((process.argv[2] ?? 'http://127.0.0.1:8123/world-simulator/') + '?small');
  const click = (s) => page.click(s);
  const worker = '#roster [data-id="resident:1"]';
  await page.waitForSelector(worker);
  await page.fill('#seed', '7');
  await click('#create button');
  await page.waitForSelector('#roster button:nth-child(5)');
  await click(worker);
  await click('#follow');
  await click('#until button');
  await page.locator('#task h3').getByText('Care', { exact: true }).waitFor();
  assert.equal(await page.innerText('#follow'), 'Following');
  await click('#saves');
  await page.fill('#name', 'Care');
  await click('#save button');
  await page.waitForSelector('#slots section');
  await click('#close');
  await click('#interrupt');
  await page.locator('#task h3').getByText('Interrupted', { exact: true }).waitFor();
  await page.selectOption('#filter', 'interrupt');
  assert.match(await page.innerText('#log'), /stopped Care/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const end = async (interrupted) => {
    await page.fill('#days', '3');
    await click('#until button');
    await page.waitForFunction(
      () =>
        document.querySelector('#clock').textContent === 'Day 4 · 08:00:00' &&
        document.querySelector('#status').textContent === 'Paused',
    );
    await click('#saves');
    const download = page.waitForEvent('download');
    await click('#export');
    const archive = JSON.parse(await readFile(await (await download).path(), 'utf8'));
    assert.equal(archive.version, 4);
    const expected = createWorld(7);
    advance(expected, 8 * 3600);
    if (interrupted) interrupt(expected, 'resident:1');
    advance(expected, 3 * day + 8 * 3600);
    assert.deepEqual(restore(archive), expected);
    return expected.people['resident:1'].visitAt;
  };
  const late = await end(true);
  await page.locator('#slots button').getByText('Open', { exact: true }).click();
  await page.waitForSelector('#library', { state: 'hidden' });
  await click(worker);
  assert.equal(await page.innerText('#task h3'), 'Care');
  await click('#hide');
  const normal = await end(false);
  assert.ok(late > normal);
  assert.deepEqual(errors, []);
  console.log('Restored care and interrupted care matched Node through day four', normal, late);
} finally {
  await browser.close();
}
