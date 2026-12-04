import { ITEMS, MAG_POUCHES, TRUNK_SLOTS, WRECK_SLOTS, carriedWeight, itemAt, moveItem } from './inventory.js?v=mountain-river-1';

// The gear panel: his body slots, the backpack, the dog's saddlebags and, at the car, the trunk;
// at a wreck he has searched, what is in it.
// Tap an item, then tap where it should go (a slot, an empty space, or a stack to add to). Works
// the same with a mouse, a finger or the keyboard (each item and space is a button).

const BODY_SLOTS = [
  { slot: 'pistol', label: 'Pistol' },
  { slot: 'rifle', label: 'Rifle' },
  ...Array.from({ length: MAG_POUCHES }, (_, index) => ({ slot: 'mag', index, label: `Pouch ${index + 1}` })),
  { slot: 'backpack', label: 'Backpack' },
  { slot: 'lantern', label: 'Light' },
];

const describe = item => {
  if (!item) return '';
  const spec = ITEMS[item.type];
  if (spec.stack) return `${spec.name} ×${item.count}`;
  if (spec.fuel) return `${spec.name} (${Math.round((item.charge ?? 1) * 100)}%)`;
  if (spec.rounds) return `${spec.name} (${item.rounds}/${spec.rounds})`;
  if (spec.magazine) return item.mag ? `${spec.name} (${item.mag.rounds}/${ITEMS[item.mag.type].rounds})` : `${spec.name} (empty)`;
  if (spec.capacity) return `${spec.name} (${item.contents.length}/${spec.capacity})`;
  return spec.name;
};
const samePlace = (a, b) => a && b && a.area === b.area && a.slot === b.slot && a.index === b.index && a.id === b.id;

export function createInventoryPanel({ dialog, getState, getContext, onChange }) {
  const body = dialog.querySelector('#inventory-body');
  const status = dialog.querySelector('#inventory-status');
  let selected = null;
  let message = '';

  function cell(place, item, label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'inventory-cell';
    if (!item) button.classList.add('empty');
    if (samePlace(place, selected)) {
      button.classList.add('selected');
      button.setAttribute('aria-pressed', 'true');
    }
    if (label) {
      const small = document.createElement('small');
      small.textContent = label;
      button.append(small);
    }
    const text = document.createElement('span');
    text.textContent = item ? describe(item) : 'Empty';
    button.append(text);
    button.addEventListener('click', () => choose(place));
    return button;
  }

  function section(title, note, cells) {
    const wrap = document.createElement('section');
    wrap.className = 'inventory-section';
    const heading = document.createElement('h3');
    heading.textContent = title;
    if (note) {
      const span = document.createElement('span');
      span.textContent = ` · ${note}`;
      heading.append(span);
    }
    const grid = document.createElement('div');
    grid.className = 'inventory-grid';
    grid.append(...cells);
    wrap.append(heading, grid);
    return wrap;
  }

  // A bag's or the trunk's items, then one free space to drop into while there is room.
  function listCells(area, items, capacity, id) {
    const cells = items.map((item, index) => cell({ area, index, id }, item));
    if (items.length < capacity) cells.push(cell({ area, index: items.length, id }, null));
    return cells;
  }

  function render() {
    const state = getState();
    const context = getContext();
    const sections = [];
    sections.push(section('On him', `${carriedWeight(state).toFixed(1)} kg`,
      BODY_SLOTS.map(({ slot, index, label }) => cell({ area: 'body', slot, index }, itemAt(state, { area: 'body', slot, index }), label))));
    const pack = state.body.backpack;
    if (pack) sections.push(section('Backpack', `${pack.contents.length}/${ITEMS[pack.type].capacity}`, listCells('pack', pack.contents, ITEMS[pack.type].capacity)));
    // Saddlebags go on at the trunk; away from it the dog's section shows only when it wears them.
    if (context.atTrunk || (context.dogNear && state.dog.saddlebags)) {
      const bags = state.dog.saddlebags;
      const cells = [cell({ area: 'dog', slot: 'saddlebags' }, bags, 'Saddlebags')];
      if (bags) cells.push(...listCells('saddle', bags.contents, ITEMS[bags.type].capacity));
      sections.push(section('Dog', null, cells));
    }
    const wreck = context.wreck && state.wrecks?.[context.wreck];
    if (wreck) sections.push(section('Wreck', wreck.length ? `${wreck.length} found` : 'picked clean', listCells('wreck', wreck, WRECK_SLOTS, context.wreck)));
    if (context.atTrunk) sections.push(section('Trunk', `${state.trunk.length}/${TRUNK_SLOTS}`, listCells('trunk', state.trunk, TRUNK_SLOTS)));
    body.replaceChildren(...sections);
    status.textContent = message || (context.atTrunk ? 'At the trunk: swap anything.'
      : wreck ? 'At the wreck: take what you need into empty slots or the backpack.'
      : 'Away from the car: fill empty slots and use the backpack. Swap gear at the trunk.');
  }

  function choose(place) {
    const state = getState();
    message = '';
    if (!selected) {
      if (itemAt(state, place)) selected = place;
    } else if (samePlace(place, selected)) {
      selected = null;
    } else {
      const result = moveItem(state, selected, place, getContext());
      if (result.ok) {
        selected = null;
        onChange();
      } else if (itemAt(state, place) && !itemAt(state, selected)) {
        selected = place;
      } else {
        message = result.reason;
        // Picking another item instead of a destination: select that one.
        if (itemAt(state, place) && result.reason?.startsWith('The ')) selected = place;
      }
    }
    render();
    // Keep keyboard focus on the same spot after the redraw.
    const buttons = [...body.querySelectorAll('button')];
    buttons.find(button => button.classList.contains('selected'))?.focus({ preventScroll: true });
  }

  return {
    get open() { return dialog.open; },
    show() {
      selected = null;
      message = '';
      render();
      dialog.showModal();
    },
    close() {
      if (dialog.open) dialog.close();
    },
    render,
  };
}
