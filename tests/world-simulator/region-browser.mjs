import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadPlaywright } from '../../tools/load-playwright.mjs';
import { region } from '../../web-root/world-simulator/blueprint/region.js';
import { restore } from '../../web-root/world-simulator/core/archive.js';
import { createWorld, advance, toggleRoad } from '../../web-root/world-simulator/core/world.js';

const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  for (const viewport of [
    { width: 1072, height: 456 },
    { width: 390, height: 844 },
  ]) {
    const page = await browser.newPage({ hasTouch: true, viewport });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    await page.goto(process.argv[2] ?? 'http://127.0.0.1:8123/world-simulator/');
    const click = (selector) => page.click(selector);
    const pick = (id) => click('#inspect [data-id="' + id + '"]');
    const find = async (id) => {
      await page.fill('#search', id);
      await click('#results [data-id="' + id + '"]');
    };
    const wait = (id) => page.waitForSelector('#inspect[data-id="' + id + '"]');
    await page.waitForSelector('#creator[open]');
    const seed = 20261201;
    await page.selectOption('#study', 'frontier');
    assert.equal(await page.inputValue('[name=states]'), '12');
    assert.match(await page.innerText('#question'), /Iron Springs/);
    await page.selectOption('#study', 'commute');
    assert.equal(await page.inputValue('[name=underground]'), 'Standard');
    await click('#randomize');
    assert.equal(await page.inputValue('#study'), '');
    await page.fill('[name=seed]', String(seed));
    await page.selectOption('[name=size]', 'Custom');
    await page.fill('[name=states]', '0');
    assert.ok(await page.isDisabled('#launch'));
    await page.fill('[name=states]', '2');
    assert.equal(await page.locator('#preview .stateNames g').count(), 2);
    await page.selectOption('[name=size]', 'Classic');
    const expected = region(seed, { roads: 'Connected' });
    assert.equal(await page.locator('#summary strong').last().innerText(), String(expected.population));
    assert.ok(
      await page.evaluate(
        () =>
          document.querySelector('#creator').scrollWidth <= document.querySelector('#creator').clientWidth,
      ),
    );
    await page.selectOption('[name=underground]', 'Off');
    assert.equal(await page.locator('#preview [data-id$=":vault"]').count(), 0);
    await page.selectOption('[name=underground]', 'Standard');
    assert.equal(await page.locator('#preview .overviewPlot').count(), expected.features.length);
    await page.selectOption('[name=vaultLife]', 'Traders');
    await click('#variants summary');
    assert.match(await page.innerText('#profiles'), /Traders/);
    await page.selectOption('[name=vaultLife]', 'Mixed');
    await click('#launch');
    await wait('world');
    assert.equal(await page.innerText('#count'), String(expected.population));
    const state = expected.states[0],
      city = expected.towns[0];
    const vault = expected.features.find((s) => s.kind === 'vault');
    const mine = expected.features.find((s) => s.kind === 'mine');
    await pick(mine.id);
    await wait(mine.id);
    assert.match(await page.innerText('#inspect'), /Mine survey/);
    await pick(mine.id + '/gallery');
    await wait(mine.id + '/gallery');
    assert.ok((await page.innerText('#inspect')).includes(mine.profile.levels[0].species));
    const camp = expected.features.find((s) => s.kind === 'raider');
    await find(camp.id);
    assert.ok((await page.innerText('#inspect')).includes(camp.profile.type));
    await find(vault.id);
    await wait(vault.id);
    assert.ok((await page.innerText('#inspect')).includes(vault.profile.type));
    await pick(vault.id + '/water');
    await wait(vault.id + '/water');
    assert.match(await page.innerText('#inspect'), /Generator room/);
    await page.waitForSelector('#captions circle[data-id$="/water"]');
    const pump = expected.features.find((s) => s.kind === 'fuel');
    await find(pump.id);
    const before = await page.getAttribute('#atlas', 'viewBox');
    await click('#traceRoute');
    assert.notEqual(await page.getAttribute('#atlas', 'viewBox'), before);
    await page.waitForSelector('#atlas .trace');
    await pick(pump.source);
    await wait(pump.source);
    const field = expected.features.find((s) => s.id === pump.source).source;
    await pick(field);
    await wait(field);
    assert.match(await page.innerText('#inspect'), /Oil pumpjack/);
    await click('#crumbs [data-id="world"]');
    await wait('world');
    await pick(state.id);
    await wait(state.id);
    await pick(city.id);
    await wait(city.id);
    await page.waitForSelector('#local [data-id]');
    const id = city.id + ':resident:' + (city.population - 1);
    await pick(id);
    await wait(id);
    await click('#task button[data-id*=":lot"]');
    await page.waitForSelector('#inspect .floor');
    await click('#inspect .floor [data-id$="/stove"]');
    assert.equal(await page.innerText('#inspect h2'), 'Stove');
    const road = expected.roads.find((r) => r.ends.includes(city.id) && r.ends.includes(city.employer));
    await find(road.id);
    await click('#roadAction');
    await page.getByText('Experiment · Reopen road').waitFor();
    await find(id);
    await click('#follow');
    await page.fill('#target', '08:00');
    await click('#until button');
    await page.waitForFunction(() => document.querySelector('#clock').textContent.endsWith('08:00:00'));
    assert.match(await page.innerText('#task'), /Walking/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await click('#saves');
    await page.fill('#name', 'Detour');
    await click('#save button');
    await page.waitForSelector('#slots section');
    const download = page.waitForEvent('download');
    await click('#export');
    const archive = JSON.parse(await readFile(await (await download).path(), 'utf8'));
    const w = createWorld(seed, { roads: 'Connected' });
    toggleRoad(w, road.id);
    advance(w, 8 * 3600);
    assert.deepEqual(restore(archive), w);
    await click('#close');
    await click('#newWorld');
    await page.selectOption('#study', 'contact');
    await click('#launch');
    await wait('world');
    await find(vault.id);
    assert.match(await page.innerText('#inspect'), /Traders/);
    await click('#newWorld');
    await page.selectOption('[name=size]', 'Compact');
    await click('#launch');
    await wait('world');
    await page.waitForFunction(() => document.querySelectorAll('#atlas .stateNames g').length === 3);
    await page.reload();
    await click('#openSlots');
    await page.locator('#slots button').getByText('Open', { exact: true }).click();
    await wait('world');
    assert.equal(await page.innerText('#clock'), 'Day 1 · 08:00:00');
    await find(road.id);
    assert.match(await page.innerText('#inspect'), /Closed/);
    assert.deepEqual(errors, []);
    console.log('Creation, directory, commute, closure and restore passed', viewport);
    await page.close();
  }
} finally {
  await browser.close();
}
