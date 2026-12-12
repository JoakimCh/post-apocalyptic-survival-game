#!/usr/bin/env node
// Screenshots and benchmark suites across builds, in one run.
//
//   node tools/capture.mjs [--builds working,main,<git ref>...] [--views shop,street-west|all]
//     [--out captures/<time>] [--wait 20] [--size 1072x456] [--suite still,city-street]
//     [--device headless|tablet|brave] [--cdp 9224] [--profile] [--cpu-profile 10] [--ui] [--cast]
//   --views none --suite still --sweep 'scale=0.825,surface=sketch': vary one setting at a time.
//   --profile: frame trace in suites. --cpu-profile: after each view settles, record the main
//   thread with the browser's CPU profiler for that many seconds (tools/cpu-profile.mjs): a
//   .cpuprofile per view for DevTools, and time by area, file and function in the log and
//   capture.json. --ui: keep menus and HUD in shots. --cast: keep the original's survivor and dog.
//   --traveler character|paint|coat opens the native 3D preview in headless shots.
//   --touch emulates a touchscreen headlessly. Pair with --ui for the tablet overlay.
//   --no-shots: numbers only (HUD line, settle time, errors), no screenshots or grid.
//   Native views that differ only in pose (x, y, z, yaw, pitch, hour) share one page load: the
//   camera moves between them (window.captureMove), as a jump in the game would. --reload
//   loads every view afresh instead.
//
// Three targets, same views and output:
// - headless (default, the cloud workspace): Chromium with SwiftShader. Good for looks, not
//   for speed: its frame rates only show that a run completed.
// - tablet (a PC with ADB): drives the tablet's own Chrome over the DevTools protocol, so
//   shots and suites come from the real GPU. The script forwards the ports itself; the
//   tablet needs USB debugging on and Chrome open.
// - brave (the PC itself): drives a desktop browser started with a debugging port (--cdp,
//   default 9224), for the PC's own GPU.
//
// Each build is a git ref checked out into a temporary worktree (`working` is this checkout,
// uncommitted changes included) and served on its own port. Every view is opened with a fresh
// navigation in every build, so the shots match pose for pose. The run writes one PNG per
// build and view, a grid with one column per build (grid.png), and capture.json with each
// shot's HUD line and any console errors. With --suite, each build also runs that benchmark
// suite (benchmark-suite.js) in one page load and capture.json holds its summary.
//
// Views are named in tools/capture-views.json; `--views` may also take raw queries
// ("name=seed=...&x=..."). Headless Chromium renders WebGPU through SwiftShader: use the
// frame rates only to see that a run completed, never as performance numbers.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { summarizeCase } from '../web-root/webgpu-version/benchmark-suite.js';
import { loadPlaywright } from './load-playwright.mjs';
import { existsSync, mkdirSync, readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatSummary, recordProfile, summarizeProfile } from './cpu-profile.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = parseArgs(process.argv.slice(2));
const builds = (args.builds ?? 'working').split(',');
const size = (args.size ?? '1072x456').split('x').map(Number);
const waitSeconds = Number(args.wait ?? 20);
const out = resolve(args.out ?? join('captures', new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)));
const presets = JSON.parse(readFileSync(join(repo, 'tools/capture-views.json'), 'utf8'));
const views = args.views === 'none' ? [] : selectViews(args.views ?? 'all');
const suite = args.suite;
if (args.sweep && suite !== 'still') throw Error('--sweep requires --suite still');
if (!views.length && !suite) throw Error('--views none requires a suite');
// Seconds of CPU profile per view; the flag alone means 10.
const cpuSeconds = args['cpu-profile'] ? (args['cpu-profile'] === '1' ? 10 : Number(args['cpu-profile'])) : 0;
const tablet = args.device === 'tablet';
// A browser of the PC's own, started with a debugging port (see docs/capture-and-benchmark.md).
const brave = args.device === 'brave';
// Both drive a real browser over the DevTools protocol; only the tablet needs ADB.
const remote = tablet || brave;
const DEVTOOLS_PORT = brave ? Number(args.cdp ?? 9224) : 9222;
const adb = (...list) => execFileSync('adb', list, { encoding: 'utf8' });
let remoteBrowser = null;
// The tablet turns its screen off and locks after a few idle minutes (DevTools use does not
// count as use), and Chrome then stops drawing the hidden page. Wake and unlock it (no PIN)
// before each page and every 30 s while the tool runs.
const wakeTablet = () => {
  try {
    adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP');
    adb('shell', 'wm', 'dismiss-keyguard');
  } catch (error) {
    console.log(`Could not wake the tablet: ${error.message.split('\n')[0]}`);
  }
};
let tabletAwake = null;
if (tablet) {
  wakeTablet();
  tabletAwake = setInterval(wakeTablet, 30_000);
  tabletAwake.unref();
}
// A connected browser's page must be on screen to draw; stop early with a reason if it is not.
async function ensureVisible(page) {
  if (!remote) return;
  for (let tries = 0; tries < 5; tries++) {
    if (await page.evaluate(() => document.visibilityState === 'visible')) return;
    if (tablet) wakeTablet();
    await page.bringToFront();
    await page.waitForTimeout(2000);
  }
  throw Object.assign(new Error('the page stays hidden (screen locked or Chrome not in front), so it cannot draw; stopping'), { fatal: true });
}

