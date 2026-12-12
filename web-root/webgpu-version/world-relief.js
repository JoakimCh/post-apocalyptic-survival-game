import { reliefSettingName, setReliefSetting } from '../shared/region-warp.js?v=roadside-28';

// A page and each worker have their own copy of the terrain generator. Set its
// relief once, before planning any world data. Changing relief reloads the page.
if (globalThis.location) setReliefSetting(new URLSearchParams(location.search).get('relief'));
export const relief = reliefSettingName();

export function worldWorker(path) {
  const url = new URL(path, import.meta.url);
  url.searchParams.set('relief', relief);
  return new Worker(url, { type: 'module' });
}
