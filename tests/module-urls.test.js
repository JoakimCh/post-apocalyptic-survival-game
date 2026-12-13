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

test('WebGPU and car lab entry points, workers and imports use consistent cache tags', () => {
  const read = path => readFileSync(new URL('../web-root/' + path, import.meta.url), 'utf8');
  const mainTag = dir => read(dir + '/index.html').match(/src="\.\/[\w-]+\.js\?v=([\w-]+)"/)[1];
  const shared = mainTag('original-version');
  for (const dir of ['webgpu-version', 'car-lab']) {
    const tag = mainTag(dir);
    const root = new URL('../web-root/' + dir, import.meta.url);
    for (const file of readdirSync(root).filter(name => name.endsWith('.js') || name.endsWith('.html'))) {
      const imports = /['"]((?:\.\/|\.\.\/(?:shared|original-version)\/)[\w-]+\.(?:js|css))(?:\?v=([\w-]+))?['"]/g;
      for (const [, path, version] of read(dir + '/' + file).matchAll(imports)) {
        assert.equal(version, path.startsWith('../') ? shared : tag, dir + '/' + file + ' → ' + path);
      }
    }
  }
});
