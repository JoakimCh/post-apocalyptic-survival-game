import assert from 'node:assert/strict';
import { loadPlaywright } from '../../tools/load-playwright.mjs';
import { blueprint } from '../../web-root/world-simulator/core/world.js';
import { siteOf } from '../../web-root/world-simulator/blueprint/community.js';
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const page = await browser.newPage({ hasTouch: true });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(6000);
  await page.goto((process.argv[2] ?? 'http://127.0.0.1:8123/world-simulator/') + '?small');
  await page.waitForSelector('#person');
  const { records } = blueprint(42);
  const selected = () => page.getAttribute('#inspect', 'data-id');
  const ids = (selector) => page.locator(selector).evaluateAll((nodes) => nodes.map((n) => n.dataset.id));
  const choose = async (id) => {
    await page.fill('#search', id);
    await page.click('#results button');
    assert.equal(await selected(), id);
  };
  // The farmer starts on the house entrance. Both should remain pickable.
  await page.tap('#person');
  await page.tap('#picker [data-id=home]');
  assert.equal(await selected(), 'home');
  assert.equal(await page.innerText('#present'), 'Ada Reed');
  await page.tap('.floor [data-id$="/bed"]');
  assert.equal(await selected(), records['resident:0'].bed);
  await page.click('#fit');
  await page.tap('#neighbors [data-id="resident:1"]');
  await page.tap('#picker [data-id="resident:1"]');
  assert.equal(await selected(), 'resident:1');
  assert.match(await page.innerText('.decision'), /Go to work/);
  await page.tap('.profile summary');
  await page.tap('.profile [data-id="resident:2"]');
  assert.equal(await selected(), 'resident:2');
  await page.tap('.profile summary');
  await page.tap('.profile [data-id="resident:1"]');
  assert.equal(await selected(), 'resident:1');
  await page.uncheck('#people');
  assert.equal(await page.isVisible('#person'), false);
  assert.equal(await page.isVisible('#neighbors [data-id="resident:1"]'), false);
  await page.check('#people');
  await page.click('#names [data-id=town]');
  assert.equal(await selected(), 'town');
  const visible = new Set(await ids('#atlas [data-id]'));
  for (const p of Object.values(records)) {
    if (siteOf(records, p) === p) assert.ok(visible.has(p.id), p.id);
  }
  // Every record can be found by type and reached through the corresponding site.
  const found = [];
  for (const kind of new Set(Object.values(records).map((r) => r.kind))) {
    await page.selectOption('#kind', kind);
    found.push(...(await ids('#results button')));
  }
  assert.deepEqual(found.sort(), Object.keys(records).sort());
  await page.selectOption('#kind', '');
  for (const id of visible) {
    if (id === 'resident:0') continue;
    await choose(id);
    const contents = await ids('#inspect [data-id]');
    for (const p of Object.values(records)) {
      if (p.id !== id && siteOf(records, p).id === id) assert.ok(contents.includes(p.id), p.id);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const service = Object.values(records).find((r) => r.name === 'Meal counter');
  await choose(service.id);
  await page.tap('.floor [data-id$="/box"]');
  const box = await selected();
  assert.equal(records[box].name, 'Supply crate');
  await choose(box);
  await page.click('#step');
  await page.waitForSelector('#log button');
  assert.equal(await selected(), box);
  await choose('home');
  assert.equal(await page.innerText('#present'), 'Nobody');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  for (const [seed, choice] of [
    ['7', 'Give urgent care'],
    ['2', 'Visit before work'],
  ]) {
    await page.fill('#seed', seed);
    await page.click('#create button');
    await page.waitForSelector('#inspect[data-id="resident:0"]');
    await choose('resident:1');
    assert.equal(await page.innerText('.decision strong'), choice);
    await page.tap('.profile summary');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  assert.deepEqual(errors, []);
  console.log(found.length, 'registry entries matched search, map and site layers.');
} finally {
  await browser.close();
}
