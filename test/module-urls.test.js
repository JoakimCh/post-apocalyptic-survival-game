import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

// Browsers treat each distinct URL as a separate module, so a mixed cache tag loads a file twice.
test('every game module is imported under one shared cache tag', () => {
  const tags = new Set();
  const untagged = [];
  for (const file of readdirSync(new URL('../src/', import.meta.url)).filter(name => name.endsWith('.js'))) {
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
    for (const [, path, tag] of source.matchAll(/'\.\/([a-z-]+\.js)(?:\?v=([a-z0-9-]+))?'/g)) {
      if (tag) tags.add(tag);
      else untagged.push(`${file} → ${path}`);
    }
  }
  assert.deepEqual(untagged, []);
  assert.equal(tags.size, 1);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, new RegExp(`src/main\\.js\\?v=${[...tags][0]}"`));
});
