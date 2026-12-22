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
  await page.selectOption('#study', 'pickup');
  await click('#launch');
  const run = async (time) => {
    await page.fill('#target', time);
    await click('#until button');
    await page.waitForFunction(
      (t) => document.querySelector('#clock').textContent.endsWith(t.length === 5 ? t + ':00' : t),
      time,
    );
  };
  const task = page.locator('#task');
  const see = (pattern) => task.getByText(pattern).first().waitFor();
  await run('07:02');
  await page.fill('#search', 'Cole Ford');
  await click('#results [data-id="state-1-city-0:resident:8"]');
  await see(/Seat held until 07:05/);
  await task.getByRole('button', { name: 'Leo Moss' }).click();
  await see(/Prepare for the morning shift/);
  await run('07:04:30');
  await see(/Passenger at door/);
  await run('07:06');
  await see(/Riding with Cole Ford/);
  assert.ok(await task.evaluate((e) => e.scrollWidth <= e.clientWidth));
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:8123/world-simulator/');
  await page.selectOption('#study', 'pickup');
  await click('#launch');
  await run('07:02');
  await page.fill('#search', 'Leo Moss');
  await click('#results [data-id="state-1-city-0:resident:9"]');
  await see(/Seat held/);
  await click('#interrupt');
  await see(/Passenger delayed/);
  await run('07:06');
  await see(/Driven by Cole Ford/);
  assert.doesNotMatch(await task.innerText(), /Seat held/);
  await run('08:06');
  await see(/Wait for R1/);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
