// Serve web-root on localhost, then pass the WebGPU directory URL as argument.
import assert from 'node:assert/strict';
import { loadPlaywright } from './load-playwright.mjs';

const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=swiftshader', '--enable-features=Vulkan'] });
const library = new URL('worlds.html', process.argv[2] || 'http://127.0.0.1:8123/webgpu-version/').href;
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 800 } });
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  await page.goto(library);
  await page.click('#new');
  await page.fill('#name', 'Copper');
  await page.fill('#seed', '-41');
  await page.selectOption('#preset', 'Hostile Territory');
  await page.selectOption('[name=states]', '8');
  await page.waitForSelector('#preview rect');
  assert.equal(await page.locator('#preview rect').count(), 5);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375);
  await page.setViewportSize({ width: 960, height: 700 });
  await page.click('#save');
  await page.waitForURL(/index.html\?slot=/);
  const url = new URL(page.url());
  const key = 'slot-' + url.searchParams.get('slot');
  await page.waitForFunction(() => document.querySelector('#seed')?.disabled);
  assert.equal(await page.inputValue('#seed'), '-41');
  assert.equal(await page.inputValue('#relief'), 'dramatic');
  assert.match(await page.textContent('#library-link'), /Copper/);
  if (process.env.CHECK_GPU) {
    await page.waitForFunction(k => localStorage.getItem('mosaic.position.' + k) || !document.querySelector('#error').hidden, key, { timeout: 90000 });
    assert.ok(await page.isHidden('#error'), await page.textContent('#error-message'));
    const pos = await page.evaluate(k => JSON.parse(localStorage.getItem('mosaic.position.' + k)), key);
    assert.ok(pos.hour >= 18 && pos.hour < 20);
    assert.equal(pos.mode, 'walk');
    await page.evaluate(() => {
      document.querySelector('#pause-clock').click();
      const weather = document.querySelector('#weather');
      weather.value = 'overcast';
      weather.dispatchEvent(new Event('input'));
    });
    await page.reload();
    await page.waitForFunction(() => document.querySelector('#seed')?.disabled);
    assert.equal(await page.inputValue('#weather'), 'overcast');
    assert.equal(await page.getAttribute('#pause-clock', 'aria-pressed'), 'true');
  }
  await page.goto(library);
  await page.evaluate(k => localStorage.setItem('mosaic-map-visited-v1:' + k, '[3]'), key);
  const click = name => page.getByRole('button', { name, exact: true }).first().click();
  await click('Settings');
  assert.equal(await page.inputValue('[name=states]'), '8');
  assert.ok(await page.isDisabled('[name=relief]'));
  await page.selectOption('[name=states]', '3');
  await page.fill('#name', 'Dunes');
  await page.click('#save');
  await page.getByText('Dunes', { exact: true }).waitFor();
  await click('Duplicate');
  await page.getByText('Dunes (copy)', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('mosaic-map-visited-v1:slot-') && localStorage[k] === '[3]').length), 2);
  page.once('dialog', dialog => dialog.accept());
  await click('Delete');
  await page.getByText('Dunes (copy)', { exact: true }).waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(k => localStorage.getItem('mosaic-map-visited-v1:' + k), key), '[3]');
  const legacy = 'mosaic.expedition.v1.-41/dramatic/free';
  const history = JSON.stringify({ players: [], hour: 27, weather: 'clear' });
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [legacy, history]);
  await page.reload();
  await page.click('#legacy');
  await click('Free Roam · -41 · dramatic');
  await page.locator('article h2').filter({ hasText: 'Free Roam' }).waitFor();
  assert.equal(await page.evaluate(k => localStorage.getItem(k), legacy), history);
  const copy = await page.evaluate(() => Object.keys(localStorage).find(k => k.startsWith('mosaic.expedition.v1.slot-') && k.endsWith('/free')));
  assert.equal(await page.evaluate(k => localStorage.getItem(k), copy), history);
  assert.deepEqual(errors, []);
  console.log('World library checks passed');
} finally {
  await browser.close();
}