function parseArgs(list) {
  const parsed = {};
  for (let i = 0; i < list.length; i++) {
    if (!list[i].startsWith('--')) throw new Error(`Unexpected argument ${list[i]}`);
    parsed[list[i].slice(2)] = list[i + 1]?.startsWith('--') || list[i + 1] === undefined ? '1' : list[++i];
  }
  return parsed;
}

function selectViews(choice) {
  const names = choice === 'all' ? Object.keys(presets.views) : choice.split(',');
  return names.map(entry => {
    const split = entry.indexOf('=');
    // `name=query` is a raw view; anything else names a preset.
    if (split > 0 && entry.slice(split + 1).includes('=')) return { name: entry.slice(0, split), ...presetFields(entry.slice(split + 1)) };
    const preset = presets.views[entry];
    if (!preset) throw new Error(`Unknown view ${entry}. Known: ${Object.keys(presets.views).join(', ')}`);
    return { name: entry, ...preset };
  });
}

// A raw query opens the native build; `page:query` (original-version:, car-lab:) another page.
function presetFields(query) {
  const page = query.match(/^([\w-]+):(.*)$/);
  return page ? { page: page[1], query: page[2] } : { page: 'webgpu-version', query };
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.css': 'text/css', '.png': 'image/png', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };

// A static server for one build's web-root.
function serve(root) {
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    let file = normalize(join(root, path));
    if (!file.startsWith(root)) { response.writeHead(403).end(); return; }
    if (path.endsWith('/')) file = join(file, 'index.html');
    try {
      const body = readFileSync(file);
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise(done => server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    // The tablet reaches the PC's server through the USB link.
    if (tablet) adb('reverse', `tcp:${port}`, `tcp:${port}`);
    done({ server, port });
  }));
}

// A worktree per git ref; `working` is this checkout.
function checkout(build) {
  if (build === 'working') return { root: repo, label: 'working tree', cleanup() {} };
  // A branch name means the remote's copy, which a local branch may lag behind.
  const resolve = ref => execFileSync('git', ['-C', repo, 'rev-parse', '--short', '--verify', '--quiet', `${ref}^{commit}`],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  let sha;
  try { sha = resolve(`origin/${build}`); } catch { sha = resolve(build); }
  // Concurrent comparisons may use the same revision. Each owns just
  // its own worktree, including when another invocation uses --keep.
  const folder = join(repo, 'captures', '.worktrees');
  mkdirSync(folder, { recursive: true });
  const root = mkdtempSync(join(folder, sha + '-'));
  execFileSync('git', ['-C', repo, 'worktree', 'add', '--detach', root, sha], { stdio: 'ignore' });
  if (args.keep === '1') console.log(`Keeping ${root}`);
  return {
    root, label: `${build} (${sha})`,
    cleanup() { execFileSync('git', ['-C', repo, 'worktree', 'remove', '--force', root], { stdio: 'ignore' }); },
  };
}

// The original build loads Three.js and Rapier from a CDN; serve them from node_modules so a
// capture works offline and behind a proxy.
async function routeLibraries(page) {
  await page.route(/cdn\.jsdelivr\.net\/npm\//, async route => {
    const match = route.request().url().match(/npm\/(@?[^@]+)@[^/]+\/(.*)$/);
    const file = match && join(repo, 'node_modules', match[1], match[2]);
    if (!file || !existsSync(file)) { await route.fulfill({ status: 404 }); return; }
    await route.fulfill({ body: readFileSync(file), contentType: TYPES[extname(file)] ?? 'text/javascript',
      headers: { 'access-control-allow-origin': '*' } });
  });
}

