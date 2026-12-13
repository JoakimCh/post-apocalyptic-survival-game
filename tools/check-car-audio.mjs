// Serve web-root on localhost and pass the WebGPU directory URL as argument.
import assert from 'node:assert/strict';
import { loadPlaywright } from './load-playwright.mjs';
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=swiftshader',
  '--enable-features=Vulkan', '--autoplay-policy=user-gesture-required'] });
try {
  const page = await browser.newPage({ viewport: { width: 720, height: 480 } });
  page.on('pageerror', e => console.error(e.message));
  await page.addInitScript(() => {
    // Tap the actual output of the context that starts the looping engine.
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop && this.buffer.duration === 1.2) window.engine = this.context;
      return start.apply(this, args);
    };
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (...args) {
      if (args[0] === this.context.destination) {
        this.context.meter = this.context.createAnalyser();
        connect.call(this, this.context.meter);
      }
      return connect.apply(this, args);
    };
    window.peak = () => {
      const meter = window.engine?.meter;
      if (!meter) return -1;
      const samples = new Float32Array(meter.fftSize);
      meter.getFloatTimeDomainData(samples);
      return Math.max(...samples);
    };
  });
  const url = new URL(process.argv[2] || 'http://127.0.0.1:8123/webgpu-version/');
  url.search = '?mode=walk&drive=0';
  await page.goto(url.href);
  await page.waitForFunction(() => document.querySelector('#drive-menu').textContent === 'Get out', null, { timeout: 90000 });
  assert.equal(await page.evaluate(() => window.peak()), -1);
  await page.keyboard.press('Shift');
  await page.waitForFunction(() => window.peak() > 0.005);
  console.log('First-entry engine peak', await page.evaluate(() => window.peak()));
  await page.keyboard.press('c');
  await page.waitForFunction(() => document.querySelector('#drive-menu').textContent !== 'Get out' && window.peak() < 0.0001);
  console.log('Muted on exit');

  // On a fresh document the entry key itself must unlock sound, even though
  // the driving state changes only when the next animation frame polls input.
  url.search = '?mode=walk&y=100';
  await page.goto(url.href);
  await page.waitForFunction(() => window.captureStartup?.world, null, { timeout: 90000 });
  await page.keyboard.press('c');
  await page.waitForFunction(() => document.querySelector('#drive-menu').textContent === 'Get out' && window.peak() > 0.005);
  console.log('Keyboard entry peak', await page.evaluate(() => window.peak()));
} finally { await browser.close(); }
