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
  const click = (s) => page.click(s);
  async function run(time) {
    await page.fill('#target', time);
    await click('#until button');
    await page.waitForFunction((t) => document.querySelector('#clock').textContent.endsWith(t + ':00'), time);
    await click(time === '08:00' ? '#law' : '#supply');
  }
  async function stage(seed) {
    await page.goto(process.argv[2] ?? 'http://127.0.0.1:8123/world-simulator/');
    await page.selectOption('#study', 'hazard');
    if (seed) await page.fill('[name=seed]', seed);
    await click('#launch');
    await run('08:00');
    await click('#society summary:text("Stage an incident")');
    await click('#eventsLab button:text("Shooting")');
    await page.getByText(/Shooting · Investigating/).waitFor();
    await click('#leaveLaw');
  }
  await stage();
  await run('11:20');
  const hub = page.locator('[data-hub="state-1-city-0"]');
  await hub.getByText(/Load #3 · 3 declined/).waitFor();
  assert.match(await hub.innerText(), /reconsider after/);
  assert.ok(await hub.evaluate((e) => e.scrollWidth <= e.clientWidth));
  await hub.getByRole('button', { name: 'Cole Ford' }).click();
  await page
    .locator('#task')
    .getByText(/Declined load #3/)
    .waitFor();
  await run('11:45');
  await hub.getByText(/paid 4 to/).waitFor();
  assert.match(await hub.innerText(), /Lee Reed/);
  assert.match(await hub.innerText(), /Load #3 · 3 declined/);
  await stage('1');
  await run('12:30');
  await hub.getByText(/accepted on return/).waitFor();
  assert.match(await hub.innerText(), /paid 4 to Mo Wells/);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
