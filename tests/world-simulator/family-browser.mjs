import assert from 'node:assert/strict';
import { loadPlaywright } from '../../tools/load-playwright.mjs';
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(10000);
  await page.goto((process.argv[2] ?? 'http://127.0.0.1:8123/world-simulator/') + '?small');
  const click = (s) => page.click(s);
  const select = (n) => click('#roster [data-id="resident:' + n + '"]');
  const until = async (days, time) => {
    await page.fill('#days', String(days));
    await page.fill('#target', time);
    await click('#until button');
    await page.waitForFunction(
      (t) =>
        document.querySelector('#clock').textContent.endsWith(t + ':00') &&
        document.querySelector('#status').textContent === 'Paused',
      time,
    );
  };
  const status = (text) => page.locator('#family h3').getByText(text, { exact: true }).waitFor();
  await select(1);
  await until(1, '08:00');
  await status('Check in · Agreed');
  assert.match(await page.innerText('#family'), /Agreed after Shift/);
  await until(0, '09:15');
  await status('Check in · Together');
  await click('#saves');
  await page.fill('#name', 'Together');
  await click('#save button');
  await page.waitForSelector('#slots section');
  await click('#close');
  await select(2);
  await click('#interrupt');
  await status('Check in · Cancelled');
  await select(1);
  await status('Check in · Cancelled');
  await click('#saves');
  await page.locator('#slots button').getByText('Open', { exact: true }).click();
  await page.waitForSelector('#library', { state: 'hidden' });
  await select(2);
  await status('Check in · Together');
  await until(0, '10:00');
  await status('Check in · Completed');
  await click('#ask');
  await page
    .locator('#family')
    .getByText(/Experiment/)
    .waitFor();
  await page.selectOption('#filter', 'family');
  assert.match(await page.innerText('#log'), /Experiment/);
  await page.fill('#seed', '0');
  await click('#create button');
  await page.waitForFunction(() => document.querySelector('#clock').textContent.endsWith('07:00:00'));
  await select(1);
  await until(6, '09:20');
  await status('Share meal · Together');
  await until(0, '09:35');
  await status('Share meal · Completed');
  assert.match(await page.innerText('#family'), /Shared one ration/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log('Family commitments, cancellation, restore, experiment and shared meal passed');
} finally {
  await browser.close();
}
