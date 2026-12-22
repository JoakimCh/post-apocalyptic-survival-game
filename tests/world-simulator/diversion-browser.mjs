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
  await page.selectOption('#study', 'diversion');
  await click('#launch');
  const run = async (time) => {
    await page.fill('#target', time);
    await click('#until button');
    await page.waitForFunction((t) => document.querySelector('#clock').textContent.endsWith(t + ':00'), time);
  };
  await run('07:05');
  await click('#supply');
  const line = page.locator('[data-line="R1"]');
  await line.getByRole('button', { name: 'Shot damage' }).click();
  await line.getByText(/Brake line/).waitFor();
  assert.match(await line.innerText(), /Jack Hall/);
  assert.ok(await line.evaluate((e) => e.scrollWidth <= e.clientWidth));
  await line.getByRole('button', { name: 'Leo Moss' }).click();
  const task = page.locator('#task');
  await task.getByText(/left platform/).waitFor();
  await run('16:15');
  await task.getByText(/Collect the household vehicle/).waitFor();
  await run('17:00');
  await task.getByText(/Bring the household vehicle home/).waitFor();
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:8123/world-simulator/');
  await page.selectOption('#study', 'diversion');
  await click('#launch');
  await run('07:15');
  await click('#supply');
  await line.getByRole('button', { name: 'Shot damage' }).click();
  await line.getByText(/Cooling system/).waitFor();
  await click('#leaveSupply');
  await page.fill('#search', 'Wolf Valley');
  await click('#results [data-id="state-1-city-0"]');
  const row = page.locator('#inspect .ticket').filter({ hasText: 'R1 ·' });
  await row.getByText(/Cooling system damaged/).waitFor();
  await row.getByText('Leo Moss').click();
  await task.getByText(/Stopped on R1/).waitFor();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
