// Load the game's current UI and import map so changes to its controls or cache tag apply here.
(async function loadExperiment() {
  const loading = document.querySelector('#loading');
  try {
    const game = new URL('../../index.html', location.href);
    const page = await fetch(game);
    if (!page.ok) throw new Error(`Game entry returned HTTP ${page.status}`);
    const source = new DOMParser().parseFromString(await page.text(), 'text/html');
    const main = new URL(source.querySelector('script[type="module"][src]').getAttribute('src'), game);
    document.documentElement.dataset.sharedModules = new URL('.', main).href;
    document.documentElement.dataset.sharedVersion = main.search;

    const map = JSON.parse(source.querySelector('script[type="importmap"]').textContent);
    const version = new URL(map.imports.three);
    Object.assign(map.imports, {
      'three/classic': version.href,
      three: './three-bridge.js?v=gpu-driven-1',
      'three/webgpu': new URL('three.webgpu.js', version).href,
      'three/tsl': new URL('three.tsl.js', version).href,
    });
    for (const [original, override] of [
      ['benchmark.js', 'benchmark.js'],
      ['surface.js', 'terrain-material.js'],
      ['water-material.js', 'water-material.js'],
      ['tree-impostors.js', 'tree-impostors.js'],
      ['vegetation.js', 'vegetation.js'],
    ]) {
      map.imports[new URL(original + main.search, main).href] = './' + override + '?v=gpu-driven-1';
    }
    // Lantern and the original vegetation share material helpers. Keep that cycle within the
    // original synchronous modules while the experimental wrapper selects its implementation.
    const vegetation = new URL('vegetation.js' + main.search, main);
    const originalVegetation = new URL(vegetation);
    originalVegetation.searchParams.set('original', '1');
    map.scopes ??= {};
    map.scopes[new URL('lantern.js' + main.search, main).href] = {
      [vegetation.href]: originalVegetation.href,
    };
    const imports = document.createElement('script');
    imports.type = 'importmap';
    imports.textContent = JSON.stringify(map);
    document.head.append(imports);

    const style = source.querySelector('link[rel="stylesheet"]');
    style.href = new URL(style.getAttribute('href'), game).href;
    document.head.append(style);
    const controls = document.querySelector('#renderer-controls').content;
    source.querySelector('#run-benchmark').before(controls);
    source.body.querySelectorAll('script, noscript').forEach(node => node.remove());
    document.body.replaceChildren(...source.body.children);

    const launch = document.createElement('script');
    launch.type = 'module';
    launch.src = './launch.js?v=gpu-driven-1';
    launch.onerror = () => {
      const error = document.querySelector('#error');
      error.textContent = 'The experiment could not load its game files.';
      error.hidden = false;
    };
    document.body.append(launch);
  } catch (error) {
    console.error(error);
    loading.textContent = 'The experiment could not load the game page.';
  }
})();
