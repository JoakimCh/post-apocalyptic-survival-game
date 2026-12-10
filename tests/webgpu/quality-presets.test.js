import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DEFAULT_QUALITY, matchingQuality, QUALITY_PRESETS } from '../../web-root/webgpu-version/quality-presets.js';

const html = readFileSync(new URL('../../web-root/webgpu-version/index.html', import.meta.url), 'utf8');
// The values a control offers: a slider's data-metres stops or a menu's option values.
function choices(id) {
  const slider = html.match(new RegExp(`id="${id}"[^>]*?data-metres="([^"]+)"`, 's'));
  if (slider) return slider[1].split(' ');
  // A number field takes any whole value in its range.
  const field = html.match(new RegExp(`<input type="number" id="${id}" min="(\\d+)" max="(\\d+)"`));
  if (field) return { includes: value => Number(value) >= Number(field[1]) && Number(value) <= Number(field[2]) };
  const menu = html.match(new RegExp(`<select id="${id}"[^>]*>([\\s\\S]*?)</select>`));
  assert.ok(menu, `control ${id}`);
  return [...menu[1].matchAll(/value="([^"]+)"/g)].map(match => match[1]);
}

test('every quality preset sets values its controls offer, and each preset is recognised', () => {
  const names = Object.keys(QUALITY_PRESETS);
  assert.deepEqual(names, ['basic', 'simple', 'normal', 'better', 'best']);
  assert.ok(names.includes(DEFAULT_QUALITY));
  assert.deepEqual(choices('quality'), [...names, 'custom']);
  for (const [name, preset] of Object.entries(QUALITY_PRESETS)) {
    for (const [id, value] of Object.entries(preset)) assert.ok(choices(id).includes(value), `${name}: ${id}=${value}`);
    assert.equal(matchingQuality(id => preset[id]), name);
  }
  assert.equal(matchingQuality(id => (id === 'distance' ? '8192' : QUALITY_PRESETS.normal[id])), 'custom');
});
