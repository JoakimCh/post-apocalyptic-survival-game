import { archiveFile, readArchive } from './world-archive.js?v=native-112-handling';
import { catalog, displayValue, parseSeed, presets, presetValues, randomSeed, reviewKeys, statusLabels } from './world-settings.js?v=native-112-handling';
import { addWorld, backupWorld, captureWorld, deleteWorld, editWorld, getWorld, legacySlots, listWorlds, playPath, readSettings, settingsFile, soloDay } from './world-library.js?v=native-112-handling';

const $ = id => document.getElementById(id);
function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function action(fn) {
  return async event => {
    event?.preventDefault();
    $('error').hidden = true;
    try { await fn(); }
    catch (error) {
      $('error').textContent = error.message || 'Unable to access saved worlds.';
      $('error').hidden = false;
      $('error').scrollIntoView();
    }
  };
}
function button(label, fn) {
  const node = element('button', label);
  node.type = 'button';
  node.onclick = action(fn);
  return node;
}

const fields = new Map();
const groups = new Map();
for (const field of catalog) {
  if (!groups.has(field.section)) {
    const group = document.createElement('details');
    group.open = !groups.size;
    group.append(element('summary', field.section));
    groups.set(field.section, group);
    $('groups').append(group);
  }
  const row = document.createElement('label');
  const label = element('span', field.label);
  const status = element('small', statusLabels[field.status]);
  status.className = field.status;
  label.append(status, element('em', field.description));
  const control = document.createElement('select');
  control.name = field.key;
  control.setAttribute('aria-label', field.label);
  for (const value of field.values) control.add(new Option(displayValue(field.key, value), value));
  fields.set(field.key, control);
  row.append(label, control);
  groups.get(field.section).append(row);
  control.onchange = () => {
    $('preset').value = 'Custom';
    if (field.key === 'relief') survey();
  };
}
$('total').textContent = Object.entries(statusLabels).map(([status, title]) =>
  catalog.filter(s => s.status === status).length + (status === 'live' ? 1 : 0) + ' ' + title.toLowerCase()).join(' · ');
for (const name of [...Object.keys(presets), 'Custom']) $('preset').add(new Option(name, name));

function drawRegion(target, states) {
  target.replaceChildren();
  const left = Math.min(...states.map(s => s.left)), top = Math.min(...states.map(s => s.top));
  const w = Math.max(...states.map(s => s.right)) - left;
  const h = Math.max(...states.map(s => s.bottom)) - top;
  const k = Math.min(302 / w, 181 / h);
  const x = u => 170 + (u - left - w / 2) * k, y = v => 113 + (v - top - h / 2) * k;
  function shape(tag, attrs) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    target.append(node);
  }
  for (const s of states) shape('rect', { x: x(s.left), y: y(s.top), width: (s.right - s.left) * k,
    height: (s.bottom - s.top) * k, fill: '#b3854f59', stroke: '#efbc7e', 'stroke-width': 1.5 });
  for (const r of [9, 4]) shape('circle', { cx: x(2.55), cy: y(3.15), r, fill: r === 4 ? '#fff' : '#ffffff40' });
  return { w, h };
}

