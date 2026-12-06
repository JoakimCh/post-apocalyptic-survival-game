import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

// Browsers treat each distinct URL as a separate module, so a mixed cache tag loads a file twice.
test('every game module is imported under one shared cache tag', () => {
  const tags = new Set();
  const untagged = [];
  for (const directory of ['original-version', 'shared']) {
    const root = new URL(`../web-root/${directory}/`, import.meta.url);
    for (const file of readdirSync(root).filter(name => name.endsWith('.js'))) {
      const source = readFileSync(new URL(file, root), 'utf8');
      for (const [, path, tag] of source.matchAll(/'((?:\.\/|\.\.\/(?:shared|original-version)\/)[a-z-]+\.js)(?:\?v=([a-z0-9-]+))?'/g)) {
        if (tag) tags.add(tag);
        else untagged.push(`${directory}/${file} → ${path}`);
      }
    }
  }
  assert.deepEqual(untagged, []);
  assert.equal(tags.size, 1);
  const html = readFileSync(new URL('../web-root/original-version/index.html', import.meta.url), 'utf8');
  assert.match(html, new RegExp(`[.]\\/main\\.js\\?v=${[...tags][0]}"`));
});
