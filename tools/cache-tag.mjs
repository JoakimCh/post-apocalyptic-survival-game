// node tools/cache-tag.mjs webgpu-version native-103-cleanup
// Relative URLs are versioned by the target module's directory. Shared
// modules follow the original build even when imported by another game.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const [build, tag] = process.argv.slice(2);
const builds = ['webgpu-version', 'original-version', 'car-lab'];
if (!builds.includes(build) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tag ?? '')) {
  throw Error('Usage: node tools/cache-tag.mjs <webgpu-version|original-version|car-lab> <new-tag>');
}

const root = new URL('../web-root/', import.meta.url);
const urls = /(['"])((?:\.\/|\.\.\/(?:shared|original-version)\/)[\w-]+\.(?:js|css))(?:\?v=[\w-]+)?\1/g;
let changes = 0;
for (const dir of [...builds, 'shared']) {
  const folder = new URL(dir + '/', root);
  for (const name of readdirSync(folder)) {
    if (!name.endsWith('.js') && !name.endsWith('.html')) continue;
    const file = new URL(name, folder);
    const source = readFileSync(file, 'utf8');
    const next = source.replace(urls, (url, quote, path) => {
      const target = new URL(path, file).pathname.split('/').at(-2);
      const owner = target === 'shared' ? 'original-version' : target;
      return owner === build ? quote + path + '?v=' + tag + quote : url;
    });
    if (next === source) continue;
    writeFileSync(file, next);
    changes++;
  }
}
console.log(build, tag, changes, 'files updated');
