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
  await page.selectOption('#study', 'drivers');
  await click('#launch');
  await page.waitForSelector('#atlas .terrain rect');
  await click('#landLayers');
  await page.check('#landMenu [name=tracks]');
  await page.uncheck('#landMenu [name=borders]');
  await click('#landMenu button');
  await click('#inspect [data-id="wild:pack:6"]');
  await click('#trackPack');
  await page.fill('#target', '07:01');
  await click('#until button');
  await page.waitForFunction(() => document.querySelector('#clock').textContent.endsWith('07:01:00'));
  assert.match(await page.innerText('#inspect'), /Vultures/);
  const find = async (id) => {
    await page.fill('#search', id);
    await click('#results [data-id="' + id + '"]');
  };
  await find('state-1-city-0:resident:9');
  await page
    .locator('#task')
    .getByText(/Driving/)
    .first()
    .waitFor();
  await find('wild:plant:0');
  await page.locator('#inspect').getByText('Stage').first().waitFor();
  await find('wild:mine:0');
  await page.locator('#inspect').getByText('Mine survey').waitFor();
  await find('cell:-2,13');
  await click('#pinCell');
  await find('cell:1,13');
  await click('[data-survey="1"]');
  await page.waitForSelector('#atlas .surveyRoute');
  assert.match(await page.innerText('#inspect'), /Road car · No path/);
  await click('#saves');
  await page.fill('#name', 'wilderness');
  await click('#save button');
  await page.locator('#slots').getByText('Open', { exact: true }).first().click();
  await page.waitForSelector('#atlas .terrain rect');
  assert.deepEqual(errors, []);
  console.log('Living Mosaic layers, wildlife, travel, resources and reopen passed');
} finally {
  await browser.close();
}