// A fresh browser per page: a long-lived headless browser loses its WebGPU adapter after a
// few pages, and the original build's WebGL wants its own GPU flags.
async function launch(view) {
  if (remote) {
    if (!remoteBrowser) {
      if (tablet) adb('forward', `tcp:${DEVTOOLS_PORT}`, 'localabstract:chrome_devtools_remote');
      remoteBrowser = await chromium.connectOverCDP(`http://127.0.0.1:${DEVTOOLS_PORT}`);
      // Other tabs cost time on the device (Joakim's rule: close them before testing). A blank
      // tab stays so the browser keeps a window.
      const [context] = remoteBrowser.contexts();
      const others = context.pages();
      if (tablet) await context.newPage();
      for (const other of others) await other.close().catch(() => {});
      if (others.length) console.log(`Closed ${others.length} other tab${others.length > 1 ? 's' : ''}`);
    }
    return remoteBrowser;
  }
  return chromium.launch({ args: view?.page !== 'webgpu-version'
    ? ['--use-angle=swiftshader', '--ignore-gpu-blocklist']
    : ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] });
}

async function openPage(port, view, errors) {
  const browser = await launch(view);
  // The tablet keeps its own screen size and presents normally; headless needs the readback.
  const page = remote ? await browser.contexts()[0].newPage()
    : await browser.newPage({ hasTouch: args.touch === '1', viewport: { width: size[0], height: size[1] } });
  // A desktop window takes the requested size, so its shots line up with the others.
  if (brave) await page.setViewportSize({ width: size[0], height: size[1] });
  // A view's `storage` entries go into localStorage before the page loads (settings the
  // original keeps only there, such as its foliage).
  if (view.storage) await page.addInitScript(entries => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, view.storage);
  if (!remote) {
    await page.addInitScript({ path: join(repo, 'tools/webgpu-readback.js') });
    await routeLibraries(page);
  }
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const where = message.location()?.url ?? '';
    if (!`${message.text()} ${where}`.includes('favicon')) errors.push(`${message.text().slice(0, 300)}${where ? ` (${where})` : ''}`);
  });
  // The GPU fence paces frames so the headless readback can complete (webgpu-readback.js).
  // The original draws the survivor and his dog in front of the camera; `cast=0` leaves them out
  // unless --cast asks for them.
  // --set overrides query keys of the native build's views and suites, e.g. --set distance=3072&objects=512.
  // Native views hold their hour: the game clock otherwise runs (a minute of waiting is an hour).
  const native = view.page === 'webgpu-version' ? withSettings(/(^|&)paused=/.test(view.query) ? view.query : `${view.query}&paused=1`) : view.query;
  const query = view.page === 'webgpu-version' && !remote ? `${native}&gpuFence=on`
    : view.page === 'original-version' && args.cast !== '1' ? `${view.query}&cast=0` : native;
  // Workers and streaming keep the network busy, so do not wait for `load`.
  if (!remote) page.once('close', () => browser.close());
  try {
    if (tablet) wakeTablet();
    await page.goto(`http://127.0.0.1:${port}/${view.page}/?${query}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await ensureVisible(page);
    // On a device someone may be watching: say what is running (screenshots hide it with the UI).
    if (remote) await page.evaluate(name => {
      const label = document.createElement('div');
      label.textContent = name;
      label.dataset.captureLabel = '';
      label.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;padding:4px 8px;border-radius:4px;'
        + 'background:rgba(0,0,0,0.6);color:#fff;font:13px sans-serif;pointer-events:none';
      document.body.append(label);
    }, view.suite ? `Benchmark: ${view.suite}` : `Capture: ${view.name}`).catch(() => {});
  } catch (error) {
    if (remote) await page.close(); else await browser.close();
    throw error;
  }
  return page;
}

const hudLine = page => page.evaluate(() => document.getElementById('hud')?.textContent ?? '');

// Wait until the native HUD stops reporting loading or refinement, or until --wait.
// Returns the seconds the native view took to settle, or null if it had not by then.
async function settle(page, view) {
  const started = Date.now();
  const deadline = started + waitSeconds * 1000;
  await page.waitForTimeout(3000);
  if (view.page !== 'webgpu-version') {
    await page.waitForTimeout(Math.max(0, deadline - Date.now()));
    return null;
  }
  while (Date.now() < deadline) {
    await ensureVisible(page);
    const hud = await hudLine(page);
    if (hud.includes('FPS') && !/loading|refining|paused/.test(hud)) return (Date.now() - started) / 1000;
    await page.waitForTimeout(1000);
  }
  return null;
}

async function shoot(page, view, file) {
  if (view.page === 'webgpu-version' && !remote) {
    const data = await Promise.race([page.evaluate(() => window.captureFrame()),
      new Promise(done => setTimeout(() => done('error:no frame within 20 s'), 20000))]);
    if (data.startsWith('error')) throw new Error(data);
    if (args.ui === '1' || args.traveler) {
      // The GPU renders offscreen here. Put the readback beneath the live HUD.
      await page.evaluate(async src => {
        const image = new Image();
        image.src = src;
        await image.decode();
        document.getElementById('world').style.background = 'url(' + src + ') center / 100% 100%';
      }, data);
      if (args.traveler) {
        // Headless WebGPU redirects both canvases to offscreen textures.
        // Focus selects a preview without modifying the saved outfit.
        await page.evaluate(async subject => {
          const menu = document.getElementById('menu');
          menu.open = true;
          document.getElementById('traveler-tab').click();
          const shot = window.captureFrame('turntable');
          document.getElementById('party-' + subject).focus();
          const src = await Promise.race([shot, new Promise(resolve => setTimeout(() => resolve('error:preview timed out'), 10000))]);
          if (src.startsWith('error')) throw new Error(src);
          document.getElementById('turntable').style.background = 'url(' + src + ') center / 100% 100%';
        }, args.traveler);
      }
      await page.screenshot({ path: file });
    } else writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
  } else {
    // Only the picture: menus, buttons and the HUD stay out unless --ui asks for them.
    // The game's view is the largest canvas; the minimap is a canvas too.
    if (args.ui !== '1') {
      await page.evaluate(() => {
        const view = [...document.querySelectorAll('canvas')].reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a));
        view.dataset.captureView = '';
      });
      await page.addStyleTag({ content: '* { visibility: hidden !important; } [data-capture-view] { visibility: visible !important; }' });
    }
    await page.screenshot({ path: file });
  }
}

// Views that may share a page: native ones without a CPU profile, keyed by their query without
// the pose; null for views that need their own page load.
const POSE_KEYS = ['x', 'y', 'z', 'yaw', 'pitch', 'hour'];
function shareKey(view) {
  if (view.page !== 'webgpu-version' || args.reload === '1' || cpuSeconds || view.storage) return null;
  const params = new URLSearchParams(withSettings(view.query));
  for (const key of POSE_KEYS) params.delete(key);
  params.sort();
  return params.toString();
}
function poseOf(view) {
  const params = new URLSearchParams(view.query);
  return Object.fromEntries(POSE_KEYS.filter(key => params.has(key)).map(key => [key, Number(params.get(key))]));
}

function withSettings(query) {
  if (!args.set) return query;
  const params = new URLSearchParams(query);
  for (const [key, value] of new URLSearchParams(args.set)) params.set(key, value);
  return params.toString();
}

async function runSuite(port) {
  const errors = [];
  const view = { name: 'suite', suite, page: 'webgpu-version', query: `${presets.suiteView}&suite=${suite}${args.profile === '1' ? '&profileFrames=1' : ''}` };
  const page = await openPage(port, view, errors);
  // About 1.5 minutes a case at most; a build without suites never opens the dialog.
  const started = Date.now();
  const deadline = started + suite.split(',').length * 90_000 + 60_000;
  let result = null;
  while (!result && Date.now() < deadline) {
    await page.waitForTimeout(5000);
    await ensureVisible(page);
    result = await page.evaluate(() => window.benchmarkSuiteResult ?? null);
    if (!result && Date.now() - started > 45_000
      && !(await page.evaluate(() => (document.querySelector('#result') ?? document.querySelector('dialog'))?.open))) break;
  }
  if (result && args.sweep) {
    console.log('Baseline', result.summary[0].fps, 'FPS, GPU', result.summary[0].gpuPassMedianMs, 'ms');
    for (const variant of [...args.sweep.split(','), 'baseline']) {
      await ensureVisible(page);
      const previous = await page.evaluate(variant => {
        document.getElementById('close').click();
        const previous = {};
        for (const [id, value] of new URLSearchParams(variant === 'baseline' ? '' : variant)) {
          const control = document.getElementById(id);
          if (!control?.closest('#graphics-panel') || !control.matches('select, input[type=range]')
              || ['quality', 'water'].includes(id) || Object.hasOwn(previous, id)) {
            throw Error('Expected a unique live graphics setting: ' + id);
          }
          const stops = control.dataset.metres ?? control.dataset.stops;
          if (stops && !stops.split(' ').includes(value)) throw Error('Invalid ' + id + '=' + value);
          previous[id] = control.value;
          control.value = stops ? stops.split(' ').indexOf(value) : value;
          if ((stops ? stops.split(' ')[control.value] : control.value) !== value) throw Error('Invalid ' + id + '=' + value);
          control.dispatchEvent(new Event(control.tagName === 'SELECT' ? 'input' : 'change'));
        }
        document.getElementById('still').click();
        return previous;
      }, variant);
      await page.waitForFunction(() => !document.getElementById('report').hidden, null, { timeout: 90000 });
      const report = JSON.parse(await page.locator('#report').inputValue());
      const line = summarizeCase(variant, report);
      console.log(variant, line.fps, 'FPS, GPU', line.gpuPassMedianMs, 'ms');
      result.suite.push(variant);
      result.reports.push({ case: variant, report });
      result.summary.push(line);
      await page.evaluate(previous => {
        for (const [id, value] of Object.entries(previous)) {
          const control = document.getElementById(id);
          control.value = value;
          control.dispatchEvent(new Event(control.tagName === 'SELECT' ? 'input' : 'change'));
        }
      }, previous);
    }
  }
  await page.close();
  return { summary: result?.summary ?? 'no suite (older build or stopped)', reports: result?.reports, errors };
}

// One column per build, one row per view, drawn on a canvas in the browser.
async function grid(rows, columns) {
  // A connected browser draws it itself, so the PC modes need no downloaded browser.
  const browser = remote ? null : await chromium.launch();
  const page = remote ? await remoteBrowser.contexts()[0].newPage() : await browser.newPage();
  const images = rows.map(row => row.map(file => file && `data:image/png;base64,${readFileSync(file).toString('base64')}`));
  const png = await page.evaluate(async ({ images, columns, rowNames, size }) => {
    const width = Math.round(size[0] / 2);
    const height = Math.round(size[1] / 2);
    const canvas = document.createElement('canvas');
    canvas.width = columns.length * (width + 4) + 120;
    canvas.height = 24 + images.length * (height + 4);
    const draw = canvas.getContext('2d');
    draw.fillStyle = '#fff';
    draw.fillRect(0, 0, canvas.width, canvas.height);
    draw.fillStyle = '#000';
    draw.font = '13px sans-serif';
    columns.forEach((label, j) => draw.fillText(label, 120 + j * (width + 4) + 4, 16));
    for (const [i, row] of images.entries()) {
      draw.fillText(rowNames[i], 4, 24 + i * (height + 4) + height / 2);
      for (const [j, source] of row.entries()) {
        if (!source) continue;
        const image = new Image();
        image.src = source;
        await image.decode();
        draw.drawImage(image, 120 + j * (width + 4), 24 + i * (height + 4), width, height);
      }
    }
    return canvas.toDataURL('image/png');
  }, { images, columns, rowNames: views.map(view => view.name), size });
  await page.close();
  await browser?.close();
  return Buffer.from(png.split(',')[1], 'base64');
}

const { chromium } = await loadPlaywright();
mkdirSync(out, { recursive: true });
const report = { builds: [], views: views.map(view => view.name), size, shots: [] };
const files = views.map(() => []);
try {
  for (const [column, build] of builds.entries()) {
    const tree = checkout(build);
    const { server, port } = await serve(join(tree.root, 'web-root'));
    report.builds.push(tree.label);
    // The page kept open for the next view that differs from it only in pose.
    let live = null;
    const closeLive = async () => {
      await live?.page.close().catch(() => {});
      live = null;
    };
    try {
      for (const [row, view] of views.entries()) {
        const file = join(out, `${build.replace(/[^\w.-]/g, '_')}-${view.name}.png`);
        let page;
        let errors = [];
        let hud = '';
        let cpu = null;
        let settled = null;
        let moved = false;
        try {
          const key = shareKey(view);
          if (key && live?.key === key && await live.page.evaluate(() => typeof window.captureMove === 'function')) {
            ({ page, errors } = live);
            errors.length = 0;
            moved = true;
            await page.evaluate(pose => window.captureMove(pose), poseOf(view));
            if (remote) await page.evaluate(name => {
              const label = document.querySelector('[data-capture-label]');
              if (label) label.textContent = name;
            }, `Capture: ${view.name}`);
          } else {
            await closeLive();
            page = await openPage(port, view, errors);
            if (key) live = { key, page, errors };
          }
          settled = await settle(page, view);
          if (cpuSeconds) {
            const profile = await recordProfile(page, cpuSeconds);
            const base = file.replace(/\.png$/, '');
            writeFileSync(`${base}.cpuprofile`, JSON.stringify(profile));
            cpu = summarizeProfile(profile);
            writeFileSync(`${base}-profile.txt`, formatSummary(cpu) + '\n');
          }
          hud = await hudLine(page);
          if (args['no-shots'] !== '1') {
            await shoot(page, view, file);
            files[row][column] = file;
          }
        } catch (error) {
          if (error.fatal) throw error;
          errors.push(error.message);
        }
        report.shots.push({ build: tree.label, view: view.name, file, hud, settled, errors, ...(cpu && { cpu }) });
        // The HUD line when there is one; errors are counted here and listed in capture.json.
        const problems = errors.length ? `${errors.length} error${errors.length > 1 ? 's' : ''}: ${errors[0]}` : '';
        const timeline = view.page === 'webgpu-version' ? await page?.evaluate(() => window.captureTimeline).catch(() => null) : null;
        // On a fresh page: when the modules, renderer, railway plan and world were ready.
        const startup = view.page === 'webgpu-version' && !moved ? await page?.evaluate(() => window.captureStartup).catch(() => null) : null;
        const steps = startup ? `; page: modules ${startup.modules?.toFixed(1)}, renderer ${startup.renderer?.toFixed(1)}, railway ${startup.railway?.toFixed(1)}, world ${startup.world?.toFixed(1) ?? '-'} s` : '';
        const stages = timeline ? ` (covered ${timeline.covered?.toFixed(0) ?? '-'}, refined ${timeline.refined?.toFixed(0) ?? '-'}, horizon ${timeline.horizon?.toFixed(0) ?? '-'} s; up to ${timeline.peakRefinements} queued; ${timeline.tiles ?? 0} tiles, ${timeline.meanBuild ?? '-'} ms build, ${timeline.meanRoundTrip ?? '-'} ms round trip each${steps})` : '';
        const settling = view.page !== 'webgpu-version' ? '' : (settled === null ? `not settled in ${waitSeconds} s` : `settled in ${settled.toFixed(0)} s`) + stages;
        console.log(`${tree.label} · ${view.name}: ${[hud, settling, problems].filter(Boolean).join(' · ') || 'ok'}`);
        if (cpu) console.log(formatSummary(cpu));
        if (page !== live?.page) await page?.close();
      }
      await closeLive();
      if (suite) {
        const result = await runSuite(port);
        (report.suites ??= []).push({ build: tree.label, ...result });
        for (const line of Array.isArray(result.summary) ? result.summary : [{ case: result.summary }]) {
          console.log(line.failed || !line.fps ? `${tree.label} · ${line.case}${line.failed ? ': did not finish' : ''}`
            : `${tree.label} · ${line.case}: ${line.fps} FPS, p95 ${line.p95Ms} / p99 ${line.p99Ms} / worst ${line.worstMs} ms, `
              + `${line.peakProps} props${line.gpuPassMedianMs != null ? `, GPU ${line.gpuPassMedianMs} ms` : ''}`
              + (line.slowFrames != null ? `\n  ${line.slowFrames} slow frames, ${line.longTasks} long tasks; worst ${line.worstSlowFrame ?? '-'}` : ''));
        }
      }
    } finally {
      if (tablet) adb('reverse', '--remove', `tcp:${port}`);
      server.close();
      if (args.keep !== '1') tree.cleanup();
    }
  }
  writeFileSync(join(out, 'capture.json'), JSON.stringify(report, null, 2));
  if (!views.length || args['no-shots'] === '1') console.log(`Wrote ${out}/capture.json`);
  else try {
    writeFileSync(join(out, 'grid.png'), await grid(files, report.builds));
    console.log(`Wrote ${out}/grid.png and capture.json`);
  } catch (error) {
    console.log(`Wrote ${out}/capture.json; no grid: ${error.message.split('\n')[0]}`);
  }
} finally {
  clearInterval(tabletAwake);
  if (remoteBrowser) {
    await remoteBrowser.close();
    if (tablet) adb('forward', '--remove', `tcp:${DEVTOOLS_PORT}`);
  }
}
