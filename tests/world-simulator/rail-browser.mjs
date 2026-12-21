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
  await page.selectOption('#study', 'railway');
  await click('#launch');
  const run = async (time) => {
    await page.fill('#target', time);
    await click('#until button');
    await page.waitForFunction((t) => document.querySelector('#clock').textContent.endsWith(t + ':00'), time);
  };
  await run('07:05');
  await page.fill('#search', 'Leo Moss');
  await click('#results [data-id="state-1-city-0:resident:9"]');
  await page
    .locator('#task')
    .getByText(/Wait for R1/)
    .waitFor();
  await run('07:15');
  await page
    .locator('#task')
    .getByText(/Aboard R1/)
    .waitFor();
  assert.ok(await page.locator('#travelers .rail').count());
  await page.fill('#search', 'Wolf Valley');
  await click('#results [data-id="state-1-city-0"]');
  const row = page.locator('#inspect .ticket').filter({ hasText: 'R1 ·' });
  await row.getByText(/1\/6 aboard/).waitFor();
  await row.getByText('Leo Moss').click();
  await run('07:21');
  await page.locator('#task h3').getByText('Shift', { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log('Railway · wait, manifest, map and shift passed');
} finally {
  await browser.close();
}