// Generate only visible cards. One worker handles the queue and each layout
// is reused across renames, duplicates and recovery actions on this page.
const layouts = new Map();
const pending = new Set();
let thumbnails;
const observe = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) continue;
    observe.unobserve(target);
    const key = target.dataset.layout;
    if (layouts.has(key)) drawRegion(target, layouts.get(key));
    else if (!pending.has(key)) {
      if (!thumbnails) {
        thumbnails = new Worker(new URL('./world-preview-worker.js?v=native-112-handling', import.meta.url), { type: 'module' });
        thumbnails.onmessage = ({ data: { key, states } }) => {
          pending.delete(key);
          layouts.set(key, states);
          for (const svg of $('list').querySelectorAll('svg')) {
            if (svg.dataset.layout === key) drawRegion(svg, states);
          }
          if (!pending.size) stopThumbnails();
        };
        thumbnails.onerror = stopThumbnails;
      }
      pending.add(key);
      thumbnails.postMessage({ ...JSON.parse(key), key });
    }
  }
});
function stopThumbnails() {
  thumbnails?.terminate();
  thumbnails = null;
  pending.clear();
}
let timer, worker;
function survey() {
  clearTimeout(timer);
  worker?.terminate();
  $('preview').replaceChildren();
  $('caption').textContent = 'Surveying the region…';
  timer = setTimeout(() => {
    let seed;
    try { seed = parseSeed($('seed').value); }
    catch {
      $('caption').textContent = 'Enter a valid seed to preview.';
      return;
    }
    worker = new Worker(new URL('./world-preview-worker.js?v=native-112-handling', import.meta.url), { type: 'module' });
    worker.onerror = () => { $('caption').textContent = 'Region preview unavailable'; };
    worker.onmessage = ({ data: { states, regionSize } }) => {
      const { w, h } = drawRegion($('preview'), states);
      const km = n => Math.round(n * regionSize / 1000);
      $('caption').textContent = 'Current layout · ' + states.length + ' states · ≈ ' + km(w) + ' × ' + km(h) + ' km · ● Start';
      worker.terminate();
    };
    worker.postMessage({ seed, relief: fields.get('relief').value });
  }, 220);
}
function apply(values) {
  for (const [key, input] of fields) input.value = values[key];
  survey();
}
$('preset').onchange = () => {
  if ($('preset').value !== 'Custom') apply(presetValues($('preset').value));
};
$('seed').oninput = survey;
$('roll').onclick = () => { $('seed').value = randomSeed(); survey(); };

