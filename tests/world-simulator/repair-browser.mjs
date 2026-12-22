import assert from 'node:assert/strict';
import { loadPlaywright } from '../../tools/load-playwright.mjs';
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:8123/world-simulator/');
  const click = (s) => page.click(s);
  await page.selectOption('#study', 'repair');
  await click('#launch');
  await click('#supply');
  const line = page.locator('[data-line="R1"]');
  const wait = (re) => line.getByText(re).first().waitFor();
  await click('[data-delay="900"]');
  await page.locator('#dispatchClock').getByText(/07:15/).waitFor();
  await click('[data-action="Breakdown"]');
  await wait(/Driving to access/);
  assert.equal(await line.locator('[data-action="Reopen"]').count(), 0);
  assert.match(await line.textContent(), /1\/2 kits ready/);
  await page.locator('#atlas .mechanic').first().waitFor({ state: 'attached' });
  await click('[data-delay="900"]');
  await wait(/Walking to train/);
  await click('[data-delay="900"]');
  await wait(/Installing kit/);
  await click('[data-delay="900"]');
  await wait(/Returning to workshop/);
  await click('[data-delay="3600"]');
  await wait(/Back at workshop/);
  await line.getByRole('button', { name: 'East from 4, 0' }).click();
  await page.waitForSelector('#inspect[data-id="road:grid:4,0:E"]');
  await click('#newWorld');
  await page.selectOption('#study', 'repair');
  await click('#launch');
  await page.waitForSelector('#inspect[data-id="world"]');
  await page.fill('#search', 'road:grid:4,0:E');
  await click('#results [data-id="road:grid:4,0:E"]');
  await click('#roadAction');
  await page
    .locator('#roadAction')
    .getByText(/Reopen/)
    .waitFor();
  await click('#supply');
  await click('[data-delay="900"]');
  await page.locator('#dispatchClock').getByText(/07:15/).waitFor();
  await click('[data-action="Breakdown"]');
  await wait(/Access blocked/);
  await click('[data-delay="3600"]');
  await wait(/Awaiting repair/);
  await click('#leaveSupply');
  await click('#roadAction');
  await page
    .locator('#roadAction')
    .getByText(/Close to new trips/)
    .waitFor();
  await click('#supply');
  await click('[data-action="Dispatch"]');
  await wait(/Driving to access/);
  await click('#leaveSupply');
  await click('#newWorld');
  await page.selectOption('#study', 'trailhead');
  await click('#launch');
  const run = async (time) => {
    await page.fill('#target', time);
    await click('#until button');
    await page.waitForFunction((t) => document.querySelector('#clock').textContent.endsWith(t + ':00'), time);
  };
  await run('17:52');
  await page.fill('#search', 'Bea Moon');
  await click('#results [data-id="state-3-town-2:resident:1"]');
  await page
    .locator('#task')
    .getByText(/Driving · Park for hike/)
    .waitFor();
  await run('18:00');
  assert.match(await page.textContent('#task'), /Parked at Junction 2, 10/);
  await run('18:36');
  await page
    .locator('#task')
    .getByText(/Walking · Return to car/)
    .waitFor();
  await run('18:58');
  assert.match(await page.textContent('#task'), /Driving · Refill/);
  assert.deepEqual(errors, []);
  console.log('Phone tracked mechanic, blocked access, retry and park-and-hike journey');
} finally {
  await browser.close();
}
