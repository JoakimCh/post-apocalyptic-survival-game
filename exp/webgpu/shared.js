const { sharedModules, sharedVersion } = document.documentElement.dataset;

export function sharedModule(name, original = false) {
  const url = new URL(name, sharedModules);
  url.search = sharedVersion;
  // Bypass the experiment's import map only when explicitly loading the original implementation.
  if (original) url.searchParams.set('original', '1');
  return import(url.href);
}
