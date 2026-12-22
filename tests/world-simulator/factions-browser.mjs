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
  const camp = page.locator('[data-camp="state-1-farm-4:raider"]');
  const run = async (time, seconds = 900) => {
    await click('[data-delay="' + seconds + '"]');
    await page.locator('#dispatchClock').getByText(new RegExp(time)).waitFor();
  };
  for (const raid of [false, true]) {
    await page.goto(process.argv[2] ?? 'http://127.0.0.1:8123/world-simulator/');
    assert.equal(await page.inputValue('[name=relations]'),'Local vote');
    await page.selectOption('#study', 'pact');
    assert.equal(await page.inputValue('[name=relations]'), 'Trade pact');
    await click('#launch');
    await click('#supply');
    await click('[data-jump="campControls"]');
    await camp.getByText('Members and votes').click();
    assert.equal(await camp.locator('li').count(), 14);
    if (raid) {
      await camp.getByRole('button', { name: 'Embargo' }).click();
      await camp.getByText(/Next council · Embargo/).waitFor();
    }
    await run('08:00', 3600);
    await run('08:15');
    await page.waitForSelector('#atlas .campParty', { state: 'attached' });
    assert.ok(await camp.evaluate((e) => e.scrollWidth <= e.clientWidth));
    await camp.locator('[data-focus="state-1-farm-4:raider"]').click();
    await page.locator('#inspect').getByText(/Moss Reed/).first().waitFor();
    await click('#supply');
    await run('08:30');
    await run('08:45');
    await run('09:00');
    assert.match(await camp.innerText(), raid ? /lost · injured/ : /sold for 4/);
    await run('09:15');
    if (raid) assert.match(await camp.innerText(), /aided/);
    await camp.getByRole('button', { name: 'Lina Pike' }).click();
    await page
      .locator('#task')
      .getByText(raid ? /Received first aid/ : /Sold 2 rations/)
      .waitFor();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
