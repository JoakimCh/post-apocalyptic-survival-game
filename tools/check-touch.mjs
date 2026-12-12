// node tools/check-touch.mjs — exercise the shipping DOM, CSS and touch module
// without GPU startup, world loading or a connected tablet.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadPlaywright } from './load-playwright.mjs';

const { chromium } = await loadPlaywright();
const browser = await chromium.launch();
const sizes = [[320, 568], [384, 646], [480, 800], [540, 720], [544, 320], [691, 500], [740, 360], [801, 600], [1280, 645], [800, 1200]];
try {
  const page = await browser.newPage({ hasTouch: true });
  await page.route('http://localhost/**', route => {
    const path = new URL(route.request().url()).pathname;
    const file = fileURLToPath(new URL('../web-root' + path, import.meta.url));
    if (path.endsWith('/index.html')) {
      const body = readFileSync(file, 'utf8').replace(/<script type="module".*?<\/script>/, '');
      return route.fulfill({ contentType: 'text/html', body });
    }
    return route.fulfill({ path: file });
  });
  await page.goto('http://localhost/webgpu-version/index.html');
  await page.evaluate(async () => {
    localStorage.setItem('mosaic.touch-steering', 'slide');
    window.controls = (await import('./touch.js')).setupTouch();
    controls.update('drive', { speed: 10 }, 0);
  });
  const session = await page.context().newCDPSession(page);
  const send = (type, ...touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  const read = () => page.evaluate(() => controls.read({}));
  let count = 0;
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    for (const hand of ['left', 'right']) for (const size of [85, 100, 125]) {
      const label = width + '×' + height + ' ' + hand + ' ' + size + '%';
      const buttons = await page.evaluate(settings => {
        for (const [key, value] of Object.entries(settings)) {
          const field = document.getElementById('touch-' + key);
          field.value = value;
          field.dispatchEvent(new Event('input'));
        }
        return ['stick', 'gas', 'brake', 'gear-touch', 'drive', 'handbrake', 'instruments'].map(id => {
          const { x, y, width: w, height: h } = document.getElementById(id).getBoundingClientRect();
          return { x, y, w, h, id };
        });
      }, { hand, size });
      for (const [i, a] of buttons.entries()) {
        assert.ok(a.w && a.h && a.x >= 0 && a.x + a.w <= width && a.y >= 0 && a.y + a.h <= height, label + ' ' + a.id);
        for (const b of buttons.slice(i + 1)) {
          assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y,
            label + ' overlap ' + a.id + ' and ' + b.id);
        }
      }
      const [stick, gas, brake, , , handbrake] = buttons.map(({ x, y, w, h }, id) => ({ x: x + w/2, y: y + h/2, id }));
      const reach = { ...stick, x: stick.x + 12, y: stick.y - 100 };
      await send('touchStart', stick);
      await send('touchMove', reach);
      const state = await read();
      assert.ok(state.x > 0.09 && state.x < 0.15 && state.z === 0, label);
      await send('touchStart', reach, gas);
      assert.equal((await read()).z, -1, label);
      await send('touchEnd');
      await send('touchStart', brake);
      assert.equal((await read()).z, 1, label);
      await send('touchEnd');
      await send('touchStart', handbrake);
      assert.equal((await read()).handbrake, true, label);
      await send('touchEnd');
      assert.equal((await read()).handbrake, false, label);
      assert.equal((await read()).z, 0, label);
      count++;
    }
  }
  console.log(count + ' touch layouts passed');

  await page.setViewportSize({ width: 1072, height: 456 });
  await page.evaluate(async () => {
    const { setupSettings } = await import('./explorer-menu.js');
    window.settings = setupSettings(new URLSearchParams('hour=19.5&paused=1'), 20261201);
  });
  await page.locator('#menu > summary').tap();
  const slider = page.locator('#hour');
  assert.equal(await slider.inputValue(), '1170');
  assert.equal(await slider.getAttribute('aria-valuetext'), '19:30');
  await slider.press('Home');
  await slider.press('ArrowRight');
  assert.equal(await page.locator('#clock').innerText(), '00:05');
  const hour = await page.evaluate(() => {
    const url = new URL(location.href);
    window.settings.writeOptions(url);
    return Number(url.searchParams.get('hour'));
  });
  assert.ok(Math.abs(hour - 5 / 60) < 1e-10);
  await slider.press('End');
  assert.equal(await slider.getAttribute('aria-valuetext'), '23:55');
  await page.locator('#pause-clock').tap();
  assert.equal(await page.locator('#pause-clock').getAttribute('aria-pressed'), 'false');
  console.log('World clock controls passed');
} finally {
  await browser.close();
}
