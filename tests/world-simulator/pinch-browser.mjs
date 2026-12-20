import assert from 'node:assert/strict';
import { loadPlaywright } from '../../tools/load-playwright.mjs';
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1072, height: 456 },
  ]) {
    const page = await browser.newPage({ hasTouch: true, viewport });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.setDefaultTimeout(5000);
    await page.goto((process.argv[2] ?? 'http://127.0.0.1:8123/world-simulator/') + '?small');
    await page.waitForSelector('#person');
    await page.locator('#follow').evaluate((b) => b.click());
    const atlas = page.locator('#atlas');
    await atlas.scrollIntoViewIfNeeded();
    const rect = await atlas.boundingBox();
    const box = () => atlas.evaluate((el) => el.getAttribute('viewBox').split(' ').map(Number));
    const cdp = await page.context().newCDPSession(page);
    const touch = async (type, ...touchPoints) => {
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
    };
    const point = (id, x, y) => ({ id, x: Math.round(rect.x) + x, y: Math.round(rect.y) + y });
    const world = ([x, y, w, h], p) => [
      x + (w * (p.x - rect.x)) / rect.width,
      y + (h * (p.y - rect.y)) / rect.height,
    ];
    const close = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} vs ${b}`);
    const initial = await box();
    const anchor = world(initial, point(0, 135, 130));
    await atlas.evaluate((el) => {
      window.contacts = [];
      el.addEventListener('pointerdown', (e) => window.contacts.push(e.pointerId));
    });
    await touch('touchStart', point(1, 95, 130), point(2, 175, 130));
    await touch('touchMove', point(1, 80, 150), point(2, 240, 150));
    const after = await box();
    close(initial[2] / after[2], 2);
    world(after, point(0, 160, 150)).forEach((v, i) => close(v, anchor[i]));
    assert.equal(await page.innerText('#follow'), 'Follow');
    await touch('touchMove', point(1, 155, 150), point(2, 165, 150));
    close(initial[2] / (await box())[2], 0.5);
    // CDP ends all contacts together. Lift only the second at the pointer layer.
    const [first, second] = await page.evaluate(() => window.contacts);
    const beforeLift = await box();
    await atlas.dispatchEvent('pointerup', { pointerId: second, pointerType: 'touch' });
    await atlas.dispatchEvent('pointermove', {
      pointerId: first,
      pointerType: 'touch',
      clientX: point(1, 165, 150).x,
      clientY: point(1, 165, 150).y,
    });
    close((await box())[0], beforeLift[0] - (10 * beforeLift[2]) / rect.width);
    await touch('touchEnd');
    await touch('touchStart', point(1, 155, 150), point(2, 165, 150));
    await touch('touchMove', point(1, 30, 150), point(2, 290, 150));
    close(initial[2] / (await box())[2], 10);
    await touch('touchCancel');
    assert.equal(await page.isVisible('#picker'), false);
    assert.equal(await page.getAttribute('#inspect', 'data-id'), 'resident:0');
    await page.locator('#fit').evaluate((b) => b.click());
    const reset = await box();
    await touch('touchStart', point(1, 100, 130));
    await touch('touchMove', point(1, 130, 130));
    await touch('touchEnd');
    close((await box())[0], reset[0] - (30 * reset[2]) / rect.width);
    // Both fingers can land on the farmer and house without opening the picker.
    const marker = await page.locator('#person').boundingBox();
    const x = Math.round(marker.x + marker.width / 2);
    const y = Math.round(marker.y + marker.height / 2);
    await touch('touchStart', { id: 1, x, y }, { id: 2, x: x + 1, y });
    await touch('touchEnd');
    assert.equal(await page.isVisible('#picker'), false);
    assert.equal(await page.getAttribute('#inspect', 'data-id'), 'resident:0');
    await page.tap('#person');
    await page.tap('#picker [data-id=home]');
    assert.equal(await page.getAttribute('#inspect', 'data-id'), 'home');
    assert.deepEqual(errors, []);
    console.log('Pinch, limits, cancel, pan and tap passed', viewport);
    await page.close();
  }
} finally {
  await browser.close();
}
