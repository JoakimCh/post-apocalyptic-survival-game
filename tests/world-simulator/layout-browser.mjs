import assert from 'node:assert/strict';
import { loadPlaywright } from '../../tools/load-playwright.mjs';
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  for (const [width, height] of [
    [390, 844],
    [1072, 456],
    [1440, 900],
    [360, 740],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: true });
    await page.goto(process.argv[2] ?? 'http://127.0.0.1:8123/world-simulator/');
    await page.waitForSelector('#creator[open]');
    const bounds = async (selector) =>
      page.locator(selector).evaluate((el) => {
        const { top, bottom, height } = el.getBoundingClientRect();
        return [top, bottom, height, el.scrollWidth - el.clientWidth].map(Math.round);
      });
    const visible = async (selector) => {
      const [top, bottom] = await bounds(selector);
      assert.ok(top >= 0 && bottom <= height, selector + ' outside ' + width + 'x' + height);
    };
    await visible('#launch');
    await visible('#preview');
    assert.equal((await bounds('#creator'))[3], 0);
    await page.selectOption('#study', 'blackout');
    await page.click('#launch');
    await page.waitForSelector('#inspect[data-id="world"]');
    assert.equal((await bounds('body'))[3], 0);
    await visible('#map');
    assert.ok(
      await page
        .locator('#travel')
        .evaluate((el) => getComputedStyle(el).color !== getComputedStyle(el).backgroundColor),
    );
    await page.click('#supply');
    await page.locator('#dispatchArea article').last().scrollIntoViewIfNeeded();
    await visible('#dispatchClock');
    await visible('#leaveSupply');
    await page.click('[data-jump=stationControls]');
    await visible('#stationControls');
    assert.equal((await bounds('#dispatch'))[3], 0);
    console.log('Creation, map and dispatch layout passed', width, height);
    await page.close();
  }
} finally {
  await browser.close();
}
