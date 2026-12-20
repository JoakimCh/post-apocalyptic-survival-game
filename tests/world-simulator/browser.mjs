// Run explicitly with the URL of the standalone page served from web-root.
import assert from 'node:assert/strict';
import { loadPlaywright } from '../../tools/load-playwright.mjs';

const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const page = await browser.newPage({ hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto((process.argv[2] ?? 'http://127.0.0.1:8123/world-simulator/') + '?walk');
  const waitForTime = time => page.waitForFunction(
    value => document.querySelector('#clock').textContent.endsWith(value), time);
  const read = () => Promise.all([page.innerText('#inspect dl'), page.innerText('#log')]);
  await waitForTime('07:00:00');
  await page.click('#step');
  await page.waitForSelector('#log button');
  assert.match(await page.innerText('#inspect'), /07:07:27/);
  await page.click('#follow');
  await page.selectOption('#speed', '60×');
  await page.click('#play');
  await page.waitForFunction(() => !document.querySelector('#clock').textContent.endsWith('07:00:00'));
  await page.click('#play');
  await page.click('#until button');
  await waitForTime('08:00:00');
  const visible = await read();
  assert.match(visible[1], /Ada Reed arrived at Crop field/);
  await page.click('#create button');
  await waitForTime('07:00:00');
  await page.click('#hide');
  await page.click('#until button');
  await waitForTime('08:00:00');
  assert.deepEqual(await read(), visible);
  await page.click('#hide');
  await page.selectOption('#filter', 'arrive');
  assert.equal(await page.locator('#log button').count(), 1);
  await page.click('#log button');
  assert.equal(await page.innerText('#inspect h2'), 'Crop field');
  await page.fill('#search', 'farmer');
  await page.click('#results button');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.focus('#atlas');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const box = () => page.getAttribute('#atlas', 'viewBox');
  const before = await box();
  await page.keyboard.press('ArrowRight');
  assert.notEqual(await box(), before);
  await page.keyboard.press('0');
  await page.tap('#names [data-id=shop]');
  assert.equal(await page.innerText('#inspect h2'), 'Trading post');
  await page.tap('#plus');
  assert.notEqual(await box(), before);
  await page.fill('#seed', '20261201');
  await page.tap('#create button');
  await waitForTime('07:00:00');
  assert.equal(await page.innerText('#inspect h2'), 'Leo Pike');
  await page.fill('#days', '1000');
  await page.click('#until button');
  await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('To Day'));
  await page.click('#play');
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Paused');
  assert.doesNotMatch(await page.innerText('#clock'), /Day 1001 /);
  assert.deepEqual(errors, []);
  console.log('Journey, hidden map, navigation and pause passed');
} finally {
  await browser.close();
}
