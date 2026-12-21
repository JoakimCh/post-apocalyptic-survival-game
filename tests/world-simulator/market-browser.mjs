import assert from 'node:assert/strict';
import { loadPlaywright } from '../../tools/load-playwright.mjs';
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:8123/world-simulator/');
  const click = (s) => page.click(s);
  const hub = 'state-2-city-0',
    road = 'road:grid:10,0:E';
  await page.selectOption('#study', 'supply');
  await click('#launch');
  await click('#inspect [data-id="' + hub + '"]');
  await page.waitForSelector('.ledger');
  await click('#inspect [data-id="' + road + '"]');
  await click('#roadAction');
  await page.waitForSelector('#atlas .lanes .bypass');
  assert.match(await page.innerText('#inspect'), /Closed/);
  await click('#crumbs [data-id="world"]');
  await click('#inspect [data-id="' + hub + '"]');
  await page.fill('#target', '10:00');
  await click('#until button');
  await page.waitForFunction(() => document.querySelector('#clock').textContent.endsWith('10:00:00'));
  await click('[data-cargo]');
  assert.match(await page.innerText('[data-cargo]'), /10:33:25/);
  await page.waitForSelector('#atlas .cargo');
  await page.fill('#days', '6');
  await page.fill('#target', '23:59');
  await click('#until button');
  await page.waitForFunction(() => document.querySelector('#clock').textContent === 'Day 7 · 23:59:00');
  assert.equal(await page.locator('.books thead th').count(), 7);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log('Phone grid detour, shipment and seven-day market comparison passed.');
} finally {
  await browser.close();
}
