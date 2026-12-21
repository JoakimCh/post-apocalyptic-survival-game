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
  await page.selectOption('#study', 'supply');
  await click('#launch');
  await click('#travel');
  const action = (kind) => click('#journey [data-kind="' + kind + '"]');
  const expect = (text) => page.locator('#journey').getByText(text).first().waitFor();
  await click('#journey [data-target="state-2-city-0"]');
  await page.locator('#journey [data-kind="walk"]').filter({ hasText: 'Meal counter' }).click();
  await click('#journey [data-until]');
  await expect('Sold out');
  const observer = () => click('#journey .line button');
  await observer();
  await page.fill('#target', '11:10');
  await click('#until button');
  await page.waitForFunction(() => document.querySelector('#clock').textContent.endsWith('11:10:00'));
  await click('#travel');
  await action('meal');
  await expect('Bought meal');
  await observer();
  await click('#saves');
  await page.fill('#name', 'Before incident');
  await click('#save button');
  await page.locator('#slots').getByText('Open', { exact: true }).first().waitFor();
  await click('#close');
  for (const [wall, noise, result, far] of [
    [false, false, 'Saw · Give first aid'],
    [true, false, 'Heard only · Stop and listen'],
    [true, true, 'Unaware · Continue'],
    [false, false, 'Beyond 10 m', true],
  ]) {
    if (wall || far) {
      await click('#saves');
      await page.locator('#slots').getByText('Open', { exact: true }).first().click();
      await click('#witnesses');
      if (wall) await page.check('#conditions [name=wall]');
      if (far) await page.selectOption('#conditions [name=seat]', '11');
      if (noise) await page.check('#conditions [name=noise]');
      await click('#conditions button');
      await page
        .locator('#applied')
        .filter({ hasText: far ? '11 m seat' : noise ? 'Partition · Loud' : 'Partition · Quiet' })
        .waitFor();
      await click('#leaveCase');
    }
    await click('#travel');
    await click('#journey summary');
    await action('attack');
    await expect('Struck Amos Finch');
    await observer();
    await click('#witnesses');
    assert.equal(await page.locator('.senses svg').count(), 2);
    const row = page.locator('#evidence article').filter({ hasText: 'Drew North' });
    assert.ok((await row.innerText()).includes(result));
    assert.ok(await page.locator('#casebook').evaluate((d) => d.scrollWidth <= d.clientWidth));
    await row.locator('button').click();
    if (far) assert.match(await page.innerText('#task .memory'), /could not identify/);
    else if (!noise)
      assert.match(await page.innerText('#task .memory'), wall ? /I heard trouble/ : /I saw the traveler/);
    else assert.equal(await page.locator('#task .memory').count(), 0);
  }
  assert.deepEqual(errors, []);
  console.log('Phone market incident, save branches, sensory overlays and personal memories passed');
} finally {
  await browser.close();
}
