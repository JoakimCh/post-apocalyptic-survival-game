import assert from 'node:assert/strict';
import { loadPlaywright } from '../../tools/load-playwright.mjs';
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const click = (s) => page.click(s);
  for (const seed of [null, '17']) {
    await page.goto(process.argv[2] ?? 'http://127.0.0.1:8123/world-simulator/');
    await page.selectOption('#study', 'fieldwork');
    if (seed) await page.fill('[name=seed]', seed);
    await click('#launch');
    await click('#supply');
    const refinery = page.locator('[data-works]').first();
    await refinery.getByRole('button', { name: 'Pump failure' }).click();
    await refinery.getByText('Open repair').waitFor();
    const run = async (time) => {
      await click('[data-delay="900"]');
      await page.locator('#dispatchClock').getByText(new RegExp(time)).waitFor();
    };
    await run('07:15');
    await refinery.getByText('Repair assigned').waitFor();
    assert.ok(await refinery.evaluate((e) => e.scrollWidth <= e.clientWidth));
    await run('07:30');
    if (!seed) await refinery.getByText('Awaiting report').waitFor();
    await run('07:45');
    await refinery.getByText(seed ? 'Returned without pay' : 'Paid 12').waitFor();
    if (seed) assert.match(await refinery.innerText(), /Predators at field · Wolves 1/);
    await refinery.getByRole('button', { name: seed ? 'Sol Cole' : 'Ivy Cross' }).click();
    await page.locator('#dispatch').waitFor({ state: 'hidden' });
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
