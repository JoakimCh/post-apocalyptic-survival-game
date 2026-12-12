import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

// Playwright is not a dependency of the game; use a local install if there is one, else the
// global one (npm root -g).
export async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    try {
      const root = execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim();
      return createRequire(join(root, 'noop.js'))('playwright');
    } catch {
      for (const root of ['/opt/node-tools/node_modules']) {
        if (existsSync(join(root, 'playwright'))) return createRequire(join(root, 'noop.js'))('playwright');
      }
      throw new Error('Playwright not found. Install it with `npm i -g playwright` (or `npx playwright install chromium`).');
    }
  }
}
