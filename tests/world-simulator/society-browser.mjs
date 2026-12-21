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
  await page.selectOption('#study', 'stranger');
  await click('#launch');
  async function run(time) {
    await page.fill('#target', time);
    await click('#until button');
    await page.waitForFunction((t) => document.querySelector('#clock').textContent.endsWith(t + ':00'), time);
    await click('#law');
  }
  await run('08:00');
  await click('#society summary:text("Stage an incident")');
  await click('#eventsLab button:text("Mistaken identity")');
  await page.getByText(/Mistaken identity · Investigating/).waitFor();
  await click('#leaveLaw');
  await run('11:00');
  await page.getByText(/Mistaken identity · Wanted/).waitFor();
  await click('#inquiries summary');
  await page.locator('#inquiries').getByText(/Radio/).first().waitFor();
  await click('#leaveLaw');
  await run('15:00');
  await page.getByText(/Cleared by alibi/).waitFor();
  assert.equal(await page.locator('#society').evaluate((e) => e.scrollWidth > e.clientWidth), false);
  assert.deepEqual(errors, []);
  console.log('Public safety · investigation, radio and correction verified');
} finally {
  await browser.close();
}