let editing;
function editor(world) {
  observe.disconnect();
  stopThumbnails();
  editing = world?.id ? world : null;
  $('editor').reset();
  $('library').hidden = true;
  $('editor').hidden = false;
  $('title').textContent = editing ? 'World settings' : 'Create world';
  $('save').textContent = editing ? 'Save changes' : 'Create & play';
  $('name').value = world?.name ?? '';
  $('seed').value = world?.seed ?? randomSeed();
  $('seed').disabled = $('roll').hidden = $('presets').hidden = !!editing;
  $('fixed').hidden = !editing;
  $('preset').value = world ? 'Custom' : 'Classic Wasteland';
  const review = editing ? reviewKeys(world) : [];
  $('review').hidden = !review.length;
  $('review').textContent = 'Review before activating: ' + catalog.filter(f => review.includes(f.key)).map(f => f.label).join(', ');
  for (const group of groups.values()) group.open = false;
  groups.get('Landscape').open = true;
  for (const f of catalog) {
    fields.get(f.key).disabled = !!editing && !f.editable && world.approved.includes(f.key);
    if (review.includes(f.key)) groups.get(f.section).open = true;
  }
  apply(world?.settings ?? presetValues('Classic Wasteland'));
  window.scrollTo(0, 0);
  $('name').focus();
}
$('editor').onsubmit = action(async () => {
  if ($('save').disabled) return;
  $('save').disabled = true;
  try {
    const input = { name: $('name').value, seed: $('seed').value,
      settings: Object.fromEntries([...fields].map(([key, node]) => [key, node.value])) };
    if (editing) {
      await editWorld(editing, input);
      await library();
    } else {
      location.assign(playPath(await addWorld(input)));
    }
  } finally { $('save').disabled = false; }
});
function download(world, file) {
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(file ?? new Blob([settingsFile(world)], { type: 'application/json' }));
  anchor.download = world.name + (file ? '.wasteland' : '.mosaic.json');
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
}
async function library() {
  clearTimeout(timer);
  worker?.terminate();
  $('editor').hidden = true;
  $('library').hidden = false;
  $('sources').hidden = true;
  observe.disconnect();
  $('list').replaceChildren();
  const worlds = await listWorlds();
  if (!worlds.length) $('list').append(element('p', 'No named worlds yet. Create your first wasteland or copy an earlier save.'));
  const recent = worlds.filter(w => w.lastPlayed).sort((a, b) => b.lastPlayed - a.lastPlayed)[0];
  for (const record of worlds.sort((a, b) => (b.lastPlayed || b.created) - (a.lastPlayed || a.created))) {
    const card = document.createElement('article');
    $('list').append(card);
    const header = element('div', '');
    header.className = 'world-info';
    const info = element('div', '');
    info.append(element('h2', record.name));
    header.append(info);
    card.append(header);
    let world;
    try { world = await getWorld(record.id); }
    catch (error) { card.append(element('p', error.message)); continue; }
    const map = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    map.setAttribute('viewBox', '0 0 340 226');
    map.setAttribute('aria-hidden', 'true');
    map.dataset.layout = JSON.stringify({ seed: world.seed, relief: world.settings.relief });
    header.prepend(map);
    observe.observe(map);
    const day = soloDay(world.id);
    const date = new Date(world.lastPlayed || world.created).toLocaleString();
    info.append(element('p', (world.lastPlayed ? 'Last played ' : 'Created ') + date + (day ? ' · Solo day ' + day : '')));
    const review = reviewKeys(world).length;
    const bytes = new Blob([JSON.stringify(world)]).size;
    const storage = Math.ceil(bytes / 1024) + ' KiB of settings and backups';
    info.append(element('p', 'Seed ' + world.seed + ' · ' + displayValue('relief', world.settings.relief) + ' terrain · ' + storage));
    const actions = element('div', '');
    actions.className = 'actions';
    const play = button(review ? 'Review changes' : record === recent ? 'Continue solo' : 'Play', () => review ? editor(world) : location.assign(playPath(world)));
    play.className = 'primary';
    actions.append(play, button('Settings', () => editor(world)), button('Duplicate', async () => {
      await addWorld({ ...world, name: world.name.slice(0, 53) + ' (copy)' }, { copy: world });
      await library();
    }), button('Export world', async () => download(world, await archiveFile(captureWorld(await getWorld(world.id))))),
      button('Export settings', () => download(world)), button('Delete', async () => {
      if (!confirm('Delete “' + world.name + '” and its local progress permanently?')) return;
      await deleteWorld(world.id);
      await library();
    }));
    card.append(actions);
    const backups = element('details', '');
    backups.append(element('summary', 'Recovery copies · ' + (world.backups?.length ?? 0)));
    backups.append(element('p', 'The last three distinct snapshots are kept. Each restore creates a separate copy.'));
    backups.append(button('Back up now', async () => { await backupWorld(world.id); await library(); }));
    for (const { at, data } of world.backups ?? []) {
      backups.append(button('Restore ' + new Date(at).toLocaleString(), async () => {
        await addWorld({ ...data.world, name: data.world.name.slice(0, 49) + ' (restored)' }, data);
        await library();
      }));
    }
    card.append(backups);
  }
  const sources = legacySlots();
  $('legacy').hidden = !sources.length;
  $('sources').replaceChildren(element('p', 'Copy into a new slot. The earlier save stays untouched. For a party save, host in its original travel mode to resume.'));
  for (const source of sources) {
    const name = source.mode + ' · ' + source.seed + ' · ' + source.relief;
    $('sources').append(button(name, async () => {
      await addWorld({ name, seed: source.seed, settings: { relief: source.relief } }, { legacy: source });
      await library();
    }));
  }
  window.scrollTo(0, 0);
}
$('legacy').onclick = () => { $('sources').hidden = !$('sources').hidden; };
$('new').onclick = action(() => editor());
$('cancel').onclick = action(library);
$('import').onclick = () => $('file').click();
$('file').onchange = action(async () => {
  const file = $('file').files[0];
  $('file').value = '';
  if (file) editor(readSettings(await file.text()));
});
$('restore').onclick = () => $('archive').click();
$('archive').onchange = action(async () => {
  const file = $('archive').files[0];
  $('archive').value = '';
  if (!file) return;
  const data = await readArchive(file);
  await addWorld({ ...data.world, name: data.world.name.slice(0, 49) + ' (imported)' }, data);
  await library();
});
window.addEventListener('pageshow', action(library));
