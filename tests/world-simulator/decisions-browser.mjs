import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadPlaywright } from '../../tools/load-playwright.mjs';
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:8123/world-simulator/');
  const click = (s) => page.click(s);
  const select = async (id) => {
    await page.fill('#search', id);
    await click('#results [data-id="' + id + '"]');
  };
  const bea = 'state-1-city-0:resident:3';
  await page.selectOption('#study', 'decisions');
  await click('#launch');
  await page.waitForSelector('#inspect[data-id="world"]');
  await click('#saves');
  await page.fill('#name', 'Morning');
  await click('#save button');
  await page.waitForSelector('#slots section');
  await click('#close');
  const reload = async () => {
    await page.locator('#slots button').getByText('Open', { exact: true }).click();
    await page.waitForSelector('#library', { state: 'hidden' });
  };
  const run = async () => {
    await page.fill('#target', '07:01');
    await click('#until button');
    await page.waitForFunction(
      () =>
        document.querySelector('#clock').textContent.endsWith('07:01:00') &&
        document.querySelector('#status').textContent === 'Paused',
    );
    await select(bea);
    await click('#saves');
    const download = page.waitForEvent('download');
    await click('#export');
    return JSON.parse(await readFile(await (await download).path(), 'utf8')).state;
  };
  const a = await run();
  assert.match(await page.innerText('#decision'), /4.64%/);
  await reload();
  await select(bea);
  await click('#plus');
  await page.locator('#atlas').press('ArrowLeft');
  await select('state-1-city-0:resident:9');
  await click('#hide');
  const b = await run();
  assert.deepEqual(a, b);
  await reload();
  await select(bea);
  await click('#decisionPanel details summary');
  assert.ok(
    await page.evaluate(
      () => document.querySelector('#odds').scrollWidth <= document.querySelector('#odds').clientWidth,
    ),
  );
  const form = '#odds [data-rule="chores"]';
  await page.fill(form + ' input', '0');
  await page.selectOption(form + ' select', 'Shift');
  await click(form + ' button');
  await page.getByText(/Shift pending/).waitFor();
  const c = await run();
  assert.equal(c.people[bea].activity.kind, 'Shift');
  assert.equal(c.people[bea].preferences.chores.draws, 0);
  assert.match(await page.innerText('#decision'), /Forced Shift/);
  assert.deepEqual(errors, []);
  console.log('Same save with different map interactions matched. Forced shift used no draw.');
} finally {
  await browser.close();
}
