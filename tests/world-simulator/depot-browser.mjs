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
  const line = page.locator('[data-line="R1"]'),
    hub = page.locator('[data-hub="state-2-city-0"]');
  const run = async (time, seconds = 3600) => {
    await click('[data-delay="' + seconds + '"]');
    await page.locator('#dispatchClock').getByText(new RegExp(time)).waitFor();
  };
  for (const tanker of [false, true]) {
    await page.goto(process.argv[2] ?? 'http://127.0.0.1:8123/world-simulator/');
    await page.selectOption('#study', 'depot');
    assert.equal(await page.inputValue('[name=traction]'), 'Depot');
    await click('#launch');
    await click('#supply');
    await hub.getByRole('button', { name: 'Return load' }).click();
    await hub.getByText(/returned/).waitFor();
    await run('08:00');
    await line.getByText(/Fuel shortage/).waitFor();
    if (tanker) {
      await hub.getByRole('button', { name: 'Send road tanker' }).click();
      await hub.getByText(/Road tanker · 8 fuel/).waitFor();
      await run('08:15', 900);
      await page.waitForSelector('#atlas .tanker', { state: 'attached' });
      await run('08:30', 900);
      await hub.getByText(/8 by road/).waitFor();
      await run('08:45', 900);
      await line.getByText(/Arrives/).waitFor();
      await run('09:00', 900);
    } else {
      await hub.getByRole('button', { name: 'Pause relief' }).click();
      await hub.getByRole('button', { name: 'Resume relief' }).waitFor();
      await run('09:00');
      await hub.getByText('Clinic only').waitFor();
    }
    await run('10:00');
    await hub.getByText(tanker ? 'Full power' : 'Blackout', { exact: true }).waitFor();
    assert.equal(await page.locator('#dispatch').evaluate((d) => d.scrollWidth > d.clientWidth), false);
  }
  assert.deepEqual(errors, []);
  console.log('Phone depot study compared road tanker relief with a stalled return train.');
} finally {
  await browser.close();
}
