import { checkpoint, maxBytes, restore } from '../core/archive.js';
import { addSlot, listSlots } from '../runtime/library.js';

const $ = (id) => document.getElementById(id);
const notice = (message) => ($('notice').textContent = message);

export function library(date, load) {
  const dialog = $('library');
  const describe = (a) => date(a.state.time) + ' · Seed ' + a.seed;
  let current, source, opening;
  function choose(id, archive, replay) {
    if (opening) return;
    opening = id;
    load(archive, replay);
  }

  async function refresh() {
    const slots = await listSlots();
    const list = $('slots');
    list.replaceChildren();
    if (!slots.length) list.textContent = 'No saved worlds yet.';
    for (const { id, name, archive } of slots.reverse()) {
      const row = document.createElement('section');
      const title = document.createElement('strong');
      title.textContent = name;
      const detail = document.createElement('p');
      row.append(title, detail);
      list.append(row);
      try {
        restore(archive);
      } catch (error) {
        detail.textContent = error.message;
        continue;
      }
      detail.textContent = describe(archive) + ' · #' + id;
      function button(label, action) {
        const b = document.createElement('button');
        b.textContent = label;
        b.onclick = action;
        row.append(b);
      }
      button('Open', () => choose(id, archive, false));
      button('Replay', () => choose(id, archive, true));
      button('Fork', () => save(name.slice(0, 44) + ' · Fork of #' + id, archive, true));
    }
  }

  async function save(name, archive, open = false) {
    if (!name) return notice('Enter a name for this save.');
    try {
      const previous = current;
      const id = await addSlot(name, archive);
      if (!dialog.open || current !== previous) return;
      if (open) return choose(id, archive, false);
    } catch {
      return notice('Could not save locally. Check browser storage and retry, or export the current world.');
    }

    notice('Saved ' + name + '.');
    await refresh().catch(() => notice('Saved. Reopen Saved worlds to refresh the list.'));
  }

  $('save').onsubmit = (event) => {
    event.preventDefault();
    save($('name').value.trim(), current);
  };
  $('close').onclick = () => dialog.close();
  $('export').onclick = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(current)], { type: 'application/json' }));
    link.download = 'mosaic-' + current.seed + '-' + current.state.time + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  $('import').onclick = () => $('file').click();
  $('file').onchange = async () => {
    const file = $('file').files[0];
    if (!file) return;
    $('file').value = '';
    try {
      if (file.size > maxBytes) throw Error('Save exceeds the save size limit.');
      const archive = JSON.parse(await file.text());
      restore(archive);
      await save('Import · ' + file.name.slice(0, 52), archive);
    } catch (error) {
      notice(error instanceof SyntaxError ? 'Invalid JSON file.' : error.message);
    }
  };
  return {
    open(world, revision) {
      $('save').hidden = $('export').hidden = !world;
      current = world ? checkpoint(world, revision) : null;
      $('current').textContent = !world
        ? 'Select a save or import a file.'
        : 'Paused · ' + describe(current) + (source ? ' · From #' + source : '');
      $('name').value = !world ? '' : world.plan.resident.name + ' · ' + date(world.time);
      $('slots').replaceChildren();
      notice('');
      dialog.showModal();
      refresh().catch(() => notice('Local storage unavailable. You can still export this world.'));
    },
    close() {
      source = opening;
      opening = null;
      dialog.close();
    },
    reset() {
      source = null;
    },
    error(message) {
      opening = null;
      notice(message);
    },
  };
}
